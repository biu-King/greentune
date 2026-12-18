package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
)

const (
	neteaseUA      = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
	neteaseReferer = "https://music.163.com/"
	neteaseBase    = "https://music.163.com"
	gdStudio       = "https://music-api.gdstudio.xyz/api.php?types=url&source=netease&id=%d&br=320"
	injahow        = "https://api.injahow.cn/meting/?type=netease&id=%d"
)

type NetEaseService struct {
	cache *lruCache
}

func NewNetEaseService() *NetEaseService {
	return &NetEaseService{cache: newLRUCache(600)}
}

// ---- Handlers ----

func (s *NetEaseService) HandlerSearch(c *fiber.Ctx) error {
	kw := strings.TrimSpace(c.Query("kw"))
	if kw == "" {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"total": 0, "songs": []interface{}{}}})
	}
	limit, _ := strconv.Atoi(c.Query("limit"))
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	offset, _ := strconv.Atoi(c.Query("offset"))
	if offset < 0 {
		offset = 0
	}

	key := fmt.Sprintf("ne:search:%s:%d:%d", kw, limit, offset)
	if cached, ok := s.cache.GetString(key); ok {
		c.Set("Content-Type", "application/json")
		return c.SendString(cached)
	}

	body, err := httpGetJSON(neteaseBase+"/api/search/get/web?s="+url.QueryEscape(kw)+
		"&type=1&limit="+strconv.Itoa(limit)+"&offset="+strconv.Itoa(offset),
		neteaseReferer, neteaseUA)
	if err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": err.Error()})
	}

	// 解析 songs
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": "parse error"})
	}

	result, _ := raw["result"].(map[string]interface{})
	arr, _ := result["songs"].([]interface{})
	total := 0
	if t, ok := result["songCount"].(float64); ok {
		total = int(t)
	}

	songs := make([]interface{}, 0, len(arr))
	for _, item := range arr {
		m, _ := item.(map[string]interface{})
		if m == nil {
			continue
		}
		// 过滤: VIP 曲目 (fee > 0) 官方不给 URL, 又无 VIP 绕过时直接跳过
		// fee: 0=免费(可播), 1=VIP, 4=192k+, 8=无损VIP
		if feeVal, ok := m["fee"].(float64); ok && feeVal > 0 {
			continue
		}
		songs = append(songs, parseSongNE(m))
	}

	resp := map[string]interface{}{
		"code":        0,
		"message":     "ok",
		"data":        map[string]interface{}{"total": total, "songs": songs},
	}
	respBytes, _ := json.Marshal(resp)
	s.cache.SetString(key, string(respBytes), 60*time.Second)
	c.Set("Content-Type", "application/json")
	return c.Send(respBytes)
}

func (s *NetEaseService) HandlerLyric(c *fiber.Ctx) error {
	id := c.Query("id")
	if id == "" {
		return c.JSON(fiber.Map{"code": -1, "message": "missing id"})
	}
	key := "ne:lyric:" + id
	if cached, ok := s.cache.GetString(key); ok {
		c.Set("Content-Type", "application/json")
		return c.SendString(cached)
	}
	body, err := httpGetJSON(neteaseBase+"/api/song/lyric?id="+id+"&lv=1&kv=1&tv=-1",
		neteaseReferer, neteaseUA)
	if err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": err.Error()})
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": "parse error"})
	}
	lrc := map[string]interface{}{}
	tlyric := map[string]interface{}{}
	if l, ok := raw["lrc"].(map[string]interface{}); ok {
		lrc = l
	}
	if t, ok := raw["tlyric"].(map[string]interface{}); ok {
		tlyric = t
	}
	resp := map[string]interface{}{
		"code":    0,
		"message": "ok",
		"data":    map[string]interface{}{"lrc": lrc, "tlyric": tlyric},
	}
	respBytes, _ := json.Marshal(resp)
	s.cache.SetString(key, string(respBytes), 10*time.Minute)
	c.Set("Content-Type", "application/json")
	return c.Send(respBytes)
}

