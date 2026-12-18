package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
)

type QqService struct {
	cache *lruCache
}

func NewQqService() *QqService {
	return &QqService{cache: newLRUCache(300)}
}

const (
	qqUA      = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
	qqReferer = "https://y.qq.com/"
	qqBase    = "https://y.qq.com"
)

func (s *QqService) HandlerChart(c *fiber.Ctx) error {
	topId := 4
	if t := c.Query("topId"); t != "" {
		if v, err := parseInt(t); err == nil {
			topId = v
		}
	}
	limit := 10
	if l := c.Query("limit"); l != "" {
		if v, err := parseInt(l); err == nil && v > 0 && v <= 50 {
			limit = v
		}
	}
	key := fmt.Sprintf("qq:chart:%d:%d", topId, limit)
	if cached, ok := s.cache.GetString(key); ok {
		c.Set("Content-Type", "application/json")
		return c.SendString(cached)
	}

	// QQ 巅峰榜: 通过 y.qq.com 公开接口
	body, err := httpGetJSON(qqBase+"/cgi-bin/main/fcgi-bin.fcg?json=1&page=rank&subpage=%d&id=%d&limit=%d",
		qqReferer, qqUA)
	if err != nil {
		// fallback: 空数据返回
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"list": []interface{}{}}})
	}

	// 简化: 直接返回 body (前端自己解析)
	resp := map[string]interface{}{
		"code":    0,
		"message": "ok",
		"data":    parseQqChart(body),
	}
	respBytes, _ := json.Marshal(resp)
	s.cache.SetString(key, string(respBytes), 5*time.Minute)
	c.Set("Content-Type", "application/json")
	return c.Send(respBytes)
}

func (s *QqService) HandlerStream(c *fiber.Ctx) error {
	mid := c.Params("mid")
	if mid == "" {
		return c.Status(400).SendString("missing mid")
	}
	rangeHdr := c.Get("Range")

	// 多源尝试: gdstudio → injahow meting
	var streamURL string
	if u := tryQqFromMirror(mid); u != "" {
		streamURL = u
	} else if u := tryQqFromInjahow(mid); u != "" {
		streamURL = u
	}
	if streamURL == "" {
		return c.Status(404).SendString("no stream")
	}
	return streamProxy(c, streamURL, rangeHdr, qqReferer, qqUA)
}

func (s *QqService) HandlerLyric(c *fiber.Ctx) error {
	mid := c.Query("songmid")
	if mid == "" {
		return c.JSON(fiber.Map{"code": 0, "data": fiber.Map{"lrc": "", "tlyric": ""}})
	}
	key := "qq:lyric:" + mid
	if cached, ok := s.cache.GetString(key); ok {
		c.Set("Content-Type", "application/json")
		return c.SendString(cached)
	}

	// QQ 歌词通过 gdstudio
	body, err := httpGetRaw(
		fmt.Sprintf("https://music-api.gdstudio.xyz/api.php?types=lrc&source=qq&id=%s", url.QueryEscape(mid)),
		qqReferer, qqUA)
	lrc := ""
	if err == nil && len(body) > 0 {
		lrc = string(body)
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

func tryQqFromMirror(mid string) string {
	body, err := httpGetRaw(
		fmt.Sprintf("https://music-api.gdstudio.xyz/api.php?types=url&source=qq&id=%s&br=320", url.QueryEscape(mid)),
		qqReferer, qqUA)
	if err != nil {
		return ""
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err == nil {
		if u, ok := raw["url"].(string); ok && u != "" {
			return u
		}
	}
	u := strings.TrimSpace(string(body))
	if strings.HasPrefix(u, "http") {
		return u
	}
	return ""
}

func tryQqFromInjahow(mid string) string {
	body, err := httpGetRaw(
		fmt.Sprintf("https://api.injahow.cn/meting/?type=qq&id=%s", url.QueryEscape(mid)),
		qqReferer, qqUA)
	if err != nil {
		return ""
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err == nil {
		if u, ok := raw["url"].(string); ok && u != "" {
			return u
		}
	}
	u := strings.TrimSpace(string(body))
	if strings.HasPrefix(u, "http") {
		return u
	}
	return ""
}

func parseQqChart(body []byte) map[string]interface{} {
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return map[string]interface{}{"list": []interface{}{}}
	}
	list, _ := raw["data"].(map[string]interface{})["songlist"].([]interface{})
	out := make([]interface{}, 0, len(list))
	for idx, item := range list {
		m, _ := item.(map[string]interface{})
		if m == nil {
			continue
		}
		song := map[string]interface{}{
			"rank": idx + 1,
		}
		if s, ok := m["songmid"].(string); ok {
			song["songmid"] = s
		}
		if s, ok := m["songname"].(string); ok {
			song["name"] = s
		}
		if s, ok := m["albumname"].(string); ok {
			song["albumName"] = s
		}
		if a, ok := m["singer"].([]interface{}); ok {
			names := []string{}
			for _, singer := range a {
				if sm, ok := singer.(map[string]interface{}); ok {
					if n, ok := sm["name"].(string); ok {
						names = append(names, n)
					}
				}
			}
			song["artistNames"] = strings.Join(names, " / ")
		}
		out = append(out, song)
	}
	return map[string]interface{}{"list": out}
}

func base64Decode(s string) ([]byte, error) {
	return base64.StdEncoding.DecodeString(s)
}
