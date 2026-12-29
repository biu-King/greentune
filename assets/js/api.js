/* 绿音音乐 —— 数据对接层
 * 按当前运行环境选择可用的数据服务：本机/局域网优先对接本机服务；
 * 公网页面仅使用同域接口与公开音乐数据服务，不探测访客本机端口。
 * 所有外部请求失败均有公开数据兜底，保证页面核心功能可用。
 */
(function (global) {
  'use strict';
  var GT = global.GT = global.GT || {};
  var DEFAULT_BASE = 'http://localhost:9091/api';
  var PROBE_TIMEOUT = 1500;  // 快速失败 (原 4000ms → 1500ms)

  // 候选数据服务（用户可通过 GT_API_BASE 或 localStorage gt_api_base 显式覆盖）
  // 环境分流：
  //  - 本机/局域网（localhost/127/私网 IP）：局域网宿主机 9090 → 同域 /api → 本机 9090 → 本机备用 9091
  //  - 公网域名（Pages 等）：仅同域 /api（反向代理 / Functions / 绑定的后端域名），
  //    不探测访客自己的 localhost 端口，避免无意义等待、混合内容告警与内部端口结构暴露
  function isPrivateHost(h) {
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' ||
      /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(h);
  }
  function candidates() {
    var o = global.GT_API_BASE || lsGet('gt_api_base');
    if (o) return [String(o).replace(/\/+$/, '')];
    var host = global.location.hostname || '';
    if (!isPrivateHost(host)) {
      // 公网：同域接口是唯一可信后端入口；不可用时由公开数据兜底
      return [global.location.origin + '/api'];
    }
    var list = [];
    // 手机/其他设备通过局域网 IP 访问本机静态服时（如 http://10.104.68.61:8766），
    // localhost 指向设备自身，必须优先探测宿主机 LAN IP 的 9090
    var m = host.match(/^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/);
    if (m) list.push('http://' + m[1] + ':9090/api');
    // 同域 /api（一体部署或本地静态服反向代理）
    if (/^https?:$/.test(global.location.protocol)) list.push(global.location.origin + '/api');
    // 本机 Java 服务（完整曲库代理与账号能力）
    list.push('http://localhost:9090/api');
    // 本机备用数据服务
    list.push(DEFAULT_BASE.replace(/\/+$/, ''));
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
    setToken: function (t) { lsSet('gt_api_token', t || null); },
    getUser: function () {
      try { return JSON.parse(lsGet('gt_api_user') || 'null'); } catch (e) { return null; }
    },
    setUser: function (u) { lsSet('gt_api_user', u ? JSON.stringify(u) : null); },
    logout: function () { lsSet('gt_api_token', null); lsSet('gt_api_user', null); },
    setBase: function (url) {
      url = String(url || '').trim();
      if (!/^https?:\/\//i.test(url)) return false;
      lsSet('gt_api_base', url);
      resolvedBase = null;
      Api.online = false; Api.probed = false;
      return true;
    },

    /** 并行探活后端候选：任一成功即采用；快速失败的候选（如同源 404 / 端口未监听）
     *  不会再像旧版 Promise.race 那样用 null 杀死整个探测。
     *  成功结果本会话缓存；失败结果只缓存 PROBE_NEG_TTL ms（后端可能正在启动），到期自动复测。 */
    PROBE_NEG_TTL: 8000,
    probe: function (force) {
      var now = Date.now();
      if (!force && Api.probed && Api.online) return Api._probePromise || Promise.resolve(true);
      if (!force && Api.probed && !Api.online && Api._probeAt &&
          now - Api._probeAt < Api.PROBE_NEG_TTL) {
        return Promise.resolve(false);
      }
      Api._probeAt = now;
      var list = candidates();
      Api._probePromise = new Promise(function (resolve) {
        // 并行探测全部候选，但【按候选顺序选第一个成功的】而不是谁快选谁：
        // 同域 /api（线上一体后端）> Java 9090（完整 /netease/* 曲库）> Go 9091（旧版部分路由，
        // 未实现的 /api/netease/artists 会被 SPA 兜底成 200 HTML，不能仅看状态码）。
        var winners = new Array(list.length).fill(false);
        var remaining = list.length;
        var settled = false;

        function elect() {
          for (var i = 0; i < list.length; i++) {
            if (winners[i]) { resolvedBase = list[i]; return list[i]; }
          }
          return null;
        }
        function finish() {
          if (settled) return;
          settled = true;
          var picked = elect();
          Api.online = !!picked;
          Api.cors = !picked;
          Api.probed = true;
          Api._probeAt = Date.now();
          Api._probeResults = list.map(function (b, idx) { return { base: b, ok: winners[idx] }; });
          resolve(Api.online);
        }
        list.forEach(function (base, idx) {
          var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var done = false;
          var timer = setTimeout(function () {
            if (controller) controller.abort();
            finishOne(false);
          }, PROBE_TIMEOUT);
          function finishOne(ok) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            winners[idx] = !!ok;
            remaining -= 1;
            // 全部落定后统一按优先级选举；首个候选（同域）若已成功可立即结束，
            // 因为它就是最高优先级，无需再等本机候选。
            if (remaining <= 0 || (idx === 0 && ok)) finish();
          }
          fetch(base + '/banners', {
            signal: controller ? controller.signal : undefined,
            cache: 'no-store'
          }).then(function (res) {
            var ct = res.headers.get('content-type') || '';
            finishOne(res.ok && ct.indexOf('json') >= 0);
          }).catch(function () { finishOne(false); });
        });
      });
      return Api._probePromise;
    },

    /** 统一 fetch：先确保探活完成（消除冷启动 resolvedBase 竞态）→ JWT 头 → Result{code} 解包 */
    request: function (path, opts) {
      opts = opts || {};
      // 复用探活状态与负缓存，不会重复打探活请求；即使探测失败也继续（candidates()[0] 兜底），
      // 具体请求失败后由各业务层的公开数据/本地兜底接管
      return Api.probe().then(function () {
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
          // P2 2026-12-29: 兼容真实 HTTP 状态码
          // 401 = 未登录/伪造/过期 token: 触发登出但【不当网络错误吞掉】, 后端仍在线
          // 404 = 路径不存在: 真实 HTTP 404, 后端在线, 不降级为 offline
          if (res.status === 401) { try { Api.logout(); } catch (e) {} }
          if (res.status === 401 || res.status === 403) {
            // 鉴权失败: 后端在线, 仅抛业务错误让调用方决定(通常弹登录框), 不误弹全站网络错误
            // body 是 Result.fail(401/403), 前端无需解析, 直接抛带 httpStatus 的错误
            throw Object.assign(new Error('未登录或登录已过期'), { httpStatus: res.status, authFail: true });
          }
          if (res.status === 404) {
            // 路径不存在: 后端在线, 抛 404 错误, 不降级 online
            throw Object.assign(new Error('资源不存在'), { httpStatus: 404, notFound: true });
          }
          if (!res.ok) { Api.online = false; throw new Error('HTTP ' + res.status); }
          Api.online = true; Api.probed = true;
          return res.json().catch(function () { throw new Error('bad json'); });
        }).then(function (json) {
          if (!json || json.code !== 0) throw new Error((json && json.message) || 'code=' + (json && json.code));
          return json.data;
        });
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
          { id: 1, title: '全球热歌榜', subtitle: 'iTunes Top 100', cover: 'assets/img/banners/b2.jpg', href: '#home' },
          { id: 2, title: '独立音乐', subtitle: 'Audius Trending', cover: 'assets/img/banners/b3.jpg', href: '#charts' },
          { id: 3, title: '新专速递', subtitle: '本周新发专辑', cover: 'assets/img/banners/b1.jpg', href: '#new' }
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

    login: function (u, p) {
      return Api.request('/auth/login', { method: 'POST', body: { username: u, password: p } }).then(function (d) {
        if (d && d.token) Api.setToken(d.token);
        if (d && d.user) Api.setUser(d.user);
        return d;
      });
    },
    register: function (u, p, n) {
      return Api.request('/auth/register', { method: 'POST', body: { username: u, password: p, nickname: n || u } }).then(function (d) {
        if (d && d.token) Api.setToken(d.token);
        if (d && d.user) Api.setUser(d.user);
        return d;
      });
    },
    profile: function () { return Api.request('/user/profile'); },
    favorites: function () { return Api.request('/user/favorites'); },
    history: function () { return Api.request('/user/history'); }
  };

  GT.Api = Api;

  // 启动时自动 probe (后台)
  setTimeout(function () { Api.probe(); }, 500);
})(window);
