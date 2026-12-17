package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableLogic;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@TableName("t_chart_snapshot")
public class ChartSnapshot {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long chartId;
    private LocalDate snapshotDate;
    /** rank 是 MySQL 8 保留字，反引号转义（H2 MySQL 模式同样兼容） */
    @TableField("`rank`")
    private Integer rank;
    private Long songId;
    private Integer prevRank;
    private Integer weeksOnChart;
    private LocalDateTime createTime;
    private LocalDateTime updateTime;
    @TableLogic
    private Integer deleted;
}
