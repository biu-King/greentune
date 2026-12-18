package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.dto.SuggestItem;
import com.greentune.service.SearchService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/search")
@RequiredArgsConstructor
public class SearchController {

    private final SearchService searchService;

    @GetMapping
    public Result<Map<String, Object>> search(@RequestParam String kw,
                                              @RequestParam(required = false) String type,
                                              @RequestParam(defaultValue = "1") long page,
                                              @RequestParam(defaultValue = "20") long size) {
        return Result.ok(searchService.search(kw, type, page, size));
    }

    @GetMapping("/suggest")
    public Result<List<SuggestItem>> suggest(@RequestParam String kw) {
        try {
            return Result.ok(searchService.suggest(kw));
        } catch (Exception e) {
            // H2 内存库空数据时 mapper 可能抛异常 → 降级返回空
            return Result.ok(List.of());
        }
    }
}
