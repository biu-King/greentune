package com.greentune.dto;

import lombok.Data;

/** 歌词：原文 + 翻译（无则为 null） */
@Data
public class LyricVO {
    private String original;
    private String translation;
}
