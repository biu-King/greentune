package main

import (
	"encoding/json"
	"strconv"

	"github.com/gofiber/fiber/v2"
)

// ===== Home / Banners / Charts / Playlists — 静态 mock 数据 (与 Java 后端 BannerService/ChartService 对齐) =====

var bannerList = []map[string]interface{}{
	{"id": 1, "title": "夏日私享 · 流行精选", "subtitle": "128首热度单曲", "image": "/assets/img/banner/banner-1.jpg", "link": "/#/rank"},
	{"id": 2, "title": "深夜电音 · 氛围感", "subtitle": "EDM / Chillwave / Synthwave", "image": "/assets/img/banner/banner-2.jpg", "link": "/#/playlists"},
	{"id": 3, "title": "国风电音 · 极光 3D", "subtitle": "GreenTune 自制 3D 沉浸主题", "image": "/assets/img/banner/banner-3.jpg", "link": "/#/immersive"},
}

var chartList = []map[string]interface{}{
	{"id": 1, "name": "飙升榜", "platform": "netease", "cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "updateFreq": "每天"},
	{"id": 2, "name": "新歌榜", "platform": "netease", "cover": "https://p2.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "updateFreq": "每天"},
	{"id": 3, "name": "原创榜", "platform": "netease", "cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "updateFreq": "每周"},
	{"id": 4, "name": "巅峰榜·热歌", "platform": "qq", "cover": "https://y.qq.com/mediastyle/qqmusic/images/logo.png", "updateFreq": "每天"},
	{"id": 5, "name": "酷狗 TOP500", "platform": "kugou", "cover": "https://www.kugou.com/img/logo.png", "updateFreq": "每天"},
	{"id": 6, "name": "欧美流行榜", "platform": "netease", "cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "updateFreq": "每周"},
	{"id": 7, "name": "华语金曲榜", "platform": "netease", "cover": "https://p2.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "updateFreq": "每周"},
	{"id": 8, "name": "电音榜", "platform": "netease", "cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "updateFreq": "每周"},
}

var hotPlaylistList = []map[string]interface{}{
	{"id": "3778678", "name": "热歌榜", "platform": "netease", "cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "songCount": 200},
	{"id": "440103454", "name": "欧美流行精选", "platform": "netease", "cover": "https://p2.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "songCount": 50},
	{"id": "505979160", "name": "深夜电台", "platform": "netease", "cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "songCount": 80},
	{"id": "21845217", "name": "电子律动", "platform": "netease", "cover": "https://p2.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "songCount": 60},
	{"id": "60198", "name": "华语经典", "platform": "netease", "cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "songCount": 100},
	{"id": "84953768", "name": "学习专注 Lo-Fi", "platform": "netease", "cover": "https://p2.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg", "songCount": 50},
}

func registerMetaRoutes(app *fiber.App) {
	// Banners (前端 probe + 首页轮播)
	app.Get("/api/banners", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"code": 0, "message": "ok", "data": bannerList})
	})

	// Charts list (首页榜单入口)
	app.Get("/api/charts", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"code": 0, "message": "ok", "data": chartList})
	})

	// Chart detail — 用 NetEase song detail 接口拉榜单前 N 条
	app.Get("/api/charts/:id", func(c *fiber.Ctx) error {
		id, _ := strconv.ParseInt(c.Params("id"), 10, 64)
		limit, _ := strconv.Atoi(c.Query("limit", "20"))
		chartName := "飙升榜"
		for _, c := range chartList {
			if c["id"] == id {
				chartName, _ = c["name"].(string)
				break
			}
		}
		// 简化: 返回固定曲目 (后续接 NetEase topListDetail)
		topSongs, _ := neTopListSongs(id, limit)
		return c.JSON(fiber.Map{
			"code":    0,
			"message": "ok",
			"data": map[string]interface{}{
				"id":    id,
				"name":  chartName,
				"cover": "https://p1.music.126.net/6y-UleORITEDbvrOLV0Q8A==/5639395138885805.jpg",
				"songs": topSongs,
			},
		})
	})

	// Hot playlists
	app.Get("/api/playlists/hot", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"code": 0, "message": "ok", "data": hotPlaylistList})
	})

	// Home aggregate (首页核心)
	app.Get("/api/home", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{
			"code":    0,
			"message": "ok",
			"data": map[string]interface{}{
				"banners":   bannerList,
				"charts":    chartList[:min(4, len(chartList))],
				"playlists": hotPlaylistList[:min(4, len(hotPlaylistList))],
			},
		})
	})
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// neTopListSongs — 拉网易云榜单详情 (尝试, 失败返回空)
func neTopListSongs(listId int64, limit int) ([]interface{}, error) {
	url := "https://music.163.com/api/playlist/detail?id=" + strconv.FormatInt(listId, 10) + "&updateTime=-1"
	body, err := httpGetJSON(url, "https://music.163.com/", "Mozilla/5.0")
	if err != nil {
		return []interface{}{}, nil // fallback empty
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return []interface{}{}, nil
	}
	res, _ := raw["result"].(map[string]interface{})
	tracks, _ := res["tracks"].([]interface{})
	if len(tracks) > limit {
		tracks = tracks[:limit]
	}
	out := make([]interface{}, 0, len(tracks))
	for _, t := range tracks {
		m, _ := t.(map[string]interface{})
		if m == nil {
			continue
		}
		out = append(out, parseSongNE(m))
	}
	return out, nil
}
