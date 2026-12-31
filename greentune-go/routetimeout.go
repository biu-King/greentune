package main

import (
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/valyala/fasthttp"
)

// 写超时策略:
//   - 非流式路由沿用全局 WriteTimeout(30s), 避免 JSON/元数据接口被慢客户端长期占用。
//   - 流式音频路由(/api/*/stream/*)单独放宽到 streamWriteTimeout。
//
// 原因: fasthttp 的 WriteTimeout 是「响应体写出」的总 deadline, 在 handler 返回之后
// 才设置(server.go: writeTimeout -> SetWriteDeadline), 因此覆盖整个响应体写盘。
// 一首 5-8 分钟的音频在慢速移动网络下写出耗时远超 30s, 会被服务端主动掐断,
// 客户端表现为音频中途截断。实测分块写场景下 30s deadline 会准时 i/o timeout
// 并只送出部分字节。
//
// 这里用 fasthttp 的 HeaderReceived 回调按请求覆盖写超时:
// 返回的 RequestConfig.WriteTimeout > 0 时覆盖全局值, = 0 表示沿用全局
// (server.go: if reqConf.WriteTimeout > 0 { writeTimeout = reqConf.WriteTimeout }
// else { writeTimeout = s.WriteTimeout })。
//
// 上游取流阶段的防挂死保护由 pkg.go 的 streamClient 独立承担
// (Dial 10s / TLS 10s / ResponseHeaderTimeout 15s), 不设总超时,
// 因此放宽写超时不会让请求无限期占用连接。
const (
	// nonStreamWriteTimeout 非流式路由写超时, 与全局 WriteTimeout 一致。
	nonStreamWriteTimeout = 30 * time.Second
	// streamWriteTimeout 流式音频路由写超时。
	// 取 10 分钟: 按 500KB/s 的极慢移动网络, 8 分钟(约 30MB)音频写出需约 60s;
	// 10 分钟可覆盖更长的曲目并留出余量, 同时不会让连接无限占用。
	streamWriteTimeout = 10 * time.Minute
)

// registerRouteTimeouts 按路由注册写超时覆盖, 必须在 app.Listen 之前调用。
func registerRouteTimeouts(app *fiber.App) {
	server := app.Server()
	server.HeaderReceived = func(h *fasthttp.RequestHeader) fasthttp.RequestConfig {
		if isStreamRequest(h.RequestURI()) {
			return fasthttp.RequestConfig{WriteTimeout: streamWriteTimeout}
		}
		return fasthttp.RequestConfig{WriteTimeout: nonStreamWriteTimeout}
	}
}

// isStreamRequest 判断是否为流式音频路由。
func isStreamRequest(uri []byte) bool {
	return strings.Contains(string(uri), "/stream/")
}
