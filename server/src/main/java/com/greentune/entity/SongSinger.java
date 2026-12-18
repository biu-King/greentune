package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import lombok.Data;

/** 歌曲-歌手关联表（联合主键 song_id+singer_id+role） */
@Data
@TableName("t_song_singer")
public class SongSinger {
    @TableId(type = IdType.INPUT)
    @TableField(exist = false)
    private Long rowId;
    private Long songId;
    private Long singerId;
    private String role;
}

