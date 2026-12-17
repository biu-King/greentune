package com.greentune.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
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
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * QQ 音乐公开 Web 接口代理：巅峰榜 / 歌单广场 / 歌词 / 音频流。
 * 所有曲目都经过 vkey 可用性过滤，只返回匿名可完整播放的歌曲。
 */
@Service
public class QqMusicService {

    // ===== 对外数据形状 =====
    public record Song(String songmid, String mediaMid, String name, String artistNames,
                       List<String> artists, String albumName, String albumMid, String cover, int duration) {}

    public record Chart(long id, String name, String cover, String updateTime, String description, List<Song> tracks) {}

    public record Playlist(String id, String name, String cover, long playCount, int trackCount,
                           List<String> tags, String creator, String description) {}

    public record PlaylistList(List<Playlist> list, boolean more) {}

    public record PlaylistDetail(String id, String name, String cover, String description, long playCount,
                                 int trackCount, List<String> tags, String creator, List<Song> tracks) {}

    public record Lyric(String lrc, String tlyric) {}

    private record TopInfo(String name, String cover) {}

    private record RawPlaylist(PlaylistDetail meta, List<Song> songs) {}

    private record CacheEntry(Object value, long expireAt) {}

    // ===== 常量与客户端 =====
    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
    private static final String REFERER = "https://y.qq.com/";
    private static final Duration TIMEOUT = Duration.ofSeconds(8);
    private static final int CACHE_MAX = 400;

    private static final String TOPLIST = "https://c.y.qq.com/v8/fcg-bin/fcg_myqq_toplist.fcg"
            + "?format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0";
    private static final String CHART_DETAIL = "https://c.y.qq.com/v8/fcg-bin/fcg_v8_toplist_cp.fcg"
            + "?format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0"
            + "&tpl=3&page=detail&type=top&topid=";
    private static final String PLAYLIST_SQUARE = "https://c.y.qq.com/splcloud/fcgi-bin/fcg_get_diss_by_tag.fcg"
            + "?format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0"
            + "&categoryId=10000000&sortId=5";
    private static final String PLAYLIST_DETAIL = "https://c.y.qq.com/v8/fcg-bin/fcg_v8_playlist_cp.fcg"
            + "?format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0&id=";
    private static final String VKEY_URL = "https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data=";
    private static final String LYRIC_URL = "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=";

    private static final Map<Long, String> FALLBACK_CHART_NAMES = Map.of(
            4L, "巅峰榜·流行指数",
            26L, "巅峰榜·热歌",
            27L, "巅峰榜·新歌",
            62L, "飙升榜"
    );

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private final ObjectMapper mapper = new ObjectMapper();

    private final ConcurrentHashMap<String, CacheEntry> cache = new ConcurrentHashMap<>();

    private final ExecutorService pool = Executors.newFixedThreadPool(8, r -> {
        Thread t = new Thread(r, "qq-music");
        t.setDaemon(true);
        return t;
    });

    // ===== 端点实现 =====

    /** 巅峰榜：拉取榜单前 50 首，过滤出匿名可播放的曲目后取前 limit 首 */
    public Chart chart(long topId, int limit) {
        long id = topId <= 0 ? 4 : topId;
        int lim = clamp(limit, 1, 20, 10);
        return cached("qq:chart:" + id + ":" + lim, 300_000, () -> {
            JsonNode root = getJson(CHART_DETAIL + id + "&song_begin=0&song_num=50");
            List<Song> raw = new ArrayList<>();
            JsonNode arr = root.path("songlist");
            if (arr.isArray()) {
                for (JsonNode item : arr) {
                    JsonNode songNode = (item.has("data") && item.get("data").isObject()) ? item.get("data") : item;
                    Song s = parseSong(songNode);
                    if (s != null) raw.add(s);
                }
            }
            List<Song> tracks = filterPlayable(raw, lim);
            TopInfo info = null;
            try {
                info = topMap().get(id);
            } catch (Exception ignored) {
                // 榜单名称获取失败时使用兜底名称
            }
            String name = info != null && info.name() != null && !info.name().isBlank()
                    ? info.name() : FALLBACK_CHART_NAMES.getOrDefault(id, "QQ 音乐巅峰榜");
            String cover = info != null && info.cover() != null ? info.cover() : "";
            if (cover.isBlank() && !tracks.isEmpty()) {
                cover = tracks.get(0).cover();
            }
            return new Chart(id, name, cover, text(root, "date"), "", tracks);
        });
    }