func (s *NetEaseService) HandlerSong(c *fiber.Ctx) error {
	idStr := c.Params("id")
	if _, err := strconv.ParseInt(idStr, 10, 64); err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": "invalid id"})
	}
	key := "ne:song:" + idStr
	if cached, ok := s.cache.GetString(key); ok {
		c.Set("Content-Type", "application/json")
		return c.SendString(cached)
	}
	body, err := httpGetJSON(neteaseBase+"/api/song/detail?ids=["+idStr+"]",
		neteaseReferer, neteaseUA)
	if err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": err.Error()})
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return c.JSON(fiber.Map{"code": -1, "message": "parse error"})
	}
	songs, _ := raw["songs"].([]interface{})
	if len(songs) == 0 {
		return c.JSON(fiber.Map{"code": -1, "message": "song not found"})
	}
	songsArr := make([]interface{}, 0, 1)
	if m, ok := songs[0].(map[string]interface{}); ok {
		songsArr = append(songsArr, parseSongNE(m))
	}
	resp := map[string]interface{}{
		"code":    0,
		"message": "ok",
		"data":    songsArr,
	}
	respBytes, _ := json.Marshal(resp)
	s.cache.SetString(key, string(respBytes), 10*time.Minute)
	c.Set("Content-Type", "application/json")
	return c.Send(respBytes)
}

// HandlerStream —— 核心：4 层回退 + Range 透传
func (s *NetEaseService) HandlerStream(c *fiber.Ctx) error {
	idStr := c.Params("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		return c.JSON(fiber.Map{"code": 400, "message": "invalid id"})
	}
	rangeHdr := c.Get("Range")

	// 缓存 key: "ne:url:<id>" → 已解析的 CDN URL
	urlKey := "ne:url:" + idStr
	cachedURL, ok := s.cache.GetString(urlKey)
	if !ok || cachedURL == "" {
		cachedURL = s.resolveStreamURL(id)
		if cachedURL == "" {
			return c.Status(http.StatusNotFound).SendString("404")
		}
		s.cache.SetString(urlKey, cachedURL, 10*time.Minute)
	}

	return streamProxy(c, cachedURL, rangeHdr, neteaseReferer, neteaseUA)
}

// ---- 4 层回退链 ----

func (s *NetEaseService) resolveStreamURL(id int64) string {
	// 第 1 层：网易云官方 320k
	if url := s.tryOfficial(id); url != "" {
		return url
	}
	// 第 2 层：gdstudio (VIP 破解)
	if url := s.tryGdStudio(id); url != "" {
		return url
	}
	// 第 3 层：outer/url 跟随重定向
	if url := s.tryOuter(id); url != "" {
		return url
	}
	// 第 4 层：injahow meting
	if url := s.tryInjahow(id); url != "" {
		return url
	}
	return ""
}

func (s *NetEaseService) tryOfficial(id int64) string {
	body, err := httpGetJSON(fmt.Sprintf("%s/api/song/enhance/player/url?id=%d&ids=[%d]&br=320000",
		neteaseBase, id, id), neteaseReferer, neteaseUA)
	if err != nil {
		return ""
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return ""
	}
	data, _ := raw["data"].([]interface{})
	if len(data) == 0 {
		return ""
	}
	item, _ := data[0].(map[string]interface{})
	code, _ := item["code"].(float64)
	u, _ := item["url"].(string)
	if (code == 200 || code == 0) && u != "" {
		return neteaseNormalizeURL(u)
	}
	return ""
}

func (s *NetEaseService) tryGdStudio(id int64) string {
	// 直接用 gdstudio 返回，不 probe (Java 就是这里 HEAD 探测偶发挂)
	body, err := httpGetRaw(fmt.Sprintf(gdStudio, id), neteaseReferer, neteaseUA)
	if err != nil {
		return ""
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		// 可能是纯文本 URL
		u := strings.TrimSpace(string(body))
		if strings.HasPrefix(u, "http") {
			return u
		}
		return ""
	}
	if u, ok := raw["url"].(string); ok && u != "" {
		return neteaseNormalizeURL(u)
	}
	if d, ok := raw["data"].(map[string]interface{}); ok {
		if u, ok := d["url"].(string); ok && u != "" {
			return neteaseNormalizeURL(u)
		}
	}
	return ""
}

func (s *NetEaseService) tryOuter(id int64) string {
	start := fmt.Sprintf("%s/song/media/outer/url?id=%d.mp3", neteaseBase, id)
	return followRedirects(start, 5)
}

func (s *NetEaseService) tryInjahow(id int64) string {
	body, err := httpGetRaw(fmt.Sprintf(injahow, id), neteaseReferer, neteaseUA)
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
		return neteaseNormalizeURL(u)
	}
	return ""
}

