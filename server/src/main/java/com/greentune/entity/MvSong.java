package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/** MV-歌曲关联表（联合主键 mv_id+song_id） */
@Data
@TableName("t_mv_song")
public class MvSong {
    private Long mvId;
    private Long songId;
}
