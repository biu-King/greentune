package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/** 歌曲-标签(流派)关联表（联合主键 song_id+tag_id） */
@Data
@TableName("t_song_tag")
public class SongTag {
    private Long songId;
    private Long tagId;
}
