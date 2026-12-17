package com.greentune.mapper;

import java.util.Map;
import java.util.regex.Pattern;

/**
 * 后台通用内容表动态 SQL。列名已在 AdminService 白名单校验，
 * 此处再按标识符正则兜底，杜绝注入。
 */
public class AdminSqlProvider {

    private static final Pattern SAFE_COL = Pattern.compile("[a-z][a-z0-9_]*");

    public String insert(Map<String, Object> params) {
        String table = (String) params.get("table");
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) params.get("data");
        if (data == null || data.isEmpty()) {
            throw new IllegalArgumentException("empty insert data");
        }
        StringBuilder cols = new StringBuilder();
        StringBuilder vals = new StringBuilder();
        for (String col : data.keySet()) {
            checkCol(col);
            if (cols.length() > 0) {
                cols.append(", ");
                vals.append(", ");
            }
            cols.append(col);
            vals.append("#{data.").append(col).append("}");
        }
        return "INSERT INTO " + table + " (" + cols + ") VALUES (" + vals + ")";
    }

    public String update(Map<String, Object> params) {
        String table = (String) params.get("table");
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) params.get("data");
        if (data == null || data.isEmpty()) {
            throw new IllegalArgumentException("empty update data");
        }
        StringBuilder set = new StringBuilder();
        for (String col : data.keySet()) {
            checkCol(col);
            if (set.length() > 0) {
                set.append(", ");
            }
            set.append(col).append(" = #{data.").append(col).append("}");
        }
        return "UPDATE " + table + " SET " + set + ", update_time = CURRENT_TIMESTAMP WHERE id = #{id} AND deleted = 0";
    }

    private static void checkCol(String col) {
        if (col == null || !SAFE_COL.matcher(col).matches()) {
            throw new IllegalArgumentException("illegal column: " + col);
        }
    }
}
