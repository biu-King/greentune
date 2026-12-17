package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.dto.AlbumDetailVO;
import com.greentune.service.AlbumService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/albums")
@RequiredArgsConstructor
public class AlbumController {

    private final AlbumService albumService;

    @GetMapping("/{id}")
    public Result<AlbumDetailVO> detail(@PathVariable Long id) {
        return Result.ok(albumService.detail(id));
    }
}
