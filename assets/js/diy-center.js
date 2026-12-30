/* ============================================================
 * GreenTune · A1 2026-12-29 DIY 个性化中心
 * 四组设置(主题/皮肤/粒子预设/播放条样式)收进一个面板:
 *   - 实时预览、即时生效、刷新保持(复用现有 store/localStorage 键)
 *   - 恢复默认
 *   - 轻量抽屉式, 不弹窗遮挡播放条
 * 键表: gt_theme_v2 / gt_skin / gt_bgPreset / gt_player_style
 * ============================================================ */
(function () {
  'use strict';

  var DEFAULTS = { theme: 'dark', skin: 'aurora', particle: 'wave', player: 'default' };

  function $(id) { return document.getElementById(id); }

  // 与 app.js store 等价的 localStorage 读写 (键 gt_xxx + JSON), 不依赖闭包
  function storeGet(k, d) {
    try { var v = localStorage.getItem('gt_' + k); return v === null ? d : JSON.parse(v); }
    catch (e) { return d; }
  }
  function storeSet(k, v) {
    try {
      localStorage.setItem('gt_' + k, JSON.stringify(v));
      // A2 2026-12-29: DIY 改动后通知 settings-sync 防抖上云
      if (window.GT && GT.SettingsSync && typeof GT.SettingsSync.notifyChange === 'function') {
        try { GT.SettingsSync.notifyChange(); } catch (e) {}
      }
    } catch (e) {}
  }

  // 同步面板选中态到当前实际值
  function syncActive() {
    try {
      var html = document.documentElement;
      var curTheme = html.getAttribute('data-theme') || 'dark';
      var curSkin = html.getAttribute('data-skin') || 'aurora';
      var curParticle = storeGet('bgPreset', 'wave');
      var curPlayer = storeGet('playerStyle', 'default');

      markGroup('diyThemeGroup', 'data-diy-theme', curTheme);
      markGroup('diySkinGrid', 'data-diy-skin', curSkin);
      markGroup('diyParticleGroup', 'data-diy-particle', curParticle);
      markGroup('diyPlayerGroup', 'data-diy-player', curPlayer);
      // A3 频谱选中态
      var curSpectrum = (window.GT && GT.Spectrum && GT.Spectrum.isOn()) ? 'on' : 'off';
      markGroup('diySpectrumGroup', 'data-diy-spectrum', curSpectrum);
    } catch (e) {}
  }

  function markGroup(groupId, attr, value) {
    var g = $(groupId);
    if (!g) return;
    g.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute(attr) === value);
    });
  }

  // 主题切换: 调用 app.js 完整 applyTheme(它写 gt_theme_v2, 与启动读取键对齐)
  function applyTheme(theme) {
    try {
      if (window.GT && GT.App && typeof GT.App.applyTheme === 'function') {
        GT.App.applyTheme(theme);
      } else {
        // 兜底: app.js 未就绪时直接写属性 + 正确键
        document.documentElement.setAttribute('data-theme', theme);
        try { localStorage.setItem('gt_theme_v2', JSON.stringify(theme)); } catch (e) {}
      }
      if (window.GT && GT.SettingsSync && typeof GT.SettingsSync.notifyChange === 'function') {
        try { GT.SettingsSync.notifyChange(); } catch (e) {}
      }
    } catch (e) {}
  }

  // 皮肤切换: 调用 app.js 完整 setSkin(含粒子配色联动 + store 持久化 + 选中态同步)
  function applySkin(skin) {
    try {
      if (window.GT && GT.App && typeof GT.App.setSkin === 'function') {
        GT.App.setSkin(skin, true);
      } else {
        // 兜底
        document.documentElement.setAttribute('data-skin', skin);
        storeSet('skin', skin);
      }
      if (window.GT && GT.SettingsSync && typeof GT.SettingsSync.notifyChange === 'function') {
        try { GT.SettingsSync.notifyChange(); } catch (e) {}
      }
    } catch (e) {}
  }

  // 粒子预设: 持久化 + 复用 GT.Particles.setParams (若存在) + 同步「我的」页下拉
  function applyParticle(name) {
    try {
      storeSet('bgPreset', name);
      if (window.GT && GT.Particles && GT.Particles.setParams) {
        var p = GT.Particles.PRESETS && GT.Particles.PRESETS[name];
        if (p) GT.Particles.setParams(p, true);
      }
      var sel = $('bgPresetSelect');
      if (sel) { sel.value = name; }
    } catch (e) {}
  }

  // 播放条样式: 持久化 + body data-player-style
  function applyPlayer(style) {
    try {
      storeSet('playerStyle', style);
      document.body.setAttribute('data-player-style', style);
    } catch (e) {}
  }

  function bind() {
    var panel = $('diyPanel');
    if (!panel) return;
    var openBtn = $('diyCenterBtn');
    var closeBtn = $('diyClose');
    // Code-B 2026-12-30 P2-D6: 轻量遮罩 + Esc 退出路径 (只加交互层, 不改美术 DIY 视觉规则; z 低于面板 130, 播放条 150 不受影响)
    var backdrop = $('diyBackdrop');

    function open() { syncActive(); if (backdrop) backdrop.hidden = false; panel.hidden = false; }
    function close() { panel.hidden = true; if (backdrop) backdrop.hidden = true; }

    if (openBtn) openBtn.addEventListener('click', open);
    // A1 桌面顶栏入口(同一面板, 移动端隐藏)
    var topBtn = $('diyTopbarBtn');
    if (topBtn) topBtn.addEventListener('click', open);
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (backdrop) backdrop.addEventListener('click', close);
    panel.addEventListener('click', function (e) { if (e.target === panel) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panel && !panel.hidden) { e.preventDefault(); close(); }
    });

    // 四组单选: 实时预览即时生效
    bindGroup('diyThemeGroup', 'data-diy-theme', function (v) { applyTheme(v); });
    bindGroup('diySkinGrid', 'data-diy-skin', function (v) { applySkin(v); });
    bindGroup('diyParticleGroup', 'data-diy-particle', function (v) { applyParticle(v); });
    bindGroup('diyPlayerGroup', 'data-diy-player', function (v) { applyPlayer(v); });
    // A3 频谱: 开/关 -> GT.Spectrum.toggle
    bindGroup('diySpectrumGroup', 'data-diy-spectrum', function (v) {
      if (window.GT && GT.Spectrum) GT.Spectrum.toggle(v === 'on');
    });

    // 恢复默认
    var reset = $('diyReset');
    if (reset) reset.addEventListener('click', function () {
      applyTheme(DEFAULTS.theme);
      applySkin(DEFAULTS.skin);
      applyParticle(DEFAULTS.particle);
      applyPlayer(DEFAULTS.player);
      if (window.GT && GT.Spectrum) GT.Spectrum.toggle(false);
      syncActive();
    });
  }

  function bindGroup(groupId, attr, onChange) {
    var g = $(groupId);
    if (!g) return;
    // Code-B 2026-12-30: 事件委托 —— 皮肤格由 app.js SKINS 同源动态生成, 逐按钮绑定会漏新卡 (修 D6 清单漂移的配套)
    g.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[' + attr + ']') : null;
      if (!b || !g.contains(b)) return;
      var v = b.getAttribute(attr);
      g.querySelectorAll('button').forEach(function (x) { x.classList.remove('is-active'); });
      b.classList.add('is-active');
      onChange(v);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
