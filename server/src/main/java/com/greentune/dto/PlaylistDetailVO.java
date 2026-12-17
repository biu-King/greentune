package com.greentune.dto;

import com.greentune.entity.Playlist;
import lombok.Data;

import java.util.List;

/** 歌单详情：歌单 + 按 sort 排序的歌曲（含推荐语） */
@Data
public class PlaylistDetailVO {
    private Playlist playlist;
    private List<PlaylistSongVO> songs;
}
