/* ============================================================
 * GreenTune · A5 2026-12-29 黑胶 360 拖拽旋转
 * 沉浸页 #immDisc 唱片: 指针拖拽旋转 + 松手惯性 + 缓动归位。
 * - 与播放条滑动切歌(swipe-gesture.js 作用于 #nowCover)分区明确:
 *   本模块只挂 #immDisc, swipe 只挂 #nowCover, 互不冲突。
 * - reduced-motion 下禁用拖拽, 保留静态旋转。
 * ============================================================ */
(function () {
  'use strict';

  function prefersReduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function init() {
    var disc = document.getElementById('immDisc');
    if (!disc) return;
    if (prefersReduced()) return; // 低端/减动效: 禁用拖拽

    var angle = 0;          // 当前旋转角
    var vel = 0;            // 角速度 (度/帧)
    var dragging = false;
    var lastAngle = 0;
    var rafId = null;
    var center = { x: 0, y: 0 };

    function updateCenter() {
      var r = disc.getBoundingClientRect();
      center.x = r.left + r.width / 2;
      center.y = r.top + r.height / 2;
    }

    function pointerAngle(e) {
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - center.x;
      var y = (e.touches ? e.touches[0].clientY : e.clientY) - center.y;
      return Math.atan2(y, x) * 180 / Math.PI;
    }

    function apply() {
      disc.style.transform = 'rotate(' + angle + 'deg)';
    }

    function onDown(e) {
      // 仅唱片本身(非唱臂/进度条)响应
      if (e.target.closest('.tonearm') || e.target.closest('.immersive__progress')) return;
      dragging = true;
      updateCenter();
      lastAngle = pointerAngle(e);
      vel = 0;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      // 暂停既有自转 animation (player-concept.css 的 !important 自转), 让位拖拽
      disc.classList.add('is-dragging');
      e.preventDefault();
    }

    function onMove(e) {
      if (!dragging) return;
      var a = pointerAngle(e);
      var delta = a - lastAngle;
      // 跨 ±180 度修正
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      angle += delta;
      vel = delta;            // 记录角速度供惯性
      lastAngle = a;
      apply();
    }

    function onUp() {
      if (!dragging) return;
      dragging = false;
      // 松手惯性 + 缓动归位
      inertia();
    }

    function inertia() {
      if (dragging) return;
      // 惯性衰减
      vel *= 0.95;
      angle += vel;
      // 缓动归位到最近的整圈(每 360 度)
      var mod = angle % 360;
      if (Math.abs(vel) < 0.3 && Math.abs(mod) > 0.5) {
        // 接近静止: 缓动到最近 360 倍数
        angle += (Math.round(angle / 360) * 360 - angle) * 0.12;
      }
      apply();
      if (Math.abs(vel) > 0.3 || Math.abs(angle % 360) > 0.5) {
        rafId = requestAnimationFrame(inertia);
      } else {
        angle = Math.round(angle / 360) * 360; // 精确归位
        apply();
        rafId = null;
        disc.classList.remove('is-dragging'); // 惯性结束, 恢复既有自转
      }
    }

    disc.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    disc.addEventListener('touchstart', onDown, { passive: false });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
