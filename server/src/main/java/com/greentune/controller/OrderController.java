package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.service.OrderService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
public class OrderController {

    private final OrderService orderService;

    @PostMapping("/api/orders")
    public Result<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
        return Result.ok(orderService.create(body));
    }

    @PostMapping("/api/orders/{id}/pay")
    public Result<Map<String, Object>> pay(@PathVariable Long id) {
        return Result.ok(orderService.pay(id));
    }

    @GetMapping("/api/vip/benefits")
    public Result<List<Map<String, Object>>> benefits() {
        return Result.ok(orderService.benefits());
    }
}
