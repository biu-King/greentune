/* 视觉特效引擎 v2
 * - 粒子星野: 三层深度 + 星座连线 + 鼠标视差/引力 + 音频能量驱动(节拍脉冲、流速、亮度)
 * - 漂浮音符: 播放时从播放栏向上漂浮, 暂停时低频漂浮
 * - 滚动渐显 + 点击涟漪
 * 尊重 prefers-reduced-motion；页面隐藏时自动暂停动画循环；无音频分析时降级为合成脉冲。
 */
(function () {
  'use strict';

  var reduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 音频能量采集（全站共享单例） ---------- */
  var audio = { ctx: null, analyser: null, data: null, energy: 0, bass: 0, playing: false, failed: false };

  // 首次调用时创建 AudioContext + MediaElementSource + AnalyserNode, 之后缓存复用。
  // fx.js 星野 / app.js 频谱条 / stage.js 舞台引擎共用, 避免重复 createMediaElementSource 抛错。
  // 返回 { ctx, analyser, data }; 无法创建(或跨域音频不可分析)时返回 null 并自动降级。
  function ensureAudio() {
    if (audio.analyser) return { ctx: audio.ctx, analyser: audio.analyser, data: audio.data };
    if (audio.failed) return null;
    var P = window.GT && window.GT.Player;
    if (!P || !P.ws || !P.ws.getMediaElement) return null;
    var me = null;
    try { me = P.ws.getMediaElement(); } catch (e) { me = null; }
    if (!me) return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { audio.failed = true; return null; }
    try {
      var ctx = audio.ctx || (audio.ctx = new AC());
      var src = ctx.createMediaElementSource(me);
      var an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.82;
      src.connect(an);
      an.connect(ctx.destination);
      audio.analyser = an;
      audio.data = new Uint8Array(an.frequencyBinCount);
      return { ctx: ctx, analyser: an, data: audio.data };
    } catch (e) {
      audio.failed = true;
      return null;
    }
  }

  var hooked = false;
  function hookAudio() {
    var P = window.GT && window.GT.Player;
    if (P && P.on && !hooked) {
      hooked = true;
      P.on('state', function (s) {
        audio.playing = (s === 'playing');
        if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(function () {});
      });
      P.on('track', function () { audio.playing = false; ensureAudio(); });
    }
    ensureAudio();
  }

  function sampleAudio(t) {
    if (!audio.analyser && !audio.failed) ensureAudio();
    if (audio.analyser && audio.data) {
      audio.analyser.getByteFrequencyData(audio.data);
      var n = audio.data.length, sum = 0, bassSum = 0, bn = Math.max(4, Math.floor(n * 0.18));
      for (var i = 0; i < n; i++) sum += audio.data[i];
      for (var j = 0; j < bn; j++) bassSum += audio.data[j];
      var e = sum / (n * 255), b = bassSum / (bn * 255);
      audio.energy += (e - audio.energy) * 0.25;
      audio.bass += (b - audio.bass) * 0.35;
      return;
    }
    // 降级: 播放时用合成节拍(1.9Hz 心跳感), 暂停时归零
    if (audio.playing) {
      var beat = Math.pow(Math.max(0, Math.sin(t / 1000 * Math.PI * 1.9)), 6);
      audio.energy += (0.22 + beat * 0.5 - audio.energy) * 0.2;
      audio.bass += (beat - audio.bass) * 0.3;
    } else {
      audio.energy *= 0.94; audio.bass *= 0.9;
    }
  }

  /* ---------- 粒子星野 ---------- */
  var cv = document.getElementById('fxCanvas');
  var running = false;
  var mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: false };
  var ripples = [];

  function startParticles() {
    if (!cv || reduced || running) return;
    running = true;
    var ctx = cv.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = 0, H = 0, parts = [], lastBeat = 0, lastT = 0;

    function resize() {
      W = cv.clientWidth || window.innerWidth;
      H = cv.clientHeight || window.innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
    }

    function build() {
      parts = [];
      var N = Math.min(130, Math.max(46, Math.floor(W * H / 18000)));
      for (var i = 0; i < N; i++) {
        var z = Math.random();
        parts.push({
          x: Math.random() * W, y: Math.random() * H,
          z: z,
          r: 0.4 + z * 1.9,
          vx: (Math.random() - 0.5) * (0.08 + z * 0.22),
          vy: -(0.03 + z * 0.26),
          tw: Math.random() * Math.PI * 2,
          tws: 0.6 + Math.random() * 1.6,
          hue: Math.random() < 0.7 ? 152 : (Math.random() < 0.5 ? 190 : 262),
          px: 0, py: 0
        });
      }
    }

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', function (e) {
      mouse.tx = e.clientX; mouse.ty = e.clientY; mouse.active = true;
    }, { passive: true });
    window.addEventListener('pointerleave', function () { mouse.active = false; mouse.tx = mouse.ty = -9999; });
    window.addEventListener('pointerdown', function (e) {
      if (reduced) return;
      ripples.push({ x: e.clientX, y: e.clientY, r: 0, a: 0.55 });
    }, { passive: true });

    var visible = true;
    document.addEventListener('visibilitychange', function () {
      visible = !document.hidden;
      if (visible) { lastT = 0; requestAnimationFrame(tick); }
    });

    function tick(t) {
      if (!visible) return;
      var dt = lastT ? Math.min(50, t - lastT) : 16;
      lastT = t;
      sampleAudio(t);

      // 平滑鼠标
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;

      ctx.clearRect(0, 0, W, H);

      var energy = audio.energy, bass = audio.bass;
      var flow = 1 + energy * 2.2;

      // 节拍脉冲: 低音能量跳变时生成扩散环
      if (bass > 0.55 && t - lastBeat > 420) {
        lastBeat = t;
        ripples.push({ x: W * 0.5, y: H * 0.78, r: 10, a: 0.28 + bass * 0.25, soft: true });
      }

      // 粒子位置与连线
      var i, p, q;
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.x += p.vx * flow;
        p.y += p.vy * flow;
        // 鼠标引力(视差): 近处粒子被轻微吸引
        if (mouse.active) {
          var dx = mouse.x - p.x, dy = mouse.y - p.y;
          var d2 = dx * dx + dy * dy;
          if (d2 < 26000) {
            var f = (1 - d2 / 26000) * (0.6 + p.z) * 0.035 * flow;
            p.x += dx * f; p.y += dy * f;
          }
        }
        if (p.y < -12) { p.y = H + 12; p.x = Math.random() * W; }
        if (p.x < -12) p.x = W + 12;
        if (p.x > W + 12) p.x = -12;
        p.px = p.x + (mouse.x - W / 2) * -0.012 * p.z;
        p.py = p.y + (mouse.y - H / 2) * -0.012 * p.z;
      }

      // 星座连线(只连中近景粒子, 控制开销)
      ctx.lineWidth = 0.6;
      var maxD = 118 + energy * 40;
      var step = parts.length > 90 ? 2 : 1;
      for (i = 0; i < parts.length; i += step) {
        p = parts[i];
        if (p.z < 0.35) continue;
        for (var j = i + step; j < parts.length; j += step) {
          q = parts[j];
          if (q.z < 0.35) continue;
          var ddx = p.px - q.px, ddy = p.py - q.py;
          var dd = ddx * ddx + ddy * ddy;
          if (dd < maxD * maxD) {
            var alpha = (1 - Math.sqrt(dd) / maxD) * (0.1 + energy * 0.16) * Math.min(p.z, q.z);
            ctx.strokeStyle = 'hsla(' + p.hue + ',80%,70%,' + alpha.toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(p.px, p.py);
            ctx.lineTo(q.px, q.py);
            ctx.stroke();
          }
        }
      }

      // 粒子本体
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        var a = 0.18 + 0.45 * Math.abs(Math.sin(t / (1400 / p.tws) + p.tw)) + energy * 0.35;
        var r = p.r * (1 + bass * 0.9 * p.z);
        ctx.beginPath();
        ctx.fillStyle = 'hsla(' + p.hue + ',75%,' + (62 + energy * 12) + '%,' + Math.min(1, a).toFixed(3) + ')';
        ctx.arc(p.px, p.py, r, 0, 6.2832);
        ctx.fill();
        if (p.z > 0.8) {
          ctx.beginPath();
          ctx.fillStyle = 'hsla(' + p.hue + ',90%,80%,' + (0.05 + energy * 0.12).toFixed(3) + ')';
          ctx.arc(p.px, p.py, r * 4, 0, 6.2832);
          ctx.fill();
        }
      }

      // 涟漪 / 节拍环
      for (i = ripples.length - 1; i >= 0; i--) {
        var rp = ripples[i];
        rp.r += (rp.soft ? 3.4 : 5.5) * (dt / 16) * (1 + energy);
        rp.a *= 0.955;
        if (rp.a < 0.01 || rp.r > Math.max(W, H) * 0.9) { ripples.splice(i, 1); continue; }
        ctx.beginPath();
        ctx.strokeStyle = rp.soft
          ? 'hsla(152,85%,62%,' + rp.a.toFixed(3) + ')'
          : 'hsla(190,90%,70%,' + rp.a.toFixed(3) + ')';
        ctx.lineWidth = rp.soft ? 1.4 : 1;
        ctx.arc(rp.x, rp.y, rp.r, 0, 6.2832);
        ctx.stroke();
      }

      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- 漂浮音符 ---------- */
  var GLYPHS = ['♪', '♫', '♬', '✧', '♩', '❝', '✦'];
  var noteTimer = null;

  var FX = {
    ensureAudio: ensureAudio,
    spawnNote: function (container) {
      if (reduced || !container) return;
      var el = document.createElement('span');
      el.className = 'note-glyph';
      el.textContent = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      el.style.left = (6 + Math.random() * 88) + '%';
      el.style.fontSize = (12 + Math.random() * 16) + 'px';
      var dur = 2.4 + Math.random() * 2.4;
      el.style.animationDuration = dur + 's';
      el.style.setProperty('--drift', (Math.random() * 110 - 55) + 'px');
      el.style.opacity = (0.45 + Math.random() * 0.5).toFixed(2);
      el.style.color = Math.random() < 0.5 ? 'var(--accent, #31c27c)' : 'var(--accent-2, #38e1ff)';
      container.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.remove(); }, dur * 1000 + 120);
    },
    startNotes: function (containers) {
      FX.stopNotes();
      if (reduced || !containers) return;
      var tickMs = 520;
      noteTimer = setInterval(function () {
        for (var i = 0; i < containers.length; i++) {
          var c = containers[i];
          if (c && c.offsetParent !== null) {
            FX.spawnNote(c);
            // 播放中且有能量时偶尔双发
            if (audio.playing && audio.energy > 0.3 && Math.random() < 0.45) FX.spawnNote(c);
          }
        }
      }, tickMs);
    },
    stopNotes: function () {
      if (noteTimer) { clearInterval(noteTimer); noteTimer = null; }
    },
    pulse: function (x, y) {
      if (!reduced) ripples.push({ x: x || window.innerWidth / 2, y: y || window.innerHeight / 2, r: 4, a: 0.5 });
    },
    energy: function () { return { energy: audio.energy, bass: audio.bass, playing: audio.playing }; }
  };

  /* ---------- 滚动渐显 ---------- */
  var io = null;
  function initReveal() {
    if (reduced || !('IntersectionObserver' in window)) return;
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.06 });
    observeAll(document);
  }

  function observeAll(root) {
    if (!io || !root || !root.querySelectorAll) return;
    Array.prototype.forEach.call(
      root.querySelectorAll('.section, .banner, .fx-reveal:not(.is-in)'),
      function (el, idx) {
        el.classList.add('reveal');
        el.style.transitionDelay = Math.min(idx % 8, 7) * 35 + 'ms';
        io.observe(el);
      }
    );
  }

  window.GT = window.GT || {};
  window.GT.FX = FX;
  window.GT.FX.observe = observeAll;

  document.addEventListener('DOMContentLoaded', function () {
    startParticles();
    initReveal();
    setTimeout(hookAudio, 300);
  });
})();
