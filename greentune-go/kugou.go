package main

import (
	"regexp"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gofiber/fiber/v2"
)

const (
	kugouUA      = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
	kugouReferer = "https://m.kugou.com/"
	kugouWebUA   = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
	kugouSearch  = "https://songsearch.kugou.com/song_search_v2?keyword=%s&page=1&pagesize=%d&platform=WebFilter&userid=-1&clientver=2000&iscorrection=1&privilege_filter=0&filter=10&area_code=1&tag=1&sver=5"
	kugouPlayInfoURL = "https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=%s"
)

type KugouService struct {
	cache *lruCache
	pool  chan struct{}
	wg    sync.WaitGroup
}

func NewKugouService() *KugouService {
	return &KugouService{
		cache: newLRUCache(500),
		pool:  make(chan struct{}, 16), // 并发 16
	}
}

func (s *KugouService) HandlerSearch(c *fiber.Ctx) error {
	kw := strings.TrimSpace(c.Query("kw"))
	if kw == "" {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"list": []interface{}{}}})
	}
	limit := 20
	if l := c.Query("limit"); l != "" {
		if v, err := parseInt(l); err == nil && v > 0 && v <= 30 {
			limit = v
		}
	}

	key := fmt.Sprintf("kg:search:%s:%d", kw, limit)
	if cached, ok := s.cache.GetString(key); ok {
		c.Set("Content-Type", "application/json")
		return c.SendString(cached)
	}

	body, err := httpGetJSON(fmt.Sprintf(kugouSearch, url.QueryEscape(kw), limit*2),
		"https://www.kugou.com/", kugouWebUA)
	if err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": err.Error()})
	}

	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": "parse error"})
	}

	data, _ := raw["data"].(map[string]interface{})
	lists, _ := data["lists"].([]interface{})

	type rawSong struct {
		hash        string
		name        string
		artist      string
		album       string
		cover       string
		duration    int
		hasFullURL  bool
	}
	raws := make([]*rawSong, 0, len(lists))

	for _, item := range lists {
		m, _ := item.(map[string]interface{})
		if m == nil {
			continue
		}
		r := &rawSong{}
		for _, k := range []string{"FileHash", "HQFileHash", "SQFileHash"} {
			if v, ok := m[k].(string); ok && v != "" {
				r.hash = v
				break
			}
		}
		if r.hash == "" {
			continue
		}
		if v, ok := m["SongName"].(string); ok {
			r.name = cleanKugouField(v)
		}
		if v, ok := m["SingerName"].(string); ok {
			r.artist = cleanKugouField(v)
		}
		if v, ok := m["AlbumName"].(string); ok {
			r.album = cleanKugouField(v)
		}
		if v, ok := m["AlbumImage"].(string); ok && v != "" {
			r.cover = strings.ReplaceAll(v, "{size}", "400")
		} else if v, ok := m["Image"].(string); ok {
			r.cover = strings.ReplaceAll(v, "{size}", "400")
		}
		if v, ok := m["Duration"].(float64); ok {
			r.duration = int(v)
		}
		raws = append(raws, r)
	}

	// 直接返回 search 解析结果 (playInfo 公开接口已封, 前端再调 stream 时多源 fallback)
	out := make([]interface{}, 0, len(raws))
	for _, r := range raws {
		out = append(out, map[string]interface{}{
			"hash":        r.hash,
			"name":        r.name,
			"artistNames": r.artist,
			"albumName":   r.album,
			"cover":       r.cover,
			"duration":    r.duration,
		})
		if len(out) >= limit {
			break
		}
	}

	resp := map[string]interface{}{
		"code":    0,
		"message": "ok",
		"data":    map[string]interface{}{"list": out},
	}
	respBytes, _ := json.Marshal(resp)
	s.cache.SetString(key, string(respBytes), 5*time.Minute)
	c.Set("Content-Type", "application/json")
	return c.Send(respBytes)
}

func (s *KugouService) HandlerStream(c *fiber.Ctx) error {
	hash := c.Params("hash")
	if hash == "" {
		return c.Status(400).SendString("missing hash")
	}
	rangeHdr := c.Get("Range")

	// 多级回退: playInfo → gdstudio kugou → 直接空返回
	var streamURL string
	info := s.getPlayInfo(hash)
	if info.url != "" {
		streamURL = info.url
	} else {
		// gdstudio 酷狗源
		if u := s.tryFromGdStudio(hash); u != "" {
			streamURL = u
		}
	}
	if streamURL == "" {
		return c.Status(404).SendString("no play url")
	}
	return streamProxy(c, streamURL, rangeHdr, kugouReferer, kugouUA)
}

