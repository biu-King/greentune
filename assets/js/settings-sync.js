/* ============================================================
 * GreenTune · A2 2026-12-29 账号设置同步
 * 五键: theme / skin / bgPreset / playerStyle / spectrum
 * - 登录成功: 拉云端 settings, 云端优先应用 + 写回 localStorage;
 * - 未登录: 仅本地;
 * - 本地改动: 若已登录, 防抖 1.5s PUT /profile。
 * ============================================================ */
(function () {
  'use strict';
  var GT = window.GT = window.GT || {};

  // 五键到 localStorage key 的映射(复用 DIY 面板 storeSet 格式: gt_ + k, 值为 JSON 字符串)
  var KEY_MAP = {
    theme: 'gt_theme_v2',
    skin: 'gt_skin',
    bgPreset: 'gt_bgPreset',
    playerStyle: 'gt_player_style',
    spectrum: 'gt_spectrum'
  };
  var VALID_KEYS = Object.keys(KEY_MAP);
  var SYNC_DEBOUNCE_MS = 1500;

  // 与 diy-center.js storeGet/storeSet 等价: 键 gt_xxx, 值 JSON 字符串
  function lsGet(k) {
    try {
      var raw = localStorage.getItem(k);
      if (raw === null) return null;
      return JSON.parse(raw);   // 还原为原始类型(字符串/布尔)
    } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try {
      if (v === null || v === undefined) { localStorage.removeItem(k); return; }
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  }

  // 从 localStorage 读本地设置(五键对象, 值为原始类型)
  function readLocal() {
    var out = {};
    VALID_KEYS.forEach(function (k) {
      var v = lsGet(KEY_MAP[k]);
      if (v !== null && v !== undefined) out[k] = v;
    });
    return out;
  }

  // 把云端 settings(JSON 字符串)解析后应用到 localStorage, 云端优先
  function applyCloud(cloudJson) {
    if (!cloudJson) return;
    var cloud;
    try { cloud = JSON.parse(cloudJson); } catch (e) { return; }
    if (!cloud || typeof cloud !== 'object') return;
    VALID_KEYS.forEach(function (k) {
      if (cloud[k] !== undefined) lsSet(KEY_MAP[k], cloud[k]);
    });
    // 通知 DIY 面板等 UI 重应用(若已挂载)
    if (GT.DiyCenter && typeof GT.DiyCenter.refresh === 'function') {
      try { GT.DiyCenter.refresh(); } catch (e) {}
    }
  }

  var debounceTimer = null;
  function schedulePush() {
    if (!GT.Api || !GT.Api.getToken()) return; // 未登录不同步
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(pushToCloud, SYNC_DEBOUNCE_MS);
  }

  function pushToCloud() {
    if (!GT.Api || !GT.Api.getToken()) return;
    var local = readLocal();
    if (Object.keys(local).length === 0) return;
    GT.Api.request('/user/profile', { method: 'PUT', body: { settings: local } })
      .then(function () { /* 成功, 静默 */ })
      .catch(function (e) { /* 同步失败不阻塞用户操作, 仅 console */ if (window.console) console.warn('[settings-sync] PUT settings failed:', e && e.message); });
  }

  // 登录成功后调用: 拉云端 profile.settings 并云端优先应用
  function pullAfterLogin() {
    if (!GT.Api || !GT.Api.getToken()) return;
    GT.Api.request('/user/profile')
      .then(function (profile) {
        if (profile && profile.settings) applyCloud(profile.settings);
      })
      .catch(function (e) { if (window.console) console.warn('[settings-sync] pull profile failed:', e && e.message); });
  }

  // 监听登录成功: 包装 Api.login / Api.register
  function hookAuth() {
    if (!GT.Api) {
      // 兜底: 极少数情况下本脚本先于 api.js 执行(顺序被调整), 轮询等待 GT.Api 就绪再包装
      if (!hookAuth._retries) hookAuth._retries = 0;
      if (hookAuth._retries < 50) {
        hookAuth._retries++;
        setTimeout(hookAuth, 100);
      }
      return;
    }
    var origLogin = GT.Api.login;
    var origRegister = GT.Api.register;
    if (typeof origLogin === 'function') {
      GT.Api.login = function (u, p) {
        return origLogin.call(GT.Api, u, p).then(function (d) { pullAfterLogin(); return d; });
      };
    }
    if (typeof origRegister === 'function') {
      GT.Api.register = function (u, p, n) {
        return origRegister.call(GT.Api, u, p, n).then(function (d) { pullAfterLogin(); return d; });
      };
    }
  }

  // 监听 localStorage 变化(DIY 面板等改动后写入), 触发防抖同步
  function hookStorage() {
    window.addEventListener('storage', function (e) {
      if (e && e.key && VALID_KEYS.some(function (k) { return KEY_MAP[k] === e.key; })) schedulePush();
    });
    // 同页内写入不会触发 storage 事件, 由 DIY 面板直接调用 notifyChange
  }

  // 供 DIY 面板改动后主动调用
  function notifyChange() { schedulePush(); }

  GT.SettingsSync = {
    applyCloud: applyCloud,
    notifyChange: notifyChange,
    pullAfterLogin: pullAfterLogin,
    readLocal: readLocal
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { hookAuth(); hookStorage(); });
  } else {
    hookAuth(); hookStorage();
  }
})();
