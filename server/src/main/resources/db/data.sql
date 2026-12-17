-- GreenTune 全库种子（幂等：先清表再插入）。H2 MODE=MySQL / MySQL 8 兼容。
-- 演示账号: admin/admin123, demo/demo123456 (BCrypt $2a$10$/ix44JibvYhhX1JwkHuzBu3jhwupNRXFdSyA6ydKdhYuFw5r1an4a)

DELETE FROM t_play_history; DELETE FROM t_user_like; DELETE FROM t_user_follow; DELETE FROM t_user_favorite;
DELETE FROM t_song_comment; DELETE FROM t_playlist_comment; DELETE FROM t_download; DELETE FROM t_order;
DELETE FROM t_banner; DELETE FROM t_chart_snapshot; DELETE FROM t_chart;
DELETE FROM t_mv_song; DELETE FROM t_mv_source; DELETE FROM t_mv;
DELETE FROM t_playlist_song; DELETE FROM t_playlist_tag; DELETE FROM t_playlist;
DELETE FROM t_song_tag; DELETE FROM t_lyric; DELETE FROM t_song_source; DELETE FROM t_song_singer; DELETE FROM t_song;
DELETE FROM t_album_singer; DELETE FROM t_album; DELETE FROM t_singer_photo; DELETE FROM t_singer;
DELETE FROM t_genre; DELETE FROM t_admin; DELETE FROM t_user;

-- 管理员 / 用户
INSERT INTO t_admin (id, username, password_hash, role) VALUES
(1, 'admin', '$2a$10$rBrk4v4dbqTJ7e3CHUicye18oMoomuBivLaWU.ZgB1FWump0qWjGy', 'super');

INSERT INTO t_user (id, username, password_hash, email, avatar, nickname, gender, signature, level, vip_type, status) VALUES
(1, 'demo', '$2a$10$/ix44JibvYhhX1JwkHuzBu3jhwupNRXFdSyA6ydKdhYuFw5r1an4a', 'demo@greentune.local', '../assets/img/covers/lc1.svg', '演示用户', 1, '听听慢速列车', 5, 'free', 1),
(2, 'xiaoya', '$2a$10$/ix44JibvYhhX1JwkHuzBu3jhwupNRXFdSyA6ydKdhYuFw5r1an4a', 'xiaoya@greentune.local', '../assets/img/covers/lc4.svg', '小雅', 2, '深夜电台听众', 3, 'vip', 1),
(3, 'azhe', '$2a$10$/ix44JibvYhhX1JwkHuzBu3jhwupNRXFdSyA6ydKdhYuFw5r1an4a', 'azhe@greentune.local', '../assets/img/covers/lc6.svg', '阿哲', 1, '通勤歌单收藏家', 2, 'free', 1);

-- 分类树：5 维度根(parent_id=0) + 子类
INSERT INTO t_genre (id, parent_id, name, dimension, sort) VALUES
(1, 0, '流派', 'genre', 1), (2, 0, '场景', 'scene', 2), (3, 0, '情感', 'mood', 3),
(4, 0, '语言', 'language', 4), (5, 0, '年代', 'era', 5),
(11, 1, '民谣', 'genre', 1), (12, 1, '流行', 'genre', 2), (13, 1, '电子', 'genre', 3),
(14, 1, '轻音乐', 'genre', 4), (15, 1, '摇滚', 'genre', 5), (16, 1, '嘻哈', 'genre', 6), (17, 1, '古典', 'genre', 7),
(21, 2, '通勤', 'scene', 1), (22, 2, '睡眠', 'scene', 2), (23, 2, '运动', 'scene', 3), (24, 2, '工作', 'scene', 4), (25, 2, '约会', 'scene', 5),
(31, 3, '治愈', 'mood', 1), (32, 3, '忧郁', 'mood', 2), (33, 3, '振奋', 'mood', 3), (34, 3, '浪漫', 'mood', 4), (35, 3, '孤独', 'mood', 5),
(41, 4, '国语', 'language', 1), (42, 4, '英语', 'language', 2), (43, 4, '纯音乐', 'language', 3), (44, 4, '粤语', 'language', 4),
(51, 5, '2020s', 'era', 1), (52, 5, '2010s', 'era', 2), (53, 5, '2000s', 'era', 3), (54, 5, '90年代', 'era', 4);

