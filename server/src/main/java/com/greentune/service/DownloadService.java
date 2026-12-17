package com.greentune.service;

import com.greentune.common.BizException;
import com.greentune.common.CurrentUser;
import com.greentune.entity.Download;
import com.greentune.mapper.DownloadMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * 下载任务：创建时 status=0（排队），轮询 GET 时模拟转码完成返回源文件 url。
 */
@Service
@RequiredArgsConstructor
public class DownloadService {

    private static final Set<String> QUALITIES = Set.of("standard", "exhigh", "lossless");

    private final DownloadMapper downloadMapper;

    public Map<String, Object> create(Map<String, Object> body) {
        if (body.get("songId") == null) {
            throw new BizException(400, "songId 不能为空");
        }
        Long songId = Long.valueOf(String.valueOf(body.get("songId")));
        String quality = body.get("quality") == null ? "exhigh" : String.valueOf(body.get("quality"));
        if (!QUALITIES.contains(quality)) {
            throw new BizException(400, "不支持的音质: " + quality);
        }
        Download d = new Download();
        d.setUserId(CurrentUser.id());
        d.setSongId(songId);
        d.setQuality(quality);
        d.setStatus(0);
        downloadMapper.insert(d);
        Map<String, Object> data = new HashMap<>();
        data.put("id", d.getId());
        data.put("status", 0);
        return data;
    }

    /** 轮询：首次查询即视为完成，回填 file_url */
    public Map<String, Object> get(Long id) {
        Download d = downloadMapper.selectById(id);
        if (d == null || !d.getUserId().equals(CurrentUser.id())) {
            throw new BizException(404, "下载任务不存在");
        }
        if (d.getStatus() == null || d.getStatus() == 0) {
            String url = downloadMapper.selectSourceUrl(d.getSongId(), d.getQuality());
            d.setStatus(1);
            d.setFileUrl(url);
            downloadMapper.updateById(d);
        }
        Map<String, Object> data = new HashMap<>();
        data.put("id", d.getId());
        data.put("song_id", d.getSongId());
        data.put("quality", d.getQuality());
        data.put("status", d.getStatus());
        data.put("file_url", d.getFileUrl());
        return data;
    }
}
