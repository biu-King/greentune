package main

import (
	"log"
	"os"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/compress"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/helmet"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
)

var startedAt = time.Now()

func main() {
	app := fiber.New(fiber.Config{
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 30 * time.Second,
		BodyLimit:    10 * 1024 * 1024, // 10MB (JSON bodies)
	})

	// Middleware
	app.Use(recover.New())
	app.Use(helmet.New())
	// JSON/文本响应 gzip（流式音频透传 Content-Type 为音频/视频, compress 默认跳过非可压缩类型）
	app.Use(compress.New(compress.Config{Level: compress.LevelBestSpeed}))
	app.Use(cors.New(cors.Config{
		AllowOrigins:  "*",
		AllowMethods:  "GET,HEAD,OPTIONS",
		AllowHeaders:  "Origin, Content-Type, Range, Accept",
		ExposeHeaders: "Content-Length, Content-Range, Content-Type, Accept-Ranges",
	}))
	app.Use(logger.New(logger.Config{
		TimeFormat: "15:04:05",
		TimeZone:   "Local",
	}))

	// Health
	app.Get("/api/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{
			"code": 0, "msg": "ok", "service": "greentune-go",
			"status": "UP", "uptimeSec": int64(time.Since(startedAt).Seconds()),
		})
	})

	// 按路由区分写超时: 流式音频放宽, 其余沿用全局 30s
	// 必须在 app.Listen 之前注册
	registerRouteTimeouts(app)

	// Banners / Charts / Playlists / Home
	registerMetaRoutes(app)

	// ===== NetEase =====
	netease := NewNetEaseService()
	app.Get("/api/netease/search", netease.HandlerSearch)
	app.Get("/api/netease/stream/:id", netease.HandlerStream)
	app.Get("/api/netease/lyric", netease.HandlerLyric)
	app.Get("/api/netease/song/:id", netease.HandlerSong)

	// ===== QQ =====
	qq := NewQqService()
	app.Get("/api/qq/chart", qq.HandlerChart)
	app.Get("/api/qq/stream/:mid", qq.HandlerStream)
	app.Get("/api/qq/lyric", qq.HandlerLyric)

	// ===== Kugou =====
	kg := NewKugouService()
	app.Get("/api/kugou/search", kg.HandlerSearch)
	app.Get("/api/kugou/stream/:hash", kg.HandlerStream)
	app.Get("/api/kugou/lyric", kg.HandlerLyric)

	// ===== 前端静态资源（打包进单容器）=====
	// assets 均带 ?v= 版本戳, 可安全长缓存; 入口 index.html 协商缓存防发版后吃旧页
	app.Static("/assets", "./public/assets", fiber.Static{
		MaxAge:    604800, // 7d, assets 均带 ?v= 版本戳
		Compress:  true,
		ByteRange: true,
	})
	app.Get("/index.html", func(c *fiber.Ctx) error {
		c.Set("Cache-Control", "no-cache")
		return c.SendFile("./public/index.html")
	})
	// 未知 /api/* 返回 JSON 404, 不再落到 SPA 兜底返回 index.html
	app.Use("/api", func(c *fiber.Ctx) error {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"code": 404, "msg": "not found"})
	})
	app.Get("/*", func(c *fiber.Ctx) error {
		c.Set("Cache-Control", "no-cache")
		return c.SendFile("./public/index.html")
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "9091"
	}
	log.Printf("Greentune Go server listening on :%s", port)
	log.Fatal(app.Listen(":" + port))
}
