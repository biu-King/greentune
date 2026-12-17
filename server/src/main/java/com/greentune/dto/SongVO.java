package com.greentune.dto;

import com.greentune.entity.Song;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.List;

/** 歌曲列表项：song 字段 + 歌手名/歌手id + 专辑名（cover 为 song 自带字段） */
@Data
@EqualsAndHashCode(callSuper = true)
public class SongVO extends Song {
    private List<Long> singerIds;
    private List<String> singerNames;
    private String albumName;
}
