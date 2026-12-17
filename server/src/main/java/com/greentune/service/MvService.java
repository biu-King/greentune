package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.common.BizException;
import com.greentune.dto.MvDetailVO;
import com.greentune.entity.Mv;
import com.greentune.entity.MvSource;
import com.greentune.entity.MvSong;
import com.greentune.entity.Song;
import com.greentune.mapper.MvMapper;
import com.greentune.mapper.MvSongMapper;
import com.greentune.mapper.MvSourceMapper;
import com.greentune.mapper.SongMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.List;

@Service
@RequiredArgsConstructor
public class MvService {

    private final MvMapper mvMapper;
    private final MvSourceMapper mvSourceMapper;
    private final MvSongMapper mvSongMapper;
    private final SongMapper songMapper;
    private final SongService songService;

    /** 分页列表；category 兼容曲风 id/名称（经关联歌曲的标签筛选） */
    public Page<Mv> page(String category, long page, long size) {
        var w = Wrappers.<Mv>lambdaQuery().eq(Mv::getStatus, 1);
        if (StringUtils.hasText(category)) {
            List<Long> songIds = songService.songIdsByTag(genreId(category));
            if (songIds.isEmpty()) {
                return new Page<>(page, size);
            }
            List<Long> mvIds = mvSongMapper.selectList(Wrappers.<MvSong>lambdaQuery().in(MvSong::getSongId, songIds))
                    .stream().map(MvSong::getMvId).distinct().toList();
            if (mvIds.isEmpty()) {
                return new Page<>(page, size);
            }
            w.in(Mv::getId, mvIds);
        }
        w.orderByDesc(Mv::getPlayCount).orderByDesc(Mv::getPublishDate);
        return mvMapper.selectPage(new Page<>(page, size), w);
    }

    private Long genreId(String category) {
        Long gid = null;
        try {
            gid = Long.parseLong(category.trim());
        } catch (NumberFormatException ignored) {
        }
        return gid;
    }

    /** 详情：mv + 清晰度源 + 关联歌曲 */
    public MvDetailVO detail(Long id) {
        Mv mv = mvMapper.selectById(id);
        if (mv == null) {
            throw new BizException(404, "MV不存在");
        }
        MvDetailVO vo = new MvDetailVO();
        vo.setMv(mv);
        vo.setSources(mvSourceMapper.selectList(Wrappers.<MvSource>lambdaQuery().eq(MvSource::getMvId, id)));
        List<Long> songIds = mvSongMapper.selectList(Wrappers.<MvSong>lambdaQuery().eq(MvSong::getMvId, id))
                .stream().map(MvSong::getSongId).distinct().toList();
        if (songIds.isEmpty()) {
            vo.setSongs(List.of());
        } else {
            vo.setSongs(songMapper.selectBatchIds(songIds));
        }
        return vo;
    }
}
