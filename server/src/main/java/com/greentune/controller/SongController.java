package com.greentune.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.common.Result;
import com.greentune.dto.LyricVO;
import com.greentune.dto.SongDetailVO;
import com.greentune.dto.SongSourceVO;
import com.greentune.dto.SongVO;
import com.greentune.service.SongService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/songs")
@RequiredArgsConstructor
public class SongController {

    private final SongService songService;

    @GetMapping
    public Result<Page<SongVO>> page(@RequestParam(required = false) String keyword,
                                     @RequestParam(required = false) String genre,
                                     @RequestParam(required = false) String language,
                                     @RequestParam(required = false) String sort,
                                     @RequestParam(defaultValue = "1") long page,
                                     @RequestParam(defaultValue = "20") long size) {
        return Result.ok(songService.page(keyword, genre, language, sort, page, size));
    }

    @GetMapping("/{id}")
    public Result<SongDetailVO> detail(@PathVariable Long id) {
        return Result.ok(songService.detail(id));
    }

    @GetMapping("/{id}/lyric")
    public Result<LyricVO> lyric(@PathVariable Long id) {
        return Result.ok(songService.lyric(id));
    }

    @GetMapping("/{id}/sources")
    public Result<List<SongSourceVO>> sources(@PathVariable Long id) {
        return Result.ok(songService.sources(id));
    }
}
