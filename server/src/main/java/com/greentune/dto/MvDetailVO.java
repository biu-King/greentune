package com.greentune.dto;

import com.greentune.entity.Mv;
import com.greentune.entity.MvSource;
import com.greentune.entity.Song;
import lombok.Data;

import java.util.List;

/** MV 详情：mv + 清晰度源 + 关联歌曲 */
@Data
public class MvDetailVO {
    private Mv mv;
    private List<MvSource> sources;
    private List<Song> songs;
}
