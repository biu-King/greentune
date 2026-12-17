package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.common.BizException;
import com.greentune.dto.AlbumDetailVO;
import com.greentune.dto.SingerBrief;
import com.greentune.entity.Album;
import com.greentune.entity.AlbumSinger;
import com.greentune.entity.Singer;
import com.greentune.entity.Song;
import com.greentune.mapper.AlbumMapper;
import com.greentune.mapper.AlbumSingerMapper;
import com.greentune.mapper.SingerMapper;
import com.greentune.mapper.SongMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class AlbumService {

    private final AlbumMapper albumMapper;
    private final AlbumSingerMapper albumSingerMapper;
    private final SingerMapper singerMapper;
    private final SongMapper songMapper;

    /** 专辑详情：含 songs 与 singers */
    public AlbumDetailVO detail(Long id) {
        Album album = albumMapper.selectById(id);
        if (album == null) {
            throw new BizException(404, "专辑不存在");
        }
        AlbumDetailVO vo = new AlbumDetailVO();
        vo.setAlbum(album);
        List<Long> singerIds = albumSingerMapper.selectList(
                        Wrappers.<AlbumSinger>lambdaQuery().eq(AlbumSinger::getAlbumId, id))
                .stream().map(AlbumSinger::getSingerId).distinct().toList();
        if (!singerIds.isEmpty()) {
            vo.setSingers(singerMapper.selectBatchIds(singerIds).stream()
                    .map(s -> new SingerBrief(s.getId(), s.getName(), s.getAvatar())).toList());
        } else {
            vo.setSingers(List.of());
        }
        vo.setSongs(songMapper.selectList(Wrappers.<Song>lambdaQuery()
                .eq(Song::getAlbumId, id).eq(Song::getStatus, 1).orderByAsc(Song::getId)));
        return vo;
    }
}
