package com.greentune.controller;

import com.greentune.common.Result;
import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 健康检查: GET /api/health → {status:UP/DEGRADED, db, dbPingMs, profile, uptimeMs, ts}。
 * DB 异常不抛出（降级返回 DEGRADED），供部署探针与运维巡检使用。
 */
@RestController
public class HealthController {

    private static final long START_MS = System.currentTimeMillis();

    private final DataSource dataSource;
    private final Environment environment;

    public HealthController(DataSource dataSource, Environment environment) {
        this.dataSource = dataSource;
        this.environment = environment;
    }

    @GetMapping("/api/health")
    public Result<Map<String, Object>> health() {
        boolean dbUp = false;
        long dbPingMs = -1;
        long t0 = System.nanoTime();
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("SELECT 1");
            dbUp = true;
            dbPingMs = (System.nanoTime() - t0) / 1_000_000;
        } catch (Exception ignored) {
            // 数据库不可用: 返回 DEGRADED, 不抛异常刷错误栈
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("status", dbUp ? "UP" : "DEGRADED");
        data.put("db", dbUp ? "UP" : "DOWN");
        data.put("dbPingMs", dbPingMs);
        data.put("profile", String.join(",", environment.getActiveProfiles()));
        data.put("uptimeMs", System.currentTimeMillis() - START_MS);
        data.put("ts", System.currentTimeMillis());
        return Result.ok(data);
    }
}
