package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.common.BizException;
import com.greentune.dto.ChartDetailVO;
import com.greentune.dto.ChartItemVO;
import com.greentune.dto.HomeVO;
import com.greentune.entity.Chart;
import com.greentune.entity.Singer;
import com.greentune.entity.Song;
import com.greentune.mapper.SingerMapper;
import com.greentune.mapper.SongMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

@Service
@RequiredArgsConstructor
public class HomeService {

    private static final long TTL_MS = 60_000L;
    private static final int TOP = 10;

    private final BannerService bannerService;
    private final PlaylistService playlistService;
    private final ChartService chartService;
    private final SongMapper songMapper;
    private final SingerMapper singerMapper;
    private final SongService songService;

    private final AtomicReference<Cache> cache = new AtomicReference<>();

    /** 首页聚合数据，带 60s TTL 进程内缓存 */
    public HomeVO home() {
        Cache c = cache.get();
        long now = System.currentTimeMillis();
        if (c != null && c.expireAt() > now) {
            return c.value();
        }
        HomeVO vo = build();
        cache.set(new Cache(vo, now + TTL_MS));
        return vo;
    }

    private HomeVO build() {
        HomeVO vo = new HomeVO();
        vo.setBanners(bannerService.listActive());
        vo.setPlaylists(playlistService.hot(TOP));
        List<Song> newSongs = songMapper.selectList(Wrappers.<Song>lambdaQuery()
                .eq(Song::getStatus, 1)
                .orderByDesc(Song::getPublishDate).orderByDesc(Song::getId)
                .last("LIMIT " + TOP));
        vo.setNewSongs(songService.toVOs(newSongs));
        List<Song> hotSongs = songMapper.selectList(Wrappers.<Song>lambdaQuery()
                .eq(Song::getStatus, 1)
                .orderByDesc(Song::getPlayCount).orderByDesc(Song::getId)
                .last("LIMIT " + TOP));
        vo.setRecommendSongs(songService.toVOs(hotSongs));
        List<HomeVO.ChartTop> charts = new ArrayList<>();
        for (Chart chart : chartService.list()) {
            HomeVO.ChartTop top = new HomeVO.ChartTop();
            top.setChart(chart);
            List<ChartItemVO> items;
            try {
                ChartDetailVO detail = chartService.detail(chart.getId(), null);
                items = detail.getItems();
            } catch (BizException e) {
                items = List.of();
            }
            top.setItems(items == null ? List.of()
                    : new ArrayList<>(items.subList(0, Math.min(5, items.size()))));
            charts.add(top);
        }
        vo.setCharts(charts);
        vo.setSingers(singerMapper.selectList(Wrappers.<Singer>lambdaQuery()
                .eq(Singer::getStatus, 1)
                .orderByDesc(Singer::getFansCount).orderByDesc(Singer::getId)
                .last("LIMIT " + TOP)));
        return vo;
    }

    private record Cache(HomeVO value, long expireAt) {
    }
}
