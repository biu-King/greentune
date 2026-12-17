package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableLogic;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@TableName("t_song")
public class Song {
    @TableId(type = IdType.AUTO)
    private Long id;
    private String name;
    private String subTitle;
    private String alias;
    private Long albumId;
    private Integer duration;
    private Integer bpm;
    private String musicKey;
    private String language;
    private LocalDate publishDate;
    private String cover;
    private String copyrightOwner;
    private String regionLimit;
    private Integer vipFlag;
    private Long playCount;
    private Long likeCount;
    private Integer mvCount;
    private Integer status;
    private LocalDateTime createTime;
    private LocalDateTime updateTime;
    @TableLogic
    private Integer deleted;
}
