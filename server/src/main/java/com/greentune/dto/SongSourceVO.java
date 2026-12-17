package com.greentune.dto;

import com.greentune.entity.SongSource;
import lombok.Data;
import lombok.EqualsAndHashCode;

/** 音源 + 模拟过期签名地址 */
@Data
@EqualsAndHashCode(callSuper = true)
public class SongSourceVO extends SongSource {
    private String signedUrl;
}
