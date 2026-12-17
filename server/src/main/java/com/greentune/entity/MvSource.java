package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/** MV 多清晰度源（联合主键 mv_id+quality） */
@Data
@TableName("t_mv_source")
public class MvSource {
    private Long mvId;
    private String quality;
    private String url;
}
