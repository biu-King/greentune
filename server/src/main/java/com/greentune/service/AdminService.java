package com.greentune.service;

import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.greentune.common.BizException;
import com.greentune.entity.PlaylistComment;
import com.greentune.entity.SongComment;
import com.greentune.entity.User;
import com.greentune.mapper.AdminContentMapper;
import com.greentune.mapper.PlaylistCommentMapper;
import com.greentune.mapper.SongCommentMapper;
import com.greentune.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 后台管理：内容域通用 CRUD（白名单表/列，不依赖内容域实体）、评论审核、
 * 用户封禁、仪表盘统计。
 */
@Service
@RequiredArgsConstructor
public class AdminService {

    private record ModuleConf(String table, String kwCol, Set<String> columns, Set<String> numericCols,
                              String requiredField) {}

    private static final Set<String> NUMERIC = Set.of(
            "album_id", "duration", "bpm", "vip_flag", "mv_count", "song_count", "duration_total",
            "gender", "verified", "fans_count", "album_count", "official_flag", "creator_id",
            "sort", "status", "play_count", "like_count", "collect_count", "parent_id");

    private static final Map<String, ModuleConf> MODULES = Map.of(
            "songs", new ModuleConf("t_song", "name", Set.of(
                    "name", "sub_title", "alias", "album_id", "duration", "bpm", "music_key",
                    "language", "publish_date", "cover", "copyright_owner", "region_limit",
                    "vip_flag", "mv_count", "status"), NUMERIC, "name"),
            "singers", new ModuleConf("t_singer", "name", Set.of(
                    "name", "name_en", "avatar", "banner", "gender", "country", "birth_place",
                    "birth_date", "active_years", "genre_ids", "intro", "label_company",
                    "verified", "status"), NUMERIC, "name"),
            "albums", new ModuleConf("t_album", "name", Set.of(
                    "name", "name_en", "cover", "company", "publish_date", "album_type",
                    "language", "song_count", "duration_total", "intro", "status"), NUMERIC, "name"),
            "playlists", new ModuleConf("t_playlist", "name", Set.of(
                    "name", "cover", "description", "creator_id", "official_flag",
                    "song_count", "status"), NUMERIC, "name"),
            "banners", new ModuleConf("t_banner", "title", Set.of(
                    "image_url", "link_type", "link_target", "title", "sort",
                    "start_time", "end_time", "status"), NUMERIC, "title"));

    private final AdminContentMapper adminContentMapper;
    private final SongCommentMapper songCommentMapper;
    private final PlaylistCommentMapper playlistCommentMapper;
    private final UserMapper userMapper;
    private final CounterService counterService;

    private static ModuleConf conf(String module) {
        ModuleConf c = MODULES.get(module);
        if (c == null) {
            throw new BizException(400, "不支持的管理模块: " + module);
        }
        return c;
    }

    public Map<String, Object> page(String module, String kw, Integer status, long page, long size) {
        ModuleConf c = conf(module);
        IPage<Map<String, Object>> result = adminContentMapper.pageContent(
                new Page<>(Math.max(page, 1), Math.min(Math.max(size, 1), 100)),
                c.table(), c.kwCol(), blankToNull(kw), status);
        return pageResult(result);
    }

    public Map<String, Object> get(String module, Long id) {
        ModuleConf c = conf(module);
        Map<String, Object> row = adminContentMapper.selectById(c.table(), id);
        if (row == null) {
            throw new BizException(404, "记录不存在");
        }
        return row;
    }

    public Map<String, Object> create(String module, Map<String, Object> body) {
        ModuleConf c = conf(module);
        Map<String, Object> data = filter(c, body);
        if (data.get(c.requiredField()) == null || String.valueOf(data.get(c.requiredField())).isBlank()) {
            throw new BizException(400, "字段 " + c.requiredField() + " 不能为空");
        }
        if ("playlists".equals(module)) {
            SensitiveWords.check(String.valueOf(data.get("name")));
        }
        adminContentMapper.insert(c.table(), data);
        Map<String, Object> result = new HashMap<>();
        result.put("created", true);
        result.put("fields", data.keySet());
        return result;
    }

    public Map<String, Object> update(String module, Long id, Map<String, Object> body) {
        ModuleConf c = conf(module);
        if (adminContentMapper.selectById(c.table(), id) == null) {
            throw new BizException(404, "记录不存在");
        }
        Map<String, Object> data = filter(c, body);
        if (data.isEmpty()) {
            throw new BizException(400, "没有可更新的字段");
        }
        if ("playlists".equals(module) && data.get("name") != null) {
            SensitiveWords.check(String.valueOf(data.get("name")));
        }
        adminContentMapper.update(c.table(), id, data);
        Map<String, Object> result = new HashMap<>();
        result.put("updated", true);
        result.put("fields", data.keySet());
        return result;
    }

