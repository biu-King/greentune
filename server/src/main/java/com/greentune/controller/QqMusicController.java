package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.service.QqMusicService;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.function.Supplier;

/** QQ 音乐公开接口代理（全部为 GET 公开接口） */
@RestController
@RequestMapping("/api/qq")
@RequiredArgsConstructor
public class QqMusicController {

    private final QqMusicService qqMusicService;

    @GetMapping("/chart")
    public Result<QqMusicService.Chart> chart(
            @RequestParam(defaultValue = "4") long topId,
            @RequestParam(defaultValue = "10") int limit) {
        return call(() -> qqMusicService.chart(topId, limit));
    }

    @GetMapping("/playlists")
    public Result<QqMusicService.PlaylistList> playlists(
            @RequestParam(defaultValue = "8") int limit) {
        return call(() -> qqMusicService.playlists(limit));
    }

    @GetMapping("/playlist/{id}")
    public Result<QqMusicService.PlaylistDetail> playlist(@PathVariable String id) {
        return call(() -> qqMusicService.playlistDetail(id));
    }

    @GetMapping("/lyric")
    public Result<QqMusicService.Lyric> lyric(@RequestParam String songmid) {
        return call(() -> qqMusicService.lyric(songmid));
    }

    /** 音频流代理：二进制响应，不包 Result */
    @GetMapping("/stream/{songmid}")
    public void stream(@PathVariable String songmid,
                       @RequestHeader(value = "Range", required = false) String range,
                       HttpServletResponse response) throws IOException {
        qqMusicService.stream(songmid, range, response);
    }

    private <T> Result<T> call(Supplier<T> supplier) {
        try {
            return Result.ok(supplier.get());
        } catch (Exception e) {
            String msg = e.getMessage();
            if (msg == null || msg.isBlank()) {
                msg = e.getClass().getSimpleName();
            }
            return Result.fail(502, "QQ 音乐接口暂不可用: " + msg);
        }
    }
}
