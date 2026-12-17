package com.greentune.dto;

import com.greentune.entity.Banner;
import com.greentune.entity.Chart;
import com.greentune.entity.Playlist;
import com.greentune.entity.Singer;
import lombok.Data;

import java.util.List;

/** 首页聚合数据 */
@Data
public class HomeVO {
    private List<Banner> banners;
    private List<Playlist> playlists;
    private List<SongVO> newSongs;
    private List<SongVO> recommendSongs;
    private List<ChartTop> charts;
    private List<Singer> singers;

    /** 各榜单 top5 */
    @Data
    public static class ChartTop {
        private Chart chart;
        private List<ChartItemVO> items;
    }
}
