package com.greentune.common;

/** 当前请求登录态（拦截器写入，Controller 读取） */
public final class CurrentUser {

    public record Principal(Long id, String role) {}

    private static final ThreadLocal<Principal> HOLDER = new ThreadLocal<>();

    private CurrentUser() {}

    public static void set(Principal p) { HOLDER.set(p); }
    public static Principal get() { return HOLDER.get(); }
    public static void clear() { HOLDER.remove(); }

    public static Long id() {
        Principal p = HOLDER.get();
        if (p == null) throw new BizException(401, "请先登录");
        return p.id();
    }

    public static Long idOrNull() {
        Principal p = HOLDER.get();
        return p == null ? null : p.id();
    }

    public static void requireAdmin() {
        Principal p = HOLDER.get();
        if (p == null || !"admin".equals(p.role())) {
            throw new BizException(403, "需要管理员权限");
        }
    }
}
