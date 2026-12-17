package com.greentune.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** 歌手简要信息（id/名称/头像） */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SingerBrief {
    private Long id;
    private String name;
    private String avatar;
}
