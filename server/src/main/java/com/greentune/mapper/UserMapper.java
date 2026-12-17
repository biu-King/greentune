package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.greentune.entity.User;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface UserMapper extends BaseMapper<User> {

    /** 我创建的歌单（只读跨域查询，不建内容域实体） */
    @Select("SELECT id, name, cover, description, song_count, play_count, collect_count, official_flag, create_time "
            + "FROM t_playlist WHERE deleted = 0 AND creator_id = #{userId} ORDER BY id DESC")
    List<Map<String, Object>> selectUserPlaylists(@Param("userId") Long userId);

    /** 后台用户分页 */
    @Select("<script>SELECT id, username, nickname, email, phone, avatar, level, vip_type, vip_expire_time, status, create_time "
            + "FROM t_user WHERE deleted = 0 "
            + "<if test=\"kw != null and kw != ''\">AND (username LIKE CONCAT('%', #{kw}, '%') OR nickname LIKE CONCAT('%', #{kw}, '%'))</if> "
            + "<if test=\"status != null\">AND status = #{status}</if> "
            + "ORDER BY id DESC</script>")
    IPage<Map<String, Object>> pageUsers(IPage<Map<String, Object>> page,
                                         @Param("kw") String kw,
                                         @Param("status") Integer status);

    @Select("SELECT COUNT(*) FROM t_user WHERE deleted = 0")
    long countUsers();
}
