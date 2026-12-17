package com.greentune.service;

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

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserMapper userMapper;
    private final UserFavoriteMapper favoriteMapper;
    private final UserFollowMapper followMapper;
    private final PlayHistoryMapper historyMapper;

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
        userMapper.updateById(u);
        u.setPasswordHash(null);
        return u;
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
