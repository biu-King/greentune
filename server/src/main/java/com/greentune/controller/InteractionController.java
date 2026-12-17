package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.service.InteractionService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** 点赞/关注/收藏 toggle，返回 {active: 切换后是否处于激活态} */
@RestController
@RequiredArgsConstructor
public class InteractionController {

    private final InteractionService interactionService;

    @PostMapping("/api/likes/{targetType}/{targetId}")
    public Result<Map<String, Object>> like(@PathVariable String targetType, @PathVariable Long targetId) {
        return Result.ok(Map.of("active", interactionService.toggleLike(targetId, targetType)));
    }

    @PostMapping("/api/follows/{targetType}/{targetId}")
    public Result<Map<String, Object>> follow(@PathVariable String targetType, @PathVariable Long targetId) {
        return Result.ok(Map.of("active", interactionService.toggleFollow(targetId, targetType)));
    }

    @PostMapping("/api/favorites/{targetType}/{targetId}")
    public Result<Map<String, Object>> favorite(@PathVariable String targetType, @PathVariable Long targetId) {
        return Result.ok(Map.of("active", interactionService.toggleFavorite(targetId, targetType)));
    }
}