-- 歌手 8
INSERT INTO t_singer (id, name, name_en, avatar, gender, country, genre_ids, intro, verified, fans_count, album_count, mv_count, status) VALUES
(1, '绿音工作室', 'GreenTune Studio', '../assets/img/covers/lc1.svg', 0, '中国', '11,12,13,14', '本地原创厂牌，合成器与原声吉他混合的都市民谣/电子小品。', 1, 128000, 6, 3, 1),
(2, '苏晚晴', 'Su Wanqing', '../assets/img/covers/lc4.svg', 2, '中国', '12,14', '嗓音干净的流行唱作人。', 1, 860000, 4, 2, 1),
(3, '陈默', 'Chen Mo', '../assets/img/covers/lc6.svg', 1, '中国', '11,32', '城市民谣叙事歌手。', 0, 230000, 2, 1, 1),
(4, '林间风乐队', 'Winds in Woods', '../assets/img/covers/lc10.svg', 0, '中国', '15,11', '独立摇滚四人组。', 1, 410000, 3, 2, 1),
(5, '电子诗人', 'Electro Poet', '../assets/img/covers/lc2.svg', 1, '中国', '13', '合成器浪潮制作人。', 0, 150000, 2, 1, 1),
(6, '周诗涵', 'Zhou Shihan', '../assets/img/covers/lc8.svg', 2, '中国', '12,44', '粤语情歌新人。', 0, 95000, 1, 0, 1),
(7, '老唱片俱乐部', 'Old Vinyl Club', '../assets/img/covers/lc11.svg', 0, '中国', '17,14', '复古编曲室内乐团。', 1, 60000, 2, 0, 1),
(8, '海雾乐队', 'Sea Fog', '../assets/img/covers/lc12.svg', 0, '中国', '15,13', '沿海公路气息的dream pop乐队。', 0, 78000, 1, 1, 1);

-- 专辑 6
INSERT INTO t_album (id, name, cover, company, publish_date, album_type, language, song_count, duration_total, intro, status) VALUES
(1, '慢速列车', '../assets/img/covers/lc6.svg', '绿音工作室', '2026-03-01', '录音室专辑', '国语', 4, 116, '一列不赶时间的列车，四段沿途风景。', 1),
(2, '城市信号', '../assets/img/covers/lc2.svg', '绿音工作室', '2026-01-15', '录音室专辑', '国语', 2, 39, '雨夜霓虹与信号塔的 electronic 小品。', 1),
(3, '第二杯半价', '../assets/img/covers/lc3.svg', '绿音工作室', '2025-11-20', 'EP', '纯音乐', 3, 89, '午后咖啡馆限定曲目。', 1),
(4, '鲸落之前', '../assets/img/covers/lc4.svg', '绿音工作室', '2025-09-09', '单曲', '国语', 1, 26, '银河纸飞机与星尘。', 1),
(5, '深夜追击', '../assets/img/covers/lc5.svg', '电子诗人', '2026-05-05', 'EP', '纯音乐', 1, 19, '午夜十二点的城市猎人。', 1),
(6, '旷野信号', '../assets/img/covers/lc10.svg', '绿音工作室', '2026-06-21', '录音室专辑', '国语', 2, 64, '无人之境与海边的第七天。', 1);

INSERT INTO t_album_singer (album_id, singer_id) VALUES
(1,1),(2,1),(2,5),(3,1),(4,1),(4,2),(5,5),(6,1),(6,8);

