package com.greentune.service;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 计数器/缓存抽象。gt.redis.enabled=true 走 Redis INCR，
 * 否则内存降级（开发零依赖，重启归零可接受，MySQL 计数兜底）。
 */
public interface CounterService {
    void incr(String key, long delta);
    long get(String key);
}

@Service
@ConditionalOnProperty(name = "gt.redis.enabled", havingValue = "true")
@RequiredArgsConstructor
class RedisCounterService implements CounterService {

    private final StringRedisTemplate redis;

    @Override
    public void incr(String key, long delta) {
        redis.opsForValue().increment(key, delta);
    }

    @Override
    public long get(String key) {
        String v = redis.opsForValue().get(key);
        return v == null ? 0 : Long.parseLong(v);
    }
}

@Service
@ConditionalOnProperty(name = "gt.redis.enabled", havingValue = "false", matchIfMissing = true)
class MemoryCounterService implements CounterService {

    private final Map<String, AtomicLong> map = new ConcurrentHashMap<>();

    @Override
    public void incr(String key, long delta) {
        map.computeIfAbsent(key, k -> new AtomicLong()).addAndGet(delta);
    }

    @Override
    public long get(String key) {
        AtomicLong v = map.get(key);
        return v == null ? 0 : v.get();
    }
}

/** 首页/榜单等整块 JSON 缓存（同样支持 Redis 或内存降级） */
@Service
@RequiredArgsConstructor
class HomeCacheService {

    private final ObjectProvider<CounterService> counters;
    private final ObjectProvider<StringRedisTemplate> redisProvider;
    private final Map<String, String> local = new ConcurrentHashMap<>();
    private final Map<String, Long> localExpire = new ConcurrentHashMap<>();

    public void put(String key, String json, long ttlSeconds) {
        StringRedisTemplate redis = redisProvider.getIfAvailable();
        if (redis != null) {
            redis.opsForValue().set("gt:cache:" + key, json, java.time.Duration.ofSeconds(ttlSeconds));
        } else {
            local.put(key, json);
            localExpire.put(key, System.currentTimeMillis() + ttlSeconds * 1000);
        }
    }

    public String get(String key) {
        StringRedisTemplate redis = redisProvider.getIfAvailable();
        if (redis != null) {
            return redis.opsForValue().get("gt:cache:" + key);
        }
        Long exp = localExpire.get(key);
        if (exp == null || exp < System.currentTimeMillis()) {
            local.remove(key);
            localExpire.remove(key);
            return null;
        }
        return local.get(key);
    }

    public void evict(String key) {
        StringRedisTemplate redis = redisProvider.getIfAvailable();
        if (redis != null) {
            redis.delete("gt:cache:" + key);
        }
        local.remove(key);
    }
}
