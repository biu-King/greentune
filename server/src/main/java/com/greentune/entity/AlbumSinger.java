package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/** 专辑-歌手关联表（联合主键，无独立 id） */
@Data
@TableName("t_album_singer")
public class AlbumSinger {
    private Long albumId;
    private Long singerId;
}