-- 歌曲 20（1-12 本地原创，13-20 虚构）
INSERT INTO t_song (id, name, sub_title, album_id, duration, bpm, language, publish_date, cover, copyright_owner, vip_flag, play_count, like_count, mv_count, status) VALUES
(1, '晚风与旧信封', 'GreenTune 原创', 1, 28, 72, '国语', '2026-03-01', '../assets/img/covers/lc1.svg', '绿音工作室', 0, 152340, 3210, 1, 1),
(2, '霓虹雨夜', 'GreenTune 原创', 2, 20, 110, '纯音乐', '2026-01-15', '../assets/img/covers/lc2.svg', '绿音工作室', 0, 98210, 1876, 1, 1),
(3, '一杯拿铁的午后', 'GreenTune 原创', 3, 33, 84, '纯音乐', '2025-11-20', '../assets/img/covers/lc3.svg', '绿音工作室', 0, 201450, 5320, 0, 1),
(4, '星尘', 'GreenTune 原创', 4, 26, 96, '国语', '2025-09-09', '../assets/img/covers/lc4.svg', '绿音工作室', 0, 176800, 4102, 0, 1),
(5, '城市猎人', 'GreenTune 原创', 5, 19, 124, '纯音乐', '2026-05-05', '../assets/img/covers/lc5.svg', '绿音工作室', 1, 66300, 980, 1, 1),
(6, '慢速列车', 'GreenTune 原创', 1, 34, 68, '国语', '2026-03-01', '../assets/img/covers/lc6.svg', '绿音工作室', 0, 233100, 7650, 0, 1),
(7, '雨落三分钟', 'GreenTune 原创', 3, 29, 76, '纯音乐', '2025-11-20', '../assets/img/covers/lc7.svg', '绿音工作室', 0, 145900, 3880, 0, 1),
(8, '写给未来的信', 'GreenTune 原创', 1, 31, 80, '国语', '2026-03-01', '../assets/img/covers/lc8.svg', '绿音工作室', 0, 189200, 5904, 0, 1),
(9, '你的影子', 'GreenTune 原创', 3, 27, 88, '纯音乐', '2025-11-20', '../assets/img/covers/lc9.svg', '绿音工作室', 0, 87650, 2130, 0, 1),
(10, '无人之境', 'GreenTune 原创', 6, 36, 70, '国语', '2026-06-21', '../assets/img/covers/lc10.svg', '绿音工作室', 1, 120400, 3450, 0, 1),
(11, '归途', 'GreenTune 原创', 1, 24, 92, '国语', '2026-03-01', '../assets/img/covers/lc11.svg', '绿音工作室', 0, 168700, 4720, 0, 1),
(12, '海边的第七天', 'GreenTune 原创', 6, 28, 74, '国语', '2026-06-21', '../assets/img/covers/lc12.svg', '绿音工作室', 0, 134500, 3990, 0, 1),
(13, '月台广播', '虚构曲目', 2, 232, 90, '国语', '2024-04-12', '../assets/img/covers/lc2.svg', '演示版权方', 1, 452100, 12300, 0, 1),
(14, '玻璃海', '虚构曲目', 6, 265, 85, '英语', '2023-08-30', '../assets/img/covers/lc12.svg', '演示版权方', 0, 389000, 9800, 0, 1),
(15, '冬眠电台', '虚构曲目', 4, 248, 78, '国语', '2022-12-01', '../assets/img/covers/lc4.svg', '演示版权方', 0, 276500, 7200, 0, 1),
(16, '公路与鲸', '虚构曲目', 6, 301, 72, '国语', '2021-06-18', '../assets/img/covers/lc10.svg', '演示版权方', 1, 512300, 15600, 0, 1),
(17, '旧唱片店', '虚构曲目', 3, 218, 96, '粤语', '2020-10-10', '../assets/img/covers/lc3.svg', '演示版权方', 0, 198700, 5100, 0, 1),
(18, '凌晨四点的厨房', '虚构曲目', 5, 226, 102, '国语', '2025-02-14', '../assets/img/covers/lc5.svg', '演示版权方', 0, 145200, 3600, 0, 1),
(19, '纸月亮', '虚构曲目', 4, 240, 88, '英语', '2019-07-07', '../assets/img/covers/lc8.svg', '演示版权方', 0, 320100, 8900, 0, 1),
(20, '山海之间', '虚构曲目', 1, 288, 66, '国语', '2018-05-20', '../assets/img/covers/lc11.svg', '演示版权方', 1, 601200, 18700, 0, 1);

INSERT INTO t_song_singer (song_id, singer_id, role) VALUES
(1,1,'singer'),(2,1,'singer'),(3,1,'singer'),(4,1,'singer'),(5,1,'singer'),(5,5,'feature'),
(6,1,'singer'),(7,1,'singer'),(8,1,'singer'),(9,1,'singer'),(10,1,'singer'),(11,1,'singer'),(12,1,'singer'),(12,8,'feature'),
(13,3,'singer'),(14,8,'singer'),(15,2,'singer'),(16,4,'singer'),(17,6,'singer'),(18,5,'singer'),(19,2,'singer'),(20,7,'singer');

