package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.common.BizException;
import com.greentune.dto.SingerDetail;
import com.greentune.dto.SongVO;
import com.greentune.entity.*;
import com.greentune.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class SingerService {

    private final SingerMapper singerMapper;
    private final SingerPhotoMapper singerPhotoMapper;
    private final SongSingerMapper songSingerMapper;
    private final SongMapper songMapper;
    private final AlbumSingerMapper albumSingerMapper;
    private final AlbumMapper albumMapper;
    private final MvSongMapper mvSongMapper;
    private final MvMapper mvMapper;
    private final GenreService genreService;
    private final SongService songService;

    public Page<Singer> page(String letter, String genre, String sort, long page, long size) {
        var w = Wrappers.<Singer>lambdaQuery().eq(Singer::getStatus, 1);
        if (StringUtils.hasText(letter)) {
            String l = letter.trim();
            w.and(x -> x.likeRight(Singer::getName, l).or().likeRight(Singer::getNameEn, l));
        }
        if (StringUtils.hasText(genre)) {
            Long gid = genreService.resolveId(genre);
            if (gid == null) {
                return new Page<>(page, size);
            }
            w.apply("CONCAT(',', genre_ids, ',') LIKE CONCAT('%,', {0}, ',%')", gid);
        }
        if ("new".equals(sort)) {
            w.orderByDesc(Singer::getCreateTime).orderByDesc(Singer::getId);
        } else {
            w.orderByDesc(Singer::getFansCount);
        }
        return singerMapper.selectPage(new Page<>(page, size), w);
    }

    public Singer get(Long id) {
        Singer s = singerMapper.selectById(id);
        if (s == null) {
            throw new BizException(404, "歌手不存在");
        }
        return s;
    }

    /** 详情含写真集 */
    public SingerDetail detail(Long id) {
        Singer s = get(id);
        SingerDetail d = new SingerDetail();
        BeanUtils.copyProperties(s, d);
        d.setPhotos(singerPhotoMapper.selectList(Wrappers.<SingerPhoto>lambdaQuery()
                .eq(SingerPhoto::getSingerId, id)
                .orderByAsc(SingerPhoto::getSort).orderByAsc(SingerPhoto::getId)));
        return d;
    }

    public List<SongVO> songs(Long singerId) {
        get(singerId);
        List<Long> songIds = songIdsOf(singerId);
        if (songIds.isEmpty()) {
            return List.of();
        }
        List<Song> songs = songMapper.selectList(Wrappers.<Song>lambdaQuery()
                .in(Song::getId, songIds).eq(Song::getStatus, 1).orderByDesc(Song::getPlayCount));
        return songService.toVOs(songs);
    }

    public List<Album> albums(Long singerId) {
        get(singerId);
        List<Long> albumIds = albumSingerMapper.selectList(
                        Wrappers.<AlbumSinger>lambdaQuery().eq(AlbumSinger::getSingerId, singerId))
                .stream().map(AlbumSinger::getAlbumId).distinct().toList();
        if (albumIds.isEmpty()) {
            return List.of();
        }
        return albumMapper.selectList(Wrappers.<Album>lambdaQuery()
                .in(Album::getId, albumIds).eq(Album::getStatus, 1).orderByDesc(Album::getPublishDate));
    }

    /** 歌手参演歌曲关联的 MV */
    public List<Mv> mvs(Long singerId) {
        get(singerId);
        List<Long> songIds = songIdsOf(singerId);
        if (songIds.isEmpty()) {
            return List.of();
        }
        Set<Long> mvIds = mvSongMapper.selectList(Wrappers.<MvSong>lambdaQuery().in(MvSong::getSongId, songIds))
                .stream().map(MvSong::getMvId).collect(java.util.stream.Collectors.toSet());
        if (mvIds.isEmpty()) {
            return List.of();
        }
        return mvMapper.selectList(Wrappers.<Mv>lambdaQuery()
                .in(Mv::getId, mvIds).eq(Mv::getStatus, 1).orderByDesc(Mv::getPlayCount));
    }

    private List<Long> songIdsOf(Long singerId) {
        return songSingerMapper.selectList(Wrappers.<SongSinger>lambdaQuery()
                        .eq(SongSinger::getSingerId, singerId))
                .stream().map(SongSinger::getSongId).distinct().toList();
    }
}
