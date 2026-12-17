package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.greentune.entity.PlaylistComment;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface PlaylistCommentMapper extends BaseMapper<PlaylistComment> {

    @Select("SELECT c.id, c.playlist_id, c.user_id, c.content, c.reply_to_id, c.like_count, c.create_time, "
            + "u.nickname, u.avatar, p.name AS playlist_name "
            + "FROM t_playlist_comment c "
            + "JOIN t_user u ON u.id = c.user_id AND u.deleted = 0 "
            + "LEFT JOIN t_playlist p ON p.id = c.playlist_id AND p.deleted = 0 "
            + "WHERE c.deleted = 0 AND c.status = 1 AND c.playlist_id = #{playlistId} "
            + "ORDER BY c.like_count DESC, c.id DESC "
            + "LIMIT #{size} OFFSET #{offset}")
    List<Map<String, Object>> selectByPlaylist(@Param("playlistId") Long playlistId,
                                               @Param("offset") long offset,
                                               @Param("size") long size);

    @Select("<script>SELECT c.id, c.playlist_id, c.user_id, c.content, c.like_count, c.status, c.create_time, "
            + "u.nickname, u.avatar, p.name AS playlist_name "
            + "FROM t_playlist_comment c "
            + "JOIN t_user u ON u.id = c.user_id AND u.deleted = 0 "
            + "LEFT JOIN t_playlist p ON p.id = c.playlist_id AND p.deleted = 0 "
            + "WHERE c.deleted = 0 "
            + "<if test=\"status != null\">AND c.status = #{status}</if> "
            + "ORDER BY c.id DESC</script>")
    IPage<Map<String, Object>> pageForAudit(IPage<Map<String, Object>> page, @Param("status") Integer status);
}
