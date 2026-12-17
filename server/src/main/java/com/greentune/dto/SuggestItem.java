package com.greentune.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** 搜索联想项 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SuggestItem {
    /** song / singer */
    private String type;
    private Long id;
    private String name;
}
