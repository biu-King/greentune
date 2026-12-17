package com.greentune.dto;

import com.greentune.entity.Album;
import com.greentune.entity.Song;
import lombok.Data;

import java.util.List;

/** 专辑详情：专辑 + 歌手 + 歌曲 */
@Data
public class AlbumDetailVO {
    private Album album;
    private List<SingerBrief> singers;
    private List<Song> songs;
}