    /** 推荐歌单：从 QQ 音乐歌单广场候选中筛出有足够可播放曲目的歌单 */
    public PlaylistList playlists(int limit) {
        int lim = clamp(limit, 1, 20, 8);
        return cached("qq:playlists:" + lim, 600_000, () -> {
            JsonNode root = getJson(PLAYLIST_SQUARE + "&sin=0&ein=" + Math.max(20, lim * 3));
            JsonNode arr = root.path("data").path("list");
            List<Playlist> candidates = new ArrayList<>();
            if (arr.isArray()) {
                for (JsonNode n : arr) {
                    Playlist p = parsePlaylist(n);
                    if (p != null) {
                        candidates.add(p);
                    }
                }
            }
            List<CompletableFuture<Playlist>> futures = new ArrayList<>();
            for (Playlist p : candidates) {
                futures.add(CompletableFuture.supplyAsync(() -> {
                    try {
                        RawPlaylist raw = rawPlaylist(p.id());
                        if (filterPlayable(raw.songs(), 4).size() >= 4) {
                            return toPlaylist(raw);
                        }
                    } catch (Exception ignored) {
                        // 单个歌单探测失败不影响整体
                    }
                    return null;
                }, pool));
            }
            List<Playlist> out = new ArrayList<>();
            for (CompletableFuture<Playlist> f : futures) {
                if (out.size() >= lim) {
                    break;
                }
                try {
                    Playlist p = f.get(12, TimeUnit.SECONDS);
                    if (p != null) {
                        out.add(p);
                    }
                } catch (Exception ignored) {
                    // 超时或失败跳过
                }
            }
            return new PlaylistList(out, false);
        });
    }

    /** 歌单详情：只返回可播放曲目 */
    public PlaylistDetail playlistDetail(String id) {
        String pid = id == null ? "" : id.trim();
        if (pid.isEmpty()) {
            throw new IllegalStateException("歌单不存在");
        }
        return cached("qq:pl:" + pid, 600_000, () -> {
            RawPlaylist raw = rawPlaylist(pid);
            List<Song> tracks = filterPlayable(raw.songs(), 30);
            PlaylistDetail m = raw.meta();
            return new PlaylistDetail(m.id(), m.name(), m.cover(), m.description(), m.playCount(),
                    m.trackCount(), m.tags(), m.creator(), tracks);
        });
    }

    /** 歌词（原文 + 翻译） */
    public Lyric lyric(String songmid) {
        String mid = songmid == null ? "" : songmid.trim();
        if (mid.isEmpty()) {
            return new Lyric("", "");
        }
        return cached("qq:lyric:" + mid, 600_000, () -> {
            JsonNode root = getJson(LYRIC_URL + enc(mid) + "&format=json&nobase64=1&g_tk=5381");
            return new Lyric(htmlUnescape(text(root, "lyric")), htmlUnescape(text(root, "trans")));
        });
    }

