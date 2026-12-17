/* 视觉特效引擎：粒子星野背景 / 播放漂浮音符 / 滚动渐显
 * 尊重 prefers-reduced-motion；页面隐藏时自动暂停动画循环。
 */
(function () {
  'use strict';

  var reduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 粒子星野背景 ---------- */
  var cv = document.getElementById('fxCanvas');
  var running = false;

  function startParticles() {
    if (!cv || reduced || running) return;
    running = true;
    var ctx = cv.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = 0, H = 0, parts = [];

    function resize() {
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    var N = Math.min(90, Math.floor(W * H / 22000));
    for (var i = 0; i < N; i++) {
      parts.push({
        x: Math.random() * W, y: Math.random() * H,
        r: Math.random() * 1.7 + 0.4,
        vx: (Math.random() - 0.5) * 0.14,
        vy: -Math.random() * 0.22 - 0.04,
        tw: Math.random() * Math.PI * 2,
        hue: Math.random() < 0.72 ? 152 : 190  // 春绿 / 电青
      });
    }

    var visible = true;
    document.addEventListener('visibilitychange', function () {
      visible = !document.hidden;
      if (visible) requestAnimationFrame(tick);
    });

    function tick(t) {
      if (!visible) return;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.x += p.vx; p.y += p.vy;
        if (p.y < -6) { p.y = H + 6; p.x = Math.random() * W; }
        if (p.x < -6) p.x = W + 6;
        if (p.x > W + 6) p.x = -6;
        var a = 0.22 + 0.5 * Math.abs(Math.sin(t / 1400 + p.tw));
        ctx.beginPath();
        ctx.fillStyle = 'hsla(' + p.hue + ',70%,65%,' + a.toFixed(3) + ')';
        ctx.arc(p.x, p.y, p.r, 0, 6.2832);
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- 漂浮音符 ---------- */
  var GLYPHS = ['♪', '♫', '♬', '✧', '♩', '❝'];
  var noteTimer = null;

  var FX = {
    spawnNote: function (container) {
      if (reduced || !container) return;
      var el = document.createElement('span');
      el.className = 'note-glyph';
      el.textContent = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      el.style.left = (6 + Math.random() * 88) + '%';
      el.style.fontSize = (13 + Math.random() * 15) + 'px';
      var dur = 2.4 + Math.random() * 2.2;
      el.style.animationDuration = dur + 's';
      el.style.setProperty('--drift', (Math.random() * 90 - 45) + 'px');
      el.style.opacity = (0.5 + Math.random() * 0.45).toFixed(2);
      container.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.remove(); }, dur * 1000 + 100);
    },
    startNotes: function (containers) {
      FX.stopNotes();
      if (reduced || !containers) return;
      noteTimer = setInterval(function () {
        for (var i = 0; i < containers.length; i++) {
          var c = containers[i];
          if (c && c.offsetParent !== null) FX.spawnNote(c);
        }
      }, 700);
    },
    stopNotes: function () {
      if (noteTimer) { clearInterval(noteTimer); noteTimer = null; }
    }
  };

  /* ---------- 滚动渐显 ---------- */
  function initReveal() {
    if (reduced || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.08 });
    Array.prototype.forEach.call(
      document.querySelectorAll('.section, .banner'),
      function (el) { el.classList.add('reveal'); io.observe(el); }
    );
  }

  window.GT = window.GT || {};
  window.GT.FX = FX;

  document.addEventListener('DOMContentLoaded', function () {
    startParticles();
    initReveal();
  });
})();
