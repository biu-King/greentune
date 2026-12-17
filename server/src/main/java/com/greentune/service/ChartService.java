package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.common.BizException;
import com.greentune.dto.ChartDetailVO;
import com.greentune.dto.ChartItemVO;
import com.greentune.dto.SongVO;
import com.greentune.entity.Chart;
import com.greentune.entity.ChartSnapshot;
import com.greentune.entity.Song;
import com.greentune.mapper.ChartMapper;
import com.greentune.mapper.ChartSnapshotMapper;
import com.greentune.mapper.SongMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ChartService {

    private final ChartMapper chartMapper;
    private final ChartSnapshotMapper chartSnapshotMapper;
    private final SongMapper songMapper;
    private final SongService songService;

    public List<Chart> list() {
        return chartMapper.selectList(Wrappers.<Chart>lambdaQuery().orderByAsc(Chart::getId));
    }

    public Chart get(Long id) {
        Chart c = chartMapper.selectById(id);
        if (c == null) {
            throw new BizException(404, "榜单不存在");
        }
        return c;
    }

    /** 榜单某期快照；date 为空取最新 snapshot_date */
    public ChartDetailVO detail(Long id, LocalDate date) {
        Chart chart = get(id);
        LocalDate target = date;
        if (target == null) {
            ChartSnapshot latest = chartSnapshotMapper.selectOne(Wrappers.<ChartSnapshot>lambdaQuery()
                    .eq(ChartSnapshot::getChartId, id)
                    .orderByDesc(ChartSnapshot::getSnapshotDate)
                    .last("LIMIT 1"));
            if (latest == null) {
                throw new BizException(404, "榜单暂无快照数据");
            }
            target = latest.getSnapshotDate();
        }
        List<ChartSnapshot> snaps = chartSnapshotMapper.selectList(Wrappers.<ChartSnapshot>lambdaQuery()
                .eq(ChartSnapshot::getChartId, id).eq(ChartSnapshot::getSnapshotDate, target)
                .orderByAsc(ChartSnapshot::getRank));
        ChartDetailVO vo = new ChartDetailVO();
        vo.setChart(chart);
        vo.setDate(target);
        if (snaps.isEmpty()) {
            vo.setItems(List.of());
            return vo;
        }
        List<Long> songIds = snaps.stream().map(ChartSnapshot::getSongId).distinct().toList();
        Map<Long, Song> songMap = new HashMap<>();
        for (Song s : songMapper.selectBatchIds(songIds)) {
            songMap.put(s.getId(), s);
        }
        List<Song> ordered = new ArrayList<>();
        for (ChartSnapshot s : snaps) {
            Song song = songMap.get(s.getSongId());
            if (song != null) {
                ordered.add(song);
            }
        }
        Map<Long, SongVO> voMap = new HashMap<>();
        for (SongVO v : songService.toVOs(ordered)) {
            voMap.put(v.getId(), v);
        }
        List<ChartItemVO> items = new ArrayList<>();
        for (ChartSnapshot s : snaps) {
            SongVO song = voMap.get(s.getSongId());
            if (song == null) {
                continue;
            }
            ChartItemVO item = new ChartItemVO();
            item.setRank(s.getRank());
            item.setPrevRank(s.getPrevRank());
            item.setWeeksOnChart(s.getWeeksOnChart());
            item.setSong(song);
            items.add(item);
        }
        vo.setItems(items);
        return vo;
    }
}
