package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import lombok.Data;

/** MV 多清晰度源（联合主键 mv_id+quality） */
@Data
@TableName("t_mv_source")
public class MvSource {
    @TableId(type = IdType.INPUT)
    @TableField(exist = false)
    private Long rowId;
    private Long mvId;
    private String quality;
    private String url;
}