-- 音源三档：1-12 指向本地 mp3，13-20 指向虚构 CDN
INSERT INTO t_song_source (song_id, quality, bitrate, format, file_size, url, need_vip, status) VALUES
(1,'standard',128,'mp3',460000,'../assets/audio/w-feng.mp3',0,1),(1,'exhigh',320,'mp3',1130000,'../assets/audio/w-feng.mp3',0,1),(1,'lossless',999,'flac',3100000,'../assets/audio/w-feng.mp3',1,1),
(2,'standard',128,'mp3',330000,'../assets/audio/neon.mp3',0,1),(2,'exhigh',320,'mp3',810000,'../assets/audio/neon.mp3',0,1),(2,'lossless',999,'flac',2200000,'../assets/audio/neon.mp3',1,1),
(3,'standard',128,'mp3',540000,'../assets/audio/latte.mp3',0,1),(3,'exhigh',320,'mp3',1330000,'../assets/audio/latte.mp3',0,1),(3,'lossless',999,'flac',3700000,'../assets/audio/latte.mp3',1,1),
(4,'standard',128,'mp3',420000,'../assets/audio/stardust.mp3',0,1),(4,'exhigh',320,'mp3',1040000,'../assets/audio/stardust.mp3',0,1),(4,'lossless',999,'flac',2900000,'../assets/audio/stardust.mp3',1,1),
(5,'standard',128,'mp3',310000,'../assets/audio/hunter.mp3',0,1),(5,'exhigh',320,'mp3',770000,'../assets/audio/hunter.mp3',0,1),(5,'lossless',999,'flac',2100000,'../assets/audio/hunter.mp3',1,1),
(6,'standard',128,'mp3',560000,'../assets/audio/slowtrain.mp3',0,1),(6,'exhigh',320,'mp3',1380000,'../assets/audio/slowtrain.mp3',0,1),(6,'lossless',999,'flac',3800000,'../assets/audio/slowtrain.mp3',1,1),
(7,'standard',128,'mp3',480000,'../assets/audio/rain.mp3',0,1),(7,'exhigh',320,'mp3',1190000,'../assets/audio/rain.mp3',0,1),(7,'lossless',999,'flac',3300000,'../assets/audio/rain.mp3',1,1),
(8,'standard',128,'mp3',510000,'../assets/audio/letter.mp3',0,1),(8,'exhigh',320,'mp3',1250000,'../assets/audio/letter.mp3',0,1),(8,'lossless',999,'flac',3500000,'../assets/audio/letter.mp3',1,1),
(9,'standard',128,'mp3',440000,'../assets/audio/shadow.mp3',0,1),(9,'exhigh',320,'mp3',1090000,'../assets/audio/shadow.mp3',0,1),(9,'lossless',999,'flac',3000000,'../assets/audio/shadow.mp3',1,1),
(10,'standard',128,'mp3',590000,'../assets/audio/nowhere.mp3',0,1),(10,'exhigh',320,'mp3',1460000,'../assets/audio/nowhere.mp3',0,1),(10,'lossless',999,'flac',4100000,'../assets/audio/nowhere.mp3',1,1),
(11,'standard',128,'mp3',390000,'../assets/audio/hometown.mp3',0,1),(11,'exhigh',320,'mp3',970000,'../assets/audio/hometown.mp3',0,1),(11,'lossless',999,'flac',2700000,'../assets/audio/hometown.mp3',1,1),
(12,'standard',128,'mp3',470000,'../assets/audio/sea7.mp3',0,1),(12,'exhigh',320,'mp3',1160000,'../assets/audio/sea7.mp3',0,1),(12,'lossless',999,'flac',3200000,'../assets/audio/sea7.mp3',1,1);
INSERT INTO t_song_source (song_id, quality, bitrate, format, file_size, url, need_vip, status)
SELECT s.id, q.quality, q.bitrate, q.format, q.file_size, '../assets/audio/neon.mp3', q.need_vip, 1
FROM t_song s
CROSS JOIN (SELECT 'standard' AS quality, 128 AS bitrate, 'mp3' AS format, 3600000 AS file_size, 0 AS need_vip
            UNION ALL SELECT 'exhigh', 320, 'mp3', 9200000, 0
            UNION ALL SELECT 'lossless', 999, 'flac', 26000000, 1) q