    public void delete(String module, Long id) {
        ModuleConf c = conf(module);
        if (adminContentMapper.softDelete(c.table(), id) == 0) {
            throw new BizException(404, "记录不存在");
        }
    }

    public void updateStatus(String module, Long id, Integer status) {
        ModuleConf c = conf(module);
        if (status == null || (status != 0 && status != 1)) {
            throw new BizException(400, "status 只能为 0(下架) 或 1(上架)");
        }
        if (adminContentMapper.updateStatus(c.table(), id, status) == 0) {
            throw new BizException(404, "记录不存在");
        }
    }

    // ---- 评论审核 ----

    public Map<String, Object> pageComments(String type, Integer status, long page, long size) {
        Page<Map<String, Object>> p = new Page<>(Math.max(page, 1), Math.min(Math.max(size, 1), 100));
        IPage<Map<String, Object>> result = "playlist".equals(type)
                ? playlistCommentMapper.pageForAudit(p, status)
                : songCommentMapper.pageForAudit(p, status);
        return pageResult(result);
    }

    public void auditComment(String type, Long id, Integer status) {
        if (status == null || (status != 0 && status != 1)) {
            throw new BizException(400, "status 只能为 0(屏蔽) 或 1(通过)");
        }
        if ("playlist".equals(type)) {
            PlaylistComment c = playlistCommentMapper.selectById(id);
            if (c == null) {
                throw new BizException(404, "评论不存在");
            }
            c.setStatus(status);
            playlistCommentMapper.updateById(c);
            return;
        }
        SongComment c = songCommentMapper.selectById(id);
        if (c == null) {
            throw new BizException(404, "评论不存在");
        }
        c.setStatus(status);
        songCommentMapper.updateById(c);
    }

    // ---- 用户管理 ----

    public Map<String, Object> pageUsers(String kw, Integer status, long page, long size) {
        IPage<Map<String, Object>> result = userMapper.pageUsers(
                new Page<>(Math.max(page, 1), Math.min(Math.max(size, 1), 100)), blankToNull(kw), status);
        return pageResult(result);
    }

    public void updateUserStatus(Long id, Integer status) {
        if (status == null || (status != 0 && status != 1)) {
            throw new BizException(400, "status 只能为 0(封禁) 或 1(正常)");
        }
        User u = userMapper.selectById(id);
        if (u == null) {
            throw new BizException(404, "用户不存在");
        }
        u.setStatus(status);
        userMapper.updateById(u);
    }

    // ---- 仪表盘 ----

    public Map<String, Object> dashboard() {
        long counterPlays = 0;
        for (Long songId : adminContentMapper.selectAllSongIds()) {
            counterPlays += counterService.get("play:" + songId);
        }
        Map<String, Object> data = new HashMap<>();
        data.put("userCount", userMapper.countUsers());
        data.put("songCount", adminContentMapper.countSongs());
        data.put("totalPlayCount", adminContentMapper.sumSongPlayCount() + counterPlays);
        data.put("storageBytes", adminContentMapper.sumSourceFileSize());
        data.put("topSongs", adminContentMapper.selectTopSongs());
        return data;
    }

    // ---- 内部工具 ----

    /** body 键 camelCase -> snake_case，仅保留白名单列，数值列做类型收敛 */
    private static Map<String, Object> filter(ModuleConf c, Map<String, Object> body) {
        Map<String, Object> data = new LinkedHashMap<>();
        if (body == null) {
            return data;
        }
        for (Map.Entry<String, Object> e : body.entrySet()) {
            String col = toSnake(e.getKey());
            if (!c.columns().contains(col) || e.getValue() == null) {
                continue;
            }
            Object v = e.getValue();
            if (c.numericCols().contains(col)) {
                if (v instanceof Boolean b) {
                    v = b ? 1L : 0L;
                } else {
                    v = v instanceof Number n ? n.longValue() : Long.valueOf(String.valueOf(v).trim());
                }
            } else {
                v = String.valueOf(v);
            }
            data.put(col, v);
        }
        return data;
    }

    private static String toSnake(String key) {
        return key == null ? "" : key.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toLowerCase();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private static Map<String, Object> pageResult(IPage<Map<String, Object>> p) {
        Map<String, Object> data = new HashMap<>();
        data.put("list", p.getRecords());
        data.put("total", p.getTotal());
        data.put("page", p.getCurrent());
        data.put("size", p.getSize());
        return data;
    }
}
