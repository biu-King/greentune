package main

import (
	"log"
	"os"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/helmet"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
)

func main() {
	app := fiber.New(fiber.Config{
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 30 * time.Second,
		BodyLimit:    10 * 1024 * 1024, // 10MB (JSON bodies)
	})

	// Middleware
	app.Use(recover.New())
	app.Use(helmet.New())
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
		return c.JSON(fiber.Map{"code": 0, "msg": "ok", "service": "greentune-go"})
	})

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
	app.Static("/assets", "./public/assets")
	app.Get("/*", func(c *fiber.Ctx) error {
		return c.SendFile("./public/index.html")
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "9091"
	}
	log.Printf("Greentune Go server listening on :%s", port)
	log.Fatal(app.Listen(":" + port))
}
