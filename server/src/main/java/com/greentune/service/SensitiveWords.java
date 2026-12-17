package com.greentune.service;

import com.greentune.common.BizException;

import java.util.List;
import java.util.Locale;

/** 简单敏感词表：评论 / 歌单名等内容命中即拒绝 */
public final class SensitiveWords {

    private static final List<String> WORDS = List.of(
            "傻逼", "傻B", "垃圾网站", "智障", "滚蛋", "王八蛋");

    private SensitiveWords() {}

    public static void check(String text) {
        if (text == null || text.isBlank()) {
            return;
        }
        String lower = text.toLowerCase(Locale.ROOT);
        for (String w : WORDS) {
            if (lower.contains(w.toLowerCase(Locale.ROOT))) {
                throw new BizException(400, "内容包含敏感词: " + w);
            }
        }
    }
}
