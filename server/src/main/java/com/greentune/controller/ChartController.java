package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.dto.ChartDetailVO;
import com.greentune.entity.Chart;
import com.greentune.service.ChartService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/charts")
@RequiredArgsConstructor
public class ChartController {

    private final ChartService chartService;

    @GetMapping
    public Result<List<Chart>> list() {
        return Result.ok(chartService.list());
    }

    @GetMapping("/{id}")
    public Result<ChartDetailVO> detail(@PathVariable Long id,
                                        @RequestParam(required = false)
                                        @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return Result.ok(chartService.detail(id, date));
    }
}
