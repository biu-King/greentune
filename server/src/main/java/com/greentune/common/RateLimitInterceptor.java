package com.greentune.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 轻量内存滑动窗口限流（单实例足够；水平扩多实例时应换成 Redis 实现）。
 * 仅保护登录/注册/管理登录与搜索等高价值入口，按「客户端 IP + 限流组」计数，
 * 不改动既有鉴权主链路；OPTIONS 预检一律放行。
 */
@Component
public class RateLimitInterceptor implements HandlerInterceptor {

    /** key = group + '|' + ip，value = 当前窗口内的请求时间戳队列 */
    private final ConcurrentHashMap<String, Deque<Long>> windows = new ConcurrentHashMap<>();

    private static final long AUTH_WINDOW_MS = 60_000L;
    private static final int AUTH_MAX = 12;
    private static final long SEARCH_WINDOW_MS = 60_000L;
    private static final int SEARCH_MAX = 180;

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) throws Exception {
        if ("OPTIONS".equalsIgnoreCase(req.getMethod())) {
            return true;
        }
        String path = req.getRequestURI();
        String group = groupOf(path);
        if (group == null) {
            return true;
        }
        boolean auth = "auth".equals(group);
        long window = auth ? AUTH_WINDOW_MS : SEARCH_WINDOW_MS;
        int max = auth ? AUTH_MAX : SEARCH_MAX;

        String key = group + "|" + clientIp(req);
        long now = System.currentTimeMillis();
        Deque<Long> dq = windows.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (dq) {
            while (!dq.isEmpty() && now - dq.peekFirst() > window) {
                dq.pollFirst();
            }
            if (dq.size() >= max) {
                writeTooMany(res);
                return false;
            }
            dq.addLast(now);
        }
        // 一次性海量 IP 时的保守保护：键数超阈值整体清空（仅重置限流窗口，不影响业务数据）
        if (windows.size() > 5000) {
            windows.clear();
        }
        return true;
    }

    private String groupOf(String path) {
        if ("/api/auth/login".equals(path) || "/api/auth/register".equals(path)
                || "/api/auth/admin-login".equals(path)) {
            return "auth";
        }
        if (path != null && path.startsWith("/api/search")) {
            return "search";
        }
        return null;
    }

    /** 反代/网关后优先取 X-Forwarded-For 首段与 X-Real-IP；直连取 remoteAddr */
    private String clientIp(HttpServletRequest req) {
        String xff = req.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            int comma = xff.indexOf(',');
            return (comma > 0 ? xff.substring(0, comma) : xff).trim();
        }
        String real = req.getHeader("X-Real-IP");
        if (real != null && !real.isBlank()) {
            return real.trim();
        }
        return req.getRemoteAddr();
    }

    private void writeTooMany(HttpServletResponse res) throws Exception {
        res.setStatus(429);
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding(StandardCharsets.UTF_8.name());
        res.setHeader("Retry-After", "60");
        res.getWriter().write("{\"code\":429,\"message\":\"操作过于频繁，请稍后再试\",\"data\":null}");
    }
}
