package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import lombok.Data;

/** 歌曲-标签(流派)关联表（联合主键 song_id+tag_id） */
@Data
@TableName("t_song_tag")
public class SongTag {
    @TableId(type = IdType.INPUT)
    @TableField(exist = false)
    private Long rowId;
    private Long songId;
    private Long tagId;
}

