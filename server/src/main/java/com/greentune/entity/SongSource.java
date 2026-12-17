package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableLogic;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("t_song_source")
public class SongSource {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long songId;
    private String quality;
    private Integer bitrate;
    private String format;
    private Long fileSize;
    private String url;
    private Integer needVip;
    private Integer status;
    private LocalDateTime createTime;
    private LocalDateTime updateTime;
    @TableLogic
    private Integer deleted;
}
