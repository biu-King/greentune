package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.greentune.entity.UserFavorite;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface UserFavoriteMapper extends BaseMapper<UserFavorite> {

    /** 我的收藏歌曲（只读跨域查询） */
    @Select("SELECT s.id, s.name, s.sub_title, s.cover, s.duration, s.album_id, s.language, s.publish_date, "
            + "s.play_count, s.like_count, s.vip_flag "
            + "FROM t_user_favorite f "
            + "JOIN t_song s ON s.id = f.target_id AND s.deleted = 0 "
            + "WHERE f.deleted = 0 AND f.user_id = #{userId} AND f.target_type = #{targetType} "
            + "ORDER BY f.id DESC")
    List<Map<String, Object>> selectFavoriteSongs(@Param("userId") Long userId, @Param("targetType") String targetType);
}
