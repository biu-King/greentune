package com.greentune.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.greentune.entity.SongComment;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

@Mapper
public interface SongCommentMapper extends BaseMapper<SongComment> {

    /** 歌曲评论列表（含昵称头像，热评按 like_count desc） */
    @Select("SELECT c.id, c.song_id, c.user_id, c.content, c.reply_to_id, c.like_count, c.create_time, "
            + "u.nickname, u.avatar, s.name AS song_name "
            + "FROM t_song_comment c "
            + "JOIN t_user u ON u.id = c.user_id AND u.deleted = 0 "
            + "LEFT JOIN t_song s ON s.id = c.song_id AND s.deleted = 0 "
            + "WHERE c.deleted = 0 AND c.status = 1 AND c.song_id = #{songId} "
            + "ORDER BY c.like_count DESC, c.id DESC "
            + "LIMIT #{size} OFFSET #{offset}")
    List<Map<String, Object>> selectBySong(@Param("songId") Long songId,
                                          @Param("offset") long offset,
                                          @Param("size") long size);

    @Select("SELECT COUNT(*) FROM t_song_comment WHERE deleted = 0 AND status = 1 AND song_id = #{songId}")
    long countBySong(@Param("songId") Long songId);

    /** 后台评论审核分页 */
    @Select("<script>SELECT c.id, c.song_id, c.user_id, c.content, c.like_count, c.status, c.create_time, "
            + "u.nickname, u.avatar, s.name AS song_name "
            + "FROM t_song_comment c "
            + "JOIN t_user u ON u.id = c.user_id AND u.deleted = 0 "
            + "LEFT JOIN t_song s ON s.id = c.song_id AND s.deleted = 0 "
            + "WHERE c.deleted = 0 "
            + "<if test=\"status != null\">AND c.status = #{status}</if> "
            + "ORDER BY c.id DESC</script>")
    IPage<Map<String, Object>> pageForAudit(IPage<Map<String, Object>> page, @Param("status") Integer status);
}
