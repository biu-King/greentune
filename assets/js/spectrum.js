/* ============================================================
 * GreenTune · A3 2026-12-29 频谱可视化
 * 复用 GT.FX.ensureAudio() 全站唯一 AnalyserNode (零新增依赖/零新增音源),
 * canvas 轻量自绘频谱条, 紧贴播放条上方。
 * 开关持久化 gt_spectrum; 低端机(deviceMemory<=4 或 prefers-reduced-motion)默认关。
 * 帧率目标 >=55fps (RAF 节流 + 隔帧 + 窄 bins)。
 * ============================================================ */
(function () {
  'use strict';

  var KEY = 'gt_spectrum';
  var DEFAULT_ON = !(isLowEnd() && (deviceMem() <= 4)) && !prefersReduced();

  function deviceMem() {
    var m = navigator.deviceMemory;
    return typeof m === 'number' ? m : 8; // 未声明按 8 处理(不默认关)
  }
  function isLowEnd() { return deviceMem() <= 4; }
  function prefersReduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function storedState() {
    try {
      var v = localStorage.getItem(KEY);
      if (v === null) return DEFAULT_ON;
      return v === 'true';
    } catch (e) { return DEFAULT_ON; }
  }
  function saveState(on) {
    try { localStorage.setItem(KEY, on ? 'true' : 'false'); } catch (e) {}
  }

  var canvas = null, ctx2d = null, rafId = null, frame = 0;

  function ensureCanvas() {
    if (canvas) return canvas;
    canvas = document.createElement('canvas');
    canvas.id = 'spectrumCanvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'display:block;width:100%;height:36px;';
    var player = document.getElementById('player');
    if (player && player.parentNode) {
      player.parentNode.insertBefore(canvas, player);
    }
    ctx2d = canvas.getContext('2d');
    return canvas;
  }

  function resize() {
    if (!canvas) return;
    var w = canvas.clientWidth || 320;
    var h = canvas.clientHeight || 36;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (ctx2d) ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function loop() {
    rafId = requestAnimationFrame(loop);
    frame++;
    if (frame % 2 === 1) return; // 隔帧绘制, 目标 ~30fps 渲染但 analyser 每帧读
    var fx = window.GT && window.GT.FX;
    if (!fx || !fx.ensureAudio) { clear(); return; }
    var a = fx.ensureAudio();
    if (!a || !a.analyser) { clear(); return; }
    a.analyser.getByteFrequencyData(a.data);
    if (!ctx2d) return;
    var w = canvas.clientWidth, h = canvas.clientHeight;
    ctx2d.clearRect(0, 0, w, h);
    var bins = 48; // 窄 bins, 省绘制
    var bw = w / bins;
    for (var i = 0; i < bins; i++) {
      var idx = Math.floor((i / bins) * a.data.length);
      var v = a.data[idx] / 255;
      var bh = Math.max(2, v * (h - 4));
      var hue = 190 + (i / bins) * 60; // 青->紫
      ctx2d.fillStyle = 'hsla(' + hue + ',80%,60%,' + (0.35 + v * 0.6) + ')';
      ctx2d.fillRect(i * bw + 1, h - bh, bw - 2, bh);
    }
  }

  function clear() {
    if (ctx2d && canvas) ctx2d.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  }

  function start() {
    if (rafId) return;
    ensureCanvas();
    resize();
    window.addEventListener('resize', resize);
    loop();
  }
  function stop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (canvas) { canvas.style.display = 'none'; }
  }
  function show() {
    if (canvas) canvas.style.display = 'block';
    resize();
    loop();
  }

  // 对外: 开关切换(由 DIY 面板调用)
  window.GT = window.GT || {};
  window.GT.Spectrum = {
    toggle: function (on) {
      saveState(on);
      if (on) {
        if (canvas) canvas.style.display = 'block';
        show();
      } else {
        stop();
      }
    },
    isOn: storedState,
    init: function () {
      if (storedState()) start();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { window.GT.Spectrum.init(); });
  } else {
    window.GT.Spectrum.init();
  }
})();
