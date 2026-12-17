package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.dto.SongVO;
import com.greentune.dto.SuggestItem;
import com.greentune.entity.Album;
import com.greentune.entity.Lyric;
import com.greentune.entity.Mv;
import com.greentune.entity.Playlist;
import com.greentune.entity.Singer;
import com.greentune.entity.Song;
import com.greentune.mapper.AlbumMapper;
import com.greentune.mapper.LyricMapper;
import com.greentune.mapper.MvMapper;
import com.greentune.mapper.PlaylistMapper;
import com.greentune.mapper.SingerMapper;
import com.greentune.mapper.SongMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class SearchService {

    private final SongService songService;
    private final SongMapper songMapper;
    private final SingerMapper singerMapper;
    private final AlbumMapper albumMapper;
    private final PlaylistMapper playlistMapper;
    private final MvMapper mvMapper;
    private final LyricMapper lyricMapper;

    private static final Set<String> TYPES = Set.of("song", "singer", "album", "playlist", "mv", "lyric");

    /** 综合搜索：type 为空返回六组，否则仅返回该组 */
    public Map<String, Object> search(String kw, String type, long page, long size) {
        Map<String, Object> result = new LinkedHashMap<>();
        if (!StringUtils.hasText(kw)) {
            return result;
        }
        String keyword = kw.trim();
        Set<String> targets = (StringUtils.hasText(type) && TYPES.contains(type.trim()))
                ? Set.of(type.trim()) : TYPES;
        if (targets.contains("song")) {
            result.put("song", songService.page(keyword, null, null, null, page, size));
        }
        if (targets.contains("singer")) {
            result.put("singer", singerMapper.selectPage(new Page<>(page, size),
                    Wrappers.<Singer>lambdaQuery().eq(Singer::getStatus, 1)
                            .and(x -> x.like(Singer::getName, keyword).or().like(Singer::getNameEn, keyword))
                            .orderByDesc(Singer::getFansCount).orderByDesc(Singer::getId)));
        }
        if (targets.contains("album")) {
            result.put("album", albumMapper.selectPage(new Page<>(page, size),
                    Wrappers.<Album>lambdaQuery().eq(Album::getStatus, 1)
                            .and(x -> x.like(Album::getName, keyword).or().like(Album::getNameEn, keyword))
                            .orderByDesc(Album::getPublishDate).orderByDesc(Album::getId)));
        }
        if (targets.contains("playlist")) {
            result.put("playlist", playlistMapper.selectPage(new Page<>(page, size),
                    Wrappers.<Playlist>lambdaQuery().eq(Playlist::getStatus, 1)
                            .like(Playlist::getName, keyword)
                            .orderByDesc(Playlist::getPlayCount).orderByDesc(Playlist::getId)));
        }
        if (targets.contains("mv")) {
            result.put("mv", mvMapper.selectPage(new Page<>(page, size),
                    Wrappers.<Mv>lambdaQuery().eq(Mv::getStatus, 1)
                            .like(Mv::getName, keyword)
                            .orderByDesc(Mv::getPlayCount).orderByDesc(Mv::getId)));
        }
        if (targets.contains("lyric")) {
            result.put("lyric", lyricSearch(keyword, page, size));
        }
        return result;
    }

    /** 歌词命中：按 content 分页后映射为在线歌曲的 Page<SongVO> */
    private Page<SongVO> lyricSearch(String keyword, long page, long size) {
        Page<Lyric> lp = lyricMapper.selectPage(new Page<>(page, size),
                Wrappers.<Lyric>lambdaQuery().like(Lyric::getContent, keyword).orderByDesc(Lyric::getId));
        Page<SongVO> vo = new Page<>(lp.getCurrent(), lp.getSize(), lp.getTotal());
        List<Long> songIds = lp.getRecords().stream().map(Lyric::getSongId)
                .filter(Objects::nonNull).distinct().toList();
        if (songIds.isEmpty()) {
            vo.setRecords(List.of());
            return vo;
        }
        List<Song> songs = songMapper.selectBatchIds(songIds).stream()
                .filter(s -> s.getStatus() != null && s.getStatus() == 1).toList();
        vo.setRecords(songService.toVOs(songs));
        return vo;
    }

    /** 搜索联想：歌曲 + 歌手前缀匹配，合并去重后取前 10 */
    public List<SuggestItem> suggest(String kw) {
        List<SuggestItem> items = new ArrayList<>();
        if (!StringUtils.hasText(kw)) {
            return items;
        }
        String keyword = kw.trim();
        for (Song s : songMapper.selectList(Wrappers.<Song>lambdaQuery()
                .eq(Song::getStatus, 1).likeRight(Song::getName, keyword)
                .orderByDesc(Song::getPlayCount).last("LIMIT 10"))) {
            items.add(new SuggestItem("song", s.getId(), s.getName()));
        }
        for (Singer s : singerMapper.selectList(Wrappers.<Singer>lambdaQuery()
                .eq(Singer::getStatus, 1).likeRight(Singer::getName, keyword)
                .orderByDesc(Singer::getFansCount).last("LIMIT 10"))) {
            items.add(new SuggestItem("singer", s.getId(), s.getName()));
        }
        return items.stream().limit(10).toList();
    }
}
