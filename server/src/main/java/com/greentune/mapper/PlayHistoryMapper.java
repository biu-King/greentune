package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.greentune.entity.PlayHistory;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface PlayHistoryMapper extends BaseMapper<PlayHistory> {

    /** 播放历史（join 歌名封面，只读跨域查询） */
    @Select("SELECT h.id, h.song_id, h.play_time, h.duration_played, h.complete_flag, "
            + "s.name AS song_name, s.cover, s.duration, s.album_id "
            + "FROM t_play_history h "
            + "LEFT JOIN t_song s ON s.id = h.song_id AND s.deleted = 0 "
            + "WHERE h.deleted = 0 AND h.user_id = #{userId} "
            + "ORDER BY h.id DESC LIMIT #{limit}")
    List<Map<String, Object>> selectHistoryWithSong(@Param("userId") Long userId, @Param("limit") long limit);
}
