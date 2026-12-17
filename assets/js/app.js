/* 绿音音乐 —— 应用层
 * 数据流: iTunes(元数据/试听) + Audius(开源完整音频) + LRCLIB(逐字歌词)
 */
(function () {
  'use strict';

  var P = GT.Player;
  var S = GT.Sources;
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
    lyrOff: {}          // trackId -> 手动歌词偏移(秒)
  };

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

  function renderRank() {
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
        '<span class="rank-item__trend">热度 ' + (100 - i * 7) + '</span>';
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
    var ids = visibleTracks().map(function (t) { return t.id; });
    if (ids.indexOf(id) === -1) ids = state.tracks.map(function (t) { return t.id; });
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
    $('#lyricLines').innerHTML = '<p class="lyric__pending">' + icon('loader') + ' 正在匹配歌词…</p>';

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
      $('#lyricLines').innerHTML = '<p class="lyric__pending">暂无歌词</p>';
      $('#lyricBadge').textContent = '无歌词';
      return;
    }
    lyricState.timeline = res.timeline;
    lyricState.curLine = -1;
    lyricState.curWord = -1;
    $('#lyricBadge').textContent = res.wordSync ? '逐字歌词' : '逐行歌词';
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
      html += '<p class="lyric__line" data-i="' + i + '">' + words + '</p>';
    });
    $('#lyricLines').innerHTML = html;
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

  /* 依据播放位置同步歌词（播放器已把时间映射为整曲时间） */
  function syncLyric(songTime) {
    var tl = lyricState.timeline;
    if (!tl || !tl.lines.length) return;

    var lineIdx = tl.currentLine(songTime);
    if (lineIdx !== lyricState.curLine) {
      lyricState.curLine = lineIdx;
      $$('#lyricLines .lyric__line').forEach(function (el) {
        el.classList.toggle('is-current', +el.getAttribute('data-i') === lineIdx);
      });
      var cur = $('#lyricLines .lyric__line.is-current');
      if (cur && cur.scrollIntoView) {
        cur.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }

    // 逐字高亮
    if (tl.hasWords) {
      var w = tl.currentWord(songTime);
      if (w.lineIndex !== lyricState.curWord) {
        lyricState.curWord = w.lineIndex;
        $$('#lyricLines .lww').forEach(function (el) {
          el.classList.remove('is-on', 'is-done');
        });
        var line = $('#lyricLines .lyric__line[data-i="' + w.lineIndex + '"]');
        if (line) {
          $$('.lww', line).forEach(function (el, idx) {
            if (idx < w.wordIndex) el.classList.add('is-done');
            else if (idx === w.wordIndex) el.classList.add('is-on');
          });
        }
      } else if (w.wordIndex >= 0) {
        var lw = $('#lyricLines .lyric__line[data-i="' + w.lineIndex + '"] .lww:nth-child(' + (w.wordIndex + 1) + ')');
        if (lw && !lw.classList.contains('is-on')) {
          $$('#lyricLines .lww').forEach(function (el) { el.classList.remove('is-on'); el.classList.remove('is-done'); });
          var line2 = $('#lyricLines .lyric__line[data-i="' + w.lineIndex + '"]');
          if (line2) {
            $$('.lww', line2).forEach(function (el, idx) {
              if (idx < w.wordIndex) el.classList.add('is-done');
              else if (idx === w.wordIndex) el.classList.add('is-on');
            });
          }
        }
      }
    }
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
      $('#lyricLines').innerHTML = '';
      $('#waveNote').hidden = true;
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
    loadLyrics(track);
    pushHistory(track);
    highlightCurrent();
    updateMediaSession(track);
  }

  function pushHistory(track) {
    state.history = state.history.filter(function (h) { return h.id !== track.id; });
    state.history.unshift({ id: track.id, title: track.title, artist: track.artist, art: track.art, at: Date.now() });
    state.history = state.history.slice(0, 40);
    store.set('history', state.history);
    renderHistory();
  }

  function renderHistory() {
    var el = $('#historyList');
    if (!el) return;
    if (!state.history.length) { el.innerHTML = '<p class="empty">还没有播放记录</p>'; return; }
    el.innerHTML = '';
    state.history.slice(0, 20).forEach(function (h) {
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
        var ids = state.tracks.map(function (t) { return t.id; });
        if (ids.indexOf(h.id) === -1) ids.unshift(h.id);
        P.setQueue(ids, ids.indexOf(h.id));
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

  function renderFavorites() {
    var ids = Object.keys(P.liked);
    var el = $('#favList');
    if (!el) return;
    if (!ids.length) { el.innerHTML = '<p class="empty">还没有收藏的歌曲</p>'; return; }
    el.innerHTML = '';
    ids.forEach(function (id) {
      var t = GT.getTrack(id);
      if (!t) return;
      var row = document.createElement('div');
      row.className = 'hrow';
      row.innerHTML =
        '<div class="cover hrow__cover">' + (t.art ? '<img class="cover__img" src="' + t.art + '" alt="">' : '') + '</div>' +
        '<div class="hrow__meta"><p class="hrow__title"></p><p class="hrow__artist"></p></div>';
      row.querySelector('.hrow__title').textContent = t.title;
      row.querySelector('.hrow__artist').textContent = t.artist;
      row.addEventListener('click', function () {
        var ids2 = state.tracks.map(function (x) { return x.id; });
        if (ids2.indexOf(id) === -1) ids2.unshift(id);
        P.setQueue(ids2, ids2.indexOf(id));
      });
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

  function drawSpectrum() {
    var cv = $('#spectrum');
    if (!cv || !cv.clientWidth) return;
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!viz.analyser) return;
    viz.analyser.getByteFrequencyData(viz.data);
    var n = 44, bw = w / n;
    for (var i = 0; i < n; i++) {
      var v = viz.data[Math.floor(i * viz.data.length / n / 1.6)] / 255;
      var bh = Math.max(2, v * h * 0.94);
      ctx.fillStyle = 'rgba(49,194,124,' + (0.22 + v * 0.75).toFixed(2) + ')';
      var x = i * bw + bw * 0.2, barW = bw * 0.6;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, h - bh, barW, bh, 3);
      else ctx.rect(x, h - bh, barW, bh);
      ctx.fill();
    }
  }

  function startVizLoop() {
    if (viz.raf || viz.failed) return;
    var step = function () {
      var panel = $('#lyricPanel');
      if (!panel || panel.hidden) { viz.raf = 0; return; }
      drawSpectrum();
      viz.raf = requestAnimationFrame(step);
    };
    viz.raf = requestAnimationFrame(step);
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
    P.on('queue', renderQueue);
    P.on('state', function (stateName) {
      $('#playIcon').innerHTML = stateName === 'playing'
        ? '<use href="#i-pause"></use>' : '<use href="#i-play"></use>';
      $('#playBtn').setAttribute('aria-label', stateName === 'playing' ? '暂停' : '播放');
      if (stateName === 'playing') {
        initViz();
        if (viz.ac && viz.ac.state === 'suspended') viz.ac.resume().catch(function () {});
        startVizLoop();
      }
    });
    P.on('time', function (cur, dur) {
      $('#curTime').textContent = fmtTime(cur);
      $('#durTime').textContent = fmtTime(dur);
      $('#seekTrack').setAttribute('aria-valuenow', Math.round(dur ? (cur / dur) * 100 : 0));
      syncLyric(cur);
    });
    P.on('mode', function (i) {
      var m = P.getMode();
      $('#modeIcon').innerHTML = '<use href="#' + m.icon + '"></use>';
      $('#modeBtn').title = m.label;
    });
    P.on('like', function (id, liked) {
      store.set('liked', P.liked);
      var cur = P.currentTrack();
      if (cur && cur.id === id) $('#likeBtn').classList.toggle('is-liked', liked);
      renderFavorites();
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
      state.remoteSearch = true;
      showSkeleton($('#trackList'), 6);
      // 统一搜索: iTunes 官方 + Audius 开源双源合并分组展示
      Promise.all([
        S.itunesSearch(kw, 30).catch(function () { return []; }),
        S.audiusTracks(kw, 15).catch(function () { return []; })
      ]).then(function (rs) {
        var merged = rs[0].concat(rs[1]);
        merged.forEach(registerTrack);
        state.tracks = merged.map(function (t) { return registry[t.id]; }).filter(Boolean);
        renderTracks();
        renderRank();
        if (!merged.length) toast('没有找到与“' + kw + '”匹配的歌曲');
        else toast('搜索结果：iTunes ' + rs[0].length + ' 首 · Audius ' + rs[1].length + ' 首');
      }).catch(function () {
        state.remoteSearch = false;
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
        if (view === 'fav') renderFavorites();
        if (view === 'history') renderHistory();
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
      if (e.key === 'Escape') { closeDrawer(); closeAlbum(); closeArtist(); }
    });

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
