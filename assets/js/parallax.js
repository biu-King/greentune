/* ============================================================
 * GreenTune · P2 2026-12-29 首页 banner 滚动轻微视差
 * 幅度小(最多 30px), reduced-motion 下禁用; 只动 #discover 内 .banner__img
 * ============================================================ */
(function () {
  'use strict';

  function reduced() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }

  function init() {
    if (reduced()) return;                       // reduced-motion 完全禁用
    var banner = document.getElementById('discover');
    if (!banner) return;
    var img = banner.querySelector('.banner__img, .slide__img, .banner__art');
    if (!img) {
      // 兜底: 取 banner 内第一张背景图
      img = banner.querySelector('[style*="background"], img');
    }
    if (!img) return;

    var ticking = false;
    var MAX = 30;                                // 最大位移 px

    function update() {
      ticking = false;
      var rect = banner.getBoundingClientRect();
      // banner 在视口内才计算
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      // 滚动进度 0..1(banner 从进入视口到离开顶部)
      var progress = (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
      var offset = (progress - 0.5) * MAX * 2;   // -30..+30
      img.style.transform = 'translateY(' + offset.toFixed(1) + 'px) scale(1.06)';
    }

    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
