package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/** 歌单-标签关联表（联合主键 playlist_id+tag_id） */
@Data
@TableName("t_playlist_tag")
public class PlaylistTag {
    private Long playlistId;
    private Long tagId;
}
