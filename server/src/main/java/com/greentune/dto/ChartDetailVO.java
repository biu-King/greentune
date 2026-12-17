package com.greentune.dto;

import com.greentune.entity.Chart;
import lombok.Data;

import java.time.LocalDate;
import java.util.List;

/** 榜单某期快照 */
@Data
public class ChartDetailVO {
    private Chart chart;
    /** 实际返回的快照日期 */
    private LocalDate date;
    private List<ChartItemVO> items;
}
