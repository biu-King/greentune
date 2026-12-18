package com.greentune.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * 网易云音乐公开 Web 接口代理。
 * 使用 JDK HttpClient 请求上游，带内存 TTL 缓存与失败重试。
 */
@Service
public class NetEaseService {

    // ===== 对外数据形状 =====
    public record ArtistBrief(long id, String name) {}

    public record Song(long id, String name, List<ArtistBrief> artists, String artistNames,
                       long albumId, String albumName, String cover, int duration, int fee, String alias) {}

    public record Artist(long id, String name, String alias, String cover, String area,
                         int albumSize, int musicSize, int mvSize, boolean followed, String briefDesc) {}

    public record Playlist(long id, String name, String cover, long playCount, int trackCount,
                           List<String> tags, String creator, String description) {}

    public record SearchResult(long total, List<Song> songs) {}

    public record Lyric(String lrc, String tlyric) {}

    public record ArtistList(List<Artist> list, boolean more) {}

    public record Album(long id, String name, String cover, long publishTime, int songCount) {}

    public record ArtistDetail(Artist artist, List<Song> hotSongs, List<Album> albums) {}

    public record PlaylistList(List<Playlist> list, boolean more) {}

    public record PlaylistDetail(long id, String name, String cover, String description, long playCount,
                                 int trackCount, List<String> tags, String creator, List<Song> tracks) {}

    public record Chart(long id, String name, String cover, String updateTime, String description, List<Song> tracks) {}

    public record ChartList(List<Chart> list) {}

    public record SongList(List<Song> list) {}

    private record PlaylistData(PlaylistDetail detail, long updateTime) {}

    private record ChartDef(long id, String name) {}

    private record CacheEntry(Object value, long expireAt) {}

    // ===== 常量与客户端 =====
    private static final String BASE = "https://music.163.com";
    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
    private static final String REFERER = "https://music.163.com/";
    private static final Duration TIMEOUT = Duration.ofSeconds(7);
    private static final int CACHE_MAX = 600;

    private static final List<ChartDef> CHART_DEFS = List.of(
            new ChartDef(19723756L, "云音乐飙升榜"),
            new ChartDef(3779629L, "云音乐新歌榜"),
            new ChartDef(3778678L, "云音乐热歌榜"),
            new ChartDef(2884035L, "云音乐原创榜")
    );

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final ZoneId ZONE_SH = ZoneId.of("Asia/Shanghai");

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private final ObjectMapper mapper = new ObjectMapper();

    private final ConcurrentHashMap<String, CacheEntry> cache = new ConcurrentHashMap<>();

    private final ExecutorService chartPool = Executors.newFixedThreadPool(4, r -> {
        Thread t = new Thread(r, "netease-chart");
        t.setDaemon(true);
        return t;
    });

    // ===== 端点实现 =====

    /** 搜索歌曲 */
    public SearchResult search(String kw, int limit, int offset) {
        String keyword = kw == null ? "" : kw.trim();
        int lim = clamp(limit, 1, 100, 20);
        int off = Math.max(offset, 0);
        if (keyword.isEmpty()) {
            return new SearchResult(0, List.of());
        }
        return cached("search:" + keyword + ":" + lim + ":" + off, 180_000, () -> {
            JsonNode root = getJson(BASE + "/api/search/get/web?s=" + enc(keyword)
                    + "&type=1&limit=" + lim + "&offset=" + off);
            JsonNode result = root.path("result");
            JsonNode arr = firstArray(result, "songs");
            if (arr == null) {
                arr = firstArray(root, "songs");
            }
            List<Song> songs = new ArrayList<>();
            if (arr != null) {
                for (JsonNode n : arr) {
                    songs.add(parseSong(n, null));
                }
            }
            // 搜索接口通常不返回封面，批量调歌曲详情补齐
            List<Long> needCover = songs.stream()
                    .filter(s -> s.cover().isEmpty() && s.id() > 0)
                    .map(Song::id).toList();
            if (!needCover.isEmpty()) {
                try {
                    Map<Long, Song> detail = fetchSongsByIds(needCover);
                    List<Song> filled = new ArrayList<>(songs.size());
                    for (Song s : songs) {
                        Song d = detail.get(s.id());
                        if (s.cover().isEmpty() && d != null && !d.cover().isEmpty()) {
                            filled.add(new Song(s.id(), s.name(), s.artists(), s.artistNames(),
                                    s.albumId(), s.albumName(), d.cover(), s.duration(), s.fee(), s.alias()));
                        } else {
                            filled.add(s);
                        }
                    }
                    songs = filled;
                } catch (Exception ignored) {
                    // 封面补全失败不影响搜索主流程
                }
            }
            long total = longVal(result, "songCount", "total");
            if (total <= 0) {
                total = songs.size();
            }
            return new SearchResult(total, rankByRelevance(songs, keyword));
        });
    }

