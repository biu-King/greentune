package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.service.NetEaseService;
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

/** 网易云音乐公开接口代理（全部为 GET 公开接口） */
@RestController
@RequestMapping("/api/netease")
@RequiredArgsConstructor
public class NetEaseController {

    private final NetEaseService netEaseService;

    @GetMapping("/search")
    public Result<NetEaseService.SearchResult> search(
            @RequestParam(defaultValue = "") String kw,
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(defaultValue = "0") int offset) {
        return call(() -> netEaseService.search(kw, limit, offset));
    }

    @GetMapping("/lyric")
    public Result<NetEaseService.Lyric> lyric(@RequestParam long id) {
        return call(() -> netEaseService.lyric(id));
    }

    /** 音频流代理：二进制响应，不包 Result */
    @GetMapping("/stream/{id}")
    public void stream(@PathVariable long id,
                       @RequestHeader(value = "Range", required = false) String range,
                       HttpServletResponse response) throws IOException {
        netEaseService.stream(id, range, response);
    }

    @GetMapping("/artists")
    public Result<NetEaseService.ArtistList> artists(
            @RequestParam(defaultValue = "-1") String area,
            @RequestParam(defaultValue = "-1") String initial,
            @RequestParam(defaultValue = "30") int limit,
            @RequestParam(defaultValue = "0") int offset,
            @RequestParam(defaultValue = "1") int type) {
        return call(() -> netEaseService.artists(area, initial, limit, offset, type));
    }

    @GetMapping("/artist/{id}")
    public Result<NetEaseService.ArtistDetail> artist(@PathVariable long id) {
        return call(() -> netEaseService.artistDetail(id));
    }

    @GetMapping("/playlists")
    public Result<NetEaseService.PlaylistList> playlists(
            @RequestParam(defaultValue = "全部") String cat,
            @RequestParam(defaultValue = "12") int limit,
            @RequestParam(defaultValue = "0") int offset) {
        return call(() -> netEaseService.playlists(cat, limit, offset));
    }

    @GetMapping("/playlist/{id}")
    public Result<NetEaseService.PlaylistDetail> playlist(@PathVariable long id) {
        return call(() -> netEaseService.playlistDetail(id));
    }

    @GetMapping("/charts")
    public Result<NetEaseService.ChartList> charts() {
        return call(netEaseService::charts);
    }

    @GetMapping("/newsongs")
    public Result<NetEaseService.SongList> newsongs(@RequestParam(defaultValue = "20") int limit) {
        return call(() -> netEaseService.newsongs(limit));
    }

    @GetMapping("/song/{id}")
    public Result<NetEaseService.Song> song(@PathVariable long id) {
        return call(() -> netEaseService.song(id));
    }

    private <T> Result<T> call(Supplier<T> supplier) {
        try {
            return Result.ok(supplier.get());
        } catch (Exception e) {
            String msg = e.getMessage();
            if (msg == null || msg.isBlank()) {
                msg = e.getClass().getSimpleName();
            }
            return Result.fail(502, "网易云接口暂不可用: " + msg);
        }
    }
}