    /** 音频流代理：透传 Range，支持 200/206 */
    public void stream(String songmid, String range, HttpServletResponse response) throws IOException {
        String mid = songmid == null ? "" : songmid.trim();
        if (mid.isEmpty()) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        HttpResponse<InputStream> upstream = null;
        for (int attempt = 0; attempt < 2 && upstream == null; attempt++) {
            String url = attempt == 0 ? streamUrlCached(mid) : resolveStreamUrl(mid);
            if (url == null || url.isBlank()) {
                continue;
            }
            try {
                HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url))
                        .timeout(TIMEOUT)
                        .header("User-Agent", UA)
                        .header("Referer", REFERER)
                        .GET();
                if (range != null && !range.isBlank()) {
                    b.header("Range", range.trim());
                }
                HttpResponse<InputStream> r = http.send(b.build(), HttpResponse.BodyHandlers.ofInputStream());
                if (r.statusCode() == 200 || r.statusCode() == 206) {
                    upstream = r;
                } else {
                    try (InputStream ignored = r.body()) {
                        // 丢弃非 2xx 响应体
                    }
                    cache.remove("qq:stream:" + mid);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } catch (Exception ignored) {
                cache.remove("qq:stream:" + mid);
            }
        }
        if (upstream == null) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        try (InputStream in = upstream.body()) {
            response.setStatus(upstream.statusCode());
            response.setContentType(upstream.headers().firstValue("Content-Type").orElse("audio/mp4"));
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

    // ===== 内部实现 =====

    @SuppressWarnings("unchecked")
    private Map<Long, TopInfo> topMap() {
        return cached("qq:toplist", 600_000, () -> {
            Map<Long, TopInfo> map = new HashMap<>();
            JsonNode root = getJson(TOPLIST);
            JsonNode list = root.path("data").path("topList");
            if (list.isArray()) {
                for (JsonNode n : list) {
                    long id = longVal(n, "id");
                    if (id > 0) {
                        map.put(id, new TopInfo(text(n, "topTitle"), httpsUrl(text(n, "picUrl"))));
                    }
                }
            }
            return map;
        });
    }

    private RawPlaylist rawPlaylist(String id) {
        return cached("qq:plraw:" + id, 600_000, () -> {
            JsonNode root = getJson(PLAYLIST_DETAIL + enc(id) + "&song_begin=0&song_num=80");
            JsonNode cd = root.path("data").path("cdlist").path(0);
            if (cd.isMissingNode() || cd.isNull() || cd.isEmpty()) {
                throw new IllegalStateException("歌单不存在");
            }
            List<Song> songs = new ArrayList<>();
            JsonNode arr = cd.get("songlist");
            if (arr != null && arr.isArray()) {
                for (JsonNode item : arr) {
                    JsonNode songNode = (item.has("data") && item.get("data").isObject()) ? item.get("data") : item;
                    Song s = parseSong(songNode);
                    if (s != null) songs.add(s);
                }
            }
            String pid = text(cd, "disstid", "dissid");
            if (pid.isEmpty()) pid = id;
            String name = text(cd, "dissname");
            String cover = httpsUrl(text(cd, "logo", "ifpicurl", "cover"));
            String desc = text(cd, "desc", "description");
            long playCount = longVal(cd, "visitnum", "playCount", "listennum");
            int trackCount = intVal(cd, "songnum", "trackCount");
            if (trackCount <= 0) trackCount = songs.size();
            String creator = text(cd, "nickname", "nick");
            List<String> tags = new ArrayList<>();
            JsonNode tagsNode = cd.get("tags");
            if (tagsNode != null && tagsNode.isArray()) {
                for (JsonNode t : tagsNode) {
                    String s = t.asText("").trim();
                    if (!s.isEmpty()) tags.add(s);
                }
            }
            PlaylistDetail meta = new PlaylistDetail(pid, name, cover, desc, playCount,
                    trackCount, tags, creator, List.of());
            return new RawPlaylist(meta, songs);
        });
    }

    private Playlist toPlaylist(RawPlaylist raw) {
        PlaylistDetail m = raw.meta();
        return new Playlist(m.id(), m.name(), m.cover(), m.playCount(), m.trackCount(),
                m.tags(), m.creator(), m.description());
    }

    private Playlist parsePlaylist(JsonNode n) {
        if (n == null || n.isNull()) return null;
        String id = text(n, "dissid", "id");
        if (id.isEmpty()) return null;
        String name = text(n, "dissname", "name");
        String cover = httpsUrl(text(n, "imgurl", "logo", "cover"));
        long playCount = longVal(n, "listennum", "playCount", "visitnum");
        int trackCount = intVal(n, "songnum", "trackCount");
        String creator = text(n.path("creator"), "name");
        if (creator.isEmpty()) creator = text(n, "nickname");
        String desc = text(n, "introduction", "description");
        return new Playlist(id, name, cover, playCount, trackCount, List.of(), creator, desc);
    }

    private Song parseSong(JsonNode n) {
        if (n == null || n.isNull()) return null;
        String mid = text(n, "songmid", "mid");
        if (mid.isEmpty()) return null;
        String mediaMid = text(n, "strMediaMid", "mediaMid");
        if (mediaMid.isEmpty()) mediaMid = mid;
        String name = text(n, "songname", "name", "title");
        List<String> artists = new ArrayList<>();
        JsonNode singerArr = n.get("singer");
        if (singerArr != null && singerArr.isArray()) {
            for (JsonNode a : singerArr) {
                String an = text(a, "name");
                if (!an.isEmpty()) artists.add(an);
            }
        }
        String artistNames = String.join(" / ", artists);
        String albumName = text(n, "albumname", "albumName");
        String albumMid = text(n, "albummid", "albumMid");
        String cover = albumMid.isEmpty() ? ""
                : "https://y.gtimg.cn/music/photo_new/T002R300x300M000" + albumMid + ".jpg";
        int duration = intVal(n, "interval", "duration");
        return new Song(mid, mediaMid, name, artistNames, artists, albumName, albumMid, cover, duration);
    }

    /** 过滤出匿名可完整播放的曲目（purl 非空） */
    private List<Song> filterPlayable(List<Song> songs, int limit) {
        List<Song> out = new ArrayList<>();
        if (songs == null || songs.isEmpty() || limit <= 0) {
            return out;
        }
        for (int i = 0; i < songs.size() && out.size() < limit; i += 50) {
            List<Song> chunk = songs.subList(i, Math.min(songs.size(), i + 50));
            List<String> mids = new ArrayList<>(chunk.size());
            for (Song s : chunk) {
                mids.add(s.mediaMid() != null && !s.mediaMid().isBlank() ? s.mediaMid() : s.songmid());
            }
            Set<String> playable = fetchPlayableMids(mids);
            for (int j = 0; j < chunk.size() && out.size() < limit; j++) {
                String key = mids.get(j);
                Song s = chunk.get(j);
                if (playable.contains(key) || playable.contains(s.songmid())) {
                    out.add(s);
                }
            }
        }
        return out;
    }

    private Set<String> fetchPlayableMids(List<String> mids) {
        Set<String> ok = new HashSet<>();
        if (mids.isEmpty()) {
            return ok;
        }
        try {
            JsonNode root = getVkey(mids);
            JsonNode infos = root.path("req_0").path("data").path("midurlinfo");
            if (infos.isArray()) {
                for (int i = 0; i < infos.size(); i++) {
                    JsonNode info = infos.get(i);
                    String purl = text(info, "purl");
                    if (purl.length() > 10) {
                        if (i < mids.size()) {
                            ok.add(mids.get(i));
                        }
                        String sm = text(info, "songmid");
                        if (!sm.isEmpty()) {
                            ok.add(sm);
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // 获取失败按不可播放处理
        }
        return ok;
    }

    private JsonNode getVkey(List<String> mids) {
        ObjectNode payload = mapper.createObjectNode();
        ObjectNode req0 = payload.putObject("req_0");
        req0.put("module", "vkey.GetVkeyServer");
        req0.put("method", "CgiGetVkey");
        ObjectNode param = req0.putObject("param");
        param.put("guid", "10000");
        ArrayNode sm = param.putArray("songmid");
        ArrayNode st = param.putArray("songtype");
        for (String m : mids) {
            sm.add(m);
            st.add(0);
        }
        param.put("uin", "0");
        param.put("loginflag", 1);
        param.put("platform", "20");
        ObjectNode comm = payload.putObject("comm");
        comm.put("uin", 0);
        comm.put("format", "json");
        comm.put("ct", 24);
        comm.put("cv", 0);
        String data = payload.toString();
        String url = VKEY_URL + URLEncoder.encode(data, StandardCharsets.UTF_8).replace("+", "%20");
        return getJson(url);
    }

    private String streamUrlCached(String mid) {
        Object v = cacheGet("qq:stream:" + mid);
        if (v instanceof String s) {
            return s.isEmpty() ? null : s;
        }
        return resolveStreamUrl(mid);
    }

    private String resolveStreamUrl(String mid) {
        try {
            JsonNode root = getVkey(List.of(mid));
            JsonNode data = root.path("req_0").path("data");
            JsonNode infos = data.path("midurlinfo");
            String purl = "";
            if (infos.isArray() && !infos.isEmpty()) {
                purl = text(infos.get(0), "purl");
            }
            if (purl.isBlank()) {
                cachePut("qq:stream:" + mid, "", 60_000);
                return null;
            }
            String sip = "";
            JsonNode sips = data.path("sip");
            if (sips.isArray() && !sips.isEmpty()) {
                sip = sips.get(0).asText("");
            }
            if (sip.isBlank()) {
                sip = "https://dl.stream.qqmusic.qq.com/";
            }
            if (!sip.endsWith("/")) {
                sip = sip + "/";
            }
            String url = sip + purl;
            cachePut("qq:stream:" + mid, url, 1_800_000);
            return url;
        } catch (Exception ignored) {
            return null;
        }
    }

    private JsonNode getJson(String url) {
        Exception last = null;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                        .timeout(TIMEOUT)
                        .header("User-Agent", UA)
                        .header("Referer", REFERER)
                        .header("Accept", "application/json, text/plain, */*")
                        .GET().build();
                HttpResponse<String> resp = http.send(req,
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                    String body = resp.body();
                    if (body != null && body.startsWith("\uFEFF")) {
                        body = body.substring(1);
                    }
                    JsonNode node = mapper.readTree(body);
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

    private static String htmlUnescape(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("&#10;", "\n")
                .replace("&#13;", "\r")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&apos;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&amp;", "&");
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
