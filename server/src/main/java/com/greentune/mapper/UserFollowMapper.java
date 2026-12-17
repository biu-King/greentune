package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.greentune.entity.UserFollow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;
import java.util.Map;

@Mapper
public interface UserFollowMapper extends BaseMapper<UserFollow> {

    /** 关注歌手后同步 fans_count（±1，下限 0） */
    @Update("UPDATE t_singer SET fans_count = GREATEST(fans_count + #{delta}, 0), update_time = CURRENT_TIMESTAMP "
            + "WHERE id = #{id} AND deleted = 0")
    int syncSingerFans(@Param("id") Long id, @Param("delta") long delta);

    /** 我的关注列表（只读跨域查询） */
    @Select("SELECT s.id, s.name, s.name_en, s.avatar, s.gender, s.country, s.fans_count, s.album_count, s.genre_ids "
            + "FROM t_user_follow f "
            + "JOIN t_singer s ON s.id = f.target_id AND s.deleted = 0 "
            + "WHERE f.deleted = 0 AND f.user_id = #{userId} AND f.target_type = #{targetType} "
            + "ORDER BY f.id DESC")
    List<Map<String, Object>> selectFollowedSingers(@Param("userId") Long userId, @Param("targetType") String targetType);
}
