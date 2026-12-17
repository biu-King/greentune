package com.greentune.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.common.Result;
import com.greentune.dto.SingerDetail;
import com.greentune.dto.SongVO;
import com.greentune.entity.Album;
import com.greentune.entity.Mv;
import com.greentune.entity.Singer;
import com.greentune.service.SingerService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/singers")
@RequiredArgsConstructor
public class SingerController {

    private final SingerService singerService;

    @GetMapping
    public Result<Page<Singer>> page(@RequestParam(required = false) String letter,
                                     @RequestParam(required = false) String genre,
                                     @RequestParam(required = false) String sort,
                                     @RequestParam(defaultValue = "1") long page,
                                     @RequestParam(defaultValue = "20") long size) {
        return Result.ok(singerService.page(letter, genre, sort, page, size));
    }

    @GetMapping("/{id}")
    public Result<SingerDetail> detail(@PathVariable Long id) {
        return Result.ok(singerService.detail(id));
    }

    @GetMapping("/{id}/songs")
    public Result<List<SongVO>> songs(@PathVariable Long id) {
        return Result.ok(singerService.songs(id));
    }

    @GetMapping("/{id}/albums")
    public Result<List<Album>> albums(@PathVariable Long id) {
        return Result.ok(singerService.albums(id));
    }

    @GetMapping("/{id}/mvs")
    public Result<List<Mv>> mvs(@PathVariable Long id) {
        return Result.ok(singerService.mvs(id));
    }
}
