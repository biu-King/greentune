package com.greentune.service;

import com.greentune.common.BizException;
import com.greentune.common.CurrentUser;
import com.greentune.entity.PlaylistComment;
import com.greentune.entity.SongComment;
import com.greentune.mapper.PlaylistCommentMapper;
import com.greentune.mapper.SongCommentMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class CommentService {

    private final SongCommentMapper songCommentMapper;
    private final PlaylistCommentMapper playlistCommentMapper;

    public Map<String, Object> create(Map<String, Object> body) {
        String content = str(body.get("content"));
        if (content == null || content.isBlank()) {
            throw new BizException(400, "评论内容不能为空");
        }
        if (content.length() > 500) {
            throw new BizException(400, "评论内容不能超过 500 字");
        }
        SensitiveWords.check(content);
        Long uid = CurrentUser.id();
        Long replyToId = body.get("replyToId") == null ? 0L : Long.valueOf(String.valueOf(body.get("replyToId")));

        if (body.get("playlistId") != null) {
            PlaylistComment c = new PlaylistComment();
            c.setPlaylistId(Long.valueOf(String.valueOf(body.get("playlistId"))));
            c.setUserId(uid);
            c.setContent(content.trim());
            c.setReplyToId(replyToId);
            c.setLikeCount(0);
            c.setStatus(1);
            playlistCommentMapper.insert(c);
            return Map.of("id", c.getId(), "type", "playlist");
        }
        if (body.get("songId") == null) {
            throw new BizException(400, "songId 或 playlistId 必填其一");
        }
        SongComment c = new SongComment();
        c.setSongId(Long.valueOf(String.valueOf(body.get("songId"))));
        c.setUserId(uid);
        c.setContent(content.trim());
        c.setReplyToId(replyToId);
        c.setLikeCount(0);
        c.setStatus(1);
        songCommentMapper.insert(c);
        return Map.of("id", c.getId(), "type", "song");
    }

    public Map<String, Object> listBySong(Long songId, long page, long size) {
        long offset = Math.max(page - 1, 0) * size;
        List<Map<String, Object>> list = songCommentMapper.selectBySong(songId, offset, size);
        Map<String, Object> data = new HashMap<>();
        data.put("list", list);
        data.put("total", songCommentMapper.countBySong(songId));
        data.put("page", page);
        data.put("size", size);
        return data;
    }

    public Map<String, Object> listByPlaylist(Long playlistId, long page, long size) {
        long offset = Math.max(page - 1, 0) * size;
        List<Map<String, Object>> list =
                playlistCommentMapper.selectByPlaylist(playlistId, offset, size);
        Map<String, Object> data = new HashMap<>();
        data.put("list", list);
        data.put("total", list.size());
        data.put("page", page);
        data.put("size", size);
        return data;
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }
}
