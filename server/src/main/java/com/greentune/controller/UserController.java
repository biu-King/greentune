package com.greentune.controller;

import com.greentune.common.Result;
import com.greentune.entity.User;
import com.greentune.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/user")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;

    @GetMapping("/profile")
    public Result<User> profile() {
        return Result.ok(userService.profile());
    }

    @PutMapping("/profile")
    public Result<User> updateProfile(@RequestBody Map<String, Object> body) {
        return Result.ok(userService.updateProfile(body));
    }

    @GetMapping("/favorites")
    public Result<List<Map<String, Object>>> favorites(@RequestParam(defaultValue = "song") String type) {
        return Result.ok(userService.favorites(type));
    }

    @GetMapping("/history")
    public Result<List<Map<String, Object>>> history(@RequestParam(defaultValue = "50") long limit) {
        return Result.ok(userService.history(limit));
    }

    @GetMapping("/playlists")
    public Result<List<Map<String, Object>>> playlists() {
        return Result.ok(userService.playlists());
    }

    @GetMapping("/follows")
    public Result<List<Map<String, Object>>> follows(@RequestParam(defaultValue = "singer") String type) {
        return Result.ok(userService.follows(type));
    }
}
