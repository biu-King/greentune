package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.common.BizException;
import com.greentune.dto.LyricVO;
import com.greentune.dto.SingerBrief;
import com.greentune.dto.SongDetailVO;
import com.greentune.dto.SongSourceVO;
import com.greentune.dto.SongVO;
import com.greentune.entity.*;
import com.greentune.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.function.Supplier;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class SongService {

    private final SongMapper songMapper;
    private final SongSingerMapper songSingerMapper;
    private final SingerMapper singerMapper;
    private final AlbumMapper albumMapper;
    private final SongTagMapper songTagMapper;
    private final LyricMapper lyricMapper;
    private final SongSourceMapper songSourceMapper;
    private final GenreService genreService;

    /** 分页查询：keyword/genre/language + sort=hot|new|duration */
    public Page<SongVO> page(String keyword, String genre, String language, String sort, long page, long size) {
        var w = Wrappers.<Song>lambdaQuery().eq(Song::getStatus, 1);
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            w.and(x -> x.like(Song::getName, kw).or().like(Song::getAlias, kw).or().like(Song::getSubTitle, kw));
        }
        if (StringUtils.hasText(language)) {
            w.eq(Song::getLanguage, language.trim());
        }
        if (StringUtils.hasText(genre)) {
            Long gid = genreService.resolveId(genre);
            List<Long> ids = gid == null ? List.of() : songIdsByTag(gid);
            if (ids.isEmpty()) {
                return new Page<>(page, size);
            }
            w.in(Song::getId, ids);
        }
        switch (sort == null ? "hot" : sort) {
            case "new" -> w.orderByDesc(Song::getPublishDate).orderByDesc(Song::getId);
            case "duration" -> w.orderByDesc(Song::getDuration);
            default -> w.orderByDesc(Song::getPlayCount);
        }
        Page<Song> p = songMapper.selectPage(new Page<>(page, size), w);
        Page<SongVO> vo = new Page<>(p.getCurrent(), p.getSize(), p.getTotal());
        vo.setRecords(toVOs(p.getRecords()));
        return vo;
    }

    /** 通过曲风/标签关联表取歌曲 id */
    public List<Long> songIdsByTag(Long tagId) {
        return songTagMapper.selectList(Wrappers.<SongTag>lambdaQuery().eq(SongTag::getTagId, tagId))
                .stream().map(SongTag::getSongId).distinct().toList();
    }

    public List<SongVO> toVOs(List<Song> songs) {
        return fill(songs, SongVO::new);
    }

    /** 多次 select 批量组装 singerIds/singerNames/albumName */
    public <T extends SongVO> List<T> fill(List<Song> songs, Supplier<T> factory) {
        List<T> vos = new ArrayList<>();
        for (Song s : songs) {
            T v = factory.get();
            BeanUtils.copyProperties(s, v);
            vos.add(v);
        }
        if (vos.isEmpty()) {
            return vos;
        }
        List<Long> songIds = vos.stream().map(Song::getId).toList();
        List<SongSinger> links = songSingerMapper.selectList(
                Wrappers.<SongSinger>lambdaQuery().in(SongSinger::getSongId, songIds));
        Map<Long, List<Long>> songSingerIds = new LinkedHashMap<>();
        for (SongSinger l : links) {
            List<Long> ids = songSingerIds.computeIfAbsent(l.getSongId(), k -> new ArrayList<>());
            if (!ids.contains(l.getSingerId())) {
                ids.add(l.getSingerId());
            }
        }
        Map<Long, Singer> singerMap = new HashMap<>();
        Set<Long> singerIds = links.stream().map(SongSinger::getSingerId).collect(Collectors.toSet());
        if (!singerIds.isEmpty()) {
            singerMap = singerMapper.selectBatchIds(singerIds).stream()
                    .collect(Collectors.toMap(Singer::getId, x -> x));
        }
        Map<Long, String> albumNameMap = new HashMap<>();
        Set<Long> albumIds = vos.stream().map(Song::getAlbumId).filter(Objects::nonNull).collect(Collectors.toSet());
        if (!albumIds.isEmpty()) {
            for (Album a : albumMapper.selectBatchIds(albumIds)) {
                albumNameMap.put(a.getId(), a.getName());
            }
        }
        for (T v : vos) {
            List<Long> ids = songSingerIds.getOrDefault(v.getId(), List.of());
            v.setSingerIds(ids);
            v.setSingerNames(ids.stream().map(singerMap::get).filter(Objects::nonNull)
                    .map(Singer::getName).toList());
            if (v.getAlbumId() != null) {
                v.setAlbumName(albumNameMap.get(v.getAlbumId()));
            }
        }
        return vos;
    }

    public Song get(Long id) {
        Song song = songMapper.selectById(id);
        if (song == null) {
            throw new BizException(404, "歌曲不存在");
        }
        return song;
    }

    /** 详情：song + 歌手列表 + 专辑 */
    public SongDetailVO detail(Long id) {
        Song song = get(id);
        SongDetailVO vo = new SongDetailVO();
        BeanUtils.copyProperties(song, vo);
        List<SongSinger> links = songSingerMapper.selectList(
                Wrappers.<SongSinger>lambdaQuery().eq(SongSinger::getSongId, id));
        List<Long> singerIds = links.stream().map(SongSinger::getSingerId).distinct().toList();
        vo.setSingerIds(singerIds);
        if (!singerIds.isEmpty()) {
            List<Singer> singers = singerMapper.selectBatchIds(singerIds);
            vo.setSingerNames(singers.stream().map(Singer::getName).toList());
            vo.setSingers(singers.stream()
                    .map(s -> new SingerBrief(s.getId(), s.getName(), s.getAvatar())).toList());
        } else {
            vo.setSingerNames(List.of());
            vo.setSingers(List.of());
        }
        if (song.getAlbumId() != null) {
            Album album = albumMapper.selectById(song.getAlbumId());
            vo.setAlbum(album);
            if (album != null) {
                vo.setAlbumName(album.getName());
            }
        }
        return vo;
    }

    /** 歌词：original + translation */
    public LyricVO lyric(Long songId) {
        get(songId);
        List<Lyric> list = lyricMapper.selectList(Wrappers.<Lyric>lambdaQuery().eq(Lyric::getSongId, songId));
        LyricVO vo = new LyricVO();
        for (Lyric l : list) {
            if ("translation".equalsIgnoreCase(l.getLanguage())) {
                if (vo.getTranslation() == null) {
                    vo.setTranslation(l.getContent());
                }
            } else if (vo.getOriginal() == null) {
                vo.setOriginal(l.getContent());
            }
        }
        return vo;
    }

    /** 音质列表，每条附模拟过期签名 signedUrl */
    public List<SongSourceVO> sources(Long songId) {
        get(songId);
        List<SongSource> list = songSourceMapper.selectList(Wrappers.<SongSource>lambdaQuery()
                .eq(SongSource::getSongId, songId).eq(SongSource::getStatus, 1)
                .orderByAsc(SongSource::getBitrate));
        String day = LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE);
        List<SongSourceVO> vos = new ArrayList<>();
        for (SongSource s : list) {
            SongSourceVO v = new SongSourceVO();
            BeanUtils.copyProperties(s, v);
            v.setSignedUrl(s.getUrl() + "?sign=" + sha256Hex16(songId + s.getQuality() + day));
            vos.add(v);
        }
        return vos;
    }

    private static String sha256Hex16(String raw) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(raw.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                hex.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
            }
            return hex.substring(0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
