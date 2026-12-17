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
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * 酷狗音乐公开 Web 接口代理：搜索 / 完整音频流 / 歌词。
 * 只返回能拿到完整播放地址（url 非空）的歌曲，避免 30 秒试听片段。
 */
@Service
public class KugouMusicService {

    public record Song(String hash, String name, String artistNames, List<String> artists,
                       String albumName, String cover, int duration) {}

    public record SearchList(List<Song> list) {}

    public record Lyric(String lrc, String tlyric) {}

    private record RawSong(String hash, String name, String artistNames, List<String> artists,
                           String albumName, String cover, int duration) {}

    private record PlayInfo(String url, String backupUrl, int duration, String name, String artist,
                            String album, String cover) {}

    private record CacheEntry(Object value, long expireAt) {}

    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
    private static final String UA_MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
    private static final String REFERER = "https://www.kugou.com/";
    private static final String REFERER_MOBILE = "https://m.kugou.com/";
    private static final Duration TIMEOUT = Duration.ofSeconds(8);
    private static final int CACHE_MAX = 500;

    private static final String SEARCH_URL = "https://songsearch.kugou.com/song_search_v2"
            + "?keyword=";
    private static final String SEARCH_TAIL = "&page=1&pagesize=%d&platform=WebFilter&userid=-1"
            + "&clientver=2000&iscorrection=1&privilege_filter=0&filter=10&area_code=1&tag=1&sver=5";
    private static final String PLAY_INFO_URL = "https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=";
    private static final String LYRIC_SEARCH_URL = "https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=";
    private static final String LYRIC_DOWNLOAD_URL = "https://lyrics.kugou.com/download?ver=1&client=pc&id=";

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    private final ObjectMapper mapper = new ObjectMapper();
    private final ConcurrentHashMap<String, CacheEntry> cache = new ConcurrentHashMap<>();
    private final ExecutorService pool = Executors.newFixedThreadPool(8, r -> {
        Thread t = new Thread(r, "kugou-music");
        t.setDaemon(true);
        return t;
    });

    /** 搜索：并行解析每个候选歌曲的播放信息，仅保留完整可播放的歌曲 */
    public SearchList search(String kw, int limit) {
        String keyword = kw == null ? "" : kw.trim();
        int lim = clamp(limit, 1, 30, 20);
        if (keyword.isEmpty()) {
            return new SearchList(List.of());
        }
        return cached("kg:search:" + keyword + ":" + lim, 300_000, () -> {
            JsonNode root = getJson(SEARCH_URL + enc(keyword) + String.format(SEARCH_TAIL, Math.max(lim * 2, 20)),
                    REFERER, UA);
            JsonNode lists = root.path("data").path("lists");
            List<RawSong> raws = new ArrayList<>();
            if (lists.isArray()) {
                for (JsonNode n : lists) {
                    RawSong r = parseRaw(n);
                    if (r != null) raws.add(r);
                }
            }
            List<CompletableFuture<Song>> futures = new ArrayList<>();
            for (RawSong r : raws) {
                futures.add(CompletableFuture.supplyAsync(() -> {
                    try {
                        PlayInfo info = playInfo(r.hash());
                        if (info != null && info.url() != null && !info.url().isBlank()) {
                            return toSong(r, info);
                        }
                    } catch (Exception ignored) {
                    }
                    return null;
                }, pool));
            }
            List<Song> out = new ArrayList<>();
            for (CompletableFuture<Song> f : futures) {
                if (out.size() >= lim) {
                    break;
                }
                try {
                    Song s = f.get(10, TimeUnit.SECONDS);
                    if (s != null) {
                        out.add(s);
                    }
                } catch (Exception ignored) {
                }
            }
            return new SearchList(out);
        });
    }

