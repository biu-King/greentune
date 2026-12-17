package com.greentune.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.common.Result;
import com.greentune.dto.MvDetailVO;
import com.greentune.entity.Mv;
import com.greentune.service.MvService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/mvs")
@RequiredArgsConstructor
public class MvController {

    private final MvService mvService;

    @GetMapping
    public Result<Page<Mv>> page(@RequestParam(required = false) String category,
                                 @RequestParam(defaultValue = "1") long page,
                                 @RequestParam(defaultValue = "20") long size) {
        return Result.ok(mvService.page(category, page, size));
    }

    @GetMapping("/{id}")
    public Result<MvDetailVO> detail(@PathVariable Long id) {
        return Result.ok(mvService.detail(id));
    }
}
