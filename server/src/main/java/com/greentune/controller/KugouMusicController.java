package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.service.KugouMusicService;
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

/** 酷狗音乐公开接口代理（全部为 GET 公开接口） */
@RestController
@RequestMapping("/api/kugou")
@RequiredArgsConstructor
public class KugouMusicController {

    private final KugouMusicService kugouMusicService;

    @GetMapping("/search")
    public Result<KugouMusicService.SearchList> search(
            @RequestParam String kw,
            @RequestParam(defaultValue = "20") int limit) {
        return call(() -> kugouMusicService.search(kw, limit));
    }

    @GetMapping("/lyric")
    public Result<KugouMusicService.Lyric> lyric(
            @RequestParam(required = false) String hash,
            @RequestParam(defaultValue = "0") int duration,
            @RequestParam(required = false) String keyword) {
        return call(() -> kugouMusicService.lyric(hash, duration, keyword));
    }

    /** 音频流代理：二进制响应，不包 Result */
    @GetMapping("/stream/{hash}")
    public void stream(@PathVariable String hash,
                       @RequestHeader(value = "Range", required = false) String range,
                       HttpServletResponse response) throws IOException {
        kugouMusicService.stream(hash, range, response);
    }

    private <T> Result<T> call(Supplier<T> supplier) {
        try {
            return Result.ok(supplier.get());
        } catch (Exception e) {
            String msg = e.getMessage();
            if (msg == null || msg.isBlank()) {
                msg = e.getClass().getSimpleName();
            }
            return Result.fail(502, "酷狗音乐接口暂不可用: " + msg);
        }
    }
}
