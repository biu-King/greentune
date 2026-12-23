/* 绿音音乐 —— 后端对接层 V2
 * 三层架构:
 *   Layer 1: Go 后端 (localhost:9091 / 公网阿里云 FC) — 完整 VIP 绕过 + 中文歌库
 *   Layer 2: iTunes Search API (CORS 通) — 英文歌/流行, previewUrl 30s
 *   Layer 3: Audius API (CORS 通) — 独立音乐人, 全曲 streamUrl
 * probe 按 candidates() 顺序探活, 全挂则启用 CORS 直连 fallback (GT.Api.cors=true)
 */
(function (global) {
  'use strict';
  var GT = global.GT = global.GT || {};
  var DEFAULT_BASE = 'http://localhost:9091/api';
  var PROBE_TIMEOUT = 1500;  // 快速失败 (原 4000ms → 1500ms)

  // 候选后端 (用户可通过 GT_API_BASE 或 localStorage gt_api_base 覆盖)
  // 候选顺序: 覆盖值 → 同域/api → Java localhost:9090 → Go localhost:9091 → cpolar 穿透
  function candidates() {
    var o = global.GT_API_BASE || lsGet('gt_api_base');
    if (o) return [String(o).replace(/\/+$/, '')];
    var list = [];
    // 同域 /api (如果用 Go Fiber embed)
    if (/^https?:$/.test(global.location.protocol)) list.push(global.location.origin + '/api');
    // Java Spring Boot 后端 (CORS 全开, Pages 页面也能探测用户本机)
    list.push('http://localhost:9090/api');
    // Go Fiber 后端 (备选)
    list.push(DEFAULT_BASE.replace(/\/+$/, ''));
    // cpolar 穿透公网 (已过期, 移除)
    return list;
  }

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }

  var resolvedBase = null;

  // ====== CORS 直连层 ======

  // iTunes Search API — 英文/全球流行, 30s preview, 免费无 key
  function itunesSearch(kw, limit) {
    limit = limit || 20;
    var url = 'https://itunes.apple.com/search?media=music&limit=' + limit + '&term=' + encodeURIComponent(kw);
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      return (j.results || []).map(function (t, i) {
        return {
          id: 'itunes-' + t.trackId + '-' + i,
          name: t.trackName,
          artist: t.artistName,
          album: t.collectionName,
          cover: t.artworkUrl100.replace('100x100bb', '600x600bb'),
          duration: Math.round(t.trackTimeMillis / 1000),
          source: 'itunes',
          streamUrl: t.previewUrl,   // 30s 直链, CORS 通
          fullUrl: null,              // iTunes 只有 30s 预览
          lyric: null,
          url: t.trackViewUrl,
          explicit: t.trackExplicitness === 'explicit'
        };
      });
    }).catch(function () { return []; });
  }

  // iTunes Top Charts (RSS) — Billboard 风格
  function itunesCharts(genre, limit) {
    limit = limit || 20;
    // genre: 0=全部, 1=流行, 2=摇滚, 3=嘻哈, 4=电子, 5=古典
    var url = 'https://itunes.apple.com/rss/topfreeapplications/limit=10/json';
    // 上面是 apps, 改 music:
    url = 'https://itunes.apple.com/us/rss/topsongs/limit=' + limit + '/genre=' + (genre || 0) + '/json';
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var list = [];
      try {
        list = (j.feed && j.feed.entry || []).map(function (e, i) {
          var im = (e['im:image'] || []);
          return {
            id: 'itunes-chart-' + i,
            name: e['im:name'] && e['im:name'].label || '',
            artist: e['im:artist'] && e['im:artist'].label || '',
            cover: im.length ? im[im.length - 1].label : '',
            source: 'itunes-chart',
            streamUrl: null,
            previewUrl: null,
            url: e.id && e.id.label || ''
          };
        });
      } catch (x) {}
      return list;
    }).catch(function () { return []; });
  }

  // Audius API — 独立音乐人全曲, 免费无 key, CORS 通
  function audiusSearch(kw, limit) {
    limit = limit || 10;
    // Audius discovery nodes 可以轮询 (CDN 403 时换节点)
    var nodes = [
      'https://discoveryprovider.audius.co',
      'https://discoverynode.audius.co',
      'https://discovery.staging.audius.co'
    ];
    var node = nodes[0];
    var url = node + '/v1/tracks/search?query=' + encodeURIComponent(kw) + '&limit=' + limit;
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      return (j.data || []).map(function (t, i) {
        // Audius stream URL: 用 discovery 节点 + /v1/tracks/:id/stream, 或用 creator node
        var streamBase = node + '/v1/tracks/' + t.id + '/stream';
        return {
          id: 'audius-' + t.id + '-' + i,
          name: t.title,
          artist: t.user && t.user.name || '',
          album: '',
          cover: t.cover_art_sizes ? (t.cover_art_sizes['1000x1000'] || t.cover_art) : (t.cover_art || ''),
          duration: t.duration || 0,
          source: 'audius',
          streamUrl: streamBase,
          fullUrl: streamBase,
          lyric: null,
          url: t.permalink || ''
        };
      });
    }).catch(function () { return []; });
  }

  // Audius Top Tracks
  function audiusTrending(limit) {
    limit = limit || 20;
    var url = 'https://discoverynode.audius.co/v1/tracks/trending?limit=' + limit;
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      return (j.data || []).map(function (t, i) {
        return {
          id: 'audius-trend-' + t.id + '-' + i,
          name: t.title,
          artist: t.user && t.user.name || '',
          cover: t.cover_art_sizes ? (t.cover_art_sizes['1000x1000'] || t.cover_art) : '',
          duration: t.duration || 0,
          source: 'audius',
          streamUrl: 'https://discoverynode.audius.co/v1/tracks/' + t.id + '/stream',
          url: t.permalink || ''
        };
      });
    }).catch(function () { return []; });
  }

  // LRCLIB — 歌词 CORS 直链
  function lrclibGet(artist, track) {
    if (!artist || !track) return Promise.resolve(null);
    var url = 'https://lrclib.net/api/get?artist_name=' + encodeURIComponent(artist) + '&track_name=' + encodeURIComponent(track);
    return fetch(url).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return null;
      return {
        plainLyrics: j.plainLyrics,
        syncedLyrics: j.syncedLyrics
      };
    }).catch(function () { return null; });
  }

  // ====== API 对象 ======

  var Api = {
    online: false,     // 后端在线
    cors: false,       // 已启用 CORS 直连 fallback
    probed: false,
    _probePromise: null,
    _corsReady: null,  // Promise 等待 CORS 数据

    getBase: function () { return resolvedBase || candidates()[0]; },
    getToken: function () { return lsGet('gt_api_token'); },
    logout: function () { lsSet('gt_api_token', null); lsSet('gt_api_user', null); },
    setBase: function (url) {
      url = String(url || '').trim();
      if (!/^https?:\/\//i.test(url)) return false;
      lsSet('gt_api_base', url);
      resolvedBase = null;
      Api.online = false; Api.probed = false;
      return true;
    },

    /** 并行探活后端候选, 全挂则 online=false cors=true */
    probe: function (force) {
      if (!force && Api._probePromise) return Api._probePromise;
      if (!force && Api.probed) return Promise.resolve(Api.online);
      var list = candidates();
      // 并行探测所有候选, 谁先成功就用谁
      Api._probePromise = Promise.race(list.map(function (base) {
        return new Promise(function (resolve) {
          var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var timer = setTimeout(function () { if (controller) controller.abort(); resolve(null); }, PROBE_TIMEOUT);
          fetch(base + '/banners', { signal: controller ? controller.signal : undefined })
            .then(function (res) {
              clearTimeout(timer);
              var ct = res.headers.get('content-type') || '';
              if (res.ok && ct.indexOf('json') >= 0) { resolvedBase = base; resolve(base); }
              else resolve(null);
            })
            .catch(function () { clearTimeout(timer); resolve(null); });
        });
      })).then(function (winner) {
        if (winner) { Api.online = true; Api.cors = false; }
        else { Api.online = false; Api.cors = true; }
        Api.probed = true;
        return Api.online;
      });
      return Api._probePromise;
    },

    /** 统一 fetch: JWT 头 + Result{code} 解包; 失败自动切 CORS fallback */
    request: function (path, opts) {
      opts = opts || {};
      var method = (opts.method || 'GET').toUpperCase();
      var headers = {};
      var token = Api.getToken();
      if (token) headers.Authorization = 'Bearer ' + token;
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, opts.timeout || 8000) : null;
      var url = (resolvedBase || candidates()[0]) + path;
      return fetch(url, { method: method, headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller ? controller.signal : undefined
      }).catch(function (err) {
        if (timer) clearTimeout(timer); Api.online = false; throw err;
      }).then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) { Api.online = false; throw new Error('HTTP ' + res.status); }
        Api.online = true; Api.probed = true;
        return res.json().catch(function () { throw new Error('bad json'); });
      }).then(function (json) {
        if (!json || json.code !== 0) throw new Error((json && json.message) || 'code=' + (json && json.code));
        return json.data;
      });
    },

    // ====== 端点方法 (全支持 CORS fallback) ======

    /** 搜索 — Layer1: 后端, Layer2: iTunes, Layer3: Audius, 三路合并 */
    search: function (kw) {
      return Api.probe().then(function (online) {
        if (online) return Api.request('/search?kw=' + encodeURIComponent(kw));
        // CORS 直连: iTunes + Audius 并行
        return Promise.all([itunesSearch(kw, 20), audiusSearch(kw, 10)]).then(function (arr) {
          var merged = [];
          arr.forEach(function (list) { merged = merged.concat(list); });
          return { songs: merged, total: merged.length };
        });
      });
    },

    /** 推荐/首页 — iTunes 热门歌单 + Audius Trending */
    home: function () {
      return Api.probe().then(function (online) {
        if (online) return Api.request('/home');
        return Promise.all([itunesCharts(0, 10), audiusTrending(10)]).then(function (arr) {
          var merged = [];
          arr.forEach(function (list) { merged = merged.concat(list); });
          return { featured: merged.slice(0, 10), trending: merged.slice(10, 20) };
        });
      });
    },

    /** 榜单 */
    charts: function () {
      return Api.probe().then(function (online) {
        if (online) return Api.request('/charts');
        return Promise.all([
          itunesCharts(0, 20),
          itunesCharts(1, 20),
          audiusTrending(20)
        ]).then(function (arr) {
          return {
            hot: arr[0],
            pop: arr[1],
            indie: arr[2]
          };
        });
      });
    },

    /** Banners — 用前端内置静态 JSON (Go embed 也有一份) */
    banners: function () {
      return Api.probe().then(function (online) {
        if (online) return Api.request('/banners');
        return Promise.resolve([
          { id: 1, title: '全球热歌榜', subtitle: 'iTunes Top 100', cover: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=aurora%20gradient%20music%20wave%20neon%20purple%20cyan&image_size=landscape_16_9', href: '#home' },
          { id: 2, title: '独立音乐', subtitle: 'Audius Trending', cover: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=indie%20music%20studio%20warm%20sunset%20gradient&image_size=landscape_16_9', href: '#charts' },
          { id: 3, title: '新专速递', subtitle: '本周新发专辑', cover: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=album%20cover%20collage%20colorful%20gradient%202025&image_size=landscape_16_9', href: '#new' }
        ]);
      });
    },

    /** 推荐歌单 */
    playlists: function () {
      return Api.probe().then(function (online) {
        if (online) return Api.request('/playlists/hot');
        return Promise.resolve([
          { id: 'cors-pop', name: '全球流行 Top 50', source: 'itunes', tag: 'pop' },
          { id: 'cors-indie', name: '独立音乐精选', source: 'audius', tag: 'indie' },
          { id: 'cors-hiphop', name: '嘻哈榜单', source: 'itunes', tag: 'hiphop' }
        ]);
      });
    },

    hotPlaylists: function () { return Api.playlists(); },

    /** 歌曲详情 */
    song: function (id) {
      return Api.probe().then(function (online) {
        if (online) return Api.request('/song/' + id);
        return Promise.resolve(null);  // CORS 直连无详情接口
      });
    },

    /** 歌词 — LRCLIB CORS 直连 + 后端 fallback */
    lyric: function (artist, track) {
      return Api.probe().then(function (online) {
        if (online) {
          // 后端走网易云歌词 (需要 song id, 这里简化走 artist/track)
          return lrclibGet(artist, track).then(function (lr) {
            return lr || { lrc: null, tlyric: null };
          });
        }
        return lrclibGet(artist, track).then(function (lr) {
          return lr || { lrc: null, tlyric: null };
        });
      });
    },

    /** 获取 stream URL (新: 统一走后端 resolve, 后端挂则返回 null 让前端用 song.streamUrl) */
    resolveStream: function (id) {
      return Api.probe().then(function (online) {
        if (online) return Api.request('/netease/stream/' + id, { raw: true });
        return Promise.resolve(null);
      });
    },

    // ====== 账号类 (纯后端, CORS 不支持) ======

    login: function (u, p) { return Api.request('/auth/login', { method: 'POST', body: { username: u, password: p } }); },
    register: function (u, p, n) { return Api.request('/auth/register', { method: 'POST', body: { username: u, password: p, nickname: n || u } }); },
    profile: function () { return Api.request('/user/profile'); },
    favorites: function () { return Api.request('/user/favorites'); },
    history: function () { return Api.request('/user/history'); }
  };

  GT.Api = Api;

  // 启动时自动 probe (后台)
  setTimeout(function () { Api.probe(); }, 500);
})(window);
