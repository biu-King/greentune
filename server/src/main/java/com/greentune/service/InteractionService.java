package com.greentune.service;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.greentune.common.BizException;
import com.greentune.common.CurrentUser;
import com.greentune.entity.UserFavorite;
import com.greentune.entity.UserFollow;
import com.greentune.entity.UserLike;
import com.greentune.mapper.UserFavoriteMapper;
import com.greentune.mapper.UserFollowMapper;
import com.greentune.mapper.UserLikeMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class InteractionService {

    private static final Set<String> TARGET_TYPES = Set.of("song", "singer", "playlist", "user");

    private final UserLikeMapper likeMapper;
    private final UserFollowMapper followMapper;
    private final UserFavoriteMapper favoriteMapper;

    public boolean toggleLike(Long targetId, String targetType) {
        validateType(targetType);
        Long uid = CurrentUser.id();
        UserLike existing = firstLike(uid, targetType, targetId);
        if (existing != null) {
            likeMapper.deleteById(existing.getId());
            if ("song".equals(targetType)) {
                likeMapper.syncSongLikeCount(targetId, -1);
            }
            return false;
        }
        UserLike like = new UserLike();
        like.setUserId(uid);
        like.setTargetType(targetType);
        like.setTargetId(targetId);
        likeMapper.insert(like);
        if ("song".equals(targetType)) {
            likeMapper.syncSongLikeCount(targetId, 1);
        }
        return true;
    }

    @Transactional
    public boolean toggleFollow(Long targetId, String targetType) {
        validateType(targetType);
        Long uid = CurrentUser.id();
        QueryWrapper<UserFollow> q = relation(uid, targetType, targetId);
        List<UserFollow> list = followMapper.selectList(q);
        if (!list.isEmpty()) {
            followMapper.deleteById(list.get(0).getId());
            if ("singer".equals(targetType)) {
                followMapper.syncSingerFans(targetId, -1);
            }
            return false;
        }
        UserFollow follow = new UserFollow();
        follow.setUserId(uid);
        follow.setTargetType(targetType);
        follow.setTargetId(targetId);
        followMapper.insert(follow);
        if ("singer".equals(targetType)) {
            followMapper.syncSingerFans(targetId, 1);
        }
        return true;
    }

    public boolean toggleFavorite(Long targetId, String targetType) {
        validateType(targetType);
        Long uid = CurrentUser.id();
        QueryWrapper<UserFavorite> q = relation(uid, targetType, targetId);
        List<UserFavorite> list = favoriteMapper.selectList(q);
        if (!list.isEmpty()) {
            favoriteMapper.deleteById(list.get(0).getId());
            return false;
        }
        UserFavorite favorite = new UserFavorite();
        favorite.setUserId(uid);
        favorite.setTargetType(targetType);
        favorite.setTargetId(targetId);
        favoriteMapper.insert(favorite);
        return true;
    }

    private UserLike firstLike(Long uid, String targetType, Long targetId) {
        return likeMapper.selectList(relation(uid, targetType, targetId))
                .stream().findFirst().orElse(null);
    }

    private static <T> QueryWrapper<T> relation(Long uid, String targetType, Long targetId) {
        return new QueryWrapper<T>()
                .eq("user_id", uid)
                .eq("target_type", targetType)
                .eq("target_id", targetId)
                .orderByAsc("id")
                .last("LIMIT 1");
    }

    private static void validateType(String targetType) {
        if (targetType == null || !TARGET_TYPES.contains(targetType)) {
            throw new BizException(400, "不支持的目标类型: " + targetType);
        }
    }
}
