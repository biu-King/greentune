package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/** 歌曲-歌手关联表（联合主键 song_id+singer_id+role） */
@Data
@TableName("t_song_singer")
public class SongSinger {
    private Long songId;
    private Long singerId;
    private String role;
}
