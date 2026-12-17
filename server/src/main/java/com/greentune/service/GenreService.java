package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.dto.GenreNode;
import com.greentune.entity.Genre;
import com.greentune.mapper.GenreMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class GenreService {

    private final GenreMapper genreMapper;

    /** 按维度返回曲风树，parent_id=0 为根 */
    public List<GenreNode> tree(String dimension) {
        var w = Wrappers.<Genre>lambdaQuery();
        if (StringUtils.hasText(dimension)) {
            w.eq(Genre::getDimension, dimension.trim());
        }
        w.orderByAsc(Genre::getSort).orderByAsc(Genre::getId);
        List<Genre> all = genreMapper.selectList(w);
        Map<Long, GenreNode> nodes = new LinkedHashMap<>();
        for (Genre g : all) {
            GenreNode n = new GenreNode();
            n.setId(g.getId());
            n.setName(g.getName());
            n.setDimension(g.getDimension());
            n.setSort(g.getSort());
            nodes.put(g.getId(), n);
        }
        List<GenreNode> roots = new ArrayList<>();
        for (Genre g : all) {
            GenreNode n = nodes.get(g.getId());
            GenreNode parent = g.getParentId() == null ? null : nodes.get(g.getParentId());
            if (parent != null) {
                parent.getChildren().add(n);
            } else {
                roots.add(n);
            }
        }
        return roots;
    }

    /** 曲风参数兼容 id 或名称，解析失败返回 null */
    public Long resolveId(String value) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        String v = value.trim();
        try {
            return Long.parseLong(v);
        } catch (NumberFormatException ignored) {
        }
        Genre g = genreMapper.selectOne(Wrappers.<Genre>lambdaQuery()
                .eq(Genre::getName, v).last("LIMIT 1"));
        return g == null ? null : g.getId();
    }
}
