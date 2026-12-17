package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.common.BizException;
import com.greentune.dto.PlaylistDetailVO;
import com.greentune.dto.PlaylistSongVO;
import com.greentune.entity.Playlist;
import com.greentune.entity.PlaylistSong;
import com.greentune.entity.PlaylistTag;
import com.greentune.entity.Song;
import com.greentune.mapper.PlaylistMapper;
import com.greentune.mapper.PlaylistSongMapper;
import com.greentune.mapper.PlaylistTagMapper;
import com.greentune.mapper.SongMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class PlaylistService {

    private final PlaylistMapper playlistMapper;
    private final PlaylistSongMapper playlistSongMapper;
    private final PlaylistTagMapper playlistTagMapper;
    private final SongMapper songMapper;
    private final SongService songService;
    private final GenreService genreService;

    /** 热门歌单（官方优先按播放量） */
    public List<Playlist> hot(int limit) {
        return playlistMapper.selectList(Wrappers.<Playlist>lambdaQuery()
                .eq(Playlist::getStatus, 1)
                .orderByDesc(Playlist::getPlayCount).orderByDesc(Playlist::getId)
                .last("LIMIT " + Math.max(1, Math.min(limit, 50))));
    }

    /** 详情：songs 按 sort 升序并带 recommendNote */
    public PlaylistDetailVO detail(Long id) {
        Playlist playlist = playlistMapper.selectById(id);
        if (playlist == null) {
            throw new BizException(404, "歌单不存在");
        }
        List<PlaylistSong> links = playlistSongMapper.selectList(Wrappers.<PlaylistSong>lambdaQuery()
                .eq(PlaylistSong::getPlaylistId, id)
                .orderByAsc(PlaylistSong::getSort).orderByAsc(PlaylistSong::getSongId));
        PlaylistDetailVO vo = new PlaylistDetailVO();
        vo.setPlaylist(playlist);
        if (links.isEmpty()) {
            vo.setSongs(List.of());
            return vo;
        }
        List<Long> songIds = links.stream().map(PlaylistSong::getSongId).toList();
        Map<Long, Song> songMap = new HashMap<>();
        for (Song s : songMapper.selectBatchIds(songIds)) {
            songMap.put(s.getId(), s);
        }
        List<Song> ordered = new ArrayList<>();
        Map<Long, String> noteMap = new HashMap<>();
        for (PlaylistSong l : links) {
            Song s = songMap.get(l.getSongId());
            if (s != null && s.getStatus() != null && s.getStatus() == 1) {
                ordered.add(s);
                noteMap.put(s.getId(), l.getRecommendNote());
            }
        }
        List<PlaylistSongVO> vos = songService.fill(ordered, PlaylistSongVO::new);
        for (PlaylistSongVO v : vos) {
            v.setRecommendNote(noteMap.get(v.getId()));
        }
        vo.setSongs(vos);
        return vo;
    }

    /** 发现页：按标签(曲风)筛选，tag 兼容 id 或名称；无 tag 返回官方歌单 */
    public List<Playlist> discover(String tag, int limit) {
        var w = Wrappers.<Playlist>lambdaQuery().eq(Playlist::getStatus, 1);
        if (StringUtils.hasText(tag)) {
            Long gid = genreService.resolveId(tag);
            if (gid == null) {
                return List.of();
            }
            List<Long> playlistIds = playlistTagMapper.selectList(
                            Wrappers.<PlaylistTag>lambdaQuery().eq(PlaylistTag::getTagId, gid))
                    .stream().map(PlaylistTag::getPlaylistId).distinct().toList();
            if (playlistIds.isEmpty()) {
                return List.of();
            }
            w.in(Playlist::getId, playlistIds);
        } else {
            w.eq(Playlist::getOfficialFlag, 1);
        }
        w.orderByDesc(Playlist::getPlayCount).last("LIMIT " + Math.max(1, Math.min(limit, 50)));
        return playlistMapper.selectList(w);
    }
}
