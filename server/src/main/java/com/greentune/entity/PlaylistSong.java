package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import lombok.Data;

/** 歌单-歌曲关联表（联合主键 playlist_id+song_id） */
@Data
@TableName("t_playlist_song")
public class PlaylistSong {
    @TableId(type = IdType.INPUT)
    @TableField(exist = false)
    private Long rowId;
    private Long playlistId;
    private Long songId;
    private Integer sort;
    private String recommendNote;
}