WHERE s.id >= 13;

-- 歌词：12 首原创 LRC（由 assets/js/local.js lyrics 转换）
INSERT INTO t_lyric (song_id, language, lyric_type, content, writer) VALUES
(1, 'original', 'lrc', '[00:00.00]风把信纸吹成了帆
[00:04.20]落在我没写完的那一行
[00:08.60]邮差说地址早就搬了家
[00:13.00]我把晚风折进口袋里藏
[00:17.40]慢一点 再慢一点
[00:21.00]让这封信走完这条路', '绿音工作室'),
(2, 'original', 'lrc', '[00:00.00]雨点砸在信号塔上
[00:03.00]蓝屏的城市在倒带
[00:06.00]霓虹掉进积水里
[00:09.40]碎成一万块玻璃糖
[00:12.40]谁在雨里按下了播放', '绿音工作室'),
(3, 'original', 'lrc', '[00:00.00]奶泡还没散开
[00:05.00]窗外的光斜斜地照
[00:10.00]时针停在三点一刻
[00:15.00]整个下午都变得很慢
[00:20.00]喝完这杯再去吧
[00:25.00]把烦恼留在杯底', '绿音工作室'),
(4, 'original', 'lrc', '[00:00.00]把银河折成纸飞机
[00:05.00]掷向没有尽头的夜
[00:10.00]我们都是没名字的星尘
[00:15.00]亮一次就够了', '绿音工作室'),
(5, 'original', 'lrc', '[00:00.00]霓虹灯是我的瞄准镜
[00:03.80]影子比人更诚实
[00:07.60]猎物其实是我自己
[00:11.40]在午夜十二点整', '绿音工作室'),
(6, 'original', 'lrc', '[00:00.00]站台上的钟慢了三年
[00:06.00]没人愿意赶这班车
[00:12.00]窗外的山一帧一帧退
[00:18.00]我把终点改成沿途
[00:25.00]慢一点 再慢一点', '绿音工作室'),
(7, 'original', 'lrc', '[00:00.00]雨落了三分钟
[00:05.50]刚好够你说一句喜欢
[00:11.00]窗玻璃是旧的鼓面
[00:16.50]每一滴都在倒数
[00:21.00]三分钟 也算永远', '绿音工作室'),
(8, 'original', 'lrc', '[00:00.00]把今天折起来放进抽屉
[00:06.00]署名是明天的自己
[00:12.00]希望你还留着那张唱片
[00:18.00]也希望你还愿意听下去', '绿音工作室'),
(9, 'original', 'lrc', '[00:00.00]你的影子比人先到
[00:05.00]在门口替我按了灯
[00:10.50]它比谁都了解我的沉默
[00:16.00]却从不替我开口', '绿音工作室'),
(10, 'original', 'lrc', '[00:00.00]一直往东 越过最后一块路牌
[00:07.00]风变得很轻 像有人在告别
[00:14.00]没有人知道这里的名字
[00:21.00]也没有人听见我的歌', '绿音工作室'),
(11, 'original', 'lrc', '[00:00.00]行李箱在站台画了个圈
[00:04.50]车灯一盏一盏亮起来
[00:09.00]我把回家的路记在心里
[00:13.50]闭上眼就到了', '绿音工作室'),
(12, 'original', 'lrc', '[00:00.00]第七天的海是青灰色
[00:05.50]浪把脚印一遍遍擦掉
[00:11.00]我们说好不告别
[00:16.00]只是换个方向继续找', '绿音工作室');

-- 歌曲-标签（复用 t_genre 子类 id）
INSERT INTO t_song_tag (song_id, tag_id) VALUES
(1,11),(1,31),(1,41),(1,51),(2,13),(2,32),(2,43),(2,51),(3,14),(3,31),(3,43),(3,24),(4,12),(4,33),(4,41),(4,51),
(5,13),(5,35),(5,43),(5,21),(6,11),(6,31),(6,41),(6,21),(7,14),(7,34),(7,43),(7,22),(8,11),(8,31),(8,41),(8,24),
(9,14),(9,35),(9,43),(9,22),(10,14),(10,35),(10,41),(10,23),(11,12),(11,31),(11,41),(11,21),(12,11),(12,31),(12,41),(12,25),
(13,12),(13,32),(14,15),(14,33),(15,12),(15,34),(16,15),(16,33),(17,12),(17,31),(18,13),(18,35),(19,14),(19,34),(20,17),(20,31);

-- 歌单 5 + 关联
INSERT INTO t_playlist (id, name, cover, description, creator_id, official_flag, song_count, play_count, collect_count, status) VALUES
(1, '慢速列车：通勤民谣', '../assets/img/covers/lc6.svg', '把终点改成沿途，适合下班路上。', 1, 1, 5, 89000, 4300, 1),
(2, '深夜独处电子', '../assets/img/covers/lc5.svg', '午夜十二点整的信号。', 1, 1, 4, 45000, 1900, 1),
(3, '咖啡馆午后', '../assets/img/covers/lc3.svg', '第二杯半价的轻音乐。', 2, 0, 4, 67000, 3100, 1),
(4, '海与旷野', '../assets/img/covers/lc10.svg', '无人之境与海边的第七天。', 2, 0, 4, 38000, 1500, 1),
(5, '绿音工作室精选', '../assets/img/covers/lc1.svg', '本地原创全收录。', 1, 1, 12, 156000, 8700, 1);

INSERT INTO t_playlist_song (playlist_id, song_id, sort, recommend_note) VALUES
(1,1,1,'开场信纸'),(1,6,2,'同名主打'),(1,8,3,'给未来'),(1,11,4,'闭眼到家'),(1,13,5,'月台回声'),
(2,5,1,'瞄准镜'),(2,2,2,'雨夜霓虹'),(2,18,3,'凌晨厨房'),(2,10,4,'无人之境'),
(3,3,1,'拿铁'),(3,7,2,'雨落三分钟'),(3,9,3,'影子'),(3,17,4,'旧唱片店'),
(4,10,1,'旷野'),(4,12,2,'第七天'),(4,14,3,'玻璃海'),(4,16,4,'公路与鲸'),
(5,1,1,''),(5,2,2,''),(5,3,3,''),(5,4,4,''),(5,5,5,''),(5,6,6,''),(5,7,7,''),(5,8,8,''),(5,9,9,''),(5,10,10,''),(5,11,11,''),(5,12,12,'');

INSERT INTO t_playlist_tag (playlist_id, tag_id) VALUES
(1,11),(1,21),(2,13),(2,22),(3,14),(3,24),(4,11),(4,23),(5,12),(5,51);

-- 榜单 3 + 快照各 10
INSERT INTO t_chart (id, name, chart_type, rule_json, update_freq) VALUES
(1, '绿音热歌榜', 'hot', '{"metric":"play_count+like_count","window":"7d"}', 'daily'),
(2, '新歌速递榜', 'new', '{"metric":"publish_date desc, play_count","window":"30d"}', 'weekly'),
(3, '原创保护榜', 'original', '{"metric":"like_count","filter":"copyright_owner=绿音工作室"}', 'weekly');

INSERT INTO t_chart_snapshot (chart_id, snapshot_date, rank, song_id, prev_rank, weeks_on_chart) VALUES
(1,'2026-12-16',1,6,2,5),(1,'2026-12-16',2,20,1,8),(1,'2026-12-16',3,16,4,3),(1,'2026-12-16',4,13,3,6),
(1,'2026-12-16',5,3,6,4),(1,'2026-12-16',6,8,5,2),(1,'2026-12-16',7,19,7,9),(1,'2026-12-16',8,11,9,2),
(1,'2026-12-16',9,4,8,7),(1,'2026-12-16',10,1,NULL,1),
(2,'2026-12-16',1,12,1,2),(2,'2026-12-16',2,10,3,2),(2,'2026-12-16',3,18,2,4),(2,'2026-12-16',4,5,5,6),
(2,'2026-12-16',5,1,4,3),(2,'2026-12-16',6,6,6,10),(2,'2026-12-16',7,8,7,5),(2,'2026-12-16',8,2,8,12),
(2,'2026-12-16',9,16,9,4),(2,'2026-12-16',10,14,10,3),
(3,'2026-12-16',1,6,1,10),(3,'2026-12-16',2,8,2,5),(3,'2026-12-16',3,3,4,4),(3,'2026-12-16',4,11,3,2),
(3,'2026-12-16',5,12,6,2),(3,'2026-12-16',6,4,5,7),(3,'2026-12-16',7,1,7,3),(3,'2026-12-16',8,7,8,6),
(3,'2026-12-16',9,10,9,2),(3,'2026-12-16',10,2,10,12);

-- MV 3 + 音源 + 关联
INSERT INTO t_mv (id, name, cover, duration, publish_date, director, play_count, status) VALUES
(1, '晚风与旧信封 (MV)', '../assets/img/covers/lc1.svg', 30, '2026-03-10', '绿音工作室', 89000, 1),
(2, '霓虹雨夜 (视觉视频)', '../assets/img/covers/lc2.svg', 22, '2026-01-20', '电子诗人', 45000, 1),
(3, '城市猎人 (Lyric Video)', '../assets/img/covers/lc5.svg', 21, '2026-05-08', '绿音工作室', 23000, 1);

INSERT INTO t_mv_source (mv_id, quality, url) VALUES
(1,'720p','../assets/video/mv1-720.mp4'),(1,'1080p','../assets/video/mv1-1080.mp4'),
(2,'720p','../assets/video/mv2-720.mp4'),(2,'1080p','../assets/video/mv2-1080.mp4'),
(3,'720p','../assets/video/mv3-720.mp4'),(3,'1080p','../assets/video/mv3-1080.mp4');

INSERT INTO t_mv_song (mv_id, song_id) VALUES (1,1),(2,2),(3,5);

-- 轮播 3
INSERT INTO t_banner (id, image_url, link_type, link_target, title, sort, status) VALUES
(1, '../assets/img/covers/lc6.svg', 'playlist', '1', '慢速列车：通勤民谣上线', 1, 1),
(2, '../assets/img/covers/lc5.svg', 'song', '5', '城市猎人 MV 首发', 2, 1),
(3, '../assets/img/covers/lc1.svg', 'album', '1', '绿音工作室精选免费听', 3, 1);

-- 歌曲评论 12
INSERT INTO t_song_comment (id, song_id, user_id, content, reply_to_id, like_count, status) VALUES
(1, 6, 1, '把终点改成沿途，这句救了我整个加班夜。', 0, 320, 1),
(2, 6, 2, '慢一点 再慢一点，单曲循环中。', 0, 150, 1),
(3, 6, 3, '通勤必听第一名。', 0, 88, 1),
(4, 1, 2, '邮差说地址早就搬了家……破防。', 0, 210, 1),
(5, 1, 3, '合成器的风声好真实。', 0, 45, 1),
(6, 3, 1, '午后三点的拿铁味编曲。', 0, 130, 1),
(7, 3, 3, '当工作背景音完美。', 0, 60, 1),
(8, 5, 2, '午夜十二点整，猎人出击。', 0, 95, 1),
(9, 5, 1, '贝斯线太上头了。', 0, 40, 1),
(10, 12, 3, '海边第七天，浪声采样好评。', 0, 180, 1),
(11, 12, 2, '只是换个方向继续找——记下了。', 0, 220, 1),
(12, 10, 1, '无人之境，孤独患者的旷野。', 0, 75, 1);

-- 互动种子
INSERT INTO t_user_like (user_id, target_type, target_id) VALUES
(1,'song',6),(1,'song',1),(1,'song',12),(2,'song',6),(2,'song',5),(2,'song',16),(3,'song',3),(3,'song',1),(3,'song',8);
INSERT INTO t_user_favorite (user_id, target_type, target_id) VALUES
(1,'song',6),(1,'song',8),(1,'song',11),(2,'song',3),(2,'song',7),(2,'playlist',1),(3,'song',12),(3,'song',2);
INSERT INTO t_user_follow (user_id, target_type, target_id) VALUES
(1,'singer',1),(1,'singer',5),(2,'singer',1),(2,'singer',2),(3,'singer',8),(3,'singer',1);
INSERT INTO t_play_history (user_id, song_id, play_time, duration_played, complete_flag) VALUES
(1,6,'2026-12-15 21:30:00',34,1),(1,1,'2026-12-15 22:05:00',28,1),(1,12,'2026-12-16 08:12:00',28,1),
(1,3,'2026-12-16 13:40:00',20,0),(2,5,'2026-12-16 00:20:00',19,1),(2,6,'2026-12-16 23:10:00',34,1),(3,11,'2026-12-16 18:00:00',24,1);
