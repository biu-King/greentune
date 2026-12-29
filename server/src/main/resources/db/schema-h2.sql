-- 绿音音乐 H2(MODE=MySQL) 开发库表结构 —— 与任务书第四节对应
-- 生产 MySQL 请使用 db/schema-mysql.sql

CREATE TABLE IF NOT EXISTS t_user (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  email VARCHAR(128),
  phone VARCHAR(20),
  avatar VARCHAR(512),
  nickname VARCHAR(64),
  gender TINYINT DEFAULT 0,
  birthday DATE,
  signature VARCHAR(255),
  settings TEXT,
  level INT DEFAULT 1,
  vip_type VARCHAR(16) DEFAULT 'free',
  vip_expire_time TIMESTAMP NULL,
  status TINYINT DEFAULT 1,
  register_ip VARCHAR(64),
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_admin (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  role VARCHAR(32) DEFAULT 'operator',
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_singer (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  name_en VARCHAR(128),
  avatar VARCHAR(512),
  banner VARCHAR(512),
  gender TINYINT DEFAULT 0,
  country VARCHAR(64),
  birth_place VARCHAR(128),
  birth_date DATE,
  active_years VARCHAR(64),
  genre_ids VARCHAR(255),
  intro CLOB,
  label_company VARCHAR(128),
  verified TINYINT DEFAULT 0,
  fans_count BIGINT DEFAULT 0,
  album_count INT DEFAULT 0,
  mv_count INT DEFAULT 0,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_singer_photo (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  singer_id BIGINT NOT NULL,
  url VARCHAR(512) NOT NULL,
  sort INT DEFAULT 0,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_album (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  name_en VARCHAR(255),
  cover VARCHAR(512),
  company VARCHAR(128),
  publish_date DATE,
  album_type VARCHAR(32),
  language VARCHAR(32),
  song_count INT DEFAULT 0,
  duration_total BIGINT DEFAULT 0,
  intro CLOB,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_album_singer (
  album_id BIGINT NOT NULL,
  singer_id BIGINT NOT NULL,
  PRIMARY KEY (album_id, singer_id)
);

CREATE TABLE IF NOT EXISTS t_song (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  sub_title VARCHAR(128),
  alias VARCHAR(255),
  album_id BIGINT,
  duration INT NOT NULL,
  bpm INT,
  music_key VARCHAR(16),
  language VARCHAR(32),
  publish_date DATE,
  cover VARCHAR(512),
  copyright_owner VARCHAR(128),
  region_limit VARCHAR(255),
  vip_flag TINYINT DEFAULT 0,
  play_count BIGINT DEFAULT 0,
  like_count BIGINT DEFAULT 0,
  mv_count INT DEFAULT 0,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_song_singer (
  song_id BIGINT NOT NULL,
  singer_id BIGINT NOT NULL,
  role VARCHAR(32) DEFAULT 'singer',
  PRIMARY KEY (song_id, singer_id, role)
);

CREATE TABLE IF NOT EXISTS t_song_source (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  song_id BIGINT NOT NULL,
  quality VARCHAR(16) NOT NULL,
  bitrate INT,
  format VARCHAR(16),
  file_size BIGINT,
  url VARCHAR(1024),
  need_vip TINYINT DEFAULT 0,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_lyric (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  song_id BIGINT NOT NULL,
  language VARCHAR(16) DEFAULT 'original',
  lyric_type VARCHAR(8) DEFAULT 'lrc',
  content CLOB,
  writer VARCHAR(128),
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_genre (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  parent_id BIGINT DEFAULT 0,
  name VARCHAR(64) NOT NULL,
  dimension VARCHAR(16) NOT NULL,
  sort INT DEFAULT 0,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_song_tag (
  song_id BIGINT NOT NULL,
  tag_id BIGINT NOT NULL,
  PRIMARY KEY (song_id, tag_id)
);

CREATE TABLE IF NOT EXISTS t_playlist (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  cover VARCHAR(512),
  description CLOB,
  creator_id BIGINT DEFAULT 0,
  official_flag TINYINT DEFAULT 0,
  song_count INT DEFAULT 0,
  play_count BIGINT DEFAULT 0,
  collect_count BIGINT DEFAULT 0,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_playlist_song (
  playlist_id BIGINT NOT NULL,
  song_id BIGINT NOT NULL,
  sort INT DEFAULT 0,
  recommend_note VARCHAR(255),
  PRIMARY KEY (playlist_id, song_id)
);

CREATE TABLE IF NOT EXISTS t_playlist_tag (
  playlist_id BIGINT NOT NULL,
  tag_id BIGINT NOT NULL,
  PRIMARY KEY (playlist_id, tag_id)
);

CREATE TABLE IF NOT EXISTS t_mv (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  cover VARCHAR(512),
  duration INT,
  publish_date DATE,
  director VARCHAR(128),
  play_count BIGINT DEFAULT 0,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_mv_source (
  mv_id BIGINT NOT NULL,
  quality VARCHAR(16) NOT NULL,
  url VARCHAR(1024),
  PRIMARY KEY (mv_id, quality)
);

CREATE TABLE IF NOT EXISTS t_mv_song (
  mv_id BIGINT NOT NULL,
  song_id BIGINT NOT NULL,
  PRIMARY KEY (mv_id, song_id)
);

CREATE TABLE IF NOT EXISTS t_chart (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  chart_type VARCHAR(32),
  rule_json CLOB,
  update_freq VARCHAR(16),
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_chart_snapshot (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  chart_id BIGINT NOT NULL,
  snapshot_date DATE NOT NULL,
  rank INT NOT NULL,
  song_id BIGINT NOT NULL,
  prev_rank INT,
  weeks_on_chart INT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_song_comment (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  song_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  content VARCHAR(500) NOT NULL,
  reply_to_id BIGINT DEFAULT 0,
  like_count INT DEFAULT 0,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_playlist_comment (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  playlist_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  content VARCHAR(500) NOT NULL,
  reply_to_id BIGINT DEFAULT 0,
  like_count INT DEFAULT 0,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_user_like (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  target_type VARCHAR(16) NOT NULL,
  target_id BIGINT NOT NULL,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_user_follow (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  target_type VARCHAR(16) NOT NULL,
  target_id BIGINT NOT NULL,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_user_favorite (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  target_type VARCHAR(16) NOT NULL,
  target_id BIGINT NOT NULL,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_play_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  song_id BIGINT NOT NULL,
  play_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  duration_played INT,
  complete_flag TINYINT DEFAULT 0,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_banner (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  image_url VARCHAR(512),
  link_type VARCHAR(32),
  link_target VARCHAR(255),
  title VARCHAR(255),
  sort INT DEFAULT 0,
  start_time TIMESTAMP NULL,
  end_time TIMESTAMP NULL,
  status TINYINT DEFAULT 1,
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_order (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  product_type VARCHAR(16) NOT NULL,
  product_id BIGINT,
  amount DECIMAL(10,2),
  pay_status TINYINT DEFAULT 0,
  pay_time TIMESTAMP NULL,
  trade_no VARCHAR(64),
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS t_download (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  song_id BIGINT NOT NULL,
  quality VARCHAR(16),
  status TINYINT DEFAULT 0,
  file_url VARCHAR(1024),
  create_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  update_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted TINYINT DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_song_album ON t_song(album_id);
CREATE INDEX IF NOT EXISTS idx_song_status ON t_song(status, publish_date);
CREATE INDEX IF NOT EXISTS idx_song_play ON t_song(play_count);
CREATE INDEX IF NOT EXISTS idx_ss_singer ON t_song_singer(singer_id);
CREATE INDEX IF NOT EXISTS idx_src_song ON t_song_source(song_id);
CREATE INDEX IF NOT EXISTS idx_lyric_song ON t_lyric(song_id);
CREATE INDEX IF NOT EXISTS idx_cm_song ON t_song_comment(song_id);
CREATE INDEX IF NOT EXISTS idx_hist_user ON t_play_history(user_id);
CREATE INDEX IF NOT EXISTS idx_like_user ON t_user_like(user_id, target_type);
CREATE INDEX IF NOT EXISTS idx_snap_chart ON t_chart_snapshot(chart_id, snapshot_date);
-- 20261229f 性能批: 歌单/收藏/关注高频查询补索引
CREATE INDEX IF NOT EXISTS idx_pl_creator ON t_playlist(creator_id);
CREATE INDEX IF NOT EXISTS idx_ps_song ON t_playlist_song(song_id);
CREATE INDEX IF NOT EXISTS idx_pcm_playlist ON t_playlist_comment(playlist_id);
CREATE INDEX IF NOT EXISTS idx_fav_user ON t_user_favorite(user_id, target_type);
CREATE INDEX IF NOT EXISTS idx_follow_user ON t_user_follow(user_id, target_type);

-- A2 2026-12-29 settings 列迁移(对已有文件库幂等补列; 新库 CREATE TABLE 已含此列, 重复执行无副作用)
ALTER TABLE t_user ADD COLUMN IF NOT EXISTS settings TEXT;