    /** 音频流代理：透传 Range，只播放完整歌曲 */
    public void stream(String hash, String range, HttpServletResponse response) throws IOException {
        String h = hash == null ? "" : hash.trim();
        if (h.isEmpty()) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        PlayInfo info = null;
        try {
            info = playInfo(h);
        } catch (Exception ignored) {
        }
        if (info == null || info.url() == null || info.url().isBlank()) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        List<String> urls = new ArrayList<>();
        urls.add(info.url());
        if (info.backupUrl() != null && !info.backupUrl().isBlank() && !urls.contains(info.backupUrl())) {
            urls.add(info.backupUrl());
        }
        HttpResponse<InputStream> upstream = null;
        for (String url : urls) {
            for (int attempt = 0; attempt < 2 && upstream == null; attempt++) {
                try {
                    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url))
                            .timeout(TIMEOUT)
                            .header("User-Agent", UA_MOBILE)
                            .header("Referer", REFERER_MOBILE)
                            .GET();
                    if (range != null && !range.isBlank()) {
                        b.header("Range", range.trim());
                    }
                    HttpResponse<InputStream> r = http.send(b.build(), HttpResponse.BodyHandlers.ofInputStream());
                    if (r.statusCode() == 200 || r.statusCode() == 206) {
                        upstream = r;
                    } else {
                        try (InputStream ignored = r.body()) {
                        }
                        if (attempt == 0) {
                            cache.remove("kg:info:" + h);
                            PlayInfo fresh = playInfo(h);
                            if (fresh != null && fresh.url() != null && !fresh.url().isBlank() && !urls.contains(fresh.url())) {
                                urls.add(fresh.url());
                            }
                        }
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                } catch (Exception ignored) {
                    cache.remove("kg:info:" + h);
                }
            }
            if (upstream != null) {
                break;
            }
        }
        if (upstream == null) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        try (InputStream in = upstream.body()) {
            response.setStatus(upstream.statusCode());
            String ct = upstream.headers().firstValue("Content-Type").orElse("audio/mpeg");
            if (ct == null || !ct.toLowerCase().startsWith("audio/")) {
                ct = "audio/mpeg";
            }
            response.setContentType(ct);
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
        }
    }

    /** 歌词：krcs 搜索 + lyrics 下载，返回 LRC 文本 */
    public Lyric lyric(String hash, int durationSec, String keyword) {
        String h = hash == null ? "" : hash.trim();
        if (h.isEmpty()) {
            return new Lyric("", "");
        }
        int durMs = Math.max(0, durationSec) * 1000;
        String kw = keyword == null ? "" : keyword.trim();
        return cached("kg:lyric:" + h, 600_000, () -> {
            try {
                String url = LYRIC_SEARCH_URL + enc(kw) + "&duration=" + durMs + "&hash=" + enc(h);
                JsonNode root = getJson(url, REFERER_MOBILE, UA_MOBILE);
                JsonNode cands = root.path("candidates");
                if (!cands.isArray() || cands.isEmpty()) {
                    return new Lyric("", "");
                }
                JsonNode c = cands.get(0);
                String id = text(c, "id");
                String accesskey = text(c, "accesskey");
                if (id.isEmpty() || accesskey.isEmpty()) {
                    return new Lyric("", "");
                }
                String dl = LYRIC_DOWNLOAD_URL + enc(id) + "&accesskey=" + enc(accesskey)
                        + "&fmt=lrc&charset=utf8";
                JsonNode data = getJson(dl, REFERER_MOBILE, UA_MOBILE);
                String content = text(data, "content");
                if (content.isEmpty()) {
                    return new Lyric("", "");
                }
                String lrc;
                try {
                    lrc = new String(Base64.getDecoder().decode(content), StandardCharsets.UTF_8);
                } catch (Exception e) {
                    lrc = content;
                }
                return new Lyric(lrc, "");
            } catch (Exception e) {
                return new Lyric("", "");
            }
        });
    }

    // ===== 内部实现 =====

    private PlayInfo playInfo(String hash) {
        return cached("kg:info:" + hash, 600_000, () -> {
            try {
                JsonNode root = getJson(PLAY_INFO_URL + enc(hash), REFERER_MOBILE, UA_MOBILE);
                String url = text(root, "url");
                if (url.isEmpty()) {
                    return new PlayInfo("", "", 0, "", "", "", "");
                }
                String backup = "";
                JsonNode bu = root.get("backup_url");
                if (bu != null) {
                    if (bu.isArray() && !bu.isEmpty()) {
                        backup = bu.get(0).asText("");
                    } else if (bu.isTextual()) {
                        backup = bu.asText("");
                    }
                }
                int dur = intVal(root, "timeLength", "duration");
                String name = text(root, "songName", "song_name");
                String artist = text(root, "singerName", "author_name");
                String album = text(root, "albumName", "album_name");
                String cover = text(root, "album_img", "imgUrl");
                if (name.isEmpty()) {
                    String fn = text(root, "fileName");
                    int idx = fn.indexOf(" - ");
                    if (idx > 0) {
                        artist = fn.substring(0, idx).trim();
                        name = fn.substring(idx + 3).trim();
                    } else {
                        name = fn;
                    }
                }
                return new PlayInfo(url, backup, dur, name, artist, album, cover);
            } catch (Exception e) {
                return new PlayInfo("", "", 0, "", "", "", "");
            }
        });
    }

    private RawSong parseRaw(JsonNode n) {
        if (n == null || n.isNull()) return null;
        String hash = text(n, "FileHash");
        if (hash.isEmpty()) hash = text(n, "HQFileHash");
        if (hash.isEmpty()) hash = text(n, "SQFileHash");
        if (hash.isEmpty()) return null;
        String name = clean(text(n, "SongName", "FileName"));
        String artist = clean(text(n, "SingerName"));
        List<String> artists = new ArrayList<>();
        if (!artist.isEmpty()) {
            for (String a : artist.split("、|/|&|,")) {
                String s = a.trim();
                if (!s.isEmpty()) artists.add(s);
            }
        }
        String album = clean(text(n, "AlbumName"));
        String cover = httpsUrl(text(n, "AlbumImage", "Image"));
        int dur = intVal(n, "Duration");
        return new RawSong(hash, name, artist, artists, album, cover, dur);
    }

    private Song toSong(RawSong r, PlayInfo info) {
        String name = r.name().isEmpty() ? info.name() : r.name();
        String artist = r.artistNames().isEmpty() ? info.artist() : r.artistNames();
        List<String> artists = r.artists().isEmpty() ? (artist.isEmpty() ? List.of() : List.of(artist)) : r.artists();
        String album = r.albumName().isEmpty() ? info.album() : r.albumName();
        String cover = r.cover().isEmpty() ? httpsUrl(info.cover()) : r.cover();
        cover = cover.replace("{size}", "400");
        int dur = r.duration() > 0 ? r.duration() : info.duration();
        return new Song(r.hash(), name, artist, artists, album, cover, dur);
    }

    private JsonNode getJson(String url, String referer, String ua) {
        Exception last = null;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                        .timeout(TIMEOUT)
                        .header("User-Agent", ua)
                        .header("Referer", referer)
                        .header("Accept", "application/json, text/plain, */*")
                        .GET().build();
                HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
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
        throw new IllegalStateException(last == null ? "请求失败" : String.valueOf(last.getMessage()), last);
    }

    private static String text(JsonNode n, String... fields) {
        if (n == null || n.isNull() || n.isMissingNode()) return "";
        for (String f : fields) {
            JsonNode v = n.get(f);
            if (v == null || v.isNull() || v.isMissingNode()) continue;
            if (v.isTextual()) {
                String s = v.asText();
                if (!s.isEmpty()) return s;
            } else if (v.isNumber() || v.isBoolean()) {
                return v.asText();
            }
        }
        return "";
    }

    private static long longVal(JsonNode n, String... fields) {
        if (n == null || n.isNull()) return 0;
        for (String f : fields) {
            JsonNode v = n.get(f);
            if (v == null || v.isNull()) continue;
            if (v.isNumber()) return v.asLong();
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

    private static String clean(String s) {
        if (s == null) return "";
        String v = s.replaceAll("<[^>]+>", "");
        return htmlUnescape(v).trim();
    }

    private static String htmlUnescape(String s) {
        if (s == null) return "";
        return s.replace("&nbsp;", " ")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&apos;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&amp;", "&");
    }

    private static String httpsUrl(String s) {
        if (s == null) return "";
        String v = s.trim();
        if (v.isEmpty()) return "";
        if (v.startsWith("//")) return "https:" + v;
        if (v.startsWith("http://")) return "https://" + v.substring(7);
        return v;
    }

    private static String enc(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private static int clamp(int v, int min, int max, int def) {
        if (v <= 0) return def;
        return Math.min(Math.max(v, min), max);
    }

    private Object cacheGet(String key) {
        CacheEntry e = cache.get(key);
        if (e == null) return null;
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
                if (oldestKey == null) break;
                cache.remove(oldestKey);
            }
        }
        cache.put(key, new CacheEntry(value, now + ttlMs));
    }

    @SuppressWarnings("unchecked")
    private <T> T cached(String key, long ttlMs, Supplier<T> loader) {
        Object v = cacheGet(key);
        if (v != null) return (T) v;
        T val = loader.get();
        if (val != null) cachePut(key, val, ttlMs);
        return val;
    }
}
