/* 绿音音乐 —— 后端对接层
 * 后端在线: 账号/收藏/历史/评论/榜单走服务器; 不可达时 GT.Api.online=false, 应用层回退纯静态逻辑。
 * base 优先级: window.GT_API_BASE > localStorage gt_api_base > http://localhost:9090/api
 */
(function (global) {
  'use strict';
  var GT = global.GT = global.GT || {};
  var DEFAULT_BASE = 'http://localhost:9090/api';
  var PROBE_TIMEOUT = 2500;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) {
    try {
      if (v === null || v === undefined) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch (e) {}
  }

  function getBase() {
    var b = global.GT_API_BASE || lsGet('gt_api_base') || DEFAULT_BASE;
    return String(b).replace(/\/+$/, '');
  }

  function saveSession(data) {
    if (data && data.token) {
      lsSet('gt_api_token', data.token);
      lsSet('gt_api_user', JSON.stringify(data.user || null));
    }
    return data;
  }

  var Api = {
    online: false,
    probed: false,
    _probePromise: null,

    getBase: getBase,
    getToken: function () { return lsGet('gt_api_token'); },
    getUser: function () {
      try { return JSON.parse(lsGet('gt_api_user') || 'null'); } catch (e) { return null; }
    },
    logout: function () { lsSet('gt_api_token', null); lsSet('gt_api_user', null); },

    /** 设置 API 地址(存 gt_api_base), 需 http/https 前缀; 成功后重置探测状态 */
    setBase: function (url) {
      url = String(url || '').trim();
      if (!/^https?:\/\//i.test(url)) return false;
      lsSet('gt_api_base', url);
      Api.online = false;
      Api.probed = false;
      return true;
    },

    /** GET /banners 探活(2.5s 超时), 结果缓存; force=true 强制重探 */
    probe: function (force) {
      if (!force && Api._probePromise) return Api._probePromise;
      if (!force && Api.probed) return Promise.resolve(Api.online);
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () { if (controller) controller.abort(); }, PROBE_TIMEOUT);
      Api._probePromise = fetch(getBase() + '/banners', {
        signal: controller ? controller.signal : undefined
      }).then(function (res) {
        clearTimeout(timer);
        Api.online = res.status < 500;
        Api.probed = true;
        return Api.online;
      }).catch(function () {
        clearTimeout(timer);
        Api.online = false;
        Api.probed = true;
        return false;
      }).then(function (v) {
        Api._probePromise = null;
        return v;
      });
      return Api._probePromise;
    },

    /** 统一 fetch: JWT 头 + Result{code:0} 解包; 网络失败置 offline */
    request: function (path, opts) {
      opts = opts || {};
      var method = (opts.method || 'GET').toUpperCase();
      var headers = {};
      var token = Api.getToken();
      if (token) headers.Authorization = 'Bearer ' + token;
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, opts.timeout || 8000) : null;
      return fetch(getBase() + path, {
        method: method,
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller ? controller.signal : undefined
      }).catch(function (err) {
        if (timer) clearTimeout(timer);
        Api.online = false;
        throw err;
      }).then(function (res) {
        if (timer) clearTimeout(timer);
        Api.online = true;
        Api.probed = true;
        return res.json().catch(function () { throw new Error('响应格式错误'); });
      }).then(function (json) {
        if (!json || json.code !== 0) {
          var err = new Error((json && json.message) || '请求失败');
          err.bizCode = json ? json.code : -1;
          throw err;
        }
        return json.data;
      });
    },

    /* ===== 端点方法 ===== */

    login: function (username, password) {
      return Api.request('/auth/login', { method: 'POST', body: { username: username, password: password } })
        .then(saveSession);
    },
    register: function (username, password, nickname) {
      return Api.request('/auth/register', {
        method: 'POST',
        body: { username: username, password: password, nickname: nickname || username }
      }).then(saveSession);
    },

    profile: function () { return Api.request('/user/profile'); },
    favorites: function () { return Api.request('/user/favorites'); },
    history: function () { return Api.request('/user/history'); },

    comments: function (songId) { return Api.request('/comments?songId=' + encodeURIComponent(songId)); },
    addComment: function (songId, content) {
      return Api.request('/comments', { method: 'POST', body: { songId: songId, content: content } });
    },

    toggleLike: function (type, id) { return Api.request('/likes/' + type + '/' + id, { method: 'POST' }); },
    toggleFollow: function (type, id) { return Api.request('/follows/' + type + '/' + id, { method: 'POST' }); },
    toggleFavorite: function (type, id) { return Api.request('/favorites/' + type + '/' + id, { method: 'POST' }); },

    playReport: function (songId, durationPlayed, complete) {
      return Api.request('/play/report', {
        method: 'POST',
        body: { songId: songId, durationPlayed: durationPlayed || 0, complete: !!complete }
      });
    },

    charts: function () { return Api.request('/charts'); },
    chart: function (id) { return Api.request('/charts/' + encodeURIComponent(id)); },
    hotPlaylists: function () { return Api.request('/playlists/hot'); },
    playlist: function (id) { return Api.request('/playlists/' + encodeURIComponent(id)); },
    home: function () { return Api.request('/home'); },
    banners: function () { return Api.request('/banners'); },
    search: function (kw) { return Api.request('/search?kw=' + encodeURIComponent(kw)); }
  };

  GT.Api = Api;
})(window);