func (s *KugouService) HandlerLyric(c *fiber.Ctx) error {
	hash := strings.TrimSpace(c.Query("hash"))
	keyword := strings.TrimSpace(c.Query("keyword"))
	duration, _ := parseInt(c.Query("duration"))
	if hash == "" {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}

	key := "kg:lyric:" + hash
	if cached, ok := s.cache.GetString(key); ok {
		c.Set("Content-Type", "application/json")
		return c.SendString(cached)
	}

	// 酷狗歌词: krcs 搜索 → 取 id/accesskey → lyrics 下载 → Base64 解码
	body, err := httpGetJSON(
		fmt.Sprintf("https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=%s&duration=%d&hash=%s",
			url.QueryEscape(keyword), duration*1000, url.QueryEscape(hash)),
		kugouReferer, kugouUA)
	if err != nil {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}

	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}
	cands, _ := raw["candidates"].([]interface{})
	if len(cands) == 0 {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}
	first, _ := cands[0].(map[string]interface{})
	id, _ := first["id"].(string)
	accesskey, _ := first["accesskey"].(string)
	if id == "" || accesskey == "" {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}

	body2, err := httpGetJSON(
		fmt.Sprintf("https://lyrics.kugou.com/download?ver=1&client=pc&id=%s&accesskey=%s&fmt=lrc&charset=utf8",
			url.QueryEscape(id), url.QueryEscape(accesskey)),
		kugouReferer, kugouUA)
	if err != nil {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}
	var raw2 map[string]interface{}
	if err := json.Unmarshal(body2, &raw2); err != nil {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}
	content, _ := raw2["content"].(string)
	lrc := ""
	if content != "" {
		// Base64 解码
		b, err := base64Decode(content)
		if err == nil {
			lrc = string(b)
		} else {
			lrc = content
		}
	}

	resp := map[string]interface{}{
		"code":    0,
		"message": "ok",
		"data":    map[string]interface{}{"lrc": lrc, "tlyric": ""},
	}
	respBytes, _ := json.Marshal(resp)
	s.cache.SetString(key, string(respBytes), 10*time.Minute)
	c.Set("Content-Type", "application/json")
	return c.Send(respBytes)
}

// ---- playInfo ----

type kugouPlayInfo struct {
	url       string
	backupURL string
	duration  int
	name      string
	artist    string
	album     string
	cover     string
}

func (s *KugouService) getPlayInfo(hash string) kugouPlayInfo {
	key := "kg:info:" + hash
	if cached, ok := s.cache.GetString(key); ok {
		var info kugouPlayInfo
		if err := json.Unmarshal([]byte(cached), &info); err == nil {
			return info
		}
	}

	body, err := httpGetJSON(fmt.Sprintf(kugouPlayInfoURL, url.QueryEscape(hash)),
		kugouReferer, kugouUA)
	if err != nil {
		return kugouPlayInfo{}
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return kugouPlayInfo{}
	}

	info := kugouPlayInfo{}
	if v, ok := raw["url"].(string); ok {
		info.url = v
	}
	if info.url == "" {
		return info
	}
	if bu, ok := raw["backup_url"].([]interface{}); ok && len(bu) > 0 {
		if s, ok := bu[0].(string); ok {
			info.backupURL = s
		}
	}
	if v, ok := raw["timeLength"].(float64); ok {
		info.duration = int(v)
	}
	if v, ok := raw["songName"].(string); ok {
		info.name = v
	}
	if v, ok := raw["singerName"].(string); ok {
		info.artist = v
	}
	if v, ok := raw["albumName"].(string); ok {
		info.album = v
	}
	if v, ok := raw["album_img"].(string); ok {
		info.cover = v
	}
	if fn, ok := raw["fileName"].(string); ok && info.name == "" {
		if idx := strings.Index(fn, " - "); idx > 0 {
			info.artist = fn[:idx]
			info.name = fn[idx+3:]
		} else {
			info.name = fn
		}
	}
	if u, ok := raw["imgUrl"].(string); ok && info.cover == "" {
		info.cover = u
	}

	b, _ := json.Marshal(info)
	s.cache.SetString(key, string(b), 10*time.Minute)
	return info
}

func cleanKugouField(s string) string {
	s = regexp.MustCompile(`<[^>]+>`).ReplaceAllString(s, "")
	return strings.TrimSpace(s)
}

func (s *KugouService) tryFromGdStudio(hash string) string {
	body, err := httpGetRaw(
		fmt.Sprintf("https://music-api.gdstudio.xyz/api.php?types=url&source=kugou&id=%s&br=320", url.QueryEscape(hash)),
		kugouReferer, kugouUA)
	if err != nil {
		return ""
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		u := strings.TrimSpace(string(body))
		if strings.HasPrefix(u, "http") {
			return u
		}
		return ""
	}
	if u, ok := raw["url"].(string); ok && u != "" {
		return u
	}
	return ""
}

func parseInt(s string) (int, error) {
	n := 0
	neg := false
	i := 0
	if i < len(s) && (s[i] == '-' || s[i] == '+') {
		neg = s[i] == '-'
		i++
	}
	for i < len(s) {
		if s[i] < '0' || s[i] > '9' {
			return 0, fmt.Errorf("not int")
		}
		n = n*10 + int(s[i]-'0')
		i++
	}
	if neg {
		n = -n
	}
	return n, nil
}
