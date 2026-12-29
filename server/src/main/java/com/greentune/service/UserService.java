package com.greentune.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.greentune.common.BizException;
import com.greentune.common.CurrentUser;
import com.greentune.entity.User;
import com.greentune.mapper.PlayHistoryMapper;
import com.greentune.mapper.UserFavoriteMapper;
import com.greentune.mapper.UserFollowMapper;
import com.greentune.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserMapper userMapper;
    private final UserFavoriteMapper favoriteMapper;
    private final UserFollowMapper followMapper;
    private final PlayHistoryMapper historyMapper;

    /** A2 2026-12-29 settings 允许的键白名单 */
    private static final Set<String> SETTINGS_KEYS = Set.of("theme", "skin", "bgPreset", "playerStyle", "spectrum");
    private static final int SETTINGS_MAX_BYTES = 4096;
    private static final ObjectMapper SETTINGS_MAPPER = new ObjectMapper();

    public User profile() {
        User u = userMapper.selectById(CurrentUser.id());
        if (u == null) {
            throw new BizException(404, "用户不存在");
        }
        u.setPasswordHash(null);
        return u;
    }

    public User updateProfile(Map<String, Object> body) {
        Long id = CurrentUser.id();
        User u = userMapper.selectById(id);
        if (u == null) {
            throw new BizException(404, "用户不存在");
        }
        if (body.get("nickname") != null) {
            String nickname = String.valueOf(body.get("nickname"));
            SensitiveWords.check(nickname);
            u.setNickname(nickname);
        }
        if (body.get("email") != null) {
            u.setEmail(String.valueOf(body.get("email")));
        }
        if (body.get("phone") != null) {
            u.setPhone(String.valueOf(body.get("phone")));
        }
        if (body.get("avatar") != null) {
            u.setAvatar(String.valueOf(body.get("avatar")));
        }
        if (body.get("gender") != null) {
            u.setGender(Integer.valueOf(String.valueOf(body.get("gender"))));
        }
        if (body.get("birthday") != null) {
            u.setBirthday(LocalDate.parse(String.valueOf(body.get("birthday"))));
        }
        if (body.get("signature") != null) {
            String signature = String.valueOf(body.get("signature"));
            SensitiveWords.check(signature);
            u.setSignature(signature);
        }
        if (body.get("settings") != null) {
            u.setSettings(validateSettings(body.get("settings")));
        }
        userMapper.updateById(u);
        u.setPasswordHash(null);
        return u;
    }

    /**
     * A2 2026-12-29 校验并规范化 settings:
     * - 必须是 JSON 对象;
     * - 仅允许 theme/skin/bgPreset/playerStyle/spectrum 五键, 未知键拒绝;
     * - 序列化后 ≤4KB, 超出拒绝。
     * 返回规范化后的 JSON 字符串(紧凑形式)。
     */
    private String validateSettings(Object raw) {
        Map<String, Object> map;
        try {
            map = SETTINGS_MAPPER.convertValue(raw, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            throw new BizException(400, "settings 必须是 JSON 对象");
        }
        for (String k : map.keySet()) {
            if (!SETTINGS_KEYS.contains(k)) {
                throw new BizException(400, "settings 含非法键: " + k);
            }
        }
        String json;
        try {
            json = SETTINGS_MAPPER.writeValueAsString(map);
        } catch (Exception e) {
            throw new BizException(400, "settings 序列化失败");
        }
        if (json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > SETTINGS_MAX_BYTES) {
            throw new BizException(400, "settings 超过 4KB 上限");
        }
        return json;
    }

    /** type: song（当前仅歌曲收藏支持联表展示） */
    public List<Map<String, Object>> favorites(String type) {
        String t = type == null || type.isBlank() ? "song" : type;
        if (!"song".equals(t)) {
            throw new BizException(400, "暂不支持的收藏类型: " + t);
        }
        return favoriteMapper.selectFavoriteSongs(CurrentUser.id(), t);
    }

    public List<Map<String, Object>> history(long limit) {
        return historyMapper.selectHistoryWithSong(CurrentUser.id(), Math.min(Math.max(limit, 1), 200));
    }

    public List<Map<String, Object>> playlists() {
        return userMapper.selectUserPlaylists(CurrentUser.id());
    }

    /** type: singer（关注列表当前仅歌手） */
    public List<Map<String, Object>> follows(String type) {
        String t = type == null || type.isBlank() ? "singer" : type;
        if (!"singer".equals(t)) {
            throw new BizException(400, "暂不支持的关注类型: " + t);
        }
        return followMapper.selectFollowedSingers(CurrentUser.id(), t);
    }
}
