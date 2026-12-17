package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.greentune.entity.UserLike;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface UserLikeMapper extends BaseMapper<UserLike> {

    /** 点赞切换后同步歌曲 like_count（±1，下限 0） */
    @Update("UPDATE t_song SET like_count = GREATEST(like_count + #{delta}, 0), update_time = CURRENT_TIMESTAMP "
            + "WHERE id = #{id} AND deleted = 0")
    int syncSongLikeCount(@Param("id") Long id, @Param("delta") long delta);
}
