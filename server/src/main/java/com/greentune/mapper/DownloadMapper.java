package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.greentune.entity.Download;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface DownloadMapper extends BaseMapper<Download> {

    /** 取指定歌曲某音质音源 url（只读跨域查询） */
    @Select("SELECT url FROM t_song_source "
            + "WHERE deleted = 0 AND status = 1 AND song_id = #{songId} AND quality = #{quality} LIMIT 1")
    String selectSourceUrl(@Param("songId") Long songId, @Param("quality") String quality);
}