func neteaseNormalizeURL(u string) string {
	u = strings.TrimSpace(u)
	if strings.HasPrefix(u, "//") {
		return "https:" + u
	}
	if strings.HasPrefix(u, "/") {
		return neteaseBase + u
	}
	return u
}

func followRedirects(start string, maxHop int) string {
	cur := start
	client := &http.Client{
		Timeout: 8 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	for hop := 0; hop < maxHop; hop++ {
		req, _ := http.NewRequest("HEAD", cur, nil)
		req.Header.Set("User-Agent", neteaseUA)
		req.Header.Set("Referer", neteaseReferer)
		resp, err := client.Do(req)
		if err != nil {
			// HEAD 不支持时试 GET
			req2, _ := http.NewRequest("GET", cur, nil)
			req2.Header.Set("User-Agent", neteaseUA)
			req2.Header.Set("Referer", neteaseReferer)
			resp, err = client.Do(req2)
			if err != nil {
				return ""
			}
		}
		if resp != nil {
			resp.Body.Close()
			sc := resp.StatusCode
			if sc >= 300 && sc < 400 {
				loc := resp.Header.Get("Location")
				if loc == "" {
					return ""
				}
				next, err := url.Parse(loc)
				if err != nil {
					return ""
				}
				cur = resp.Request.URL.ResolveReference(next).String()
				continue
			}
			if sc == 200 || sc == 206 || sc == 405 {
				if strings.Contains(cur, "/404") {
					return ""
				}
				return cur
			}
		}
		return ""
	}
	return ""
}

// ---- Song parser ----

func parseSongNE(m map[string]interface{}) map[string]interface{} {
	song := map[string]interface{}{}
	song["id"], _ = m["id"]
	song["name"], _ = m["name"]

	artistsArr, _ := m["ar"].([]interface{})
	if artistsArr == nil {
		artistsArr, _ = m["artists"].([]interface{})
	}
	artistNames := []string{}
	for _, a := range artistsArr {
		am, _ := a.(map[string]interface{})
		if an, ok := am["name"].(string); ok {
			artistNames = append(artistNames, an)
		}
	}
	song["artistNames"] = strings.Join(artistNames, " / ")
	song["artists"] = artistsArr

	albumMap, _ := m["al"].(map[string]interface{})
	if albumMap == nil {
		albumMap, _ = m["album"].(map[string]interface{})
	}
	if albumMap != nil {
		song["albumId"] = albumMap["id"]
		song["albumName"] = albumMap["name"]
		for _, key := range []string{"picUrl", "coverImgUrl", "blurPicUrl", "img1v1Url", "cover"} {
			if v, ok := albumMap[key].(string); ok && v != "" {
				song["cover"] = v
				break
			}
		}
	}

	for _, key := range []string{"duration", "dt"} {
		if v, ok := m[key].(float64); ok {
			song["duration"] = int(v / 1000)
			break
		}
	}
	if _, ok := song["duration"]; !ok {
		if v, ok := m["interval"].(float64); ok {
			song["duration"] = int(v)
		}
	}
	song["fee"], _ = m["fee"]
	if alias, ok := m["alias"].([]interface{}); ok {
		song["alias"] = alias
	} else {
		song["alias"] = []interface{}{}
	}
	return song
}

// ---- Stream 代理通用 ----

func streamProxy(c *fiber.Ctx, targetURL, rangeHdr, referer, ua string) error {
	resp, err := HttpStream(targetURL, rangeHdr, referer, ua)
	if err != nil {
		return c.Status(http.StatusBadGateway).SendString("upstream error")
	}
	defer resp.Body.Close()

	// 拷贝响应头
	for k, vs := range resp.Header {
		low := strings.ToLower(k)
		if low == "transfer-encoding" || low == "connection" {
			continue
		}
		for _, v := range vs {
			c.Response().Header.Add(k, v)
		}
	}
	c.Response().Header.Set("Access-Control-Allow-Origin", "*")
	c.Response().Header.Set("Cache-Control", "public, max-age=3600")
	c.Response().Header.Set("Accept-Ranges", "bytes")

	c.Response().SetStatusCode(resp.StatusCode)
	c.Response().Header.SetContentLength(0)

	_, err = io.Copy(c.Response().BodyWriter(), resp.Body)
	return err
}
