package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.dto.PlaylistDetailVO;
import com.greentune.entity.Playlist;
import com.greentune.service.PlaylistService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/playlists")
@RequiredArgsConstructor
public class PlaylistController {

    private final PlaylistService playlistService;

    @GetMapping("/hot")
    public Result<List<Playlist>> hot(@RequestParam(defaultValue = "10") int limit) {
        return Result.ok(playlistService.hot(limit));
    }

    @GetMapping("/discover")
    public Result<List<Playlist>> discover(@RequestParam(required = false) String tag,
                                           @RequestParam(defaultValue = "20") int limit) {
        return Result.ok(playlistService.discover(tag, limit));
    }

    @GetMapping("/{id}")
    public Result<PlaylistDetailVO> detail(@PathVariable Long id) {
        return Result.ok(playlistService.detail(id));
    }
}
