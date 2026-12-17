package com.greentune.controller;

import com.greentune.common.BizException;
import com.greentune.common.Result;
import com.greentune.service.CommentService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/comments")
@RequiredArgsConstructor
public class CommentController {

    private final CommentService commentService;

    @PostMapping
    public Result<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
        return Result.ok(commentService.create(body));
    }

    @GetMapping
    public Result<Map<String, Object>> list(@RequestParam(required = false) Long songId,
                                            @RequestParam(required = false) Long playlistId,
                                            @RequestParam(defaultValue = "1") long page,
                                            @RequestParam(defaultValue = "20") long size) {
        if (playlistId != null) {
            return Result.ok(commentService.listByPlaylist(playlistId, page, size));
        }
        if (songId == null) {
            throw new BizException(400, "songId 或 playlistId 必填其一");
        }
        return Result.ok(commentService.listBySong(songId, page, size));
    }
}
