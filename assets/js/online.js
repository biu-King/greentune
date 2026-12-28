/* 绿音音乐 —— 网易云代理接入层 + 唯一 SVG 封面生成
 * 所有接口经 GT.Api.request 调用后端 /netease/* 代理, 返回 Result{code:0,data}
 * 内存缓存: search 60s / 其余列表 120s / lyric 本次会话永久; 相同并发请求复用 Promise
 */
(function (global) {
  'use strict';
  var GT = global.GT = global.GT || {};

  function api() { return GT.Api; }

  /* ---------- 简单缓存 + 并发复用 ---------- */
  var cache = Object.create(null);
  var pending = Object.create(null);

  function cached(key, ttl, fn) {
    var now = Date.now();
    var c = cache[key];
    if (c && (ttl === 0 || now - c.t < ttl)) return Promise.resolve(c.v);
    if (pending[key]) return pending[key];
    var p = fn().then(function (v) {
      cache[key] = { t: Date.now(), v: v };
      delete pending[key];
      return v;
    }, function (err) {
      delete pending[key];
      throw err;
    });
    pending[key] = p;
    return p;
  }

  function get(path, ttl, timeout) {
    return cached(path, ttl, function () {
      var A = api();
      if (!A || !A.request) return Promise.reject(new Error('API 不可用'));
      return A.request(path, timeout ? { timeout: timeout } : undefined);
    });
  }

  function qs(params) {
    return Object.keys(params).map(function (k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
    }).join('&');
  }

  /* ---------- 网易云代理接口 ---------- */

  function available() {
    var A = api();
    return !!(A && A.online);
  }

  function search(kw, limit, offset) {
    return get('/netease/search?' + qs({
      kw: kw || '', limit: limit || 20, offset: offset || 0
    }), 60000);
  }

  function lyric(id) {
    return get('/netease/lyric?' + qs({ id: id }), 0);
  }

  function streamUrl(id, track) {
    // 去掉可能的前缀 (ne_ 网易云 / spotify_ / apple_)
    var neteaseId = id;
    if (typeof id === 'string' && id.indexOf('ne_') === 0) neteaseId = id.substring(3);
    else if (typeof id === 'string' && id.indexOf('_') > 0) {
      var parts = id.split('_');
      if (parts.length === 2 && /^\d+$/.test(parts[1])) neteaseId = parts[1];
    }
    // === 多 CDN 回退链: 用 | 分隔, player.js 逐个解析 ===
    // s0: 已解析好的直链 (track 自带, 如 iTunes previewUrl / Audius streamUrl) - 最优先!
    var directUrl = '';
    if (track && track.source === 'itunes') directUrl = track.src || track.previewUrl || '';
    else if (track && track.source === 'audius') directUrl = track.src || track.streamUrl || '';
    else if (track && track.previewUrl) directUrl = track.previewUrl;
    else if (track && track.src && /mp3|m4a|aac/i.test(track.src)) directUrl = track.src;
    var parts = [];
    if (directUrl) parts.push(directUrl);
    // s1: 后端代理 (官方 320k + tryGdStudio/tryOuter/tryInjahow 4 层回退)
    var A = api();
    var base = A && A.getBase ? A.getBase() : '';
    parts.push(base + '/netease/stream/' + encodeURIComponent(neteaseId));
    // s2: GDStudio VIP 绕过
    parts.push('https://music-api.gdstudio.xyz/api.php?types=url&source=netease&id='
      + encodeURIComponent(neteaseId) + '&br=320');
    // s3: Meting API (最后兜底)
    parts.push('https://api.injahow.cn/meting/?type=url&id=' + encodeURIComponent(neteaseId));
    return parts.filter(Boolean).join('|');
  }

  function artists(area, initial, limit, offset) {
    return get('/netease/artists?' + qs({
      area: (area === undefined || area === null) ? -1 : area,
      initial: (initial === undefined || initial === null) ? -1 : initial,
      limit: limit || 30,
      offset: offset || 0
    }), 120000);
  }

  function artist(id) {
    return get('/netease/artist/' + encodeURIComponent(id), 120000);
  }

  function playlists(cat, limit, offset) {
    return get('/netease/playlists?' + qs({
      cat: cat || '全部', limit: limit || 12, offset: offset || 0
    }), 120000);
  }

  function playlist(id) {
    return get('/netease/playlist/' + encodeURIComponent(id), 120000);
  }

  function charts() {
    return get('/netease/charts', 120000);
  }

  function newSongs(limit) {
    return get('/netease/newsongs?' + qs({ limit: limit || 20 }), 120000);
  }

  function song(id) {
    return get('/netease/song/' + encodeURIComponent(id), 120000);
  }

  /* ---------- QQ 音乐代理接口 ---------- */

  function qqChart(topId, limit) {
    return get('/qq/chart?' + qs({ topId: topId || 4, limit: limit || 10 }), 300000, 15000);
  }

  function qqPlaylists(limit) {
    return get('/qq/playlists?' + qs({ limit: limit || 8 }), 300000, 15000);
  }

  function qqPlaylist(id) {
    return get('/qq/playlist/' + encodeURIComponent(id), 300000, 15000);
  }

  function qqLyric(mid) {
    return get('/qq/lyric?' + qs({ songmid: mid }), 0, 12000);
  }

  function qqStreamUrl(mid) {
    var A = api();
    var base = A && A.getBase ? A.getBase() : '';
    return base + '/qq/stream/' + encodeURIComponent(mid);
  }

  /* QQ 歌曲 -> registerTrack 可用的曲目对象 */
  function qqToTrack(s) {
    if (!s || !s.songmid) return null;
    var mid = s.mediaMid || s.songmid;
    return {
      id: 'qq_' + s.songmid,
      source: 'qq',
      title: s.name || '',
      artist: s.artistNames || ((s.artists || []).join(' / ')) || '未知歌手',
      album: s.albumName || '',
      duration: s.duration || 0,
      art: s.cover || '',
      artLarge: s.cover || '',
      src: qqStreamUrl(mid),
      preview: false,
      plays: 0,
      likes: 0
    };
  }

  /* ---------- 酷狗音乐代理接口 ---------- */

  function kugouSearch(kw, limit) {
    return get('/kugou/search?' + qs({ kw: kw, limit: limit || 20 }), 300000, 15000);
  }

  function kugouLyric(hash, duration, keyword) {
    return get('/kugou/lyric?' + qs({ hash: hash, duration: duration || 0, keyword: keyword || '' }), 0, 12000);
  }

  function kugouStreamUrl(hash) {
    var A = api();
    var base = A && A.getBase ? A.getBase() : '';
    return base + '/kugou/stream/' + encodeURIComponent(hash);
  }

  /* 酷狗歌曲 -> registerTrack 可用的曲目对象 */
  function kugouToTrack(s) {
    if (!s || !s.hash) return null;
    return {
      id: 'kg_' + s.hash,
      source: 'kugou',
      // 酷狗搜索会用 <1>…</1> 包裹命中词，各渲染口均为 textContent，需在数据入口剥离，避免字面标签上屏
      title: String(s.name || '').replace(/<[^>]+>/g, ''),
      artist: s.artistNames || ((s.artists || []).join(' / ')) || '未知歌手',
      album: s.albumName || '',
      duration: s.duration || 0,
      art: s.cover || '',
      artLarge: s.cover || '',
      src: kugouStreamUrl(s.hash),
      preview: false,
      plays: 0,
      likes: 0
    };
  }

  /* Song -> registerTrack 可用的曲目对象 */
  function toTrack(s) {
    if (!s || s.id === undefined || s.id === null) return null;
    return {
      id: 'ne_' + s.id,
      source: 'netease',
      title: s.name || '',
      artist: s.artistNames || ((s.artists || []).map(function (a) { return a.name; }).join(' / ')) || '未知歌手',
      album: s.albumName || '',
      duration: s.duration || 0,
      art: s.cover || '',
      artLarge: s.cover || '',
      src: streamUrl(s.id, s),
      preview: false,
      plays: 0,
      likes: 0
    };
  }

  /* LRC -> [{time, text}]，复用 GT.Lyrics.parseLRC，缺失时内置兜底 */
  function parseLRC(text) {
    if (GT.Lyrics && GT.Lyrics.parseLRC) return GT.Lyrics.parseLRC(text);
    var lines = [];
    if (!text) return lines;
    String(text).split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var stamps = [];
      var m, re = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g;
      while ((m = re.exec(line)) !== null) {
        stamps.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')));
      }
      if (!stamps.length) return;
      var body = line.replace(re, '').trim();
      stamps.forEach(function (t) { lines.push({ time: t, text: body }); });
    });
    lines.sort(function (a, b) { return a.time - b.time; });
    return lines;
  }

  /* ---------- 唯一 SVG 封面生成 ---------- */
  var coverCache = Object.create(null);

  function hashStr(s) {
    s = String(s);
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return h >>> 0;
  }

  function xmlEscape(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pickChar(label, seed) {
    var t = String(label === undefined || label === null ? '' : label).trim();
    if (!t) t = String(seed || '?').trim();
    var ch = t.charAt(0);
    if (!ch) ch = '?';
    return ch.toUpperCase();
  }

  function svgPattern(type, h) {
    var out = '';
    var i;
    if (type === 0) {
      // 同心圆
      var cx = 100 + ((h >>> 7) % 30 - 15);
      var cy = 100 + ((h >>> 13) % 30 - 15);
      out += '<circle cx="' + cx + '" cy="' + cy + '" r="92" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="1.5"/>';
      out += '<circle cx="' + cx + '" cy="' + cy + '" r="72" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="1.5"/>';
      out += '<circle cx="' + cx + '" cy="' + cy + '" r="52" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.24)" stroke-width="1.5"/>';
      out += '<circle cx="' + cx + '" cy="' + cy + '" r="32" fill="none" stroke="rgba(255,255,255,.26)" stroke-width="1.5"/>';
    } else if (type === 1) {
      // 波浪
      var off = (h >>> 9) % 26;
      for (i = 0; i < 4; i++) {
        var y = 96 + i * 24 + off;
        var amp = 14 + ((h >>> (i * 3 + 5)) % 12);
        out += '<path d="M-10 ' + y + ' Q 25 ' + (y - amp) + ' 55 ' + y +
          ' T 115 ' + y + ' T 175 ' + y + ' T 235 ' + y +
          '" fill="none" stroke="rgba(255,255,255,' + (0.14 + i * 0.05).toFixed(2) + ')" stroke-width="' + (2 + i) + '"/>';
      }
      out += '<path d="M0 158 Q 50 130 100 158 T 200 158 V200 H0Z" fill="rgba(255,255,255,.07)"/>';
    } else if (type === 2) {
      // 网格
      for (i = 20; i < 200; i += 28) {
        out += '<line x1="' + i + '" y1="0" x2="' + i + '" y2="200" stroke="rgba(255,255,255,.11)" stroke-width="1"/>';
        out += '<line x1="0" y1="' + i + '" x2="200" y2="' + i + '" stroke="rgba(255,255,255,.11)" stroke-width="1"/>';
      }
      var d1 = (h >>> 11) % 40;
      out += '<path d="M' + (40 + d1) + ' 0 L200 ' + (140 - d1) + ' L200 200 L' + (140 - d1) + ' 200 Z" fill="rgba(255,255,255,.07)"/>';
    } else {
      // 星点
      var s = (h ^ 0x9e3779b9) >>> 0;
      for (i = 0; i < 16; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        var sx = 10 + (s % 180);
        s = (s * 1664525 + 1013904223) >>> 0;
        var sy = 10 + (s % 180);
        var sr = 1 + ((s >>> 8) % 4);
        var so = (0.22 + ((s >>> 12) % 50) / 100).toFixed(2);
        out += '<circle cx="' + sx + '" cy="' + sy + '" r="' + sr + '" fill="rgba(255,255,255,' + so + ')"/>';
      }
      var spx = 30 + ((h >>> 6) % 140);
      var spy = 30 + ((h >>> 15) % 140);
      out += '<path d="M' + spx + ' ' + (spy - 12) + ' L' + (spx + 3) + ' ' + (spy - 3) +
        ' L' + (spx + 12) + ' ' + spy + ' L' + (spx + 3) + ' ' + (spy + 3) +
        ' L' + spx + ' ' + (spy + 12) + ' L' + (spx - 3) + ' ' + (spy + 3) +
        ' L' + (spx - 12) + ' ' + spy + ' L' + (spx - 3) + ' ' + (spy - 3) +
        ' Z" fill="rgba(255,255,255,.5)"/>';
    }
    return out;
  }

  function buildCover(seed, label) {
    var key = String(seed === undefined ? '' : seed) + '\u0001' + String(label === undefined ? '' : label);
    if (coverCache[key]) return coverCache[key];
    var h = hashStr(key);
    var hue = h % 360;
    var hue2 = (hue + 30 + ((h >>> 9) % 80)) % 360;
    var ang = ((h >>> 17) % 360) * Math.PI / 180;
    var x1 = (100 - Math.cos(ang) * 85).toFixed(1);
    var y1 = (100 - Math.sin(ang) * 85).toFixed(1);
    var x2 = (100 + Math.cos(ang) * 85).toFixed(1);
    var y2 = (100 + Math.sin(ang) * 85).toFixed(1);
    var type = (h >>> 5) % 4;
    var ch = xmlEscape(pickChar(label, seed));
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
        '<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '">' +
          '<stop offset="0" stop-color="hsl(' + hue + ',72%,54%)"/>' +
          '<stop offset="1" stop-color="hsl(' + hue2 + ',68%,20%)"/>' +
        '</linearGradient></defs>' +
        '<rect width="200" height="200" fill="url(#g)"/>' +
        svgPattern(type, h) +
        '<text x="100" y="104" text-anchor="middle" dominant-baseline="middle" ' +
          'font-family="\'PingFang SC\',\'Microsoft YaHei\',Arial,sans-serif" ' +
          'font-size="84" font-weight="700" fill="#ffffff" fill-opacity="0.92">' + ch + '</text>' +
      '</svg>';
    var uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    coverCache[key] = uri;
    return uri;
  }

  var Cover = {
    for: function (seed, label) { return buildCover(seed, label); }
  };

  /* ---------- 音乐库(yinyueku.cn) JSONP 兜底源 ----------
   * 该站为 MKOnlinePlayer 二开，不返回 CORS 头，跨域只能用 script 标签 JSONP。
   * 仅作为多源兜底的最后一级：按「歌名 歌手」搜索 → 取 vkey 临时直链（多为完整曲目）。
   * 注意：第三方未授权聚合源，令牌时效短、改版即断，不承诺稳定性与版权，仅供个人学习。
   */
  var YYK_ENDPOINT = 'https://www.yinyueku.cn/api.php';
  var yykSeq = 0;

  function yykJsonp(params, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cbName = '__gtYykCb_' + (++yykSeq) + '_' + Date.now();
      var script = document.createElement('script');
      var finished = false;
      var timer = setTimeout(function () { finish(new Error('yyk timeout')); }, timeoutMs || 12000);

      function finish(err, data) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        if (err) reject(err); else resolve(data);
      }

      window[cbName] = function (data) { finish(null, data); };
      var q = Object.keys(params).map(function (k) {
        return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
      }).join('&');
      script.async = true;
      script.onerror = function () { finish(new Error('yyk network error')); };
      script.src = YYK_ENDPOINT + '?' + q + '&callback=' + encodeURIComponent(cbName);
      document.head.appendChild(script);
    });
  }

  function yykSearch(kw, limit) {
    return yykJsonp({ types: 'search', name: kw || '', pages: 1, count: limit || 8 }, 12000)
      .then(function (list) { return Array.isArray(list) ? list : []; });
  }

  function yykResolve(song) {
    if (!song || song.id === undefined || song.id === null || !song.sign) {
      return Promise.reject(new Error('yyk bad song'));
    }
    return yykJsonp({
      types: 'url',
      id: song.id,
      source: song.source || 'netease',
      sign: song.sign
    }, 12000).then(function (r) {
      var u = r && r.url;
      if (u && /^https?:\/\//i.test(u)) return u;
      throw new Error('yyk no url');
    });
  }

  /* 按曲目名+歌手搜索，评分挑最匹配版本，解析为可直接播放的 CDN 直链 */
  function yykResolveForTrack(title, artist) {
    title = String(title || '');
    artist = String(artist || '');
    var titleLow = title.toLowerCase().trim();
    var artistHead = artist.toLowerCase().replace(/\s*[\/、,，&].*$/, '').trim();
    var kw = (title + ' ' + artist).trim();
    if (!titleLow) return Promise.reject(new Error('yyk empty title'));
    return yykSearch(kw, 8).then(function (list) {
      var head = titleLow.slice(0, 4);
      var scored = list.map(function (s) {
        var n = String(s.name || '').toLowerCase();
        var a = String((s.artist && s.artist[0]) || '').toLowerCase();
        var sc = 0;
        if (n === titleLow) sc += 12;
        else if (n.indexOf(titleLow) >= 0) sc += 7;
        else if (titleLow.indexOf(n) >= 0 && n.length >= head.length) sc += 4;
        else if (n.indexOf(head) >= 0) sc += 2;
        if (artistHead && a) {
          var ah = artistHead.slice(0, 2);
          if (a === artistHead) sc += 6;
          else if (a.indexOf(ah) >= 0 || artistHead.indexOf(a.slice(0, 2)) >= 0) sc += 3;
        }
        if (s.source === 'netease') sc += 1;
        var isAlt = /live|伴奏|instrumental|remix|dj|cover|翻唱|降调|童声|儿童/.test(n);
        var wantAlt = /live|伴奏|instrumental|remix|dj|cover|翻唱|降调|童声|儿童/.test(titleLow);
        if (isAlt && !wantAlt) sc -= 4;
        return { s: s, sc: sc };
      }).filter(function (x) { return x.sc > 0; })
        .sort(function (a, b) { return b.sc - a.sc; });
      var cand = scored.length ? scored[0].s : (list[0] || null);
      if (!cand) throw new Error('yyk no match');
      return yykResolve(cand);
    });
  }

  var Online = {
    available: available,
    search: search,
    lyric: lyric,
    streamUrl: streamUrl,
    artists: artists,
    artist: artist,
    playlists: playlists,
    playlist: playlist,
    charts: charts,
    newSongs: newSongs,
    song: song,
    qqChart: qqChart,
    qqPlaylists: qqPlaylists,
    qqPlaylist: qqPlaylist,
    qqLyric: qqLyric,
    qqStreamUrl: qqStreamUrl,
    qqToTrack: qqToTrack,
    kugouSearch: kugouSearch,
    kugouLyric: kugouLyric,
    kugouStreamUrl: kugouStreamUrl,
    kugouToTrack: kugouToTrack,
    yykSearch: yykSearch,
    yykResolve: yykResolve,
    yykResolveForTrack: yykResolveForTrack,
    toTrack: toTrack,
    parseLRC: parseLRC
  };

  GT.Online = Online;
  GT.Cover = Cover;
})(window);
