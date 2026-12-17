/* 绿音音乐 —— 应用层
 * 数据流: iTunes(元数据/试听) + Audius(开源完整音频) + LRCLIB(逐字歌词)
 */
(function () {
  'use strict';

  var P = GT.Player;
  var S = GT.Sources;
  var A = GT.Api;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(s)); };

  var state = {
    tab: 'online',        // online | opensource | local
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
    vip: false,
    follow: {},         // artistKey -> {name, art, artistId, source}
    searchHistory: [],
    searchType: 'song',
    qualityIdx: 0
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

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function icon(name, cls) {
    return '<svg class="' + (cls || 'ic') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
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
    showSkeleton($('#trackList'), 8);
    showSkeleton($('#playlistGrid'), 8);

    var terms = ['华语热歌', '新歌速递', '轻音乐', '欧美流行', '经典老歌', '电子舞曲'];
    var searches = terms.map(function (t) {
      return S.itunesSearch(t, 18).catch(function () { return []; });
    });

    Promise.all(searches).then(function (results) {
      var all = [];
      results.forEach(function (r) { r.forEach(function (t) { all.push(registerTrack(t)); }); });

      // 去重
      var seen = Object.create(null);
      all = all.filter(function (t) {
        if (!t || seen[t.id]) return false;
        seen[t.id] = 1;
        return true;
      });

      state.tracks = all;
      renderTracks();
      renderRank();
      renderOfflineNote();

      // 精选歌单用官方专辑合集
      return S.itunesCollections().then(function (cols) {
        renderPlaylistCards(cols);
      }).catch(function () { renderPlaylistCards([]); });
    }).catch(function () {
      // 在线源失败时回退到本地曲库，保证站点始终有内容可播
      loadLocal();
      renderError($('#trackList'), '在线音乐库加载失败，已切换到本地原创曲库。');
    });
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
    if (state.tab === 'opensource') {
      note.innerHTML = icon('radio') + '当前为 <strong>Audius 开源曲库</strong>：完整长度音频，CC 授权，歌词由 LRCLIB 匹配。';
    } else if (state.tab === 'local') {
      note.innerHTML = icon('disc-3') + '当前为 <strong>本地原创曲库</strong>：随站点部署的合成音频，离线可播放。';
    } else {
      note.innerHTML = icon('music') + '当前为 <strong>iTunes 官方试听库</strong>：真实歌手/专辑/完整歌曲时长，播放官方 30 秒试听片段，歌词由 LRCLIB 逐字匹配。';
    }
  }

  /* ============ 渲染 ============ */

  function visibleTracks() {
    var q = state.keyword.trim().toLowerCase();
    return state.tracks.filter(function (t) {
      var okFilter = state.filter === 'all' || t.genre === state.filter;
      // 搜索结果来自远端接口，本身已是命中项，不再做本地文本过滤
      var okSearch = !q || state.remoteSearch ||
        t.title.toLowerCase().indexOf(q) >= 0 ||
        t.artist.toLowerCase().indexOf(q) >= 0 ||
        t.album.toLowerCase().indexOf(q) >= 0;
      return okFilter && okSearch;
    });
  }

  var GROUP_LABELS = {
    itunes: 'iTunes 官方试听 · 显示完整歌曲时长',
    audius: 'Audius 开源曲库 · 完整版音频',
    local: '本地原创曲库'
  };

  function renderTracks() {
    var list = $('#trackList');
    var rows = visibleTracks();
    if (!rows.length) {
      list.innerHTML = '<p class="empty">没有找到匹配的歌曲，换个关键词试试。</p>';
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
      row.className = 'trow';
      row.setAttribute('data-id', t.id);
      row.innerHTML =
        '<div class="trow__idx"><b>' + (i + 1) + '</b><span class="trow__play">' + icon('play') + '</span></div>' +
        '<div class="cover trow__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
          (t.art ? '<img class="cover__img" loading="lazy" src="' + t.art + '" alt="">' : '') +
        '</div>' +
        '<div class="trow__name"><b class="trow__title"></b><span class="trow__album"></span></div>' +
        '<div class="trow__artist"></div>' +
        '<div class="trow__genre"></div>' +
        '<div class="trow__dur"></div>';
      row.querySelector('.trow__title').textContent = t.title;
      row.querySelector('.trow__album').textContent = t.album || '';
      row.querySelector('.trow__genre').textContent = t.genre || '';
      row.querySelector('.trow__dur').innerHTML = fmtTime(t.duration) + (t.preview ? '<i class="ptag">试听</i>' : '');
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

  function renderPlaylistCards(cols) {
    var grid = $('#playlistGrid');
    grid.innerHTML = '';
    if (!cols.length) {
      grid.innerHTML = '<p class="empty">暂无歌单，请在"在线音乐"标签下浏览。</p>';
      return;
    }
    cols.forEach(function (c) {
      var el = document.createElement('article');
      el.className = 'pcard';
      el.innerHTML =
        '<div class="pcard__art">' +
          (c.art ? '<img class="pcard__img" loading="lazy" src="' + c.art + '" alt="">' : '') +
          '<span class="pcard__count">' + (c.count || 0) + ' 首</span>' +
          '<button class="pcard__play" aria-label="播放歌单 ' + c.name + '">' + icon('play') + '</button>' +
        '</div>' +
        '<div class="pcard__body"><h3 class="pcard__name"></h3><p class="pcard__desc"></p></div>';
      el.querySelector('.pcard__name').textContent = c.name;
      el.querySelector('.pcard__desc').textContent = c.artist || '';
      el.querySelector('.pcard__play').addEventListener('click', function (e) {
        e.stopPropagation();
        openAlbum(c);
      });
      el.addEventListener('click', function () { openAlbum(c); });
      grid.appendChild(el);
    });
  }

  function trendMark(t) {
    var d = hash(t.id) % 7 - 3;
    if (d > 0) return '<i class="trend is-up">↑' + d + '</i>';
    if (d < 0) return '<i class="trend is-down">↓' + (-d) + '</i>';
    return '<i class="trend is-flat">—</i>';
  }

  function renderRank() {
    // 后端在线: 先渲染本地热度作底, 再用 /api/charts/1 快照覆盖
    if (A && A.online) {
      A.chart(1).then(function (d) {
        if (d && d.items && d.items.length) renderServerRank(d);
      }).catch(function () {});
    }
    var ol = $('#rankList');
    var top = state.tracks.slice().sort(function (a, b) {
      return (b.plays || 0) - (a.plays || 0);
    }).slice(0, 8);
    if (!top.length) { ol.innerHTML = ''; return; }
    ol.innerHTML = '';
    top.forEach(function (t, i) {
      var li = document.createElement('li');
      li.className = 'rank-item';
      li.innerHTML =
        '<span class="rank-item__no">' + (i + 1) + '</span>' +
        '<div class="cover rank-item__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
          (t.art ? '<img class="cover__img" loading="lazy" src="' + t.art + '" alt="">' : '') + '</div>' +
        '<div class="rank-item__meta"><p class="rank-item__name"></p><p class="rank-item__artist"></p></div>' +
        '<span class="rank-item__trend">' + trendMark(t) + ' 热度 ' + (100 - i * 7) + '</span>';
      li.querySelector('.rank-item__name').textContent = t.title;
      li.querySelector('.rank-item__artist').textContent = t.artist;
      li.addEventListener('click', function () { playTrack(t.id); });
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
      li.innerHTML =
        '<span class="rank-item__no">' + it.rank + '</span>' +
        '<div class="cover rank-item__cover" style="--g1:' + t.c1 + ';--g2:' + t.c2 + '">' +
          (t.art ? '<img class="cover__img" loading="lazy" src="' + t.art + '" alt="">' : '') + '</div>' +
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
    $$('.trow').forEach(function (r) { r.classList.toggle('is-playing', r.getAttribute('data-id') === id); });
    $$('.drow').forEach(function (r) { r.classList.toggle('is-playing', r.getAttribute('data-id') === id); });
  }

  /* ============ 播放 ============ */

  function playTrack(id) {
    var st = registry[id];
    if (st && st.source === 'server' && !st.src) {
      toast('后端演示曲目暂无音源，无法直接播放');
      return;
    }
    var ids = visibleTracks().map(function (t) { return t.id; });
    if (ids.indexOf(id) === -1) ids = state.tracks.map(function (t) { return t.id; });
    if (ids.indexOf(id) === -1) ids.unshift(id);
    P.setQueue(ids, ids.indexOf(id));
  }

  function openAlbum(c) {
    $('#albumModal').hidden = false;
    $('#scrim2').hidden = false;
    $('#albumTitle').textContent = c.name;
    $('#albumArtist').textContent = c.artist || '';
    $('#albumCover').style.backgroundImage = c.art ? 'url(' + c.art + ')' : '';
    $('#albumTrackList').innerHTML = '<p class="empty">加载中…</p>';

    S.itunesAlbumTracks(c.collectionId, 30).then(function (tracks) {
      var reg = tracks.map(registerTrack).filter(Boolean);
      var list = $('#albumTrackList');
      if (!reg.length) { list.innerHTML = '<p class="empty">该专辑暂无可播放曲目。</p>'; return; }
      list.innerHTML = '';
      reg.forEach(function (t, i) {
        var row = document.createElement('div');
        row.className = 'trow trow--compact';
        row.innerHTML =
          '<div class="trow__idx"><b>' + (i + 1) + '</b></div>' +
          '<div class="trow__name"><b class="trow__title"></b></div>' +
          '<div class="trow__artist"></div>' +
          '<div class="trow__dur"></div>';
        row.querySelector('.trow__title').textContent = t.title;
        row.querySelector('.trow__artist').textContent = t.artist;
        row.querySelector('.trow__dur').innerHTML = fmtTime(t.duration) + (t.preview ? '<i class="ptag">试听</i>' : '');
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
    $('#artistName').textContent = t.artist;
    $('#artistSub').textContent = t.source === 'audius' ? 'Audius 开源音乐人' :
      (t.source === 'local' ? '绿音原创音乐人' : 'iTunes 音乐人');
    var cover = $('#artistCover');
    cover.style.background = 'linear-gradient(135deg,' + t.c1 + ',' + t.c2 + ')';
    cover.innerHTML = (t.artLarge || t.art) ? '<img src="' + (t.artLarge || t.art) + '" alt="">' : '';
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

    var req = (t.source === 'itunes' && t.artistId) ?
      S.itunesArtist(t.artistId) : S.itunesArtistByName(t.artist);
    req.then(function (res) {
      var cur = P.currentTrack();
      if (!res.songs.length && !res.albums.length) {
        $('#artistSongs').innerHTML = '<p class="empty">没有找到 ' + t.artist + ' 的公开作品。</p>';
        return;
      }
      renderArtistSongs(res.songs);
      renderArtistAlbums(res.albums);
      if (cur && cur.id === t.id) highlightCurrent();
    }).catch(function () {
      $('#artistSongs').innerHTML = '<p class="empty">艺人信息加载失败，请稍后重试。</p>';
      toast('艺人信息加载失败');
    });
  }

  function renderArtistSongs(songs) {
    var box = $('#artistSongs');
    box.innerHTML = '';
    if (!songs.length) { box.innerHTML = '<p class="empty">暂无可试听曲目。</p>'; return; }
    var ids = songs.map(function (x) { return registerTrack(x); }).filter(Boolean).map(function (x) { return x.id; });
    songs.forEach(function (raw, i) {
      var t = registry[ids[i]];
      if (!t) return;
      var row = document.createElement('div');
      row.className = 'trow trow--compact';
      row.setAttribute('data-id', t.id);
      row.innerHTML =
        '<div class="trow__idx"><b>' + (i + 1) + '</b></div>' +
        '<div class="trow__name"><b class="trow__title"></b><span class="trow__album"></span></div>' +
        '<div class="trow__genre"></div>' +
        '<div class="trow__dur"></div>';
      row.querySelector('.trow__title').textContent = t.title;
      row.querySelector('.trow__album').textContent = t.album || '';
      row.querySelector('.trow__genre').textContent = t.year ? String(t.year) : '';
      row.querySelector('.trow__dur').innerHTML = fmtTime(t.duration) + (t.preview ? '<i class="ptag">试听</i>' : '');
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
        '<div class="acard__art">' + (c.art ? '<img loading="lazy" src="' + c.art + '" alt="">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">' + (c.count || 0) + ' 首</p>';
      el.querySelector('.acard__name').textContent = c.name;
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

    S.fetchLyrics(track).then(function (res) {
      state.lyricsCache[key] = res;
      applyLyrics(res);
      if (res && res.timeline) computeAlignment(track, res);
    }).catch(function () {
      $('#lyricLines').innerHTML = '<p class="lyric__pending">歌词获取失败</p>';
    });
  }

  function applyLyrics(res) {
    if (!res || !res.timeline) {
      lyricState.timeline = null;
      setLyricHTML('<p class="lyric__pending">暂无歌词</p>');
      $('#lyricBadge').textContent = '无歌词';
      return;
    }
    lyricState.timeline = res.timeline;
    lyricState.curLine = -1;
    lyricState.curWord = -1;
    // 翻译对照: 按时间就近挂到每一行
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

  /* 依据播放位置同步歌词（面板与沉浸模式双根渲染） */
  function syncLyric(songTime) {
    var tl = lyricState.timeline;
    if (!tl || !tl.lines.length) return;

    var lineIdx = tl.currentLine(songTime);
    var lineChanged = lineIdx !== lyricState.curLine;
    if (lineChanged) lyricState.curLine = lineIdx;

    var w = tl.hasWords ? tl.currentWord(songTime) : null;
    var wordChanged = w && w.lineIndex !== lyricState.curWord;
    if (wordChanged) lyricState.curWord = w.lineIndex;

    lyricRoots().forEach(function (root) {
      if (lineChanged) {
        $$('.lyric__line', root).forEach(function (el) {
          el.classList.toggle('is-current', +el.getAttribute('data-i') === lineIdx);
        });
        var cur = root.querySelector('.lyric__line.is-current');
        if (cur && cur.scrollIntoView) {
          cur.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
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

  function renderNowPlaying(track) {
    var cover = $('#nowCover');
    var title = $('#nowTitle');
    var artist = $('#nowArtist');
    if (!track) {
      title.textContent = '未在播放';
      artist.textContent = '选择一首歌曲开始';
      cover.classList.remove('has-img');
      $('#nowCoverImg').remove();
      $('#lyricTitle').textContent = '';
      $('#lyricArtist').textContent = '';
      setLyricHTML('');
      $('#waveNote').hidden = true;
      $('#immTitle').textContent = '未在播放';
      $('#immArtist').textContent = '';
      return;
    }
    cover.classList.add('has-img');
    var img = $('#nowCoverImg');
    if (!img) {
      img = document.createElement('img');
      img.id = 'nowCoverImg';
      img.className = 'cover__img';
      cover.appendChild(img);
    }
    img.src = track.art || '';
    title.textContent = track.title;
    artist.textContent = track.artist + (track.album ? ' · ' + track.album : '');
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
    // 后端在线: 每首开始播放时上报
    if (A && A.online) {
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
        '<div class="cover hrow__cover">' + (h.art ? '<img class="cover__img" src="' + h.art + '" alt="">' : '') + '</div>' +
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
    ul.innerHTML = '';
    P.queue.forEach(function (id) {
      var t = GT.getTrack(id);
      if (!t) return;
      var li = document.createElement('li');
      li.className = 'drow';
      li.setAttribute('data-id', id);
      li.innerHTML =
        '<div class="cover drow__cover">' + (t.art ? '<img class="cover__img" src="' + t.art + '" alt="">' : '') + '</div>' +
        '<div class="drow__meta"><p class="drow__name"></p><p class="drow__artist"></p></div>' +
        '<span class="drow__dur">' + fmtTime(t.duration) + (t.preview ? ' <i class="ptag">试听</i>' : '') + '</span>' +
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
    $('#queueCount').textContent = P.queue.length;
    highlightCurrent();
  }

  function openDrawer() {
    $('#drawer').classList.add('is-open');
    $('#drawer').setAttribute('aria-hidden', 'false');
    $('#scrim').hidden = false;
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
        '<div class="cover hrow__cover">' + (item.art ? '<img class="cover__img" src="' + item.art + '" alt="">' : '') + '</div>' +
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
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || '',
        artwork: track.artLarge ? [{ src: track.artLarge, sizes: '600x600', type: 'image/jpeg' }] : []
      });
      navigator.mediaSession.setActionHandler('play', function () { P.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { P.pause(); });
      navigator.mediaSession.setActionHandler('previoustrack', function () { P.prev(); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { P.next(true); });
    } catch (e) { /* 忽略 */ }
  }

  /* ============ 轻提示 ============ */

  function toast(msg) {
    var box = $('#toasts');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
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

  /* ============ WebAudio 实时频谱 ============ */

  var viz = { ac: null, analyser: null, data: null, raf: 0, failed: false };

  function initViz() {
    if (viz.ac || viz.failed) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('no AudioContext');
      viz.ac = new AC();
      var src = viz.ac.createMediaElementSource(P.ws.getMediaElement());
      viz.analyser = viz.ac.createAnalyser();
      viz.analyser.fftSize = 256;
      viz.analyser.smoothingTimeConstant = 0.82;
      src.connect(viz.analyser);
      viz.analyser.connect(viz.ac.destination);
      viz.data = new Uint8Array(viz.analyser.frequencyBinCount);
    } catch (e) {
      viz.failed = true;
      viz.ac = null;
    }
  }

  function drawBars(cv, mirror) {
    if (!cv || !cv.clientWidth || !viz.analyser) return;
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    viz.analyser.getByteFrequencyData(viz.data);
    var n = mirror ? 56 : 44, bw = w / n;
    for (var i = 0; i < n; i++) {
      var v = viz.data[Math.floor(i * viz.data.length / n / 1.6)] / 255;
      var bh = Math.max(2, v * h * 0.94);
      ctx.fillStyle = 'rgba(49,194,124,' + (0.22 + v * 0.75).toFixed(2) + ')';
      var x = i * bw + bw * 0.2, barW = bw * 0.6;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, h - bh, barW, bh, 3);
      else ctx.rect(x, h - bh, barW, bh);
      ctx.fill();
      if (mirror) { // 镜像辉光条
        ctx.fillStyle = 'rgba(49,194,124,' + (v * 0.18).toFixed(2) + ')';
        ctx.fillRect(x, 0, barW, h - bh);
      }
    }
  }

  function drawSpectrum() {
    drawBars($('#spectrum'), false);
    if (!$('#immersive').hidden) drawBars($('#immSpectrum'), true);
  }

  function startVizLoop() {
    if (viz.raf || viz.failed) return;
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

  /* ============ 沉浸式播放器 ============ */

  function openImmersive() {
    $('#immersive').hidden = false;
    document.body.classList.add('imm-open');
    renderImmersive(P.currentTrack());
    if (P.ws.isPlaying()) startVizLoop();
  }
  function closeImmersive() {
    $('#immersive').hidden = true;
    document.body.classList.remove('imm-open');
  }

  function renderImmersive(track) {
    if (!track) return;
    $('#immTitle').textContent = track.title;
    $('#immArtist').textContent = track.artist + (track.album ? ' · ' + track.album : '');
    var tags = [track.genre, track.year,
      track.source === 'itunes' ? 'iTunes 整曲试听' : (track.source === 'audius' ? 'Audius 完整版' : (track.source === 'local' ? '本地原创' : '')),
      state.vip ? 'VIP' : ''].filter(Boolean);
    $('#immMeta').innerHTML = tags.map(function (x) {
      return '<span class="imm-tag">' + escapeHTML(String(x)) + '</span>';
    }).join('');
    if (track.art) $('#immCoverImg').src = track.artLarge || track.art;
    $('#immBg').style.backgroundImage = track.art ? 'url(' + (track.artLarge || track.art) + ')' : '';
    $('#immLike').classList.toggle('is-liked', P.isLiked(track.id));
  }

  /* ============ 搜索面板: 历史 / 热门 / 类型 ============ */

  var HOT_WORDS = ['周杰伦', 'Taylor Swift', '久石让', 'Ed Sheeran', '轻音乐', '五月天', '电子', '邓紫棋'];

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
        $('#searchInput').value = c.textContent;
        $('#searchPanel').hidden = true;
        doSearch();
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
    return Promise.all([
      S.itunesSearch(kw, 30).catch(function () { return []; }),
      S.audiusTracks(kw, 15).catch(function () { return []; })
    ]).then(function (rs) {
      var merged = rs[0].concat(rs[1]);
      merged.forEach(registerTrack);
      state.tracks = merged.map(function (t) { return registry[t.id]; }).filter(Boolean);
      renderTracks();
      renderRank();
      pushSearchHistory(kw);
      if (!merged.length) toast('没有找到与“' + kw + '”匹配的歌曲');
      else toast('搜索结果：iTunes ' + rs[0].length + ' 首 · Audius ' + rs[1].length + ' 首');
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
        (a.art ? '<img loading="lazy" src="' + a.art + '" alt="">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">' + escapeHTML(a.genre || '歌手') + '</p>';
      el.querySelector('.acard__name').textContent = a.name;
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
      el.innerHTML = '<div class="acard__art">' + (c.art ? '<img loading="lazy" src="' + c.art + '" alt="">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">' + escapeHTML(c.artist || '') + ' · ' + (c.count || 0) + ' 首</p>';
      el.querySelector('.acard__name').textContent = c.name;
      el.addEventListener('click', function () { openAlbum(c); });
      row.appendChild(el);
    });
    listEl.appendChild(row);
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
      el.innerHTML = '<div class="acard__art acard__art--round">' + (a.art ? '<img loading="lazy" src="' + a.art + '" alt="">' : '') + '</div>' +
        '<p class="acard__name"></p><p class="acard__meta">已关注</p>';
      el.querySelector('.acard__name').textContent = a.name;
      el.addEventListener('click', function () {
        openArtist({ id: k, artist: a.name, artistId: a.artistId, art: a.art, artLarge: a.art, source: a.source, c1: g[0], c2: g[1] });
      });
      box.appendChild(el);
    });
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
    cover.innerHTML = track.art ? '<img src="' + track.art + '" alt="">' : '';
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
    if (!state.user) { toast('请先登录（本地演示账号）'); openLogin(); return; }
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

  /* ============ 模拟登录 / 个人中心 ============ */

  var loginMode = 'login'; // login | register

  function openLogin() {
    loginMode = 'login';
    $('#loginModal').hidden = false;
    $('#scrim5').hidden = false;
  }
  function closeLogin() {
    $('#loginModal').hidden = true;
    $('#scrim5').hidden = true;
  }

  function doLogin() {
    var acct = $('#loginUser').value.trim();
    var pass = $('#loginPass').value;

    function localDemo() {
      var nick = acct || '绿音旅人';
      state.user = { nick: nick, mail: '', at: Date.now() };
      store.set('user', state.user);
      closeLogin();
      updateUserUI();
      toast('欢迎回来，' + nick + '（本地演示账号）');
    }

    if (A && A.online) {
      if (!acct || !pass) { toast('请输入账号和密码'); return; }
      var p = loginMode === 'register' ? A.register(acct, pass) : A.login(acct, pass);
      p.then(function (data) {
        var u = (data && data.user) || A.getUser() || {};
        state.user = { nick: u.nickname || u.username || acct, mail: u.email || '', at: Date.now(), server: true };
        store.set('user', state.user);
        closeLogin();
        updateUserUI();
        toast('已登录绿音账号 · 数据与服务器同步');
        refreshServerViews();
      }).catch(function (e) {
        toast('后端' + (loginMode === 'register' ? '注册' : '登录') + '失败：' + e.message + '，回退本地演示登录');
        localDemo();
      });
      return;
    }
    localDemo();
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
      (A && A.online ? '登录后端账号可同步收藏、评论与播放记录' : '登录后可收藏、评论与关注歌手（本地演示账号）');
    $('#meLoginBtn').hidden = !!u;
    $('#logoutBtn').hidden = !u;
    $('#statFav').textContent = Object.keys(P.liked).length + (serverFavs ? serverFavs.length : 0);
    $('#statHis').textContent = state.history.length + (serverHists ? serverHists.length : 0);
    $('#statFollow').textContent = Object.keys(state.follow).length;
    $('#statVip').textContent = state.vip ? 'VIP' : '免费版';
    // 后端连接状态指示
    if (A) {
      var dot = $('#apiDot');
      var st = $('#apiStatus');
      if (dot) dot.className = 'api-dot ' + (A.online ? 'is-on' : 'is-off');
      if (st) st.textContent = A.online ? '后端已连接' : (A.probed ? '后端未连接（本地模式）' : '未检测');
      var inp = $('#apiBaseInput');
      if (inp && document.activeElement !== inp) inp.value = A.getBase();
    }
  }

  /* ============ VIP / 音质 ============ */

  var QUALITIES = [
    { k: '128k', name: '标准 128k' },
    { k: '320k', name: '高品质 320k' },
    { k: 'FLAC', name: '无损 FLAC', vip: true }
  ];

  function openVip() {
    $('#vipModal').hidden = false;
    $('#scrim6').hidden = false;
    $('#vipTip').textContent = state.vip ? '你已是 VIP，尊享全部演示权益 ✦' : '开通后解锁无损标识与专属徽章（演示，不扣费）';
    $('#vipBuy').disabled = !!state.vip;
    $('#vipBuy').textContent = state.vip ? '已开通 VIP' : '立即开通（模拟支付）';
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
    $('#vipTip').textContent = '支付成功（演示）· 欢迎加入 VIP ✦';
    $('#vipBuy').disabled = true;
    $('#vipBuy').textContent = '已开通 VIP';
    renderMe();
    renderImmersive(P.currentTrack());
    toast('VIP 开通成功（演示）');
  }

  function cycleQuality() {
    var next = (state.qualityIdx + 1) % QUALITIES.length;
    if (QUALITIES[next].vip && !state.vip) {
      toast('无损音质是 VIP 权益 — 点顶栏 VIP 体验开通');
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
    Promise.all(pb.queue.map(function (id) { return S.resolveTrack(id).catch(function () { return null; }); }))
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

  /* ============ 初始化 ============ */

  document.addEventListener('DOMContentLoaded', function () {
    P.init({
      container: '#waveform',
      waveColor: 'rgba(255,255,255,.22)',
      progressColor: '#31c27c',
      height: 42
    });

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
      if (playing) {
        initViz();
        if (viz.ac && viz.ac.state === 'suspended') viz.ac.resume().catch(function () {});
        startVizLoop();
        GT.FX.startNotes([$('#noteLayer'), $('#immNotes')]);
      } else {
        GT.FX.stopNotes();
      }
    });
    P.on('time', function (cur, dur) {
      var pct = Math.round(dur ? (cur / dur) * 100 : 0);
      $('#curTime').textContent = fmtTime(cur);
      $('#durTime').textContent = fmtTime(dur);
      $('#seekTrack').setAttribute('aria-valuenow', pct);
      $('#seekTrack').style.setProperty('--p', pct + '%');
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
      $('#modeIcon').innerHTML = '<use href="#' + m.icon + '"></use>';
      $('#modeBtn').title = m.label;
      savePlayback();
    });
    P.on('like', function (id, liked) {
      store.set('liked', P.liked);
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
    P.on('error', function () {
      $('#nowTitle').textContent = '音频加载失败';
      $('#nowArtist').textContent = '请检查网络后重试';
      toast('音频加载失败，可切歌或稍后重试');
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

    // 控件
    $('#playBtn').addEventListener('click', function () { P.toggle(); });
    $('#nextBtn').addEventListener('click', function () { P.next(true); });
    $('#prevBtn').addEventListener('click', function () { P.prev(); });
    $('#modeBtn').addEventListener('click', function () { P.cycleMode(); });
    $('#likeBtn').addEventListener('click', function () {
      var cur = P.currentTrack();
      if (cur) P.toggleLike(cur.id);
    });
    $('#drawerBtn').addEventListener('click', function () {
      if ($('#drawer').classList.contains('is-open')) closeDrawer(); else openDrawer();
    });
    $('#drawerClose').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', closeDrawer);
    $('#drawerClear').addEventListener('click', function () { P.clearQueue(); closeDrawer(); });
    $('#lyricBtn').addEventListener('click', function () {
      var panel = $('#lyricPanel');
      panel.hidden = !panel.hidden;
      $('#lyricBtn').classList.toggle('is-on', !panel.hidden);
      if (!panel.hidden && P.ws.isPlaying()) startVizLoop();
    });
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
      doSearch();
    });
    clearBtn.addEventListener('click', function () {
      input.value = ''; state.keyword = ''; state.remoteSearch = false; clearBtn.hidden = true;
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
        else if (t === 'opensource') loadOpensource();
        else loadLocal();
      });
    });

    // 侧栏
    $$('.side-item[data-view]').forEach(function (item) {
      item.addEventListener('click', function () {
        $$('.side-item').forEach(function (s) { s.classList.remove('is-active'); });
        item.classList.add('is-active');
        var view = item.getAttribute('data-view');
        $('#views').hidden = view !== 'home';
        $('#favView').hidden = view !== 'fav';
        $('#historyView').hidden = view !== 'history';
        $('#followView').hidden = view !== 'follow';
        $('#meView').hidden = view !== 'me';
        if (view === 'fav') renderFavorites();
        if (view === 'history') renderHistory();
        if (view === 'follow') renderFollows();
        if (view === 'me') renderMe();
      });
    });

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
      if (e.key === 'Escape') {
        if (!$('#immersive').hidden) { closeImmersive(); return; }
        closeDrawer(); closeAlbum(); closeArtist();
        closeComment(); closeLogin(); closeVip();
      }
    });

    // 沉浸模式
    $('#expandBtn').addEventListener('click', openImmersive);
    $('#immClose').addEventListener('click', closeImmersive);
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
    $('#loginGo').addEventListener('click', function () { loginMode = 'login'; doLogin(); });
    var regBtn = $('#loginReg');
    if (regBtn) regBtn.addEventListener('click', function () { loginMode = 'register'; doLogin(); });
    $('#loginClose').addEventListener('click', closeLogin);
    $('#loginCancel').addEventListener('click', closeLogin);
    $('#scrim5').addEventListener('click', closeLogin);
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
        var kw = input.value.trim();
        if (kw) runSearchByType(kw, state.searchType).catch(function () {});
      });
    });

    // 偏好设置
    $('#setAutoNext').addEventListener('change', function () {
      P.autoNext = this.checked;
      store.set('autoNext', this.checked);
    });
    $$('.swatch').forEach(function (s) {
      s.addEventListener('click', function () { setAccent(s.getAttribute('data-accent')); });
    });

    // 恢复用户态
    state.user = store.get('user', null);
    state.vip = store.get('vip', false);
    state.follow = store.get('follow', {});
    state.searchHistory = store.get('searchHistory', []);
    state.qualityIdx = store.get('quality', 0);
    P.autoNext = store.get('autoNext', true);
    $('#setAutoNext').checked = P.autoNext;
    $('#qualityBtn').textContent = QUALITIES[state.qualityIdx].k;
    setAccent(store.get('accent', 'green'));
    updateUserUI();
    renderFollows();

    initBanner();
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

  /* ============ 轮播 ============ */
  function initBanner() {
    var slides = $$('.slide');
    var dots = $$('.dot-btn');
    var idx = 0;
    var timer = null;

    function go(i) {
      idx = (i + slides.length) % slides.length;
      slides.forEach(function (s, k) { s.classList.toggle('is-active', k === idx); });
      dots.forEach(function (d, k) { d.classList.toggle('is-active', k === idx); });
    }
    function play() { timer = setInterval(function () { go(idx + 1); }, 6000); }
    function stop() { clearInterval(timer); timer = null; }

    dots.forEach(function (d) {
      d.addEventListener('click', function () { stop(); go(+d.getAttribute('data-slide')); play(); });
    });
    $('#bannerTrack').addEventListener('mouseenter', stop);
    $('#bannerTrack').addEventListener('mouseleave', play);

    $$('[data-play-album]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var ids = visibleTracks().map(function (t) { return t.id; }).slice(0, 30);
        if (ids.length) P.setQueue(ids, 0);
      });
    });

    go(0);
    play();
  }
})();
