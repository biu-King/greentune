package com.greentune.dto;

import lombok.Data;
import lombok.EqualsAndHashCode;

/** 歌单内歌曲项：附带推荐语 */
@Data
@EqualsAndHashCode(callSuper = true)
public class PlaylistSongVO extends SongVO {
    private String recommendNote;
}
