package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.dto.HomeVO;
import com.greentune.service.HomeService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/home")
@RequiredArgsConstructor
public class HomeController {

    private final HomeService homeService;

    @GetMapping
    public Result<HomeVO> home() {
        return Result.ok(homeService.home());
    }
}