    /** 搜索相关性排序：优先原唱/精确歌名，压低翻唱、伴奏、KTV、纯音乐等版本 */
    private static List<Song> rankByRelevance(List<Song> songs, String keyword) {
        if (songs == null || songs.size() <= 1) return songs == null ? List.of() : songs;
        String raw = keyword == null ? "" : keyword.trim().toLowerCase();
        List<String> tokens = new ArrayList<>();
        for (String t : raw.split("\\s+")) {
            if (!t.isBlank()) tokens.add(t);
        }
        List<Song> copy = new ArrayList<>(songs);
        copy.sort((a, b) -> Integer.compare(scoreSong(b, raw, tokens), scoreSong(a, raw, tokens)));
        return copy;
    }

    private static int scoreSong(Song s, String rawQuery, List<String> tokens) {
        String title = normalizeText(s.name());
        String artist = normalizeText(s.artistNames());
        String album = normalizeText(s.albumName());
        String q = normalizeText(rawQuery);
        int score = 0;
        for (String t : tokens) {
            String n = normalizeText(t);
            if (n.isEmpty()) continue;
            if (title.equals(n)) score += 80;
            else if (title.startsWith(n)) score += 45;
            else if (title.contains(n)) score += 28;
            if (artist.equals(n)) score += 90;
            else if (artist.contains(n)) score += 55;
            else if (album.contains(n)) score += 8;
        }
        if (title.equals(q)) score += 60;
        if (rawQuery.contains(" ") && artist.contains(normalizeText(rawQuery.replace(" ", "")))) score += 30;
        String[] badWords = {"原唱", "翻唱", "伴奏", "ktv", "纯音乐", "钢琴版", "吉他版", "dj版",
                "cover", "片段", "试听", "铃声", "串烧", "降调", "加速", "慢摇", "现场版"};
        for (String b : badWords) {
            if (title.contains(b)) { score -= 35; break; }
        }
        if (artist.contains("cover") || artist.contains("翻唱")) score -= 30;
        // 查询包含歌手名且歌手精确匹配时，强力加权
        for (String t : tokens) {
            String n = normalizeText(t);
            if (!n.isEmpty() && artist.equals(n)) { score += 60; break; }
        }
        return score;
    }

    private static String normalizeText(String s) {
        if (s == null) return "";
        return s.toLowerCase().replaceAll("[\\s\\p{Punct}，。·、（）()\\[\\]【】《》]+", "");
    }

    /** 歌词（原文 + 翻译） */
    public Lyric lyric(long id) {
        return cached("lyric:" + id, 600_000, () -> {
            JsonNode root = getJson(BASE + "/api/song/lyric?id=" + id + "&lv=1&kv=1&tv=-1");
            String lrc = root.path("lrc").path("lyric").asText("");
            String tlyric = root.path("tlyric").path("lyric").asText("");
            return new Lyric(lrc == null ? "" : lrc, tlyric == null ? "" : tlyric);
        });
    }

