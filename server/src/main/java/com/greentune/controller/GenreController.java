package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.dto.GenreNode;
import com.greentune.service.GenreService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/genres")
@RequiredArgsConstructor
public class GenreController {

    private final GenreService genreService;

    @GetMapping
    public Result<List<GenreNode>> tree(@RequestParam(required = false) String dimension) {
        return Result.ok(genreService.tree(dimension));
    }
}
