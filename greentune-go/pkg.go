package main

import (
	"crypto/sha1"
	"encoding/hex"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// ---- LRU 内存缓存 ----

type cacheEntry struct {
	value     []byte
	expireAt  time.Time
	hasString bool
	strValue  string
}

type lruCache struct {
	mu    sync.RWMutex
	items map[string]*cacheEntry
	ttl   time.Duration
	max   int
}

func newLRUCache(max int) *lruCache {
	return &lruCache{
		items: make(map[string]*cacheEntry),
		max:   max,
	}
}

func (c *lruCache) Set(key string, v []byte, ttl time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) >= c.max {
		// 淘汰最老的
		var oldest string
		var oldestTime time.Time
		first := true
		for k, e := range c.items {
			if first || e.expireAt.Before(oldestTime) {
				oldest = k
				oldestTime = e.expireAt
				first = false
			}
		}
		delete(c.items, oldest)
	}
	e := &cacheEntry{
		value:    v,
		expireAt: time.Now().Add(ttl),
	}
	c.items[key] = e
}

func (c *lruCache) SetString(key string, v string, ttl time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) >= c.max {
		var oldest string
		var oldestTime time.Time
		first := true
		for k, e := range c.items {
			if first || e.expireAt.Before(oldestTime) {
				oldest = k
				oldestTime = e.expireAt
				first = false
			}
		}
		delete(c.items, oldest)
	}
	c.items[key] = &cacheEntry{
		strValue:  v,
		hasString: true,
		expireAt:  time.Now().Add(ttl),
	}
}

func (c *lruCache) Get(key string) ([]byte, bool) {
	c.mu.RLock()
	e, ok := c.items[key]
	c.mu.RUnlock()
	if !ok {
		return nil, false
	}
	if time.Now().After(e.expireAt) {
		c.mu.Lock()
		delete(c.items, key)
		c.mu.Unlock()
		return nil, false
	}
	if e.hasString {
		return []byte(e.strValue), true
	}
	return e.value, true
}

func (c *lruCache) GetString(key string) (string, bool) {
	b, ok := c.Get(key)
	if !ok {
		return "", false
	}
	return string(b), true
}

func (c *lruCache) Invalidate(key string) {
	c.mu.Lock()
	delete(c.items, key)
	c.mu.Unlock()
}

// ---- HTTP 客户端 ----

var httpClient = &http.Client{
	Timeout: 12 * time.Second,
	Transport: &http.Transport{
		MaxIdleConns:        200,
		MaxIdleConnsPerHost: 50,
		IdleConnTimeout:     90 * time.Second,
	},
}

// streamClient 专用于音频流转发: http.Client.Timeout 覆盖整个响应体读取,
// 用它代理整曲下载会在 12s 处截断音频。此客户端不设总超时, 仅保留
// 连接/TLS/响应头阶段超时防挂死, 流本身交给客户端 Range 请求自然结束。
var streamClient = &http.Client{
	Transport: &http.Transport{
		DialContext: (&net.Dialer{
			Timeout:   10 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 15 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		MaxIdleConns:          200,
		MaxIdleConnsPerHost:   50,
		IdleConnTimeout:       90 * time.Second,
	},
}

func httpGetJSON(url, referer, ua string) ([]byte, error) {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	if ua != "" {
		req.Header.Set("User-Agent", ua)
	}
	if referer != "" {
		req.Header.Set("Referer", referer)
	}
	req.Header.Set("Accept", "application/json, text/plain, */*")

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, &httpStatusError{code: resp.StatusCode}
	}
	return io.ReadAll(resp.Body)
}

func httpGetRaw(url, referer, ua string) ([]byte, error) {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	if ua != "" {
		req.Header.Set("User-Agent", ua)
	}
	if referer != "" {
		req.Header.Set("Referer", referer)
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, &httpStatusError{code: resp.StatusCode}
	}
	return io.ReadAll(resp.Body)
}

// HttpStream 发起支持 Range 的流式请求
func HttpStream(url, rangeHeader, referer, ua string) (*http.Response, error) {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	if ua != "" {
		req.Header.Set("User-Agent", ua)
	}
	if referer != "" {
		req.Header.Set("Referer", referer)
	}
	if rangeHeader != "" {
		req.Header.Set("Range", rangeHeader)
	}
	req.Header.Set("Accept", "*/*")
	resp, err := streamClient.Do(req)
	if err != nil {
		return nil, err
	}
	return resp, nil
}

type httpStatusError struct {
	code int
}

func (e *httpStatusError) Error() string {
	return "HTTP " + itoa(e.code)
}

func itoa(i int) string {
	if i == 0 {
		return "0"
	}
	neg := i < 0
	if neg {
		i = -i
	}
	var buf [20]byte
	pos := len(buf)
	for i > 0 {
		pos--
		buf[pos] = byte('0' + i%10)
		i /= 10
	}
	if neg {
		pos--
		buf[pos] = '-'
	}
	return string(buf[pos:])
}

// ---- 工具函数 ----

func hashKey(s string) string {
	h := sha1.Sum([]byte(s))
	return hex.EncodeToString(h[:])[:16]
}

func cleanNull(s string) string {
	return strings.ReplaceAll(s, "\u0000", "")
}
