package com.greentune.dto;

import lombok.Data;

/** 榜单条目：名次信息 + 歌曲信息 */
@Data
public class ChartItemVO {
    private Integer rank;
    private Integer prevRank;
    private Integer weeksOnChart;
    private SongVO song;
}
