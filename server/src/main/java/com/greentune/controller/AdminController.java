package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.service.AdminService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 后台管理（/api/admin/** 由拦截器强制 admin 角色）。
 * module: songs | singers | albums | playlists | banners
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminController {

    private final AdminService adminService;

    @GetMapping("/{module}")
    public Result<Map<String, Object>> page(@PathVariable String module,
                                            @RequestParam(required = false) String kw,
                                            @RequestParam(required = false) Integer status,
                                            @RequestParam(defaultValue = "1") long page,
                                            @RequestParam(defaultValue = "20") long size) {
        return Result.ok(adminService.page(module, kw, status, page, size));
    }

    @PostMapping("/{module}")
    public Result<Map<String, Object>> create(@PathVariable String module,
                                              @RequestBody Map<String, Object> body) {
        return Result.ok(adminService.create(module, body));
    }

    @GetMapping("/{module}/{id}")
    public Result<Map<String, Object>> get(@PathVariable String module, @PathVariable Long id) {
        return Result.ok(adminService.get(module, id));
    }

    @PutMapping("/{module}/{id}")
    public Result<Map<String, Object>> update(@PathVariable String module, @PathVariable Long id,
                                              @RequestBody Map<String, Object> body) {
        return Result.ok(adminService.update(module, id, body));
    }

    @DeleteMapping("/{module}/{id}")
    public Result<Void> delete(@PathVariable String module, @PathVariable Long id) {
        adminService.delete(module, id);
        return Result.ok();
    }

    /** 上下架 */
    @PutMapping("/{module}/{id}/status")
    public Result<Void> updateStatus(@PathVariable String module, @PathVariable Long id,
                                     @RequestBody Map<String, Object> body) {
        Integer status = body.get("status") == null ? null : Integer.valueOf(String.valueOf(body.get("status")));
        adminService.updateStatus(module, id, status);
        return Result.ok();
    }

    // ---- 评论审核 ----

    @GetMapping("/comments")
    public Result<Map<String, Object>> comments(@RequestParam(defaultValue = "song") String type,
                                                @RequestParam(required = false) Integer status,
                                                @RequestParam(defaultValue = "1") long page,
                                                @RequestParam(defaultValue = "20") long size) {
        return Result.ok(adminService.pageComments(type, status, page, size));
    }

    @PutMapping("/comments/{id}/audit")
    public Result<Void> auditComment(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        String type = body.get("type") == null ? "song" : String.valueOf(body.get("type"));
        Integer status = body.get("status") == null ? null : Integer.valueOf(String.valueOf(body.get("status")));
        adminService.auditComment(type, id, status);
        return Result.ok();
    }

    // ---- 用户管理 ----

    @GetMapping("/users")
    public Result<Map<String, Object>> users(@RequestParam(required = false) String kw,
                                             @RequestParam(required = false) Integer status,
                                             @RequestParam(defaultValue = "1") long page,
                                             @RequestParam(defaultValue = "20") long size) {
        return Result.ok(adminService.pageUsers(kw, status, page, size));
    }

    /** 封禁/解封 */
    @PutMapping("/users/{id}/status")
    public Result<Void> userStatus(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        Integer status = body.get("status") == null ? null : Integer.valueOf(String.valueOf(body.get("status")));
        adminService.updateUserStatus(id, status);
        return Result.ok();
    }

    // ---- 仪表盘 ----

    @GetMapping("/dashboard")
    public Result<Map<String, Object>> dashboard() {
        return Result.ok(adminService.dashboard());
    }
}
