package com.greentune.dto;

import com.greentune.entity.Album;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.List;

/** 歌曲详情：song 字段 + 歌手列表 + 专辑 */
@Data
@EqualsAndHashCode(callSuper = true)
public class SongDetailVO extends SongVO {
    private List<SingerBrief> singers;
    private Album album;
}
