package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/** 歌单-歌曲关联表（联合主键 playlist_id+song_id） */
@Data
@TableName("t_playlist_song")
public class PlaylistSong {
    private Long playlistId;
    private Long songId;
    private Integer sort;
    private String recommendNote;
}
