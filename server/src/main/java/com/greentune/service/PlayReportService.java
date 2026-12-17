package com.greentune.service;

import com.greentune.common.CurrentUser;
import com.greentune.entity.PlayHistory;
import com.greentune.mapper.PlayHistoryMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Map;

/** 播放上报：Redis/内存计数 + 登录用户写播放历史 */
@Service
@RequiredArgsConstructor
public class PlayReportService {

    private final CounterService counterService;
    private final PlayHistoryMapper playHistoryMapper;

    public Map<String, Object> report(Map<String, Object> body) {
        if (body.get("songId") == null) {
            return Map.of("ignored", true);
        }
        Long songId = Long.valueOf(String.valueOf(body.get("songId")));
        counterService.incr("play:" + songId, 1);

        Long uid = CurrentUser.idOrNull();
        if (uid != null) {
            PlayHistory h = new PlayHistory();
            h.setUserId(uid);
            h.setSongId(songId);
            h.setPlayTime(LocalDateTime.now());
            h.setDurationPlayed(body.get("durationPlayed") == null
                    ? 0 : Integer.valueOf(String.valueOf(body.get("durationPlayed"))));
            h.setCompleteFlag(Boolean.TRUE.equals(body.get("complete"))
                    || "true".equals(String.valueOf(body.get("complete"))) ? 1 : 0);
            playHistoryMapper.insert(h);
        }
        return Map.of("ok", true, "playKey", "play:" + songId);
    }
}
