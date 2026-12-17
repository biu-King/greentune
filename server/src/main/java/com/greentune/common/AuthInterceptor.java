package com.greentune.common;

import io.jsonwebtoken.Claims;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 鉴权策略:
 * - 所有 GET 浏览接口公开（解析 token 若存在，供个性化字段使用）
 * - 非 GET /api/** 需要登录
 * - /api/admin/** 任意方法需要 admin 角色
 */
@Component
@RequiredArgsConstructor
public class AuthInterceptor implements HandlerInterceptor {

    private final JwtUtil jwtUtil;

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
        // CORS 预检请求一律放行，由 Spring MVC CORS 处理并返回跨域头，避免未登录抛 401/500
        if ("OPTIONS".equalsIgnoreCase(req.getMethod())) {
            return true;
        }
        String auth = req.getHeader("Authorization");
        if (auth != null && auth.startsWith("Bearer ")) {
            Claims c = jwtUtil.parse(auth.substring(7));
            if (c != null) {
                CurrentUser.set(new CurrentUser.Principal(
                        Long.valueOf(c.getSubject()), c.get("role", String.class)));
            }
        }
        String path = req.getRequestURI();
        boolean isGet = "GET".equalsIgnoreCase(req.getMethod());
        if (path.startsWith("/api/admin/")) {
            CurrentUser.requireAdmin();
            return true;
        }
        if (!isGet && path.startsWith("/api/")) {
            CurrentUser.id(); // 未登录抛 401
        }
        return true;
    }

    @Override
    public void afterCompletion(HttpServletRequest req, HttpServletResponse res,
                                Object handler, Exception ex) {
        CurrentUser.clear();
    }
}
