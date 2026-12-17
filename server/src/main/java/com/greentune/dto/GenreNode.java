package com.greentune.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** 曲风树节点（parent_id=0 为根） */
@Data
public class GenreNode {
    private Long id;
    private String name;
    private String dimension;
    private Integer sort;
    private List<GenreNode> children = new ArrayList<>();
}
