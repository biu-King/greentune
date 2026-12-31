/* 绿音音乐 —— 应用层
 * 数据流: iTunes(元数据/试听) + Audius(开源完整音频) + LRCLIB(逐字歌词)
 */
(function () {
  'use strict';

  var P = GT.Player;
  var S = GT.Sources;
  var A = GT.Api;
  var Online = GT.Online || null;
  var Cover = GT.Cover || null;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(s)); };

  // 公网分享环境(GitHub Pages / 云域名): 后端暂不可达时静默使用内置精选曲库,
  // 不向访客展示“离线 / 连接后端”等暴露部署细节的技术文案; 本机开发仍保留诊断提示。
  var IS_PUBLIC_WEB = typeof window !== 'undefined' && !!window.location &&
    !!window.location.hostname &&
    ['localhost', '127.0.0.1', '[::1]'].indexOf(window.location.hostname) === -1;

  var state = {
    tab: 'online',        // online | netease | opensource | local
    tracks: [],           // 当前列表
    filter: 'all',
    keyword: '',
    lyricsCache: {},
    alignCache: {},
    history: [],
    playlists: [],
    activePlaylist: null,
    lyrOff: {},         // trackId -> 手动歌词偏移(秒)
    user: null,         // 模拟登录用户
    vip: true,          // 默认 SVIP（企业内测版，尊享全部权益）
    vipTier: 'SVIP',    // VIP 等级：SVIP
    follow: {},         // artistKey -> {name, art, artistId, source}
    searchHistory: [],
    searchType: 'song',
    qualityIdx: 0,
    view: 'home',       // home | fav | history | follow | me | singers | artist | playlists | newsongs
    sng: { area: -1, initial: -1, offset: 0, items: [], more: false, loading: false, offline: false, key: '', seq: 0 },
    srt: { id: null, data: null, loading: false, seq: 0, autoplay: false },
    plq: { cat: '全部', offset: 0, items: [], more: false, loading: false, offline: false, key: '', seq: 0 },
    nws: { items: [], loading: false, offline: false, seq: 0 },
    plqModalId: null,
    plqModalSeq: 0
  };

  var lastSave = 0;

  var store = {
    get: function (k, d) {
      try {
        var v = localStorage.getItem('gt_' + k);
        return v === null ? d : JSON.parse(v);
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem('gt_' + k, JSON.stringify(v)); } catch (e) {}
    }
  };

  /* ============ 浅色 / 深色主题 ============ */

  /* 统一品牌净化: 后端/第三方返回的文案里若带别家平台名, 展示前替换为自有品牌 */
  function brandText(s) {
    if (!s) return s;
    return String(s)
      .replace(/QQ\s*音乐|QQMusic/gi, '绿音高品质')
      .replace(/\bQQ\b/gi, '绿音')
      .replace(/网易云音乐?|NetEase/gi, '绿音云')
      .replace(/酷狗音乐?|Kugou/gi, '绿音精选')
      .replace(/微信|WeChat/gi, '绿音扫码')
      .replace(/iTunes/gi, '绿音曲库')
      .replace(/Audius/gi, '绿音开放')
      .replace(/LRCLIB/gi, '逐字歌词');
  }

  function readTheme() {
    var t = null;
    try { t = localStorage.getItem('gt_theme_v2'); } catch (e) {}
    if (t) t = String(t).replace(/^"|"$/g, '');
    return t === 'light' ? 'light' : 'dark'; // 默认深空黑主题 (黑底 + 发光粒子对比度最高)
  }

  function applyTheme(theme) {
    theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    var btn = document.getElementById('themeBtn');
    if (btn) {
      var label = theme === 'light' ? '切换到深色' : '切换到浅色';
      btn.title = label;
      btn.setAttribute('aria-label', label);
    }
    try { localStorage.setItem('gt_theme_v2', theme); } catch (e) {}
    // 粒子层: 深色开泛光, 浅色回退透明渲染
    if (window.__gtParticleSys && typeof window.__gtParticleSys.setTheme === 'function') {
      try { window.__gtParticleSys.setTheme(theme); } catch (e) {}
    }
    // 通知视图脚本按新主题重取预设 (getPreset 会按主题返回黑底/浅底调校)
    try { window.dispatchEvent(new CustomEvent('gt-theme-change', { detail: theme })); } catch (e) {}
    if (window.GT && GT.Stage && GT.Stage.sync) GT.Stage.sync();
    return theme;
  }

  var currentTheme = readTheme();
  // 尽早写入 data-theme, 避免首屏闪烁
  document.documentElement.setAttribute('data-theme', currentTheme);

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function icon(name, cls) {
    return '<svg class="' + (cls || 'ic') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  /* ============ v20261224f 播放行状态图层（均衡器/播放/暂停三态，CSS 按 body.is-playing + .is-playing 切换） ============ */
  function rowEqHTML(extraCls) {
    // 柱体必须用 span：旧 CSS 存在 .trow.is-playing .trow__idx b{display:none}，用 b 会被误杀
    return '<i class="row-eq' + (extraCls ? ' ' + extraCls : '') + '" aria-hidden="true"><span></span><span></span><span></span><span></span></i>';
  }
  function rowIconLayersHTML() {
    // 同一格内叠三层：动态均衡器（播放中）、播放三角（暂停/非当前）、暂停图标（播放中 hover）
    return rowEqHTML() +
      '<i class="row-ic row-ic--play" aria-hidden="true">' + icon('play') + '</i>' +
      '<i class="row-ic row-ic--pause" aria-hidden="true">' + icon('pause') + '</i>';
  }
  function rowIndexPlayHTML(i) {
    return '<div class="trow__idx"><b>' + (i + 1) + '</b><span class="trow__play">' + rowIconLayersHTML() + '</span></div>';
  }

  function coverStyle(el, track) {
    el.style.background = 'linear-gradient(135deg,' + (track.c1 || '#31c27c') + ',' + (track.c2 || '#0d6b47') + ')';
  }

  function gradientFor(seed) {
    var palettes = [
      ['#31c27c', '#0d6b47'], ['#4f7cff', '#22359c'], ['#ffb347', '#b25c12'],
      ['#a06bff', '#4a2196'], ['#ff5b5b', '#8c1d1d'], ['#4ecdc4', '#1d6f6a'],
      ['#7aa7ff', '#2b4c96'], ['#f06292', '#8e2455'], ['#ffd166', '#a9761a'],
      ['#48c9b0', '#17604f'], ['#ff8a5c', '#a33f18'], ['#38b6ff', '#134f80']
    ];
    return palettes[seed % palettes.length];
  }

  /* ============ 曲目注册表 ============ */

  var registry = Object.create(null);

  function registerTrack(t) {
    if (!t || !t.id) return null;
    // P1 汇聚点净化 (COPY_AUDIT G1): 歌名/歌手/专辑统一过 brandText, 第三方源携带的平台名不再上屏
    if (typeof t.title === 'string') t.title = brandText(t.title);
    if (Array.isArray(t.artist)) {
      t.artist = t.artist.map(function (x) { return brandText(String(x || '')); });
    } else if (typeof t.artist === 'string') {
      t.artist = brandText(t.artist);
    }
    if (typeof t.album === 'string') t.album = brandText(t.album);
    if (!registry[t.id]) {
      var g = gradientFor(hash(t.id));
      registry[t.id] = {
        id: t.id, source: t.source, title: t.title, artist: t.artist, album: t.album,
        genre: t.genre, duration: t.duration, year: t.year, art: t.art, artLarge: t.artLarge,
        src: t.src, preview: t.preview, plays: t.plays || 0, likes: t.likes || 0,
        c1: g[0], c2: g[1]
      };
    } else {
      Object.assign(registry[t.id], { art: t.art || registry[t.id].art, artLarge: t.artLarge || registry[t.id].artLarge });
    }
    return registry[t.id];
  }

  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  window.GT.getTrack = function (id) { return registry[id] || null; };

  /* ============ 后端对接辅助 ============ */

  /** 取后端可识别的歌曲 id: sv_ 前缀直接取; iTunes 数字 trackId 也尝试上报 */
  function serverSongId(track) {
    if (!track || !track.id) return null;
    var m = /^sv_(\d+)$/.exec(track.id) || /^it_(\d+)$/.exec(track.id);
    return m ? +m[1] : null;
  }

  /** 后端 SongVO(驼峰) 注册进本地 registry */
  function registerServerSong(s) {
    if (!s || s.id == null) return null;
    return registerTrack({
      id: 'sv_' + s.id, source: 'server',
      title: s.name || '', artist: (s.singerNames && s.singerNames.join(' / ')) || s.subTitle || '',
      album: s.albumName || '', duration: s.duration || 0,
      art: s.cover || '', artLarge: s.cover || '',
      src: '', preview: false, plays: s.playCount || 0, likes: s.likeCount || 0
    });
  }

  /** 已登录后端账号(非本地演示) */
  function apiLoggedIn() {
    return !!(A && A.online && state.user && state.user.server);
  }

  /** 后端数据缓存失效并刷新相关视图 */
  function refreshServerViews() {
    serverFavs = null; serverHists = null;
    renderFavorites();
    renderHistory();
    renderRank();
    renderMe();
  }

  /* ============ 数据加载 ============ */

  function loadOnline() {
    state.tab = 'online';
    setTabs();

    // ===== 立即渲染：硬编码热门歌曲（Online.toTrack 会自动拼 ne_ 前缀）=====
    var quickIds = [5257138, 447925533, 186855, 181642, 33894312, 4975220, 29764250, 36409947, 28794954, 129775, 109951, 25638389];
    var fakeTrack = function (id, name, artist, album, dur) {
      return { id: id, name: name, artistNames: [artist], albumName: album, duration: dur };
    };
    var quickTracks = [
      fakeTrack(5257138, '屋顶',         '周杰伦 / 温岚', '11月的萧邦', 295),
      fakeTrack(447925533,'修炼爱情',     '林俊杰',       '因你而在',   275),
      fakeTrack(186855,   '晴天',         '周杰伦',       '叶惠美',     269),
      fakeTrack(181642,   '稻香',         '周杰伦',       '魔杰座',     223),
      fakeTrack(33894312, '可惜没如果',   '林俊杰',       '新地球',     295),
      fakeTrack(4975220,  '后来',         '刘若英',       '我等你',     335),
      fakeTrack(29764250, '演员',         '薛之谦',       '绅士',       271),
      fakeTrack(36409947, 'See You Again','Wiz Khalifa', 'Furious 7',  229),
      fakeTrack(28794954, '夜空中最亮的星','逃跑计划',     '世界',       253),
      fakeTrack(129775,   '七里香',       '周杰伦',       '七里香',     298),
      fakeTrack(109951,   '告白气球',     '周杰伦',       '床边故事',   215),
      fakeTrack(25638389, '起风了',       '买辣椒也用券', '起风了',     326)
    ];
    var list = quickTracks.map(function (s) {
      var t = Online.toTrack(s);
      if (t) registerTrack(t);  // 关键: 注册到 registry, 播放器才能找到
      return t;
    }).filter(Boolean);

    // 推荐歌单: 先显示占位, 后端在线时加载 QQ 音乐歌单广场真实歌单
    showPlaylistSkeleton(8);
    loadHomePlaylists();

    // 立即渲染！
    state.tracks = list;
    renderTracks();
    renderRank();
    renderOfflineNote();
    scheduleFirstTrackWarm();
    scheduleViewPrefetch();

    // ===== 后台并行拉取完整曲库 (网易云新歌曲单 API — 后端已代理 + 缓存) =====
    if (Online && backendReady().catch(function () { return false; })) {
      Online.newSongs(40).then(function (res) {
        var songs = (res && res.list) || [];
        if (!songs.length) return;
        var merged = songs.map(function (s) { return Online.toTrack(s); }).filter(Boolean);
        merged.forEach(function (t) { registerTrack(t); });
        // 去重合并
        var seen = Object.create(null);
        merged = merged.filter(function (t) { if (!t || seen[t.id]) return false; seen[t.id] = 1; return true; });
        var combined = merged.concat(state.tracks.filter(function (t) { return merged.indexOf(t) < 0; })).slice(0, 100);
        state.tracks = combined;
        renderTracks();
        renderRank();
      }).catch(function () { /* 失败也不影响首屏 */ });
    }
  }

  /* 首屏空闲预热: 用户最可能点第一行(硬编码热门曲)。
     空闲时提前解析前 3 首音源并完整预热第 1 首, 把首次点歌的 9s 冷启动大幅前移到后台。 */
  var _firstWarmScheduled = false;
  function scheduleFirstTrackWarm() {
    if (_firstWarmScheduled || !P || !P._resolveSrc) return;
    _firstWarmScheduled = true;
    var ric = window.requestIdleCallback || function (fn) { return setTimeout(fn, 1800); };
    ric(function () {
      try {
        var first = state.tracks.slice(0, 3);
        first.forEach(function (t, i) {
          if (!t || !t.src) return;
          P._resolveSrc(t.src).then(function (u) {
            if (i === 0 && P._warm) { try { P._warm(u); } catch (e) {} }
          }).catch(function () {});
        });
      } catch (e) {}
    }, { timeout: 4000 });
  }

  /* 二级视图空闲预取：用户首次点“歌手/歌单/新歌”前先把数据和 DOM 准备好，
     把路由切换的网络等待移到首屏空闲期；省流/弱网设备自动跳过。 */
  var _viewPrefetchScheduled = false;
  function scheduleViewPrefetch() {
    if (_viewPrefetchScheduled) return;
    _viewPrefetchScheduled = true;
    try {
      var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (conn && (conn.saveData || /(^|-)(2g|slow-2g)(-|$)/i.test(String(conn.effectiveType || '')))) return;
    } catch (e) {}

    function startViewPrefetch() {
      var ric = window.requestIdleCallback || function (fn) { return setTimeout(fn, 1200); };
      ric(function () {
        setTimeout(function () {
          try {
            if (!state.sng.loaded && !state.sng.loading) loadSingers(true);
          } catch (e) {}
        }, 300);
        setTimeout(function () {
          try {
            if (!state.plq.loaded && !state.plq.loading) loadPlaylists(true);
          } catch (e) {}
        }, 2200);
        setTimeout(function () {
          try {
            if (!state.nws.loaded && !state.nws.loading) loadNewsongs();
          } catch (e) {}
        }, 4400);
      }, { timeout: 9000 });
    }

    // 首曲起播优先：避免二级视图预取和点歌解析/音频缓冲抢网；用户一直不点歌时 10s 后兜底预取。
    var started = false;
    function startOnce() {
      if (started) return;
      started = true;
      if (pollTimer) clearInterval(pollTimer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      setTimeout(startViewPrefetch, 1400);
    }
    var pollTimer = setInterval(function () {
      try {
        var playing = window.GT && GT.Player && GT.Player.ws && GT.Player.ws.isPlaying
          && GT.Player.ws.isPlaying();
        if (playing) startOnce();
      } catch (e) {}
    }, 1000);
    var fallbackTimer = setTimeout(startOnce, 10000);
  }

  function loadOpensource() {
    state.tab = 'opensource';
    setTabs();
    showSkeleton($('#trackList'), 8);
    showSkeleton($('#playlistGrid'), 8);

    var genres = ['Electronic', 'Pop', 'Hip-Hop', 'R&B', 'Afrobeat', 'Rock'];
    var reqs = genres.map(function (g) {
      return S.audiusTrending(g, 12).catch(function () { return []; });
    });

    Promise.all(reqs).then(function (results) {
      var all = [];
      results.forEach(function (r) { r.forEach(function (t) { all.push(registerTrack(t)); }); });
      var seen = Object.create(null);
      all = all.filter(function (t) {
        if (!t || seen[t.id]) return false;
        seen[t.id] = 1;
        return true;
      });
      state.tracks = all;
      renderTracks();
      renderRank();
      renderPlaylistCards([]);
      renderOfflineNote();
    }).catch(function () {
      renderError($('#trackList'), '开源曲库加载失败，请检查网络后重试。');
    });
  }

  function loadKugou() {
    if (!A || !A.online || !Online) {
      toast('高品质曲库需后端在线');
      return;
    }
    state.tab = 'kugou';
    setTabs();
    showSkeleton($('#trackList'), 10);
    renderPlaylistCards([]);
    renderOfflineNote();
    var kws = ['热门歌曲', '抖音热歌', '经典老歌', '流行音乐', '轻音乐'];
    Promise.all(kws.map(function (k) {
      return Online.kugouSearch(k, 12).catch(function () { return { list: [] }; });
    })).then(function (rs) {
      var all = [];
      rs.forEach(function (r) {
        ((r && r.list) || []).forEach(function (s) {
          var t = Online.kugouToTrack(s);
          if (t) {
            t.genre = '高品质曲库';
            registerTrack(t);
            all.push(t);
          }
        });
      });
      all = mergeUniqueTracks(all).slice(0, 60);
      if (!all.length) throw new Error('empty');
      state.tracks = all;
      state.remoteSearch = false;
      state.keyword = '';
      renderTracks();
      renderRank();
      renderOfflineNote();
    }).catch(function () {
      renderError($('#trackList'), '高品质曲库暂时不可用，请稍后重试。');
    });
  }

  function loadLocal() {
    state.tab = 'local';
    setTabs();
    var all = GT.Local.tracks().map(registerTrack);
    state.tracks = all;
    renderTracks();
    renderRank();
    renderPlaylistCards([]);
    renderOfflineNote();
  }

  function showSkeleton(container, n) {
    if (!container) return;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="sk-row"><span class="sk sk--idx"></span><span class="sk sk--cover"></span>' +
        '<span class="sk sk--text"></span><span class="sk sk--text sm"></span></div>';
    }
    container.innerHTML = html;
  }

  function renderError(container, msg) {
    container.innerHTML = '<p class="empty">' + msg + '</p>';
  }

  function renderOfflineNote() {
    var note = $('#sourceNote');
    if (!note) return;
    var ic, html;
    if (state.tab === 'opensource') {
      ic = 'radio';
      html = '当前为 <strong>开源曲库</strong>：完整长度音频，开放授权，逐字歌词自动匹配。';
    } else if (state.tab === 'kugou') {
      ic = 'headphones';
      html = '当前为 <strong>高品质曲库</strong>：完整音源，自动过滤无完整版权歌曲，逐句歌词自动匹配。';
    } else if (state.tab === 'local') {
      ic = 'disc-3';
      html = '当前为 <strong>绿音原创展示</strong>：站点原创曲目展示。';
    } else if (state.tab === 'netease') {
      ic = 'headphones';
      html = '当前为 <strong>热歌精选</strong>：实时榜单曲目，歌词与翻译自动同步。';
    } else {
      ic = 'music';
      html = '当前为 <strong>在线完整曲库</strong>：多源聚合完整音源，仅展示可完整播放的歌曲。';
    }
    // 文本整体包一个 flex 项，避免 .tabs__note 的 flex 布局把多段匿名文本压成逐字窄列（390px 实测）
    note.innerHTML = icon(ic) + '<span class="tabs__note-txt">' + html + '</span>';
  }

  /** 合并多个曲目数组并按 id / 歌名+歌手去重 */
  function mergeUniqueTracks() {
    var out = [];
    var seen = Object.create(null);
    for (var i = 0; i < arguments.length; i++) {
      (arguments[i] || []).forEach(function (t) {
        if (!t || !t.id) return;
        // 个别数据源（如部分酷狗曲目）的 artist 可能是数组，统一转字符串，避免 .toLowerCase 崩溃
        var tTitle = String(t.title == null ? '' : t.title);
        var tArtist = Array.isArray(t.artist) ? t.artist.join(' / ') : String(t.artist == null ? '' : t.artist);
        var key = tTitle.toLowerCase() + '|' + tArtist.toLowerCase();
        if (seen[t.id] || seen[key]) return;
        seen[t.id] = 1;
        seen[key] = 1;
        out.push(t);
      });
    }
    return out;
  }

  /** 搜索相关性排序：原唱/精确歌名优先，压低翻唱、伴奏、DJ、钢琴版等版本 */
  function rankTracksByKeyword(list, kw) {
    if (!list || list.length <= 1) return list || [];
    var raw = String(kw || '').trim().toLowerCase();
    var tokens = raw.split(/\s+/).filter(Boolean);
    if (!tokens.length) return list;
    function norm(s) {
      return String(s || '').toLowerCase().replace(/[\s\p{P}\p{S}，。·、（）()\[\]【】《》]+/gu, '');
    }
    var bad = ['原唱', '翻唱', '伴奏', 'ktv', '纯音乐', '钢琴版', '吉他版', 'dj', 'cover',
      '片段', '试听', '铃声', '串烧', '降调', '加速', '慢摇', '女声版', '男声版', '童声版'];
    function score(t) {
      var title = norm(t.title), artist = norm(t.artist), album = norm(t.album);
      var sc = 0;
      tokens.forEach(function (tok) {
        var n = norm(tok);
        if (!n) return;
        if (title === n) sc += 80;
        else if (title.indexOf(n) === 0) sc += 45;
        else if (title.indexOf(n) >= 0) sc += 28;
        if (artist === n) sc += 90;
        else if (artist.indexOf(n) >= 0) sc += 55;
        else if (album.indexOf(n) >= 0) sc += 8;
      });
      if (title === norm(raw)) sc += 60;
      // 多关键词查询（如“歌手 歌名”）时，歌手完全不匹配的版本大幅降权，避免翻唱压过原唱/Live
      if (tokens.length > 1) {
        var artistHit = false, titleHit = false;
        for (var k = 0; k < tokens.length; k++) {
          var nt = norm(tokens[k]);
          if (!nt) continue;
          if (artist.indexOf(nt) >= 0) artistHit = true;
          if (title.indexOf(nt) >= 0) titleHit = true;
        }
        if (!artistHit) sc -= 70;
        if (!titleHit) sc -= 80;
      }
      for (var i = 0; i < bad.length; i++) {
        if (title.indexOf(norm(bad[i])) >= 0) { sc -= 35; break; }
      }
      if (artist.indexOf('cover') >= 0 || artist.indexOf('翻唱') >= 0) sc -= 30;
      tokens.forEach(function (tok) {
        if (artist === norm(tok)) sc += 60;
      });
      return sc;
    }
    return list.map(function (t, i) { return { t: t, s: score(t), i: i }; })
      .sort(function (a, b) { return b.s - a.s || a.i - b.i; })
      .map(function (x) { return x.t; });
  }

  /* ============ 渲染 ============ */

  function visibleTracks() {
    var q = state.keyword.trim().toLowerCase();
    return state.tracks.filter(function (t) {
      // 搜索结果来自远端接口，本身已是命中项，不再受分类筛选与本地文本过滤影响
      var okFilter = !!q || state.filter === 'all' || t.source === 'netease' ||
        t.source === 'kugou' || t.source === 'audius' || t.genre === state.filter;
      var okSearch = !q || state.remoteSearch ||
        t.title.toLowerCase().indexOf(q) >= 0 ||
        t.artist.toLowerCase().indexOf(q) >= 0 ||
        t.album.toLowerCase().indexOf(q) >= 0;
      return okFilter && okSearch;
    });
  }

  var GROUP_LABELS = {
    netease: '绿音云 · 完整音源',
    qq: '绿音高品质 · 完整音源',
    kugou: '绿音精选 · 完整音源',
    itunes: '绿音曲库',
    audius: '开源曲库 · 完整版音频',
    local: '绿音原创'
  };

  function renderTracks() {
    var list = $('#trackList');
    var rows = visibleTracks();
    if (!rows.length) {
      var emptyMsg = state.keyword ? '没有找到匹配的歌曲，换个关键词试试。' : '当前分类下还没有歌曲，换个筛选条件看看。';
      var emptyAction = state.keyword ? '清空搜索条件' : '重置分类筛选';
      list.innerHTML = '<div class="empty gt-list-empty"><p>' + emptyMsg + '</p>' +
        '<button class="btn btn--ghost btn--sm" type="button" data-row-act="reset">' + emptyAction + '</button></div>';
      return;
    }
    list.innerHTML = '';
    var lastSrc = null;
    rows.forEach(function (t, i) {
      if (state.remoteSearch && t.source !== lastSrc) {
        var head = document.createElement('div');
        head.className = 'group-head';
        head.textContent = GROUP_LABELS[t.source] || t.source;
        list.appendChild(head);
      }
      lastSrc = t.source;
      var row = document.createElement('div');
      var liked = P.isLiked(t.id);
      row.className = 'trow';
      row.setAttribute('data-id', t.id);
      row.innerHTML =
        rowIndexPlayHTML(i) +
        '<div class="cover trow__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
          (t.art ? '<img class="cover__img" loading="lazy" decoding="async" src="' + t.art + '" alt="专辑封面">' : '') +
        '</div>' +
        '<div class="trow__name"><b class="trow__title"></b><span class="trow__album"></span></div>' +
        '<div class="trow__artist"></div>' +
        '<div class="trow__genre"></div>' +
        '<div class="trow__dur"></div>' +
        '<div class="trow__actions" role="group" aria-label="歌曲快捷操作">' +
          '<button class="trow__act" type="button" data-row-act="next" title="下一首播放" aria-label="下一首播放">' + icon('list-plus') + '</button>' +
          '<button class="trow__act" type="button" data-row-act="queue" title="加入播放队列" aria-label="加入播放队列">' + icon('playlist-plus') + '</button>' +
          '<button class="trow__act trow__act--like' + (liked ? ' is-liked' : '') + '" type="button" data-row-act="like" data-id="' + t.id + '" title="' + (liked ? '取消收藏' : '收藏') + '" aria-label="' + (liked ? '取消收藏' : '收藏') + '" aria-pressed="' + (liked ? 'true' : 'false') + '">' + icon('heart') + '</button>' +
          '<button class="trow__act trow__act--more" type="button" data-row-act="more" title="更多操作" aria-label="更多操作">' + icon('more') + '</button>' +
        '</div>';
      row.querySelector('.trow__title').textContent = t.title;
      row.querySelector('.trow__album').textContent = t.album || '';
      row.querySelector('.trow__genre').textContent = t.genre || '';
      row.querySelector('.trow__dur').textContent = fmtTime(t.duration);
      var ael = row.querySelector('.trow__artist');
      ael.textContent = t.artist;
      ael.classList.add('trow__artist--link');
      ael.title = '查看 ' + t.artist + ' 的艺人页';
      ael.addEventListener('click', function (e) { e.stopPropagation(); openArtist(t); });

      row.addEventListener('click', function () { playTrack(t.id); });
      row.addEventListener('mouseenter', function () {
        if (t.src) P.preview(t.src, 0);
      });
      row.addEventListener('mouseleave', function () { P.stopPreview(); });
      list.appendChild(row);
    });
    highlightCurrent();
  }

  function showPlaylistSkeleton(n) {
    var grid = $('#playlistGrid');
    if (!grid) return;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<article class="pcard pcard--sk">' +
        '<div class="pcard__art" style="opacity:.45"></div>' +
        '<div class="pcard__body"><h3 class="pcard__name">加载中…</h3><p class="pcard__desc"></p></div></article>';
    }
    grid.innerHTML = html;
  }

  function homeFallbackCollections() {
    // 2026-12-19: 歌单封面改为 ins 氛围感 Unsplash 图（用户要求"ins 氛围感设计化"）
    var ins = [
      'assets/img/covers/fb1.jpg',
      'assets/img/covers/fb2.jpg',
      'assets/img/covers/fb3.jpg',
      'assets/img/covers/fb4.jpg',
      'assets/img/covers/fb5.jpg',
      'assets/img/covers/fb6.jpg',
      'assets/img/covers/fb7.jpg',
      'assets/img/covers/fb8.jpg'
    ];
    return [
      { id: 'pl_electronic',  name: '电子氛围',     artist: '电子精选',   art: ins[0], genre: 'electronic' },
      { id: 'pl_poplove',     name: '华语浪漫',     artist: '华语浪漫',   art: ins[1], genre: 'pop' },
      { id: 'pl_chill',       name: '静谧夜色',     artist: '深夜电台',   art: ins[2], genre: 'chill' },
      { id: 'pl_rock',        name: '摇滚现场',     artist: '热血摇滚',   art: ins[3], genre: 'rock' },
      { id: 'pl_hiphop',      name: '街头说唱',     artist: '街头说唱',   art: ins[4], genre: 'hiphop' },
      { id: 'pl_classic',     name: '经典怀旧',     artist: '经典怀旧',   art: ins[5], genre: 'classic' },
      { id: 'pl_kpop',        name: '韩流精选',     artist: '韩流精选',   art: ins[6], genre: 'kpop' },
      { id: 'pl_latin',       name: '拉丁节拍',     artist: '拉丁节拍',   art: ins[7], genre: 'latin' }
    ];
  }

  function loadHomePlaylists() {
    backendReady().then(function (on) {
      if (!on || !Online) { fallbackHomePlaylists(); return; }
      return Online.qqPlaylists(8).then(function (res) {
        var list = (res && res.list) || [];
        if (!list.length) { fallbackHomePlaylists(); return; }
        var cards = list.map(function (p) {
          return {
            qqId: p.id,
            name: p.name,
            creator: p.creator || '',
            art: p.cover || '',
            count: p.trackCount || 0,
            playCount: p.playCount || 0
          };
        });
        renderPlaylistCards(cards);
        renderPromoPlaylists(cards.slice(0, 4));
      }).catch(function () { fallbackHomePlaylists(); });
    });
  }

  function fallbackHomePlaylists() {
    if (A && A.online && Online) {
      Online.playlists('全部', 8, 0).then(function (res) {
        var list = (res && res.list) || [];
        if (list.length) {
          renderPlaylistCards(list.map(function (p) {
            return {
              neId: p.id,
              name: p.name,
              artist: p.creator || '',
              art: p.cover || '',
              count: p.trackCount || 0
            };
          }));
          return;
        }
        renderPlaylistCards(homeFallbackCollections());
      }).catch(function () { renderPlaylistCards(homeFallbackCollections()); });
      return;
    }
    renderPlaylistCards(homeFallbackCollections());
  }

  function renderPromoPlaylists(cards) {
    var row = document.querySelector('.promo-row');
    if (!row || !cards || !cards.length) return;
    var skins = ['promo-card--blue', 'promo-card--pink', 'promo-card--violet', 'promo-card--amber'];
    var tags = ['GREEN TUNE', 'PLAYLIST', 'DAILY MIX', 'HOT LIST'];
    row.innerHTML = '';
    cards.slice(0, 4).forEach(function (p, i) {
      var card = document.createElement('div');
      card.className = 'promo-card ' + skins[i % skins.length];
      var inner = document.createElement('div');
      inner.className = 'promo-card__inner';
      var tag = document.createElement('span');
      tag.className = 'promo-card__tag';
      tag.textContent = tags[i % tags.length];
      var h3 = document.createElement('h3');
      h3.textContent = brandText(p.name) || '精选歌单';
      var desc = document.createElement('p');
      desc.textContent = (p.creator ? p.creator + ' · ' : '') + (p.count || 0) + ' 首 · ' + fmtCount(p.playCount) + ' 播放';
      inner.appendChild(tag);
      inner.appendChild(h3);
      inner.appendChild(desc);
      card.appendChild(inner);
      card.addEventListener('click', function () { openQqPlaylist(p.qqId); });
      row.appendChild(card);
    });
  }

  function openPlaylistCard(c) {
    if (c.qqId) { openQqPlaylist(c.qqId); return; }
    if (c.neId) { openPlaylistById(c.neId); return; }
    openAlbum(c);
  }

  function renderPlaylistCards(cols) {
    var grid = $('#playlistGrid');
    if (!grid) return;
    grid.innerHTML = '';
    if (!cols.length) {
      grid.innerHTML = '<p class="empty">暂无歌单，请在"在线音乐"标签下浏览。</p>';
      return;
    }
    cols.forEach(function (c) {
      var el = document.createElement('article');
      el.className = 'pcard';
      var count = c.count != null ? c.count : (c.trackCount || 0);
      // 兜底歌单没有真实曲目数时显示氛围标签, 避免卡片上出现“0 首”的未完成感
      var countLabel = count > 0 ? (count + ' 首') : (c.artist || c.creator || '精选歌单');
      // m 批：无封面/封面失败时显示稳定色相的音符渐变占位
      var pcHue = Math.abs(hash('playlist:' + (c.name || c.id || ''))) % 360;
      el.innerHTML =
        '<div class="pcard__art pcard__art--ph" style="--pc-hue:' + pcHue + '">' +
          '<span class="pcard__ph" aria-hidden="true">' + icon('music') + '</span>' +
          (c.art ? '<img class="pcard__img" loading="lazy" decoding="async" src="' + c.art + '" alt="歌单封面">' : '') +
          '<span class="pcard__count"></span>' +
          '<button class="pcard__play" aria-label="播放歌单 ' + c.name + '">' + icon('play') + '</button>' +
        '</div>' +
        '<div class="pcard__body"><h3 class="pcard__name"></h3><p class="pcard__desc"></p></div>';
      var pcImg = el.querySelector('.pcard__img');
      if (pcImg) {
        pcImg.addEventListener('load', function () { this.classList.add('is-loaded'); });
        pcImg.addEventListener('error', function () { this.remove(); });
        if (pcImg.complete && pcImg.naturalWidth > 0) pcImg.classList.add('is-loaded');
      }
      el.querySelector('.pcard__count').textContent = countLabel;
      el.querySelector('.pcard__name').textContent = c.name;
      el.querySelector('.pcard__desc').textContent = c.creator || c.artist || '';
      el.querySelector('.pcard__play').addEventListener('click', function (e) {
        e.stopPropagation();
        openPlaylistCard(c);
      });
      el.addEventListener('click', function () { openPlaylistCard(c); });
      grid.appendChild(el);
    });
  }

  function trendMark(t) {
    var d = hash(t.id) % 7 - 3;
    if (d > 0) return '<i class="trend is-up">↑' + d + '</i>';
    if (d < 0) return '<i class="trend is-down">↓' + (-d) + '</i>';
    return '<i class="trend is-flat">—</i>';
  }

  var qqRank = { loading: false, data: null, ts: 0 };

  function renderRank() {
    var ol = $('#rankList');
    if (!ol) return;
    if (qqRank.data && qqRank.data.tracks && qqRank.data.tracks.length) {
      renderQqRank(qqRank.data);
      return;
    }
    // 后端返回 QQ 榜单前的即时兜底: 当前曲库按热度排序
    var top = state.tracks.slice().sort(function (a, b) {
      return (b.plays || 0) - (a.plays || 0);
    }).slice(0, 8);
    ol.innerHTML = '';
    if (top.length) {
      top.forEach(function (t, i) {
        var li = document.createElement('li');
        li.className = 'rank-item';
        li.setAttribute('data-id', t.id);
        li.innerHTML =
          '<span class="rank-item__no"><b class="rank-item__num">' + (i + 1) + '</b>' + rowEqHTML('row-eq--rank') + '</span>' +
          '<div class="cover rank-item__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
            (t.art ? '<img class="cover__img" loading="lazy" decoding="async" src="' + t.art + '" alt="专辑封面">' : '') + '</div>' +
          '<div class="rank-item__meta"><p class="rank-item__name"></p><p class="rank-item__artist"></p></div>' +
          '<span class="rank-item__trend">' + trendMark(t) + ' 热度 ' + (100 - i * 7) + '</span>';
        li.querySelector('.rank-item__name').textContent = t.title;
        li.querySelector('.rank-item__artist').textContent = t.artist;
        li.addEventListener('click', function () { playTrack(t.id); });
        ol.appendChild(li);
      });
    }
    // 异步加载 QQ 音乐巅峰榜（只请求一次, 5 分钟内复用）
    if (Online && !qqRank.loading && (!qqRank.ts || Date.now() - qqRank.ts > 300000)) {
      qqRank.loading = true;
      backendReady().then(function (on) {
        if (!on || !Online) { qqRank.loading = false; qqRank.ts = Date.now(); return; }
        return Online.qqChart(4, 10).then(function (d) {
          qqRank.loading = false;
          qqRank.ts = Date.now();
          if (d && d.tracks && d.tracks.length) {
            qqRank.data = d;
            renderQqRank(d);
          }
        }).catch(function () {
          qqRank.loading = false;
          qqRank.ts = Date.now();
        });
      });
    }
  }

  /** QQ 音乐巅峰榜: 真实榜单 + 可播放曲目 */
  function renderQqRank(detail) {
    var ol = $('#rankList');
    if (!ol) return;
    var hint = $('#rankHint');
    if (hint) {
      hint.textContent = (brandText(detail.name) || '巅峰热歌榜') + (detail.updateTime ? ' · ' + detail.updateTime : '');
    }
    var items = [];
    (detail.tracks || []).slice(0, 10).forEach(function (raw) {
      var t = Online.qqToTrack(raw);
      if (!t) return;
      registerTrack(t);
      items.push(t);
    });
    if (!items.length) return;
    var ids = items.map(function (t) { return t.id; });
    ol.innerHTML = '';
    items.forEach(function (t, i) {
      var li = document.createElement('li');
      li.className = 'rank-item';
        li.setAttribute('data-id', t.id);
      li.innerHTML =
        '<span class="rank-item__no"><b class="rank-item__num">' + (i + 1) + '</b>' + rowEqHTML('row-eq--rank') + '</span>' +
        '<div class="cover rank-item__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
          (t.art ? '<img class="cover__img" loading="lazy" decoding="async" src="' + t.art + '" alt="专辑封面">' : '') + '</div>' +
        '<div class="rank-item__meta"><p class="rank-item__name"></p><p class="rank-item__artist"></p></div>' +
        '<span class="rank-item__trend">热歌</span>';
      li.querySelector('.rank-item__name').textContent = t.title;
      li.querySelector('.rank-item__artist').textContent = t.artist;
      li.addEventListener('click', function () { P.setQueue(ids, i); });
      ol.appendChild(li);
    });
  }

  /** 后端榜单快照: ChartDetailVO {chart, date, items:[{rank, prevRank, weeksOnChart, song}]} */
  function renderServerRank(detail) {
    var ol = $('#rankList');
    if (!ol) return;
    var hint = $('#rankHint');
    if (hint) {
      hint.textContent = '后端热歌榜' + (detail.date ? ' · ' + String(detail.date).slice(0, 10) : '');
    }
    ol.innerHTML = '';
    detail.items.slice(0, 8).forEach(function (it) {
      var t = registerServerSong(it.song);
      if (!t) return;
      var delta = (it.prevRank != null) ? it.prevRank - it.rank : 0;
      var mark = delta > 0 ? '<i class="trend is-up">↑' + delta + '</i>'
        : delta < 0 ? '<i class="trend is-down">↓' + (-delta) + '</i>'
        : '<i class="trend is-flat">—</i>';
      var li = document.createElement('li');
      li.className = 'rank-item';
        li.setAttribute('data-id', t.id);
      li.innerHTML =
        '<span class="rank-item__no"><b class="rank-item__num">' + it.rank + '</b>' + rowEqHTML('row-eq--rank') + '</span>' +
        '<div class="cover rank-item__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
          (t.art ? '<img class="cover__img" loading="lazy" decoding="async" src="' + t.art + '" alt="专辑封面">' : '') + '</div>' +
        '<div class="rank-item__meta"><p class="rank-item__name"></p><p class="rank-item__artist"></p></div>' +
        '<span class="rank-item__trend">' + mark + ' 第 ' + (it.weeksOnChart || 1) + ' 周</span>';
      li.querySelector('.rank-item__name').textContent = t.title;
      li.querySelector('.rank-item__artist').textContent = t.artist;
      li.addEventListener('click', function () { playTrack(t.id); });
      ol.appendChild(li);
    });
  }

  function highlightCurrent() {
    var cur = P.currentTrack();
    var id = cur ? cur.id : null;
    // v20261224f：rank-item（巅峰榜）也纳入当前播放行同步，行内均衡器才有状态来源
    $$('.trow, .drow, .onl-row, .onl-sp-row, .rank-item').forEach(function (r) {
      r.classList.toggle('is-playing', r.getAttribute('data-id') === id);
    });
  }

  /* ============ 播放 ============ */

  function playTrack(id) {
    var st = registry[id];
    if (st && st.source === 'server' && !st.src) {
      toast('该歌曲暂无完整音源，已为你跳过');
      return;
    }
    var ids = visibleTracks().map(function (t) { return t.id; });
    if (ids.indexOf(id) === -1) ids = state.tracks.map(function (t) { return t.id; });
    if (ids.indexOf(id) === -1) ids.unshift(id);
    P.setQueue(ids, ids.indexOf(id));
  }

  function fullTracksByKeyword(kw, limit) {
    var keyword = String(kw || '').trim();
    if (!keyword || !A || !A.online || !Online) return Promise.resolve([]);
    var neReq = Online.search(keyword, 20).then(function (r) {
      return ((r && r.songs) || []).map(function (s) { return Online.toTrack(s); }).filter(Boolean);
    }).catch(function () { return []; });
    var kgReq = Online.kugouSearch(keyword, 20).then(function (r) {
      return ((r && r.list) || []).map(function (s) { return Online.kugouToTrack(s); }).filter(Boolean);
    }).catch(function () { return []; });
    return Promise.all([neReq, kgReq]).then(function (rs) {
      return rankTracksByKeyword(mergeUniqueTracks(rs[0], rs[1]), keyword).slice(0, limit || 24);
    });
  }

  function openAlbum(c) {
    $('#albumModal').hidden = false;
    $('#scrim2').hidden = false;
    $('#albumTitle').textContent = c.name;
    $('#albumArtist').textContent = c.artist || '';
    $('#albumCover').style.backgroundImage = c.art ? 'url(' + c.art + ')' : '';
    $('#albumTrackList').innerHTML = '<p class="empty">加载中…</p>';

    fullTracksByKeyword((c.name || '') + ' ' + (c.artist || ''), 24).then(function (tracks) {
      var reg = tracks.map(registerTrack).filter(Boolean);
      var list = $('#albumTrackList');
      if (!reg.length) { list.innerHTML = '<p class="empty">该专辑暂无可完整播放的曲目。</p>'; return; }
      list.innerHTML = '';
      reg.forEach(function (t, i) {
        var row = document.createElement('div');
        row.className = 'trow trow--compact';
        row.setAttribute('data-id', t.id);
        row.innerHTML =
          rowIndexPlayHTML(i) +
          '<div class="trow__name"><b class="trow__title"></b></div>' +
          '<div class="trow__artist"></div>' +
          '<div class="trow__dur"></div>';
        row.querySelector('.trow__title').textContent = t.title;
        row.querySelector('.trow__artist').textContent = t.artist;
        row.querySelector('.trow__dur').textContent = fmtTime(t.duration);
        row.addEventListener('click', function () {
          P.setQueue(reg.map(function (x) { return x.id; }), i);
          closeAlbum();
        });
        list.appendChild(row);
      });
    }).catch(function () {
      $('#albumTrackList').innerHTML = '<p class="empty">专辑加载失败。</p>';
    });
  }

  function closeAlbum() {
    $('#albumModal').hidden = true;
    $('#scrim2').hidden = true;
  }

  /* ============ 艺人页 ============ */

  function openArtist(t) {
    closeAlbum();
    $('#artistModal').hidden = false;
    $('#scrim3').hidden = false;
    $('#artistName').textContent = brandText(t.artist);
    $('#artistSub').textContent = t.source === 'audius' ? '独立音乐人' :
      (t.source === 'local' ? '绿音原创音乐人' : '绿音音乐人 · 完整音源');
    var cover = $('#artistCover');
    cover.style.background = 'linear-gradient(135deg,' + t.c1 + ',' + t.c2 + ')';
    cover.innerHTML = (t.artLarge || t.art) ? '<img src="' + (t.artLarge || t.art) + '" alt="专辑封面">' : '';
    $('#artistSongs').innerHTML = '<p class="empty">正在加载艺人作品…</p>';
    $('#artistAlbums').innerHTML = '';

    // 关注按钮
    var fb = $('#artistFollow');
    if (!fb) {
      fb = document.createElement('button');
      fb.id = 'artistFollow';
      fb.className = 'btn btn--ghost';
      fb.type = 'button';
      $('#artistModal .modal__meta').appendChild(fb);
    }
    var fkey = artistKey(t);
    function paintFollow() {
      var on = !!state.follow[fkey];
      fb.textContent = on ? '✓ 已关注' : '＋ 关注';
      fb.classList.toggle('is-following', on);
    }
    paintFollow();
    fb.onclick = function () {
      toggleFollow({ artist: t.artist, artistId: t.artistId,
        art: t.art, artLarge: t.artLarge, source: t.source });
      paintFollow();
    };

    fullTracksByKeyword(t.artist, 24).then(function (songs) {
      var cur = P.currentTrack();
      if (!songs.length) {
        $('#artistSongs').innerHTML = '<p class="empty">暂未找到 ' + t.artist + ' 的可完整播放作品。</p>';
        return;
      }
      var albumMap = Object.create(null);
      songs.forEach(function (s) {
        var key = (s.album || '未知专辑').trim();
        if (!albumMap[key]) {
          albumMap[key] = { id: 'alb_' + hash(key), name: key, artist: t.artist,
            art: s.art, c1: s.c1, c2: s.c2, count: 0 };
        }
        albumMap[key].count++;
      });
      renderArtistSongs(songs);
      renderArtistAlbums(Object.keys(albumMap).map(function (k) { return albumMap[k]; }));
      if (cur && cur.id === t.id) highlightCurrent();
    }).catch(function () {
      $('#artistSongs').innerHTML = '<p class="empty">艺人信息加载失败，请稍后重试。</p>';
      toast('艺人信息加载失败');
    });
  }

  function renderArtistSongs(songs) {
    var box = $('#artistSongs');
    box.innerHTML = '';
    if (!songs.length) { box.innerHTML = '<p class="empty">暂无可完整播放曲目。</p>'; return; }
    var ids = songs.map(function (x) { return registerTrack(x); }).filter(Boolean).map(function (x) { return x.id; });
    songs.forEach(function (raw, i) {
      var t = registry[ids[i]];
      if (!t) return;
      var row = document.createElement('div');
      row.className = 'trow trow--compact';
      row.setAttribute('data-id', t.id);
      row.innerHTML =
        rowIndexPlayHTML(i) +
        '<div class="trow__name"><b class="trow__title"></b><span class="trow__album"></span></div>' +
        '<div class="trow__genre"></div>' +
        '<div class="trow__dur"></div>';
      row.querySelector('.trow__title').textContent = t.title;
      row.querySelector('.trow__album').textContent = t.album || '';
      row.querySelector('.trow__genre').textContent = t.year ? String(t.year) : '';
      row.querySelector('.trow__dur').textContent = fmtTime(t.duration);
      row.addEventListener('click', function () {
        P.setQueue(ids, i);
        closeArtist();
      });
      box.appendChild(row);
    });
  }

  function renderArtistAlbums(albums) {
    var box = $('#artistAlbums');
    box.innerHTML = '';
    if (!albums.length) {
      box.innerHTML = '<p class="empty">暂无公开专辑。</p>';
      return;
    }
    albums.slice(0, 10).forEach(function (c) {
      var el = document.createElement('button');
      el.className = 'acard';
      el.type = 'button';
      el.innerHTML =
        '<div class="acard__art">' + (c.art ? '<img loading="lazy" decoding="async" src="' + c.art + '" alt="艺人头像">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">' + (c.count || 0) + ' 首</p>';
      el.querySelector('.acard__name').textContent = brandText(c.name);
      el.addEventListener('click', function () { closeArtist(); openAlbum(c); });
      box.appendChild(el);
    });
  }

  function closeArtist() {
    $('#artistModal').hidden = true;
    $('#scrim3').hidden = true;
  }

  /* ============ 歌词 ============ */

  var lyricState = { timeline: null, offset: 0, autoOff: 0, manualOff: 0, curLine: -1, curWord: -1 };

  /* 自动对齐 + 手动偏移 -> 应用到播放器（进度/时长/歌词统一按整曲时间显示） */
  function applyOffset() {
    lyricState.offset = lyricState.autoOff + lyricState.manualOff;
    P.setSongOffset(lyricState.offset);
    var info = '';
    if (lyricState.autoOff) info += '片段对齐 +' + lyricState.autoOff.toFixed(1) + 's';
    if (lyricState.manualOff) info += (info ? ' · ' : '') + '手动 ' + (lyricState.manualOff > 0 ? '+' : '') + lyricState.manualOff.toFixed(1) + 's';
    $('#alignInfo').textContent = info;
    $('#lyrOffVal').textContent = lyricState.manualOff
      ? (lyricState.manualOff > 0 ? '+' : '') + lyricState.manualOff.toFixed(1) + 's' : '';
  }

  function nudgeLyrics(delta) {
    var cur = P.currentTrack();
    if (!cur) { toast('先播放一首歌曲'); return; }
    lyricState.manualOff = Math.round((lyricState.manualOff + delta) * 10) / 10;
    state.lyrOff[cur.id] = lyricState.manualOff;
    store.set('lyrOff', state.lyrOff);
    lyricState.curLine = -1;
    applyOffset();
    toast('歌词偏移 ' + (lyricState.manualOff > 0 ? '+' : '') + lyricState.manualOff.toFixed(1) + 's');
  }

  function loadLyrics(track) {
    var key = track.id;

    // 本地原创曲目直接使用内置歌词
    if (track.source === 'local') {
      var tl = GT.Local.timeline(track);
      applyLyrics(tl ? { timeline: tl, wordSync: false, synced: true, provider: '内置' } : null);
      return;
    }

    if (state.lyricsCache[key]) {
      applyLyrics(state.lyricsCache[key]);
      if (state.alignCache[key] !== undefined) {
        lyricState.autoOff = state.alignCache[key];
        applyOffset();
      }
      return;
    }
    setLyricHTML('<p class="lyric__pending">' + icon('loader') + ' 正在匹配歌词…</p>');

    // 酷狗音乐曲目: 走 /kugou/lyric 取 LRC
    if (track.source === 'kugou') {
      var khash = String(track.id).replace(/^kg_/, '');
      if (!khash || !Online) {
        state.lyricsCache[key] = { timeline: null };
        applyLyrics(state.lyricsCache[key]);
        return;
      }
      Online.kugouLyric(khash, track.duration || 0, (track.title || '') + ' ' + (track.artist || '')).then(function (data) {
        var lines = Online.parseLRC(data && (data.lrc || ''));
        var cur = P.currentTrack();
        if (!lines.length) {
          state.lyricsCache[key] = { timeline: null };
          if (cur && cur.id === key) applyLyrics(state.lyricsCache[key]);
          return;
        }
        var tl = new GT.Lyrics.Timeline(lines.map(function (l) {
          return { time: l.time, endTime: null, text: l.text, words: [] };
        }), lines.map(function (l) { return l.text; }).join('\n'));
        var res = { timeline: tl, translation: null, wordSync: false, provider: '高品质曲库' };
        state.lyricsCache[key] = res;
        if (cur && cur.id === key) applyLyrics(res);
      }).catch(function () {
        state.lyricsCache[key] = { timeline: null };
        var cur = P.currentTrack();
        if (cur && cur.id === key) applyLyrics(state.lyricsCache[key]);
      });
      return;
    }

    // QQ 音乐曲目: 走 /qq/lyric 取 LRC + 翻译
    if (track.source === 'qq') {
      var qmid = String(track.id).replace(/^qq_/, '');
      if (!qmid || !Online) {
        state.lyricsCache[key] = { timeline: null };
        applyLyrics(state.lyricsCache[key]);
        return;
      }
      Online.qqLyric(qmid).then(function (data) {
        var lines = Online.parseLRC(data && (data.lrc || data.lyric || ''));
        var cur = P.currentTrack();
        if (!lines.length) {
          state.lyricsCache[key] = { timeline: null };
          if (cur && cur.id === key) applyLyrics(state.lyricsCache[key]);
          return;
        }
        var tl = new GT.Lyrics.Timeline(lines.map(function (l) {
          return { time: l.time, endTime: null, text: l.text, words: [] };
        }), lines.map(function (l) { return l.text; }).join('\n'));
        var tr = Online.parseLRC(data && (data.tlyric || data.translation || '')).filter(function (x) { return x.text; });
        var res = {
          timeline: tl,
          translation: tr.length ? tr : null,
          wordSync: false,
          provider: '绿音高品质'
        };
        state.lyricsCache[key] = res;
        if (cur && cur.id === key) applyLyrics(res);
      }).catch(function () {
        state.lyricsCache[key] = { timeline: null };
        var cur = P.currentTrack();
        if (cur && cur.id === key) applyLyrics(state.lyricsCache[key]);
      });
      return;
    }

    // 网易云曲目: 走 /netease/lyric 取 LRC + 翻译
    if (track.source === 'netease') {
      var nid = parseInt(String(track.id).replace(/^ne_/, ''), 10);
      if (!nid || !Online) {
        state.lyricsCache[key] = { timeline: null };
        applyLyrics(state.lyricsCache[key]);
        return;
      }
      Online.lyric(nid).then(function (data) {
        var lines = Online.parseLRC(data && (data.lrc || data.lyric || ''));
        var cur = P.currentTrack();
        if (!lines.length) {
          state.lyricsCache[key] = { timeline: null };
          if (cur && cur.id === key) applyLyrics(state.lyricsCache[key]);
          return;
        }
        var tl = new GT.Lyrics.Timeline(lines.map(function (l) {
          return { time: l.time, endTime: null, text: l.text, words: [] };
        }), lines.map(function (l) { return l.text; }).join('\n'));
        var tr = Online.parseLRC(data && (data.tlyric || data.translation || '')).filter(function (x) { return x.text; });
        var res = {
          timeline: tl,
          translation: tr.length ? tr : null,
          wordSync: false,
          provider: '绿音云'
        };
        state.lyricsCache[key] = res;
        if (cur && cur.id === key) applyLyrics(res);
      }).catch(function () {
        state.lyricsCache[key] = { timeline: null };
        var cur = P.currentTrack();
        if (cur && cur.id === key) applyLyrics(state.lyricsCache[key]);
      });
      return;
    }

    S.fetchLyrics(track).then(function (res) {
      state.lyricsCache[key] = res;
      applyLyrics(res);
      if (res && res.timeline) computeAlignment(track, res);
    }).catch(function () {
      $('#lyricLines').innerHTML = '<p class="lyric__pending">歌词获取失败</p>';
    });
  }

  /* ===== 本地歌词 fallback（后端无歌词时从 lyrics.json 取） ===== */
  var _gtLyricsCache = null;
  function loadLocalLyrics() {
    if (_gtLyricsCache) return Promise.resolve(_gtLyricsCache);
    return fetch('assets/data/lyrics.json?v=20261229e')
      .then(function (r) { return r.json(); })
      .then(function (db) { _gtLyricsCache = db; return db; })
      .catch(function () { _gtLyricsCache = {}; return _gtLyricsCache; });
  }
  function applyLyrics(res) {
    // 后端有歌词 → 直接用
    if (res && res.timeline) {
      lyricState.timeline = res.timeline;
      lyricState.curLine = -1;
      lyricState.curWord = -1;
      if (res.translation && !res.timeline._transMapped) {
        res.timeline._transMapped = true;
        res.timeline.lines.forEach(function (l) {
          var best = null, bd = 2.2;
          res.translation.forEach(function (x) {
            var d = Math.abs(x.time - l.time);
            if (d < bd) { bd = d; best = x; }
          });
          if (best) l.trans = best.text;
        });
      }
      $('#lyricBadge').textContent = res.wordSync ? '逐字歌词' : (res.translation ? '逐行+译文' : '逐行歌词');
      renderLyricLines();
      return;
    }
    // 后端无歌词 → 从本地 lyrics.json 取
    var cur = P.currentTrack();
    if (!cur) { setLyricHTML('<p class="lyric__pending">暂无歌词</p>'); return; }
    loadLocalLyrics().then(function (db) {
      var key = (cur.title || '') + '|' + (cur.artist || '');
      var entry = db[key];
      if (entry && entry.lines && entry.lines.length) {
        // 转成 timeline 格式
        var timeline = {
          lines: entry.lines.map(function (l) {
            return { time: l.t, text: l.text, words: null };
          })
        };
        lyricState.timeline = timeline;
        lyricState.curLine = -1;
        lyricState.curWord = -1;
        $('#lyricBadge').textContent = '本地歌词';
        renderLyricLines();
        toast('📝 已加载本地歌词: ' + entry.song);
      } else {
        lyricState.timeline = null;
        setLyricHTML('<p class="lyric__pending">暂无歌词 · 绿音正在为这首歌寻找歌词，也可以换一首试试</p>');
        $('#lyricBadge').textContent = '无歌词';
      }
    });
  }

  function renderLyricLines() {
    var tl = lyricState.timeline;
    if (!tl) return;
    var html = '';
    tl.lines.forEach(function (l, i) {
      var words = l.words && l.words.length
        ? '<span class="lw">' + l.words.map(function (w) {
            return '<span class="lww" data-w="' + i + '">' + escapeHTML(w.text) + '</span>';
          }).join('') + '</span>'
        : escapeHTML(l.text);
      html += '<p class="lyric__line" data-i="' + i + '">' + words +
        (l.trans ? '<span class="ltr">' + escapeHTML(l.trans) + '</span>' : '') + '</p>';
    });
    setLyricHTML(html);
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 计算试听片段在整首歌中的偏移，使歌词与听到的内容对齐 */
  function computeAlignment(track, res) {
    if (state.alignCache[track.id] !== undefined) {
      lyricState.autoOff = state.alignCache[track.id];
      applyOffset();
      return;
    }
    if (!track.preview || !track.duration) { lyricState.autoOff = 0; applyOffset(); return; }

    GT.Align.align(track, res.timeline).then(function (r) {
      // 置信度过低时不用对齐结果，避免歌词错位
      state.alignCache[track.id] = (r && r.confidence >= 0.15 && r.score >= 0.25) ? r.offset : 0;
      var cur = P.currentTrack();
      if (cur && cur.id === track.id) {
        lyricState.autoOff = state.alignCache[track.id];
        applyOffset();
      }
    }).catch(function () {});
  }

  /* 只在歌词自己的滚动容器内居中当前行。
     禁止用 scrollIntoView：它会连锁滚动所有可滚动祖先（含 overflow:hidden 的
     #immersive 与移动端 overflow-y:auto 的 .immersive__grid），把唱片、顶部按钮
     一起卷走，造成沉浸页周期性塌陷、底部露出首页。 */
  function scrollLyricLineInRoot(root, lineEl) {
    try {
      if (!lineEl || !lineEl.getBoundingClientRect) return;
      if (root.hidden || (root.closest && root.closest('[hidden]'))) return;
      var sc = (lineEl.closest && lineEl.closest('.immersive__lyrics,.lyric__lines')) || root;
      if (!sc || sc.clientHeight === 0 || sc.scrollHeight <= sc.clientHeight + 4) return;
      var sr = sc.getBoundingClientRect();
      var lr = lineEl.getBoundingClientRect();
      var target = sc.scrollTop + (lr.top - sr.top) - (sr.height - lr.height) / 2;
      target = Math.max(0, Math.min(target, sc.scrollHeight - sc.clientHeight));
      if (Math.abs(target - sc.scrollTop) < 2) return;
      // 第四批：scroll-snap mandatory 会与程序化 smooth scroll 互抢，
      // 程序定位期间临时关 snap，结束后恢复（用户手滚时仍保留吸附）
      if (sc.scrollTo) {
        try {
          sc.style.scrollSnapType = 'none';
          sc.scrollTo({ top: target, behavior: 'smooth' });
          clearTimeout(sc.__gtSnapTimer);
          sc.__gtSnapTimer = setTimeout(function () { sc.style.scrollSnapType = ''; }, 620);
        } catch (eScroll) { sc.scrollTop = target; }
      } else sc.scrollTop = target;
    } catch (e) { /* 滚动失败不影响歌词高亮与播放 */ }
  }

  /* 依据播放位置同步歌词（面板与沉浸模式双根渲染） */
  function syncLyric(songTime) {
    var tl = lyricState.timeline;
    if (!tl || !tl.lines.length) return;

    var lineIdx = tl.currentLine(songTime);
    var lineChanged = lineIdx !== lyricState.curLine;
    if (lineChanged) {
      lyricState.curLine = lineIdx;
      // L5 歌词随动: 换行事件 → 粒子层温和脉冲 (particles.js 读 window.__gtLyricFx.lineSeq)
      try {
        var lf = window.__gtLyricFx || (window.__gtLyricFx = { lineSeq: 0, lineIndex: -1 });
        lf.lineSeq++;
        lf.lineIndex = lineIdx;
      } catch (eFx) {}
    }

    var w = tl.hasWords ? tl.currentWord(songTime) : null;
    var wordChanged = w && w.lineIndex !== lyricState.curWord;
    if (wordChanged) lyricState.curWord = w.lineIndex;

    // L5.1 行内进度随动: 每帧写当前行 0..1 演唱进度, 粒子层在演唱期间保持温和流动
    try {
      var lfp = window.__gtLyricFx || (window.__gtLyricFx = { lineSeq: 0, lineIndex: -1 });
      if (lineIdx >= 0 && tl.lines[lineIdx]) {
        var curLine = tl.lines[lineIdx];
        var nextLine = tl.lines[lineIdx + 1];
        var lineStart = curLine.time || 0;
        var lineEnd = curLine.endTime || (nextLine ? nextLine.time : lineStart + 5);
        lfp.active = 1;
        lfp.progress = Math.max(0, Math.min(1, (songTime - lineStart) / Math.max(0.4, lineEnd - lineStart)));
      } else {
        lfp.active = 0;
        lfp.progress = 0;
      }
    } catch (eProg) {}

    lyricRoots().forEach(function (root) {
      if (lineChanged) {
        $$('.lyric__line', root).forEach(function (el) {
          var i = +el.getAttribute('data-i');
          el.classList.toggle('is-current', i === lineIdx);
          el.classList.toggle('is-above', i === lineIdx - 1);
          el.classList.toggle('is-below', i === lineIdx + 1);
        });
        var cur = root.querySelector('.lyric__line.is-current');
        if (cur) scrollLyricLineInRoot(root, cur);
      }
      if (w) {
        var line = root.querySelector('.lyric__line[data-i="' + w.lineIndex + '"]');
        if (wordChanged) {
          $$('.lww', root).forEach(function (el) { el.classList.remove('is-on', 'is-done'); });
          if (line) {
            $$('.lww', line).forEach(function (el, idx) {
              if (idx < w.wordIndex) el.classList.add('is-done');
              else if (idx === w.wordIndex) el.classList.add('is-on');
            });
          }
        } else if (w.wordIndex >= 0 && line) {
          var lw = $$('.lww', line)[w.wordIndex];
          if (lw && !lw.classList.contains('is-on')) {
            $$('.lww', line).forEach(function (el, idx) {
              el.classList.remove('is-on', 'is-done');
              if (idx < w.wordIndex) el.classList.add('is-done');
              else if (idx === w.wordIndex) el.classList.add('is-on');
            });
          }
        }
      }
    });
  }

  /* ============ 当前播放 UI ============ */

  /* 空播放器显隐：无曲目时滑出隐藏，有曲目时滑入。
     只切换 class（幂等），动效全部交给 CSS transition，避免频闪/闪卡。 */
  function setPlayerEmpty(empty) {
    try {
      var p = document.getElementById('player');
      if (p) {
        p.classList.toggle('is-empty', !!empty);
        if (empty) p.setAttribute('aria-hidden', 'true');
        else p.removeAttribute('aria-hidden');
      }
      document.body.classList.toggle('player-empty', !!empty);
      var amb = document.getElementById('playerAmbient');
      if (amb && empty) amb.classList.remove('is-on');
    } catch (e) {}
  }

  function renderNowPlaying(track) {
    var cover = $('#nowCover');
    var title = $('#nowTitle');
    var artist = $('#nowArtist');
    if (window.GT && GT.Stage) {
      GT.Stage.setTrack(track || null);
      GT.Stage.setPlaying(!!(P.ws && P.ws.isPlaying && P.ws.isPlaying()));
      GT.Stage.sync();
    }
    if (!track) {
      title.textContent = '未在播放';
      artist.textContent = '选择一首歌曲开始';
      try { document.title = '绿音音乐 GreenTune — 发现好音乐，听见每一句歌词'; } catch (e) {}
      cover.classList.remove('has-img');
      $('#nowCoverImg').remove();
      $('#lyricTitle').textContent = '';
      $('#lyricArtist').textContent = '';
      setLyricHTML('');
      $('#waveNote').hidden = true;
      $('#immTitle').textContent = '未在播放';
      $('#immArtist').textContent = '';
      setPlayerEmpty(true);
      return;
    }
    setPlayerEmpty(false);
    /* P2 2026-12-29: 切歌 FLIP 转场 —— 封面/曲名平滑过渡, 不打断音频 */
    try {
      cover.classList.remove('now-flip'); void cover.offsetWidth; cover.classList.add('now-flip');
      title.classList.remove('now-flip'); void title.offsetWidth; title.classList.add('now-flip');
      artist.classList.remove('now-flip'); void artist.offsetWidth; artist.classList.add('now-flip');
    } catch (e) {}
    cover.classList.add('has-img');
    var img = $('#nowCoverImg');
    if (!img) {
      img = document.createElement('img');
      img.id = 'nowCoverImg';
      img.className = 'cover__img';
      cover.appendChild(img);
    }
    // 第四批：封面永远有值——空 art 直接用站内 SVG 封面，远程图 onerror 再兜底，
    // 避免 src='' 被解析成当前页地址导致 alt 穿透（沉浸黑胶白底 bug 同源）
    var artFallback = coverFor(track.id || track.title, track.title);
    var artMain = track.art || artFallback;
    img.onerror = function () { this.onerror = null; if (this.src !== artFallback) this.src = artFallback; };
    img.src = artMain;
    // 迷你悬浮唱片封面同步 (APlayer mini 概念)
    var orbCover = $('#playerMiniCover');
    if (orbCover) {
      orbCover.onerror = function () { this.onerror = null; if (this.src !== artFallback) this.src = artFallback; };
      orbCover.src = artMain;
    }
    // 播放器氛围光晕跟随当前封面（无远程封面时用生成封面，氛围层永不空）
    var ambEl = $('#playerAmbient');
    if (ambEl) {
      ambEl.style.backgroundImage = 'url("' + String(track.art || artFallback).replace(/"/g, '%22') + '")';
      ambEl.classList.add('is-on');
    }
    title.textContent = track.title;
    artist.textContent = track.artist + (track.album ? ' · ' + track.album : '');
    // 标签页标题跟随当前歌曲
    try { document.title = (track.title || '') + (track.artist ? ' - ' + track.artist : '') + ' · 绿音音乐 GreenTune'; } catch (e) {}
    // 预加载下一首封面, 切歌时封面秒出
    try {
      var _nq = P.queue && P.queue[P.index + 1];
      var _nt = _nq ? GT.getTrack(_nq) : null;
      if (_nt && _nt.art) { var _pre = new Image(); _pre.decoding = 'async'; _pre.src = _nt.art; }
    } catch (e) {}
    $('#likeBtn').classList.toggle('is-liked', P.isLiked(track.id));
    $('#lyricTitle').textContent = track.title;
    $('#lyricArtist').textContent = track.artist;
    lyricState.timeline = null;
    lyricState.autoOff = 0;
    lyricState.manualOff = state.lyrOff[track.id] || 0;
    lyricState.offset = lyricState.manualOff;
    lyricState.curLine = -1;
    lyricState.curWord = -1;
    $('#alignInfo').textContent = '';
    $('#lyrOffVal').textContent = lyricState.manualOff
      ? (lyricState.manualOff > 0 ? '+' : '') + lyricState.manualOff.toFixed(1) + 's' : '';
    P.setSongOffset(lyricState.offset);
    $('#waveNote').hidden = !track.preview;
    applyCoverTheme(track);
    renderImmersive(track);
    loadLyrics(track);
    pushHistory(track);
    // 后端在线: 每首开始播放时上报 (playReport 方法可能不存在, 加 typeof 保护)
    if (A && A.online && typeof A.playReport === 'function') {
      var sid = serverSongId(track);
      if (sid != null) A.playReport(sid, 0, false).catch(function () {});
    }
    highlightCurrent();
    updateMediaSession(track);
    savePlayback();
  }

  function pushHistory(track) {
    state.history = state.history.filter(function (h) { return h.id !== track.id; });
    state.history.unshift({ id: track.id, title: track.title, artist: track.artist, art: track.art, at: Date.now() });
    state.history = state.history.slice(0, 40);
    store.set('history', state.history);
    renderHistory();
    try { arRecordPlay(track); } catch (e) {}
  }

  var serverHists = null;   // 后端播放记录缓存 (null=未拉取)
  var histFetching = false;

  function renderHistory() {
    var el = $('#historyList');
    if (!el) return;
    // 后端在线且已登录: 先拉服务器记录再合并渲染(本轮跳过, 数据到达后重渲)
    if (A && A.online && apiLoggedIn() && !histFetching) {
      histFetching = true;
      A.history().then(function (rows) { serverHists = rows || []; })
        .catch(function () { serverHists = []; })
        .then(function () { histFetching = false; renderHistory(); });
      return;
    }
    var list = state.history.slice(0, 20);
    var seen = Object.create(null);
    list.forEach(function (h) { seen[h.id] = 1; });
    (serverHists || []).forEach(function (r) {
      var id = 'sv_' + r.song_id;
      if (seen[id]) return;
      seen[id] = 1;
      if (!registry[id]) {
        registerTrack({
          id: id, source: 'server', title: r.song_name || '', artist: '', album: '',
          duration: r.duration || 0, art: r.cover || '', src: '', preview: false
        });
      }
      list.push({ id: id, title: r.song_name || '', artist: '后端播放记录', art: r.cover || '' });
    });
    if (!list.length) { el.innerHTML = '<p class="empty">还没有播放记录</p>'; return; }
    el.innerHTML = '';
    list.slice(0, 20).forEach(function (h) {
      var row = document.createElement('div');
      row.className = 'hrow';
      row.innerHTML =
        '<div class="cover hrow__cover">' + (h.art ? '<img class="cover__img" src="' + h.art + '" loading="lazy" decoding="async" alt="专辑封面">' : '') + '</div>' +
        '<div class="hrow__meta"><p class="hrow__title"></p><p class="hrow__artist"></p></div>';
      row.querySelector('.hrow__title').textContent = h.title;
      row.querySelector('.hrow__artist').textContent = h.artist;
      row.addEventListener('click', function () {
        if (!registry[h.id]) {
          // 历史里的曲目可能不在当前列表中，直接按 id 播放
          registry[h.id] = {
            id: h.id, title: h.title, artist: h.artist, art: h.art, album: '',
            genre: '', duration: 0, src: '', preview: false, c1: '#31c27c', c2: '#0d6b47'
          };
        }
        playTrack(h.id);
      });
      el.appendChild(row);
    });
  }

  /* ============ 播放队列抽屉 ============ */

  function renderQueue() {
    var ul = $('#drawerList');
    var shown = 0;
    ul.innerHTML = '';
    P.queue.forEach(function (id) {
      var t = GT.getTrack(id);
      if (!t) return;
      shown += 1;
      var li = document.createElement('li');
      li.className = 'drow';
      li.setAttribute('data-id', id);
      li.innerHTML =
        '<div class="cover drow__cover">' + (t.art ? '<img class="cover__img" src="' + t.art + '" loading="lazy" decoding="async" alt="专辑封面">' : '') + '<span class="drow__eq">' + rowEqHTML() + '</span></div>' +
        '<div class="drow__meta"><p class="drow__name"></p><p class="drow__artist"></p></div>' +
        '<span class="drow__dur">' + fmtTime(t.duration) + '</span>' +
        '<button class="drow__del" aria-label="移除">' + icon('x') + '</button>';
      li.querySelector('.drow__name').textContent = t.title;
      li.querySelector('.drow__artist').textContent = t.artist;
      li.querySelector('.drow__del').addEventListener('click', function (e) {
        e.stopPropagation();
        P.removeFromQueue(id);
      });
      li.addEventListener('click', function () { P.load(P.queue.indexOf(id), true); });
      ul.appendChild(li);
    });
    if (!shown) {
      ul.innerHTML = '<li class="drawer__empty">播放队列还是空的，去选一首喜欢的歌吧。</li>';
    }
    $('#queueCount').textContent = P.queue.length;
    var drawerCount = $('#drawerCount');
    if (drawerCount) drawerCount.textContent = P.queue.length;
    highlightCurrent();
  }

  function openDrawer() {
    $('#drawer').classList.add('is-open');
    $('#drawer').setAttribute('aria-hidden', 'false');
    $('#scrim').hidden = false;
    // 自动把当前播放行滚到列表中间
    var ul = $('#drawerList');
    var cur = ul ? ul.querySelector('.drow.is-playing') : null;
    if (ul && cur) {
      ul.scrollTop = Math.max(0, cur.offsetTop - ul.clientHeight / 2 + cur.clientHeight / 2);
    }
  }
  function closeDrawer() {
    $('#drawer').classList.remove('is-open');
    $('#drawer').setAttribute('aria-hidden', 'true');
    $('#scrim').hidden = true;
  }

  /* ============ 标签页 ============ */

  function setTabs() {
    $$('.tab').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === state.tab);
    });
  }

  /* ============ 收藏 ============ */

  var serverFavs = null;    // 后端收藏缓存 (null=未拉取)
  var favFetching = false;

  function renderFavorites() {
    var el = $('#favList');
    if (!el) return;
    // 后端在线且已登录: 先拉服务器收藏再合并渲染
    if (A && A.online && apiLoggedIn() && !favFetching) {
      favFetching = true;
      A.favorites().then(function (rows) { serverFavs = rows || []; })
        .catch(function () { serverFavs = []; })
        .then(function () { favFetching = false; renderFavorites(); });
      return;
    }
    var rows = [];
    Object.keys(P.liked).forEach(function (id) {
      var t = GT.getTrack(id);
      if (t) rows.push({ id: id, title: t.title, artist: t.artist, art: t.art });
    });
    (serverFavs || []).forEach(function (r) {
      var id = 'sv_' + r.id;
      if (P.liked[id]) return; // 与本地收藏去重
      var t = registerTrack({
        id: id, source: 'server', title: r.name || '', artist: r.sub_title || '', album: '',
        duration: r.duration || 0, art: r.cover || '', artLarge: r.cover || '',
        src: '', preview: false, plays: r.play_count || 0, likes: r.like_count || 0
      });
      rows.push({ id: id, title: t.title, artist: t.artist, art: t.art });
    });
    if (!rows.length) { el.innerHTML = '<p class="empty">还没有收藏的歌曲</p>'; return; }
    el.innerHTML = '';
    rows.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'hrow';
      row.innerHTML =
        '<div class="cover hrow__cover">' + (item.art ? '<img class="cover__img" src="' + item.art + '" loading="lazy" decoding="async" alt="专辑封面">' : '') + '</div>' +
        '<div class="hrow__meta"><p class="hrow__title"></p><p class="hrow__artist"></p></div>';
      row.querySelector('.hrow__title').textContent = item.title;
      row.querySelector('.hrow__artist').textContent = item.artist || '后端收藏';
      row.addEventListener('click', function () { playTrack(item.id); });
      el.appendChild(row);
    });
  }

  /* ============ Media Session ============ */

  function updateMediaSession(track) {
    if (!('mediaSession' in navigator) || !track) return;
    try {
      var art = track.artLarge || track.art || '';
      if (window.MediaMetadata) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title || '',
          artist: track.artist || '',
          album: track.album || '绿音音乐',
          artwork: art ? [{ src: art, sizes: '600x600', type: 'image/jpeg' }] : []
        });
      }
      navigator.mediaSession.setActionHandler('play', function () { P.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { P.pause(); });
      navigator.mediaSession.setActionHandler('previoustrack', function () { P.prev(); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { P.next(true); });
      navigator.mediaSession.setActionHandler('seekbackward', function () { if (P.seekBy) P.seekBy(-10); });
      navigator.mediaSession.setActionHandler('seekforward', function () { if (P.seekBy) P.seekBy(10); });
    } catch (e) { /* 忽略 */ }
  }

  var _msPosAt = 0;
  function updateMediaPosition(cur, dur) {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    var now = Date.now();
    if (now - _msPosAt < 1000) return;
    _msPosAt = now;
    try {
      if (dur > 0 && isFinite(dur)) {
        navigator.mediaSession.setPositionState({
          duration: dur,
          position: Math.max(0, Math.min(dur, cur || 0)),
          playbackRate: P.rate || 1
        });
      }
    } catch (e) {}
  }

  /* ============ 轻提示 ============ */

  function toast(msg) {
    var box = $('#toasts');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = brandText(msg);
    box.appendChild(el);
    setTimeout(function () { el.classList.add('is-out'); }, 2400);
    setTimeout(function () { if (el.parentNode) el.remove(); }, 2800);
  }

  /* ============ 封面取色动态主题 ============ */

  function applyCoverTheme(track) {
    var player = $('#player'), panel = $('#lyricPanel');
    function setVars(a, b) {
      [player, panel].forEach(function (el) {
        if (el) { el.style.setProperty('--pa', a); el.style.setProperty('--pb', b); }
      });
    }
    setVars((track && track.c1) || '#31c27c', (track && track.c2) || '#0d6b47');
    if (!track || !track.art) return;
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      try {
        var cv = document.createElement('canvas');
        cv.width = 40; cv.height = 40;
        var ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 40, 40);
        var d = ctx.getImageData(0, 0, 40, 40).data;
        var top = [0, 0, 0, 0], bot = [0, 0, 0, 0];
        for (var y = 0; y < 40; y++) {
          var acc = y < 20 ? top : bot;
          for (var x = 0; x < 40; x++) {
            var p = (y * 40 + x) * 4;
            acc[0] += d[p]; acc[1] += d[p + 1]; acc[2] += d[p + 2]; acc[3]++;
          }
        }
        function rgb(a, k) {
          return 'rgb(' + Math.round(a[0] / a[3] * k) + ',' +
            Math.round(a[1] / a[3] * k) + ',' + Math.round(a[2] / a[3] * k) + ')';
        }
        setVars(rgb(top, 0.85), rgb(bot, 0.7));
      } catch (e) { /* canvas 被跨源污染: 保持默认渐变 */ }
    };
    img.onerror = function () { /* 保持默认渐变 */ };
    img.src = track.art;
  }

  /* ============ 音频引擎（全站唯一 AnalyserNode：频谱条 + 粒子律动 + 舞台） ============ */
  // 旧模式下复用 GT.FX.ensureAudio() 的共享分析器；DIY 粒子模式下 fx.js early exit，
  // 这里自行 createMediaElementSource → analyser → destination（全站唯一，避免重复 source 抛错）。
  // 播放时 rAF 采样：低频(bass) + 节拍脉冲(beat) + 全频(energy) → window.__gtAudioEnergy；
  // 暂停 / 页面隐藏立即停循环，零开销。无分析器（跨域音频）时降级为合成心跳节拍。

  var viz = { ac: null, analyser: null, data: null, raf: 0, failed: false, eq: null, eqPreset: 'off' };
  var audioFx = { raf: 0, energy: 0, bass: 0, beat: 0, bassAvg: 0, playing: false, lastBeat: 0,
    beatSeq: 0,      // 节拍事件计数 (粒子层据此放出涟漪)
    bpmPeriod: 0.5,  // BPM 估计 → 节拍周期(秒), 涟漪按此速度扩散
    gaps: [],        // 最近 8 个节拍间隔(ms), 取中位数估 BPM
    hbOn: false };

  /* ============ 音效均衡器 (WebAudio BiquadFilter 三段) ============ */
  var EQ_PRESETS = {
    off: [0, 0, 0],
    pop: [3, 1.5, 2.5],
    rock: [4.5, -1, 3.5],
    bass: [7, 0.5, 1],
    vocal: [-1.5, 3.5, 2],
    live: [2, 0.5, 4.5]
  };
  var EQ_LABELS = { off: '音效', pop: '流行', rock: '摇滚', bass: '低音', vocal: '人声', live: '现场' };
  var EQ_ORDER = ['off', 'pop', 'rock', 'bass', 'vocal', 'live'];
  function applyEq(name) {
    var g = EQ_PRESETS[name] || EQ_PRESETS.off;
    viz.eqPreset = name;
    if (viz.eq) {
      try {
        viz.eq.bass.gain.value = g[0];
        viz.eq.mid.gain.value = g[1];
        viz.eq.treble.gain.value = g[2];
      } catch (e) {}
    }
  }

  function ensureAudioEngine() {
    if (viz.analyser) return viz;
    if (viz.failed) return null;
    var shared = (window.GT && GT.FX && typeof GT.FX.ensureAudio === 'function') ? GT.FX.ensureAudio() : null;
    if (shared && shared.analyser) {
      viz.ac = shared.ctx;
      viz.analyser = shared.analyser;
      viz.data = shared.data;
      window.__gtAudioEngine = viz;
      return viz;
    }
    var P = window.GT && window.GT.Player;
    var me = null;
    try { me = P && P.ws && typeof P.ws.getMediaElement === 'function' ? P.ws.getMediaElement() : null; } catch (e) { me = null; }
    if (!me) return null; // 播放器未就绪：下次再试
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { viz.failed = true; return null; }
    try {
      var ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      var src = ctx.createMediaElementSource(me);
      var an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.8;
      // 三段均衡: 低音 lowshelf → 中频 peaking → 高音 highshelf → 分析器 → 输出
      var eqBass = ctx.createBiquadFilter(); eqBass.type = 'lowshelf'; eqBass.frequency.value = 120;
      var eqMid = ctx.createBiquadFilter(); eqMid.type = 'peaking'; eqMid.frequency.value = 1000; eqMid.Q.value = 0.9;
      var eqTreble = ctx.createBiquadFilter(); eqTreble.type = 'highshelf'; eqTreble.frequency.value = 3200;
      src.connect(eqBass); eqBass.connect(eqMid); eqMid.connect(eqTreble); eqTreble.connect(an); an.connect(ctx.destination);
      viz.ac = ctx;
      viz.analyser = an;
      viz.data = new Uint8Array(an.frequencyBinCount);
      viz.eq = { bass: eqBass, mid: eqMid, treble: eqTreble };
      applyEq(viz.eqPreset || 'off');
      window.__gtAudioEngine = viz;
      return viz;
    } catch (e) { viz.failed = true; return null; }
  }

  function sampleEnergy() {
    var an = viz.analyser, d = viz.data;
    if (an && d) {
      an.getByteFrequencyData(d);
      var n = d.length, bn = Math.max(4, Math.floor(n * 0.16)), sum = 0, bsum = 0, i;
      for (i = 0; i < bn; i++) bsum += d[i];
      for (i = 0; i < n; i++) sum += d[i];
      var e = sum / (n * 255), b = bsum / (bn * 255);
      audioFx.energy += (e - audioFx.energy) * 0.22;
      audioFx.bass += (b - audioFx.bass) * 0.35;
      audioFx.bassAvg += (b - audioFx.bassAvg) * 0.03;
      // 节拍检测：低频突增超过滑动均值 → beat 脉冲（指数衰减）
      var now = performance.now();
      if (b > audioFx.bassAvg + 0.08 && b > 0.22 && now - audioFx.lastBeat > 140) {
        var gap = now - audioFx.lastBeat;
        audioFx.lastBeat = now;
        audioFx.beat = 1;
        audioFx.beatSeq++;
        // BPM 估计: 最近 8 个节拍间隔取中位数 → 周期(秒), 限幅 50~214 BPM, 平滑收敛
        if (gap > 140 && gap < 1300) {
          audioFx.gaps.push(gap);
          if (audioFx.gaps.length > 8) audioFx.gaps.shift();
          if (audioFx.gaps.length >= 4) {
            var sorted = audioFx.gaps.slice().sort(function (x, y) { return x - y; });
            var target = Math.max(0.28, Math.min(1.2, sorted[sorted.length >> 1] / 1000));
            audioFx.bpmPeriod += (target - audioFx.bpmPeriod) * 0.3;
          }
        }
      }
    } else if (audioFx.playing) {
      // 降级：合成 1.9Hz 心跳节拍，粒子仍有律动
      var t = performance.now() / 1000;
      var hb = Math.pow(Math.max(0, Math.sin(t * Math.PI * 1.9)), 6);
      audioFx.energy += (0.22 + hb * 0.5 - audioFx.energy) * 0.2;
      audioFx.bass += (hb - audioFx.bass) * 0.3;
      if (hb > audioFx.beat) audioFx.beat = hb;
      // 心跳上升沿 → 节拍事件 (周期固定 1/1.9s)
      if (hb > 0.8 && !audioFx.hbOn) { audioFx.hbOn = true; audioFx.beatSeq++; audioFx.bpmPeriod = 1 / 1.9; }
      else if (hb < 0.3) audioFx.hbOn = false;
    }
    audioFx.beat *= 0.9;
    window.__gtAudioEnergy = audioFx;

    // 第四批氛围三件套：能量/低频/节拍写入 :root CSS 变量，
    // 供封面光晕、旋转彩胶、沉浸歌词随动（不依赖 data-mode=concept；无 Analyser 时走合成心跳降级）
    try {
      var ambRs = document.documentElement.style;
      ambRs.setProperty('--amb-e', audioFx.energy.toFixed(3));
      ambRs.setProperty('--amb-b', audioFx.bass.toFixed(3));
      ambRs.setProperty('--amb-beat', audioFx.beat.toFixed(3));
    } catch (eAmb) { /* 样式变量失败不影响播放 */ }

    // 磁性播放键（每帧更新位移, 只在 concept 模式下启用）
    if (document.documentElement.getAttribute('data-mode') === 'concept' && audioFx.playing) {
      var hk = window.__gtMagnetAttach;
      if (hk) hk();
    }

    /* === 概念版：声波即是引力（零成本——复用单一 AnalyserNode） === */
    if (document.documentElement.getAttribute('data-mode') === 'concept') {
      var e = audioFx.energy, b = audioFx.bass, bt = audioFx.beat;
      var r = document.documentElement.style;
      // 吸积盘发光强度（静默时也保持基本可见 0.55 → 1.0）
      r.setProperty('--gt-accretion-alpha', (0.55 + e * 0.45).toFixed(3));
      // 引力半径 spread（50px → 140px）
      r.setProperty('--gt-accretion-spread', (50 + e * 90).toFixed(1) + 'px');
      // 吸积盘 blur（低音越重物质越聚焦 8px → 4px）
      r.setProperty('--gt-accretion-blur', (8 - b * 4).toFixed(1) + 'px');
      // 视界核心发光（低频越重视界越亮 25 → 55）
      r.setProperty('--gt-veil-glow', (25 + b * 30).toFixed(1) + 'px');
      // beat 脉冲缩放（0.98 → 1.15）
      r.setProperty('--gt-pulse-scale', (1 + bt * 0.15).toFixed(3));
      // 星云光晕漂移速度（越震撼漂移越快 30s → 15s）
      r.setProperty('--gt-nebula-duration', (30 - e * 15).toFixed(1) + 's');
      // 播放状态 class（给 mini cover 用）
      if (P && P.isPlaying()) document.documentElement.classList.add('gt-playing');
      else document.documentElement.classList.remove('gt-playing');
    } else {
      // classic 模式清理（防止残留变量意外影响）
      document.documentElement.classList.remove('gt-playing');
    }

    /* ===== 黑洞烟花爆喷（只在 concept + immersive 模式下运行） ===== */
    var F = window.__gtFireworks;
    if (F && document.documentElement.getAttribute('data-mode') === 'concept') {
      var imm = document.getElementById('immersive');
      var inImm = imm && !imm.hidden;
      if (inImm && audioFx.playing && !document.hidden && !document.documentElement.hasAttribute('data-perf')) {
        // 顶配版: 触发阈值降低 + 每爆点粒子数翻倍 + 高潮时持续密爆
        if (bt > 0.12 && e > 0.08 && F.particles.length < 260) {
          F.burst(Math.floor(22 + e * 38)); // 22~60 个粒子 / beat (顶配翻倍)
        }
        if (e > 0.4 && F.particles.length < 200) {
          // 高潮时持续冒粒子（更密）
          F.burst(6);
        }
        F.frame(e);
      } else {
        // 非 immersive / 暂停 / 隐藏 / 性能模式 → 淡出粒子
        if (F.particles.length) F.frame(0);
      }
    }
  }

  /* ===== 黑洞烟花爆喷系统（纯 Canvas 2D，零依赖） ===== */
  window.__gtFireworks = (function () {
    var F = {
      cv: null, ctx: null, particles: [],
      W: 0, H: 0, cx: 0, cy: 0,
      palette: ['#ffb347', '#ff7a59', '#b7a2ff', '#5fffd4', '#ffffff'],
      lastResize: 0,
      init: function () {
        if (this.cv) return;
        var imm = document.getElementById('immersive');
        if (!imm) return;
        var c = document.createElement('canvas');
        c.id = 'blackholeFireworks';
        c.setAttribute('aria-hidden', 'true');
        imm.appendChild(c);
        this.cv = c; this.ctx = c.getContext('2d');
        this.resize();
        var self = this;
        window.addEventListener('resize', function () { self.resize(); });
      },
      resize: function () {
        if (!this.cv) return;
        var r = this.cv.getBoundingClientRect();
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        this.W = r.width; this.H = r.height;
        this.cv.width = Math.round(this.W * dpr);
        this.cv.height = Math.round(this.H * dpr);
        this.cx = this.W / 2; this.cy = this.H / 2;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      },
      burst: function (n) {
        for (var i = 0; i < n; i++) {
          var ang = Math.random() * Math.PI * 2;
          var spd = 3 + Math.random() * 7;
          this.particles.push({
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            x: this.cx, y: this.cy,
            life: 1,
            decay: 0.004 + Math.random() * 0.008,
            size: 2 + Math.random() * 4,
            color: this.palette[Math.floor(Math.random() * this.palette.length)],
            glow: 24 + Math.random() * 30
          });
        }
        // 并发守卫（顶配版放宽到 260）
        if (this.particles.length > 260) this.particles.splice(0, this.particles.length - 260);
      },
      frame: function (energy) {
        var ctx = this.ctx;
        if (!ctx) return;
        // Fade trail（不用 clearRect，用黑色半透明遮罩）
        ctx.fillStyle = 'rgba(5, 7, 20, 0.22)';
        ctx.fillRect(0, 0, this.W, this.H);
        ctx.globalCompositeOperation = 'lighter'; // 叠加发光
        for (var i = this.particles.length - 1; i >= 0; i--) {
          var p = this.particles[i];
          p.x += p.vx; p.y += p.vy;
          p.vy += 0.02; // 微重力
          p.vx *= 0.99; p.vy *= 0.99; // 摩擦
          p.life -= p.decay;
          if (p.life <= 0) { this.particles.splice(i, 1); continue; }
          var a = Math.max(0, p.life);
          // 发光圆点
          ctx.shadowColor = p.color;
          ctx.shadowBlur = p.glow * a;
          ctx.fillStyle = p.color;
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.6 + a * 0.4), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
        // 播放状态：粒子能量增强时给中心加一层闪烁
        if (energy > 0.4) {
          ctx.fillStyle = 'rgba(255, 179, 71, ' + (energy * 0.08) + ')';
          ctx.beginPath();
          ctx.arc(this.cx, this.cy, 60 + energy * 40, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    // enter immersive 时触发 init（由外部 MutationObserver 或 showImmersive 调用）
    var _oldShow = window.showImmersive;
    window.addEventListener('click', function (e) {
      // 任何点击 enter immersive 后延迟 100ms init 烟花（确保 DOM 已挂载）
      if (e.target && (e.target.closest('.cover--mini') || e.target.closest('#nowCover') || e.target.closest('.immersive-btn'))) {
        setTimeout(function () {
          F.init(); F.resize();
          // 进入沉浸式立即爆三批粒子（顶配兜底 200 粒子，不等 beat）
          if (document.documentElement.getAttribute('data-mode') === 'concept') {
            F.burst(70); F.burst(70); F.burst(60);
          }
        }, 150);
      }
    }, true);
    return F;
  })();

  /* ===== 磁性播放键（超顶配版：范围 360px + pull 60px + 旋转 + 粒子拖尾） ===== */
  (function () {
    var mouseX = 0, mouseY = 0;
    var activated = false;
    document.addEventListener('mousemove', function (e) {
      mouseX = e.clientX; mouseY = e.clientY; activated = true;
    }, { passive: true });
    var _origSamplePost = window.__gtMagnetAttach;
    window.__gtMagnetAttach = function () {
      var els = document.querySelectorAll('[data-magnet]');
      els.forEach(function (el) {
        if (!activated) { el.style.transform = ''; el.style.boxShadow = ''; return; }
        var r = el.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dx = mouseX - cx, dy = mouseY - cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var range = 360; // 超顶配: 范围 240 → 360px
        if (dist < range) {
          var e = (window.__gtAudioEnergy || {}).energy || 0;
          var b = (window.__gtAudioEnergy || {}).bass || 0;
          var bt = (window.__gtAudioEnergy || {}).beat || 0;
          var pull = (1 - dist / range) * (20 + b * 30 + e * 15 + bt * 10); // 超顶配: pull 最大 75px
          var tx = (dx / dist) * pull;
          var ty = (dy / dist) * pull;
          var rot = (1 - dist / range) * bt * 15; // 超顶配: beat 时旋转
          el.style.transform = 'translate(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px) scale(' + (1.15 + b * 0.2 + e * 0.15).toFixed(3) + ') rotate(' + rot.toFixed(2) + 'deg)';
          // 超顶配: 三层发光（金+橙+红）
          var glow = 0.4 + pull / 30;
          el.style.boxShadow = '0 0 ' + (30 + pull * 3) + 'px rgba(255, 215, 0, ' + glow + '), 0 0 ' + (60 + pull * 4) + 'px rgba(255, 179, 71, ' + (glow * 0.7) + '), 0 0 ' + (100 + pull * 5) + 'px rgba(255, 122, 89, ' + (glow * 0.5) + ')';
        } else {
          el.style.transform = '';
          el.style.boxShadow = '';
        }
      });
    };
  })();

  /* ===== 高音星点爆发（高频 energy → 背景粒子生成速率） =====
   * 减法优化: 缓存结果 + 每 4 帧更新一次（AnalyserNode + 70% loop 每帧跑太重）
   */
  window.__gtHighFreq = (function () {
    var _cache = 0, _frame = 0, _freqData = null;
    return function () {
      // 分析器在 __gtAudioEngine (viz) 上, __gtAudioEnergy (audioFx) 只有能量/低频/节拍数值
      var eng = window.__gtAudioEngine;
      var an = eng && eng.analyser;
      if (!an) return 0;
      _frame++;
      if (_frame % 4 !== 0) return _cache; // 缓存命中，零开销
      if (document.hidden || document.documentElement.hasAttribute('data-perf')) return 0;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { _cache = 0; return 0; }
      try {
        if (!_freqData || _freqData.length !== an.frequencyBinCount) {
          _freqData = new Uint8Array(an.frequencyBinCount);
        }
        an.getByteFrequencyData(_freqData);
        // 高频段取 2kHz–8kHz (镲片/齿音区): bin 宽 = sampleRate / fftSize
        var sr = (eng.ac && eng.ac.sampleRate) || 48000;
        var binHz = sr / (an.fftSize || 256);
        var lo = Math.max(1, Math.round(2000 / binHz));
        var hiIdx = Math.min(_freqData.length, Math.round(8000 / binHz));
        if (hiIdx <= lo) { _cache = 0; return 0; }
        var sum = 0;
        for (var i = lo; i < hiIdx; i++) sum += _freqData[i];
        _cache = Math.min(1, (sum / (hiIdx - lo) / 255) * 2.2);
      } catch (e) { _cache = 0; }
      return _cache;
    };
  })();

  /* ===== 3D 歌词时间晶体（Three.js, 进沉浸式创建 / 退出 dispose） ===== */
  window.__gtLyricCrystal = (function () {
    var C = {
      renderer: null, scene: null, camera: null, points: null,
      raf: 0, disposed: true, lyricObs: null, curIdx: -1, paletteIdx: 0,
      palette: [
        new THREE.Color('#ffb347'), // 吸积盘金
        new THREE.Color('#ff7a59'), // 等离子红
        new THREE.Color('#b7a2ff'), // 星云紫
        new THREE.Color('#5fffd4'), // 引力绿
        new THREE.Color('#ffffff')  // 亮白
      ]
    };
    function buildGeom(n) {
      var geo = new THREE.BufferGeometry();
      var pos = new Float32Array(n * 3);
      var col = new Float32Array(n * 3);
      var off = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        // 双螺旋环形分布（时间晶体的螺旋感）
        var ang = (i / n) * Math.PI * 20;     // 10 圈螺旋
        var ringR = 2.8 + Math.sin(i * 0.3) * 0.6; // 起伏环半径
        var y = ((i / n) - 0.5) * 3.6;        // 上下分布
        pos[i * 3] = Math.cos(ang) * ringR;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = Math.sin(ang) * ringR;
        // 默认金色，后续歌词 change 时切换
        col[i * 3] = 1.0; col[i * 3 + 1] = 0.70; col[i * 3 + 2] = 0.28;
        off[i] = Math.random() * Math.PI * 2;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(off, 1));
      return geo;
    }
    function colorByIndex(idx) {
      var p = C.palette[idx % C.palette.length];
      var arr = C.points.geometry.attributes.color.array;
      for (var i = 0; i < arr.length; i += 3) {
        var s = 0.55 + Math.random() * 0.45;
        arr[i] = p.r * s; arr[i + 1] = p.g * s; arr[i + 2] = p.b * s;
      }
      C.points.geometry.attributes.color.needsUpdate = true;
    }
    C.init = function () {
      if (C.renderer) return;
      var imm = document.getElementById('immersive');
      if (!imm || !window.THREE) return;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var w = imm.clientWidth, h = imm.clientHeight;

      // Scene / Camera
      C.scene = new THREE.Scene();
      C.camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 100);
      C.camera.position.set(0, 0, 7);

      // Renderer
      C.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      C.renderer.setPixelRatio(dpr);
      C.renderer.setSize(w, h, false);
      C.renderer.setClearColor(0x000000, 0);
      var el = C.renderer.domElement;
      el.id = 'lyricCrystal';
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:4;mix-blend-mode:screen;';
      imm.appendChild(el);

      // Points (512 粒子双螺旋时间晶体 —— 顶配翻倍)
      var n = 512;
      var mat = new THREE.PointsMaterial({
        size: 0.14, vertexColors: true, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
      });
      C.points = new THREE.Points(buildGeom(n), mat);
      C.scene.add(C.points);

      // Resize
      var ro = new ResizeObserver(function () {
        if (!C.renderer) return;
        var w2 = imm.clientWidth, h2 = imm.clientHeight;
        C.renderer.setSize(w2, h2, false);
        C.camera.aspect = w2 / h2; C.camera.updateProjectionMatrix();
      });
      ro.observe(imm);

      // 歌词 change 监听（is-current class 切换 → 换色 + 脉冲）
      C.lyricObs = new MutationObserver(function () {
        var cur = document.querySelector('.lyric__line.is-current');
        if (!cur) return;
        var idx = +(cur.getAttribute('data-i') || '0');
        if (idx !== C.curIdx) {
          C.curIdx = idx;
          C.paletteIdx = idx;
          colorByIndex(idx);
        }
      });
      setTimeout(function () {
        C.lyricObs.observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
      }, 200);

      C.disposed = false;
      C._startLoop();
    };
    C._startLoop = function () {
      function tick() {
        if (C.disposed || !C.renderer) return;
        C.raf = requestAnimationFrame(tick);
        if (document.hidden) return;
        // 能量驱动呼吸 + 旋转
        var ae = window.__gtAudioEnergy || {};
        var e = ae.energy || 0, b = ae.bass || 0;
        var t = performance.now() / 1000;
        C.points.rotation.y = t * (0.35 + b * 1.4);        // 顶配: 旋转速度翻倍
        C.points.rotation.x = Math.sin(t * 0.7) * 0.3;
        var scale = 0.95 + e * 0.5 + b * 0.35;             // 顶配: 呼吸幅度更大
        C.points.scale.setScalar(scale);
        if (C.renderer) C.renderer.render(C.scene, C.camera);
      }
      tick();
    };
    C.dispose = function () {
      C.disposed = true;
      if (C.raf) { cancelAnimationFrame(C.raf); C.raf = 0; }
      if (C.lyricObs) { C.lyricObs.disconnect(); C.lyricObs = null; }
      if (C.points) { C.points.geometry.dispose(); C.points.material.dispose(); C.points = null; }
      if (C.renderer) {
        C.renderer.dispose();
        if (C.renderer.domElement && C.renderer.domElement.parentNode) {
          C.renderer.domElement.parentNode.removeChild(C.renderer.domElement);
        }
        C.renderer = null;
      }
      C.scene = null; C.camera = null;
    };
    return C;
  })();

  // 进沉浸式自动 init 时间晶体
  document.addEventListener('click', function (e) {
    var tgt = e.target;
    if (tgt && (tgt.closest('.cover--mini') || tgt.closest('#nowCover') || tgt.closest('.immersive-btn'))) {
      setTimeout(function () {
        var M = window.__gtLyricCrystal;
        if (M && document.documentElement.getAttribute('data-mode') === 'concept') M.init();
      }, 180);
    }
    if (tgt && tgt.closest('.immersive-close, .close-immersive')) {
      var M2 = window.__gtLyricCrystal;
      if (M2) M2.dispose();
    }
  }, true);

  function startEnergyLoop() {
    if (audioFx.raf) return;
    audioFx.playing = true;
    var step = function () {
      if (!audioFx.playing || document.hidden) { audioFx.raf = 0; return; }
      sampleEnergy();
      audioFx.raf = requestAnimationFrame(step);
    };
    audioFx.raf = requestAnimationFrame(step);
  }

  function stopEnergyLoop() {
    audioFx.playing = false;
    if (audioFx.raf) cancelAnimationFrame(audioFx.raf);
    audioFx.raf = 0;
    audioFx.energy = 0; audioFx.bass = 0; audioFx.beat = 0; audioFx.bassAvg = 0;
    audioFx.gaps.length = 0; audioFx.hbOn = false; // 换歌/暂停后重新估 BPM
    window.__gtAudioEnergy = audioFx;
    try {
      var ambRs0 = document.documentElement.style;
      ambRs0.setProperty('--amb-e', '0'); ambRs0.setProperty('--amb-b', '0'); ambRs0.setProperty('--amb-beat', '0');
    } catch (eAmb0) {}
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && audioFx.playing && !audioFx.raf) startEnergyLoop();
  });

  function initViz() {
    if (viz.analyser) return;
    ensureAudioEngine();
  }

  // 供外部模块 (粒子面板的 Vissonance 可视化 / 歌词增强) 复用同一音频引擎
  window.GT = window.GT || {};
  window.GT.Audio = {
    ensure: ensureAudioEngine,
    energy: function () { return audioFx; },
    resume: function () {
      if (viz.ac && viz.ac.state === 'suspended') viz.ac.resume().catch(function () {});
    },
    setEq: function (name) { applyEq(name); try { ensureAudioEngine(); applyEq(name); } catch (e) {} },
    eq: function () { return viz.eqPreset || 'off'; }
  };

  var vizColorCache = { t: 0, v: '#4f9dff' };
  function vizColor(cv) {
    var now = Date.now();
    var insideImm = !!(cv && cv.closest && cv.closest('.immersive'));
    if (insideImm) {
      if (vizColorCache.immV && now - (vizColorCache.immT || 0) < 1500) return vizColorCache.immV;
    } else if (vizColorCache.v && now - vizColorCache.t < 1500) {
      return vizColorCache.v;
    }
    var col = '';
    try {
      // 第四批：先取 canvas 自身/祖先的 --amb-spectrum（沉浸深底与浅色面板可分别配色）
      if (cv) col = (getComputedStyle(cv).getPropertyValue('--amb-spectrum') || '').trim();
      if (!col) {
        col = (getComputedStyle(document.documentElement).getPropertyValue('--amb-spectrum') || '').trim()
          || (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '').trim();
      }
    } catch (e) { /* 保持默认蓝色系 */ }
    if (insideImm) {
      vizColorCache.immT = now;
      if (col) vizColorCache.immV = col;
      return vizColorCache.immV || '#aecbff';
    }
    vizColorCache.t = now;
    if (col) vizColorCache.v = col;
    return vizColorCache.v || '#5f8dff';
  }

  function drawBars(cv, mirror) {
    if (!cv || !cv.clientWidth || !cv.clientHeight) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var hasAnalyser = !!(viz.analyser && viz.data);
    if (hasAnalyser) viz.analyser.getByteFrequencyData(viz.data);
    var col = vizColor(cv);
    var n = mirror ? 56 : 44, bw = w / n;
    var nowMs = Date.now();
    var fx = window.__gtAudioEnergy || null;
    for (var i = 0; i < n; i++) {
      var v;
      if (hasAnalyser) {
        v = viz.data[Math.floor(i * viz.data.length / n / 1.6)] / 255;
      } else {
        // 第四批降级：Analyser 不可用时用能量环驱动合成波浪，频谱位永不空白
        var wave = 0.5 + 0.5 * Math.sin(nowMs / 420 + i * (mirror ? 0.42 : 0.55));
        v = Math.max(0.06, wave * (fx && fx.energy ? 0.22 + fx.energy * 0.9 : 0.3));
      }
      var bh = Math.max(2, v * h * 0.94);
      ctx.fillStyle = col;
      ctx.globalAlpha = Math.min(1, 0.22 + v * 0.75);
      var x = i * bw + bw * 0.2, barW = bw * 0.6;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, h - bh, barW, bh, 3);
      else ctx.rect(x, h - bh, barW, bh);
      ctx.fill();
      if (mirror) { // 镜像辉光条
        ctx.globalAlpha = Math.min(1, v * 0.18);
        ctx.fillRect(x, 0, barW, h - bh);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawSpectrum() {
    drawBars($('#spectrum'), false);
    if (!$('#immersive').hidden) drawBars($('#immSpectrum'), true);
  }

  function startVizLoop() {
    if (viz.raf) return;
    if (!viz.analyser) initViz();
    // 第四批：即使 Analyser 建不起来也保留循环（drawBars 内置合成波浪降级）
    var step = function () {
      var panelOpen = !$('#lyricPanel').hidden;
      var immOpen = !$('#immersive').hidden;
      if (!panelOpen && !immOpen) { viz.raf = 0; return; }
      drawSpectrum();
      viz.raf = requestAnimationFrame(step);
    };
    viz.raf = requestAnimationFrame(step);
  }

  /* ============ 歌词双渲染根（面板 + 沉浸模式） ============ */

  function lyricRoots() { return $$('[data-lyricroot]'); }

  function setLyricHTML(html) {
    lyricRoots().forEach(function (el) { el.innerHTML = html; });
  }

  /* ============ 沉浸式播放器（QQ音乐风格：入场/退场动画 + 封面缩放） ============ */

  /* 沉浸页自动隐藏控制 UI: 3.5s 无操作淡出, 移动鼠标/触摸/按键恢复 */
  var immIdleTimer = 0;
  function clearImmIdle() {
    if (immIdleTimer) { clearTimeout(immIdleTimer); immIdleTimer = 0; }
  }
  function showImmersiveUI() {
    document.body.classList.remove('imm-idle');
    clearImmIdle();
    var el = $('#immersive');
    if (!el || el.hidden) return;
    // 手机/触屏设备常显控制栏, 避免触摸/暂停时控件忽隐忽现
    var coarse = false;
    try {
      coarse = window.innerWidth <= 768 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) {}
    if (coarse) return;
    immIdleTimer = setTimeout(function () {
      immIdleTimer = 0;
      var im = $('#immersive');
      if (!im || im.hidden) return;
      if (document.body.classList.contains('is-paused')) return; // 暂停时保留控件
      document.body.classList.add('imm-idle');
    }, 3500);
  }

  function openImmersive() {
    var el = $('#immersive');
    // 清掉旧动画类，强制 reflow
    el.classList.remove('imm-leave');
    void el.offsetWidth;
    // 复位可能被旧版 scrollIntoView 带偏的外层滚动，保证唱片/按钮在首屏
    el.scrollTop = 0;
    var grid = el.querySelector('.immersive__grid');
    if (grid) grid.scrollTop = 0;
    el.hidden = false;
    el.classList.add('imm-enter');
    document.body.classList.add('imm-open');
    document.documentElement.classList.add('imm-open');
    renderImmersive(P.currentTrack());
    if (window.GT && GT.Stage) { GT.Stage.setPlaying(P.ws.isPlaying()); GT.Stage.sync(); }
    if (P.ws.isPlaying()) { initViz(); startVizLoop(); }
    // 粒子切换交给 index.html 的 onViewChange (自定义配置优先); 这里不再强制覆盖 wave,
    // 否则每次打开沉浸页都会重建几何体/覆盖用户 DIY 参数, 造成闪频
    showImmersiveUI();
    // 第四批：沉浸打开瞬间立即把当前歌词行居中（容器由 hidden 恢复，双 rAF 等布局完成）
    try {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        var immRoot = $('#immLyrics');
        var immCur = immRoot && immRoot.querySelector('.lyric__line.is-current');
        if (immCur) scrollLyricLineInRoot(immRoot, immCur);
      }); });
    } catch (eImmScroll) { /* 定位失败不阻塞沉浸页 */ }
  }
  function closeImmersive() {
    var el = $('#immersive');
    clearImmIdle();
    document.body.classList.remove('imm-idle');
    el.classList.remove('imm-enter');
    el.classList.add('imm-leave');
    // 粒子恢复由 onViewChange 在 hidden 变化时处理 (自定义配置优先), 避免这里反复重建造成闪频
    setTimeout(function () {
      el.hidden = true;
      el.classList.remove('imm-leave');
      document.body.classList.remove('imm-open');
      document.documentElement.classList.remove('imm-open');
      if (window.GT && GT.Stage) GT.Stage.sync();
    }, 380);
  }

  function renderImmersive(track) {
    if (!track) return;
    $('#immTitle').textContent = track.title;
    $('#immArtist').textContent = track.artist + (track.album ? ' · ' + track.album : '');
    var tags = [track.genre, track.year,
      track.source === 'audius' ? '完整版' : (track.source === 'local' ? '绿音原创' : '完整音源'),
      state.vip ? 'VIP' : ''].filter(Boolean);
    $('#immMeta').innerHTML = tags.map(function (x) {
      return '<span class="imm-tag">' + escapeHTML(String(x)) + '</span>';
    }).join('');
    // 第四批：art 为空也必须给值（空 src 不保证触发 error，alt「专辑封面」会直接穿在黑胶中心）
    var immFallback = coverFor(track.id || track.title, track.title);
    var immImg = $('#immCoverImg');
    if (immImg) {
      immImg.onerror = function () { this.onerror = null; try { if (this.src !== immFallback) this.src = immFallback; } catch (e) {} };
      immImg.src = track.artLarge || track.art || immFallback;
    }
    // 沉浸氛围底永远有图：大图优先，缺省用站内生成封面做模糊背景，杜绝纯黑
    $('#immBg').style.backgroundImage = 'url("' + String(track.artLarge || track.art || immFallback).replace(/"/g, '%22') + '")';
    $('#immLike').classList.toggle('is-liked', P.isLiked(track.id));
  }

  /* ============ 搜索面板: 历史 / 热门 / 类型 ============ */

  var HOT_WORDS = ['周杰伦', 'Taylor Swift', '久石让', 'Ed Sheeran', '轻音乐', '五月天', '电子', '邓紫棋'];
  var searchSuggestIndex = -1;
  var suppressSearchPanelOnce = false;

  function getLocalSearchSuggestions(kw) {
    kw = String(kw || '').trim().toLowerCase();
    if (!kw) return [];
    var out = [];
    var seen = {};
    function push(value, kind, id) {
      value = String(value || '').trim();
      var key = value.toLowerCase();
      if (!value || seen[key] || key.indexOf(kw) === -1) return;
      seen[key] = true;
      out.push({ value: value, kind: kind, id: id || '' });
    }
    (state.searchHistory || []).forEach(function (h) { push(h, '历史搜索'); });
    var pool = [];
    try {
      pool = Object.keys(registry || {}).map(function (id) { return registry[id]; }).filter(Boolean);
    } catch (e) {
      pool = state.tracks || [];
    }
    pool.forEach(function (t) {
      push(t.title, '歌曲', t.id);
      if (out.length < 8) push(t.artist, '歌手', '');
      if (out.length < 8) push(t.album, '专辑', '');
    });
    return out.slice(0, 8);
  }

  function clearSearchSuggest() {
    searchSuggestIndex = -1;
    var panel = $('#searchPanel');
    var box = $('#spSuggest');
    if (panel) panel.classList.remove('is-suggesting');
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }

  function renderSearchSuggest(kw) {
    var panel = $('#searchPanel');
    var box = $('#spSuggest');
    if (!panel || !box) return;
    var items = getLocalSearchSuggestions(kw);
    searchSuggestIndex = -1;
    panel.classList.add('is-suggesting');
    if (!items.length) {
      box.hidden = false;
      box.innerHTML = '<p class="sp-label">快速建议</p><p class="sp-suggest__empty">本地暂无前缀匹配，按 Enter 搜索更多在线结果</p>';
      return;
    }
    box.hidden = false;
    box.innerHTML = '<p class="sp-label">快速建议</p><div class="sp-suggest__list">' +
      items.map(function (it, i) {
        return '<button class="sp-suggest__item" type="button" data-index="' + i + '" data-value="' + escapeHTML(it.value) + '">' +
          '<span class="sp-suggest__kind">' + escapeHTML(it.kind) + '</span>' +
          '<span class="sp-suggest__text"></span></button>';
      }).join('') + '</div>';
    $$('#spSuggest .sp-suggest__text').forEach(function (el, i) { el.textContent = items[i].value; });
    $$('#spSuggest .sp-suggest__item').forEach(function (btn) {
      btn.addEventListener('click', function () { applySearchSuggestion(btn.getAttribute('data-value')); });
    });
  }

  function applySearchSuggestion(value) {
    // v20261221e：联想词直接进入聚合搜索归纳页（保留输入同步与面板关闭）
    var inp = $('#searchInput');
    if (inp) inp.value = value;
    suppressSearchPanelOnce = true;
    svNavigate(value, 'all');
  }

  function updateSearchSuggestActive(nextIndex) {
    var items = $$('#spSuggest .sp-suggest__item');
    if (!items.length) return;
    searchSuggestIndex = (nextIndex + items.length) % items.length;
    items.forEach(function (el, i) { el.classList.toggle('is-active', i === searchSuggestIndex); });
  }

  function renderSearchPanel() {
    var h = state.searchHistory || [];
    $('#spHistory').innerHTML = h.length ?
      '<p class="sp-label">搜索历史<button class="sp-clear" id="spClearHist" type="button">清空</button></p>' +
      '<div class="sp-chips">' + h.map(function (x) {
        return '<button class="sp-chip" type="button">' + escapeHTML(x) + '</button>';
      }).join('') + '</div>' : '';
    var ch = $('#spClearHist');
    if (ch) ch.addEventListener('click', function (e) {
      e.stopPropagation();
      state.searchHistory = [];
      store.set('searchHistory', []);
      renderSearchPanel();
    });
    $('#spHot').innerHTML =
      '<p class="sp-label">热门搜索</p><div class="sp-chips">' + HOT_WORDS.map(function (x) {
        return '<button class="sp-chip" type="button">' + x + '</button>';
      }).join('') + '</div>';
  }

  function pushSearchHistory(kw) {
    if (!kw) return;
    state.searchHistory = [kw].concat((state.searchHistory || []).filter(function (x) { return x !== kw; })).slice(0, 10);
    store.set('searchHistory', state.searchHistory);
  }

  function bindPanelChips() {
    $$('#searchPanel .sp-chip').forEach(function (c) {
      c.addEventListener('click', function () {
        suppressSearchPanelOnce = true;
        // v20261221e：历史/热词直接进入聚合搜索归纳页
        svNavigate(c.textContent, 'all');
      });
    });
  }

  /* 按类型执行搜索: song=双源单曲 / artist=歌手 / album=专辑 */
  function runSearchByType(kw, type) {
    showSkeleton($('#trackList'), 6);
    if (type === 'artist') {
      return S.itunesArtistSearch(kw, 24).then(function (list) {
        renderArtistResults(list);
        pushSearchHistory(kw);
      });
    }
    if (type === 'album') {
      return S.itunesAlbumSearch(kw, 24).then(function (list) {
        renderAlbumResults(list);
        pushSearchHistory(kw);
      });
    }
    var neReq = (A && A.online && Online) ? Online.search(kw, 12).then(function (r) {
      return (r && r.songs) || [];
    }).catch(function () { return []; }) : Promise.resolve([]);
    var kgReq = (A && A.online && Online) ? Online.kugouSearch(kw, 16).then(function (r) {
      return (r && r.list) || [];
    }).catch(function () { return []; }) : Promise.resolve([]);
    return Promise.all([
      neReq,
      kgReq,
      S.audiusTracks(kw, 15).catch(function () { return []; }),
      S.itunesSearch(kw, 15).catch(function () { return []; })
    ]).then(function (rs) {
      var neTracks = rs[0].map(function (s) { return Online.toTrack(s); }).filter(Boolean);
      var kgTracks = rs[1].map(function (s) { return Online.kugouToTrack(s); }).filter(Boolean);
      // 后端源优先, 不足时 iTunes/Audius 补; iTunes 有 preview 标记, Audius 全曲
      var backendTracks = rankTracksByKeyword(mergeUniqueTracks(neTracks, kgTracks), kw);
      var corsTracks = rs[2].concat(rs[3]);
      var merged = backendTracks.concat(corsTracks);
      merged.forEach(registerTrack);
      state.tracks = merged.map(function (t) { return registry[t.id]; }).filter(Boolean);
      renderTracks();
      renderRank();
      pushSearchHistory(kw);
      if (!merged.length) toast('没有找到与“' + kw + '”匹配的歌曲');
      else {
        var A = GT.Api;
        var backendHint = (A && !A.online && !neTracks.length && !kgTracks.length) ? '（后端离线，仅本地曲库）' : '';
        toast('搜索结果：' + (neTracks.length ? '热歌 ' + neTracks.length + ' · ' : '') +
          (kgTracks.length ? '高品质 ' + kgTracks.length + ' · ' : '') +
          '开放 ' + rs[2].length + ' · 本地 ' + rs[3].length + backendHint);
      }
    });
  }

  function renderArtistResults(list) {
    var listEl = $('#trackList');
    if (!list.length) { listEl.innerHTML = '<p class="empty">没有找到相关歌手。</p>'; return; }
    listEl.innerHTML = '<div class="group-head">歌手</div>';
    var row = document.createElement('div');
    row.className = 'album-row album-row--artist';
    list.forEach(function (a) {
      var g = gradientFor(hash(a.id));
      var el = document.createElement('button');
      el.className = 'acard';
      el.type = 'button';
      el.innerHTML = '<div class="acard__art acard__art--round">' +
        (a.art ? '<img loading="lazy" decoding="async" src="' + a.art + '" alt="艺人头像">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">' + escapeHTML(a.genre || '歌手') + '</p>';
      el.querySelector('.acard__name').textContent = brandText(a.name);
      el.addEventListener('click', function () {
        openArtist({ id: a.id, artist: a.name, artistId: a.artistId, art: a.art,
          artLarge: a.art, source: 'itunes', c1: g[0], c2: g[1] });
      });
      row.appendChild(el);
    });
    listEl.appendChild(row);
  }

  function renderAlbumResults(list) {
    var listEl = $('#trackList');
    if (!list.length) { listEl.innerHTML = '<p class="empty">没有找到相关专辑。</p>'; return; }
    listEl.innerHTML = '<div class="group-head">专辑</div>';
    var row = document.createElement('div');
    row.className = 'album-row';
    list.forEach(function (c) {
      var el = document.createElement('button');
      el.className = 'acard';
      el.type = 'button';
      el.innerHTML = '<div class="acard__art">' + (c.art ? '<img loading="lazy" decoding="async" src="' + c.art + '" alt="艺人头像">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">' + escapeHTML(c.artist || '') + ' · ' + (c.count || 0) + ' 首</p>';
      el.querySelector('.acard__name').textContent = brandText(c.name);
      el.addEventListener('click', function () { openAlbum(c); });
      row.appendChild(el);
    });
    listEl.appendChild(row);
  }

  /* ============ 聚合搜索页：模糊匹配 + 归纳结果（v20261221e） ============ */

  var SV_TABS = ['all', 'song', 'singer', 'album', 'playlist'];
  var svState = { seq: 0, kw: '', tab: 'all', data: null };
  // 由 DOMContentLoaded 注入，供搜索页「更多操作」复用 openCtx
  var svOpenCtx = null;

  /** 归一化：小写 + NFKC（全角/半角）+ 去空白与标点 */
  function svNorm(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFKC')
      .replace(/[\s\p{P}\p{S}，。、；：？！…·“”‘’"'（）()\[\]【】《》—\-_~～!@#$%^&*+=|\\/<>]+/gu, '');
  }
  /** 多 token 切分（AND 语义在打分时体现） */
  function svTokens(kw) {
    return String(kw == null ? '' : kw).toLowerCase().normalize('NFKC')
      .split(/[\s,，、;；]+/).map(svNorm).filter(Boolean);
  }
  /** 编辑距离（短词错拼容错用） */
  function svEditDist(a, b) {
    var la = a.length, lb = b.length, i, j;
    if (!la) return lb;
    if (!lb) return la;
    var prev = [], cur = [];
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      for (j = 1; j <= lb; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      for (j = 0; j <= lb; j++) prev[j] = cur[j];
    }
    return prev[lb];
  }
  /** 单字段对单 token 的模糊命中分；0 = 不命中（完整 > 前缀 > 子序列 > 编辑距离容错） */
  function svFieldScore(field, tok) {
    if (!field || !tok) return 0;
    if (field === tok) return 100;
    var at = field.indexOf(tok);
    if (at === 0) return 80;
    if (at > 0) return 62;
    if (tok.length >= 2) {
      var i = 0, k;
      for (k = 0; k < field.length && i < tok.length; k++) {
        if (field.charAt(k) === tok.charAt(i)) i++;
      }
      if (i === tok.length) return 28; // 子序列（如 "zjl" → "zhoujielun" 风格的弱匹配）
      if (tok.length <= 6 && field.length <= tok.length + 2 && svEditDist(field, tok) === 1) return 16; // 错拼容错
    }
    return 0;
  }
  /** 歌曲对查询的综合模糊分：每个 token 必须在标题/歌手/专辑任一字段命中 */
  function svTrackScore(t, tokens) {
    var title = svNorm(t.title), artist = svNorm(t.artist), album = svNorm(t.album);
    var total = 0;
    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i];
      var ts = svFieldScore(title, tok);
      var as = svFieldScore(artist, tok);
      var bs = svFieldScore(album, tok);
      if (Math.max(ts, as, bs) === 0) return 0;
      total += ts + as * 0.9 + bs * 0.4;
    }
    return total;
  }
  /** 本地注册表模糊补充（server 无源歌曲会被 playTrack 拦截，跳过以免出现死歌） */
  function svLocalTracks(kw, limit) {
    var tokens = svTokens(kw);
    if (!tokens.length) return [];
    var hits = [];
    try {
      Object.keys(registry).forEach(function (id) {
        var t = registry[id];
        if (!t || !t.title) return;
        if (t.source === 'server' && !t.src) return;
        var sc = svTrackScore(t, tokens);
        if (sc > 0) hits.push({ t: t, s: sc });
      });
    } catch (e) { return []; }
    hits.sort(function (a, b) { return b.s - a.s; });
    return hits.slice(0, limit || 40).map(function (x) { return x.t; });
  }

  /** 在线歌曲多源合并（沿用旧搜索同源策略，保证点歌即播） */
  function svFetchOnlineTracks(kw) {
    var neReq = (A && A.online && Online) ? Online.search(kw, 16).then(function (r) {
      return (r && r.songs) || [];
    }).catch(function () { return []; }) : Promise.resolve([]);
    var kgReq = (A && A.online && Online) ? Online.kugouSearch(kw, 16).then(function (r) {
      return (r && r.list) || [];
    }).catch(function () { return []; }) : Promise.resolve([]);
    return Promise.all([
      neReq,
      kgReq,
      S.audiusTracks(kw, 15).catch(function () { return []; }),
      S.itunesSearch(kw, 15).catch(function () { return []; })
    ]).then(function (rs) {
      try {
        var neTracks = rs[0].map(function (s) { try { return Online.toTrack(s); } catch (e) { return null; } }).filter(Boolean);
        var kgTracks = rs[1].map(function (s) { try { return Online.kugouToTrack(s); } catch (e) { return null; } }).filter(Boolean);
        var ranked = rankTracksByKeyword(mergeUniqueTracks(neTracks, kgTracks), kw);
        var merged = mergeUniqueTracks(ranked, (rs[2] || []).concat(rs[3] || []));
        merged.forEach(registerTrack);
        return merged.map(function (t) { return registry[t.id]; }).filter(Boolean);
      } catch (err) {
        // 合并/打分/注册任一环节异常都不能拖垮整个聚合页：降级返回可注册的开放源结果
        console.warn('[svSearch] online transform degraded:', err && (err.message || err));
        try {
          var fb = mergeUniqueTracks([], (rs[2] || []).concat(rs[3] || []));
          fb.forEach(registerTrack);
          return fb.map(function (t) { return registry[t.id]; }).filter(Boolean);
        } catch (e2) { return []; }
      }
    }).catch(function (err) {
      console.warn('[svSearch] online sources failed:', err && (err.message || err));
      return [];
    });
  }

  /** 后端聚合搜索：返回 {song,singer,album,playlist,...} 分页 Map */
  function svFetchBackend(kw) {
    return backendReady().then(function (on) {
      if (!on || !A || !A.request) return null;
      return A.request('/search?kw=' + encodeURIComponent(kw) + '&size=24').catch(function () { return null; });
    });
  }

  /** 在线歌手/专辑补充（iTunes 源，失败静默） */
  function svFetchItunesEntities(kw) {
    return Promise.all([
      S.itunesArtistSearch(kw, 12).catch(function () { return []; }),
      S.itunesAlbumSearch(kw, 12).catch(function () { return []; })
    ]).then(function (rs) { return { artists: rs[0] || [], albums: rs[1] || [] }; });
  }

  // ---- 后端实体 → 搜索页卡片模型 ----
  function svMapSinger(s) {
    return {
      id: 'svar_' + s.id, kind: 'server', round: true, raw: s,
      name: s.name || '',
      sub: s.fansCount ? fmtCount(s.fansCount) + ' 粉丝' : '歌手',
      art: s.avatar || ''
    };
  }
  function svMapAlbum(a) {
    var year = a.publishDate ? String(a.publishDate).slice(0, 4) : '';
    return {
      id: 'svalb_' + a.id, kind: 'server', round: false, raw: a,
      name: a.name || '',
      sub: [a.albumType, year].filter(Boolean).join(' · ') || '专辑',
      art: a.cover || ''
    };
  }
  function svMapPlaylist(p) {
    var sub = [
      p.songCount ? p.songCount + ' 首' : '',
      p.playCount ? fmtCount(p.playCount) + ' 播放' : ''
    ].filter(Boolean).join(' · ');
    return {
      id: 'svpl_' + p.id, kind: 'server', round: false, raw: p,
      name: p.name || '', sub: sub || '精选歌单', art: p.cover || ''
    };
  }
  function svDedupEntities(list) {
    var seen = Object.create(null), out = [];
    list.forEach(function (e) {
      var key = svNorm(e.name);
      if (!key || seen[key]) return;
      seen[key] = 1;
      out.push(e);
    });
    return out;
  }

  /* ---- 导航 / 路由入口 ---- */

  /** 所有 UI 入口统一走这里：hash 变化交给 handleHash，同 hash 直接打开 */
  function svNavigate(kw, tab) {
    kw = String(kw == null ? '' : kw).trim();
    if (SV_TABS.indexOf(tab) < 0) tab = 'all';
    /* 空词（清除/返回着陆态）统一落干净的 #search，不残留 kw=&tab= 参数 */
    var hash = kw ? '#search?kw=' + encodeURIComponent(kw) + '&tab=' + tab : '#search';
    if ((location.hash || '') !== hash) location.hash = hash;
    else openSearchPage(kw, tab);
  }

  /** 搜索页统一入口（handleHash 与同 hash 提交都会调用） */
  function openSearchPage(kw, tab, opts) {
    kw = String(kw == null ? '' : kw).trim();
    if (SV_TABS.indexOf(tab) < 0) tab = 'all';
    opts = opts || {};
    svState.tab = tab;

    var top = $('#searchInput'), head = $('#svHeadInput'), land = $('#svLandingInput');
    if (top) top.value = kw;
    if (head) head.value = kw;
    if (land) land.value = kw;
    var sc = $('#searchClear');
    if (sc) sc.hidden = !kw;
    var hc = $('#svHeadClear');
    if (hc) hc.hidden = !kw;
    var panel = $('#searchPanel');
    if (panel) panel.hidden = true;
    clearSearchSuggest();
    document.body.classList.remove('has-search-view');
    showView('search');

    if (!kw) {
      svState.seq++;
      svState.kw = '';
      svState.data = null;
      $('#svLanding').hidden = false;
      $('#svResult').hidden = true;
      svRenderLandingChips();
      /* 无论是否由 hashchange 进入，空词都把脏 hash（#search?kw=&tab=all）规整为 #search */
      if ((location.hash || '') !== '#search' && window.history && history.replaceState) {
        history.replaceState(null, '', '#search');
      }
      return;
    }

    svState.kw = kw;
    pushSearchHistory(kw);
    $('#svLanding').hidden = true;
    $('#svResult').hidden = false;
    svApplyTabUI(tab);
    svShowLoading(kw);
    if (!opts.fromHash && window.history && history.replaceState) {
      var want = '#search?kw=' + encodeURIComponent(kw) + '&tab=' + tab;
      if ((location.hash || '') !== want) history.replaceState(null, '', want);
    }
    svLoad(kw);
  }

  /** 仅切换 Tab（不重新请求，replaceState 保留前进后退语义） */
  function svSetTab(tab, updateHash) {
    if (SV_TABS.indexOf(tab) < 0) tab = 'all';
    svState.tab = tab;
    svApplyTabUI(tab);
    if (updateHash && svState.kw && window.history && history.replaceState) {
      history.replaceState(null, '', '#search?kw=' + encodeURIComponent(svState.kw) + '&tab=' + tab);
    }
  }

  function svApplyTabUI(tab) {
    $$('#svTabs .sv-tab').forEach(function (b) {
      var on = b.getAttribute('data-stab') === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var map = {
      all: 'svPaneAll', song: 'svPaneSong', singer: 'svPaneSinger',
      album: 'svPaneAlbum', playlist: 'svPanePlaylist'
    };
    Object.keys(map).forEach(function (k) {
      var el = document.getElementById(map[k]);
      if (el) el.hidden = k !== tab;
    });
  }

  /* ---- 骨架屏 ---- */

  function svSkeletonRows(n) {
    var s = '';
    for (var i = 0; i < n; i++) {
      s += '<div class="sv-sk-row"><span class="sv-sk sv-sk--idx"></span>' +
        '<span class="sv-sk sv-sk--cover"></span>' +
        '<span class="sv-sk-lines"><span class="sv-sk sv-sk--title"></span>' +
        '<span class="sv-sk sv-sk--sub"></span></span></div>';
    }
    return s;
  }
  function svSkeletonCards(n) {
    var s = '';
    for (var i = 0; i < n; i++) {
      s += '<div class="sv-sk-card"><span class="sv-sk sv-sk--cardcover"></span>' +
        '<span class="sv-sk sv-sk--cardname"></span><span class="sv-sk sv-sk--cardsub"></span></div>';
    }
    return s;
  }

  function svShowLoading(kw) {
    var sum = $('#svSummary');
    if (sum) sum.textContent = '正在为你搜索 “' + kw + '” …';
    $('#svBest').hidden = true;
    ['svSecSongs', 'svSecSingers', 'svSecAlbums', 'svSecPlaylists'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    $('#svEmpty').hidden = true;
    $('#svAllSongs').innerHTML = svSkeletonRows(4);
    $('#svSongList').innerHTML = svSkeletonRows(8);
    $('#svSingerGrid').innerHTML = svSkeletonCards(6);
    $('#svAlbumGrid').innerHTML = svSkeletonCards(8);
    $('#svPlaylistGrid').innerHTML = svSkeletonCards(8);
    $('#svAllSingers').replaceChildren();
    $('#svAllAlbums').replaceChildren();
    $('#svAllPlaylists').replaceChildren();
    $('#svSongHint').textContent = '';
  }

  /* ---- 数据装配（请求序号防旧词覆盖） ---- */

  /* P3 空状态风景插画：按关键词确定性选图，同一词不跳图；素材凭据见 assets/img/empty/credits.json */
  var SV_EMPTY_ART = [
    'assets/img/empty/empty-mist-layers.jpg',
    'assets/img/empty/empty-blue-valley.jpg',
    'assets/img/empty/empty-fog-pines.jpg'
  ];
  function svPaintEmptyArt(kw) {
    var box = $('#svEmptyArt');
    var empty = $('#svEmpty');
    if (!box || !empty) return;
    var img = box.querySelector('img');
    if (img) {
      var h = 0, s = String(kw || 'green');
      for (var i = 0; i < s.length; i++) { h = ((h * 31) + s.charCodeAt(i)) | 0; }
      var src = SV_EMPTY_ART[Math.abs(h) % SV_EMPTY_ART.length];
      if (img.getAttribute('src') !== src) {
        img.classList.remove('is-loaded');
        img.addEventListener('load', function () { img.classList.add('is-loaded'); }, { once: true });
        img.src = src;
        if (img.complete && img.naturalWidth) img.classList.add('is-loaded');
      } else {
        img.classList.add('is-loaded');
      }
    }
    box.hidden = false;
    empty.classList.add('sv-empty--art');
  }

  /** 搜索页统一错误态：区分“无结果”与“服务异常”，避免文案自相矛盾 */
  function svShowError(kw, err) {
    console.warn('[svSearch] load failed for', kw, err && (err.stack || err.message || err));
    var sum = $('#svSummary');
    if (sum) sum.textContent = '搜索服务开小差了，请稍后重试';
    var title = $('#svEmptyTitle');
    if (title) title.textContent = '搜索暂时不可用';
    var empty = $('#svEmpty');
    if (empty) empty.hidden = false;
    svPaintEmptyArt(kw);
    var tip = $('#svEmptyTip');
    if (tip) tip.textContent = '网络或搜索服务暂时不可用，请检查网络后重试；也可以试试其他关键词。';
    svFillChips($('#svEmptyChips'), HOT_WORDS);
  }

  /** 单源超时兜底：慢/挂起源（如 Audius 节点无响应）不能让聚合页永久骨架 */
  function svWithTimeout(p, ms, fallback) {
    var timer;
    var tp = new Promise(function (resolve) { timer = setTimeout(function () { resolve(fallback); }, ms); });
    return Promise.race([
      Promise.resolve(p).then(function (v) { clearTimeout(timer); return v; },
        function () { clearTimeout(timer); return fallback; }),
      tp
    ]);
  }

  function svLoad(kw) {
    var seq = ++svState.seq;
    Promise.all([
      svWithTimeout(svFetchOnlineTracks(kw), 20000, []),
      svWithTimeout(Promise.resolve(svLocalTracks(kw, 40)), 3000, []),
      svWithTimeout(svFetchBackend(kw), 12000, null),
      svWithTimeout(svFetchItunesEntities(kw), 12000, { artists: [], albums: [] })
    ]).then(function (rs) {
      if (seq !== svState.seq || svState.kw !== kw) return;
      var songs = mergeUniqueTracks(rs[0] || [], rs[1] || []).slice(0, 60);
      var back = rs[2], it = rs[3] || { artists: [], albums: [] };
      var singers = [], albums = [], playlists = [];
      try {
        if (back) {
          ((back.singer && back.singer.records) || []).forEach(function (x) { try { singers.push(svMapSinger(x)); } catch (e) {} });
          ((back.album && back.album.records) || []).forEach(function (x) { try { albums.push(svMapAlbum(x)); } catch (e) {} });
          ((back.playlist && back.playlist.records) || []).forEach(function (x) { try { playlists.push(svMapPlaylist(x)); } catch (e) {} });
        }
        (it.artists || []).forEach(function (a) {
          singers.push({
            id: 'itart_' + a.id, kind: 'itunes-artist', round: true, raw: a,
            name: a.name || '', sub: a.genre || '歌手', art: a.art || ''
          });
        });
        (it.albums || []).forEach(function (c) {
          albums.push({
            id: 'italb_' + c.id, kind: 'itunes-album', round: false, raw: c,
            name: c.name || '',
            sub: [c.artist, c.count ? c.count + ' 首' : ''].filter(Boolean).join(' · ') || '专辑',
            art: c.art || ''
          });
        });
        singers = svDedupEntities(singers).slice(0, 30);
        albums = svDedupEntities(albums).slice(0, 30);
        playlists = svDedupEntities(playlists).slice(0, 30);
      } catch (ce) {
        console.warn('[svSearch] entity assembly degraded:', ce && (ce.message || ce));
      }
      svState.data = { songs: songs, singers: singers, albums: albums, playlists: playlists };
      try {
        svRenderResult();
      } catch (re) {
        if (seq !== svState.seq || svState.kw !== kw) return;
        svShowError(kw, re);
      }
    }).catch(function (err) {
      if (seq !== svState.seq || svState.kw !== kw) return;
      svShowError(kw, err);
    });
  }

  /* ---- 渲染 ---- */

  function svRenderResult() {
    var d = svState.data;
    if (!d) return;
    var kw = svState.kw;
    var nS = d.songs.length, nAr = d.singers.length, nAl = d.albums.length, nPl = d.playlists.length;

    $('#svCountSong').textContent = nS ? String(nS) : '';
    $('#svCountSinger').textContent = nAr ? String(nAr) : '';
    $('#svCountAlbum').textContent = nAl ? String(nAl) : '';
    $('#svCountPlaylist').textContent = nPl ? String(nPl) : '';

    var total = nS + nAr + nAl + nPl;
    var sum = $('#svSummary');
    if (total === 0) {
      sum.textContent = '没有找到与 “' + kw + '” 相关的结果';
    } else {
      var parts = [];
      if (nS) parts.push(nS + ' 首单曲');
      if (nAr) parts.push(nAr + ' 位歌手');
      if (nAl) parts.push(nAl + ' 张专辑');
      if (nPl) parts.push(nPl + ' 个歌单');
      sum.textContent = '为你找到 ' + parts.join(' · ');
    }

    var empty = $('#svEmpty');
    if (total === 0) {
      var et = $('#svEmptyTitle');
      if (et) et.textContent = '没有找到相关结果';
      empty.hidden = false;
      svPaintEmptyArt(kw);
      $('#svEmptyTip').textContent = '换个关键词试试，或检查是否有错别字；也可以试试拼音或更短的词。';
      svFillChips($('#svEmptyChips'), HOT_WORDS);
    } else {
      empty.hidden = true;
    }

    var best = $('#svBest');
    if (nS) {
      best.hidden = false;
      svRenderBest(best, d.songs[0], d.songs);
    } else {
      best.hidden = true;
    }

    $('#svSecSongs').hidden = !nS;
    svRenderSongRows($('#svAllSongs'), nS ? d.songs.slice(0, 8) : [], d.songs);

    $('#svSecSingers').hidden = !nAr;
    var rowSingers = $('#svAllSingers');
    rowSingers.replaceChildren();
    d.singers.slice(0, 12).forEach(function (a) { rowSingers.appendChild(svEntityCard(a)); });

    $('#svSecAlbums').hidden = !nAl;
    var rowAlbums = $('#svAllAlbums');
    rowAlbums.replaceChildren();
    d.albums.slice(0, 12).forEach(function (a) { rowAlbums.appendChild(svEntityCard(a)); });

    $('#svSecPlaylists').hidden = !nPl;
    var rowPl = $('#svAllPlaylists');
    rowPl.replaceChildren();
    d.playlists.slice(0, 12).forEach(function (p) { rowPl.appendChild(svEntityCard(p)); });

    svRenderSongRows($('#svSongList'), d.songs, d.songs);
    $('#svSongHint').textContent = nS ? '共 ' + nS + ' 首' : '';
    svRenderGrid($('#svSingerGrid'), d.singers, '歌手');
    svRenderGrid($('#svAlbumGrid'), d.albums, '专辑');
    svRenderGrid($('#svPlaylistGrid'), d.playlists, '歌单');

    if (total === 0) {
      // 全空：只留统一空态，避免面板内提示与空态重复
      ['svPaneAll', 'svPaneSong', 'svPaneSinger', 'svPaneAlbum', 'svPanePlaylist'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.hidden = true;
      });
    } else {
      svApplyTabUI(svState.tab);
    }
  }

  /** 搜索页歌曲行：结构/交互与 #trackList 的 .trow 完全一致，队列上下文为本次结果 */
  function svSongRow(t, i, ids) {
    var row = document.createElement('div');
    var liked = P.isLiked(t.id);
    row.className = 'trow';
    row.setAttribute('data-id', t.id);
    row.innerHTML =
      rowIndexPlayHTML(i) +
      '<div class="cover trow__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
        (t.art ? '<img class="cover__img" loading="lazy" decoding="async" src="' + t.art + '" alt="专辑封面">' : '') +
      '</div>' +
      '<div class="trow__name"><b class="trow__title"></b><span class="trow__album"></span></div>' +
      '<div class="trow__artist"></div>' +
      '<div class="trow__genre"></div>' +
      '<div class="trow__dur"></div>' +
      '<div class="trow__actions" role="group" aria-label="歌曲快捷操作">' +
        '<button class="trow__act" type="button" data-row-act="next" title="下一首播放" aria-label="下一首播放">' + icon('list-plus') + '</button>' +
        '<button class="trow__act" type="button" data-row-act="queue" title="加入播放队列" aria-label="加入播放队列">' + icon('playlist-plus') + '</button>' +
        '<button class="trow__act trow__act--like' + (liked ? ' is-liked' : '') + '" type="button" data-row-act="like" data-id="' + t.id + '" title="' + (liked ? '取消收藏' : '收藏') + '" aria-label="' + (liked ? '取消收藏' : '收藏') + '" aria-pressed="' + (liked ? 'true' : 'false') + '">' + icon('heart') + '</button>' +
        '<button class="trow__act trow__act--more" type="button" data-row-act="more" title="更多操作" aria-label="更多操作">' + icon('more') + '</button>' +
      '</div>';
    row.querySelector('.trow__title').textContent = t.title;
    row.querySelector('.trow__album').textContent = t.album || '';
    row.querySelector('.trow__genre').textContent = t.genre || '';
    row.querySelector('.trow__dur').textContent = fmtTime(t.duration);
    var ael = row.querySelector('.trow__artist');
    ael.textContent = t.artist;
    ael.classList.add('trow__artist--link');
    ael.title = '查看 ' + t.artist + ' 的艺人页';
    ael.addEventListener('click', function (e) { e.stopPropagation(); openArtist(t); });

    row.addEventListener('click', function () { P.setQueue(ids, i); });
    row.addEventListener('mouseenter', function () { if (t.src) P.preview(t.src, 0); });
    row.addEventListener('mouseleave', function () { P.stopPreview(); });
    return row;
  }

  function svRenderSongRows(box, songs, allSongs) {
    if (!box) return;
    box.replaceChildren();
    if (!songs.length) {
      var p = document.createElement('p');
      p.className = 'sv-pane-empty';
      p.textContent = '该分类暂无内容，看看其他分类吧';
      box.appendChild(p);
      return;
    }
    var ids = allSongs.map(function (t) { return t.id; });
    songs.forEach(function (t) {
      var idx = allSongs.indexOf(t);
      box.appendChild(svSongRow(t, idx < 0 ? 0 : idx, ids));
    });
  }

  /** 最佳匹配大卡 */
  function svRenderBest(box, t, all) {
    var liked = P.isLiked(t.id);
    box.innerHTML =
      '<div class="sv-best__cover cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
        (t.art ? '<img class="cover__img" loading="lazy" decoding="async" src="' + t.art + '" alt="专辑封面">' : '') +
      '</div>' +
      '<div class="sv-best__info">' +
        '<p class="sv-best__tag">最佳匹配</p>' +
        '<h3 class="sv-best__title"></h3>' +
        '<p class="sv-best__meta"></p>' +
        '<div class="sv-best__actions">' +
          '<button class="btn btn--neon sv-best__play" type="button">' +
            '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>播放' +
          '</button>' +
          '<button class="trow__act trow__act--like sv-best__like' + (liked ? ' is-liked' : '') + '" type="button" data-id="' + t.id + '" title="' + (liked ? '取消收藏' : '收藏') + '" aria-label="' + (liked ? '取消收藏' : '收藏') + '" aria-pressed="' + (liked ? 'true' : 'false') + '">' + icon('heart') + '</button>' +
          '<button class="trow__act trow__act--more sv-best__more" type="button" title="更多操作" aria-label="更多操作">' + icon('more') + '</button>' +
        '</div>' +
      '</div>';
    box.querySelector('.sv-best__title').textContent = t.title;
    box.querySelector('.sv-best__meta').textContent = [t.artist, t.album].filter(Boolean).join(' · ');
    box.querySelector('.sv-best__play').addEventListener('click', function () {
      P.setQueue(all.map(function (x) { return x.id; }), 0);
    });
    box.querySelector('.sv-best__like').addEventListener('click', function () { P.toggleLike(t.id); });
    box.querySelector('.sv-best__more').addEventListener('click', function (e) {
      if (!svOpenCtx) return;
      var r = e.currentTarget.getBoundingClientRect();
      svOpenCtx(t.id, r.right - 168, r.bottom + 6);
    });
  }

  /** 歌手/专辑/歌单实体卡 */
  function svEntityCard(e) {
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'sv-card' + (e.round ? ' sv-card--artist' : '');
    var g = gradientFor(hash(e.id + e.name));
    var cover = document.createElement('span');
    cover.className = 'sv-card__cover' + (e.round ? ' sv-card__cover--round' : '');
    cover.style.setProperty('--g1', g[0]);
    cover.style.setProperty('--g2', g[1]);
    if (e.art) {
      cover.appendChild(coverImg(e.art, e.id, (e.name || '?').charAt(0), 'sv-card__img'));
    } else {
      var ph = document.createElement('span');
      ph.className = 'sv-card__ph';
      ph.textContent = (e.name || '?').charAt(0);
      cover.appendChild(ph);
    }
    var name = document.createElement('span');
    name.className = 'sv-card__name';
    name.textContent = e.name;
    var sub = document.createElement('span');
    sub.className = 'sv-card__sub';
    sub.textContent = e.sub || '';
    card.appendChild(cover);
    card.appendChild(name);
    card.appendChild(sub);
    card.addEventListener('click', function () { svOpenEntity(e); });
    return card;
  }

  function svRenderGrid(box, list, label) {
    if (!box) return;
    box.replaceChildren();
    if (!list.length) {
      var p = document.createElement('p');
      p.className = 'sv-pane-empty';
      p.textContent = '暂无相关' + label + '，看看其他分类吧';
      box.appendChild(p);
      return;
    }
    list.forEach(function (e) { box.appendChild(svEntityCard(e)); });
  }

  function svOpenEntity(e) {
    if (e.kind === 'itunes-artist') {
      var a = e.raw, g = gradientFor(hash(a.id));
      openArtist({
        id: a.id, artist: a.name, artistId: a.artistId, art: a.art, artLarge: a.art,
        source: 'itunes', c1: g[0], c2: g[1]
      });
    } else if (e.kind === 'itunes-album') {
      openAlbum(e.raw);
    } else if (e.kind === 'server' && e.raw && e.raw.id != null && e.id.indexOf('svar_') === 0) {
      var g2 = gradientFor(hash(e.id));
      openArtist({
        id: e.id, artist: e.name, art: e.art, artLarge: e.art,
        source: 'server', c1: g2[0], c2: g2[1]
      });
    } else if (e.kind === 'server' && e.id.indexOf('svalb_') === 0) {
      openAlbum({ id: e.id, name: e.name, artist: '', art: e.art });
    } else if (e.kind === 'server' && e.id.indexOf('svpl_') === 0) {
      svOpenServerPlaylist(e.raw.id);
    }
  }

  /** 后端歌单详情 → 复用 #playlistModal 渲染管线 */
  function svOpenServerPlaylist(id) {
    var modal = $('#playlistModal');
    if (!modal || !A || !A.request) return;
    var seq = ++state.plqModalSeq;
    state.plqModalId = 'svpl_' + id;
    modal.hidden = false;
    $('#scrim7').hidden = false;
    $('#plqTitle').textContent = '加载中…';
    $('#plqMeta').textContent = '';
    $('#plqDesc').textContent = '';
    $('#plqCover').replaceChildren();
    $('#plqTracks').innerHTML = '<p class="empty">正在加载歌单…</p>';
    $('#plqPlayAll').disabled = true;

    A.request('/playlists/' + id).then(function (detail) {
      if (seq !== state.plqModalSeq) return;
      var pl = (detail && detail.playlist) || {};
      var songs = ((detail && detail.songs) || []).map(registerServerSong).filter(Boolean);
      paintPlaylistModal({
        local: true,
        id: 'svpl_' + id,
        name: pl.name || '歌单',
        cover: pl.cover || '',
        description: pl.description || '',
        playCount: pl.playCount || 0,
        trackCount: songs.length,
        creator: '绿音编辑',
        tracks: songs.map(function (t) {
          return {
            id: t.id, source: 'server', title: t.title, artist: t.artist,
            album: t.album, duration: t.duration, art: t.art, src: t.src
          };
        })
      }, seq);
    }).catch(function () {
      if (seq !== state.plqModalSeq) return;
      paintPlaylistModal(null, seq);
    });
  }

  /* ---- chips / 着陆页 ---- */

  function svFillChips(box, words) {
    if (!box) return;
    box.replaceChildren();
    (words || []).forEach(function (w) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sv-chip';
      b.textContent = w;
      b.addEventListener('click', function () { svNavigate(w, 'all'); });
      box.appendChild(b);
    });
  }

  function svRenderLandingChips() {
    var hist = state.searchHistory || [];
    var card = $('#svHistCard');
    if (card) card.hidden = !hist.length;
    svFillChips($('#svHistChips'), hist);
    svFillChips($('#svHotChips'), HOT_WORDS);
  }

  /** 搜索页静态事件（表单 / Tab / chips / 播放全部 / 空态）；行操作委托在 DOMContentLoaded 内绑定 */
  function bindSearchPage() {
    if (window.__svBound) return;
    window.__svBound = true;

    var lf = $('#svLandingForm');
    if (lf) lf.addEventListener('submit', function (e) {
      e.preventDefault();
      svNavigate($('#svLandingInput').value, 'all');
    });

    var hf = $('#svHeadForm');
    if (hf) hf.addEventListener('submit', function (e) {
      e.preventDefault();
      var kw = $('#svHeadInput').value;
      var tab = (svState.kw === String(kw || '').trim()) ? svState.tab : 'all';
      svNavigate(kw, tab);
    });

    var hc = $('#svHeadClear');
    if (hc) hc.addEventListener('click', function () { svNavigate('', 'all'); });

    var histClear = $('#svHistClear');
    if (histClear) histClear.addEventListener('click', function () {
      state.searchHistory = [];
      store.set('searchHistory', []);
      svRenderLandingChips();
    });

    var tabs = $('#svTabs');
    if (tabs) tabs.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-stab]') : null;
      if (!b || !tabs.contains(b)) return;
      svSetTab(b.getAttribute('data-stab'), true);
    });

    var allPane = $('#svPaneAll');
    if (allPane) allPane.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-gotab]') : null;
      if (!b) return;
      svSetTab(b.getAttribute('data-gotab'), true);
    });

    var playAll = $('#svPlayAll');
    if (playAll) playAll.addEventListener('click', function () {
      var d = svState.data;
      if (!d || !d.songs.length) return;
      P.setQueue(d.songs.map(function (t) { return t.id; }), 0);
    });

    var emptyClear = $('#svEmpty [data-sv-act="clear"]');
    if (emptyClear) emptyClear.addEventListener('click', function () {
      svNavigate('', 'all');
      var ti = $('#searchInput');
      if (ti) ti.focus();
    });

    svRenderLandingChips();
  }

  /* ============ 关注歌手 ============ */

  function artistKey(a) { return a.artistId ? 'ar_' + a.artistId : 'nm_' + a.artist; }

  function isFollowed(a) { return !!state.follow[artistKey(a)]; }

  function toggleFollow(a) {
    var k = artistKey(a);
    if (state.follow[k]) { delete state.follow[k]; toast('已取消关注 ' + a.artist); }
    else {
      state.follow[k] = { name: a.artist, art: a.artLarge || a.art || '', artistId: a.artistId || null, source: a.source };
      toast('已关注 ' + a.artist);
    }
    store.set('follow', state.follow);
    renderFollows();
    renderMe();
  }

  function renderFollows() {
    var box = $('#followList');
    if (!box) return;
    var keys = Object.keys(state.follow);
    if (!keys.length) {
      box.innerHTML = '<p class="empty">还没有关注歌手 — 在艺人页点「关注」。</p>';
      return;
    }
    box.innerHTML = '';
    keys.forEach(function (k) {
      var a = state.follow[k];
      var g = gradientFor(hash(k));
      var el = document.createElement('button');
      el.className = 'acard';
      el.type = 'button';
      el.innerHTML = '<div class="acard__art acard__art--round">' + (a.art ? '<img loading="lazy" decoding="async" src="' + a.art + '" alt="艺人头像">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">已关注</p>';
      el.querySelector('.acard__name').textContent = brandText(a.name);
      el.addEventListener('click', function () {
        if (a.artistId && (a.source === 'netease' || a.source === 'local') && /^(ne_|lc_)/.test(String(a.artistId))) {
          goArtist(String(a.artistId).replace(/^(ne_|lc_)/, ''));
          return;
        }
        openArtist({ id: k, artist: a.name, artistId: a.artistId, art: a.art, artLarge: a.art, source: a.source, c1: g[0], c2: g[1] });
      });
      box.appendChild(el);
    });
  }

  /* ============ 在线曲库扩展: 歌手 / 歌手详情 / 歌单广场 / 新歌速递 ============ */

  function backendReady() {
    if (!A) return Promise.resolve(false);
    if (A.probed) return Promise.resolve(!!A.online);
    return A.probe().catch(function () { return false; });
  }

  function coverFor(seed, label) {
    if (Cover && Cover.for) return Cover.for(seed, label);
    return '';
  }

  function coverImg(src, seed, label, cls) {
    var img = document.createElement('img');
    if (cls) img.className = cls;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    var fb = coverFor(seed, label);
    img.onerror = function () { this.onerror = null; if (fb) this.src = fb; };
    img.src = src || fb;
    return img;
  }

  function fmtCount(n) {
    n = +n || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
    return String(n);
  }

  function areaLabel(a) {
    if (typeof a === 'string') return a || '其他';
    return { 1: '华语', 2: '欧美', 3: '日本', 4: '韩国' }[a] || '其他';
  }

  function observeView(sel) {
    if (!GT.FX || !GT.FX.observe) return;
    var el = typeof sel === 'string' ? $(sel) : sel;
    if (el) GT.FX.observe(el);
  }

  /* 离线演示: 本地歌手目录 (≥12 位, 覆盖地区/首字母筛选) */
  var LOCAL_ARTIST_DEFS = [
    { id: 9001, name: '林夏', alias: 'Lin Xia', area: 1, initial: 'L', musicSize: 86, albumSize: 9, mvSize: 12, briefDesc: '把夏天写进旋律里的创作歌手，擅长温柔的民谣与流行。' },
    { id: 9002, name: '陈默', alias: 'Chen Mo', area: 1, initial: 'C', musicSize: 64, albumSize: 7, mvSize: 8, briefDesc: '低音区讲故事的人，作品带着城市夜色的克制与温度。' },
    { id: 9003, name: '苏晚', alias: 'Su Wan', area: 1, initial: 'S', musicSize: 72, albumSize: 8, mvSize: 10, briefDesc: '声线清澈，擅长在轻音乐与流行之间自由切换。' },
    { id: 9004, name: '周予安', alias: 'Zhou Yuan', area: 1, initial: 'Z', musicSize: 58, albumSize: 6, mvSize: 7, briefDesc: '独立音乐人，编曲里藏着细腻的电子颗粒。' },
    { id: 9005, name: '顾清和', alias: 'Gu Qinghe', area: 1, initial: 'G', musicSize: 91, albumSize: 11, mvSize: 15, briefDesc: '古风与流行融合代表，词曲皆工。' },
    { id: 9006, name: '沈星野', alias: 'Shen Xingye', area: 1, initial: 'S', musicSize: 47, albumSize: 5, mvSize: 6, briefDesc: '以星空为母题的电子流行唱作人。' },
    { id: 9007, name: '阿澈', alias: 'A Che', area: 1, initial: 'A', musicSize: 39, albumSize: 4, mvSize: 5, briefDesc: '街头说唱新声，押韵利落、节奏感极强。' },
    { id: 9008, name: '白鹿鸣', alias: 'Bai Luming', area: 1, initial: 'B', musicSize: 53, albumSize: 6, mvSize: 4, briefDesc: '民谣吉他手，歌词像一封寄给远方的信。' },
    { id: 9009, name: '何夕', alias: 'He Xi', area: 1, initial: 'H', musicSize: 44, albumSize: 5, mvSize: 3, briefDesc: '爵士与灵魂乐交织的现场型歌手。' },
    { id: 9010, name: '江屿', alias: 'Jiang Yu', area: 1, initial: 'J', musicSize: 68, albumSize: 7, mvSize: 9, briefDesc: '摇滚乐队主唱出身，现场爆发力十足。' },
    { id: 9011, name: '温言', alias: 'Wen Yan', area: 1, initial: 'W', musicSize: 50, albumSize: 5, mvSize: 4, briefDesc: '轻音乐制作人，钢琴与雨声的搭配专家。' },
    { id: 9012, name: '许星河', alias: 'Xu Xinghe', area: 1, initial: 'X', musicSize: 61, albumSize: 6, mvSize: 8, briefDesc: '科幻概念专辑爱好者，合成器音色辨识度极高。' },
    { id: 9013, name: 'Aurora Lane', alias: '极光巷', area: 2, initial: 'A', musicSize: 74, albumSize: 8, mvSize: 14, briefDesc: 'Dream pop project from the north, known for shimmering synths.' },
    { id: 9014, name: 'Neon Harbor', alias: '霓虹港', area: 2, initial: 'N', musicSize: 55, albumSize: 6, mvSize: 9, briefDesc: 'Synthwave duo painting rainy city nights with analog warmth.' },
    { id: 9015, name: 'The Paper Moons', alias: '纸月亮', area: 2, initial: 'T', musicSize: 42, albumSize: 4, mvSize: 6, briefDesc: 'Indie rock quartet with sharp guitars and honest lyrics.' },
    { id: 9016, name: 'Hoshino Haruka', alias: '星野遥', area: 3, initial: 'H', musicSize: 48, albumSize: 5, mvSize: 11, briefDesc: 'City pop 与治愈系声线的结合体。' },
    { id: 9017, name: '韩素妍', alias: 'Han Suyeon', area: 4, initial: 'H', musicSize: 52, albumSize: 6, mvSize: 13, briefDesc: '韩系抒情与舞曲双栖歌手，舞台表现力出众。' },
    { id: 9018, name: '朴志勋', alias: 'Park Jihun', area: 4, initial: 'P', musicSize: 46, albumSize: 5, mvSize: 10, briefDesc: 'R&B 创作歌手，擅长细腻的转音与和声编排。' }
  ];
  /* 离线演示歌手使用本地 SVG 渐变头像 fallback (coverImg 自动处理 onerror) */

  var LOCAL_PLAYLIST_DEFS = [
    { id: 7001, name: '深夜独处：把世界调成静音', tags: ['流行', '轻音乐'], playCount: 1286000, creator: '绿音编辑部', desc: '给深夜还醒着的人，一小时的温柔缓冲。' },
    { id: 7002, name: '通勤路上的电子脉冲', tags: ['电子'], playCount: 864000, creator: '霓虹电台', desc: '地铁进站的那一下，正好踩在鼓点上。' },
    { id: 7003, name: '民谣与旧时光', tags: ['民谣'], playCount: 2130000, creator: '慢速列车', desc: '木吉他、晚风，还有没寄出的信。' },
    { id: 7004, name: '摇滚不死：车库现场', tags: ['摇滚'], playCount: 532000, creator: '失真音墙', desc: '把音量拧到最大，让失真替你说话。' },
    { id: 7005, name: '古风入画：一曲山河', tags: ['古风'], playCount: 1680000, creator: '青衫客', desc: '笛声起处，山河入梦。' },
    { id: 7006, name: '说唱现场：押韵的夜', tags: ['说唱'], playCount: 745000, creator: '地下八英里', desc: '节奏与押韵撑起的城市夜行。' },
    { id: 7007, name: '轻音乐：写给失眠的你', tags: ['轻音乐'], playCount: 3010000, creator: '白噪音研究所', desc: '钢琴与雨声，刚好盖住世界的噪音。' },
    { id: 7008, name: '爵士小酒馆', tags: ['爵士'], playCount: 412000, creator: '蓝调午夜', desc: '萨克斯、冰块与昏黄灯光。' },
    { id: 7009, name: 'ACG 燃曲：热血不散场', tags: ['ACG'], playCount: 2580000, creator: '次元放映厅', desc: '前奏一响，青春就回来了。' },
    { id: 7010, name: '流行热榜：循环一整天', tags: ['流行'], playCount: 5420000, creator: '绿音榜单', desc: '当下最上头的旋律都在这。' },
    { id: 7011, name: '电子氛围：赛博雨夜', tags: ['电子'], playCount: 936000, creator: '霓虹电台', desc: '合成器铺开的未来都市。' },
    { id: 7012, name: '民谣在路上', tags: ['民谣'], playCount: 678000, creator: '慢速列车', desc: '背着吉他，一直往东走。' },
    { id: 7013, name: '轻音乐：午后咖啡馆', tags: ['轻音乐'], playCount: 1540000, creator: '白噪音研究所', desc: '阳光斜斜地落在杯沿。' },
    { id: 7014, name: '古风纯音：松间明月', tags: ['古风'], playCount: 823000, creator: '青衫客', desc: '古琴与箫声，照见一轮明月。' },
    { id: 7015, name: 'ACG 治愈：温柔的二次元', tags: ['ACG'], playCount: 1120000, creator: '次元放映厅', desc: '被温柔击中的每一个瞬间。' }
  ];

  var localArtistCache = null;
  var localPlaylistCache = null;

  function localArtistList() {
    if (localArtistCache) return localArtistCache;
    localArtistCache = LOCAL_ARTIST_DEFS.map(function (a) {
      return {
        id: a.id, name: a.name, alias: a.alias, area: a.area, initial: a.initial,
        musicSize: a.musicSize, albumSize: a.albumSize, mvSize: a.mvSize,
        briefDesc: a.briefDesc, followed: false,
        cover: coverFor('singer:' + a.name, a.name.charAt(0))
      };
    });
    return localArtistCache;
  }

  function localPlaylistList() {
    if (localPlaylistCache) return localPlaylistCache;
    localPlaylistCache = LOCAL_PLAYLIST_DEFS.map(function (p) {
      return {
        id: p.id, name: p.name, tags: p.tags.slice(),
        playCount: p.playCount, creator: p.creator, description: p.desc,
        trackCount: 8, local: true,
        cover: coverFor('playlist:' + p.id, p.name.charAt(0))
      };
    });
    return localPlaylistCache;
  }

  function localArtistDetailById(id) {
    var ar = localArtistList().filter(function (x) { return String(x.id) === String(id); })[0];
    if (!ar) return null;
    var pool = (GT.Local && GT.Local.tracks()) ? GT.Local.tracks() : [];
    var songs = pool.map(function (t, i) {
      return {
        id: 'lc_ar_' + ar.id + '_' + i,
        name: t.title,
        artistNames: ar.name,
        albumName: t.album,
        cover: coverFor('song:' + ar.id + ':' + t.id, (t.title || '?').charAt(0)),
        duration: t.duration,
        fee: (i % 5 === 0) ? 1 : 0,
        mvId: (i % 6 === 1) ? 1 : 0,
        src: t.src
      };
    });
    var albums = [];
    pool.forEach(function (t) {
      var found = albums.filter(function (x) { return x.name === t.album; })[0];
      if (found) { found.songCount++; return; }
      albums.push({ id: 'lc_alb_' + ar.id + '_' + albums.length, name: t.album, songCount: 1 });
    });
    albums.forEach(function (al, i) {
      al.cover = coverFor('album:' + ar.id + ':' + al.name, (al.name || '?').charAt(0));
      al.publishTime = Date.UTC(2024 + (i % 3), (i * 3) % 12, 12);
    });
    return { artist: ar, hotSongs: songs, albums: albums, local: true };
  }

  function localPlaylistDetail(id) {
    var pl = localPlaylistList().filter(function (p) { return String(p.id) === String(id); })[0];
    if (!pl) return null;
    var pool = (GT.Local && GT.Local.tracks()) ? GT.Local.tracks() : [];
    var start = pool.length ? (pl.id * 3) % pool.length : 0;
    var tracks = [];
    for (var i = 0; i < Math.min(8, pool.length); i++) tracks.push(pool[(start + i) % pool.length]);
    return {
      id: pl.id, name: pl.name, cover: pl.cover, description: pl.description,
      playCount: pl.playCount, trackCount: tracks.length, tags: pl.tags, creator: pl.creator,
      tracks: tracks, local: true
    };
  }

  function normalizeSong(raw, isLocal) {
    if (!raw) return null;
    var t;
    if (isLocal) {
      t = registerTrack({
        id: raw.id, source: 'local', title: raw.name, artist: raw.artistNames, album: raw.albumName,
        duration: raw.duration, art: raw.cover, artLarge: raw.cover, src: raw.src, preview: false
      });
    } else if (Online) {
      t = registerTrack(Online.toTrack(raw));
    }
    if (!t) return null;
    return {
      t: t,
      vip: !!(raw && (raw.fee === 1 || raw.fee === 4)),
      mv: !!(raw && (raw.mvId || raw.mv))
    };
  }

  /* 通用在线歌曲行 (歌手热门歌曲 / 歌单曲目 / 新歌速递) */
  function makeSongRow(item, index, opts) {
    opts = opts || {};
    var t = item.t;
    var row = document.createElement('div');
    row.className = 'onl-row';
    row.setAttribute('data-id', t.id);

    var idx = document.createElement('span');
    idx.className = 'onl-row__idx';
    idx.textContent = String(index + 1);

    var cov = document.createElement('div');
    cov.className = 'onl-row__cover';
    cov.appendChild(coverImg(t.art, 'song:' + t.id, (t.title || '?').charAt(0)));

    var nameWrap = document.createElement('div');
    nameWrap.className = 'onl-row__name';
    var title = document.createElement('b');
    title.className = 'onl-row__title';
    title.textContent = t.title;
    nameWrap.appendChild(title);
    if (item.vip) {
      var vb = document.createElement('i');
      vb.className = 'onl-badge onl-badge--vip';
      vb.textContent = 'VIP';
      nameWrap.appendChild(vb);
    }
    if (item.mv) {
      var mb = document.createElement('i');
      mb.className = 'onl-badge onl-badge--mv';
      mb.textContent = 'MV';
      nameWrap.appendChild(mb);
    }

    var artist = document.createElement('span');
    artist.className = 'onl-row__artist';
    artist.textContent = t.artist || '';

    var album = document.createElement('span');
    album.className = 'onl-row__album';
    album.textContent = t.album || '';

    var dur = document.createElement('span');
    dur.className = 'onl-row__dur';
    dur.textContent = fmtTime(t.duration);

    var play = document.createElement('button');
    play.type = 'button';
    play.className = 'onl-row__play';
    play.setAttribute('aria-label', '播放 ' + t.title);
    play.innerHTML = rowIconLayersHTML();
    play.addEventListener('click', function (e) {
      e.stopPropagation();
      if (opts.onPlay) opts.onPlay(index);
    });

    row.appendChild(idx);
    row.appendChild(cov);
    row.appendChild(nameWrap);
    row.appendChild(artist);
    row.appendChild(album);
    row.appendChild(dur);
    row.appendChild(play);
    row.addEventListener('click', function () { if (opts.onPlay) opts.onPlay(index); });
    if (opts.dblclickAll) {
      row.addEventListener('dblclick', function (e) {
        e.preventDefault();
        if (opts.onPlayAll) opts.onPlayAll();
      });
    }
    return row;
  }

  function playAllItems(items) {
    var ids = items.map(function (x) { return x.t ? x.t.id : x; }).filter(Boolean);
    if (!ids.length) { toast('暂无可播放歌曲'); return; }
    P.setQueue(ids, 0);
  }

  /* ---------- 歌手列表页 ---------- */

  var SNG_AREAS = [
    { v: -1, label: '全部' }, { v: 1, label: '华语' }, { v: 2, label: '欧美' }, { v: 3, label: '日本' }, { v: 4, label: '韩国' }
  ];
  var SNG_LETTERS = (function () {
    var arr = ['-1'];
    for (var c = 65; c <= 90; c++) arr.push(String.fromCharCode(c));
    arr.push('#');
    return arr;
  })();

  function singersKey() { return state.sng.area + '|' + state.sng.initial; }

  function renderSingersView() {
    if (!$('#singersView')) return;
    var sngSig = [
      state.sng.key, state.sng.area, state.sng.initial, state.sng.offset,
      state.sng.items.length, state.sng.more ? 1 : 0, state.sng.loading ? 1 : 0, state.sng.loaded ? 1 : 0
    ].join('|');
    if (state.sng._paintSig === sngSig) return;
    state.sng._paintSig = sngSig;
    renderSingersHero();
    renderSingersFilters();
    if (state.sng.loading && state.sng.key === singersKey()) return;
    if (state.sng.loaded && state.sng.key === singersKey()) {
      renderSingersNotice();
      renderSingersGrid();
      renderSingersMore();
      return;
    }
    loadSingers(true);
  }

  function loadSingers(reset) {
    if (reset) {
      state.sng.offset = 0;
      state.sng.items = [];
      state.sng.more = false;
      state.sng.offline = false;
      state.sng.loaded = false;
      state.sng.key = singersKey();
    }
    var seq = ++state.sng.seq;
    state.sng.loading = true;
    var area = state.sng.area, initial = state.sng.initial, offset = state.sng.offset;
    if (reset) {
      renderSingersNotice();
      showSngSkeleton(12);
      var moreBox = $('#singersMore');
      if (moreBox) moreBox.innerHTML = '';
    } else {
      var mb = $('#singersMore');
      if (mb) mb.innerHTML = '<span class="sng-loading">加载中…</span>';
    }
    backendReady().then(function (on) {
      if (seq !== state.sng.seq) return;
      if (!on || !Online) { applySingersFallback(seq); return; }
      return Online.artists(area, initial, 30, offset).then(function (res) {
        if (seq !== state.sng.seq) return;
        var list = (res && res.list) || [];
        state.sng.items = reset ? list : state.sng.items.concat(list);
        state.sng.more = !!(res && res.more);
        state.sng.offline = false;
        state.sng.loaded = true;
        state.sng.loading = false;
        state.sng.offset = offset + list.length;
        paintSingers();
      }).catch(function () {
        if (seq !== state.sng.seq) return;
        applySingersFallback(seq);
      });
    });
  }

  function applySingersFallback(seq) {
    if (seq !== state.sng.seq) return;
    state.sng.offline = true;
    state.sng.more = false;
    state.sng.loaded = true;
    state.sng.loading = false;
    state.sng.items = localArtistList().filter(function (a) {
      var okArea = state.sng.area === -1 || a.area === state.sng.area;
      var okInit = state.sng.initial === -1 || a.initial === state.sng.initial;
      return okArea && okInit;
    });
    state.sng.offset = state.sng.items.length;
    paintSingers();
  }

  function paintSingers() {
    renderSingersHero();
    renderSingersFilters();
    renderSingersNotice();
    renderSingersGrid();
    renderSingersMore();
    observeView('#singersView');
  }

  function renderSingersHero() {
    var box = $('#singersHero');
    if (!box) return;
    var pool = state.sng.items.length ? state.sng.items : localArtistList();
    var tiles = [];
    var seen = Object.create(null);
    pool.forEach(function (a) {
      if (tiles.length < 12 && a && a.name && !seen[a.name]) { seen[a.name] = 1; tiles.push(a); }
    });
    var extra = localArtistList();
    for (var i = 0; tiles.length < 12 && i < 40; i++) {
      var ea = extra[i % extra.length];
      var nm = ea.name + (i >= extra.length ? ' #' + i : '');
      if (!seen[nm]) { seen[nm] = 1; tiles.push({ name: nm, cover: coverFor('hero:' + nm, ea.name.charAt(0)) }); }
    }
    box.innerHTML = '';
    var copy = document.createElement('div');
    copy.className = 'sng-hero__copy';
    var eyebrow = document.createElement('span');
    eyebrow.className = 'sng-hero__eyebrow';
    eyebrow.textContent = 'GreenTune Artists';
    var title = document.createElement('h2');
    title.className = 'sng-hero__title';
    title.textContent = '万千歌手，尽在眼前';
    var sub = document.createElement('p');
    sub.className = 'sng-hero__sub';
    sub.textContent = '登录查看你关注的歌手';
    copy.appendChild(eyebrow);
    copy.appendChild(title);
    copy.appendChild(sub);
    var mosaic = document.createElement('div');
    mosaic.className = 'sng-hero__mosaic';
    tiles.slice(0, 12).forEach(function (a) {
      var cell = document.createElement('div');
      cell.className = 'sng-hero__cell';
      cell.appendChild(coverImg(a.cover, 'hero:' + a.name, (a.name || '?').charAt(0), 'sng-hero__img'));
      mosaic.appendChild(cell);
    });
    box.appendChild(copy);
    box.appendChild(mosaic);
  }

  function renderSingersFilters() {
    var box = $('#singersFilters');
    if (!box) return;
    box.innerHTML = '';

    var row1 = document.createElement('div');
    row1.className = 'sng-filter-row';
    var lb1 = document.createElement('span');
    lb1.className = 'sng-filter-label';
    lb1.textContent = '地区';
    var tabs = document.createElement('div');
    tabs.className = 'sng-tabs';
    SNG_AREAS.forEach(function (ar) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sng-tab' + (state.sng.area === ar.v ? ' is-active' : '');
      b.textContent = ar.label;
      b.addEventListener('click', function () {
        if (state.sng.area === ar.v) return;
        state.sng.area = ar.v;
        loadSingers(true);
      });
      tabs.appendChild(b);
    });
    row1.appendChild(lb1);
    row1.appendChild(tabs);

    var row2 = document.createElement('div');
    row2.className = 'sng-filter-row';
    var lb2 = document.createElement('span');
    lb2.className = 'sng-filter-label';
    lb2.textContent = '字母';
    var letters = document.createElement('div');
    letters.className = 'sng-letters';
    SNG_LETTERS.forEach(function (val) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sng-letter' + (String(state.sng.initial) === val ? ' is-active' : '');
      b.textContent = val === '-1' ? '全部' : val;
      b.addEventListener('click', function () {
        var next = val === '-1' ? -1 : val;
        if (state.sng.initial === next) return;
        state.sng.initial = next;
        loadSingers(true);
      });
      letters.appendChild(b);
    });
    row2.appendChild(lb2);
    row2.appendChild(letters);

    box.appendChild(row1);
    box.appendChild(row2);
  }

  function renderSingersNotice() {
    var el = $('#singersNotice');
    if (!el) return;
    if (state.sng.offline) {
      if (IS_PUBLIC_WEB) { el.hidden = true; el.textContent = ''; return; }
      el.textContent = '在线曲库暂不可用 · 请检查网络后重试';
      el.hidden = false;
    } else {
      el.hidden = true;
      el.textContent = '';
    }
  }

  function showSngSkeleton(n) {
    var grid = $('#singersGrid');
    if (!grid) return;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="sng-card sng-card--sk">' +
        '<span class="sng-sk sng-sk--art"></span>' +
        '<span class="sng-sk sng-sk--line"></span>' +
        '<span class="sng-sk sng-sk--line sm"></span></div>';
    }
    grid.innerHTML = html;
  }

  function renderSingersGrid() {
    var grid = $('#singersGrid');
    if (!grid) return;
    grid.innerHTML = '';
    if (!state.sng.items.length) {
      var p = document.createElement('p');
      p.className = 'empty';
      p.textContent = state.sng.offline ? '当前筛选条件下暂无更多歌手' : '暂无歌手数据';
      grid.appendChild(p);
      return;
    }
    state.sng.items.forEach(function (a) {
      var card = document.createElement('article');
      card.className = 'sng-card fx-reveal';
      card.setAttribute('data-id', a.id);

      var art = document.createElement('div');
      // m 批：头像加载期/失败时显示稳定色相的首字渐变占位，消灭死灰块；真图加载后淡入覆盖
      var initial = String(a.name || '?').trim().charAt(0) || '?';
      art.className = 'sng-card__art sng-card__art--ph';
      art.style.setProperty('--sng-hue', String(Math.abs(hash('singer:' + (a.name || a.id))) % 360));
      var ph = document.createElement('span');
      ph.className = 'sng-card__ph';
      ph.setAttribute('aria-hidden', 'true');
      ph.textContent = initial;
      art.appendChild(ph);
      var sImg = coverImg(a.cover, 'singer:' + a.name, initial, 'sng-card__img');
      sImg.addEventListener('load', function () { this.classList.add('is-loaded'); });
      if (sImg.complete && sImg.naturalWidth > 0) sImg.classList.add('is-loaded');
      art.appendChild(sImg);
      var play = document.createElement('button');
      play.type = 'button';
      play.className = 'sng-card__play';
      play.setAttribute('aria-label', '播放 ' + a.name + ' 的热门歌曲');
      play.innerHTML = icon('play');
      play.addEventListener('click', function (e) {
        e.stopPropagation();
        goArtist(a.id, true);
      });
      art.appendChild(play);

      var name = document.createElement('h3');
      name.className = 'sng-card__name';
      name.textContent = brandText(a.name) || '未知歌手';
      var alias = document.createElement('p');
      alias.className = 'sng-card__alias';
      alias.textContent = a.alias || areaLabel(a.area);
      var meta = document.createElement('p');
      meta.className = 'sng-card__meta';
      meta.textContent = '单曲 ' + (a.musicSize || 0) + ' · 专辑 ' + (a.albumSize || 0);

      card.appendChild(art);
      card.appendChild(name);
      card.appendChild(alias);
      card.appendChild(meta);
      card.addEventListener('click', function () { goArtist(a.id); });
      grid.appendChild(card);
    });
  }

  function renderSingersMore() {
    var box = $('#singersMore');
    if (!box) return;
    box.innerHTML = '';
    if (state.sng.loading) return;
    if (state.sng.offline) {
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn--ghost';
      retry.textContent = '重试在线加载';
      retry.addEventListener('click', function () { loadSingers(true); });
      box.appendChild(retry);
      return;
    }
    if (state.sng.more) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--ghost';
      btn.textContent = '加载更多';
      btn.addEventListener('click', function () { loadSingers(false); });
      box.appendChild(btn);
    }
  }

  function goArtist(id, autoplay) {
    state.srt.autoplay = !!autoplay;
    var h = '#artist/' + id;
    if (location.hash === h) {
      if (state.srt.loading && state.srt.id === String(id)) return;
      if (state.srt.id === String(id) && state.srt.data) { paintArtistDetail(); return; }
      renderArtistView(id);
    } else {
      location.hash = h;
    }
  }

  /* ---------- 歌手详情页 ---------- */

  function artistFollowObj(ar, coverSrc, isLocal) {
    return {
      artist: ar.name,
      artistId: (isLocal ? 'lc_' : 'ne_') + ar.id,
      art: coverSrc,
      artLarge: coverSrc,
      source: isLocal ? 'local' : 'netease'
    };
  }

  function renderArtistSkeleton() {
    var box = $('#artistDetail');
    if (!box) return;
    box.innerHTML = '<div class="srt-hero">' +
      '<span class="sng-sk srt-sk--avatar"></span>' +
      '<div class="srt-hero__meta">' +
        '<span class="sng-sk srt-sk--line" style="width:38%"></span>' +
        '<span class="sng-sk srt-sk--line" style="width:62%"></span>' +
        '<span class="sng-sk srt-sk--line" style="width:46%"></span>' +
      '</div></div>';
  }

  function renderArtistError() {
    var box = $('#artistDetail');
    if (!box) return;
    box.innerHTML = '';
    var back = document.createElement('button');
    back.type = 'button';
    back.className = 'srt-back';
    back.textContent = '← 返回歌手列表';
    back.addEventListener('click', function () { location.hash = '#singers'; });
    box.appendChild(back);
    var p = document.createElement('p');
    p.className = 'empty';
    p.textContent = '歌手信息加载失败或不存在。';
    box.appendChild(p);
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn--ghost';
    retry.textContent = '重试';
    retry.addEventListener('click', function () {
      var id = state.srt.id;
      state.srt.data = null;
      state.srt.loading = false;
      renderArtistView(id);
    });
    box.appendChild(retry);
  }

  function renderArtistView(id) {
    if (!id) { location.hash = '#singers'; return; }
    id = String(id);
    var box = $('#artistDetail');
    if (!box) return;
    if (state.srt.loading && state.srt.id === id) return;
    if (state.srt.id === id && state.srt.data) { paintArtistDetail(); return; }
    state.srt.id = id;
    state.srt.data = null;
    state.srt.loading = true;
    var seq = ++state.srt.seq;
    renderArtistSkeleton();
    backendReady().then(function (on) {
      if (seq !== state.srt.seq) return;
      if (!on || !Online) {
        state.srt.data = localArtistDetailById(id);
        state.srt.loading = false;
        if (state.srt.data) paintArtistDetail(); else renderArtistError();
        return;
      }
      return Online.artist(id).then(function (data) {
        if (seq !== state.srt.seq) return;
        if (!data || !data.artist) throw new Error('empty');
        state.srt.data = data;
        state.srt.loading = false;
        paintArtistDetail();
      }).catch(function () {
        if (seq !== state.srt.seq) return;
        state.srt.data = localArtistDetailById(id);
        state.srt.loading = false;
        if (state.srt.data) paintArtistDetail(); else renderArtistError();
      });
    });
  }

  function paintArtistDetail() {
    var box = $('#artistDetail');
    var data = state.srt.data;
    if (!box || !data) return;
    var ar = data.artist || {};
    var isLocal = !!data.local;
    var coverSrc = ar.cover || coverFor('singer:' + (ar.name || ''), (ar.name || '?').charAt(0));

    var items = [];
    (data.hotSongs || []).forEach(function (raw) {
      var it = normalizeSong(raw, isLocal);
      if (it) items.push(it);
    });
    var albums = data.albums || [];

    box.innerHTML = '';

    var back = document.createElement('button');
    back.type = 'button';
    back.className = 'srt-back';
    back.textContent = '← 返回歌手列表';
    back.addEventListener('click', function () { location.hash = '#singers'; });
    box.appendChild(back);

    var hero = document.createElement('div');
    hero.className = 'srt-hero fx-reveal';
    var avatar = document.createElement('div');
    avatar.className = 'srt-hero__avatar';
    avatar.appendChild(coverImg(coverSrc, 'singer:' + (ar.name || ''), (ar.name || '?').charAt(0)));

    var meta = document.createElement('div');
    meta.className = 'srt-hero__meta';
    var nameEl = document.createElement('h2');
    nameEl.className = 'srt-hero__name';
    nameEl.textContent = ar.name || '未知歌手';
    meta.appendChild(nameEl);
    var subParts = [];
    if (ar.alias) subParts.push(ar.alias);
    if (ar.area) subParts.push(areaLabel(ar.area));
    if (subParts.length) {
      var sub = document.createElement('p');
      sub.className = 'srt-hero__sub';
      sub.textContent = subParts.join(' · ');
      meta.appendChild(sub);
    }
    if (ar.briefDesc) {
      var desc = document.createElement('p');
      desc.className = 'srt-hero__desc';
      desc.textContent = ar.briefDesc;
      meta.appendChild(desc);
    }
    var stats = document.createElement('div');
    stats.className = 'srt-stats';
    [['单曲', ar.musicSize || 0], ['专辑', ar.albumSize || 0], ['MV', ar.mvSize || 0]].forEach(function (pair) {
      var st = document.createElement('div');
      st.className = 'srt-stat';
      var b = document.createElement('b');
      b.textContent = String(pair[1]);
      var sp = document.createElement('span');
      sp.textContent = pair[0];
      st.appendChild(b);
      st.appendChild(sp);
      stats.appendChild(st);
    });
    meta.appendChild(stats);

    var actions = document.createElement('div');
    actions.className = 'srt-actions';
    var playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn btn--neon';
    playBtn.textContent = '▶ 播放热门歌曲';
    playBtn.addEventListener('click', function () { playAllItems(items); });
    var followObj = artistFollowObj(ar, coverSrc, isLocal);
    var followBtn = document.createElement('button');
    followBtn.type = 'button';
    followBtn.className = 'srt-follow';
    function paintFollow() {
      var on = isFollowed(followObj);
      followBtn.textContent = on ? '✓ 已关注' : '＋ 关注';
      followBtn.classList.toggle('is-following', on);
    }
    paintFollow();
    followBtn.addEventListener('click', function () {
      toggleFollow(followObj);
      paintFollow();
    });
    actions.appendChild(playBtn);
    actions.appendChild(followBtn);

    hero.appendChild(avatar);
    hero.appendChild(meta);
    hero.appendChild(actions);
    box.appendChild(hero);

    // 热门歌曲
    var secSongs = document.createElement('div');
    secSongs.className = 'srt-section';
    var hSongs = document.createElement('h3');
    hSongs.className = 'srt-section__title';
    hSongs.textContent = '热门歌曲';
    secSongs.appendChild(hSongs);
    var songsBox = document.createElement('div');
    songsBox.className = 'srt-songs';
    if (!items.length) {
      var emp = document.createElement('p');
      emp.className = 'srt-empty';
      emp.textContent = '暂无热门歌曲';
      songsBox.appendChild(emp);
    } else {
      var ids = items.map(function (x) { return x.t.id; });
      items.forEach(function (it, i) {
        songsBox.appendChild(makeSongRow(it, i, {
          onPlay: function (idx) { P.setQueue(ids, idx); },
          dblclickAll: true,
          onPlayAll: function () { P.setQueue(ids, 0); }
        }));
      });
    }
    secSongs.appendChild(songsBox);
    box.appendChild(secSongs);

    // 专辑
    var secAlb = document.createElement('div');
    secAlb.className = 'srt-section';
    var hAlb = document.createElement('h3');
    hAlb.className = 'srt-section__title';
    hAlb.textContent = '专辑';
    secAlb.appendChild(hAlb);
    var albRow = document.createElement('div');
    albRow.className = 'srt-albums';
    if (!albums.length) {
      var empA = document.createElement('p');
      empA.className = 'srt-empty';
      empA.textContent = '暂无公开专辑';
      albRow.appendChild(empA);
    } else {
      albums.forEach(function (al) {
        var card = document.createElement('div');
        card.className = 'srt-album';
        var art = document.createElement('div');
        art.className = 'srt-album__art';
        art.appendChild(coverImg(al.cover, 'album:' + (ar.id || '') + ':' + (al.name || ''), (al.name || '?').charAt(0)));
        var nm = document.createElement('p');
        nm.className = 'srt-album__name';
        nm.textContent = al.name || '未知专辑';
        var mt = document.createElement('p');
        mt.className = 'srt-album__meta';
        var yr = '';
        if (al.publishTime) {
          yr = typeof al.publishTime === 'number'
            ? String(new Date(al.publishTime).getFullYear())
            : String(al.publishTime).slice(0, 4);
        }
        mt.textContent = (al.songCount || 0) + ' 首' + (yr && yr !== 'NaN' ? ' · ' + yr : '');
        card.appendChild(art);
        card.appendChild(nm);
        card.appendChild(mt);
        albRow.appendChild(card);
      });
    }
    secAlb.appendChild(albRow);
    box.appendChild(secAlb);

    highlightCurrent();
    observeView(box);

    if (state.srt.autoplay) {
      state.srt.autoplay = false;
      if (items.length) P.setQueue(items.map(function (x) { return x.t.id; }), 0);
    }
  }

  /* ---------- 歌单广场 ---------- */

  var PLQ_CATS = ['全部', '流行', '摇滚', '民谣', '电子', '古风', '说唱', '轻音乐', '爵士', 'ACG'];
  var PLQ_CAT_LABELS = { '全部': '为你推荐' };

  function renderPlaylistsView() {
    if (!$('#playlistsView')) return;
    var plqSig = [
      state.plq.key, state.plq.cat, state.plq.offset, state.plq.items.length,
      state.plq.more ? 1 : 0, state.plq.loading ? 1 : 0, state.plq.loaded ? 1 : 0
    ].join('|');
    if (state.plq._paintSig === plqSig) return;
    state.plq._paintSig = plqSig;
    renderPlqChips();
    if (state.plq.loading && state.plq.key === state.plq.cat) return;
    if (state.plq.loaded && state.plq.key === state.plq.cat) {
      renderPlqNotice();
      renderPlqGrid();
      renderPlqMore();
      return;
    }
    loadPlaylists(true);
  }

  function loadPlaylists(reset) {
    if (reset) {
      state.plq.offset = 0;
      state.plq.items = [];
      state.plq.more = false;
      state.plq.offline = false;
      state.plq.loaded = false;
      state.plq.key = state.plq.cat;
    }
    var seq = ++state.plq.seq;
    state.plq.loading = true;
    var cat = state.plq.cat, offset = state.plq.offset;
    if (reset) {
      renderPlqNotice();
      showPlqSkeleton(10);
      var moreBox = $('#playlistsMore');
      if (moreBox) moreBox.innerHTML = '';
    } else {
      var mb = $('#playlistsMore');
      if (mb) mb.innerHTML = '<span class="sng-loading">加载中…</span>';
    }
    backendReady().then(function (on) {
      if (seq !== state.plq.seq) return;
      if (!on || !Online) { applyPlqFallback(seq); return; }
      return Online.playlists(cat, 15, offset).then(function (res) {
        if (seq !== state.plq.seq) return;
        var list = (res && res.list) || [];
        state.plq.items = reset ? list : state.plq.items.concat(list);
        state.plq.more = !!(res && res.more);
        state.plq.offline = false;
        state.plq.loaded = true;
        state.plq.loading = false;
        state.plq.offset = offset + list.length;
        paintPlq();
      }).catch(function () {
        if (seq !== state.plq.seq) return;
        applyPlqFallback(seq);
      });
    });
  }

  function applyPlqFallback(seq) {
    if (seq !== state.plq.seq) return;
    state.plq.offline = true;
    state.plq.more = false;
    state.plq.loaded = true;
    state.plq.loading = false;
    var cat = state.plq.cat;
    state.plq.items = localPlaylistList().filter(function (p) {
      return cat === '全部' || p.tags.indexOf(cat) >= 0;
    });
    state.plq.offset = state.plq.items.length;
    paintPlq();
  }

  function paintPlq() {
    renderPlqChips();
    renderPlqNotice();
    renderPlqGrid();
    renderPlqMore();
    observeView('#playlistsView');
  }

  function renderPlqChips() {
    var box = $('#plqChips');
    if (!box) return;
    box.innerHTML = '';
    PLQ_CATS.forEach(function (cat) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'plq-chip' + (state.plq.cat === cat ? ' is-active' : '');
      b.textContent = PLQ_CAT_LABELS[cat] || cat;
      b.addEventListener('click', function () {
        if (state.plq.cat === cat) return;
        state.plq.cat = cat;
        renderPlqChips();
        loadPlaylists(true);
      });
      box.appendChild(b);
    });
  }

  function renderPlqNotice() {
    var el = $('#plqNotice');
    if (el) {
      if (state.plq.offline) {
        if (IS_PUBLIC_WEB) { el.hidden = true; el.textContent = ''; }
        else { el.textContent = '在线曲库暂不可用 · 请检查网络后重试'; el.hidden = false; }
      } else {
        el.hidden = true;
        el.textContent = '';
      }
    }
    var hint = $('#plqHint');
    if (hint) hint.textContent = state.plq.offline ? '' : '点击卡片查看歌单详情';
  }

  function showPlqSkeleton(n) {
    var grid = $('#playlistsGrid');
    if (!grid) return;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="plq-card plq-card--sk">' +
        '<span class="sng-sk plq-sk--art"></span>' +
        '<span class="sng-sk plq-sk--line"></span>' +
        '<span class="sng-sk plq-sk--line sm"></span></div>';
    }
    grid.innerHTML = html;
  }

  function creatorName(c) {
    if (!c) return '';
    if (typeof c === 'string') return c;
    return c.nickname || c.name || '';
  }

  function renderPlqGrid() {
    var grid = $('#playlistsGrid');
    if (!grid) return;
    grid.innerHTML = '';
    if (!state.plq.items.length) {
      var p = document.createElement('p');
      p.className = 'empty';
      p.textContent = state.plq.offline ? '该分类下暂无更多歌单' : '暂无歌单数据';
      grid.appendChild(p);
      return;
    }
    state.plq.items.forEach(function (pl) {
      var card = document.createElement('article');
      card.className = 'plq-card fx-reveal';

      var art = document.createElement('div');
      art.className = 'plq-card__art';
      var src = pl.cover || pl.coverImgUrl || '';
      art.appendChild(coverImg(src, 'playlist:' + pl.id, (pl.name || '?').charAt(0), 'plq-card__img'));
      var cnt = document.createElement('span');
      cnt.className = 'plq-card__count';
      cnt.textContent = fmtCount(pl.playCount) + ' 播放';
      var play = document.createElement('button');
      play.type = 'button';
      play.className = 'plq-card__play';
      play.setAttribute('aria-label', '播放歌单 ' + (pl.name || ''));
      play.innerHTML = icon('play');
      play.addEventListener('click', function (e) {
        e.stopPropagation();
        openPlaylistById(pl.id);
      });
      art.appendChild(cnt);
      art.appendChild(play);

      var body = document.createElement('div');
      body.className = 'plq-card__body';
      var nm = document.createElement('h3');
      nm.className = 'plq-card__name';
      nm.textContent = pl.name || '未命名歌单';
      var meta = document.createElement('p');
      meta.className = 'plq-card__meta';
      var c1 = document.createElement('span');
      c1.textContent = (pl.trackCount || 0) + ' 首';
      var c2 = document.createElement('span');
      c2.textContent = creatorName(pl.creator);
      meta.appendChild(c1);
      meta.appendChild(c2);
      body.appendChild(nm);
      body.appendChild(meta);

      card.appendChild(art);
      card.appendChild(body);
      card.addEventListener('click', function () { openPlaylistById(pl.id); });
      grid.appendChild(card);
    });
  }

  function renderPlqMore() {
    var box = $('#playlistsMore');
    if (!box) return;
    box.innerHTML = '';
    if (state.plq.loading) return;
    if (state.plq.offline) {
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn--ghost';
      retry.textContent = '重试在线加载';
      retry.addEventListener('click', function () { loadPlaylists(true); });
      box.appendChild(retry);
      return;
    }
    if (state.plq.more) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--ghost';
      btn.textContent = '加载更多';
      btn.addEventListener('click', function () { loadPlaylists(false); });
      box.appendChild(btn);
    }
  }

  function openPlaylistById(id, fromHash) {
    id = String(id);
    var h = '#playlist/' + id;
    if (!fromHash && location.hash !== h) { location.hash = h; return; }
    var modal = $('#playlistModal');
    if (!modal) return;
    state.plqModalId = id;
    var seq = ++state.plqModalSeq;
    modal.hidden = false;
    $('#scrim7').hidden = false;
    $('#plqTitle').textContent = '加载中…';
    $('#plqMeta').textContent = '';
    $('#plqDesc').textContent = '';
    $('#plqCover').innerHTML = '';
    $('#plqTracks').innerHTML = '<p class="empty">正在加载歌单…</p>';
    $('#plqPlayAll').disabled = true;

    backendReady().then(function (on) {
      if (seq !== state.plqModalSeq) return;
      if (!on || !Online) { paintPlaylistModal(localPlaylistDetail(id), seq); return; }
      return Online.playlist(id).then(function (data) {
        if (seq !== state.plqModalSeq) return;
        if (!data) throw new Error('empty');
        data.local = false;
        paintPlaylistModal(data, seq);
      }).catch(function () {
        if (seq !== state.plqModalSeq) return;
        paintPlaylistModal(localPlaylistDetail(id), seq);
      });
    });
  }

  function paintPlaylistModal(data, seq) {
    if (seq !== state.plqModalSeq) return;
    var tracksBox = $('#plqTracks');
    if (!data) {
      $('#plqTitle').textContent = '歌单不存在';
      $('#plqMeta').textContent = '';
      $('#plqDesc').textContent = '';
      tracksBox.innerHTML = '<p class="empty">未找到该歌单。</p>';
      $('#plqPlayAll').disabled = true;
      return;
    }
    var isLocal = !!data.local;
    var coverSrc = data.cover || data.coverImgUrl || coverFor('playlist:' + data.id, (data.name || '?').charAt(0));
    var coverEl = $('#plqCover');
    coverEl.innerHTML = '';
    coverEl.appendChild(coverImg(coverSrc, 'playlist:' + data.id, (data.name || '?').charAt(0)));
    $('#plqTitle').textContent = data.name || '歌单';
    var tags = Array.isArray(data.tags) ? data.tags.filter(Boolean).join(' / ') : '';
    var metaParts = [
      creatorName(data.creator),
      fmtCount(data.playCount) + ' 播放',
      (data.trackCount || (data.tracks || []).length || 0) + ' 首'
    ];
    if (tags) metaParts.push(tags);
    $('#plqMeta').textContent = metaParts.filter(Boolean).join(' · ');
    $('#plqDesc').textContent = data.description || '';

    var items = [];
    (data.tracks || []).forEach(function (raw) {
      if (!raw) return;
      var it;
      if (isLocal) {
        var cv = coverFor('pltrack:' + data.id + ':' + raw.id, (raw.title || '?').charAt(0));
        var t = registerTrack({
          id: raw.id, source: raw.source || 'local', title: raw.title, artist: raw.artist,
          album: raw.album, genre: raw.genre, duration: raw.duration, year: raw.year,
          art: cv, artLarge: cv, src: raw.src, preview: false, plays: 0, likes: 0
        });
        it = t ? { t: t, vip: false, mv: false } : null;
      } else {
        it = normalizeSong(raw, false);
      }
      if (it) items.push(it);
    });

    tracksBox.innerHTML = '';
    var ids = items.map(function (x) { return x.t.id; });
    var playAllBtn = $('#plqPlayAll');
    playAllBtn.disabled = !ids.length;
    playAllBtn.onclick = function () { if (ids.length) P.setQueue(ids, 0); };
    if (!items.length) {
      tracksBox.innerHTML = '<p class="empty">该歌单暂无可播放曲目。</p>';
      return;
    }
    items.forEach(function (it, i) {
      tracksBox.appendChild(makeSongRow(it, i, {
        onPlay: function (idx) { P.setQueue(ids, idx); }
      }));
    });
    highlightCurrent();
  }

  /* ---------- QQ 音乐歌单详情弹窗 ---------- */

  function openQqPlaylist(id) {
    var modal = $('#playlistModal');
    if (!modal) return;
    var seq = ++state.plqModalSeq;
    state.plqModalId = 'qq_' + id;
    modal.hidden = false;
    $('#scrim7').hidden = false;
    $('#plqTitle').textContent = '加载中…';
    $('#plqMeta').textContent = '';
    $('#plqDesc').textContent = '';
    $('#plqCover').innerHTML = '';
    $('#plqTracks').innerHTML = '<p class="empty">正在加载歌单…</p>';
    $('#plqPlayAll').disabled = true;

    backendReady().then(function (on) {
      if (seq !== state.plqModalSeq) return;
      if (!on || !Online) { paintQqPlaylistError(seq, '后端未连接，无法加载精选歌单'); return; }
      return Online.qqPlaylist(id).then(function (data) {
        if (seq !== state.plqModalSeq) return;
        if (!data) throw new Error('empty');
        paintQqPlaylistModal(data, seq);
      }).catch(function () {
        if (seq !== state.plqModalSeq) return;
        paintQqPlaylistError(seq, '歌单加载失败，请稍后重试');
      });
    });
  }

  function paintQqPlaylistError(seq, msg) {
    if (seq !== state.plqModalSeq) return;
    $('#plqTitle').textContent = '精选歌单';
    $('#plqMeta').textContent = '';
    $('#plqDesc').textContent = '';
    var box = $('#plqTracks');
    box.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'empty';
    p.textContent = msg;
    box.appendChild(p);
    $('#plqPlayAll').disabled = true;
  }

  function paintQqPlaylistModal(data, seq) {
    if (seq !== state.plqModalSeq) return;
    var coverSrc = data.cover || coverFor('qqplaylist:' + data.id, (data.name || '?').charAt(0));
    var coverEl = $('#plqCover');
    coverEl.innerHTML = '';
    coverEl.appendChild(coverImg(coverSrc, 'qqplaylist:' + data.id, (data.name || '?').charAt(0)));
    $('#plqTitle').textContent = brandText(data.name) || '精选歌单';
    var metaParts = [
      data.creator || '',
      fmtCount(data.playCount) + ' 播放',
      (data.trackCount || (data.tracks || []).length || 0) + ' 首'
    ];
    $('#plqMeta').textContent = metaParts.filter(Boolean).join(' · ');
    $('#plqDesc').textContent = data.description || '';

    var items = [];
    (data.tracks || []).forEach(function (raw) {
      var t = Online.qqToTrack(raw);
      if (!t) return;
      registerTrack(t);
      items.push({ t: t, vip: false, mv: false });
    });
    var tracksBox = $('#plqTracks');
    tracksBox.innerHTML = '';
    var ids = items.map(function (x) { return x.t.id; });
    var playAllBtn = $('#plqPlayAll');
    playAllBtn.disabled = !ids.length;
    playAllBtn.onclick = function () { if (ids.length) P.setQueue(ids, 0); };
    if (!items.length) {
      tracksBox.innerHTML = '<p class="empty">该歌单暂无可播放曲目。</p>';
      return;
    }
    items.forEach(function (it, i) {
      tracksBox.appendChild(makeSongRow(it, i, {
        onPlay: function (idx) { P.setQueue(ids, idx); }
      }));
    });
    highlightCurrent();
  }

  function closePlaylistModal(fromHashChange) {
    var modal = $('#playlistModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    $('#scrim7').hidden = true;
    state.plqModalId = null;
    state.plqModalSeq++;
    if (!fromHashChange && /^#playlist\//.test(location.hash)) {
      location.hash = '#playlists';
    }
  }

  /* ---------- 新歌速递 ---------- */

  function renderNewsongsView() {
    if (!$('#newsongsView')) return;
    var nwsSig = [
      state.nws.items.length, state.nws.loading ? 1 : 0, state.nws.loaded ? 1 : 0, state.nws.offline ? 1 : 0
    ].join('|');
    if (state.nws._paintSig === nwsSig) return;
    state.nws._paintSig = nwsSig;
    if (state.nws.loading) return;
    if (state.nws.loaded) {
      renderNwsNotice();
      renderNwsList();
      return;
    }
    loadNewsongs();
  }

  function loadNewsongs() {
    var seq = ++state.nws.seq;
    state.nws.loading = true;
    state.nws.loaded = false;
    state.nws.offline = false;
    showNwsSkeleton(10);
    renderNwsNotice();
    var hint = $('#nwsHint');
    if (hint) hint.textContent = '';
    backendReady().then(function (on) {
      if (seq !== state.nws.seq) return;
      if (!on || !Online) { applyNwsFallback(seq); return; }
      return Online.newSongs(30).then(function (res) {
        if (seq !== state.nws.seq) return;
        var list = (res && res.list) || [];
        state.nws.items = list.map(function (s) { return normalizeSong(s, false); }).filter(Boolean);
        state.nws.offline = false;
        state.nws.loading = false;
        state.nws.loaded = true;
        paintNws();
      }).catch(function () {
        if (seq !== state.nws.seq) return;
        applyNwsFallback(seq);
      });
    });
  }

  function applyNwsFallback(seq) {
    if (seq !== state.nws.seq) return;
    var pool = (GT.Local && GT.Local.tracks()) ? GT.Local.tracks() : [];
    state.nws.items = pool.map(function (t, i) {
      var cv = coverFor('newsong:' + t.id, (t.title || '?').charAt(0));
      var reg = registerTrack({
        id: t.id, source: 'local', title: t.title, artist: t.artist, album: t.album,
        genre: t.genre, duration: t.duration, year: t.year, art: cv, artLarge: cv,
        src: t.src, preview: false, plays: 0, likes: 0
      });
      return reg ? { t: reg, vip: (i % 5 === 0), mv: (i % 6 === 1) } : null;
    }).filter(Boolean);
    state.nws.offline = true;
    state.nws.loading = false;
    state.nws.loaded = true;
    paintNws();
  }

  function paintNws() {
    renderNwsNotice();
    renderNwsList();
    observeView('#newsongsView');
  }

  function renderNwsNotice() {
    var el = $('#nwsNotice');
    if (!el) return;
    if (state.nws.offline) {
      if (IS_PUBLIC_WEB) { el.hidden = true; el.textContent = ''; }
      else { el.textContent = '在线曲库暂不可用 · 请检查网络后重试'; el.hidden = false; }
    } else {
      el.hidden = true;
      el.textContent = '';
    }
    var hint = $('#nwsHint');
    if (hint) hint.textContent = state.nws.offline ? '' : '新歌精选 · 实时更新';
  }

  function showNwsSkeleton(n) {
    var box = $('#newsongsList');
    if (!box) return;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="onl-row onl-row--sk">' +
        '<span class="onl-sk onl-sk--idx"></span>' +
        '<span class="onl-sk onl-sk--cover"></span>' +
        '<span class="onl-sk onl-sk--text"></span>' +
        '<span class="onl-sk onl-sk--text sm onl-row__artist"></span>' +
        '<span class="onl-sk onl-sk--text sm onl-row__album"></span>' +
        '<span class="onl-sk onl-sk--dur onl-row__dur"></span>' +
        '<span></span></div>';
    }
    box.innerHTML = html;
  }

  function renderNwsList() {
    var box = $('#newsongsList');
    if (!box) return;
    box.innerHTML = '';
    if (!state.nws.items.length) {
      var p = document.createElement('p');
      p.className = 'empty';
      p.textContent = '暂无新歌数据';
      box.appendChild(p);
      return;
    }
    var ids = state.nws.items.map(function (x) { return x.t.id; });
    state.nws.items.forEach(function (it, i) {
      box.appendChild(makeSongRow(it, i, {
        onPlay: function (idx) { P.setQueue(ids, idx); }
      }));
    });
    highlightCurrent();
  }

  /* ---------- 网易云热歌 Tab ---------- */

  function loadNeteaseHot() {
    if (!A || !A.online || !Online) {
      toast('热歌精选需后端在线');
      return;
    }
    var prevTab = state.tab;
    showSkeleton($('#trackList'), 8);
    Online.charts().then(function (res) {
      var charts = (res && res.list) || [];
      var pick = charts.filter(function (c) { return String(c.id) === '3778678'; })[0] || charts[0];
      var tracks = (pick && pick.tracks) || [];
      if (!tracks.length) throw new Error('empty');
      var reg = tracks.slice(0, 50).map(function (s) { return registerTrack(Online.toTrack(s)); }).filter(Boolean);
      if (!reg.length) throw new Error('empty');
      state.tab = 'netease';
      state.remoteSearch = false;
      state.keyword = '';
      state.tracks = reg;
      setTabs();
      renderTracks();
      renderRank();
      renderOfflineNote();
    }).catch(function () {
      state.tab = prevTab;
      setTabs();
      renderTracks();
      toast('热歌精选需后端在线');
    });
  }

  /* ---------- 搜索面板: 网易云音乐分组 ---------- */

  var spNeteaseSeq = 0;

  function searchPanelNetease(kw) {
    var box = $('#spNetease');
    if (!box) return;
    kw = String(kw || '').trim();
    if (!kw || !A || !A.online || !Online) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    var seq = ++spNeteaseSeq;
    box.hidden = false;
    box.innerHTML = '<p class="sp-label">热歌精选</p><p class="onl-sp__hint">搜索中…</p>';
    Online.search(kw, 12).then(function (res) {
      if (seq !== spNeteaseSeq) return;
      var songs = (res && res.songs) || [];
      if (!songs.length) {
        box.innerHTML = '<p class="sp-label">热歌精选</p><p class="onl-sp__hint">暂无匹配结果</p>';
        return;
      }
      renderNeteasePanel(box, songs);
    }).catch(function () {
      if (seq !== spNeteaseSeq) return;
      box.hidden = true;
      box.innerHTML = '';
    });
  }

  function renderNeteasePanel(box, songs) {
    box.innerHTML = '';
    var label = document.createElement('p');
    label.className = 'sp-label';
    label.textContent = '热歌精选';
    box.appendChild(label);
    var listEl = document.createElement('div');
    listEl.className = 'onl-sp__list';
    var items = songs.map(function (s) { return normalizeSong(s, false); }).filter(Boolean);
    var ids = items.map(function (x) { return x.t.id; });
    items.forEach(function (it, i) {
      var t = it.t;
      var row = document.createElement('div');
      row.className = 'onl-sp-row';
      row.setAttribute('data-id', t.id);
      var cov = document.createElement('div');
      cov.className = 'onl-sp-row__cover';
      cov.appendChild(coverImg(t.art, 'song:' + t.id, (t.title || '?').charAt(0)));
      var meta = document.createElement('div');
      meta.className = 'onl-sp-row__meta';
      var nm = document.createElement('p');
      nm.className = 'onl-sp-row__name';
      nm.textContent = t.title;
      var ar = document.createElement('p');
      ar.className = 'onl-sp-row__artist';
      ar.textContent = t.artist;
      meta.appendChild(nm);
      meta.appendChild(ar);
      var dur = document.createElement('span');
      dur.className = 'onl-sp-row__dur';
      dur.textContent = fmtTime(t.duration);
      row.appendChild(cov);
      row.appendChild(meta);
      row.appendChild(dur);
      row.addEventListener('click', function () {
        $('#searchPanel').hidden = true;
        P.setQueue(ids, i);
      });
      listEl.appendChild(row);
    });
    box.appendChild(listEl);
  }

  /* ============ 评论（本地演示 + 热评池） ============ */

  var COMMENT_POOL = [
    { u: '夜航员', t: '戴上耳机，世界就调成静音了。' },
    { u: '苏打绿不绿', t: '副歌进来的瞬间，鸡皮疙瘩起来了。' },
    { u: '凌晨四点的猫', t: '单曲循环第 108 遍，依然会心动。' },
    { u: '旧CD收藏家', t: '这个编曲放在十年前也是前卫的。' },
    { u: '雨天要逃跑', t: '前奏一响，眼泪先于记忆到达。' },
    { u: '贝斯手老K', t: '低音线太干净了，混音师加鸡腿。' },
    { u: '地铁诗人', t: '把这首歌放进我的通勤歌单，刚刚好。' },
    { u: '白噪音爱好者', t: '间奏那几秒的留白，是整首歌最贵的部分。' },
    { u: '过期凤梨罐头', t: '有些歌听不懂是幸运，听懂了是经历。' },
    { u: '合成器玩家', t: '这个 pad 音色太梦幻了，求插件预设。' },
    { u: '山顶洞人', t: '歌词写进了心里，歌手是不是偷看了我的日记？' },
    { u: '咖啡因过量', t: '适合加班到深夜时听，也适合辞职那天听。' }
  ];

  function mockComments(track) {
    var seed = hash(track.id + '|' + track.title);
    var out = [];
    for (var i = 0; i < 6; i++) {
      var c = COMMENT_POOL[(seed + i * 5) % COMMENT_POOL.length];
      out.push({
        id: 'm' + i, u: c.u, t: c.t,
        likes: ((seed >> (i * 3)) % 860) + 15,
        hot: i < 2, mine: false
      });
    }
    return out;
  }

  var commentState = { track: null, server: [] };

  function openComment(track) {
    if (!track) { toast('先播放一首歌曲'); return; }
    commentState.track = track;
    commentState.server = [];
    $('#commentModal').hidden = false;
    $('#scrim4').hidden = false;
    $('#cmTitle').textContent = track.title;
    $('#cmArtist').textContent = track.artist;
    var cover = $('#cmCover');
    cover.style.background = 'linear-gradient(135deg,' + track.c1 + ',' + track.c2 + ')';
    cover.innerHTML = track.art ? '<img src="' + track.art + '" alt="专辑封面">' : '';
    renderComments();
    loadServerComments(track);
  }

  /** 后端在线: 拉取该曲服务器评论, 成功则重渲(失败静默回退本地) */
  function loadServerComments(track) {
    if (!A || !A.online || !track) return;
    var sid = serverSongId(track);
    if (sid == null) return;
    A.comments(sid).then(function (rows) {
      var me = A.getUser();
      var arr = Array.isArray(rows) ? rows : ((rows && rows.list) || []);
      commentState.server = arr.map(function (c, idx) {
        return {
          id: 'svc_' + c.id,
          seq: idx,
          u: c.nickname || ('用户' + c.user_id),
          t: c.content,
          likes: c.like_count || 0,
          hot: false,
          svc: true,
          mine: !!(me && c.user_id === me.id)
        };
      });
      if (commentState.track === track) renderComments();
    }).catch(function () {});
  }
  function closeComment() {
    $('#commentModal').hidden = true;
    $('#scrim4').hidden = true;
  }

  function userComments(id) {
    var all = store.get('comments', {});
    return all[id] || [];
  }

  function renderComments() {
    var track = commentState.track;
    if (!track) return;
    var liked = store.get('commentLikes', {});
    var list = commentState.server.concat(mockComments(track)).concat(userComments(track.id).map(function (c) {
      return { id: 'u' + c.at, u: c.u, t: c.t, likes: c.likes || 0, hot: false, mine: true };
    }));
    // 服务器真实评论置顶(新→旧), 其余按热评+点赞排序
    list.sort(function (a, b) {
      var sa = a.svc ? 1e9 - (a.seq || 0) : 0, sb = b.svc ? 1e9 - (b.seq || 0) : 0;
      if (sa !== sb) return sb - sa;
      return (b.hot ? 10000 : 0) + b.likes - ((a.hot ? 10000 : 0) + a.likes);
    });
    var box = $('#cmList');
    box.innerHTML = '';
    // P0 2026-12-29: 评论空态占位文案 (原来空列表时只清空不提示)
    if (!list.length) {
      var emptyCm = document.createElement('p');
      emptyCm.className = 'empty';
      emptyCm.textContent = '还没有评论，来抢沙发～';
      box.appendChild(emptyCm);
      return;
    }
    list.forEach(function (c) {
      var el = document.createElement('div');
      el.className = 'cm-item';
      var g = gradientFor(hash(c.u));
      el.innerHTML =
        '<span class="cm-avatar" style="background:linear-gradient(135deg,' + g[0] + ',' + g[1] + ')">' + escapeHTML(c.u.slice(0, 1)) + '</span>' +
        '<div class="cm-body"><p class="cm-user"></p><p class="cm-text"></p></div>' +
        '<button class="cm-like' + (c.hot ? ' is-hot' : '') + (liked[c.id] ? ' is-on' : '') + '" type="button">' +
        icon('heart') + '<span>' + c.likes + '</span></button>';
      el.querySelector('.cm-user').textContent = c.u + (c.hot ? ' · 热评' : '');
      el.querySelector('.cm-text').textContent = c.t;
      el.querySelector('.cm-like').addEventListener('click', function () {
        var map = store.get('commentLikes', {});
        if (map[c.id]) delete map[c.id]; else map[c.id] = 1;
        store.set('commentLikes', map);
        renderComments();
      });
      box.appendChild(el);
    });
  }

  function postComment() {
    var track = commentState.track;
    var text = $('#cmText').value.trim();
    if (!track || !text) return;
    if (A && A.online) {
      var sid = serverSongId(track);
      if (sid != null) {
        if (!apiLoggedIn()) { toast('请先登录绿音账号'); openLogin(); return; }
        A.addComment(sid, text).then(function () {
          $('#cmText').value = '';
          loadServerComments(track);
          toast('评论已发布到服务器');
        }).catch(function (e) {
          toast('后端发布失败（' + e.message + '），已存本地');
          saveLocalComment(track, text);
        });
        return;
      }
    }
    if (!state.user) { toast('请先登录'); openLogin(); return; }
    saveLocalComment(track, text);
  }

  function saveLocalComment(track, text) {
    var all = store.get('comments', {});
    var arr = all[track.id] || [];
    arr.unshift({ u: (state.user && state.user.nick) || '绿音旅人', t: text, likes: 0, at: Date.now() });
    all[track.id] = arr.slice(0, 30);
    store.set('comments', all);
    $('#cmText').value = '';
    renderComments();
    toast('评论发布成功');
  }

  /* ============ 认证：登录 / 注册（v20261221f Ins 氛围 · 双 Tab · 完整校验） ============ */

  var authState = { mode: 'login', bound: false };

  function openLogin() {
    switchAuthMode('login', true);
    $('#authModal').hidden = false;
    $('#scrim5').hidden = false;
    setTimeout(function () { (authState.mode === 'login' ? $('#authLoginUser') : $('#authRegNick')) && (authState.mode === 'login' ? $('#authLoginUser').focus() : $('#authRegNick').focus()); }, 60);
  }
  function closeLogin() {
    $('#authModal').hidden = true;
    $('#scrim5').hidden = true;
  }

  /* ---- Tab 切换 ---- */
  function switchAuthMode(mode, silent) {
    authState.mode = mode === 'register' ? 'register' : 'login';
    var isLogin = authState.mode === 'login';
    // Tabs
    document.querySelectorAll('.auth-tab').forEach(function (b) {
      var on = (b.dataset.authTab === authState.mode);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    // 下划线位置
    var bar = document.querySelector('.auth-tabs__bar');
    var active = document.querySelector('.auth-tab.is-active');
    if (bar && active) {
      bar.style.width = active.offsetWidth + 'px';
      bar.style.transform = 'translateX(' + active.offsetLeft + 'px)';
    }
    // 表单显隐
    $('#authFormLogin').hidden = !isLogin;
    $('#authFormReg').hidden = isLogin;
    // 标题/副标题
    $('#authTitle').textContent = isLogin ? '欢迎回来' : '创建绿音账号';
    $('#authSub').textContent = isLogin ?
      '登录后收藏、歌单与播放记录与服务器同步' :
      '一个账号，跨设备享受完整音乐体验';
    // 清空错误/强度
    clearAuthErrors();
    updateStrength(0);
    updateFootHint();
  }

  /* ---- 字段级错误 ---- */
  function setFieldMsg(id, msg) {
    var input = $('#' + id); if (!input) return;
    var field = input.closest('.auth-field');
    var msgEl = document.querySelector('.auth-field__msg[data-for="' + id + '"]');
    if (msgEl) msgEl.textContent = msg || '';
    if (!msg) { field && field.classList.remove('is-error', 'is-ok'); }
    else { field && field.classList.add('is-error'); }
  }
  function clearAuthErrors() {
    document.querySelectorAll('.auth-field').forEach(function (f) { f.classList.remove('is-error', 'is-ok'); });
    document.querySelectorAll('.auth-field__msg').forEach(function (m) { m.textContent = ''; });
    updateStrength(0);
  }
  function updateFootHint(msg) {
    var el = $('#authFootText'); if (!el) return;
    el.textContent = msg || (A && A.online ? '登录后收藏、歌单与播放记录自动同步到云端' : '后端暂未连接，登录后以本地演示账号体验全部功能');
  }

  /* ---- 密码强度评分 0~4 ---- */
  function scorePassword(p) {
    if (!p) return 0;
    var s = 0;
    if (p.length >= 8) s++;
    if (p.length >= 12) s++;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
    if (/\d/.test(p)) s++;
    if (/[^\w\s]/.test(p)) s++;
    return Math.min(4, Math.max(0, s - 1));
  }
  function strengthLabel(l) { return ['—', '太弱', '一般', '良好', '强'][l] || '—'; }
  function updateStrength(level) {
    var box = $('#authStrength'); if (!box) return;
    box.hidden = !level;
    var bar = box.querySelector('.auth-strength__bar');
    var lbl = box.querySelector('.auth-strength__label');
    if (bar) bar.dataset.level = String(level);
    if (lbl) lbl.textContent = strengthLabel(level);
  }

  /* ---- 表单校验 ---- */
  function validateLogin() {
    var ok = true;
    var acct = ($('#authLoginUser').value || '').trim();
    var pass = $('#authLoginPass').value || '';
    if (!acct) { setFieldMsg('authLoginUser', '请输入账号'); ok = false; }
    else if (acct.length < 3) { setFieldMsg('authLoginUser', '账号至少 3 个字符'); ok = false; }
    else { setFieldMsg('authLoginUser', ''); }
    if (!pass) { setFieldMsg('authLoginPass', '请输入密码'); ok = false; }
    else { setFieldMsg('authLoginPass', ''); }
    return ok;
  }
  function validateRegister() {
    var ok = true;
    var nick = ($('#authRegNick').value || '').trim();
    var acct = ($('#authRegUser').value || '').trim();
    var pass = $('#authRegPass').value || '';
    var pass2 = $('#authRegPass2').value || '';
    var agree = !!$('#authAgree').checked;
    if (!nick) { setFieldMsg('authRegNick', '请输入昵称'); ok = false; }
    else if (nick.length > 20) { setFieldMsg('authRegNick', '昵称不超过 20 字符'); ok = false; }
    else { setFieldMsg('authRegNick', ''); }
    if (!acct) { setFieldMsg('authRegUser', '请输入账号'); ok = false; }
    else if (acct.length < 3 || acct.length > 32) { setFieldMsg('authRegUser', '账号 3-32 字符'); ok = false; }
    else { setFieldMsg('authRegUser', ''); }
    if (!pass) { setFieldMsg('authRegPass', '请输入密码'); ok = false; }
    else if (pass.length < 8) { setFieldMsg('authRegPass', '密码至少 8 位'); ok = false; }
    else { setFieldMsg('authRegPass', ''); }
    if (!pass2) { setFieldMsg('authRegPass2', '请再次输入密码'); ok = false; }
    else if (pass && pass2 !== pass) { setFieldMsg('authRegPass2', '两次密码不一致'); ok = false; }
    else { setFieldMsg('authRegPass2', ''); }
    var msg = document.querySelector('.auth-field__msg[data-for="authAgree"]');
    if (!agree) { if (msg) msg.textContent = '请先阅读并同意服务条款与隐私政策'; ok = false; }
    else { if (msg) msg.textContent = ''; }
    return ok;
  }

  /* ---- 提交按钮 loading ---- */
  function setAuthLoading(btnId, loading) {
    var btn = $('#' + btnId); if (!btn) return;
    btn.disabled = !!loading;
    btn.classList.toggle('is-loading', !!loading);
  }

  /* ---- 提交主流程 ---- */
  function enterLocalDemo() {
    var acct = ($('#authLoginUser').value || '').trim();
    var remember = !!$('#authRemember').checked;
    state.user = { nick: acct || '绿音旅人', mail: '', at: Date.now() };
    store.set('user', state.user);
    if (remember) try { localStorage.setItem('gt_auth_demo', acct); } catch (e) {}
    closeLogin();
    updateUserUI();
    toast('欢迎回来，' + state.user.nick);
  }

  function submitAuthLogin() {
    if (!validateLogin()) return;
    var acct = ($('#authLoginUser').value || '').trim();
    var pass = $('#authLoginPass').value || '';

    setAuthLoading('authLoginSubmit', true);
    if (A && A.online) {
      A.login(acct, pass).then(function (data) {
        var u = (data && data.user) || A.getUser() || {};
        state.user = { nick: u.nickname || u.username || acct, mail: u.email || '', at: Date.now(), server: true };
        store.set('user', state.user);
        closeLogin();
        updateUserUI();
        toast('已登录绿音账号 · 数据与服务器同步');
        refreshServerViews();
      }).catch(function (e) {
        // 后端登录失败：明确提示 + 提供"进入演示模式"显式入口（不偷偷 fallback）
        var msg = (e && e.message) || '未知错误';
        toast('登录失败：' + msg);
        updateFootHint('没有账号？先进入演示模式体验全部功能，注册后自动同步到云端。');
        // 注入演示模式按钮（只在登录失败时加一次）
        var foot = document.querySelector('.auth-foot');
        if (foot && !foot.querySelector('[data-auth-demo]')) {
          var btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'auth-demo-btn'; btn.dataset.authDemo = '1';
          btn.textContent = '进入演示模式';
          foot.appendChild(btn);
        }
      }).finally(function () { setAuthLoading('authLoginSubmit', false); });
      return;
    }
    // 后端离线：登录直接走本地演示账号
    enterLocalDemo();
    setAuthLoading('authLoginSubmit', false);
  }

  function submitAuthRegister() {
    if (!validateRegister()) return;
    var nick = ($('#authRegNick').value || '').trim();
    var acct = ($('#authRegUser').value || '').trim();
    var pass = $('#authRegPass').value || '';

    setAuthLoading('authRegSubmit', true);
    if (A && A.online) {
      A.register(acct, pass).then(function (data) {
        var u = (data && data.user) || A.getUser() || {};
        state.user = { nick: nick || u.nickname || u.username || acct, mail: u.email || '', at: Date.now(), server: true };
        store.set('user', state.user);
        closeLogin();
        updateUserUI();
        toast('注册成功，欢迎 ' + state.user.nick);
        refreshServerViews();
      }).catch(function (e) {
        // 注册失败：**不再 fallback demo**，明确提示让用户知道
        var msg = (e && e.message) || '未知错误';
        toast('注册失败：' + msg + '，请稍后重试或更换账号');
        updateFootHint('注册遇到问题？换个账号试试，或稍后再试。');
      }).finally(function () { setAuthLoading('authRegSubmit', false); });
      return;
    }
    // 后端离线时禁止注册（演示模式不支持注册，避免用户困惑）
    toast('后端暂未连接，暂不支持注册。你仍可进入演示模式体验全部功能');
    updateFootHint('后端暂未连接，演示模式下可直接登录体验。');
    setAuthLoading('authRegSubmit', false);
  }

  /* ---- 绑定事件（防重） ---- */
  function bindAuth() {
    if (authState.bound) return; authState.bound = true;
    // Tab 切换
    document.querySelectorAll('.auth-tab').forEach(function (t) {
      t.addEventListener('click', function () { switchAuthMode(t.dataset.authTab); });
    });
    // 关闭
    $('#authClose') && $('#authClose').addEventListener('click', closeLogin);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('#authModal') && !$('#authModal').hidden) closeLogin();
    });
    // 密码可见性切换
    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-pass-toggle]');
      if (!btn) return;
      var id = btn.dataset.passToggle;
      var input = $('#' + id); if (!input) return;
      input.type = input.type === 'password' ? 'text' : 'password';
    });
    // 注册密码强度实时计算
    var regPass = $('#authRegPass');
    regPass && regPass.addEventListener('input', function () {
      var lv = scorePassword(regPass.value);
      updateStrength(lv);
      // 清除"两次密码不一致"的旧错误（如果第二框已填）
      var p2 = $('#authRegPass2');
      if (p2 && p2.value && p2.value !== regPass.value) {
        setFieldMsg('authRegPass2', '两次密码不一致');
      } else if (p2 && p2.value) {
        setFieldMsg('authRegPass2', '');
      }
    });
    // 表单提交
    $('#authFormLogin') && $('#authFormLogin').addEventListener('submit', function (e) {
      e.preventDefault(); submitAuthLogin();
    });
    $('#authFormReg') && $('#authFormReg').addEventListener('submit', function (e) {
      e.preventDefault(); submitAuthRegister();
    });
    // 点击外部遮罩关闭（auth 专属）
    document.addEventListener('click', function (e) {
      var modal = $('#authModal');
      if (!modal || modal.hidden) return;
      if (e.target.id === 'scrim5' || (e.target.classList && e.target.classList.contains('scrim--auth'))) {
        // 仅当点击在 modal 外（scrim 本身）时才关
        if (!modal.contains(e.target)) closeLogin();
      }
    });
    // 第三方登录按钮（仅占位，toast 告知未接入）
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.auth-third__btn');
      if (!b) return;
      toast('第三方登录暂未接入，敬请期待');
    });
    // 忘记密码占位
    $('#authForgot') && $('#authForgot').addEventListener('click', function () {
      toast('忘记密码？请联系管理员重置账号');
    });
    // 进入演示模式（登录失败后动态注入的按钮）
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-auth-demo]');
      if (!b) return;
      enterLocalDemo();
    });
    // 进入登录框时清空旧值 + 填充"记住我"
    if (localStorage.getItem('gt_auth_demo')) {
      var saved = localStorage.getItem('gt_auth_demo');
      $('#authLoginUser').value = saved;
      $('#authRemember').checked = true;
    }
    // Tab 下划线初始位置
    setTimeout(function () { switchAuthMode(authState.mode, true); }, 0);
  }

  function doLogout() {
    if (state.user && state.user.server && A) A.logout();
    serverFavs = null;
    serverHists = null;
    state.user = null;
    store.set('user', null);
    updateUserUI();
    toast('已退出登录');
  }

  function updateUserUI() {
    var u = state.user;
    $('#loginBtn').hidden = !!u;
    $('#userChip').hidden = !u;
    if (u) {
      $('#userAvatar').textContent = u.nick.slice(0, 1).toUpperCase();
      $('#userName').textContent = u.nick;
    }
    renderMe();
  }

  function renderMe() {
    var u = state.user;
    $('#meAvatar').textContent = u ? u.nick.slice(0, 1).toUpperCase() : '音';
    $('#meName').textContent = u ? u.nick : '未登录';
    $('#meSub').textContent = u ?
      ((u.mail || u.nick) + (u.server ? ' · 已与服务器同步' : ' · 数据仅存于此浏览器')) :
      (A && A.online ? '登录后同步收藏、歌单与播放记录' : '登录后可收藏、评论与关注歌手');
    $('#meLoginBtn').hidden = !!u;
    $('#logoutBtn').hidden = !u;
    $('#statFav').textContent = Object.keys(P.liked).length + (serverFavs ? serverFavs.length : 0);
    $('#statHis').textContent = state.history.length + (serverHists ? serverHists.length : 0);
    $('#statFollow').textContent = Object.keys(state.follow).length;
    $('#statVip').textContent = state.vip ? (state.vipTier || 'SVIP') : '免费版';
    renderAchievements();
    // 后端连接状态指示
    if (A) {
      var dot = $('#apiDot');
      var st = $('#apiStatus');
      if (dot) dot.className = 'api-dot ' + (A.online ? 'is-on' : 'is-off');
      if (st) st.textContent = A.online ? '✓ 云端已连接' : (A.probed ? '● 离线模式（本地可用）' : '未检测');
      var inp = $('#apiBaseInput');
      if (inp && document.activeElement !== inp) inp.value = A.getBase().replace(/\/api.*$/, '');  // 隐藏 API 路径，只显示域名
    }
  }

  /* ============ VIP / 音质 ============ */

  var QUALITIES = [
    { k: '128k', name: '标准 128k' },
    { k: '320k', name: '高品质 320k' },
    { k: 'FLAC', name: '高品质 FLAC', vip: true }
  ];

  function openVip() {
    $('#vipModal').hidden = false;
    $('#scrim6').hidden = false;
    $('#vipTip').textContent = state.vip ? '✦ SVIP 尊享会员 · 全部权益已解锁 ✦' : '开通后解锁专属主题与 3D 氛围光效（不产生真实扣费）';
    $('#vipBuy').disabled = !!state.vip;
    $('#vipBuy').textContent = state.vip ? '✦ SVIP 已生效' : '立即开通（模拟支付）';
  }
  function closeVip() {
    $('#vipModal').hidden = true;
    $('#scrim6').hidden = true;
  }

  function buyVip() {
    if (state.vip) return;
    if (!state.user) { toast('请先登录再开通'); closeVip(); openLogin(); return; }
    state.vip = true;
    store.set('vip', true);
    $('#vipTip').textContent = '开通成功 · 欢迎加入 VIP ✦';
    $('#vipBuy').disabled = true;
    $('#vipBuy').textContent = '已开通 VIP';
    renderMe();
    renderImmersive(P.currentTrack());
    toast('VIP 开通成功');
  }

  function cycleQuality() {
    var next = (state.qualityIdx + 1) % QUALITIES.length;
    if (QUALITIES[next].vip && !state.vip) {
      toast('高品质音质是 VIP 权益 — 点顶栏 VIP 体验开通');
      next = 0;
    }
    state.qualityIdx = next;
    store.set('quality', next);
    $('#qualityBtn').textContent = QUALITIES[next].k;
    $('#qualityBtn').title = QUALITIES[next].name;
  }

  /* ============ 主题色 / 播放状态持久化 ============ */

  var ACCENTS = {
    green: ['#31c27c', '#23a566', 'rgba(49,194,124,.14)'],
    cyan: ['#38e1ff', '#1fb6d6', 'rgba(56,225,255,.14)'],
    violet: ['#a06bff', '#7d3cff', 'rgba(160,107,255,.16)'],
    amber: ['#ffb347', '#e0912a', 'rgba(255,179,71,.16)']
  };

  function setAccent(k) {
    var a = ACCENTS[k] || ACCENTS.green;
    var rs = document.documentElement.style;
    rs.setProperty('--green', a[0]);
    rs.setProperty('--green-2', a[1]);
    rs.setProperty('--green-soft', a[2]);
    store.set('accent', k);
    $$('.swatch').forEach(function (s) {
      s.classList.toggle('is-active', s.getAttribute('data-accent') === k);
    });
  }

  /* ============ 用户自定义主题皮肤 + 背景粒子 ============ */
  /* Code-B 2026-12-30: s1/s2 = 皮肤卡色点; 皮肤格(meView)与 DIY 中心皮肤列表由 SKINS 同源生成 (修 COPY_AUDIT D6 11 vs 6 漂移)
     彩胶 5 套: 色板 COLORVINYL_SPEC §2 × 命名 SKIN_NAMING §一, CEO 裁决映射 可乐旋胶↔cola / 樱酪大理石↔glacier / 极光泼胶↔orchid / 薄荷汽水↔moss / 落日渐变↔sunset */
  var SKINS = {
    aurora: { name: '深空极光', theme: 'dark', pcolors: ['#86a9ff', '#93e3e6'], s1: '#4f8cff', s2: '#4df2ff' },
    violet: { name: '星云紫', theme: 'dark', pcolors: ['#b7a2ff', '#f2a9d6'], s1: '#a06bff', s2: '#ff7ad9' },
    sakura: { name: '樱粉', theme: 'dark', pcolors: ['#ffa9c6', '#ffd3d9'], s1: '#ff6fa5', s2: '#ffc2dd' },
    forest: { name: '森绿', theme: 'dark', pcolors: ['#94e3c1', '#93e3e6'], s1: '#39d98a', s2: '#4df2ff' },
    amber: { name: '暗金', theme: 'dark', pcolors: ['#ffd29a', '#ffb7a1'], s1: '#ffb347', s2: '#ffd76a' },
    mono: { name: '极简黑', theme: 'dark', pcolors: ['#c9d3e8', '#eef2ff'], s1: '#cfd8ee', s2: '#ffffff' },
    light: { name: '极简白', theme: 'light', pcolors: ['#5b8def', '#7cc7f5'], s1: '#3b82f6', s2: '#e2e8f0' },
    peach: { name: '蜜桃', theme: 'dark', pcolors: ['#ffb8a0', '#ffd8b8'], s1: '#ff9f8a', s2: '#ffd0a6' },
    mist: { name: '雾霾蓝', theme: 'dark', pcolors: ['#a8c8e0', '#c8dff0'], s1: '#8fb8d8', s2: '#b8d8e8' },
    mint: { name: '薄荷', theme: 'dark', pcolors: ['#9fe8d0', '#b8f0e6'], s1: '#7fe0c0', s2: '#9fe8e0' },
    rose: { name: '玫瑰金', theme: 'dark', pcolors: ['#f0b0c4', '#f8d0dc'], s1: '#e8a0b8', s2: '#f2c0d0' },
    'vinyl-cola': { name: '可乐旋胶', theme: 'dark', pcolors: ['#e8a8ac', '#f0c8b0'], s1: '#c05a64', s2: '#e8a898' },
    'vinyl-glacier': { name: '樱酪大理石', theme: 'dark', pcolors: ['#a8cfe8', '#c8e4f2'], s1: '#7fa8d0', s2: '#c8e4f2' },
    'vinyl-sunset': { name: '落日渐变', theme: 'dark', pcolors: ['#f0b890', '#e8a8b8'], s1: '#e08a5a', s2: '#f0b8a0' },
    'vinyl-orchid': { name: '极光泼胶', theme: 'dark', pcolors: ['#c0a8e0', '#dcc8f0'], s1: '#9a86d8', s2: '#c8b8f0' },
    'vinyl-moss': { name: '薄荷汽水', theme: 'dark', pcolors: ['#b8d8a8', '#d0e8c0'], s1: '#84a870', s2: '#c0d8a8' }
  };

  /* meView 皮肤格与 DIY 中心皮肤列表同源生成 (attr: data-skin / data-diy-skin) */
  function skinCardsHTML(attr) {
    var html = '';
    Object.keys(SKINS).forEach(function (k) {
      var s = SKINS[k];
      html += '<button class="skin-card" type="button" ' + attr + '="' + k + '" style="--s1:' + s.s1 + ';--s2:' + s.s2 + '">' +
        '<i class="skin-card__dot"></i>' + s.name + '</button>';
    });
    return html;
  }
  function buildSkinGrids() {
    var g = $('#skinGrid');
    if (g) g.innerHTML = skinCardsHTML('data-skin');
    var dg = $('#diySkinGrid');
    if (dg) dg.innerHTML = skinCardsHTML('data-diy-skin');
  }

  /* 颜色工具: 自定义主题色 */
  function _hex2rgb(h) {
    h = String(h || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(h, 16);
    if (isNaN(n)) return { r: 127, g: 166, b: 255 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function _rgb2hex(r, g, b) {
    function p(v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }
    return '#' + p(r) + p(g) + p(b);
  }
  function _mixHex(hex, target, t) {
    var c = _hex2rgb(hex), o = _hex2rgb(target);
    return _rgb2hex(c.r + (o.r - c.r) * t, c.g + (o.g - c.g) * t, c.b + (o.b - c.b) * t);
  }
  function _rgba(hex, a) {
    var c = _hex2rgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
  }
  function applyCustomAccent(hex, silent) {
    if (!/^#[0-9a-f]{6}$/i.test(String(hex || ''))) hex = '#7fa6ff';
    var rs = document.documentElement.style;
    var main = hex, deep = _mixHex(hex, '#000000', 0.18), lite = _mixHex(hex, '#ffffff', 0.25);
    rs.setProperty('--green', main, 'important');
    rs.setProperty('--green-2', deep, 'important');
    rs.setProperty('--green-soft', _rgba(hex, 0.16), 'important');
    rs.setProperty('--accent', lite, 'important');
    rs.setProperty('--accent-2', _mixHex(hex, '#ffffff', 0.4), 'important');
    rs.setProperty('--pc-a', main);
    rs.setProperty('--pc-b', lite);
    rs.setProperty('--pc-c', _mixHex(hex, '#ffffff', 0.45));
    document.documentElement.setAttribute('data-skin', 'custom');
    store.set('skin', 'custom');
    store.set('customAccent', hex);
    $$('.skin-card:not([data-diy-skin])').forEach(function (c) { c.classList.remove('is-active'); });
    var pc = [_mixHex(hex, '#ffffff', 0.2), _mixHex(hex, '#ffffff', 0.38)];
    window.__gtSkinParticleColors = pc;
    var sys = window.__gtParticleSys;
    // 用户自定义粒子配置优先, 不被皮肤配色覆盖
    if (sys && sys.setParams && !window.__gtCustomParticles) { try { sys.setParams({ color: pc[0], color2: pc[1] }); } catch (e) {} }
    if (!silent) toast('已应用自定义主题色');
  }

  function setSkin(k, silent) {
    if (k === 'custom') { applyCustomAccent(store.get('customAccent', '#7fa6ff'), silent); return; }
    if (!SKINS[k]) k = 'aurora';
    var skin = SKINS[k];
    document.documentElement.setAttribute('data-skin', k);
    store.set('skin', k);
    window.__gtSkinParticleColors = skin.pcolors || null;
    $$('.skin-card:not([data-diy-skin])').forEach(function (c) {
      c.classList.toggle('is-active', c.getAttribute('data-skin') === k);
    });
    // E 2026-12-29: silent 启动模式下尊重用户已存的独立 theme 偏好, 不强制皮肤联动覆盖主题;
    // 仅用户主动切换皮肤(silent=false)时才联动切换主题(保持旧交互)
    if (!silent) {
      if (currentTheme !== skin.theme) {
        currentTheme = skin.theme;
        applyTheme(currentTheme);
      } else {
        applyTheme(currentTheme);
      }
    }
    // 皮肤联动粒子柔光配色 (温和低饱和); 用户自定义粒子配置优先, 不覆盖
    var psys = window.__gtParticleSys;
    if (psys && psys.setParams && skin.pcolors && !window.__gtCustomParticles) {
      try { psys.setParams({ color: skin.pcolors[0], color2: skin.pcolors[1] }); } catch (e) {}
    }
  }

  // E 2026-12-29: 暴露给 DIY 中心调用完整切换(含粒子配色联动 + store 持久化)
  window.GT = window.GT || {};
  window.GT.App = window.GT.App || {};
  window.GT.App.setSkin = function (k, silent) { setSkin(k, silent === undefined ? true : silent); };
  window.GT.App.applyTheme = function (t) { return applyTheme(t); };

  function setBgPreset(name, silent) {
    var hasCustom = !!window.__gtCustomParticles;
    if (!name || !(window.GT && GT.Particles && GT.Particles.PRESETS && GT.Particles.PRESETS[name])) name = 'wave';
    var sel = $('#bgPresetSelect');
    // 初始化时若存在用户自定义粒子配置, 两个下拉框都显示「自定义」, 不覆盖参数
    if (sel) sel.value = (silent && hasCustom) ? 'custom' : name;
    store.set('bgPreset', name);
    var ps = $('#gtPresetSelect');
    if (ps) {
      if (silent && hasCustom) {
        ps.value = 'custom';
      } else {
        ps.value = name;
        if (!silent) {
          try { ps.dispatchEvent(new Event('change')); } catch (e) {}
        }
      }
    }
  }

  /* 性能模式: 关泛光/降粒子密度/DPR1/停视差 + CSS 关闭重动画 */
  function setPerfMode(on, silent) {
    on = !!on;
    if (on) document.documentElement.setAttribute('data-perf', 'on');
    else document.documentElement.removeAttribute('data-perf');
    store.set('perfMode', on);
    var cb = $('#setPerfMode');
    if (cb) cb.checked = on;
    var sys = window.__gtParticleSys;
    if (sys && typeof sys.setPerfMode === 'function') {
      try { sys.setPerfMode(on); } catch (e) {}
    }
    if (!silent) {
      try { window.dispatchEvent(new CustomEvent('gt-perf-change', { detail: on })); } catch (e) {}
    }
  }

  /* 关怀模式: 大字/强对比/大触控区/减动效; 开启时粒子临时降载, 不覆盖用户独立的性能模式选择 */
  function applyCareMode(on, silent) {
    on = !!on;
    if (on) document.documentElement.setAttribute('data-care', '1');
    else document.documentElement.removeAttribute('data-care');
    store.set('careMode', on);
    var cb = $('#setCareMode');
    if (cb) cb.checked = on;
    var sys = window.__gtParticleSys;
    if (sys && typeof sys.setPerfMode === 'function') {
      try { sys.setPerfMode(on || store.get('perfMode', false)); } catch (e) {}
    }
    if (!silent) toast(on ? '关怀模式已开启：大字 · 强对比 · 减弱动效' : '关怀模式已关闭');
  }

  /* ============ 未来概念版 (黑洞唱片 + 星云画布) ============ */
  var conceptActive = false;
  function applyMode(conceptOn, silent) {
    conceptOn = !!conceptOn;
    conceptActive = conceptOn;
    var root = document.documentElement;
    if (conceptOn) root.setAttribute('data-mode', 'concept');
    else root.setAttribute('data-mode', 'classic');
    store.set('mode', conceptOn ? 'concept' : 'classic');
    var cb = $('#setConceptMode');
    if (cb) cb.checked = conceptOn;
    var btn = $('#conceptBtn');
    if (btn) btn.classList.toggle('is-active', conceptOn);
    if (!silent) {
      if (conceptOn) {
        toast('🌌 进入未来概念版 · 黑洞唱片 + 星云画布');
        // 概念版强制深色
        applyTheme('dark', true);
      } else {
        toast('回到经典版');
      }
    }
    // HUD 科技感层初始化
    if (conceptOn && window.__gtHUD) window.__gtHUD.ensure();
  }
  function toggleConceptMode() { applyMode(!conceptActive, false); }

  /* ============ HUD 科技感层（顶配 h） ============ */
  window.__gtHUD = (function () {
    var inited = false, timecodeEl = null;
    function ensure() {
      if (inited) return;
      inited = true;
      // 扫描光束
      var beam = document.createElement('div');
      beam.id = 'scanline-beam';
      document.body.appendChild(beam);
      // 顶部状态面板（数据流 + 时间码）
      var st = document.createElement('div');
      st.className = 'concept-hud-status';
      st.innerHTML =
        '<span class="hud-signal"><span></span><span></span><span></span><span></span></span>' +
        '<span class="hud-timecode">00:00:00.000</span>' +
        '<span class="hud-mode">MODE: CONCEPT</span>';
      document.body.appendChild(st);
      timecodeEl = st.querySelector('.hud-timecode');
      // 沉浸式四角标
      var imm = document.getElementById('immersive');
      if (imm) {
        ['tl', 'tr', 'bl', 'br'].forEach(function (p) {
          var c = document.createElement('div');
          c.className = 'hud-corner hud-corner--' + p;
          imm.appendChild(c);
        });
        var tag = document.createElement('div');
        tag.className = 'concept-hud-tag';
        tag.textContent = '◈ GT-SYS // IMMERSIVE BLACKHOLE v0.2';
        imm.appendChild(tag);
      }
    }
    function tick() {
      if (!timecodeEl || document.hidden) return;
      var d = new Date();
      var hh = String(d.getHours()).padStart(2, '0');
      var mm = String(d.getMinutes()).padStart(2, '0');
      var ss = String(d.getSeconds()).padStart(2, '0');
      var ms = String(Math.floor(d.getMilliseconds() / 10)).padStart(2, '0');
      timecodeEl.textContent = hh + ':' + mm + ':' + ss + '.' + ms;
    }
    setInterval(function () {
      if (document.documentElement.getAttribute('data-mode') === 'concept') tick();
    }, 50);
    return { ensure: ensure, tick: tick };
  })();
  // 首屏若是 concept 也要 init（DOM ready 后）
  if (document.documentElement.getAttribute('data-mode') === 'concept') {
    window.addEventListener('DOMContentLoaded', function () { if (window.__gtHUD) window.__gtHUD.ensure(); });
  }

  function savePlayback() {
    if (!P.queue.length) return;
    store.set('playback', {
      queue: P.queue, index: P.index,
      time: P.ws.getCurrentTime(), volume: P.volume, mode: P.mode
    });
  }

  function restorePlayback() {
    var pb = store.get('playback', null);
    if (!pb || !pb.queue || !pb.queue.length) return;
    Promise.all(pb.queue.map(function (id) {
      if (id.indexOf('ne_') === 0) {
        if (!Online || !A || !A.online) return Promise.resolve(null);
        return Online.song(id.slice(3)).then(function (s) { return s ? Online.toTrack(s) : null; })
          .catch(function () { return null; });
      }
      return S.resolveTrack(id).catch(function () { return null; });
    }))
      .then(function (ts) {
        ts.forEach(function (t) { if (t) registerTrack(t); });
        var ids = ts.filter(Boolean).map(function (t) { return t.id; });
        if (!ids.length) return;
        P.queue = ids;
        P.index = Math.max(0, Math.min(pb.index || 0, ids.length - 1));
        P.emit('queue', ids);
        P.load(P.index, false);
        var t = setTimeout(function () {
          try { if (pb.time > 1) P.ws.setTime(pb.time); } catch (e) {}
        }, 800);
        P.on('ready', function once() { clearTimeout(t); P.off && P.off('ready', once); });
        toast('已恢复上次的播放队列');
      });
  }

  /* ============ 拖拽滑块 ============ */

  function bindSlider(el, onRatio) {
    function pos(e) {
      var rect = el.getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      return Math.max(0, Math.min(1, x / rect.width));
    }
    function down(e) {
      e.preventDefault();
      onRatio(pos(e));
      function move(ev) { onRatio(pos(ev)); }
      function up() {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        document.removeEventListener('touchmove', move);
        document.removeEventListener('touchend', up);
      }
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
      document.addEventListener('touchmove', move, { passive: false });
      document.addEventListener('touchend', up);
    }
    el.addEventListener('mousedown', down);
    el.addEventListener('touchstart', down, { passive: false });
    el.addEventListener('keydown', function (e) {
      var cur = parseFloat(el.getAttribute('aria-valuenow')) / 100;
      if (e.key === 'ArrowRight') { onRatio(Math.min(1, cur + 0.05)); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { onRatio(Math.max(0, cur - 0.05)); e.preventDefault(); }
    });
  }

  /* ============ 视图切换 + Hash 路由 ============ */

  function showView(view, param) {
    state.view = view;
    var activeHref = null;
    if (view === 'home') {
      var h = location.hash || '';
      var match = $$('.side-item[data-view="home"]').filter(function (s) {
        return s.getAttribute('href') === h;
      })[0];
      activeHref = match ? h : '#discover';
    } else if (view === 'artist') {
      activeHref = '#singers';
    }
    $$('.side-item[data-view]').forEach(function (s) {
      var on;
      if (view === 'home' || view === 'artist') on = s.getAttribute('href') === activeHref;
      else on = s.getAttribute('data-view') === view;
      s.classList.toggle('is-active', on);
    });
    $('#views').hidden = view !== 'home';
    $('#favView').hidden = view !== 'fav';
    $('#historyView').hidden = view !== 'history';
    $('#followView').hidden = view !== 'follow';
    $('#meView').hidden = view !== 'me';
    var sng = $('#singersView');
    var srt = $('#artistView');
    var plq = $('#playlistsView');
    var nws = $('#newsongsView');
    var sv = $('#searchView');
    if (sng) sng.hidden = view !== 'singers';
    if (srt) srt.hidden = view !== 'artist';
    if (plq) plq.hidden = view !== 'playlists';
    if (nws) nws.hidden = view !== 'newsongs';
    if (sv) sv.hidden = view !== 'search';

    if (view === 'fav') renderFavorites();
    if (view === 'history') renderHistory();
    if (view === 'follow') renderFollows();
    if (view === 'me') renderMe();
    if (view === 'singers') renderSingersView();
    if (view === 'artist') renderArtistView(param || state.srt.id);
    if (view === 'playlists') renderPlaylistsView();
    if (view === 'newsongs') renderNewsongsView();
    if (view === 'singers' || view === 'artist' || view === 'playlists' || view === 'newsongs' || view === 'search') {
      try { window.scrollTo(0, 0); } catch (e) {}
    }
    /* P1 2026-12-29: hash 路由切换 180ms 淡入 (尊重 reduced-motion, 由 CSS 判定) */
    try {
      var main = document.querySelector('.main') || document.getElementById('views');
      if (main) {
        main.classList.remove('view-fade');
        void main.offsetWidth;          // 强制重排, 重启动画
        main.classList.add('view-fade');
      }
    } catch (e) {}
  }

  function handleHash() {
    var h = location.hash || '';
    // v20261221e：聚合搜索归纳页路由 #search?kw=&tab=
    var sm = /^#search(?:\?(.+))?$/.exec(h);
    if (sm) {
      var sp = new URLSearchParams(sm[1] || '');
      var tab = sp.get('tab') || 'all';
      openSearchPage(sp.get('kw') || '', SV_TABS.indexOf(tab) >= 0 ? tab : 'all', { fromHash: true });
      return;
    }
    if (h === '#singers') { showView('singers'); return; }
    if (h === '#playlists') { showView('playlists'); return; }
    if (h === '#newsongs') { showView('newsongs'); return; }
    var m = /^#artist\/(\d+)$/.exec(h);
    if (m) { showView('artist', m[1]); return; }
    m = /^#playlist\/(\d+)$/.exec(h);
    if (m) { openPlaylistById(m[1], true); return; }
    closePlaylistModal(true);
    if (h === '#fav') { showView('fav'); return; }
    if (h === '#history') { showView('history'); return; }
    if (h === '#follow') { showView('follow'); return; }
    if (h === '#me') { showView('me'); return; }
    if (h === '#discover' || h === '#rank' || h === '#playlist' || h === '#new' || h === '#opensource') {
      showView('home');
      var el = document.getElementById(h.slice(1));
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!h) showView('home');
  }

  /* ============ 初始化 ============ */

  document.addEventListener('DOMContentLoaded', function () {
    // 🎨 开启 Ins风 + 韩风 背景主题（CSS 变量开关，随时可切）
    document.body.classList.add('theme-ins-korean');

    // ✨ 兜底：若 index.html 末尾内联脚本还没创建粒子实例，这里补建一次。
    // 注意必须守卫 window.__gtParticleSys，否则会 create 出两个 WebGL 实例（双倍 GPU + FPS 掉）。
    if (!window.__gtParticleSys) {
      try {
        var layer = document.getElementById('gtParticlesLayer');
        if (layer && window.GT && GT.Particles) {
          window.__gtParticleSys = GT.Particles.create(layer, GT.Particles.getPreset('wave'));
        }
      } catch (e) {}
    }

    P.init({
      container: '#waveform',
      waveColor: 'rgba(140,170,255,.28)',
      progressColor: '#5aa2ff',
      height: 42
    });

    // 迷你悬浮唱片 (APlayer mini 概念): 收起 / 展开播放器
    var miniBtn = $('#playerMiniBtn');
    var miniOrb = $('#playerMiniOrb');
    if (miniBtn) miniBtn.addEventListener('click', function () { document.body.classList.add('player-mini'); });
    if (miniOrb) miniOrb.addEventListener('click', function () { document.body.classList.remove('player-mini'); });

    P.on('track', renderNowPlaying);
    P.on('queue', function () { renderQueue(); savePlayback(); });
    P.on('state', function (stateName) {
      var playing = stateName === 'playing';
      $('#playIcon').innerHTML = playing
        ? '<use href="#i-pause"></use>' : '<use href="#i-play"></use>';
      $('#playBtn').setAttribute('aria-label', playing ? '暂停' : '播放');
      $('#immPlayIcon').innerHTML = playing
        ? '<use href="#i-pause"></use>' : '<use href="#i-play"></use>';
      document.body.classList.toggle('is-playing', playing);
      document.body.classList.toggle('is-paused', !playing);
      // 封面圆盘旋转 (暂停时停转)
      var cov = $('#nowCover'); if (cov) cov.classList.toggle('cover--playing', playing);
      if (miniOrb) miniOrb.classList.toggle('is-playing', playing);
      if (playing) {
        initViz();
        if (viz.ac && viz.ac.state === 'suspended') viz.ac.resume().catch(function () {});
        startVizLoop();
        startEnergyLoop();
        if (GT && GT.FX && typeof GT.FX.startNotes === 'function') {
          try { GT.FX.startNotes([$('#noteLayer'), $('#immNotes')]); } catch (e) {}
        }
      } else {
        stopEnergyLoop();
        if (GT && GT.FX && typeof GT.FX.stopNotes === 'function') {
          try { GT.FX.stopNotes(); } catch (e) {}
        }
      }
      if (window.GT && GT.Stage) GT.Stage.setPlaying(playing);
      try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch (e) {}
      if (playing) {
        var immEl = $('#immersive');
        if (immEl && !immEl.hidden) showImmersiveUI();
      } else {
        clearImmIdle();
        document.body.classList.remove('imm-idle');
      }
    });
    P.on('time', function (cur, dur) {
      updateMediaPosition(cur, dur);
      var pct = Math.round(dur ? (cur / dur) * 100 : 0);
      $('#curTime').textContent = fmtTime(cur);
      $('#durTime').textContent = fmtTime(dur);
      $('#seekTrack').setAttribute('aria-valuenow', pct);
      $('#seekTrack').style.setProperty('--p', pct + '%');
      var pline = $('#playerLine');
      if (pline) pline.style.setProperty('--p', pct + '%');
      if (miniOrb) miniOrb.style.setProperty('--p', pct + '%');
      $('#immCur').textContent = fmtTime(cur);
      $('#immDur').textContent = fmtTime(dur);
      $('#immSeek').setAttribute('aria-valuenow', pct);
      $('#immSeek').style.setProperty('--p', pct + '%');
      syncLyric(cur);
      var now = Date.now();
      if (now - lastSave > 5000) { lastSave = now; savePlayback(); }
    });
    P.on('mode', function (i) {
      var m = P.getMode();
      var modeIcon = $('#modeIcon');
      var drawerModeIcon = $('#drawerModeIcon');
      if (modeIcon) modeIcon.innerHTML = '<use href="#' + m.icon + '"></use>';
      if (drawerModeIcon) drawerModeIcon.innerHTML = '<use href="#' + m.icon + '"></use>';
      $('#modeBtn').title = m.label;
      $('#modeBtn').setAttribute('aria-label', '播放模式：' + m.label);
      var drawerModeBtn = $('#drawerModeBtn');
      if (drawerModeBtn) {
        drawerModeBtn.title = m.label;
        drawerModeBtn.setAttribute('aria-label', '播放模式：' + m.label);
      }
      savePlayback();
    });
    P.on('like', function (id, liked) {
      store.set('liked', P.liked);
      $$('.trow__act--like[data-id]').forEach(function (btn) {
        if (btn.getAttribute('data-id') !== id) return;
        btn.classList.toggle('is-liked', liked);
        btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
        var label = liked ? '取消收藏' : '收藏';
        btn.title = label;
        btn.setAttribute('aria-label', label);
      });
      // 后端在线: 收藏状态同步到服务器
      if (apiLoggedIn()) {
        var sid = serverSongId(GT.getTrack(id));
        if (sid != null) A.toggleFavorite('song', sid).catch(function () {});
      }
      var cur = P.currentTrack();
      if (cur && cur.id === id) {
        $('#likeBtn').classList.toggle('is-liked', liked);
        $('#immLike').classList.toggle('is-liked', liked);
      }
      renderFavorites();
      renderMe();
    });
    P.on('notice', function (msg) {
      if (msg) toast(msg);
    });
    // P0 2026-12-29: 播放失败错误收敛——同一错误消息 8 秒内只 toast 一次, 避免控制台刷 10 条 + toast 连弹
    var _lastErrToast = { msg: '', t: 0 };
    P.on('error', function (err) {
      var msg = err && err.message ? err.message : '';
      var now = Date.now();
      if (msg.indexOf('完整音源') >= 0) {
        $('#nowTitle').textContent = '暂无完整音源';
        $('#nowArtist').textContent = '该版本受版权限制，已为你跳过试听片段';
        var key = 'no-full-src';
        if (_lastErrToast.msg !== key || now - _lastErrToast.t > 8000) {
          _lastErrToast = { msg: key, t: now };
          toast('这首歌暂未找到完整音源，请换一首或到「本地」页挑选');
        }
      } else {
        $('#nowTitle').textContent = '音频加载失败';
        $('#nowArtist').textContent = '请检查网络后重试';
        var key2 = 'load-fail:' + msg.slice(0, 40);
        if (_lastErrToast.msg !== key2 || now - _lastErrToast.t > 8000) {
          _lastErrToast = { msg: key2, t: now };
          toast('音频加载失败，可切歌或稍后重试');
        }
      }
    });
    P.on('preview-end', function () { P.stopPreview(); });

    // 恢复收藏
    P.liked = store.get('liked', {});
    state.history = store.get('history', []);
    state.lyrOff = store.get('lyrOff', {});
    P.volume = store.get('volume', 0.8);
    P.ws.setVolume(P.volume);
    $('#volFill').style.width = (P.volume * 100) + '%';
    $('#volKnob').style.left = (P.volume * 100) + '%';
    var savedPlaybackPrefs = store.get('playback', null);
    if (savedPlaybackPrefs && [0, 1, 2].indexOf(savedPlaybackPrefs.mode) !== -1) {
      P.mode = savedPlaybackPrefs.mode;
    }
    P.emit('mode', P.mode);

    // 移动端搜索框占位文案自适应，避免被截断
    var searchInputEl = $('#searchInput');
    if (searchInputEl) {
      var syncSearchPlaceholder = function () {
        var narrow = window.innerWidth <= 480;
        searchInputEl.setAttribute('placeholder', narrow ? '搜索歌曲/歌手' : '搜索歌曲、歌手、专辑');
        searchInputEl.setAttribute('aria-label', narrow ? '搜索歌曲或歌手' : '搜索歌曲、歌手、专辑');
      };
      syncSearchPlaceholder();
      window.addEventListener('resize', syncSearchPlaceholder);
    }

    // 控件
    $('#playBtn').addEventListener('click', function () { P.toggle(); });
    $('#nextBtn').addEventListener('click', function () { P.next(true); });
    $('#prevBtn').addEventListener('click', function () { P.prev(); });
    $('#modeBtn').addEventListener('click', function () { P.cycleMode(); });
    $('#drawerModeBtn').addEventListener('click', function () { P.cycleMode(); });
    $('#likeBtn').addEventListener('click', function () {
      var cur = P.currentTrack();
      if (cur) P.toggleLike(cur.id);
    });
    $('#drawerBtn').addEventListener('click', function () {
      if ($('#drawer').classList.contains('is-open')) closeDrawer(); else openDrawer();
    });
    // P0 2026-12-29: 播放条样式 DIY — 默认/深空/极简白 三态循环, localStorage 持久化, 纯 class 切换不打断播放
    (function initPlayerStyle() {
      var STYLES = ['default', 'deepspace', 'clean'];
      var LABELS = { default: 'ins 轻奢', deepspace: '深空', clean: '极简白' };
      var saved = store.get('playerStyle', 'default');
      var idx = STYLES.indexOf(saved) >= 0 ? STYLES.indexOf(saved) : 0;
      function apply(i) {
        document.body.setAttribute('data-player-style', STYLES[i]);
        store.set('playerStyle', STYLES[i]);
      }
      apply(idx);
      var btn = $('#playerStyleBtn');
      if (btn) btn.addEventListener('click', function () {
        idx = (idx + 1) % STYLES.length;
        apply(idx);
        toast('播放条样式：' + LABELS[STYLES[idx]]);
      });
    })();
    $('#drawerClose').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', closeDrawer);
    $('#drawerClear').addEventListener('click', function () { P.clearQueue(); closeDrawer(); });
    // 歌词面板: 默认隐藏, 只在点击 #lyricBtn 时切换; #lyricClose 关闭
    function setLyricPanel(open) {
      var panel = $('#lyricPanel');
      if (!panel) return;
      panel.hidden = !open;
      $('#lyricBtn').classList.toggle('is-on', open);
      if (open && P.ws.isPlaying()) { initViz(); startVizLoop(); }
      if (open) {
        // 第四批：面板打开立即把当前歌词行居中，避免停留在上次滚动位置/顶部
        try {
          requestAnimationFrame(function () {
            var lr = $('#lyricLines');
            var lc = lr && lr.querySelector('.lyric__line.is-current');
            if (lc) scrollLyricLineInRoot(lr, lc);
          });
        } catch (ePanelScroll) { /* 忽略 */ }
      }
      if (window.GT && GT.Stage) GT.Stage.sync();
    }
    $('#lyricBtn').addEventListener('click', function () {
      setLyricPanel($('#lyricPanel').hidden);
    });
    $('#immLyric').addEventListener('click', function () {
      setLyricPanel($('#lyricPanel').hidden);
    });
    // 封面圆盘点击 → 直接全屏沉浸式播放器（QQ音乐 点封面 → 全屏歌词流程）
    var nowCoverEl = $('#nowCover');
    if (nowCoverEl) nowCoverEl.addEventListener('click', function () {
      if (P.currentTrack()) openImmersive();
    });
    var lyricCloseBtn = $('#lyricClose');
    if (lyricCloseBtn) lyricCloseBtn.addEventListener('click', function () { setLyricPanel(false); });
    $('#muteBtn').addEventListener('click', function () {
      var muted = P.toggleMute();
      $('#volFill').style.width = (muted ? 0 : P.volume * 100) + '%';
      $('#volKnob').style.left = (muted ? 0 : P.volume * 100) + '%';
    });
    $('#rateBtn').addEventListener('click', function () {
      var rates = [0.75, 1, 1.25, 1.5];
      var next = rates[(rates.indexOf(P.rate) + 1) % rates.length];
      P.setRate(next);
      $('#rateBtn').textContent = next === 1 ? '倍速' : next + 'x';
    });

    // 音效均衡器 (关闭/流行/摇滚/低音/人声/现场)
    var eqBtn = $('#eqBtn');
    var savedEq = store.get('eq', 'off');
    if (!EQ_LABELS[savedEq]) savedEq = 'off';
    applyEq(savedEq);
    if (eqBtn) {
      eqBtn.textContent = EQ_LABELS[savedEq];
      eqBtn.classList.toggle('is-active', savedEq !== 'off');
      eqBtn.addEventListener('click', function () {
        var cur = viz.eqPreset || 'off';
        var next = EQ_ORDER[(EQ_ORDER.indexOf(cur) + 1) % EQ_ORDER.length];
        applyEq(next);
        try { ensureAudioEngine(); } catch (e) {}
        store.set('eq', next);
        eqBtn.textContent = EQ_LABELS[next];
        eqBtn.classList.toggle('is-active', next !== 'off');
        toast(next === 'off' ? '音效已关闭' : '音效已切换：' + EQ_LABELS[next]);
      });
    }

    // 睡眠定时 (15 / 30 / 60 分钟, 到期渐弱后暂停)
    var sleep = { mins: 0, timer: 0, ticker: 0, endAt: 0 };
    function clearSleepTimer() {
      if (sleep.timer) clearTimeout(sleep.timer);
      if (sleep.ticker) clearInterval(sleep.ticker);
      sleep.timer = 0; sleep.ticker = 0; sleep.endAt = 0; sleep.mins = 0;
      var tb = $('#timerBtn');
      if (tb) { tb.classList.remove('is-active'); tb.title = '睡眠定时'; }
    }
    function startSleepTimer(min) {
      clearSleepTimer();
      if (!min) { toast('已关闭睡眠定时'); return; }
      sleep.mins = min;
      sleep.endAt = Date.now() + min * 60000;
      var tb = $('#timerBtn');
      if (tb) { tb.classList.add('is-active'); tb.title = '睡眠定时：' + min + ' 分钟后暂停'; }
      toast('已开启睡眠定时：' + min + ' 分钟后暂停播放');
      sleep.ticker = setInterval(function () {
        var left = Math.max(0, sleep.endAt - Date.now());
        var mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
        if (tb) tb.title = '睡眠定时：剩余 ' + mm + ':' + (ss < 10 ? '0' : '') + ss;
      }, 1000);
      sleep.timer = setTimeout(function () {
        var orig = P.volume || 0.8, steps = 20, i = 0;
        var fade = setInterval(function () {
          i++;
          try { P.setVolume(Math.max(0, orig * (1 - i / steps))); } catch (e) {}
          if (i >= steps) {
            clearInterval(fade);
            try { P.pause(); } catch (e) {}
            try { P.setVolume(orig); } catch (e2) {}
            clearSleepTimer();
            toast('睡眠定时结束，已暂停播放');
          }
        }, 200);
      }, min * 60000);
    }
    var timerBtn = $('#timerBtn');
    if (timerBtn) timerBtn.addEventListener('click', function () {
      var seq = { 0: 15, 15: 30, 30: 60, 60: 0 };
      var nextMin = seq[sleep.mins] != null ? seq[sleep.mins] : 15;
      startSleepTimer(nextMin);
    });

    // 键盘快捷键: 空格播放/暂停 · ←→ 快退/快进 5s · ↑↓ 音量 · L 喜欢 · M 静音
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target;
      var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
      if (e.code === 'Space') {
        // 捕获阶段拦截: 避免焦点在按钮上时 Space 同时触发原生 click 造成双切换
        e.preventDefault();
        e.stopPropagation();
        if (t && t.blur && (tag === 'button' || tag === 'a')) t.blur();
        P.toggle();
      }
      else if (e.code === 'ArrowRight') { e.preventDefault(); if (P.seekBy) P.seekBy(5); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); if (P.seekBy) P.seekBy(-5); }
      else if (e.code === 'ArrowUp') { e.preventDefault(); P.setVolume(Math.min(1, (P.volume || 0.8) + 0.05)); }
      else if (e.code === 'ArrowDown') { e.preventDefault(); P.setVolume(Math.max(0, (P.volume || 0.8) - 0.05)); }
      else if (e.code === 'KeyL') { var curT = P.currentTrack(); if (curT) P.toggleLike(curT.id); }
      else if (e.code === 'KeyM') { if (P.toggleMute) P.toggleMute(); }
    }, true);

    // 播放器触摸左右滑动切歌
    var playerSwipeEl = $('#player');
    if (playerSwipeEl) {
      var swX = 0, swY = 0, swT = 0;
      playerSwipeEl.addEventListener('touchstart', function (e) {
        if (!e.touches || !e.touches[0]) return;
        swX = e.touches[0].clientX; swY = e.touches[0].clientY; swT = Date.now();
      }, { passive: true });
      playerSwipeEl.addEventListener('touchend', function (e) {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        var dx = e.changedTouches[0].clientX - swX;
        var dy = e.changedTouches[0].clientY - swY;
        if (Date.now() - swT > 650) return;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) P.next(true); else P.prev();
        }
      }, { passive: true });
    }

    // 进度条悬停时间气泡 (主播放器 + 沉浸页)
    var seekTipEl = document.createElement('div');
    seekTipEl.className = 'seek-tip';
    seekTipEl.hidden = true;
    document.body.appendChild(seekTipEl);
    function bindSeekTip(el) {
      if (!el) return;
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        if (!r.width) return;
        var ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        var dur = P.displayDuration ? P.displayDuration() : 0;
        if (!dur) return;
        seekTipEl.textContent = fmtTime(ratio * dur);
        seekTipEl.style.left = (r.left + ratio * r.width) + 'px';
        seekTipEl.style.top = r.top + 'px';
        seekTipEl.hidden = false;
      });
      el.addEventListener('mouseleave', function () { seekTipEl.hidden = true; });
    }
    bindSeekTip($('#seekTrack'));
    bindSeekTip($('#immSeek'));

    bindSlider($('#seekTrack'), function (r) { P.seek(r); });
    bindSlider($('#volTrack'), function (r) {
      P.setVolume(r);
      store.set('volume', r);
      $('#volFill').style.width = (r * 100) + '%';
      $('#volKnob').style.left = (r * 100) + '%';
      $('#volTrack').setAttribute('aria-valuenow', Math.round(r * 100));
    });

    // 搜索
    var input = $('#searchInput');
    var clearBtn = $('#searchClear');
    var doSearch = debounce(function () {
      var kw = input.value.trim();
      state.keyword = kw;
      // 搜索时隐藏首页 section, 清空时恢复
      var hasKw = !!kw;
      document.body.classList.toggle('has-search-view', hasKw);
      if (!kw) {
        state.remoteSearch = false;
        loadOnline();
        return;
      }
      // 统一搜索: 按类型 Tab (单曲双源合并 / 歌手 / 专辑)
      state.remoteSearch = state.searchType === 'song';
      runSearchByType(kw, state.searchType).catch(function () {
        renderError($('#trackList'), '搜索失败，请检查网络后重试。');
      });
    }, 350);
    input.addEventListener('input', function () {
      clearBtn.hidden = !input.value;
      var kw = input.value.trim();
      var hasKw = !!kw;
      var panel = $('#searchPanel');
      if (hasKw) {
        if (suppressSearchPanelOnce) {
          suppressSearchPanelOnce = false;
          panel.hidden = true;
          clearSearchSuggest();
        } else {
          renderSearchSuggest(kw);
          panel.hidden = false;
        }
      } else {
        suppressSearchPanelOnce = false;
        clearSearchSuggest();
        renderSearchPanel();
        panel.hidden = false;
        bindPanelChips();
      }
      // v20261221e：输入过程只做本地/联想下拉，不再向隐藏的 #trackList 发联网搜索；
      // 统一在 Enter / 点联想词 / 点热词后进入聚合搜索归纳页。
    });
    input.addEventListener('keydown', function (e) {
      var suggestBox = $('#spSuggest');
      var suggestionOpen = !$('#searchPanel').hidden && suggestBox && !suggestBox.hidden;
      var items = $$('#spSuggest .sp-suggest__item');
      if (e.key === 'ArrowDown' && suggestionOpen && items.length) {
        e.preventDefault();
        updateSearchSuggestActive(searchSuggestIndex < 0 ? 0 : searchSuggestIndex + 1);
      } else if (e.key === 'ArrowUp' && suggestionOpen && items.length) {
        e.preventDefault();
        updateSearchSuggestActive(searchSuggestIndex <= 0 ? items.length - 1 : searchSuggestIndex - 1);
      } else if (e.key === 'Enter' && !e.isComposing && suggestionOpen && searchSuggestIndex >= 0 && items[searchSuggestIndex]) {
        e.preventDefault();
        applySearchSuggestion(items[searchSuggestIndex].getAttribute('data-value'));
      } else if (e.key === 'Enter' && !e.isComposing) {
        // 无高亮联想时以当前输入词进入归纳页（空词则进入搜索着陆页）
        e.preventDefault();
        svNavigate(input.value, 'all');
      } else if (e.key === 'Escape' && suggestionOpen) {
        $('#searchPanel').hidden = true;
      }
    });
    clearBtn.addEventListener('click', function () {
      // 在搜索归纳页内：清除 = 回到搜索着陆页（保留归纳页上下文）
      var sv = $('#searchView');
      if (sv && !sv.hidden) {
        input.value = '';
        clearBtn.hidden = true;
        svNavigate('', 'all');
        return;
      }
      input.value = ''; state.keyword = ''; state.remoteSearch = false; clearBtn.hidden = true;
      suppressSearchPanelOnce = false;
      clearSearchSuggest();
      spNeteaseSeq++;
      var sb = $('#spNetease');
      if (sb) { sb.hidden = true; sb.innerHTML = ''; }
      loadOnline(); input.focus();
    });

    // 分类
    $$('.chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $$('.chip').forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        state.filter = chip.getAttribute('data-filter');
        renderTracks();
      });
    });

    // 标签页
    $$('.tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-tab');
        if (t === 'online') loadOnline();
        else if (t === 'netease') loadNeteaseHot();
        else if (t === 'kugou') loadKugou();
        else if (t === 'opensource') loadOpensource();
        else loadLocal();
      });
    });

    // 侧栏
    $$('.side-item[data-view]').forEach(function (item) {
      item.addEventListener('click', function () {
        showView(item.getAttribute('data-view'));
        var jump = item.getAttribute('data-tab-jump');
        if (jump === 'kugou') loadKugou();
      });
    });

    // 新歌速递: 全部播放
    var nwsPlayAll = $('#nwsPlayAll');
    if (nwsPlayAll) nwsPlayAll.addEventListener('click', function () { playAllItems(state.nws.items); });

    // 歌单详情弹窗
    var plqCloseBtn = $('#plqClose');
    if (plqCloseBtn) plqCloseBtn.addEventListener('click', function () { closePlaylistModal(false); });
    var scrim7 = $('#scrim7');
    if (scrim7) scrim7.addEventListener('click', function () { closePlaylistModal(false); });

    // Hash 路由 (刷新 / 前进后退还原)
    window.addEventListener('hashchange', handleHash);

    $('#albumClose').addEventListener('click', closeAlbum);
    $('#scrim2').addEventListener('click', closeAlbum);
    $('#artistClose').addEventListener('click', closeArtist);
    $('#scrim3').addEventListener('click', closeArtist);
    $('#lyrMinus').addEventListener('click', function () { nudgeLyrics(-0.5); });
    $('#lyrPlus').addEventListener('click', function () { nudgeLyrics(0.5); });

    // 快捷键
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); P.toggle(); }
      if (e.code === 'ArrowRight' && e.ctrlKey) { e.preventDefault(); P.next(true); }
      if (e.code === 'ArrowLeft' && e.ctrlKey) { e.preventDefault(); P.prev(); }
      if (e.key === 'ArrowRight' && !e.ctrlKey) P.seekBy(5);
      if (e.key === 'ArrowLeft' && !e.ctrlKey) P.seekBy(-5);
      if (e.key === 'm' || e.key === 'M') $('#muteBtn').click();
      if (e.key === 'l' || e.key === 'L') $('#likeBtn').click();
      if (e.key === '?') { e.preventDefault(); openKeysModal(); return; }
      if (e.key === 'Escape') {
        if (keysModal && !keysModal.hidden) { closeKeysModal(); return; }
        if (!$('#immersive').hidden) { closeImmersive(); return; }
        closeDrawer(); closeAlbum(); closeArtist();
        closeComment(); closeLogin(); closeVip();
        closePlaylistModal(false);
      }
    });

    // 沉浸模式
    $('#expandBtn').addEventListener('click', openImmersive);
    $('#immClose').addEventListener('click', closeImmersive);
    // 沉浸页任意移动/触摸/按键 → 恢复控制 UI
    var immRoot = $('#immersive');
    if (immRoot) {
      ['pointermove', 'pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
        immRoot.addEventListener(ev, showImmersiveUI, { passive: true });
      });
    }
    $('#immPlay').addEventListener('click', function () { P.toggle(); });
    $('#immPrev').addEventListener('click', function () { P.prev(); });
    $('#immNext').addEventListener('click', function () { P.next(true); });
    $('#immLike').addEventListener('click', function () {
      var cur = P.currentTrack();
      if (cur) P.toggleLike(cur.id);
    });
    $('#immComment').addEventListener('click', function () { openComment(P.currentTrack()); });
    bindSlider($('#immSeek'), function (r) { P.seek(r); });

    // 评论
    $('#commentBtn').addEventListener('click', function () { openComment(P.currentTrack()); });
    $('#cmClose').addEventListener('click', closeComment);
    $('#scrim4').addEventListener('click', closeComment);
    $('#cmSend').addEventListener('click', postComment);

    // 登录 / 用户
    $('#loginBtn').addEventListener('click', openLogin);
    $('#userChip').addEventListener('click', function () {
      var item = $('.side-item[data-view="me"]');
      if (item) item.click();
    });
    bindAuth();
    $('#meLoginBtn').addEventListener('click', openLogin);
    $('#logoutBtn').addEventListener('click', doLogout);

    // VIP / 音质
    $('#vipBtn').addEventListener('click', openVip);
    $('#vipClose').addEventListener('click', closeVip);
    $('#scrim6').addEventListener('click', closeVip);
    $('#vipBuy').addEventListener('click', buyVip);
    $('#qualityBtn').addEventListener('click', cycleQuality);

    // 搜索面板
    input.addEventListener('focus', function () {
      var kw = input.value.trim();
      if (kw) {
        renderSearchSuggest(kw);
        $('#searchPanel').hidden = false;
        return;
      }
      clearSearchSuggest();
      renderSearchPanel();
      $('#searchPanel').hidden = false;
      bindPanelChips();
    });
    document.addEventListener('mousedown', function (e) {
      if (e.target.closest && !e.target.closest('.search')) $('#searchPanel').hidden = true;
    });
    $$('.sp-tab').forEach(function (tb) {
      tb.addEventListener('click', function () {
        $$('.sp-tab').forEach(function (x) { x.classList.remove('is-active'); });
        tb.classList.add('is-active');
        state.searchType = tb.getAttribute('data-stype');
        clearSearchSuggest();
        $('#searchPanel').hidden = true;
        var kw = input.value.trim();
        // v20261221e：面板内分类切换直接进归纳页对应 Tab
        if (kw) {
          var map = { song: 'song', artist: 'singer', album: 'album' };
          svNavigate(kw, map[state.searchType] || 'all');
        } else {
          input.focus();
        }
      });
    });

    // 偏好设置
    $('#setAutoNext').addEventListener('change', function () {
      P.autoNext = this.checked;
      store.set('autoNext', this.checked);
    });
    var perfCb = $('#setPerfMode');
    if (perfCb) perfCb.addEventListener('change', function () {
      setPerfMode(this.checked);
      // 关怀模式开启时粒子本就处于降载状态, 关闭关怀后才按性能开关恢复
      if (document.documentElement.getAttribute('data-care') === '1') applyCareMode(true, true);
      toast(this.checked ? '已开启性能模式：优先流畅度' : '已关闭性能模式：恢复完整特效');
    });
    var careCb = $('#setCareMode');
    if (careCb) careCb.addEventListener('change', function () {
      applyCareMode(this.checked);
    });
    var conceptCb = $('#setConceptMode');
    if (conceptCb) conceptCb.addEventListener('change', function () {
      applyMode(this.checked);
    });
    var conceptBtn = $('#conceptBtn');
    if (conceptBtn) conceptBtn.addEventListener('click', function () { toggleConceptMode(); });

    // 快捷键说明弹窗
    var keysModal = $('#keysModal');
    function openKeysModal() { if (keysModal) keysModal.hidden = false; }
    function closeKeysModal() { if (keysModal) keysModal.hidden = true; }
    var keysBtn = $('#keysHelpBtn');
    if (keysBtn) keysBtn.addEventListener('click', openKeysModal);
    var keysClose = $('#keysClose');
    if (keysClose) keysClose.addEventListener('click', closeKeysModal);
    if (keysModal) keysModal.addEventListener('click', function (e) { if (e.target === keysModal) closeKeysModal(); });

    // 歌词字号 / 翻译显示开关 (持久化)
    function applyLyricPrefs(size, trans, silent) {
      if (size !== 'large' && size !== 'xlarge') size = 'md';
      document.documentElement.setAttribute('data-lyric-size', size);
      document.documentElement.setAttribute('data-lyric-trans', trans ? 'on' : 'off');
      store.set('lyricSize', size);
      store.set('lyricTrans', !!trans);
      $$('#lyricSizeGroup .seg').forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-lyric-size') === size);
      });
      var cb = $('#setLyricTrans');
      if (cb) cb.checked = !!trans;
      if (!silent) toast('歌词显示设置已更新');
    }
    $$('#lyricSizeGroup .seg').forEach(function (b) {
      b.addEventListener('click', function () {
        applyLyricPrefs(b.getAttribute('data-lyric-size'), store.get('lyricTrans', true));
      });
    });
    var lyrTransCb = $('#setLyricTrans');
    if (lyrTransCb) lyrTransCb.addEventListener('change', function () {
      applyLyricPrefs(store.get('lyricSize', 'md'), this.checked);
    });
    applyLyricPrefs(store.get('lyricSize', 'md'), store.get('lyricTrans', true), true);

    // 歌曲行「更多操作」菜单: 右键 / 长按 → 立即播放 / 下一首播放 / 加入队列 / 收藏
    var ctxMenu = document.createElement('div');
    ctxMenu.className = 'gt-ctx';
    ctxMenu.hidden = true;
    document.body.appendChild(ctxMenu);
    function closeCtx() { ctxMenu.hidden = true; }
    function openCtx(id, x, y) {
      var t = GT.getTrack(id);
      if (!t) return;
      var liked = P.isLiked(id);
      ctxMenu.innerHTML =
        '<button type="button" data-act="play">▶ 立即播放</button>' +
        '<button type="button" data-act="next">⏭ 下一首播放</button>' +
        '<button type="button" data-act="queue">＋ 加入播放队列</button>' +
        '<button type="button" data-act="like">' + (liked ? '♥ 取消收藏' : '♡ 收藏歌曲') + '</button>';
      ctxMenu.style.left = Math.max(8, Math.min(window.innerWidth - 180, x)) + 'px';
      ctxMenu.style.top = Math.max(8, Math.min(window.innerHeight - 176, y)) + 'px';
      ctxMenu.hidden = false;
      ctxMenu.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var act = btn.getAttribute('data-act');
          if (act === 'play') { P.addToQueue(id, true); }
          else if (act === 'next') { if (P.playNext && P.playNext(id)) toast('已设为下一首播放'); else toast('当前已在播放'); }
          else if (act === 'queue') { P.addToQueue(id, false); toast('已加入播放队列'); }
          else if (act === 'like') { P.toggleLike(id); toast(P.isLiked(id) ? '已收藏' : '已取消收藏'); }
          closeCtx();
        });
      });
    }
    document.addEventListener('contextmenu', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.trow, .drow, .onl-row, .onl-sp-row, .rank-item') : null;
      if (!row) return;
      var id = row.getAttribute('data-id');
      if (!id) return;
      e.preventDefault();
      openCtx(id, e.clientX, e.clientY);
    });
    var lpTimer = 0, lpStart = null;
    document.addEventListener('touchstart', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.trow, .drow, .onl-row, .onl-sp-row, .rank-item') : null;
      if (!row || !row.getAttribute('data-id') || !e.touches || !e.touches[0]) return;
      lpStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, id: row.getAttribute('data-id') };
      lpTimer = setTimeout(function () {
        if (lpStart) { openCtx(lpStart.id, lpStart.x, lpStart.y - 40); lpStart = null; }
      }, 520);
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!lpStart || !e.touches || !e.touches[0]) return;
      if (Math.abs(e.touches[0].clientX - lpStart.x) > 12 || Math.abs(e.touches[0].clientY - lpStart.y) > 12) {
        clearTimeout(lpTimer); lpStart = null;
      }
    }, { passive: true });
    document.addEventListener('touchend', function () { clearTimeout(lpTimer); lpStart = null; }, { passive: true });
    document.addEventListener('click', function (e) {
      if (!ctxMenu.hidden && (!e.target || !e.target.closest || !e.target.closest('.gt-ctx'))) closeCtx();
    });
    document.addEventListener('scroll', closeCtx, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCtx(); });

    // 歌曲行显性快捷操作：捕获阶段拦截，避免按钮点击冒泡到整行后误触发播放
    var trackListEl = $('#trackList');
    if (trackListEl) {
      trackListEl.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-row-act]') : null;
        if (!btn || !trackListEl.contains(btn)) return;
        e.preventDefault();
        e.stopPropagation();
        var act = btn.getAttribute('data-row-act');

        if (act === 'reset') {
          if (state.keyword) {
            var clearSearchBtn = $('#searchClear');
            if (clearSearchBtn) clearSearchBtn.click();
          } else {
            var allChip = document.querySelector('.chip[data-filter="all"]');
            if (allChip) allChip.click();
            else { state.filter = 'all'; renderTracks(); }
          }
          return;
        }

        var row = btn.closest('.trow');
        var id = row ? row.getAttribute('data-id') : '';
        if (!id) return;
        if (act === 'next') {
          if (P.playNext && P.playNext(id)) toast('已设为下一首播放');
          else toast('当前歌曲已在播放');
        } else if (act === 'queue') {
          if (P.queue.indexOf(id) === -1) {
            P.addToQueue(id, false);
            toast('已加入播放队列');
          } else {
            toast('这首歌已在播放队列');
          }
        } else if (act === 'like') {
          var liked = P.toggleLike(id);
          toast(liked ? '已收藏' : '已取消收藏');
        } else if (act === 'more') {
          var rect = btn.getBoundingClientRect();
          openCtx(id, rect.right - 168, rect.bottom + 6);
        }
      }, true);
    }

    // v20261221e：聚合搜索页歌曲行复用同一套快捷操作行为（综合页 + 单曲 Tab）
    svOpenCtx = openCtx;
    function svRowActHandler(e) {
      var box = e.currentTarget;
      var btn = e.target && e.target.closest ? e.target.closest('[data-row-act]') : null;
      if (!btn || !box.contains(btn)) return;
      e.preventDefault();
      e.stopPropagation();
      var act = btn.getAttribute('data-row-act');
      var row = btn.closest('.trow');
      var id = row ? row.getAttribute('data-id') : '';
      if (!id) return;
      if (act === 'next') {
        if (P.playNext && P.playNext(id)) toast('已设为下一首播放');
        else toast('当前歌曲已在播放');
      } else if (act === 'queue') {
        if (P.queue.indexOf(id) === -1) {
          P.addToQueue(id, false);
          toast('已加入播放队列');
        } else {
          toast('这首歌已在播放队列');
        }
      } else if (act === 'like') {
        var liked = P.toggleLike(id);
        toast(liked ? '已收藏' : '已取消收藏');
      } else if (act === 'more') {
        var r = btn.getBoundingClientRect();
        openCtx(id, r.right - 168, r.bottom + 6);
      }
    }
    ['#svAllSongs', '#svSongList'].forEach(function (sel) {
      var box = $(sel);
      if (box) box.addEventListener('click', svRowActHandler, true);
    });
    bindSearchPage();

    $$('.swatch').forEach(function (s) {
      s.addEventListener('click', function () { setAccent(s.getAttribute('data-accent')); });
    });
    // 主题皮肤选择(个人中心): 排除 DIY 中心面板的按钮(它们用 data-diy-skin, 由 diy-center 自己绑定)
    buildSkinGrids();   // Code-B: 两处皮肤格由 SKINS 同源生成, 先建格再绑事件
    $$('.skin-card:not([data-diy-skin])').forEach(function (c) {
      c.addEventListener('click', function () {
        var k = c.getAttribute('data-skin');
        setSkin(k);
        toast('已切换主题皮肤：' + (SKINS[k] ? SKINS[k].name : k));
      });
    });
    // 自定义主题色
    var customAccent = $('#customAccent');
    if (customAccent) {
      customAccent.value = store.get('customAccent', '#7fa6ff');
      customAccent.addEventListener('input', function () { applyCustomAccent(this.value, true); });
      customAccent.addEventListener('change', function () { applyCustomAccent(this.value); });
    }
    // 背景粒子选择 (个人中心)
    var bgSel = $('#bgPresetSelect');
    if (bgSel) bgSel.addEventListener('change', function () {
      if (bgSel.value === 'custom') return;
      setBgPreset(bgSel.value);
      toast('已切换背景粒子');
    });
    window.addEventListener('gt-bg-preset-change', function (e) {
      if (bgSel && e && e.detail) bgSel.value = e.detail;
    });

    // 主题切换 (默认深空黑; theme-light.css 由 :root / html[data-theme="dark"] 提供变量)
    applyTheme(currentTheme);
    var themeBtn = $('#themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', function () {
      currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
      setSkin(currentTheme === 'light' ? 'light' : 'aurora', true);
      applyTheme(currentTheme);
      toast(currentTheme === 'dark' ? '已切换到深色模式' : '已切换到浅色模式');
    });

    // 恢复用户态
    state.user = store.get('user', null);
    state.vip = store.get('vip', true);  // 默认 SVIP（企业内测版）
    state.vipTier = store.get('vipTier', 'SVIP');
    // SVIP 专属视觉：给 html 加 data-svip="on" 触发金色极光/边框
    if (state.vip) document.documentElement.setAttribute('data-svip', 'on');
    state.follow = store.get('follow', {});
    state.searchHistory = store.get('searchHistory', []);
    state.qualityIdx = store.get('quality', 0);
    P.autoNext = store.get('autoNext', true);
    $('#setAutoNext').checked = P.autoNext;
    $('#qualityBtn').textContent = QUALITIES[state.qualityIdx].k;
    setAccent(store.get('accent', 'green'));
    var savedSkin = store.get('skin', 'aurora');
    if (savedSkin === 'custom') applyCustomAccent(store.get('customAccent', '#7fa6ff'), true);
    else setSkin(savedSkin, true);
    setBgPreset(store.get('bgPreset', 'wave'), true);
    setPerfMode(store.get('perfMode', false), true);
    applyCareMode(store.get('careMode', false), true);
    applyMode(store.get('mode') === 'concept', true);
    updateUserUI();
    renderFollows();

    initBanner();
    initDailyRefresh();
    initAnnualReport();
    initFestive();
    initAchievements();
    initHelp();
    renderQueue();
    renderHistory();
    renderFavorites();

    // 播放队列拖拽排序 (SortableJS)
    if (window.Sortable) {
      Sortable.create($('#drawerList'), {
        animation: 150,
        filter: '.drow__del',
        preventOnFilter: false,
        onEnd: function () {
          var ids = $$('#drawerList .drow').map(function (li) { return li.getAttribute('data-id'); });
          var cur = P.currentTrack();
          P.queue = ids;
          if (cur) P.index = ids.indexOf(cur.id);
          P.emit('queue', ids);
          toast('播放队列已重新排序');
        }
      });
    }

    loadOnline();
    restorePlayback();
    handleHash();

    // ===== 后端对接: 恢复会话 + 探活 + 重新检测控件 =====
    if (A) {
      var baseInput = $('#apiBaseInput');
      if (baseInput) baseInput.value = A.getBase();
      if (!state.user && A.getToken() && A.getUser()) {
        var su = A.getUser();
        state.user = { nick: su.nickname || su.username || '绿音用户', mail: su.email || '', at: Date.now(), server: true };
        store.set('user', state.user);
        updateUserUI();
      }
      A.probe().then(function (on) {
        renderMe();
        if (on) { renderRank(); refreshServerViews(); }
      });
      var recheck = $('#apiRecheck');
      if (recheck) recheck.addEventListener('click', function () {
        var v = $('#apiBaseInput').value.trim();
        if (v && !A.setBase(v)) { toast('API 地址无效（需 http/https 开头）'); return; }
        toast('正在检测后端连接…');
        A.probe(true).then(function (on) {
          toast(on ? '后端已连接，账号/收藏/评论/榜单走服务器' : '后端未连接，已回退本地模式');
          renderMe();
          refreshServerViews();
        });
      });
    }
  });

  function debounce(fn, ms) {
    var t;
    return function () {
      var a = arguments, c = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(c, a); }, ms);
    };
  }

  /* ============ v20261224c 每日新鲜：时段问候 / 每日精选 / 场景电台 / 生成图兜底 ============ */
  var DAILY_LINES = [
    '今天也要让喜欢的旋律，陪你把平凡的日子过得闪闪发光。',
    '生活偶尔忙乱，但耳机里的世界永远为你留一盏灯。',
    '每一首随机播放，都是生活偷偷塞给你的小惊喜。',
    '把今天的心情交给旋律，让节拍替你说出那些没说出口的话。',
    '愿你此刻听到的歌，恰好唱着你的故事。',
    '新的一天，从一段对味的节奏开始，好音乐永远在线。',
    '不必追赶时间，给耳朵三分钟，让自己慢下来。',
    '今日份治愈已就位：戴上耳机，世界与你无关。',
    '音乐是最便宜的奢侈，也是最随时的陪伴。',
    '让熟悉的旋律带你去某个温柔的时刻，今天也辛苦啦。',
    '如果心情有形状，它大概就是此刻这首歌的样子。',
    '切歌就像翻页，愿你今天遇到的下一首就是单曲循环。',
    '把音量调大一点，把烦恼调小一点，欢迎来到你的音乐领地。',
    '无论通勤路上还是深夜独处，总有人懂你的歌单。',
    '日子有起有伏，歌单有慢有快，这就是真实又可爱的生活。',
    '今天的专属精选已生成，愿第一句歌词就击中你。'
  ];

  var SCENES = [
    { key: 'commute', label: '通勤路上', tone: 'blue', seed: 11, icon: '<path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11"/><path d="M3 11h18v5H3z"/><circle cx="7.5" cy="16.5" r="1.5"/><circle cx="16.5" cy="16.5" r="1.5"/>', words: ['通勤', '路上', '旅行', '公路', '出发', 'city', 'live', '轻快', '流行'] },
    { key: 'study', label: '学习专注', tone: 'mint', seed: 23, icon: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>', words: ['钢琴', '轻音乐', '纯音乐', '专注', '学习', '安静', 'instrumental', 'lofi', '古典'] },
    { key: 'sport', label: '运动燃脂', tone: 'amber', seed: 37, icon: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>', words: ['电子', '摇滚', 'dj', 'dance', '运动', '燃', '节奏', 'rock', 'power'] },
    { key: 'rain', label: '雨夜独处', tone: 'indigo', seed: 41, icon: '<line x1="16" y1="13" x2="16" y2="21"/><line x1="8" y1="13" x2="8" y2="21"/><line x1="12" y1="15" x2="12" y2="23"/><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/>', words: ['雨', '夜', '深夜', '治愈', '孤独', '民谣', '抒情', '安静'] },
    { key: 'sleep', label: '睡前助眠', tone: 'violet', seed: 53, icon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', words: ['助眠', '催眠', '轻音乐', '钢琴', '晚安', 'sleep', 'ambient', '白噪'] },
    { key: 'coffee', label: '咖啡午后', tone: 'peach', seed: 67, icon: '<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>', words: ['咖啡', '爵士', 'jazz', '午后', '慵懒', 'chill', 'acoustic', 'bossa'] },
    { key: 'party', label: '电子律动', tone: 'cyan', seed: 71, icon: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>', words: ['电子', 'dj', 'dance', 'edm', 'club', '电音', '律动', 'house'] },
    { key: 'love', label: '华语情歌', tone: 'rose', seed: 83, icon: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>', words: ['情歌', '华语', '流行', '浪漫', '甜', 'love', '恋爱'] }
  ];

  function gtDayKey(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function gtDaySeed(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function gtRng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gtSeededPick(arr, n, seed) {
    var a = arr.slice(), rnd = gtRng(seed);
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a.slice(0, Math.max(0, Math.min(n, a.length)));
  }
  function gtGreet(h) {
    if (h >= 5 && h < 11) return '早上好';
    if (h >= 11 && h < 14) return '中午好';
    if (h >= 14 && h < 18) return '下午好';
    if (h >= 18 && h < 23) return '晚上好';
    return '夜深了';
  }
  function gtTrackPool() {
    return (state.tracks || []).filter(function (t) { return t && t.id; });
  }
  function gtPlayIds(ids, msg) {
    if (!ids || !ids.length) { toast('曲库正在热身，请稍后再试'); return false; }
    P.setQueue(ids, 0);
    if (msg) toast(msg);
    return true;
  }
  // 曲库可能仍在异步加载：为空时触发 loadOnline 并短轮询，避免新模块变成"点了没反应"的死按钮
  function gtWithTracks(cb) {
    var pool = gtTrackPool();
    if (pool.length) { cb(pool); return; }
    try { loadOnline(); } catch (e) {}
    var n = 0;
    var timer = setInterval(function () {
      n++;
      pool = gtTrackPool();
      if (pool.length) { clearInterval(timer); cb(pool); }
      else if (n >= 12) { clearInterval(timer); toast('网络较慢，在线曲库还在加载，请稍候再点'); }
    }, 500);
  }
  function gtMatchScene(sc, pool) {
    function hay(t) {
      return String((t.title || '') + ' ' + (t.artist || '') + ' ' + (t.genre || '') + ' ' + (t.album || '')).toLowerCase();
    }
    var hits = pool.filter(function (t) {
      var h = hay(t);
      return sc.words.some(function (w) { return h.indexOf(String(w).toLowerCase()) >= 0; });
    });
    var ids = hits.map(function (t) { return t.id; });
    if (ids.length >= 24) return ids.slice(0, 24);
    var have = {};
    ids.forEach(function (id) { have[id] = 1; });
    var rest = gtSeededPick(pool.filter(function (t) { return !have[t.id]; }), 24 - ids.length, gtDaySeed(new Date()) + sc.seed);
    return ids.concat(rest.map(function (t) { return t.id; }));
  }

  function initDailyRail() {
    var dateEl = $('#dailyDate'), hiEl = $('#dailyHi'), lineEl = $('#dailyLine'), btn = $('#dailyMixBtn');
    var now = new Date();
    var week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
    if (dateEl) dateEl.textContent = (now.getMonth() + 1) + '月' + now.getDate() + '日 · 星期' + week;
    var hi = gtGreet(now.getHours());
    if (hiEl) hiEl.textContent = hi + '，今天也有好音乐';
    var line = DAILY_LINES[gtDaySeed(now) % DAILY_LINES.length];
    if (lineEl) lineEl.textContent = line;
    if (btn) btn.addEventListener('click', function () {
      gtWithTracks(function (pool) {
        var picks = gtSeededPick(pool, 24, gtDaySeed(now));
        gtPlayIds(picks.map(function (t) { return t.id; }), '今日精选已开播 · ' + picks.length + ' 首');
      });
    });
    // 每日首次打开给一句问候，同一天内不重复打扰
    try {
      var k = 'gt_daily_greet';
      if (localStorage.getItem(k) !== gtDayKey(now)) {
        localStorage.setItem(k, gtDayKey(now));
        setTimeout(function () { toast(hi + '，' + line); }, 1400);
      }
    } catch (e) {}
  }

  function initSceneRail() {
    var row = $('#sceneRow');
    if (!row) return;
    row.innerHTML = SCENES.map(function (sc) {
      return '<button class="scene-chip scene-chip--' + sc.tone + '" type="button" role="tab" data-scene="' + sc.key + '" aria-selected="false">'
        + '<svg class="scene-chip__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + sc.icon + '</svg>'
        + '<span>' + sc.label + '</span></button>';
    }).join('');

    // B2 NEBULA 风景卡: Pexels 免费场景图 (assets/img/scenes/credits.json 留存来源), 点击转发给同名 chip 复用开播逻辑
    var cardsRow = $('#sceneCardsRow');
    if (cardsRow) {
      var SCENE_IMG = {
        commute: 'assets/img/scenes/commute.jpg', study: 'assets/img/scenes/study.jpg',
        sport: 'assets/img/scenes/sport.jpg', rain: 'assets/img/scenes/rain.jpg',
        sleep: 'assets/img/scenes/sleep.jpg', coffee: 'assets/img/scenes/coffee.jpg',
        party: 'assets/img/scenes/party.jpg', love: 'assets/img/scenes/love.jpg'
      };
      cardsRow.innerHTML = SCENES.map(function (sc) {
        return '<button class="scene-card scene-card--' + sc.tone + '" type="button" data-scene-card="' + sc.key + '" aria-label="播放场景电台：' + sc.label + '">'
          + '<img class="scene-card__img" src="' + (SCENE_IMG[sc.key] || '') + '" alt="氛围场景" loading="lazy" decoding="async">'
          + '<span class="scene-card__veil" aria-hidden="true"></span>'
          + '<span class="scene-card__label">' + sc.label + '</span>'
          + '<span class="scene-card__play" aria-hidden="true">' + icon('play') + '</span>'
          + '</button>';
      }).join('');
      cardsRow.addEventListener('click', function (e) {
        var card = e.target && e.target.closest ? e.target.closest('[data-scene-card]') : null;
        if (!card) return;
        var chip = row.querySelector('.scene-chip[data-scene="' + card.getAttribute('data-scene-card') + '"]');
        if (chip) chip.click();
      });
    }
    row.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.scene-chip') : null;
      if (!btn || !row.contains(btn)) return;
      var key = btn.getAttribute('data-scene'), sc = null;
      for (var i = 0; i < SCENES.length; i++) { if (SCENES[i].key === key) { sc = SCENES[i]; break; } }
      if (!sc) return;
      row.querySelectorAll('.scene-chip').forEach(function (c) {
        c.classList.remove('is-active');
        c.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('is-active');
      btn.setAttribute('aria-selected', 'true');
      if (cardsRow) cardsRow.querySelectorAll('.scene-card').forEach(function (c) {
        c.classList.toggle('is-active', c.getAttribute('data-scene-card') === key);
      });
      gtWithTracks(function (pool) {
        var ids = gtMatchScene(sc, pool);
        gtPlayIds(ids, '场景电台 · ' + sc.label + ' · ' + ids.length + ' 首');
      });
    });
  }

  /* ================= v20261225h p 批：音乐日历（日期表） + 今日节目时间表 ================= */
  // 日历事件只收录高置信度的音乐人生日（公历月-日，年度重复），不虚构专辑具体发行日期
  var GT_BIRTHDAYS = {
    '1-18': [{ n: '周杰伦', q: '周杰伦' }],
    '3-27': [{ n: '林俊杰', q: '林俊杰' }],
    '6-10': [{ n: '黄家驹', q: 'Beyond' }],
    '7-10': [{ n: '张学友', q: '张学友' }],
    '7-11': [{ n: '李荣浩', q: '李荣浩' }],
    '7-17': [{ n: '薛之谦', q: '薛之谦' }],
    '7-27': [{ n: '陈奕迅', q: '陈奕迅' }],
    '8-8': [{ n: '王菲', q: '王菲' }],
    '8-16': [{ n: '邓紫棋', q: '邓紫棋' }],
    '9-12': [{ n: '张国荣', q: '张国荣' }],
    '9-27': [{ n: '刘德华', q: '刘德华' }],
    '10-1': [{ n: '毛不易', q: '毛不易' }],
    '12-6': [{ n: '五月天 · 阿信', q: '阿信' }],
    '12-13': [{ n: 'Taylor Swift', q: 'Taylor Swift' }]
  };
  // 今日节目时间表：每档映射到已有场景电台 key，复用 gtMatchScene/播放队列，不新增音源逻辑
  var GT_SCHEDULE = [
    { s: 0,    e: 420,  label: '午夜助眠', desc: '安静钢琴与轻音乐，陪你缓缓入眠', scene: 'sleep',  tag: '助眠' },
    { s: 420,  e: 540,  label: '晨间节拍', desc: '通勤路上 · 轻快唤醒好心情',       scene: 'commute', tag: '通勤' },
    { s: 540,  e: 720,  label: '专注时光', desc: '学习工作 · 轻音乐高效陪伴',       scene: 'study',  tag: '专注' },
    { s: 720,  e: 840,  label: '午间流行', desc: '华语流行与新歌，午休充充电',       scene: 'love',   tag: '流行' },
    { s: 840,  e: 1020, label: '咖啡午后', desc: '慵懒爵士与原声，让节奏慢下来',     scene: 'coffee', tag: '午后' },
    { s: 1020, e: 1140, label: '运动燃脂', desc: '电子摇滚强节拍，尽情挥洒汗水',     scene: 'sport',  tag: '运动' },
    { s: 1140, e: 1320, label: '黄金情歌', desc: '华语浪漫情歌，温柔夜晚时刻',       scene: 'love',   tag: '情歌' },
    { s: 1320, e: 1440, label: '深夜电台', desc: '雨夜独处 · 治愈民谣与抒情旋律',    scene: 'rain',   tag: '治愈' }
  ];
  var gtCalCursor = null;    // 日历当前展示月份（每月 1 号）
  var gtCalSelected = null;  // 日历选中日期
  var gtSchedTimer = null;
  var gtSchedCurIdx = -2;

  function gtPad2(n) { return (n < 10 ? '0' : '') + n; }
  function gtDayMinutes(d) { return d.getHours() * 60 + d.getMinutes(); }
  function gtBirthKey(d) { return (d.getMonth() + 1) + '-' + d.getDate(); }
  function gtSchedIndexAt(mins) {
    for (var i = 0; i < GT_SCHEDULE.length; i++) {
      if (mins >= GT_SCHEDULE[i].s && mins < GT_SCHEDULE[i].e) return i;
    }
    return -1;
  }

  // 节目开播：复用场景电台引擎，并同步首页场景胶囊的激活态
  function gtPlaySceneByKey(key) {
    var sc = null;
    for (var i = 0; i < SCENES.length; i++) { if (SCENES[i].key === key) { sc = SCENES[i]; break; } }
    if (!sc) return;
    try {
      var row = $('#sceneRow');
      var chip = row ? row.querySelector('.scene-chip[data-scene="' + key + '"]') : null;
      if (row) row.querySelectorAll('.scene-chip').forEach(function (c) {
        c.classList.remove('is-active'); c.setAttribute('aria-selected', 'false');
      });
      if (chip) { chip.classList.add('is-active'); chip.setAttribute('aria-selected', 'true'); }
    } catch (e) {}
    gtWithTracks(function (pool) {
      var ids = gtMatchScene(sc, pool);
      gtPlayIds(ids, '节目开播 · ' + sc.label + ' · ' + ids.length + ' 首');
    });
  }

  // 日历生日：优先在当前在线曲库按歌手名匹配播放；曲库未收录则诚实提示并回退今日精选
  function gtPlayBirthday(name, q) {
    gtWithTracks(function (pool) {
      var hits = pool.filter(function (t) {
        return String((t.artist || '') + ' ' + (t.title || '') + ' ' + (t.album || '')).indexOf(q) >= 0;
      });
      if (hits.length) {
        gtPlayIds(hits.slice(0, 24).map(function (t) { return t.id; }), '音乐日历 · ' + name + ' 作品精选');
      } else {
        toast('在线曲库暂未收录「' + name + '」，先为你播放今日精选');
        var btn = $('#dailyMixBtn');
        if (btn) btn.click();
      }
    });
  }

  function renderGtCalGrid() {
    var grid = $('#gtCalGrid'), title = $('#gtCalTitle');
    if (!grid || !gtCalCursor) return;
    var y = gtCalCursor.getFullYear(), m = gtCalCursor.getMonth();
    if (title) title.textContent = y + '年' + (m + 1) + '月';
    var today = new Date();
    var firstOffset = (new Date(y, m, 1).getDay() + 6) % 7; // 周一为一周起点
    var start = new Date(y, m, 1 - firstOffset);
    var html = '';
    for (var i = 0; i < 42; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var inMonth = d.getMonth() === m;
      var isToday = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
      var isSel = gtCalSelected && d.getFullYear() === gtCalSelected.getFullYear() &&
        d.getMonth() === gtCalSelected.getMonth() && d.getDate() === gtCalSelected.getDate();
      var evs = GT_BIRTHDAYS[gtBirthKey(d)];
      var cls = 'gt-cal__cell';
      if (!inMonth) cls += ' is-out';
      if (isToday) cls += ' is-today';
      if (isSel) cls += ' is-selected';
      if (evs && evs.length) cls += ' has-ev';
      html += '<button type="button" class="' + cls + '" data-y="' + d.getFullYear() + '" data-m="' + d.getMonth() + '" data-d="' + d.getDate() + '"'
        + ' aria-label="' + (m + 1) + '月' + d.getDate() + '日' + ((evs && evs.length) ? '，有音乐人生日事件' : '') + '">'
        + '<span class="gt-cal__num">' + d.getDate() + '</span>'
        + ((evs && evs.length) ? '<span class="gt-cal__dot"></span>' : '')
        + '</button>';
    }
    grid.innerHTML = html;
  }

  function renderGtCalDay() {
    var box = $('#gtCalDay');
    if (!box || !gtCalSelected) return;
    var d = gtCalSelected;
    var evs = GT_BIRTHDAYS[gtBirthKey(d)] || [];
    var week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    var head = '<span class="gt-cal__day-date">' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · 星期' + week + '</span>';
    if (!evs.length) {
      box.innerHTML = head
        + '<p class="gt-cal__day-empty">这一天没有特别的音乐年鉴记录，来听听今日精选吧。</p>'
        + '<button class="gt-cal__day-btn" type="button" data-cal-daily="1">'
        + '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>'
        + '<span>播放今日精选</span></button>';
      return;
    }
    var chips = evs.map(function (ev) {
      return '<button class="gt-cal__chip" type="button" data-bd-name="' + ev.n + '" data-bd-q="' + ev.q + '">'
        + '<svg class="gt-cal__chip-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'
        + '<span class="gt-cal__chip-name">' + ev.n + '</span><em class="gt-cal__chip-tag">生日</em></button>';
    }).join('');
    box.innerHTML = head
      + '<p class="gt-cal__day-label">音乐年鉴 · 今日生日</p>'
      + '<div class="gt-cal__chips">' + chips + '</div>';
  }

  function renderGtSched() {
    var ol = $('#gtSched'), dateEl = $('#gtSchedDate'), tabDot = $('#gtSchedTabDot');
    if (!ol) return;
    var now = new Date();
    if (dateEl) {
      var week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
      dateEl.textContent = (now.getMonth() + 1) + '月' + now.getDate() + '日 周' + week;
    }
    var mins = gtDayMinutes(now);
    var cur = gtSchedIndexAt(mins);
    gtSchedCurIdx = cur;
    if (tabDot) tabDot.hidden = cur < 0;
    var html = '';
    GT_SCHEDULE.forEach(function (it, i) {
      var isNow = i === cur;
      var pct = 0;
      if (isNow) pct = Math.max(2, Math.min(99, Math.round((mins - it.s) / (it.e - it.s) * 100)));
      var timeHtml = '<div class="gt-sched__time"><b>' + gtPad2(Math.floor(it.s / 60)) + ':' + gtPad2(it.s % 60) + '</b><i>'
        + gtPad2(Math.floor(it.e / 60)) + ':' + gtPad2(it.e % 60) + '</i></div>';
      var midHtml = '<div class="gt-sched__body"><div class="gt-sched__t"><span>' + it.label + '</span>'
        + (isNow
          ? '<em class="gt-sched__onair"><i class="gt-sched__ping" aria-hidden="true"></i>正在播出</em>'
          : '<em class="gt-sched__next">' + it.tag + '</em>')
        + '</div><p>' + it.desc + '</p>'
        + (isNow ? '<div class="gt-sched__bar"><i style="width:' + pct + '%"></i></div>' : '')
        + '</div>';
      var playHtml = '<button class="gt-sched__play" type="button" data-sched-play="' + i + '" aria-label="播放' + it.label + '">'
        + (isNow
          ? '<span class="gt-sched__eq" aria-hidden="true"><i></i><i></i><i></i></span>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"/></svg>')
        + '</button>';
      html += '<li class="gt-sched__item' + (isNow ? ' is-now' : '') + '">' + timeHtml + midHtml + playHtml + '</li>';
    });
    ol.innerHTML = html;
  }

  // 每分钟轻量推进当前档进度条；跨档时整体重渲染
  function gtSchedTick() {
    if (document.hidden) return;
    var cur = gtSchedIndexAt(gtDayMinutes(new Date()));
    if (cur !== gtSchedCurIdx) { renderGtSched(); return; }
    if (cur >= 0) {
      var it = GT_SCHEDULE[cur];
      var bar = document.querySelector('#gtSched .gt-sched__item.is-now .gt-sched__bar > i');
      if (bar && it) bar.style.width = Math.max(2, Math.min(99, Math.round((gtDayMinutes(new Date()) - it.s) / (it.e - it.s) * 100))) + '%';
    }
  }

  function initCalendarSchedule() {
    var root = $('#gtCalendar');
    if (!root) return;
    var now = new Date();
    gtCalCursor = new Date(now.getFullYear(), now.getMonth(), 1);
    gtCalSelected = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    renderGtCalGrid();
    renderGtCalDay();
    renderGtSched();

    var prev = $('#gtCalPrev'), next = $('#gtCalNext');
    if (prev) prev.addEventListener('click', function () {
      gtCalCursor = new Date(gtCalCursor.getFullYear(), gtCalCursor.getMonth() - 1, 1);
      renderGtCalGrid();
    });
    if (next) next.addEventListener('click', function () {
      gtCalCursor = new Date(gtCalCursor.getFullYear(), gtCalCursor.getMonth() + 1, 1);
      renderGtCalGrid();
    });

    var grid = $('#gtCalGrid');
    if (grid) grid.addEventListener('click', function (e) {
      var cell = e.target && e.target.closest ? e.target.closest('.gt-cal__cell') : null;
      if (!cell || !grid.contains(cell)) return;
      gtCalSelected = new Date(+cell.dataset.y, +cell.dataset.m, +cell.dataset.d);
      renderGtCalGrid();
      renderGtCalDay();
    });

    var day = $('#gtCalDay');
    if (day) day.addEventListener('click', function (e) {
      var chip = e.target && e.target.closest ? e.target.closest('[data-bd-q]') : null;
      if (chip) { gtPlayBirthday(chip.dataset.bdName || '', chip.dataset.bdQ || ''); return; }
      var daily = e.target && e.target.closest ? e.target.closest('[data-cal-daily]') : null;
      if (daily) { var b = $('#dailyMixBtn'); if (b) b.click(); }
    });

    var sched = $('#gtSched');
    if (sched) sched.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-sched-play]') : null;
      if (!btn) return;
      var it = GT_SCHEDULE[+btn.dataset.schedPlay];
      if (it) gtPlaySceneByKey(it.scene);
    });

    // 移动端 Tab 切换；桌面端由 CSS 媒体查询双列同屏并隐藏 Tab
    var tabs = root.querySelector('.gt-cal__tabs');
    if (tabs) tabs.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('.gt-cal__tab') : null;
      if (!t) return;
      var name = t.dataset.pane;
      tabs.querySelectorAll('.gt-cal__tab').forEach(function (x) {
        var on = x === t;
        x.classList.toggle('is-active', on);
        x.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      var dp = $('#gtCalDatePane'), lp = $('#gtCalLinePane');
      if (dp) {
        dp.classList.toggle('is-show', name === 'date');
        if (name === 'date') dp.removeAttribute('hidden'); else dp.setAttribute('hidden', '');
      }
      if (lp) {
        lp.classList.toggle('is-show', name === 'line');
        if (name === 'line') lp.removeAttribute('hidden'); else lp.setAttribute('hidden', '');
      }
    });

    if (gtSchedTimer) clearInterval(gtSchedTimer);
    gtSchedTimer = setInterval(gtSchedTick, 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) gtSchedTick(); });
  }

  function initDailyRefresh() {
    try { initDailyRail(); } catch (e) {}
    try { initSceneRail(); } catch (e) {}
    try { initCalendarSchedule(); } catch (e) {}
  }

  /* ================= 2026 年度听歌报告（真实本地埋点 + H5 幻灯片） ================= */
  var AR_LOG_KEY = 'gt_play_log_v1';      // 每次切歌的播放日志
  var AR_DAY_KEY = 'gt_listen_daily_v1';  // 每日真实聆听秒数
  var AR_MIG_KEY = 'gt_ar_migrated_v1';   // 旧 history 迁移标记
  var AR_LOG_MAX = 1500;

  function arReadJSON(key, dft) {
    try { var v = JSON.parse(localStorage.getItem(key)); return (v == null ? dft : v); } catch (e) { return dft; }
  }
  function arWriteJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  function arDayKey(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function arFmtDate(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2);
  }
  function arEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // 切歌成功统一埋点：追加一条真实播放记录
  function arRecordPlay(track) {
    if (!track || !track.id) return;
    var log = arReadJSON(AR_LOG_KEY, []);
    if (!Array.isArray(log)) log = [];
    log.push({
      id: String(track.id),
      title: String(track.title || '未知歌曲').slice(0, 120),
      artist: String(track.artist || '未知歌手').slice(0, 80),
      genre: String(track.genre || '').slice(0, 40),
      dur: Math.round(track.duration || track.dt || 0) || 0,
      ts: Date.now()
    });
    if (log.length > AR_LOG_MAX) log = log.slice(-AR_LOG_MAX);
    arWriteJSON(AR_LOG_KEY, log);
  }

  // 旧版 40 条播放记录一次性迁移为报告种子（时间戳保留，不伪造次数）
  function arMigrateHistory() {
    if (localStorage.getItem(AR_MIG_KEY)) return;
    try {
      var old = (store.get('history', state.history || []) || []);
      var log = arReadJSON(AR_LOG_KEY, []);
      if (!Array.isArray(log)) log = [];
      var exist = {};
      log.forEach(function (x) { exist[x.id + '@' + x.ts] = 1; });
      var add = [];
      old.forEach(function (h) {
        var k = String(h.id) + '@' + (h.at || 0);
        if (!exist[k]) {
          add.push({ id: String(h.id), title: h.title || '未知歌曲', artist: h.artist || '未知歌手', genre: '', dur: 0, ts: h.at || Date.now() });
        }
      });
      if (add.length) {
        log = log.concat(add).sort(function (a, b) { return a.ts - b.ts; }).slice(-AR_LOG_MAX);
        arWriteJSON(AR_LOG_KEY, log);
      }
    } catch (e) {}
    try { localStorage.setItem(AR_MIG_KEY, '1'); } catch (e) {}
  }

  // 真实聆听时长心跳：仅在播放器处于播放状态时累计 5 秒
  function arStartHeartbeat() {
    setInterval(function () {
      try {
        var ws = window.GT && GT.Player && GT.Player.ws;
        if (!ws) return;
        var playing = false, t = 0;
        try { playing = (typeof ws.isPlaying === 'function') ? ws.isPlaying() : !!(ws.media && !ws.media.paused); } catch (e1) {}
        try { t = (typeof ws.getCurrentTime === 'function') ? ws.getCurrentTime() : (ws.media && ws.media.currentTime) || 0; } catch (e2) {}
        if (playing && t > 0 && isFinite(t)) {
          var d = arReadJSON(AR_DAY_KEY, {});
          if (!d || typeof d !== 'object') d = {};
          var k = arDayKey(new Date());
          d[k] = (d[k] || 0) + 5;
          arWriteJSON(AR_DAY_KEY, d);
        }
      } catch (e) {}
    }, 5000);
  }

  var AR_GENRE_RULES = [
    ['说唱', /说唱|rap|hip-?hop|trap|饶舌/i],
    ['摇滚', /摇滚|rock|metal|朋克|punk|乐队|livehouse/i],
    ['民谣', /民谣|folk|木吉他|弹唱/i],
    ['电子', /电子|edm|dj|house|techno|trance|dance|电音|remix|电音/i],
    ['轻音乐', /钢琴|轻音乐|纯音乐|instrumental|bgm|吉他|古筝|二胡|古典|classical|小提琴|大提琴|交响/i],
    ['R&B', /r&b|r＆b|soul|蓝调|blues|爵士|jazz/i],
    ['流行', /流行|pop|华语|国语|粤语|情歌/i]
  ];
  var AR_COLORS = {
    '流行':   { name: '雾蓝', c1: '#6ea8ff', c2: '#bcd6ff', word: '温柔共鸣', desc: '流行旋律是你的年度底色，你总在熟悉的副歌里，找到那一刻的安全感。' },
    '说唱':   { name: '焰橙', c1: '#ff9a5c', c2: '#ffd2a6', word: '锋芒节奏', desc: '节拍与押韵是你的能量来源，越真实的表达，越能点燃你的耳朵。' },
    '摇滚':   { name: '炽红', c1: '#ff5c7a', c2: '#ffb1c0', word: '热血共振', desc: '吉他声墙里藏着你的热血，那些呐喊替你说出了不甘平凡的话。' },
    '民谣':   { name: '森绿', c1: '#43ce92', c2: '#b4efd5', word: '故事远方', desc: '一把吉他、一段故事，你在民谣里收集别人的远方，也安顿自己的情绪。' },
    '电子':   { name: '幻紫', c1: '#9b7bff', c2: '#d8cbff', word: '暗夜电流', desc: '合成器与鼓点构成你的夜色，戴上耳机，世界的节奏由你掌控。' },
    '轻音乐': { name: '汀青', c1: '#41c7e6', c2: '#b6eef8', word: '平静疗愈', desc: '没有人声的旋律最懂沉默，专注、放空或入眠，都有它温柔托底。' },
    'R&B':   { name: '霓粉', c1: '#ef7ec4', c2: '#ffd0ea', word: '微醺律动', desc: '慵懒转音与松弛律动是你的情调开关，平凡日常也能听出微醺感。' }
  };
  var AR_COLOR_DEFAULT = { name: '星云紫蓝', c1: '#7c8cff', c2: '#b9c4ff', word: '无限可能', desc: '你的曲风如同星云般多元，不被单一标签定义，每一次播放都是新的探索。' };

  function arGenreOf(t) {
    var hay = [t.genre || '', t.title || '', t.artist || ''].join(' ');
    for (var i = 0; i < AR_GENRE_RULES.length; i++) {
      if (AR_GENRE_RULES[i][1].test(hay)) return AR_GENRE_RULES[i][0];
    }
    return '流行';
  }

  function arCompute(log, daily, demo) {
    var plays = log.length;
    var seconds = 0, days = 0, dayKeys = Object.keys(daily || {});
    if (dayKeys.length) {
      days = dayKeys.length;
      dayKeys.forEach(function (k) { seconds += daily[k] || 0; });
    }
    if (!seconds) log.forEach(function (t) { seconds += t.dur || 210; }); // 无心跳时用曲目时长估算
    if (!days) {
      var ds = {};
      log.forEach(function (t) { ds[arDayKey(new Date(t.ts))] = 1; });
      days = Object.keys(ds).length;
    }
    var totalMin = Math.round(seconds / 60);
    var amap = {}, smap = {}, gmap = {}, bmap = { late: 0, morn: 0, day: 0, night: 0 }, dmap = {};
    var minTs = 0, maxTs = 0;
    log.forEach(function (t) {
      var a = t.artist || '未知歌手';
      amap[a] = (amap[a] || 0) + 1;
      var sk = t.id + '||' + t.title + '||' + a;
      if (!smap[sk]) smap[sk] = { title: t.title || '未知歌曲', artist: a, n: 0 };
      smap[sk].n++;
      var g = arGenreOf(t);
      gmap[g] = (gmap[g] || 0) + 1;
      var h = new Date(t.ts).getHours();
      if (h >= 23 || h < 5) bmap.late++;
      else if (h < 9) bmap.morn++;
      else if (h < 18) bmap.day++;
      else bmap.night++;
      var dk = arDayKey(new Date(t.ts));
      dmap[dk] = (dmap[dk] || 0) + 1;
      if (!minTs || t.ts < minTs) minTs = t.ts;
      if (t.ts > maxTs) maxTs = t.ts;
    });
    function toArr(map) { return Object.keys(map).map(function (k) { return { name: k, n: map[k] }; }); }
    var artists = toArr(amap).sort(function (x, y) { return y.n - x.n || (x.name < y.name ? -1 : 1); });
    var songs = Object.keys(smap).map(function (k) { return smap[k]; }).sort(function (x, y) { return y.n - x.n; });
    var genres = toArr(gmap).sort(function (x, y) { return y.n - x.n; });
    var topGenre = genres.length ? genres[0].name : '流行';
    var buckets = [
      { key: 'late', label: '深夜', span: '23:00 - 05:00', n: bmap.late },
      { key: 'morn', label: '清晨', span: '05:00 - 09:00', n: bmap.morn },
      { key: 'day', label: '白天', span: '09:00 - 18:00', n: bmap.day },
      { key: 'night', label: '夜晚', span: '18:00 - 23:00', n: bmap.night }
    ];
    var topBucket = buckets.slice().sort(function (x, y) { return y.n - x.n; })[0] || buckets[0];
    var busiest = null;
    Object.keys(dmap).forEach(function (k) { if (!busiest || dmap[k] > busiest.n) busiest = { key: k, n: dmap[k] }; });
    var range = plays ? (arFmtDate(minTs) + ' — ' + arFmtDate(maxTs)) : (new Date().getFullYear() + '.01.01 — ' + arFmtDate(Date.now()));
    return {
      demo: !!demo, plays: plays, totalMin: totalMin,
      hours: Math.floor(totalMin / 60), mins: totalMin % 60,
      days: days, avgMin: days ? Math.round(totalMin / days) : totalMin,
      artists: artists, songs: songs, genres: genres,
      buckets: buckets, topBucket: topBucket, busiest: busiest,
      topGenre: topGenre, color: AR_COLORS[topGenre] || AR_COLOR_DEFAULT, range: range
    };
  }

  function arBuildStats() {
    var log = arReadJSON(AR_LOG_KEY, []);
    if (!Array.isArray(log)) log = [];
    var daily = arReadJSON(AR_DAY_KEY, {});
    if (!daily || typeof daily !== 'object' || Array.isArray(daily)) daily = {};
    return arCompute(log, daily, false);
  }

  // 明确标注的演示数据（用户数据不足时可预览完整样式）
  function arDemoStats() {
    var pool = [
      ['晴天', '周杰伦', '流行', 269, 9], ['七里香', '周杰伦', '流行', 299, 8], ['夜曲', '周杰伦', '说唱', 233, 6], ['稻香', '周杰伦', '民谣', 223, 7], ['青花瓷', '周杰伦', '流行', 239, 6], ['简单爱', '周杰伦', '流行', 270, 5],
      ['孤勇者', '陈奕迅', '流行', 256, 8], ['十年', '陈奕迅', '流行', 205, 6], ['富士山下', '陈奕迅', '流行', 259, 5],
      ['光年之外', 'G.E.M.邓紫棋', '流行', 235, 7], ['泡沫', 'G.E.M.邓紫棋', '流行', 258, 5],
      ['江南', '林俊杰', '流行', 268, 7], ['修炼爱情', '林俊杰', '流行', 287, 6],
      ['成都', '赵雷', '民谣', 328, 8], ['理想', '赵雷', '民谣', 313, 5],
      ['秦皇岛', '万能青年旅店', '摇滚', 423, 5], ['杀死那个石家庄人', '万能青年旅店', '摇滚', 347, 5], ['公路之歌', '痛仰乐队', '摇滚', 235, 4],
      ['Faded', 'Alan Walker', '电子', 212, 6], ['Alone', 'Marshmello', '电子', 223, 4], ['Get Lucky', 'Daft Punk', '电子', 369, 3],
      ['Summer', '久石让', '轻音乐', 154, 5], ['Merry Christmas Mr. Lawrence', '坂本龙一', '轻音乐', 308, 4], ['River Flows in You', 'Yiruma', '轻音乐', 189, 4],
      ['普通朋友', '陶喆', 'R&B', 261, 5], ['爱爱爱', '方大同', 'R&B', 247, 4]
    ];
    var totalW = pool.reduce(function (s, p) { return s + p[4]; }, 0);
    function pick() {
      var r = Math.random() * totalW;
      for (var i = 0; i < pool.length; i++) { r -= pool[i][4]; if (r <= 0) return pool[i]; }
      return pool[0];
    }
    var start = new Date(2026, 0, 1).getTime(), end = new Date(2026, 11, 23, 23, 0).getTime();
    var hourPool = [0, 1, 2, 23, 22, 23, 7, 8, 12, 13, 19, 20, 21, 21, 22, 23, 15, 16, 10];
    var log = [], daily = {};
    for (var i = 0; i < 186; i++) {
      var s = pick();
      var d = new Date(start + Math.random() * (end - start));
      d.setHours(hourPool[i % hourPool.length], Math.floor(Math.random() * 60), 0, 0);
      log.push({ id: 'demo-' + s[0], title: s[0], artist: s[1], genre: s[2], dur: s[3], ts: d.getTime() });
      var dk = arDayKey(d);
      daily[dk] = (daily[dk] || 0) + s[3];
    }
    return arCompute(log, daily, true);
  }

  /* ---------- H5 骨架与渲染 ---------- */
  var AR_SHELL_HTML =
    '<div class="ar-overlay" id="arOverlay" role="dialog" aria-modal="true" aria-labelledby="arTitle" hidden>' +
      '<div class="ar-ambient" aria-hidden="true"></div>' +
      '<section class="ar-shell">' +
        '<header class="ar-topbar"><span class="ar-topbar__brand">GREENTUNE · 2026</span>' +
          '<button class="ar-iconbtn" id="arClose" type="button" aria-label="关闭年度报告">' +
            '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
          '</button></header>' +
        '<div class="ar-ribbon" id="arRibbon" hidden>演示数据预览 · 非你的真实听歌记录</div>' +
        '<div class="ar-deck" id="arDeck"></div>' +
        '<footer class="ar-footer">' +
          '<div class="ar-dots" id="arDots" role="tablist" aria-label="报告分页"></div>' +
          '<div class="ar-nav">' +
            '<button class="ar-navbtn" id="arPrev" type="button">上一页</button>' +
            '<span class="ar-page" id="arPage">1 / 1</span>' +
            '<button class="ar-navbtn ar-navbtn--primary" id="arNext" type="button">开启报告</button>' +
          '</div>' +
        '</footer>' +
      '</section>' +
    '</div>';

  var arUI = null;

  function arAvatar(name, cls) {
    var ch = arEsc((name || '?').trim().charAt(0).toUpperCase());
    return '<span class="ar-avatar ' + (cls || '') + '">' + ch + '</span>';
  }

  function arCoverHTML(st) {
    return '<section class="ar-slide ar-slide--cover">' +
      '<div class="ar-cover__glow" aria-hidden="true"></div>' +
      '<div class="ar-cover__year">2026</div>' +
      '<h1 class="ar-cover__title" id="arTitle">年度听歌报告</h1>' +
      '<p class="ar-cover__sub">旋律走过四季<br>这一份只属于你的音乐记忆</p>' +
      '<div class="ar-cover__chip"><i aria-hidden="true"></i>' + (st.demo ? '演示模式 · 数据为生成示例' : '基于本机真实播放记录生成') + '</div>' +
      '<button class="ar-cover__cta" type="button" data-ar-action="start">开启我的报告</button>' +
      '<button class="ar-cover__demo" type="button" data-ar-action="demo">还没有数据？先看演示样式</button>' +
      '<div class="ar-cover__hint">上滑或点击按钮翻页</div>' +
    '</section>';
  }

  function arEmptyHTML() {
    return '<section class="ar-slide ar-slide--empty">' +
      '<div class="ar-disc" aria-hidden="true"><span></span></div>' +
      '<h2 class="ar-empty__title">报告正在蓄势中</h2>' +
      '<p class="ar-empty__text">再听几首歌，绿音就能生成你的年度歌手、曲风图谱、听歌节律与专属音乐颜色。<br>报告只统计这台设备上的真实播放，不会编造你的年度数据。</p>' +
      '<button class="ar-bigbtn" type="button" data-ar-action="discover">去听今日推荐</button>' +
      '<button class="ar-textbtn" type="button" data-ar-action="demo">先预览演示数据样式</button>' +
    '</section>';
  }

  function arOverviewHTML(st) {
    var sent = st.busiest ? ('最活跃的一天是 <em>' + arEsc(st.busiest.key) + '</em>，那天你播放了 <em>' + st.busiest.n + '</em> 首歌。') : '多听几天，这里会出现你的听歌节奏。';
    return '<section class="ar-slide">' +
      '<header class="ar-head"><span class="ar-kicker">OVERVIEW · 年度总览</span><h2>这一年，音乐一直都在</h2></header>' +
      '<div class="ar-stat-grid">' +
        '<div class="ar-stat"><b>' + st.plays + '</b><span>次播放</span></div>' +
        '<div class="ar-stat"><b>' + st.hours + '<i>h</i> ' + st.mins + '<i>m</i></b><span>累计聆听</span></div>' +
        '<div class="ar-stat"><b>' + st.days + '</b><span>天有音乐相伴</span></div>' +
      '</div>' +
      '<p class="ar-lead">平均每天聆听约 <em>' + st.avgMin + '</em> 分钟。' + sent + '</p>' +
      '<div class="ar-note">统计口径：本机播放日志 + 真实播放时长心跳；所有数据仅保存在当前设备。</div>' +
    '</section>';
  }

  function arArtistsHTML(st) {
    var top = st.artists.slice(0, 3);
    while (top.length < 3) top.push({ name: '— —', n: 0, ph: true });
    var order = [top[1], top[0], top[2]];
    var podium = order.map(function (a, idx) {
      var realIdx = (a === top[0]) ? 0 : (a === top[1] ? 1 : 2);
      return '<div class="ar-podium__item ar-podium__item--' + (realIdx + 1) + (a.ph ? ' is-ph' : '') + '">' +
        (realIdx === 0 ? '<span class="ar-crown"><svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path d="M3.5 8.2l4.2 3.6L12 5.4l4.3 6.4 4.2-3.6-1.5 9.4H5L3.5 8.2z" fill="currentColor"/><rect x="5" y="18.4" width="14" height="2" rx="1" fill="currentColor"/></svg></span>' : '') +
        arAvatar(a.name, realIdx === 0 ? ' ar-avatar--lg' : '') +
        '<b>' + arEsc(a.name) + '</b><span>' + a.n + ' 次播放</span></div>';
    }).join('');
    var rest = st.artists.slice(3, 7).map(function (a, i) {
      return '<div class="ar-rankrow"><span class="ar-ranknum">' + (i + 4) + '</span>' + arAvatar(a.name) +
        '<b class="ar-ellipsis">' + arEsc(a.name) + '</b><em>' + a.n + ' 次</em></div>';
    }).join('');
    var lead = st.artists.length ? ('你把最多的播放，给了 <em>' + arEsc(st.artists[0].name) + '</em>') : '继续听歌，年度歌手就会出现';
    return '<section class="ar-slide">' +
      '<header class="ar-head"><span class="ar-kicker">ARTISTS · 年度歌手</span><h2>谁占据了你的耳机</h2></header>' +
      '<div class="ar-podium">' + podium + '</div>' +
      (rest ? '<div class="ar-ranklist">' + rest + '</div>' : '') +
      '<p class="ar-lead ar-lead--center">' + lead + '</p>' +
    '</section>';
  }

  // 条形宽度：极差归一 + 34% 基线，避免稀疏/并列数据（如每首均 1 次）时所有条都满宽
  function arBarW(top, n) {
    if (!top || !top.length) return 8;
    var max = top[0].n, min = top[top.length - 1].n;
    if (!(max > min)) return 34;
    return Math.max(12, Math.round(34 + 66 * (n - min) / (max - min)));
  }

  function arSongsHTML(st) {
    var topSongs = st.songs.slice(0, 5);
    var rows = topSongs.map(function (s, i) {
      var w = arBarW(topSongs, s.n);
      return '<div class="ar-song">' +
        '<div class="ar-song__line"><span class="ar-ranknum ar-ranknum--lg">' + (i + 1) + '</span>' +
          '<div class="ar-song__meta"><b class="ar-ellipsis">' + arEsc(s.title) + '</b><span class="ar-ellipsis">' + arEsc(s.artist) + '</span></div>' +
          '<em>' + s.n + ' 次</em></div>' +
        '<div class="ar-bar"><i style="--w:' + w + '%"></i></div>' +
      '</div>';
    }).join('');
    if (!rows) rows = '<div class="ar-empty-mini">还没有歌曲记录，去播放几首吧。</div>';
    return '<section class="ar-slide">' +
      '<header class="ar-head"><span class="ar-kicker">SONGS · 年度歌曲</span><h2>循环最多的旋律</h2></header>' +
      '<div class="ar-songs">' + rows + '</div>' +
      '<p class="ar-lead ar-lead--center">有些歌，年度报告替你记住了你重播的次数。</p>' +
    '</section>';
  }

  function arGenresHTML(st) {
    var topGenres = st.genres.slice(0, 7);
    var rows = topGenres.map(function (g) {
      var c = (AR_COLORS[g.name] || AR_COLOR_DEFAULT);
      var w = arBarW(topGenres, g.n);
      var pct = Math.round(g.n / st.plays * 100);
      return '<div class="ar-genre"><div class="ar-genre__line"><b>' + arEsc(g.name) + '</b><span>' + g.n + ' 次 · ' + pct + '%</span></div>' +
        '<div class="ar-bar"><i style="--w:' + w + '%;--c1:' + c.c1 + ';--c2:' + c.c2 + '"></i></div></div>';
    }).join('');
    if (!rows) rows = '<div class="ar-empty-mini">曲风图谱将在听歌后点亮。</div>';
    return '<section class="ar-slide">' +
      '<header class="ar-head"><span class="ar-kicker">GENRES · 曲风图谱</span><h2>你的耳朵偏爱什么</h2></header>' +
      '<div class="ar-genres">' + rows + '</div>' +
      '<p class="ar-lead ar-lead--center">年度主导曲风：<em>' + arEsc(st.topGenre) + '</em> · 关键词「' + arEsc(st.color.word) + '」</p>' +
    '</section>';
  }

  function arRhythmHTML(st) {
    var cards = st.buckets.map(function (b) {
      var pct = st.plays ? Math.round(b.n / st.plays * 100) : 0;
      return '<div class="ar-bucket ar-bucket--' + b.key + '"><b>' + pct + '<i>%</i></b><span class="ar-bucket__label">' + b.label + '</span><small>' + b.span + ' · ' + b.n + '次</small></div>';
    }).join('');
    return '<section class="ar-slide">' +
      '<header class="ar-head"><span class="ar-kicker">RHYTHM · 听歌节律</span><h2>你通常什么时候听歌</h2></header>' +
      '<div class="ar-buckets">' + cards + '</div>' +
      '<div class="ar-callout">你的音乐高峰在 <b>' + arEsc(st.topBucket.label) + '</b> 时段（' + arEsc(st.topBucket.span) + '），' +
        (st.topBucket.key === 'late' ? '深夜的旋律，是只属于你的情绪出口。' : '让合适的 BGM 陪你度过这段时光。') + '</div>' +
    '</section>';
  }

  function arColorHTML(st) {
    var c = st.color;
    return '<section class="ar-slide ar-slide--color">' +
      '<header class="ar-head ar-head--center"><span class="ar-kicker">COLOR · 年度音乐颜色</span><h2>如果音乐有颜色</h2></header>' +
      '<div class="ar-orb" style="--c1:' + c.c1 + ';--c2:' + c.c2 + '"><span>' + arEsc(c.name) + '</span></div>' +
      '<div class="ar-colorword">年度关键词 · <b>' + arEsc(c.word) + '</b></div>' +
      '<p class="ar-lead ar-lead--center">' + arEsc(c.desc) + '</p>' +
      '<div class="ar-colormeta">由你今年最常听的「' + arEsc(st.topGenre) + '」曲线调制</div>' +
    '</section>';
  }

  function arShareHTML(st) {
    var topA = st.artists[0] ? st.artists[0].name : '— —';
    var topS = st.songs[0] ? st.songs[0].title : '— —';
    var c = st.color;
    return '<section class="ar-slide ar-slide--share">' +
      '<header class="ar-head ar-head--center"><span class="ar-kicker">SHARE · 音乐名片</span><h2>收下你的年度名片</h2></header>' +
      '<div class="ar-card" style="--c1:' + c.c1 + ';--c2:' + c.c2 + '">' +
        '<div class="ar-card__top"><b>GreenTune 绿音音乐</b><span>2026 ANNUAL REPORT</span></div>' +
        '<div class="ar-card__year">2026</div>' +
        '<div class="ar-card__row"><span>年度歌手</span><b>' + arEsc(topA) + '</b></div>' +
        '<div class="ar-card__row"><span>年度歌曲</span><b class="ar-ellipsis">' + arEsc(topS) + '</b></div>' +
        '<div class="ar-card__row"><span>聆听时长</span><b>' + st.hours + ' 小时 ' + st.mins + ' 分</b></div>' +
        '<div class="ar-card__row"><span>音乐颜色</span><b>' + arEsc(c.name) + ' · ' + arEsc(c.word) + '</b></div>' +
        '<div class="ar-card__foot">' + arEsc(st.range) + ' · 数据仅存于本机</div>' +
      '</div>' +
      '<p class="ar-share-tip">可直接截屏，保存或分享你的音乐名片</p>' +
      '<div class="ar-btnrow"><button class="ar-bigbtn" type="button" data-ar-action="restart">再看一遍</button>' +
      '<button class="ar-bigbtn ar-bigbtn--ghost" type="button" data-ar-action="close">关闭报告</button></div>' +
    '</section>';
  }

  function arSetIdx(i) {
    if (!arUI || !arUI.slides.length) return;
    var n = arUI.slides.length;
    arUI.idx = Math.max(0, Math.min(n - 1, i));
    var dots = arUI.dotsEl.querySelectorAll('.ar-dot');
    dots.forEach(function (d, di) { d.classList.toggle('on', di === arUI.idx); });
    $('#arPage').textContent = (arUI.idx + 1) + ' / ' + n;
    var prev = $('#arPrev'), next = $('#arNext');
    prev.disabled = arUI.idx === 0;
    next.textContent = arUI.idx === 0 ? '开启报告' : (arUI.idx === n - 1 ? '再看一遍' : '下一页');
  }

  function arGo(i) {
    if (!arUI || !arUI.slides.length) return;
    var idx = Math.max(0, Math.min(arUI.slides.length - 1, i));
    var slide = arUI.slides[idx];
    try {
      arUI.deck.scrollTo({ top: slide.offsetTop, behavior: 'smooth' });
    } catch (e) {
      arUI.deck.scrollTop = slide.offsetTop;
    }
    arSetIdx(idx);
  }

  function arRender(st) {
    var deck = arUI.deck;
    arUI.stats = st;
    arUI.ov.style.setProperty('--ar-c1', st.color.c1);
    arUI.ov.style.setProperty('--ar-c2', st.color.c2);
    $('#arRibbon').hidden = !st.demo;
    deck.classList.remove('ar-ready');
    var empty = !st.demo && st.plays < 3;
    arUI.ov.classList.toggle('is-single', empty);
    var html;
    if (empty) {
      html = arEmptyHTML();
    } else {
      html = arCoverHTML(st) + arOverviewHTML(st) + arArtistsHTML(st) + arSongsHTML(st) +
             arGenresHTML(st) + arRhythmHTML(st) + arColorHTML(st) + arShareHTML(st);
    }
    deck.innerHTML = html;
    arUI.slides = Array.prototype.slice.call(deck.querySelectorAll('.ar-slide'));
    arUI.dotsEl.innerHTML = arUI.slides.map(function (_, i) {
      return '<button class="ar-dot" type="button" data-i="' + i + '" aria-label="第 ' + (i + 1) + ' 页"></button>';
    }).join('');
    arUI.idx = 0;
    deck.scrollTop = 0;
    if (arUI.io) arUI.slides.forEach(function (s) { arUI.io.observe(s); });
    arSetIdx(0);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        deck.classList.add('ar-ready');
        if (arUI.slides[0]) arUI.slides[0].classList.add('in');
      });
    });
  }

  function openAnnual(demo) {
    if (!arUI) return;
    var st = demo ? arDemoStats() : arBuildStats();
    arRender(st);
    arUI.ov.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { var c = $('#arClose'); if (c) try { c.focus({ preventScroll: true }); } catch (e) { c.focus(); } }, 80);
  }

  function closeAnnual() {
    if (!arUI) return;
    arUI.ov.hidden = true;
    document.body.style.overflow = '';
    var entry = $('#annualReportEntry');
    if (entry && document.activeElement && document.activeElement.id === 'arClose') { try { entry.focus({ preventScroll: true }); } catch (e) {} }
  }

  function arBindShell() {
    var ov = $('#arOverlay'), deck = $('#arDeck');
    arUI = { ov: ov, deck: deck, dotsEl: $('#arDots'), slides: [], idx: 0, io: null, stats: null };
    $('#arClose').addEventListener('click', closeAnnual);
    $('#arPrev').addEventListener('click', function () { arGo(arUI.idx - 1); });
    $('#arNext').addEventListener('click', function () {
      if (arUI.idx === 0) arGo(1);
      else if (arUI.idx >= arUI.slides.length - 1) arGo(0);
      else arGo(arUI.idx + 1);
    });
    arUI.dotsEl.addEventListener('click', function (e) {
      var d = e.target.closest ? e.target.closest('[data-i]') : null;
      if (d) arGo(parseInt(d.getAttribute('data-i'), 10) || 0);
    });
    deck.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-ar-action]') : null;
      if (!b) return;
      var act = b.getAttribute('data-ar-action');
      if (act === 'start') arGo(1);
      else if (act === 'demo') openAnnual(true);
      else if (act === 'restart') arGo(0);
      else if (act === 'close') closeAnnual();
      else if (act === 'discover') {
        closeAnnual();
        setTimeout(function () { var m = $('#dailyMixBtn'); if (m) m.click(); else showView('home'); }, 160);
      }
    });
    if ('IntersectionObserver' in window) {
      arUI.io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('in');
            var i = arUI.slides.indexOf(en.target);
            if (i >= 0) arSetIdx(i);
          }
        });
      }, { root: deck, threshold: 0.55 });
    } else {
      arUI.slides.forEach(function (s) { s.classList.add('in'); });
    }
    document.addEventListener('keydown', function (e) {
      if (!ov || ov.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); closeAnnual(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); arGo(arUI.idx + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); arGo(arUI.idx - 1); }
    });
  }

  function initAnnualReport() {
    try { arMigrateHistory(); } catch (e) {}
    try { arStartHeartbeat(); } catch (e) {}
    var entry = $('#annualReportEntry');
    if (entry) entry.addEventListener('click', function () { try { openAnnual(false); } catch (e) {} });
    if (!$('#arOverlay')) {
      document.body.insertAdjacentHTML('beforeend', AR_SHELL_HTML);
      arBindShell();
    }
    window.GT = window.GT || {};
    window.GT.AnnualReport = { open: function () { openAnnual(false); }, openDemo: function () { openAnnual(true); }, close: closeAnnual };
  }

  /* ================= v20261224i 听歌足迹：每日签到 + 成就徽章 (Code-B 2026-12-30: 16 枚成就墙, ACHIEVEMENTS_SPEC) ================= */
  var ACHV_KEY = 'gt_achv_v1';

  /* 成就总表: 现有 7 枚(strip=true 上 meView 徽章条) + 新增 9 枚(仅成就墙)
     cond(st, best, achv) -> {on, prog}; 【占位】项见 ACHIEVEMENTS_SPEC §1.2/§四-6 */
  var ACHV_TABLE = [
    { id: 'first_song', name: '第一首歌', desc: '完成第一次播放', icon: 'music', tier: 'common', strip: true,
      cond: function (st) { return { on: st.plays >= 1, prog: Math.min(st.plays, 1) + '/1' }; } },
    { id: 'collector', name: '收藏家', desc: '收藏 10 首歌曲', icon: 'heart', tier: 'rare', strip: true,
      cond: function (st) { return { on: st.liked >= 10, prog: Math.min(st.liked, 10) + '/10' }; } },
    { id: 'checkin_3', name: '三日不辍', desc: '连续签到 3 天', icon: 'star', tier: 'common', strip: true,
      cond: function (st, best) { return { on: best >= 3, prog: Math.min(best, 3) + '/3' }; } },
    { id: 'checkin_7', name: '七日之约', desc: '连续签到 7 天', icon: 'star', tier: 'rare', strip: true,
      cond: function (st, best) { return { on: best >= 7, prog: Math.min(best, 7) + '/7' }; } },
    { id: 'listen_1h', name: '一小时听众', desc: '累计聆听 1 小时', icon: 'clock', tier: 'common', strip: true,
      cond: function (st) { return { on: st.sec >= 3600, prog: Math.min(Math.floor(st.sec / 60), 60) + '/60 分' }; } },
    { id: 'style_explorer', name: '风格探索者', desc: '听过 8 位不同歌手', icon: 'headphones', tier: 'rare', strip: true,
      cond: function (st) { return { on: st.artists >= 8, prog: Math.min(st.artists, 8) + '/8' }; } },
    { id: 'festive_duan', name: '双旦知音', desc: '双旦季限定 · 12/24-1/3 到访即点亮', icon: 'star', tier: 'limited', strip: true, festive: true,
      cond: function (st, best, achv) {
        var on = !!(achv && achv.festive);
        return { on: on, prog: on ? '已解锁' : (festInfo() ? '到访即点亮' : '季节限定 · 未赶上明年再见') };
      } },
    { id: 'listen_10h', name: '十小时陪伴', desc: '累计聆听满 10 小时', icon: 'disc-3', tier: 'rare',
      cond: function (st) { return { on: st.sec >= 36000, prog: Math.floor(st.sec / 60) + '/600 分' }; } },
    { id: 'genre_wanderer', name: '曲风漫游者', desc: '听过 6 种不同曲风', icon: 'shuffle', tier: 'rare',
      cond: function (st) { return { on: st.genres >= 6, prog: Math.min(st.genres, 6) + '/6' }; } },
    { id: 'checkin_14', name: '双周之诺', desc: '连续签到 14 天', icon: 'star', tier: 'rare',
      cond: function (st, best) { return { on: best >= 14, prog: Math.min(best, 14) + '/14' }; } },
    { id: 'checkin_30', name: '一月不辍', desc: '连续签到 30 天', icon: 'star', tier: 'epic',
      cond: function (st, best) { return { on: best >= 30, prog: Math.min(best, 30) + '/30' }; } },
    { id: 'checkin_100', name: '百日之声', desc: '连续签到 100 天', icon: 'trending-up', tier: 'legend',
      cond: function (st, best) { return { on: best >= 100, prog: Math.min(best, 100) + '/100' }; } },
    { id: 'night_dawn', name: '月色与晨光', desc: '深夜与清晨，都留给了音乐', icon: 'bell', tier: 'epic',
      cond: function (st) {
        return { on: st.nightCnt >= 10 && st.dawnCnt >= 10,
          prog: '深夜 ' + Math.min(st.nightCnt, 10) + '/10 · 清晨 ' + Math.min(st.dawnCnt, 10) + '/10' };
      } },
    /* 【占位】主条件「自建歌单 ≥1 且含 ≥10 歌」待歌单管理上线后切换, 现按足迹过渡条件 (ACHIEVEMENTS_SPEC §1.2-7) */
    { id: 'list_maker', name: '歌单营造师', desc: '你的足迹，本身就是一张歌单', icon: 'list-music', tier: 'epic',
      cond: function (st) { return { on: st.uniqTracks >= 80, prog: Math.min(st.uniqTracks, 80) + '/80' }; } },
    /* 【占位】「把歌分享给朋友 ≥1 次」并列条件待分享功能接通后追加 (ACHIEVEMENTS_SPEC §1.2-8) */
    { id: 'first_voice', name: '知音之声', desc: '写下第一条听歌心情', icon: 'mic', tier: 'common',
      cond: function (st) { return { on: st.comments >= 1, prog: Math.min(st.comments, 1) + '/1' }; } },
    { id: 'hop_explorer', name: '切歌漫游家', desc: '一天内切歌探索 30 次', icon: 'skip-forward', tier: 'common',
      cond: function (st) { return { on: st.maxPlaysPerDay >= 30, prog: Math.min(st.maxPlaysPerDay, 30) + '/30' }; } }
  ];

  function achvRead() {
    var d = arReadJSON(ACHV_KEY, null);
    if (!d || typeof d !== 'object') d = {};
    if (!Array.isArray(d.days)) d.days = [];
    if (typeof d.best !== 'number') d.best = 0;
    if (!d.unlocked || typeof d.unlocked !== 'object') {
      d.unlocked = {};
      d._silent = true;   // 向后兼容: 旧数据无 unlocked 字段 → 首帧静默补写时间戳, 不弹 toast (防老用户 16 连轰炸)
    }
    return d;
  }

  function achvStreak(days, todayKey) {
    var set = {};
    (days || []).forEach(function (k) { set[k] = 1; });
    var cur = new Date();
    if (!set[todayKey]) cur.setDate(cur.getDate() - 1);   // 今天未签：从昨天起算连续
    var n = 0;
    while (set[arDayKey(cur)]) { n++; cur.setDate(cur.getDate() - 1); }
    return n;
  }

  function achvStats() {
    var log = arReadJSON(AR_LOG_KEY, []);
    if (!Array.isArray(log)) log = [];
    var daily = arReadJSON(AR_DAY_KEY, {});
    var sec = 0;
    if (daily && typeof daily === 'object') Object.keys(daily).forEach(function (k) { sec += (+daily[k] || 0); });
    // Code-B: 补 genres/uniqTracks/maxPlaysPerDay/nightCnt/dawnCnt/comments (一次性遍历 ≤AR_LOG_MAX 条)
    var artists = {}, genres = {}, tracks = {}, perDay = {}, nightCnt = 0, dawnCnt = 0;
    log.forEach(function (x) {
      if (!x) return;
      if (x.artist) artists[x.artist] = 1;
      if (x.genre) genres[x.genre] = 1;   // genre 可为空串, 剔除
      if (x.id) tracks[x.id] = 1;
      var ts = +x.ts;
      if (ts) {
        var dt = new Date(ts);
        var dk = arDayKey(dt);
        perDay[dk] = (perDay[dk] || 0) + 1;
        var hr = dt.getHours();
        if (hr >= 23 || hr < 5) nightCnt++;
        else if (hr >= 5 && hr < 8) dawnCnt++;
      }
    });
    var maxPlaysPerDay = 0;
    Object.keys(perDay).forEach(function (k) { if (perDay[k] > maxPlaysPerDay) maxPlaysPerDay = perDay[k]; });
    var comments = 0;
    var cmap = store.get('comments', {});
    if (cmap && typeof cmap === 'object') Object.keys(cmap).forEach(function (k) { if (Array.isArray(cmap[k])) comments += cmap[k].length; });
    return { plays: log.length, sec: sec, artists: Object.keys(artists).length, liked: Object.keys(P.liked || {}).length,
      genres: Object.keys(genres).length, uniqTracks: Object.keys(tracks).length,
      maxPlaysPerDay: maxPlaysPerDay, nightCnt: nightCnt, dawnCnt: dawnCnt, comments: comments };
  }

  /* 遍历 ACHV_TABLE 生成渲染链 {ic,name,tip,on,prog} + {id,tier}; 限定徽章窗口外仅已解锁者进徽章条 */
  function achvBadges(st, best, achv) {
    var list = [];
    ACHV_TABLE.forEach(function (a) {
      var r = a.cond(st, best, achv);
      var showStrip = !a.festive || r.on || !!festInfo();
      list.push({ id: a.id, ic: a.icon, name: a.name, tip: a.desc, on: !!r.on, prog: r.prog, tier: a.tier, strip: !!a.strip && showStrip });
    });
    return list;
  }

  function achvPad(x) { return (x < 10 ? '0' : '') + x; }

  function achvUnlockedCount(d, list) {
    var n = 0;
    list.forEach(function (b) { if (d.unlocked[b.id]) n++; });
    return n;
  }

  function renderAchievements() {
    var week = $('#achvWeek');
    if (!week) return;
    var d = achvRead();
    var today = new Date();
    var todayKey = arDayKey(today);
    var signed = d.days.indexOf(todayKey) !== -1;
    var streak = achvStreak(d.days, todayKey);
    var best = Math.max(d.best || 0, streak);
    var btn = $('#achvCheckinBtn');
    if (btn) {
      btn.textContent = signed ? '已签到 ✓' : '今日签到';
      btn.classList.toggle('is-done', signed);
      btn.disabled = signed;
    }
    var sub = $('#achvSub');
    if (sub) {
      sub.textContent = signed ? ('已连续签到 ' + streak + ' 天 · 最长连续 ' + best + ' 天') :
        (streak > 0 ? ('已连续签到 ' + streak + ' 天，今天记得别断签') : '每天来签个到，连续打卡点亮徽章');
    }
    var wd = ['日', '一', '二', '三', '四', '五', '六'];
    var html = '';
    for (var i = 6; i >= 0; i--) {
      var dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      var k = arDayKey(dt);
      var on = d.days.indexOf(k) !== -1;
      var isToday = i === 0;
      html += '<div class="achv-day' + (on ? ' is-done' : '') + (isToday ? ' is-today' : '') + '" title="' + k + '">' +
        '<i>' + (on ? '✓' : wd[dt.getDay()]) + '</i><span>' + (isToday ? '今天' : wd[dt.getDay()]) + '</span></div>';
    }
    week.innerHTML = html;

    var st = achvStats();
    var list = achvBadges(st, best, d);
    // 统一解锁检测 (Code-B: 替代旧 3/7 硬编码 toast): 新点亮 → 写时间戳 + toast; 首帧静默补写
    var changed = false;
    list.forEach(function (b) {
      if (b.on && !d.unlocked[b.id]) {
        d.unlocked[b.id] = Date.now();
        changed = true;
        if (!d._silent) toast('🏅 解锁成就「' + b.name + '」');
      }
    });
    if (changed || d._silent) arWriteJSON(ACHV_KEY, d);
    d._silent = false;

    // meView 徽章条: 仅现有 7 枚 (全 16 枚在成就墙); 渲染链结构不动, 只加 tier class
    var bhtml = '';
    list.forEach(function (b) {
      if (!b.strip) return;
      bhtml += '<div class="achv-badge achv-badge--' + b.tier + (b.on ? ' is-on' : '') + '" title="' + b.tip + (b.on ? ' · 已解锁' : ' · 进度 ' + b.prog) + '">' +
        '<span class="achv-badge__ic">' + icon(b.ic) + '</span>' +
        '<span class="achv-badge__meta"><b>' + b.name + '</b><em>' + (b.on ? '已解锁' : b.prog) + '</em></span></div>';
    });
    var box = $('#achvBadges');
    if (box) box.innerHTML = bhtml;

    var allBtn = $('#achvWallBtn');
    if (allBtn) allBtn.textContent = '查看全部徽章（已解锁 ' + achvUnlockedCount(d, list) + '/' + ACHV_TABLE.length + '）→';
    if (achvWall && !achvWall.hidden) achvWallRender(list, d);
  }

  /* ---------- 成就墙面板 (新 overlay, 仿 AR_SHELL_HTML 模式, 不堆 meView) ---------- */
  var ACHV_WALL_HTML =
    '<div class="achv-wall-overlay" id="achvWallOverlay" role="dialog" aria-modal="true" aria-labelledby="achvWallTitle" hidden>' +
      '<section class="achv-wall-shell">' +
        '<header class="achv-wall__head">' +
          '<div class="achv-wall__headtext"><h3 id="achvWallTitle">听歌徽章</h3><p>每一枚，都是你和音乐相处的日子</p></div>' +
          '<button class="achv-wall__close" type="button" id="achvWallClose" aria-label="关闭听歌徽章">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
          '</button>' +
        '</header>' +
        '<p class="achv-wall__prog" id="achvWallProg"></p>' +
        '<div class="achv-wall__grid" id="achvWallGrid"></div>' +
        '<p class="achv-wall__hint">按 Esc 或点空白处可关闭</p>' +
      '</section>' +
    '</div>';
  var achvWall = null;

  function achvWallRender(list, d) {
    var grid = $('#achvWallGrid');
    if (!grid) return;
    if (!list || !d) {
      d = achvRead();
      var st = achvStats();
      var streak = achvStreak(d.days, arDayKey(new Date()));
      var best = Math.max(d.best || 0, streak);
      list = achvBadges(st, best, d);
    }
    var n = achvUnlockedCount(d, list);
    var progEl = $('#achvWallProg');
    if (progEl) progEl.textContent = n ? ('已解锁 ' + n + '/' + ACHV_TABLE.length + ' · 继续点亮') : '';
    var html = '';
    if (!n) html += '<p class="achv-wall__empty">还没有点亮的徽章——随便播一首歌，就能拿到「第一首歌」。</p>';
    list.forEach(function (b) {
      var ts = b.on && d.unlocked[b.id] ? new Date(d.unlocked[b.id]) : null;
      var dateStr = ts ? (ts.getFullYear() + '-' + achvPad(ts.getMonth() + 1) + '-' + achvPad(ts.getDate()) + ' 点亮') : '';
      html += '<div class="achv-wall-card achv-wall-card--' + b.tier + (b.on ? ' is-on' : '') + '">' +
        '<span class="achv-badge__ic">' + icon(b.ic) + '</span>' +
        '<span class="achv-wall-card__meta"><b>' + b.name + '</b>' +
        '<em>' + (b.on ? ('已解锁' + (dateStr ? ' · ' + dateStr : '')) : b.prog) + '</em>' +
        '<i>' + b.tip + '</i></span></div>';
    });
    grid.innerHTML = html;
  }

  function openAchvWall() {
    if (!achvWall) return;
    achvWall.hidden = false;
    achvWallRender();
  }
  function closeAchvWall() { if (achvWall) achvWall.hidden = true; }

  function achvWallBind() {
    achvWall = $('#achvWallOverlay');
    if (!achvWall) return;
    var closeBtn = $('#achvWallClose');
    if (closeBtn) closeBtn.addEventListener('click', closeAchvWall);
    achvWall.addEventListener('click', function (e) { if (e.target === achvWall) closeAchvWall(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && achvWall && !achvWall.hidden) { e.preventDefault(); closeAchvWall(); }
    });
  }

  function initAchievements() {
    var btn = $('#achvCheckinBtn');
    if (btn) btn.addEventListener('click', function () {
      var d = achvRead();
      var todayKey = arDayKey(new Date());
      if (d.days.indexOf(todayKey) !== -1) { toast('今天已经签到过啦'); renderAchievements(); return; }
      var beforeBest = d.best || 0;
      d.days.push(todayKey);
      if (d.days.length > 180) d.days = d.days.slice(-180);
      var streak = achvStreak(d.days, todayKey);
      d.best = Math.max(beforeBest, streak);
      arWriteJSON(ACHV_KEY, d);
      // Code-B: 成就解锁 toast 由 renderAchievements 统一检测触发, 删除旧 3/7 硬编码分支
      renderAchievements();
      toast('签到成功 · 已连续签到 ' + streak + ' 天');
    });
    if (!$('#achvWallOverlay')) {
      document.body.insertAdjacentHTML('beforeend', ACHV_WALL_HTML);
      achvWallBind();
    }
    var wallBtn = $('#achvWallBtn');
    if (wallBtn) wallBtn.addEventListener('click', openAchvWall);
    renderAchievements();
  }

  /* ================= Code-B 2026-12-30 帮助中心面板 (HELP_PANEL_COPY.md) =================
     文案单点: HELP_COPY 即上版文案, 勿散写 HTML; online:false = 功能未接通【占位】条目, 渲染层过滤不展示 */
  var HELP_COPY = {
    sections: [
      { title: '快速开始', items: [
        { txt: '顶部搜索框输入歌名、歌手或专辑，回车即搜；联想词用 ↑↓ 选、Enter 确认、Esc 关闭。', online: true },
        { txt: '不知道听什么？点搜索页的热门搜索词直接开听。', online: true },
        { txt: '任意列表点一下歌曲就开始播，不用先「加入」。', online: true },
        { txt: '鼠标悬停（手机长按）歌曲行：下一首播放 / 加入队列 / 收藏 / 更多。', online: true },
        { txt: '播放条点 ☰ 打开队列抽屉：可拖拽排序、删除、清空；播放模式两处同步切换。', online: true }
      ] },
      { title: '播放与歌词', items: [
        { txt: '点封面进入沉浸模式：黑胶唱机 + 3D 粒子 + 大歌词；唱片可以用手拨着转。', online: true },
        { txt: '歌词逐句精准同步，当前句高亮居中；对不齐就用 -0.5s / +0.5s 按钮微调。', online: true },
        { txt: '播放条上有：词（歌词）、倍速、音质、音效、睡眠定时、评论。', online: true },
        { txt: '外文歌在「个人中心 → 偏好设置」打开歌词翻译；歌词字号分标准 / 大 / 特大。', online: true }
      ] },
      { title: '个性化', items: [
        { txt: '个人中心 →「个性化中心」：主题深浅、皮肤、粒子预设、播放条样式一处管。', online: true },
        { txt: '16 套皮肤随点随换（含 5 款彩胶盘面），粒子颜色跟着皮肤走；也可以自选一个主题色。', online: true },
        { txt: '「氛围场景」打开粒子 DIY Studio：形状、数量、大小、重力、风力都能调，不确定就点随机找灵感。', online: true },
        { txt: '长辈用「关怀模式」：字大、按钮大、动效柔；老设备开「性能模式」更流畅。', online: true },
        { txt: '未来概念版（黑洞唱片 + 星云画布）在偏好设置里尝鲜，随时可关回经典版。', online: true }
      ] },
      { title: '快捷键（桌面端）', keysJump: true, items: [
        { txt: '空格：播放 / 暂停；← →：快退 / 快进 5 秒。', online: true },
        { txt: 'Ctrl + ← →：上一首 / 下一首；M：静音；L：收藏当前歌。', online: true },
        { txt: '?：查看全部快捷键；Esc：关闭歌词、弹窗和抽屉。', online: true }
      ] },
      { title: '手机端', items: [
        { txt: '顶部迷你播放条：封面 + 歌名 + 播放 / 下一首 / 列表，顶端细线是进度。', online: true },
        { txt: '底部 5 个入口：推荐 / 排行榜 / 歌单广场 / 新歌速递 / 个人中心。', online: true },
        { txt: '在迷你条封面上向左滑 = 下一首，向右滑 = 上一首；斜着滑不会误触。', online: true },
        { txt: '长按歌曲弹出完整菜单；点迷你条封面进全屏沉浸，左上角箭头退出。', online: true }
      ] },
      { title: '账号与会员', items: [
        { txt: '用户名/邮箱 + 密码即可登录；不登录可用演示模式，收藏、队列照常，数据存在你自己的设备上。', online: true },
        { txt: '登录后收藏、播放记录、偏好设置自动同步云端。', online: true },
        { txt: '会员解锁高品质音质（320k / FLAC*）与专属主题氛围；完整整曲、逐句歌词、3D 粒子舞台免费可用。', online: true },
        { txt: '会员「开通」为模拟支付演示，不扣费、不绑卡。', online: true },
        { txt: '忘记密码：请联系管理员协助重置。', online: false },
        { txt: '第三方账号快捷登录：建设中。', online: false },
        { txt: '用户自建歌单管理。', online: false }
      ] },
      { title: '常见问题', faq: [
        { q: '点了歌没声音，或提示「暂未找到完整音源」？', a: '绿音会在多个音源间自动切换，通常你察觉不到。所有源都拿不到完整版时会提示换一首——只放能完整播放的歌，不放半截试听。', online: true },
        { q: '播放卡顿、画面掉帧怎么办？', a: '① 偏好设置开「性能模式」；② 粒子 DIY 调低数量；③ 换一首试试（个别源波动会自动切）；④ 检查网络。手机发热时「性能模式 + 简约皮肤」最有效。', online: true },
        { q: '刚才的播放队列没了？', a: '刷新或重开后一般会提示「已恢复上次的播放队列」。若没有：检查浏览器是否禁用本站存储（隐私模式会清空）；登录后收藏与历史会从云端同步回来。', online: true },
        { q: '歌词和声音对不上？', a: '用歌词面板的 -0.5s / +0.5s 按钮点几下就能对齐，设置会自动记住。', online: true },
        { q: '为什么有些歌只有 30 秒？', a: '不会发生。绿音只收录可完整播放的曲目，遇到试听片段会自动跳过并换源；确实没有完整来源时会直接提示你换一首。', online: true },
        { q: '手机上找不到某些按钮？', a: '功能收进了迷你条、底部导航和长按菜单：队列点迷你条的 ☰，沉浸页点封面。', online: true },
        { q: '会员要花钱吗？', a: '现在的「开通」是模拟支付演示，不扣钱、不绑卡，放心体验。', online: true },
        { q: '能听到绿音工作室的原创演示曲吗？', a: '原创曲库目前是在线源不可用时的自动兜底，独立浏览页建设中。', online: false }
      ] },
      /* §八 更多与反馈: 整组【占位】默认隐藏, 接通一条放出一条 (HELP_PANEL_COPY §八) */
      { title: '更多与反馈', items: [
        { txt: '意见反馈入口：建设中。', online: false },
        { txt: '快捷键速查卡下载：规划中。', online: false }
      ] }
    ]
  };

  var HELP_SHELL_HTML =
    '<div class="help-overlay" id="helpOverlay" role="dialog" aria-modal="true" aria-labelledby="helpTitle" hidden>' +
      '<section class="help-shell">' +
        '<header class="help-shell__head">' +
          '<div><h3 id="helpTitle">绿音使用指南</h3><p>三分钟上手，音乐随手就来</p></div>' +
          '<button class="help-shell__close" type="button" id="helpClose" aria-label="关闭使用指南">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
          '</button>' +
        '</header>' +
        '<div class="help-shell__body" id="helpBody"></div>' +
        '<p class="help-shell__hint">按 Esc 或点空白处可关闭</p>' +
      '</section>' +
    '</div>';
  var helpOverlay = null;

  function helpRender() {
    var body = $('#helpBody');
    if (!body) return;
    var html = '';
    var first = true;
    HELP_COPY.sections.forEach(function (sec) {
      var items = (sec.items || []).filter(function (it) { return it.online !== false; });
      var faqs = (sec.faq || []).filter(function (f) { return f.online !== false; });
      if (!items.length && !faqs.length) return;   // 整组占位 → 不渲染
      html += '<details class="help-sec"' + (first ? ' open' : '') + '><summary>' + sec.title + '</summary><div class="help-sec__body">';
      first = false;
      items.forEach(function (it) { html += '<p>' + it.txt + '</p>'; });
      if (sec.keysJump) html += '<button class="help-sec__jump" type="button" id="helpKeysJump">查看全部快捷键 →</button>';
      faqs.forEach(function (f) {
        html += '<details class="help-faq"><summary>' + f.q + '</summary><p>' + f.a + '</p></details>';
      });
      html += '</div></details>';
    });
    body.innerHTML = html;
    var jump = $('#helpKeysJump');
    if (jump) jump.addEventListener('click', function () {
      closeHelp();
      var kb = $('#keysHelpBtn');
      if (kb) kb.click();   // 复用既有「⌨ 快捷键说明」弹窗, 面板内只留摘要行 (HELP_PANEL_COPY 落库交接-3)
    });
  }

  function openHelp() {
    if (!helpOverlay) return;
    helpOverlay.hidden = false;
    helpRender();
  }
  function closeHelp() { if (helpOverlay) helpOverlay.hidden = true; }

  function initHelp() {
    if (!$('#helpOverlay')) {
      document.body.insertAdjacentHTML('beforeend', HELP_SHELL_HTML);
      helpOverlay = $('#helpOverlay');
      var closeBtn = $('#helpClose');
      if (closeBtn) closeBtn.addEventListener('click', closeHelp);
      helpOverlay.addEventListener('click', function (e) { if (e.target === helpOverlay) closeHelp(); });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && helpOverlay && !helpOverlay.hidden) { e.preventDefault(); closeHelp(); }
      });
    }
    var entry = $('#helpCenterBtn');
    if (entry) entry.addEventListener('click', openHelp);
  }

  /* ================= v20261225a 双旦限时彩蛋（12/24-1/3，节后零开销） ================= */
  var FEST_LINES = [
    '岁末有歌，温暖如常，愿所有美好如期而至。',
    '把一年的疲惫留在歌声里，新的一年继续向前。',
    '雪花飘落的季节，适合和喜欢的歌慢慢相处。',
    '钟声将至，愿你的快乐像副歌一样循环不止。',
    '冬日很短，音乐很暖，总有人把温柔写进旋律。',
    '辞旧迎新之际，谢谢你把这段听歌时光留给绿音。'
  ];
  var FEST_CLICK = [
    '❄ 双旦快乐！愿好音乐与好运一起奔向你',
    '🎄 彩蛋触发：今日份的温柔已随雪花送达',
    '✨ 新的一年，愿你想听的歌都恰好上线',
    '⛄ 雪花加速中——让旋律陪你温暖过冬',
    '🎁 限定祝福：平安喜乐，万事顺意'
  ];
  var _festInfoCache;
  function festInfo() {
    if (_festInfoCache !== undefined) return _festInfoCache;
    var forced = null;
    try { forced = localStorage.getItem('gt_fest_force'); } catch (e) {}
    if (forced === 'off') { _festInfoCache = null; return null; }
    var d = new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    var info = null;
    if (forced === 'xmas' || ((m === 12) && day >= 24 && day <= 26)) {
      info = { key: 'xmas', label: '圣诞季', hi: '圣诞快乐', line: '圣诞夜的歌声与雪花，都为你而来。' };
    } else if (forced === 'newyear' || ((m === 12 && day >= 30) || (m === 1 && day <= 3))) {
      info = { key: 'newyear', label: '元旦季', hi: '新年快乐', line: '新的一年，愿好歌不断、美好如初。' };
    } else if (forced === 'season' || (m === 12 && day >= 27) || (m === 1 && day <= 3)) {
      info = { key: 'season', label: '双旦季', hi: '双旦快乐', line: FEST_LINES[gtDaySeed(d) % FEST_LINES.length] };
    }
    _festInfoCache = info;
    return info;
  }

  var festBurst = function () {};

  function festSnowSVG() {
    return '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M12 2v20M4 6l16 12M20 6L4 18M12 2l-2.5 2.5M12 2l2.5 2.5M12 22l-2.5-2.5M12 22l2.5-2.5"/>' +
      '<path d="M4 6l3.5.5M4 6l.5 3.5M20 6l-3.5.5M20 6l-.5 3.5M4 18l3.5-.5M4 18l.5-3.5M20 18l-3.5-.5M20 18l-.5-3.5"/></svg>';
  }

  function initFestive() {
    var info = festInfo();
    if (!info) return; // 窗口外：不注入任何 DOM/rAF，零开销

    // 1) 点亮限定成就（真实持久化），随后由 initAchievements/renderMe 渲染
    try {
      var ad = achvRead();
      if (!ad.festive) { ad.festive = true; arWriteJSON(ACHV_KEY, ad); }
    } catch (e) {}

    // 2) 每日精选文案节日化（保留日期与播放按钮逻辑）
    var rail = $('#dailyRail');
    if (rail) rail.classList.add('is-fest');
    var hiEl = $('#dailyHi'), lineEl = $('#dailyLine');
    if (hiEl) hiEl.textContent = info.hi + '，今天也有好音乐';
    if (lineEl) lineEl.textContent = info.line;

    // 3) 品牌区限定徽章（点击触发雪花爆发 + 祝福）
    var brand = document.querySelector('.brand');
    if (brand && !$('#brandFest')) {
      var tag = document.createElement('span');
      tag.className = 'brand-fest brand-fest--' + info.key;
      tag.id = 'brandFest';
      tag.title = '双旦限定彩蛋 · 点我有惊喜';
      tag.innerHTML = festSnowSVG() + '<b>' + info.label + '</b>';
      tag.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        festBurst();
        toast(FEST_CLICK[Math.floor(Math.random() * FEST_CLICK.length)]);
      });
      brand.appendChild(tag);
    }

    // 4) 飘雪层：尊重减弱动效与性能模式（这两种情况只保留徽章/文案，不跑 rAF）
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var perf = document.documentElement.hasAttribute('data-perf');
    if (reduced || perf) return;

    var cv = document.createElement('canvas');
    cv.id = 'festSnow';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    var ctx = cv.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var W = 0, H = 0, raf = 0, last = 0, burstUntil = 0, flakes = [];
    var N = window.innerWidth <= 768 ? 16 : 32;

    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function make(initial) {
      return {
        x: Math.random() * W, y: initial ? Math.random() * H : -12,
        r: 0.8 + Math.random() * 2.1,
        vy: 0.22 + Math.random() * 0.5, vx: -0.22 + Math.random() * 0.44,
        ph: Math.random() * Math.PI * 2, ps: 0.006 + Math.random() * 0.012,
        a: 0.32 + Math.random() * 0.5, warm: Math.random() < 0.1
      };
    }
    function frame(t) {
      raf = requestAnimationFrame(frame);
      var dt = Math.min(40, (t || 0) - (last || t || 16)); last = t || 0;
      var k = dt / 16.7;
      var burst = t < burstUntil;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.ph += f.ps * k;
        f.y += f.vy * k * (burst ? 2.4 : 1);
        f.x += (f.vx + Math.sin(f.ph) * 0.28) * k * (burst ? 2.1 : 1);
        if (f.y > H + 12) { f.y = -12; f.x = Math.random() * W; }
        if (f.x > W + 12) f.x = -12; else if (f.x < -12) f.x = W + 12;
        ctx.beginPath();
        ctx.fillStyle = f.warm ? ('rgba(255,226,180,' + (f.a * 0.9) + ')') : ('rgba(236,244,255,' + f.a + ')');
        ctx.arc(f.x, f.y, f.r * (burst ? 1.25 : 1), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    function start() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
    function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    festBurst = function () { burstUntil = performance.now() + 2600; };

    var rzTimer = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rzTimer);
      rzTimer = setTimeout(function () { resize(); }, 200);
    }, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });

    resize();
    flakes = [];
    for (var i = 0; i < N; i++) flakes.push(make(true));
    start();

    // 测试/调试钩子（只读信息 + 手动爆发），不暴露任何写能力
    try {
      window.GT = window.GT || {};
      window.GT.Festive = { info: function () { return festInfo(); }, burst: festBurst, snow: function () { return { count: flakes.length, running: !!raf }; } };
    } catch (e) {}
  }

  /* ============ 轮播（QQ音乐风格 —— 进度条 + 方向感知 + Ken Burns） ============ */
  function initBanner() {
    var slides = $$('.slide');
    var bars = $$('.banner__bar');
    var idx = 0;
    var duration = 6000; // 每张停留 6s
    var rafId = null;
    var timerStart = 0;
    var paused = false;
    var banner = $('#discover');

    // 轮播图懒加载 (v20261231a)：HTML 内联 background-image 已改为 data-bg，
    // 浏览器解析阶段不再发起非首屏图片请求；首屏只应用第 1 张（LCP 图），
    // 其余在切到之前再拉，避免与 LCP 图抢 4G 带宽
    var allSlideEls = $$('.slide');
    allSlideEls.forEach(function (sl) {
      sl.querySelectorAll('.slide__img, .slide__mosaic i').forEach(function (el) {
        var bg = el.style.backgroundImage;
        if (bg && bg !== 'none') { el.setAttribute('data-bg', bg); el.style.backgroundImage = 'none'; }
      });
    });
    // 从 data-bg 里取出图片 URL
    function bgUrl(el) {
      var m = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(el.getAttribute('data-bg') || '');
      return m ? m[1] : '';
    }
    // AI 生成图加载失败时回退到已验证稳定的 Pexels 图：
    // 只在该图真正被应用时才探测，避免首屏主动拉取非首屏大图
    function probeGenFallback(el) {
      if (el.getAttribute('data-gen') !== '1') return;
      if (el.getAttribute('data-gen-probed')) return;
      el.setAttribute('data-gen-probed', '1');
      var url = bgUrl(el);
      var fb = el.getAttribute('data-fallback') || '';
      if (!url || !fb) return;
      var im = new Image();
      im.onerror = function () {
        var v = "url('" + fb + "')";
        el.setAttribute('data-bg', v);
        el.style.backgroundImage = v;
      };
      im.src = url;
    }
    // 预取下一张背景（进浏览器缓存），自动轮播切换时不出现空白背景
    var prefetched = {};
    function prefetchSlide(i) {
      var n = allSlideEls.length;
      if (!n) return;
      var k = ((i % n) + n) % n;
      if (prefetched[k]) return;
      prefetched[k] = true;
      var sl = allSlideEls[k];
      if (!sl) return;
      sl.querySelectorAll('[data-bg]').forEach(function (el) {
        var u = bgUrl(el);
        if (!u) return;
        var im = new Image();
        im.src = u;
      });
    }
    function loadSlide(i) {
      var n = allSlideEls.length;
      if (n <= 0) return;
      var sl = allSlideEls[((i % n) + n) % n];
      if (!sl) return;
      sl.querySelectorAll('[data-bg]').forEach(function (el) {
        if (!el.style.backgroundImage || el.style.backgroundImage === 'none') {
          el.style.backgroundImage = el.getAttribute('data-bg');
          probeGenFallback(el);
          // 本张背景就绪后再预取下一张（此时 LCP 图已加载完，不抢首屏带宽）
          var u = bgUrl(el);
          if (u) {
            var im = new Image();
            im.onload = function () {
              setTimeout(function () { prefetchSlide(i + 1); }, 500);
            };
            im.src = u;
          }
        }
      });
    }
    loadSlide(0);

    function go(i, dir) {
      var n = slides.length;
      var prevIdx = idx;
      idx = ((i % n) + n) % n;
      if (idx === prevIdx) return;

      // 方向：next(右侧进来) 或 prev(左侧进来)
      var isNext = dir === 'next' || (dir === undefined && idx > prevIdx);
      if (dir === 'prev' || (dir === undefined && idx < prevIdx)) isNext = false;

      // 旧 slide 标记 leaving
      slides[prevIdx].classList.remove('is-active');
      slides[prevIdx].classList.add('is-leaving');
      // 清除旧 slide 的文字进场动画（移除再加上确保重播）
      var oldBody = slides[prevIdx].querySelector('.slide__body');
      if (oldBody) oldBody.querySelectorAll('[style*="animation"]').forEach(function(el) { el.style.animation = 'none'; });

      // 懒加载当前 slide 与下一张背景图
      loadSlide(idx);
      loadSlide(idx + 1);
      // 新 slide
      var activeSlide = slides[idx];
      activeSlide.classList.remove('is-leaving');
      // 根据方向设置 transform 初始位置
      if (isNext) {
        activeSlide.style.transform = 'translateX(50px) scale(.96)';
      } else {
        activeSlide.style.transform = 'translateX(-50px) scale(.96)';
      }
      // 强制 reflow
      void activeSlide.offsetWidth;
      activeSlide.classList.add('is-active');
      activeSlide.style.transform = '';

      // 重置旧 slide
      setTimeout(function() {
        slides[prevIdx].classList.remove('is-leaving');
      }, 800);

      // 进度条状态
      bars.forEach(function(b, k) {
        b.classList.toggle('is-active', k === idx);
        var span = b.querySelector('span');
        if (span) {
          span.style.animation = 'none';
          if (k === idx) {
            void span.offsetWidth; // 触发 reflow
            span.style.animation = '';
          }
        }
      });
    }

    function tick() {
      if (!paused) {
        var elapsed = performance.now() - timerStart;
        if (elapsed >= duration) {
          go(idx + 1, 'next');
          timerStart = performance.now();
        }
      }
      rafId = requestAnimationFrame(tick);
    }

    function play() {
      if (rafId) cancelAnimationFrame(rafId);
      paused = false;
      timerStart = performance.now();
      rafId = requestAnimationFrame(tick);
    }
    function pause() {
      paused = true;
      if (rafId) cancelAnimationFrame(rafId);
    }

    // 箭头
    var prevBtn = $('#bannerPrev');
    var nextBtn = $('#bannerNext');
    if (prevBtn) prevBtn.addEventListener('click', function() { pause(); go(idx - 1, 'prev'); play(); });
    if (nextBtn) nextBtn.addEventListener('click', function() { pause(); go(idx + 1, 'next'); play(); });

    // 进度条点击
    bars.forEach(function(b, k) {
      b.addEventListener('click', function() {
        pause();
        go(k);
        play();
      });
    });

    // hover 暂停
    if (banner) {
      banner.addEventListener('mouseenter', pause);
      banner.addEventListener('mouseleave', play);
    }

    // 触摸滑动
    var touchStartX = 0;
    var touchEndX = 0;
    var track = $('#bannerTrack');
    if (track) {
      track.addEventListener('touchstart', function(e) {
        touchStartX = e.changedTouches[0].screenX;
        pause();
      }, { passive: true });
      track.addEventListener('touchend', function(e) {
        touchEndX = e.changedTouches[0].screenX;
        var diff = touchStartX - touchEndX;
        if (Math.abs(diff) > 40) {
          if (diff > 0) go(idx + 1, 'next');
          else go(idx - 1, 'prev');
        }
        play();
      }, { passive: true });
    }

    // 区块「播放全部」按钮 (新歌速递 / 排行榜)
    var playAllNew = $('#playAllNew');
    if (playAllNew) playAllNew.addEventListener('click', function () {
      var ids = visibleTracks().map(function (t) { return t.id; }).slice(0, 50);
      if (ids.length) { P.setQueue(ids, 0); toast('已开始播放全部新歌'); }
    });
    var playAllRank = $('#playAllRank');
    if (playAllRank) playAllRank.addEventListener('click', function () {
      var ids = $$('#rankList .rank-item').map(function (el) { return el.getAttribute('data-id'); }).filter(Boolean);
      if (ids.length) { P.setQueue(ids, 0); toast('已开始播放榜单'); }
    });

    // 播放按钮
    $$('[data-play-album]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var ids = visibleTracks().map(function (t) { return t.id; }).slice(0, 30);
        if (ids.length) P.setQueue(ids, 0);
      });
    });

    // 活动主题卡片点击 → 自动筛选 genre 对应歌曲并播放
    $$('[data-play]').forEach(function (el) {
      el.addEventListener('click', function () {
        var key = el.getAttribute('data-play');
        var genreMap = { club: '电子', pop: '流行', chill: '轻音乐', rock: '摇滚' };
        var genre = genreMap[key];
        var tracks = state.tracks;
        if (genre) tracks = tracks.filter(function (t) { return (t.genre || '').includes(genre); });
        if (!tracks.length) tracks = state.tracks.slice();
        var ids = tracks.map(function (t) { return t.id; });
        if (ids.length) P.setQueue(ids, 0);
      });
    });

    // 键盘 ← →
    document.addEventListener('keydown', function(e) {
      if (e.key === 'ArrowLeft' && document.activeElement && document.activeElement.tagName !== 'INPUT') {
        pause(); go(idx - 1, 'prev'); play();
      } else if (e.key === 'ArrowRight' && document.activeElement && document.activeElement.tagName !== 'INPUT') {
        pause(); go(idx + 1, 'next'); play();
      }
    });

    go(0);
    play();
  }
})();
