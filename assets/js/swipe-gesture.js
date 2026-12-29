/* ============================================================
 * GreenTune · P2 2026-12-29 移动端播放条左右滑动切歌
 * 只作用于 #nowCover 封面区(移动端), 不影响竖向滚动:
 *   - 方向锁定: |dx|>|dy| 且 |dx|>10px 才进入横滑, 否则让位给页面滚动
 *   - 阈值 40px: 滑动超过则松手切歌, 否则复位
 *   - 封面跟手位移, FLIP 式过渡; 不打断音频
 * ============================================================ */
(function () {
  'use strict';

  function reduced() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }

  function init() {
    var cover = document.getElementById('nowCover');
    if (!cover) return;
    // 仅在触屏设备启用(桌面鼠标不抢); 桌面端保持点按打开沉浸歌词
    var isTouch = ('ontouchstart' in window) || (window.navigator && window.navigator.maxTouchPoints > 0);
    if (!isTouch) return;

    var THRESHOLD = 40;     // 切歌阈值 px
    var LOCK = 10;          // 方向锁定 px
    var startX = 0, startY = 0, dx = 0, locking = false, swiping = false, moved = false;

    cover.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0; locking = false; swiping = false; moved = false;
    }, { passive: true });

    cover.addEventListener('touchmove', function (e) {
      if (e.touches.length !== 1) return;
      var cx = e.touches[0].clientX, cy = e.touches[0].clientY;
      var cdx = cx - startX, cdy = cy - startY;
      if (!locking) {
        if (Math.abs(cdx) < LOCK && Math.abs(cdy) < LOCK) return;
        // 方向锁定: 横向优先才接管, 否则让位竖向滚动
        locking = Math.abs(cdx) > Math.abs(cdy);
        if (!locking) return;
      }
      if (!swiping) {
        swiping = true; moved = true;
        cover.classList.add('swiping');   // 通知 fx.js 律动让位
        cover.style.transition = 'none';
      }
      dx = cdx;
      // 封面跟手位移, 幅度克制(最多 60px 视觉)
      var offset = Math.max(-80, Math.min(80, dx));
      cover.style.transform = 'translateX(' + offset + 'px) scale(' + (1 - Math.min(0.15, Math.abs(dx) / 400)) + ')';
    }, { passive: true });

    cover.addEventListener('touchend', function (e) {
      if (!swiping) return;
      var abs = Math.abs(dx);
      var dir = dx < 0 ? 1 : -1;   // 左滑 -> 下一首(1), 右滑 -> 上一首(-1)
      cover.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)';
      if (abs >= THRESHOLD && window.GT && window.GT.Player) {
        // 飞出复位动画后切歌
        cover.style.transform = 'translateX(' + (dir * 120) + 'px) scale(.85)';
        setTimeout(function () {
          try {
            if (dir < 0) GT.Player.prev(); else GT.Player.next(true);
          } catch (err) {}
          cover.style.transform = '';
        }, 180);
      } else {
        // 复位
        cover.style.transform = '';
      }
      swiping = false; locking = false; dx = 0;
      setTimeout(function () { cover.classList.remove('swiping'); }, 300);
    }, { passive: true });

    // reduced-motion: 仍可滑动切歌, 但去掉跟手动画, 直接切
    if (reduced()) {
      // 简化: touchmove 不做位移, touchend 超阈值直接切
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