    /** 音频流代理：透传 Range，支持 200/206，流式拷贝不占内存 */
    public void stream(long id, String range, HttpServletResponse response) throws IOException {
        String url = resolveStreamUrl(id);
        if (url == null) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        HttpResponse<InputStream> upstream = null;
        for (int attempt = 0; attempt < 2 && upstream == null; attempt++) {
            try {
                HttpRequest.Builder b = reqBuilder(url);
                if (range != null && !range.isBlank()) {
                    b.header("Range", range.trim());
                }
                HttpResponse<InputStream> r = http.send(b.GET().build(),
                        HttpResponse.BodyHandlers.ofInputStream());
                if (r.statusCode() == 200 || r.statusCode() == 206) {
                    upstream = r;
                } else {
                    try (InputStream ignored = r.body()) {
                        // 丢弃非 2xx 响应体
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } catch (Exception ignored) {
                // 重试一次
            }
        }
        if (upstream == null) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        try (InputStream in = upstream.body()) {
            response.setStatus(upstream.statusCode());
            response.setContentType(upstream.headers().firstValue("Content-Type").orElse("audio/mpeg"));
            upstream.headers().firstValue("Content-Length")
                    .ifPresent(v -> response.setHeader("Content-Length", v));
            upstream.headers().firstValue("Content-Range")
                    .ifPresent(v -> response.setHeader("Content-Range", v));
            response.setHeader("Accept-Ranges", "bytes");
            response.setHeader("Cache-Control", "public, max-age=3600");
            response.setHeader("Access-Control-Allow-Origin", "*");
            in.transferTo(response.getOutputStream());
            response.flushBuffer();
        } catch (IOException ignored) {
            // 客户端断开或上游中断，不抛 500
        }
    }

    /** 歌手列表 */
    public ArtistList artists(String area, String initial, int limit, int offset, int type) {
        String areaParam = normalizeAreaParam(area);
        String initParam = normalizeInitial(initial);
        int lim = clamp(limit, 1, 100, 30);
        int off = Math.max(offset, 0);
        int typ = type <= 0 ? 1 : type;
        String areaHint = mapArea(areaParam);
        String key = "artists:" + typ + ":" + areaParam + ":" + initParam + ":" + lim + ":" + off;
        return cached(key, 600_000, () -> {
            JsonNode root = getJson(BASE + "/api/artist/list?type=" + typ + "&area=" + areaParam
                    + "&initial=" + initParam + "&limit=" + lim + "&offset=" + off);
            JsonNode arr = firstArray(root, "artists", "list", "data");
            List<Artist> list = new ArrayList<>();
            if (arr != null) {
                for (JsonNode n : arr) {
                    list.add(parseArtist(n, areaHint));
                }
            }
            boolean more = boolVal(root, "more", list.size() >= lim);
            return new ArtistList(list, more);
        });
    }

    /** 歌手详情：基本信息 + 热门歌曲 + 专辑 */
    public ArtistDetail artistDetail(long id) {
        return cached("artist:" + id, 600_000, () -> {
            JsonNode root = getJson(BASE + "/api/v1/artist/" + id);
            JsonNode a = root.path("artist");
            Artist artist = parseArtist(a.isMissingNode() || a.isNull() ? mapper.createObjectNode() : a, null);
            List<Song> hotSongs = new ArrayList<>();
            JsonNode hs = firstArray(root, "hotSongs");
            if (hs != null) {
                for (JsonNode n : hs) {
                    hotSongs.add(parseSong(n, null));
                }
            }
            List<Album> albums = new ArrayList<>();
            try {
                JsonNode ar = getJson(BASE + "/api/artist/albums/" + id + "?limit=12&offset=0");
                JsonNode arr = firstArray(ar, "hotAlbums", "albums", "list");
                if (arr != null) {
                    for (JsonNode n : arr) {
                        albums.add(new Album(
                                longVal(n, "id"),
                                text(n, "name"),
                                httpsUrl(text(n, "picUrl", "coverImgUrl", "blurPicUrl", "img1v1Url")),
                                longVal(n, "publishTime"),
                                intVal(n, "size", "songCount", "trackCount")));
                    }
                }
            } catch (Exception ignored) {
                // 专辑拉取失败不影响歌手主体
            }
            return new ArtistDetail(artist, hotSongs, albums);
        });
    }

    /** 歌单列表 */
    public PlaylistList playlists(String cat, int limit, int offset) {
        String c = cat == null || cat.isBlank() ? "全部" : cat.trim();
        int lim = clamp(limit, 1, 100, 12);
        int off = Math.max(offset, 0);
        return cached("playlists:" + c + ":" + lim + ":" + off, 300_000, () -> {
            JsonNode root = getJson(BASE + "/api/playlist/list?cat=" + enc(c)
                    + "&order=hot&limit=" + lim + "&offset=" + off);
            JsonNode arr = firstArray(root, "playlists", "list");
            List<Playlist> list = new ArrayList<>();
            if (arr != null) {
                for (JsonNode n : arr) {
                    list.add(parsePlaylist(n));
                }
            }
            boolean more = boolVal(root, "more", list.size() >= lim);
            return new PlaylistList(list, more);
        });
    }

    /** 歌单详情（tracks 不全时用 trackIds 分批补齐） */
    public PlaylistDetail playlistDetail(long id) {
        return playlistData(id).detail();
    }

    /** 榜单：固定 4 个榜并发拉取，每榜取前 30 首 */
    public ChartList charts() {
        return cached("charts", 300_000, () -> {
            List<CompletableFuture<Chart>> futures = new ArrayList<>();
            for (ChartDef def : CHART_DEFS) {
                futures.add(CompletableFuture.supplyAsync(() -> {
                    PlaylistData pd = playlistData(def.id());
                    PlaylistDetail d = pd.detail();
                    List<Song> all = d.tracks();
                    List<Song> top = new ArrayList<>(all.subList(0, Math.min(30, all.size())));
                    return new Chart(def.id(), def.name(), d.cover(),
                            formatDate(pd.updateTime()), d.description(), top);
                }, chartPool));
            }
            List<Chart> list = new ArrayList<>();
            for (CompletableFuture<Chart> f : futures) {
                try {
                    list.add(f.join());
                } catch (Exception e) {
                    Throwable cause = e.getCause() != null ? e.getCause() : e;
                    throw new IllegalStateException(msgOf(cause), cause);
                }
            }
            return new ChartList(list);
        });
    }

    /** 新歌速递，失败时回退到新歌榜 */
    public SongList newsongs(int limit) {
        int lim = clamp(limit, 1, 100, 20);
        return cached("newsongs:" + lim, 300_000, () -> {
            List<Song> list = new ArrayList<>();
            try {
                JsonNode root = getJson(BASE + "/api/personalized/newsong?limit=" + lim);
                JsonNode arr = root.get("result");
                if (arr != null && arr.isArray()) {
                    for (JsonNode item : arr) {
                        if (list.size() >= lim) {
                            break;
                        }
                        JsonNode songNode = item.get("song");
                        if (songNode == null || songNode.isNull()) {
                            songNode = item;
                        }
                        Song s = parseSong(songNode, text(item, "picUrl"));
                        // fee=0 免费优先, fee>0 标记 VIP 留给 playTrack 层破解
                        list.add(s);
                    }
                }
            } catch (Exception ignored) {
                // 走榜单回退
            }
            if (list.isEmpty()) {
                PlaylistDetail pd = playlistDetail(3779629L);
                List<Song> tracks = pd.tracks();
                list = new ArrayList<>(tracks.subList(0, Math.min(lim, tracks.size())));
            }
            return new SongList(list);
        });
    }

    /** 单曲详情 */
    public Song song(long id) {
        return cached("song:" + id, 600_000, () -> {
            JsonNode root = getJson(BASE + "/api/song/detail?ids=" + enc("[" + id + "]"));
            JsonNode arr = root.get("songs");
            if (arr == null || !arr.isArray() || arr.isEmpty()) {
                throw new IllegalStateException("歌曲不存在");
            }
            return parseSong(arr.get(0), null);
        });
    }

    // ===== 内部实现 =====

    private PlaylistData playlistData(long id) {
        return cached("playlist:" + id, 300_000, () -> buildPlaylistData(id));
    }

    private PlaylistData buildPlaylistData(long id) {
        JsonNode root = getJson(BASE + "/api/v6/playlist/detail?id=" + id + "&n=1000");
        JsonNode p = root.path("playlist");
        if (p.isMissingNode() || p.isNull() || p.isEmpty()) {
            throw new IllegalStateException("歌单不存在");
        }
        long pid = longVal(p, "id");
        if (pid <= 0) {
            pid = id;
        }
        String name = text(p, "name");
        String cover = httpsUrl(text(p, "coverImgUrl", "cover", "picUrl"));
        String description = text(p, "description");
        long playCount = longVal(p, "playCount", "playcount");
        List<String> tags = new ArrayList<>();
        JsonNode tagsNode = p.get("tags");
        if (tagsNode != null && tagsNode.isArray()) {
            for (JsonNode t : tagsNode) {
                String s = t.asText("").trim();
                if (!s.isEmpty()) {
                    tags.add(s);
                }
            }
        }
        String creator = text(p.path("creator"), "nickname", "name");
        if (creator.isEmpty()) {
            creator = text(p, "creatorName");
        }
        long updateTime = longVal(p, "updateTime");

        LinkedHashMap<Long, Song> map = new LinkedHashMap<>();
        JsonNode tracksArr = p.get("tracks");
        if (tracksArr != null && tracksArr.isArray()) {
            for (JsonNode t : tracksArr) {
                Song s = parseSong(t, null);
                if (s.id() > 0 && !map.containsKey(s.id())) {
                    map.put(s.id(), s);
                }
            }
        }
        LinkedHashSet<Long> order = new LinkedHashSet<>();
        JsonNode tids = p.get("trackIds");
        if (tids != null && tids.isArray()) {
            for (JsonNode t : tids) {
                long tid = t.isNumber() ? t.asLong() : longVal(t, "id");
                if (tid > 0) {
                    order.add(tid);
                }
            }
        }
        List<Song> tracks = new ArrayList<>();
        if (!order.isEmpty()) {
            List<Long> missing = new ArrayList<>();
            for (Long tid : order) {
                if (!map.containsKey(tid)) {
                    missing.add(tid);
                }
            }
            if (!missing.isEmpty()) {
                try {
                    map.putAll(fetchSongsByIds(missing));
                } catch (Exception ignored) {
                    // 补齐失败时保留已有 tracks
                }
            }
            for (Long tid : order) {
                Song s = map.get(tid);
                if (s != null) {
                    tracks.add(s);
                }
            }
            if (tracks.isEmpty()) {
                tracks.addAll(map.values());
            }
        } else {
            tracks.addAll(map.values());
        }
        int trackCount = intVal(p, "trackCount", "trackNumber", "songCount");
        if (trackCount <= 0) {
            trackCount = tracks.size();
        }
        PlaylistDetail detail = new PlaylistDetail(pid, name, cover, description, playCount,
                trackCount, tags, creator, tracks);
        return new PlaylistData(detail, updateTime);
    }

    /** 批量拉取歌曲详情（每批 50 首） */
    private Map<Long, Song> fetchSongsByIds(List<Long> ids) {
        Map<Long, Song> result = new LinkedHashMap<>();
        for (int i = 0; i < ids.size(); i += 50) {
            List<Long> batch = ids.subList(i, Math.min(ids.size(), i + 50));
            String joined = batch.stream().map(String::valueOf).collect(Collectors.joining(","));
            JsonNode root = getJson(BASE + "/api/song/detail?ids=" + enc("[" + joined + "]"));
            JsonNode songs = root.get("songs");
            if (songs != null && songs.isArray()) {
                for (JsonNode s : songs) {
                    Song song = parseSong(s, null);
                    if (song.id() > 0) {
                        result.put(song.id(), song);
                    }
                }
            }
        }
        return result;
    }

    /** 解析可播放 URL（320k 优先，VIP 曲目走 gdstudio 镜像破解，缓存 10 分钟） */
    private String resolveStreamUrl(long id) {
        String key = "stream:" + id;
        Object cachedVal = cacheGet(key);
        if (cachedVal instanceof String s) {
            return s.isEmpty() ? null : s;
        }
        String url = null;
        boolean needFallback = false;

        // 第 1 层：网易云官方 enhance/player/url（320k）
        try {
            JsonNode root = getJson(BASE + "/api/song/enhance/player/url?id=" + id
                    + "&ids=" + enc("[" + id + "]") + "&br=320000");
            JsonNode data = root.get("data");
            if (data != null && data.isArray() && !data.isEmpty()) {
                JsonNode first = data.get(0);
                int code = intVal(first, "code", "urlType");
                String u = text(first, "url");
                // code = -110 / -460 = VIP 或付费，code = 200 正常；url 为空也要回退
                if ((code == 200 || code == 0) && !u.isEmpty()) {
                    url = normalizeStreamUrl(u);
                } else {
                    needFallback = true;
                }
            } else {
                needFallback = true;
            }
        } catch (Exception ignored) {
            needFallback = true;
        }

        // 第 2 层：gdstudio 镜像破解（VIP / 付费曲目）
        if (url == null && needFallback) {
            try {
                url = resolveFromGdstudio(id);
            } catch (Exception ignored) {
                // 继续下一层回退
            }
        }

        // 第 3 层：outer/url 跟随重定向
        if (url == null) {
            url = resolveFinalUrl(BASE + "/song/media/outer/url?id=" + id + ".mp3");
        }

        // 第 4 层：另一个公共镜像源（备用）
        if (url == null) {
            try {
                url = resolveFromInsecureMirror(id);
            } catch (Exception ignored) {
                // 放弃
            }
        }

        if (url == null || url.contains("/404")) {
            cachePut(key, "", 60_000);
            return null;
        }
        cachePut(key, url, 600_000);
        return url;
    }

    /** 通过 gdstudio 公共代理破解 VIP 曲目 */
    private String resolveFromGdstudio(long id) {
        String[] mirrors = {
                "https://music-api.gdstudio.xyz/api.php?types=url&source=netease&id=" + id + "&br=320",
                "https://api.injahow.cn/meting/?type=netease&id=" + id
        };
        for (String mirror : mirrors) {
            try {
                HttpRequest req = reqBuilder(mirror)
                        .header("Accept", "application/json, text/plain, */*")
                        .GET().build();
                HttpResponse<String> resp = http.send(req,
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                    String body = resp.body();
                    if (body == null || body.isBlank()) continue;
                    // 尝试解析 JSON {url: "..."} 或 {data: {url: "..."}}
                    try {
                        JsonNode root = mapper.readTree(body);
                        String u = text(root, "url");
                        if (u.isEmpty()) {
                            JsonNode data = root.get("data");
                            if (data != null) u = text(data, "url");
                        }
                        if (!u.isEmpty()) {
                            String normalized = normalizeStreamUrl(u);
                            // 直接用 gdstudio 返回的 URL, 不依赖 HEAD probe (网易云 CDN 对 HEAD 偶发异常)
                            return normalized;
                        }
                    } catch (Exception ignored) {
                        // 可能是纯文本 URL，直接用
                        String trimmed = body.trim();
                        if (trimmed.startsWith("http")) {
                            return trimmed;
                        }
                    }
                }
            } catch (Exception ignored) {
                // 尝试下一个镜像
            }
        }
        return null;
    }

    /** 通过 Insecure 公共代理获取（兜底） */
    private String resolveFromInsecureMirror(long id) {
        String url = "https://api.injahow.cn/meting/?type=netease&id=" + id;
        try {
            HttpRequest req = reqBuilder(url).GET().build();
            HttpResponse<String> resp = http.send(req,
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                String body = resp.body();
                if (body != null && body.trim().startsWith("http")) {
                    return body.trim();
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    /** 探测一个音频 URL 是否可访问（用 HEAD 请求，带 1 次重试） */
    private boolean probeStreamUrl(String url) {
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                HttpRequest req = reqBuilder(url)
                        .method("HEAD", HttpRequest.BodyPublishers.noBody())
                        .build();
                HttpResponse<Void> resp = http.send(req, HttpResponse.BodyHandlers.discarding());
                int sc = resp.statusCode();
                // 200/206/302/301/405(某些 CDN 不支持 HEAD 但 GET 能通) 都算可用
                if (sc == 200 || sc == 206 || sc == 301 || sc == 302 || sc == 405) {
                    return true;
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } catch (Exception ignored) {
                // 重试
            }
        }
        return false;
    }

    private String normalizeStreamUrl(String u) {
        String s = u.trim();
        if (s.startsWith("//")) {
            return "https:" + s;
        }
        if (s.startsWith("/")) {
            return BASE + s;
        }
        return s;
    }

    /** 跟随重定向获取最终 URL（用 HEAD 避免下载音频体） */
    private String resolveFinalUrl(String startUrl) {
        String cur = startUrl;
        for (int hop = 0; hop < 5; hop++) {
            try {
                HttpRequest req = reqBuilder(cur)
                        .method("HEAD", HttpRequest.BodyPublishers.noBody())
                        .build();
                HttpResponse<Void> resp = http.send(req, HttpResponse.BodyHandlers.discarding());
                int sc = resp.statusCode();
                if (sc >= 300 && sc < 400) {
                    String loc = resp.headers().firstValue("Location").orElse(null);
                    if (loc == null || loc.isBlank()) {
                        return null;
                    }
                    cur = resp.uri().resolve(loc.trim()).toString();
                    if (cur.contains("/404")) {
                        return null;
                    }
                    continue;
                }
                if (sc == 200 || sc == 206 || sc == 405) {
                    String finalUrl = resp.uri().toString();
                    return finalUrl.contains("/404") ? null : finalUrl;
                }
                return null;
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return null;
            } catch (Exception e) {
                return null;
            }
        }
        return null;
    }

    private JsonNode getJson(String url) {
        Exception last = null;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                HttpRequest req = reqBuilder(url)
                        .header("Accept", "application/json, text/plain, */*")
                        .GET().build();
                HttpResponse<String> resp = http.send(req,
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                    JsonNode node = mapper.readTree(resp.body());
                    if (node != null && !node.isMissingNode() && !node.isNull()) {
                        return node;
                    }
                    last = new IllegalStateException("上游返回为空");
                } else {
                    last = new IllegalStateException("上游 HTTP " + resp.statusCode());
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                last = e;
                break;
            } catch (Exception e) {
                last = e;
            }
        }
        throw new IllegalStateException(msgOf(last), last);
    }

    private HttpRequest.Builder reqBuilder(String url) {
        return HttpRequest.newBuilder(URI.create(url))
                .timeout(TIMEOUT)
                .header("User-Agent", UA)
                .header("Referer", REFERER);
    }

    // ===== 字段解析（兼容多种上游命名） =====

    private Song parseSong(JsonNode n, String fallbackCover) {
        if (n == null || n.isNull()) {
            n = mapper.createObjectNode();
        }
        long id = longVal(n, "id", "songId");
        String name = text(n, "name", "songName");
        JsonNode artistArr = firstArray(n, "artists", "ar");
        List<ArtistBrief> artists = new ArrayList<>();
        List<String> names = new ArrayList<>();
        if (artistArr != null) {
            for (JsonNode a : artistArr) {
                long aid = longVal(a, "id");
                String an = text(a, "name");
                artists.add(new ArtistBrief(aid, an));
                if (!an.isEmpty()) {
                    names.add(an);
                }
            }
        }
        String artistNames = String.join(" / ", names);
        JsonNode album = firstObject(n, "album", "al");
        long albumId = album == null ? 0 : longVal(album, "id");
        String albumName = album == null ? "" : text(album, "name");
        String cover = album == null ? "" : httpsUrl(text(album,
                "picUrl", "coverImgUrl", "blurPicUrl", "img1v1Url", "cover"));
        if (cover.isEmpty() && fallbackCover != null) {
            cover = httpsUrl(fallbackCover);
        }
        if (cover.isEmpty()) {
            cover = httpsUrl(text(n, "picUrl", "coverImgUrl", "cover"));
        }
        int duration = parseDuration(n);
        int fee = intVal(n, "fee");
        String alias = joinAlias(n, "alias", "alia");
        return new Song(id, name, artists, artistNames, albumId, albumName, cover, duration, fee, alias);
    }

    private Artist parseArtist(JsonNode n, String areaHint) {
        if (n == null || n.isNull()) {
            n = mapper.createObjectNode();
        }
        long id = longVal(n, "id", "artistId", "userId");
        String name = text(n, "name", "artistName");
        String alias = joinAlias(n, "alias");
        if (alias.isEmpty()) {
            alias = text(n, "trans");
        }
        String cover = httpsUrl(text(n, "picUrl", "coverImgUrl", "img1v1Url", "avatarUrl", "cover"));
        String rawArea = text(n, "area");
        String area;
        if (!rawArea.isEmpty()) {
            area = mapArea(rawArea);
        } else if (areaHint != null && !areaHint.isEmpty()) {
            area = areaHint;
        } else {
            area = "其他";
        }
        return new Artist(id, name, alias, cover, area,
                intVal(n, "albumSize"), intVal(n, "musicSize"), intVal(n, "mvSize"),
                boolVal(n, "followed", false), text(n, "briefDesc", "description"));
    }

    private Playlist parsePlaylist(JsonNode n) {
        if (n == null || n.isNull()) {
            n = mapper.createObjectNode();
        }
        long id = longVal(n, "id", "playlistId");
        String name = text(n, "name");
        String cover = httpsUrl(text(n, "coverImgUrl", "cover", "picUrl", "img1v1Url"));
        long playCount = longVal(n, "playCount", "playcount");
        int trackCount = intVal(n, "trackCount", "trackNumber", "songCount");
        List<String> tags = new ArrayList<>();
        JsonNode t = n.get("tags");
        if (t != null && t.isArray()) {
            for (JsonNode x : t) {
                String s = x.asText("").trim();
                if (!s.isEmpty()) {
                    tags.add(s);
                }
            }
        }
        String creator = text(n.path("creator"), "nickname", "name");
        if (creator.isEmpty()) {
            creator = text(n, "creatorName", "creator");
        }
        String description = text(n, "description");
        return new Playlist(id, name, cover, playCount, trackCount, tags, creator, description);
    }

    private static int parseDuration(JsonNode n) {
        for (String f : new String[]{"duration", "dt"}) {
            JsonNode v = n.get(f);
            if (v != null && v.isNumber()) {
                return (int) (v.asLong() / 1000);
            }
            if (v != null && v.isTextual()) {
                try {
                    return (int) (Long.parseLong(v.asText().trim()) / 1000);
                } catch (Exception ignored) {
                }
            }
        }
        JsonNode iv = n.get("interval");
        if (iv != null && iv.isNumber()) {
            return iv.asInt();
        }
        return 0;
    }

    private static String text(JsonNode n, String... fields) {
        if (n == null || n.isNull() || n.isMissingNode()) {
            return "";
        }
        for (String f : fields) {
            JsonNode v = n.get(f);
            if (v == null || v.isNull() || v.isMissingNode()) {
                continue;
            }
            if (v.isTextual()) {
                String s = v.asText();
                if (!s.isEmpty()) {
                    return s;
                }
            } else if (v.isNumber() || v.isBoolean()) {
                return v.asText();
            }
        }
        return "";
    }

    private static long longVal(JsonNode n, String... fields) {
        if (n == null || n.isNull()) {
            return 0;
        }
        for (String f : fields) {
            JsonNode v = n.get(f);
            if (v == null || v.isNull()) {
                continue;
            }
            if (v.isNumber()) {
                return v.asLong();
            }
            if (v.isTextual()) {
                try {
                    return Long.parseLong(v.asText().trim());
                } catch (Exception ignored) {
                }
            }
        }
        return 0;
    }

    private static int intVal(JsonNode n, String... fields) {
        return (int) longVal(n, fields);
    }

    private static boolean boolVal(JsonNode n, String field, boolean def) {
        JsonNode v = n == null ? null : n.get(field);
        if (v == null || v.isNull()) {
            return def;
        }
        if (v.isBoolean()) {
            return v.asBoolean();
        }
        if (v.isNumber()) {
            return v.asInt() != 0;
        }
        return def;
    }

    private static JsonNode firstArray(JsonNode n, String... fields) {
        if (n == null || n.isNull()) {
            return null;
        }
        for (String f : fields) {
            JsonNode v = n.get(f);
            if (v != null && v.isArray()) {
                return v;
            }
        }
        return null;
    }

    private static JsonNode firstObject(JsonNode n, String... fields) {
        if (n == null || n.isNull()) {
            return null;
        }
        for (String f : fields) {
            JsonNode v = n.get(f);
            if (v != null && v.isObject()) {
                return v;
            }
        }
        return null;
    }

    private static String joinAlias(JsonNode n, String... fields) {
        LinkedHashSet<String> set = new LinkedHashSet<>();
        if (n != null) {
            for (String f : fields) {
                JsonNode v = n.get(f);
                if (v == null || v.isNull()) {
                    continue;
                }
                if (v.isArray()) {
                    for (JsonNode x : v) {
                        String s = x.asText("").trim();
                        if (!s.isEmpty()) {
                            set.add(s);
                        }
                    }
                } else if (v.isTextual()) {
                    String s = v.asText().trim();
                    if (!s.isEmpty()) {
                        set.add(s);
                    }
                }
            }
        }
        return String.join(" / ", set);
    }

    private static String httpsUrl(String s) {
        if (s == null) {
            return "";
        }
        String v = s.trim();
        if (v.isEmpty()) {
            return "";
        }
        if (v.startsWith("//")) {
            return "https:" + v;
        }
        if (v.startsWith("http://")) {
            return "https://" + v.substring(7);
        }
        return v;
    }

    private static String normalizeAreaParam(String area) {
        if (area == null || area.isBlank()) {
            return "-1";
        }
        String s = area.trim();
        if (s.matches("-?\\d+")) {
            return s;
        }
        return switch (s) {
            case "华语" -> "1";
            case "欧美" -> "2";
            case "日本" -> "3";
            case "韩国" -> "4";
            case "内地" -> "6";
            case "港台" -> "7";
            default -> "-1";
        };
    }

    private static String mapArea(String v) {
        String s = v == null ? "" : v.trim();
        return switch (s) {
            case "1", "华语" -> "华语";
            case "2", "欧美" -> "欧美";
            case "3", "日本" -> "日本";
            case "4", "韩国" -> "韩国";
            case "6", "内地" -> "内地";
            case "7", "港台" -> "港台";
            default -> "其他";
        };
    }

    private static String normalizeInitial(String initial) {
        if (initial == null || initial.isBlank()) {
            return "-1";
        }
        String s = initial.trim();
        if (s.matches("-?\\d+")) {
            return s;
        }
        char c = Character.toUpperCase(s.charAt(0));
        if (c == '#') {
            return "0";
        }
        if (c >= 'A' && c <= 'Z') {
            return String.valueOf((int) c);
        }
        return "-1";
    }

    private static String enc(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private static int clamp(int v, int min, int max, int def) {
        if (v <= 0) {
            return def;
        }
        return Math.min(Math.max(v, min), max);
    }

    private static String formatDate(long ms) {
        if (ms <= 0) {
            return "";
        }
        return Instant.ofEpochMilli(ms).atZone(ZONE_SH).toLocalDate().format(DATE_FMT);
    }

    private static String msgOf(Throwable t) {
        if (t == null) {
            return "请求失败";
        }
        String m = t.getMessage();
        return m == null || m.isBlank() ? t.getClass().getSimpleName() : m;
    }

    // ===== 内存 TTL 缓存 =====

    private Object cacheGet(String key) {
        CacheEntry e = cache.get(key);
        if (e == null) {
            return null;
        }
        if (e.expireAt() < System.currentTimeMillis()) {
            cache.remove(key, e);
            return null;
        }
        return e.value();
    }

    private void cachePut(String key, Object value, long ttlMs) {
        long now = System.currentTimeMillis();
        if (cache.size() >= CACHE_MAX) {
            cache.entrySet().removeIf(en -> en.getValue().expireAt() < now);
            while (cache.size() >= CACHE_MAX) {
                String oldestKey = null;
                long oldest = Long.MAX_VALUE;
                for (Map.Entry<String, CacheEntry> en : cache.entrySet()) {
                    if (en.getValue().expireAt() < oldest) {
                        oldest = en.getValue().expireAt();
                        oldestKey = en.getKey();
                    }
                }
                if (oldestKey == null) {
                    break;
                }
                cache.remove(oldestKey);
            }
        }
        cache.put(key, new CacheEntry(value, now + ttlMs));
    }

    @SuppressWarnings("unchecked")
    private <T> T cached(String key, long ttlMs, Supplier<T> loader) {
        Object v = cacheGet(key);
        if (v != null) {
            return (T) v;
        }
        T val = loader.get();
        if (val != null) {
            cachePut(key, val, ttlMs);
        }
        return val;
    }
}
