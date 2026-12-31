package com.greentune.config;

import com.greentune.common.AuthInterceptor;
import com.greentune.common.RateLimitInterceptor;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

@Configuration
@RequiredArgsConstructor
public class WebConfig implements WebMvcConfigurer {

    private final AuthInterceptor authInterceptor;
    private final RateLimitInterceptor rateLimitInterceptor;

    /** CORS 白名单（逗号分隔，支持 Spring 通配模式）；可用环境变量 GT_CORS_ALLOWED_ORIGINS 覆盖 */
    @org.springframework.beans.factory.annotation.Value(
            "${gt.cors.allowed-origins:https://biu-king.github.io,http://localhost:*,http://127.0.0.1:*,http://10.*:*,http://192.168.*:*,http://172.*:*,https://greentune.sealoshzh.site}")
    private String[] allowedOrigins;

    /**
     * Private Network Access：公网 HTTPS 页面（如 GitHub Pages）请求用户本机
     * http://localhost:9090 时，Chrome/Edge 要求预检响应携带
     * Access-Control-Allow-Private-Network: true，否则拦截。
     * 对所有 /api/** 响应（含 OPTIONS 预检）统一打上该头。
     */
    @Bean
    public FilterRegistrationBean<OncePerRequestFilter> privateNetworkHeaderFilter() {
        FilterRegistrationBean<OncePerRequestFilter> registration = new FilterRegistrationBean<>();
        registration.setFilter(new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(HttpServletRequest request,
                                            HttpServletResponse response,
                                            FilterChain filterChain) throws ServletException, IOException {
                response.setHeader("Access-Control-Allow-Private-Network", "true");
                filterChain.doFilter(request, response);
            }
        });
        registration.addUrlPatterns("/api/*");
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return registration;
    }

    /**
     * 入口文档不缓存：静态资源整体 7d 强缓存（assets 均带 ?v= 版本戳可安全长缓存），
     * 但 / 与 /index.html 若被缓存 7d，发版后用户会长期吃旧入口。此处单独改为协商缓存。
     */
    @Bean
    public FilterRegistrationBean<OncePerRequestFilter> indexNoCacheFilter() {
        FilterRegistrationBean<OncePerRequestFilter> registration = new FilterRegistrationBean<>();
        registration.setFilter(new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(HttpServletRequest request,
                                            HttpServletResponse response,
                                            FilterChain filterChain) throws ServletException, IOException {
                String path = request.getRequestURI();
                if ("/".equals(path) || "/index.html".equals(path)) {
                    response.setHeader("Cache-Control", "no-cache");
                }
                filterChain.doFilter(request, response);
            }
        });
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
        return registration;
    }

    /** 与 spring.web.resources.static-locations 同源，供入口文档专用 handler 使用 */
    @org.springframework.beans.factory.annotation.Value("${spring.web.resources.static-locations:file:./static/,classpath:/static/}")
    private String[] staticLocations;

    /**
     * 入口文档协商缓存。全局 7d cachecontrol 由资源处理器在响应阶段写入，
     * 过滤器提前 setHeader 会被其覆盖，必须在 handler 层用 setCacheControl 覆盖。
     *
     * ETag：Spring Boot 3.3 未暴露静态资源 ETag 开关（无 spring.web.resources.cache.use-etag），
     * 但 Spring 6.1 的 ResourceHandlerRegistration 支持 setEtagGenerator。
     * 这里按「文件最后修改时间 + 内容长度」生成弱校验 ETag：
     * 让客户端在带 If-None-Match 重校验时能拿到 304，避免重复传输整份 index.html。
     * 注意：ETag 只增强重校验能力，不改变缓存策略本身（index.html 仍是 no-cache）。
     */
    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/index.html")
                .addResourceLocations(staticLocations)
                .setCacheControl(CacheControl.noCache())
                .setEtagGenerator(WebConfig::weakEtag);

        // 其余静态资源（assets 等）：沿用 application.yml 的 7d 强缓存 + Last-Modified，
        // 额外补 ETag，使 If-None-Match 重校验同样能命中 304。
        registry.addResourceHandler("/**")
                .addResourceLocations(staticLocations)
                .setCacheControl(CacheControl.maxAge(7, TimeUnit.DAYS).cachePublic())
                .setUseLastModified(true)
                .setEtagGenerator(WebConfig::weakEtag);
    }

    /**
     * 生成弱校验 ETag：基于最后修改时间与内容长度。
     * 文件变更（改内容或改时间）都会导致 ETag 变化，客户端缓存随之失效。
     */
    private static String weakEtag(Resource resource) {
        try {
            long lastModified = resource.lastModified();
            long contentLength = resource.contentLength();
            if (lastModified <= 0 && contentLength <= 0) {
                return null;
            }
            return "W/\"" + Long.toHexString(lastModified) + "-" + Long.toHexString(contentLength) + "\"";
        } catch (IOException e) {
            return null;
        }
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        // 限流先于鉴权：仅保护登录/注册/管理登录与搜索入口（内存滑动窗口，单实例）
        registry.addInterceptor(rateLimitInterceptor)
                .addPathPatterns("/api/auth/login", "/api/auth/register", "/api/auth/admin-login",
                        "/api/search", "/api/search/suggest")
                .order(0);
        // 鉴权：GET 浏览公开（有 token 则解析个性化）、非 GET 需登录、/api/admin/** 需 admin
        registry.addInterceptor(authInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns("/api/auth/**")
                .order(1);
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        // 来源收敛为可配置白名单（gt.cors.allowed-origins / GT_CORS_ALLOWED_ORIGINS）：
        // 默认覆盖 GitHub Pages、本机与局域网开发、Sealos 域名，不再对任意 Origin 放行。
        registry.addMapping("/api/**")
                .allowedOriginPatterns(allowedOrigins)
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .maxAge(3600);
    }
}
