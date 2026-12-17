package com.greentune.mapper;

import com.baomidou.mybatisplus.core.metadata.IPage;
import org.apache.ibatis.annotations.InsertProvider;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;
import org.apache.ibatis.annotations.UpdateProvider;

import java.util.List;
import java.util.Map;

/**
 * 后台内容域（songs/singers/albums/playlists/banners）通用 CRUD。
 * 表名/列名由 AdminService 白名单解析后传入，不建内容域实体类，避免与内容域代码冲突。
 */
@Mapper
public interface AdminContentMapper {

    @Select("<script>SELECT * FROM ${table} WHERE deleted = 0 "
            + "<if test=\"kw != null and kw != ''\">AND ${kwCol} LIKE CONCAT('%', #{kw}, '%')</if> "
            + "<if test=\"status != null\">AND status = #{status}</if> "
            + "ORDER BY id DESC</script>")
    IPage<Map<String, Object>> pageContent(IPage<Map<String, Object>> page,
                                           @Param("table") String table,
                                           @Param("kwCol") String kwCol,
                                           @Param("kw") String kw,
                                           @Param("status") Integer status);

    @Select("SELECT * FROM ${table} WHERE id = #{id} AND deleted = 0")
    Map<String, Object> selectById(@Param("table") String table, @Param("id") Long id);

    @InsertProvider(type = AdminSqlProvider.class, method = "insert")
    int insert(@Param("table") String table, @Param("data") Map<String, Object> data);

    @UpdateProvider(type = AdminSqlProvider.class, method = "update")
    int update(@Param("table") String table, @Param("id") Long id, @Param("data") Map<String, Object> data);

    @Update("UPDATE ${table} SET deleted = 1, update_time = CURRENT_TIMESTAMP WHERE id = #{id} AND deleted = 0")
    int softDelete(@Param("table") String table, @Param("id") Long id);

    @Update("UPDATE ${table} SET status = #{status}, update_time = CURRENT_TIMESTAMP WHERE id = #{id} AND deleted = 0")
    int updateStatus(@Param("table") String table, @Param("id") Long id, @Param("status") Integer status);

    // ---- 仪表盘统计（只读跨域） ----

    @Select("SELECT COUNT(*) FROM t_song WHERE deleted = 0")
    long countSongs();

    @Select("SELECT COALESCE(SUM(play_count), 0) FROM t_song WHERE deleted = 0")
    long sumSongPlayCount();

    @Select("SELECT COALESCE(SUM(file_size), 0) FROM t_song_source WHERE deleted = 0")
    long sumSourceFileSize();

    @Select("SELECT id, name, cover, play_count, like_count FROM t_song "
            + "WHERE deleted = 0 AND status = 1 ORDER BY play_count DESC, id ASC LIMIT 10")
    List<Map<String, Object>> selectTopSongs();

    @Select("SELECT id FROM t_song WHERE deleted = 0")
    List<Long> selectAllSongIds();
}
