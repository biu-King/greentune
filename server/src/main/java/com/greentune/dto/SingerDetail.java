package com.greentune.dto;

import com.greentune.entity.Singer;
import com.greentune.entity.SingerPhoto;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.List;

/** 歌手详情：singer 字段 + 写真集 */
@Data
@EqualsAndHashCode(callSuper = true)
public class SingerDetail extends Singer {
    private List<SingerPhoto> photos;
}
