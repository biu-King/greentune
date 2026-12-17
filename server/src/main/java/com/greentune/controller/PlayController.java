package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.service.PlayReportService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/play")
@RequiredArgsConstructor
public class PlayController {

    private final PlayReportService playReportService;

    /** 播放上报（登录可选：登录后额外写播放历史） */
    @PostMapping("/report")
    public Result<Map<String, Object>> report(@RequestBody Map<String, Object> body) {
        return Result.ok(playReportService.report(body));
    }
}
