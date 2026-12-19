/* 绿音音乐 GreenTune —— 歌词 / 沉浸模式 科幻舞台可视化引擎
 * 暴露 window.GT.Stage: sync() / setTrack(track) / setPlaying(bool) / burst()
 * 音频来源: GT.FX.ensureAudio() 提供的共享 AudioContext + AnalyserNode（缺失时用合成节拍降级）
 * 性能: delta-time 驱动、DPR<=2、页面隐藏 / 面板关闭 / 沉浸关闭时自动停 RAF
 * 无障碍: prefers-reduced-motion 时只画静态渐变
 */
(function () {
  'use strict';

  var GT = window.GT = window.GT || {};
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var lightweight = true;  // ⚠️ 轻量模式（限制粒子数/关 shadowBlur/只画粒子）— 解决卡帧+眼花缭乱
  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function mix3(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
  function rgba(c, a) {
    if (a <= 0) return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',0)';
    if (a > 1) a = 1;
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a.toFixed(3) + ')';
  }
  /** HSL → RGB数组 [r,g,b] 0-255 */
  function hslToRgb(h, s, l) {
    h = ((h % 1) + 1) % 1; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
    var r, g, b;
    if (s === 0) { r = g = b = l; }
    else {
      var hue2rgb = function(p, q, t) {
        if (t < 0) t += 1; if (t > 1) t -= 1;
        if (t < 1/6) return p + (q - p) * 6 * t;
        if (t < 1/2) return q;
        if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
        return p;
      };
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      var p = 2 * l - q;
      r = hue2rgb(p, q, h + 1/3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1/3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  /* ============ 音乐风格预设 ============ */

  var DARK_BG = [7, 11, 24];

  var PRESETS = {
    pop: {
      key: 'pop', name: '极光流行',
      colors: { primary: [70, 146, 255], secondary: [56, 225, 255], accent: [160, 107, 255] },
      lightBg: [236, 244, 255],
      weights: { pop: 1, club: 0, rock: 0, rap: 0, chill: 0 },
      bassGain: 1, density: 1, dropPower: 1
    },
    club: {
      key: 'club', name: '电音俱乐部',
      colors: { primary: [0, 229, 255], secondary: [168, 85, 255], accent: [86, 128, 255] },
      lightBg: [228, 240, 255],
      weights: { pop: 0, club: 1, rock: 0, rap: 0, chill: 0 },
      bassGain: 1.15, density: 1.15, dropPower: 1.25
    },
    rock: {
      key: 'rock', name: '摇滚电闪',
      colors: { primary: [255, 112, 64], secondary: [255, 70, 92], accent: [255, 176, 70] },
      lightBg: [255, 240, 234],
      weights: { pop: 0, club: 0, rock: 1, rap: 0, chill: 0 },
      bassGain: 1.05, density: 0.85, dropPower: 1.1
    },
    rap: {
      key: 'rap', name: '说唱脉冲',
      colors: { primary: [72, 150, 255], secondary: [255, 196, 64], accent: [150, 110, 255] },
      lightBg: [236, 242, 252],
      weights: { pop: 0, club: 0, rock: 0, rap: 1, chill: 0 },
      bassGain: 1.1, density: 0.75, dropPower: 0.95
    },
    chill: {
      key: 'chill', name: '舒缓萤火',
      colors: { primary: [108, 178, 255], secondary: [104, 228, 196], accent: [255, 222, 130] },
      lightBg: [240, 248, 255],
      weights: { pop: 0, club: 0, rock: 0, rap: 0, chill: 1 },
      bassGain: 0.5, density: 0.9, dropPower: 0.6
    }
  };

  function detectPreset(track) {
    if (!track) return 'pop';
    var s = [track.genre, track.title, track.album].filter(Boolean).join(' ').toLowerCase();
    if (/electro|electronic|edm|house|techno|trance|dubstep|synth|dance|club|dj|电子|电音|舞曲|蹦迪|派对/.test(s)) return 'club';
    if (/rock|metal|punk|grunge|摇滚|金属|朋克/.test(s)) return 'rock';
    if (/rap|hip[\s-]?hop|trap|drill|说唱|嘻哈|饶舌/.test(s)) return 'rap';
    if (/folk|acoustic|piano|classical|ambient|chill|lofi|lo-fi|instrumental|ballad|轻音乐|民谣|钢琴|古风|原声|古典|纯音乐|治愈|助眠/.test(s)) return 'chill';
    return 'pop';
  }

  var target = PRESETS.pop;
  var pal = {
    primary: PRESETS.pop.colors.primary.slice(),
    secondary: PRESETS.pop.colors.secondary.slice(),
    accent: PRESETS.pop.colors.accent.slice(),
    lightBg: PRESETS.pop.lightBg.slice()
  };
  var weights = { pop: 1, club: 0, rock: 0, rap: 0, chill: 0 };
  var bassGain = 1, density = 1, dropPower = 1;
  var trackTitle = '';

  /* ============ 全局音频 / 节拍状态 ============ */

  var playing = false;
  var bass = 0, mid = 0, high = 0, energy = 0, bassAvg = 0, energyAvg = 0;
  var hype = 0, highSince = 0, lastDrop = 0, silentFrames = 0;
  var spec = new Float32Array(64);
  var mx = 0.5, my = 0.5, smx = 0.5, smy = 0.5;
  var lastBeatMs = 0, beatEnergy = 0, beatHueShift = 0;

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  /* ============ 舞台表面（歌词面板 / 沉浸模式） ============ */

  function Surface(canvas, container, kind) {
    this.canvas = canvas;
    this.container = container;
    this.kind = kind;              // 'lyric' | 'imm'
    this.ctx = canvas.getContext('2d');
    this.w = 0; this.h = 0; this.dpr = 1;
    this.active = false;
    this.lightMix = kind === 'lyric' ? 1 : 0;   // 0=深色霓虹, 1=浅色亮底
    this.t = 0;
    this.dropTimer = 0;
    this.parts = [];
    this.bursts = [];
    this.shocks = [];
    this.bolts = [];
    this.px = new Float32Array(40);
    this.py = new Float32Array(40);
  }

  Surface.prototype.build = function () {
    var small = this.kind === 'lyric';
    var area = this.w * this.h;
    // ⚠️ 轻量模式: 粒子数减半（解决卡帧 + 眼花缭乱）
    var maxN = lightweight ? (small ? 50 : 70) : (small ? 70 : 140);
    var minN = lightweight ? (small ? 18 : 28) : (small ? 22 : 22);
    var n = clamp(Math.round(area / (small ? (lightweight ? 7800 : 5200) : (lightweight ? 17000 : 8600))), minN, maxN);
    var arr = [];
    for (var i = 0; i < n; i++) {
      var z = 0.25 + Math.random() * 0.75;
      arr.push({
        x: Math.random(), y: Math.random(), z: z,
        vx: (Math.random() - 0.5) * 0.036 * (0.5 + z),
        vy: -(0.006 + Math.random() * 0.034) * (0.4 + z),
        r: (0.5 + Math.random() * 1.5) * (0.6 + z) * (small ? 0.85 : 1.15),
        tw: Math.random() * TAU,
        twS: 0.5 + Math.random() * 1.7,
        c: (Math.random() * 3) | 0,
        fire: Math.random() < 0.34
      });
    }
    this.parts = arr;
  };

  Surface.prototype.resize = function () {
    var cv = this.canvas;
    var w = cv.clientWidth || 0, h = cv.clientHeight || 0;
    if (!w || !h) { return false; }
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h; this.dpr = dpr;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.parts.length) this.build();
    return true;
  };

  var surfaces = [];

  function initSurfaces() {
    if (surfaces.length) return;
    var pc = document.getElementById('stageCanvas');
    var pp = document.getElementById('lyricPanel');
    if (pc && pp) surfaces.push(new Surface(pc, pp, 'lyric'));
    var ic = document.getElementById('immStageCanvas');
    var im = document.getElementById('immersive');
    if (ic && im) surfaces.push(new Surface(ic, im, 'imm'));
    if (!surfaces.length) return;
    for (var i = 0; i < surfaces.length; i++) {
      var s = surfaces[i];
      s.container.style.setProperty('--stage-glow',
        'rgba(' + target.colors.primary[0] + ',' + target.colors.primary[1] + ',' + target.colors.primary[2] + ',.55)');
      s.resize();
    }
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
  }

  function onResize() {
    for (var i = 0; i < surfaces.length; i++) {
      var s = surfaces[i];
      if (!s.active) continue;
      s.resize();
      if (reduced) drawStatic(s);
    }
  }

  function onPointer(e) {
    var iw = window.innerWidth || 1, ih = window.innerHeight || 1;
    mx = clamp(e.clientX / iw, 0, 1);
    my = clamp(e.clientY / ih, 0, 1);
  }

  function onVisibility() {
    if (document.hidden) { stopLoop(); return; }
    lastT = 0;
    sync();
  }

  /* ============ 节拍 / Drop / 高潮 ============ */

  function flash(s) {
    s.container.classList.add('is-drop');
    if (s.dropTimer) clearTimeout(s.dropTimer);
    s.dropTimer = setTimeout(function () {
      s.dropTimer = 0;
      s.container.classList.remove('is-drop');
    }, 460);
  }

  function spawnBolt(s, wgt) {
    if (!s.w || !s.h) return;
    var col = weights.rock >= weights.club ? pal.accent : pal.secondary;
    var x0 = s.w * (0.12 + Math.random() * 0.76);
    var x1 = clamp(x0 + (Math.random() - 0.5) * s.w * 0.5, 0, s.w);
    var segs = 7;
    var pts = [];
    for (var i = 0; i <= segs; i++) {
      var u = i / segs;
      var jx = (i === 0 || i === segs) ? 0 : (Math.random() - 0.5) * s.w * 0.09;
      pts.push([lerp(x0, x1, u) + jx, lerp(0, s.h, u)]);
    }
    s.bolts.push({ pts: pts, life: 1, col: col, w: 1 + Math.random() * 1.3 });
    if (s.bolts.length > 4) s.bolts.shift();
  }

  function dropAll(power) {
    power = power || 1;
    for (var i = 0; i < surfaces.length; i++) {
      var s = surfaces[i];
      if (!s.active || !s.w) continue;
      var m = Math.min(s.w, s.h);
      var pw = power * dropPower * (0.75 + weights.club * 0.6 + weights.rock * 0.3);
      s.shocks.push({
        r: m * 0.04, a: 0.85,
        sp: m * (0.55 + hype * 0.4) * pw,
        lw: 2.2 + hype * 2 + weights.club
      });
      if (weights.club > 0.3 || weights.pop > 0.5) {
        s.shocks.push({
          r: m * 0.02, a: 0.45,
          sp: m * (0.38 + hype * 0.3) * pw,
          lw: 1.3 + weights.club
        });
      }
      // 粒子爆发
      var bn = Math.round((12 + hype * 20) * pw * (0.7 + density * 0.5));
      var cx = s.w * 0.5, cy = s.h * (s.kind === 'lyric' ? 0.42 : 0.46);
      for (var b = 0; b < bn; b++) {
        if (s.bursts.length > 150) break;
        var ang = Math.random() * TAU;
        var sp = (0.12 + Math.random() * 0.42) * (0.8 + hype * 0.6);
        s.bursts.push({
          x: cx / s.w, y: cy / s.h,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          life: 1, r: 1 + Math.random() * 2, c: (Math.random() * 3) | 0
        });
      }
      // 电闪（摇滚红橙 / 电音青紫）
      var boltW = weights.rock * 0.9 + weights.club * 0.8;
      if (boltW > 0.25) spawnBolt(s, boltW * pw);
      flash(s);
    }
  }

  /** 轻拍触发: 每拍 6-12 颗粒子快速爆开 → 自然收拢 */
  function lightBeat(power) {
    if (!surfaces.length) return;
    for (var i = 0; i < surfaces.length; i++) {
      var s = surfaces[i];
      if (!s.active || !s.w) continue;
      var bn = 6 + Math.round(power * 8);
      var cx = s.w * (0.35 + Math.random() * 0.3);
      var cy = s.h * (s.kind === 'lyric' ? 0.38 : 0.48);
      for (var b = 0; b < bn; b++) {
        if (s.bursts.length > 200) break;
        var ang = Math.random() * TAU;
        // 轻拍 burst: 比 drop 慢 → 粒子自然收拢感
        var sp = (0.06 + Math.random() * 0.28) * (0.6 + power * 0.4);
        s.bursts.push({
          x: cx / s.w, y: cy / s.h,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          life: 0.7 + power * 0.3,
          r: 0.8 + Math.random() * 1.6,
          c: (Math.random() * 3) | 0,
          beat: true   // 标记: 渲染时快速衰减 life
        });
      }
      // 轻拍小涟漪 (不 flash)
      var m = Math.min(s.w, s.h);
      s.shocks.push({
        r: m * 0.02, a: 0.3 + power * 0.2,
        sp: m * (0.28 + power * 0.25),
        lw: 0.8,
        beat: true
      });
    }
  }

  function updateAudio(dt, ts) {
    var t = ts / 1000;
    var shared = (window.__gtAudioEngine && window.__gtAudioEngine.analyser)
      ? window.__gtAudioEngine
      : ((GT.FX && GT.FX.ensureAudio) ? GT.FX.ensureAudio() : null);
    var an = shared && shared.analyser;
    var data = shared && shared.data;
    var bassRaw = 0, midRaw = 0, highRaw = 0, energyRaw = 0, real = false;
    var n = 0;

    if (an && data) {
      an.getByteFrequencyData(data);
      n = data.length;
      var sum = 0, bs = 0, bn = 0, ms = 0, mn = 0, hs = 0, hn = 0;
      for (var i = 0; i < n; i++) {
        var v = data[i];
        sum += v;
        if (i >= 1 && i <= 6) { bs += v; bn++; }
        else if (i >= 7 && i <= 30) { ms += v; mn++; }
        else if (i >= 31 && i <= 95) { hs += v; hn++; }
      }
      bassRaw = bn ? bs / (bn * 255) : 0;
      midRaw = mn ? ms / (mn * 255) : 0;
      highRaw = hn ? hs / (hn * 255) : 0;
      energyRaw = sum / (n * 255);
      real = true;
      if (playing && energyRaw < 0.006) silentFrames++; else silentFrames = 0;
      // 有分析器但取不到能量（跨域静音等）→ 降级为合成节拍
      if (playing && silentFrames > 45) real = false;
    }

    if (real) {
      for (var k = 0; k < 64; k++) {
        var idx = Math.floor(k * n / 64 / 1.35);
        if (idx >= n) idx = n - 1;
        spec[k] += (data[idx] / 255 - spec[k]) * 0.5;
      }
    } else {
      var beat = 0, half = 0;
      if (playing) {
        var ph = t * 1.9;
        beat = Math.pow(Math.max(0, Math.sin(ph * Math.PI)), 6);
        half = 0.5 + 0.5 * Math.sin(ph * Math.PI * 0.5 - 1.2);
        bassRaw = 0.2 + beat * 0.65;
        midRaw = 0.14 + half * 0.3 + beat * 0.12;
        highRaw = 0.08 + beat * 0.34;
        energyRaw = 0.26 + beat * 0.34 + half * 0.1;
      } else {
        bassRaw = 0.05 + 0.025 * Math.sin(t * 0.7);
        midRaw = 0.035 + 0.015 * Math.sin(t * 0.5 + 1);
        highRaw = 0.025 + 0.012 * Math.sin(t * 0.6 + 2);
        energyRaw = 0.045;
      }
      for (var j = 0; j < 64; j++) {
        var f = j / 63;
        var sv = (bassRaw * Math.exp(-f * 5) * 1.1
          + midRaw * 0.9 * Math.exp(-Math.pow((f - 0.32) * 4.2, 2))
          + highRaw * 0.8 * Math.exp(-Math.pow((f - 0.7) * 4.6, 2)))
          * (0.78 + 0.22 * Math.sin(t * 5.5 + j * 0.85));
        spec[j] += (clamp(sv, 0, 1) - spec[j]) * 0.45;
      }
    }

    var kF = 1 - Math.exp(-dt * 9);
    var kS = 1 - Math.exp(-dt * 1.3);
    bass += (bassRaw - bass) * kF;
    mid += (midRaw - mid) * kF;
    high += (highRaw - high) * kF;
    energy += (energyRaw - energy) * kF;
    bassAvg += (bassRaw - bassAvg) * kS;
    energyAvg += (energyRaw - energyAvg) * kS;

    // drop 检测: 低频突增超过阈值, 且距上次 > 450ms
    if (playing && ts - lastDrop > 450 && bassRaw > 0.42 && bassRaw - bassAvg > 0.17) {
      lastDrop = ts;
      dropAll(1);
      beatHueShift += 120;  // drop 时大角度色彩跳变
    }

    // === 轻拍触发: 中低频小爆 (BPM ~120 即 500ms/拍, 300ms 安全间隔) ===
    if (playing && ts - lastBeatMs > 280 && bassRaw > 0.18 && bassRaw - bassAvg > 0.07) {
      lastBeatMs = ts;
      beatEnergy = 0.55 + bassRaw * 0.9;
      beatHueShift += 35;  // 色彩每拍缓慢循环
      lightBeat(beatEnergy);
    }

    // 持续高能 > 1.2s → 高潮强化（粒子/速度/亮度/频谱/光环平滑增大, 回落平滑恢复）
    var loud = playing && (energy > 0.42 || bassAvg > 0.48);
    if (loud) { if (!highSince) highSince = ts; }
    else if (energy < 0.3 && bassAvg < 0.36) { highSince = 0; }
    var hypeTarget = (highSince && ts - highSince > 1200) ? 1 : 0;
    hype += (hypeTarget - hype) * (1 - Math.exp(-dt * 1.7));

    // 预设配色 / 权重 / 参数平滑过渡
    var kP = 1 - Math.exp(-dt * 2.6);
    pal.primary = mix3(pal.primary, target.colors.primary, kP);
    pal.secondary = mix3(pal.secondary, target.colors.secondary, kP);
    pal.accent = mix3(pal.accent, target.colors.accent, kP);
    pal.lightBg = mix3(pal.lightBg, target.lightBg, kP);
    for (var wk in weights) {
      if (Object.prototype.hasOwnProperty.call(weights, wk)) {
        weights[wk] += ((target.weights[wk] || 0) - weights[wk]) * kP;
      }
    }
    bassGain += (target.bassGain - bassGain) * kP;
    density += (target.density - density) * kP;
    dropPower += (target.dropPower - dropPower) * kP;

    // 鼠标视差平滑
    var kM = 1 - Math.exp(-dt * 4);
    smx += (mx - smx) * kM;
    smy += (my - smy) * kM;
  }

  /* ============ 绘制 ============ */

  function drawSurface(s, dt) {
    var ctx = s.ctx;
    if (!s.w || !s.h) return;
    s.t += dt;
    var t = s.t, w = s.w, h = s.h;
    var small = s.kind === 'lyric';
    var isImm = !!(s.kind === 'imm');
    var wantLight = (small && !isDarkTheme()) ? 1 : 0;
    s.lightMix += (wantLight - s.lightMix) * (1 - Math.exp(-dt * 4));
    var light = s.lightMix;
    // ⚠️ 轻量模式标记: 歌词面板强制轻量，沉浸模式可酌情
    var isLite = lightweight || small;

    // 0) 底色（浅色歌词面板偏亮 / 深色沉浸模式深底霓虹）
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.clearRect(0, 0, w, h);
    var baseCol = mix3(DARK_BG, pal.lightBg, light);
    ctx.fillStyle = rgba(baseCol, small ? 0.94 : 0.46);
    ctx.fillRect(0, 0, w, h);

    // 1) 背景: 流动极光 (3 个大径向渐变随低频缓慢位移)
    ctx.globalCompositeOperation = light > 0.5 ? 'source-over' : 'lighter';
    var boost = 0.72 + bass * 0.55 + hype * 0.3;
    for (var i = 0; i < 3; i++) {
      var bx = w * (0.5 + Math.sin(t * (0.085 + i * 0.022) + i * 2.1) * (0.36 + bass * 0.07));
      var by = h * (0.44 + Math.cos(t * (0.07 + i * 0.018) + i * 1.3) * (0.32 + bass * 0.06));
      var br = Math.max(w, h) * (0.62 + i * 0.07) * (1 + bass * 0.1 + hype * 0.06);
      var acol = i === 0 ? pal.primary : (i === 1 ? pal.secondary : pal.accent);
      var aA = (light > 0.5 ? 0.3 : 0.2) * boost * (1 - i * 0.16);
      var grd = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      grd.addColorStop(0, rgba(acol, aA));
      grd.addColorStop(0.55, rgba(acol, aA * 0.35));
      grd.addColorStop(1, rgba(acol, 0));
      ctx.fillStyle = grd;
      ctx.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    // 说唱: 方块网格脉冲
    if (!isLite && weights.rap > 0.02) {
      var wr = weights.rap;
      var gap = Math.max(16, Math.min(w, h) / (small ? 11 : 16));
      var cols = Math.ceil(w / gap), rows = Math.ceil(h / gap);
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var bi = (r * cols + c) % 64;
          var gv = spec[(bi * 7) % 64] * 0.7 + bass * 0.5;
          var sz = gap * 0.16 * (0.5 + gv * 1.1 + hype * 0.3);
          var ga = (0.05 + gv * 0.4) * wr * (light > 0.5 ? 0.9 : 1);
          ctx.fillStyle = rgba((r + c) % 4 === 0 ? pal.secondary : pal.primary, ga);
          var gx = c * gap + gap * 0.5, gy = r * gap + gap * 0.5;
          ctx.fillRect(gx - sz / 2, gy - sz / 2, sz, sz);
        }
      }
    }

    // 2) 音频响应: 底部频谱柱（轻量模式跳过 — 只留粒子更突出+丝滑）
    var barW = isLite ? 0 : (1 - weights.club * 0.6);
    if (barW > 0.03) {
      var nBars = small ? 28 : 56;
      var bw = w / nBars;
      var maxH = h * (small ? 0.16 : 0.2) * (0.55 + energy * 0.65 + hype * 0.35) * bassGain;
      for (var bi2 = 0; bi2 < nBars; bi2++) {
        var fi = Math.min(63, Math.floor(bi2 / nBars * 64 / 1.45));
        var bv = spec[fi];
        var bh = Math.max(1.5, bv * maxH);
        var bxx = bi2 * bw + bw * 0.2, bww = Math.max(1, bw * 0.6);
        var bc = mix3(pal.primary, pal.secondary, bi2 / nBars);
        var ba = (light > 0.5 ? 0.5 : 0.58) * (0.32 + bv * 0.68) * barW;
        ctx.fillStyle = rgba(bc, ba);
        var byy = h - bh;
        if (weights.rap > 0.35 || !ctx.roundRect) {
          ctx.fillRect(bxx, byy, bww, bh);
        } else {
          ctx.beginPath();
          ctx.roundRect(bxx, byy, bww, bh, Math.min(3, bww / 2));
          ctx.fill();
        }
      }
    }

    // 电音: 环形频谱柱（轻量模式跳过）
    var hcx = w * 0.5, hcy = h * (small ? 0.42 : 0.46);
    if (!isLite && weights.club > 0.02) {
      var wc = weights.club;
      var R0 = Math.min(w, h) * (0.2 + bass * 0.025 + hype * 0.02);
      var nR = small ? 44 : 64;
      var maxLen = Math.min(w, h) * (0.15 + hype * 0.06);
      for (var ri = 0; ri < nR; ri++) {
        var ang = ri / nR * TAU - Math.PI / 2;
        var rv = spec[Math.floor(ri / nR * 64) % 64];
        var len = (Math.min(w, h) * 0.022 + rv * maxLen) * wc;
        var ca = Math.cos(ang), sa = Math.sin(ang);
        // ⚠️ 荔枝像素点: 每根频谱条 → 沿长度方向撒 3-5 个点
        var dotCount = 4;
        for (var di = 0; di < dotCount; di++) {
          var u = di / dotCount;
          var dx = hcx + ca * (R0 + len * u);
          var dy = hcy + sa * (R0 + len * u);
          ctx.globalCompositeOperation = light > 0.5 ? 'source-over' : 'lighter';
          ctx.fillStyle = rgba(ri % 2 ? pal.secondary : pal.primary,
            (0.35 + rv * 0.6) * wc * (light > 0.5 ? 0.7 : 0.9));
          ctx.beginPath();
          ctx.arc(dx, dy, 1.4, 0, TAU);
          ctx.fill();
        }
      }
    }

    // 3) 波形丝带（轻量模式跳过 — 只留粒子更突出+丝滑）
    var nRib = isLite ? 0 : (small ? 2 : 3);
    var pts = 34;
    var ribAmp = Math.min(w, h) * (small ? 0.075 : 0.07);
    var rockW = weights.rock, chillW = weights.chill;
    for (var rb = 0; rb < nRib; rb++) {
      var baseY = h * (small ? 0.3 + rb * 0.17 : 0.34 + rb * 0.13);
      var rcol = rb === 0 ? pal.secondary : (rb === 1 ? pal.primary : pal.accent);
      var amp = ribAmp * (0.5 + mid * 1.15 + energy * 0.5 + hype * 0.45)
        * (1 - chillW * 0.45) * (0.8 + rockW * 0.45) * (0.65 + bassGain * 0.35);
      var freq = (small ? 1.6 : 2.1) + rb * 0.55;
      var spd = 0.9 + rb * 0.3 + energy * 1.4 + hype * 0.5;
      var ralpha = (light > 0.5 ? 0.5 : 0.6) * (0.55 + weights.pop * 0.35 + rockW * 0.35 + chillW * 0.2);
      var jagged = rockW > 0.5;
      for (var pi = 0; pi <= pts; pi++) {
        var u = pi / pts;
        var edge = Math.sin(u * Math.PI);
        var wave = Math.sin(u * Math.PI * 2 * freq + t * spd + rb * 1.7) * 0.55
          + Math.sin(u * Math.PI * 2 * freq * 1.9 - t * spd * 0.72 + rb * 0.9) * 0.25;
        var sv = spec[Math.min(63, Math.floor(u * 63))];
        var y = baseY + wave * amp * edge + (sv - 0.28) * amp * 1.05 * edge * (0.5 + energy);
        if (jagged) {
          y += Math.sin(u * Math.PI * 2 * freq * 4.6 + t * spd * 2.2 + rb) * amp * 0.32 * edge * rockW;
        }
        s.px[pi] = u * w;
        s.py[pi] = y;
      }
      ctx.save();
      ctx.globalCompositeOperation = light > 0.5 ? 'source-over' : 'lighter';
      ctx.shadowBlur = (small ? 6 : 11) * (0.7 + hype * 0.7);
      ctx.shadowColor = rgba(rcol, 0.75);
      ctx.strokeStyle = rgba(rcol, ralpha);
      ctx.lineWidth = (small ? 1.15 : 1.55) + hype * 0.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.px[0], s.py[0]);
      if (jagged) {
        for (var pj = 1; pj <= pts; pj++) ctx.lineTo(s.px[pj], s.py[pj]);
      } else {
        for (var pk = 1; pk < pts; pk++) {
          ctx.quadraticCurveTo(s.px[pk], s.py[pk], (s.px[pk] + s.px[pk + 1]) / 2, (s.py[pk] + s.py[pk + 1]) / 2);
        }
        ctx.lineTo(s.px[pts], s.py[pts]);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4) 中心呼吸光环 — ⚠️ 改 stroke 线条 为 粒子点模式（荔枝像素感！）
    var ringN = 1 + Math.round(hype * 2 + weights.club * 1.2 + weights.pop * 0.3);
    if (isImm && bass > 0.35) ringN += Math.round(bass * 3 + hype * 2);
    var baseR = Math.min(w, h) * (small ? 0.15 : 0.16);
    for (var hk = 0; hk < ringN; hk++) {
      var breath = 1 + Math.sin(t * (1.25 + hk * 0.35) + hk * 1.5) * 0.06
        + bass * 0.2 * bassGain * (1 - hk * 0.18) + hype * 0.12;
      var hr = baseR * (1 + hk * 0.24) * breath;
      var ha = (light > 0.5 ? 0.3 : 0.42) * (1 - hk * 0.2)
        * (0.55 + energy * 0.55 + hype * 0.3) * (1 - weights.rap * 0.4);
      if (isImm) ha *= (1.4 + bass * 0.8);
      if (ha <= 0.01) continue;
      var hcol = hk % 2 ? pal.secondary : pal.primary;
      // ⚠️ 荔枝像素点模式: 沿圆环位置撒 N 个小圆点（不是 stroke 线条！）
      var pixelCount = isLite ? 24 : 48;
      var pixelR = isLite ? 1.6 : 2.2;
      for (var pk = 0; pk < pixelCount; pk++) {
        var pang = pk / pixelCount * TAU - Math.PI / 2 + t * 0.15 * (hk % 2 ? 1 : -1);
        var jitter = (Math.sin(t * 3.7 + pk) * 0.5 + 0.5) * 4 * (0.3 + energy * 0.6);
        var px = hcx + Math.cos(pang) * (hr + jitter);
        var py = hcy + Math.sin(pang) * (hr + jitter);
        ctx.globalCompositeOperation = light > 0.5 ? 'source-over' : 'lighter';
        ctx.fillStyle = rgba(hcol, ha * (0.5 + Math.sin(t * 4 + pk * 0.3) * 0.4));
        ctx.beginPath();
        ctx.arc(px, py, pixelR, 0, TAU);
        ctx.fill();
      }
    }

    // 沉浸模式专属: 中心辐射光束（bass 爆发时）
    if (isImm && bass > 0.45) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var beamN = 6 + Math.round(bass * 12);
      var beamLen = baseR * (3.5 + bass * 1.5 + hype * 0.8);
      for (var bk = 0; bk < beamN; bk++) {
        var bAng = bk / beamN * TAU + t * (0.4 + energy * 0.8);
        var bA = (0.15 + bass * 0.4) * (1 - bk / beamN * 0.6);
        var bc = bk % 2 ? pal.secondary : pal.primary;
        var g2 = ctx.createRadialGradient(hcx, hcy, baseR, hcx + Math.cos(bAng) * beamLen * 0.5, hcy + Math.sin(bAng) * beamLen * 0.5, beamLen);
        g2.addColorStop(0, rgba(bc, bA));
        g2.addColorStop(1, rgba(bc, 0));
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.moveTo(hcx, hcy);
        ctx.lineTo(hcx + Math.cos(bAng - 0.12) * beamLen, hcy + Math.sin(bAng - 0.12) * beamLen);
        ctx.lineTo(hcx + Math.cos(bAng + 0.12) * beamLen, hcy + Math.sin(bAng + 0.12) * beamLen);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 5) 冲击波 — ⚠️ 改 stroke 线条 为 粒子点模式（荔枝像素感！）
    for (var si = s.shocks.length - 1; si >= 0; si--) {
      var sh = s.shocks[si];
      sh.r += sh.sp * dt;
      sh.a -= dt * 1.45;
      if (sh.a <= 0.02 || sh.r > Math.max(w, h) * 1.3) { s.shocks.splice(si, 1); continue; }
      // ⚠️ 荔枝像素点: 沿冲击波圆环撒 36 个点向外扩散
      var shockPts = 36;
      for (var spi = 0; spi < shockPts; spi++) {
        var sAng = spi / shockPts * TAU;
        var sx = hcx + Math.cos(sAng) * sh.r;
        var sy = hcy + Math.sin(sAng) * sh.r;
        ctx.globalCompositeOperation = light > 0.5 ? 'source-over' : 'lighter';
        ctx.fillStyle = rgba(pal.secondary, sh.a * (light > 0.5 ? 0.7 : 0.9));
        ctx.beginPath();
        ctx.arc(sx, sy, 1.8 * (0.5 + sh.a), 0, TAU);
        ctx.fill();
      }
    }

    // 6) 爆发粒子 (beat 标记的粒子快速散开 → 快速收拢)
    for (var bi3 = s.bursts.length - 1; bi3 >= 0; bi3--) {
      var bp = s.bursts[bi3];
      var beatMul = bp.beat ? 1.55 : 1;  // beat 粒子更快衰减
      bp.x += bp.vx * dt; bp.y += bp.vy * dt;
      bp.vx *= (1 - dt * 1.6 * beatMul); bp.vy *= (1 - dt * 1.6 * beatMul);
      bp.life -= dt * 1.35 * beatMul;
      if (bp.life <= 0) { s.bursts.splice(bi3, 1); continue; }
      // beat 粒子用 beatHueShift 循环色彩 (蓝紫粉红)
      var bcol;
      if (bp.beat) {
        var shift = (beatHueShift + bp.c * 45) % 360;
        bcol = hslToRgb(shift / 360, 0.78, 0.62);
      } else {
        bcol = bp.c === 0 ? pal.primary : (bp.c === 1 ? pal.secondary : pal.accent);
      }
      ctx.fillStyle = rgba(bcol, Math.min(1, bp.life * (light > 0.5 ? 0.8 : 0.95)));
      ctx.beginPath();
      ctx.arc(bp.x * w, bp.y * h, bp.r * (0.5 + bp.life * 0.9), 0, TAU);
      ctx.fill();
    }

    // 7) 粒子星尘 / 萤火虫（轻量模式: 粒子数上限收紧 + 无额外发光）
    var pool = s.parts;
    // ⚠️ 轻量模式: 硬上限 drawN 到 pool.length 的 50%（解决粒子太多眼花缭乱）
    var densityCap = isLite ? 0.5 : 1;
    var drawN = Math.min(pool.length, Math.floor(pool.length * densityCap * (0.62 + energy * 0.25 + hype * 0.45)));
    var parX = (smx - 0.5) * (small ? 12 : 30);
    var parY = (smy - 0.5) * (small ? 12 : 30);
    var speedF = (0.55 + energy * 2.3 + hype * 1.5 + weights.club * 0.7 + weights.rock * 0.4) * (light > 0.5 ? 0.75 : 1);
    var pAlphaBase = (light > 0.5 ? 0.62 : 0.75) * (0.55 + energy * 0.6 + hype * 0.35);
    // 沉浸模式: 粒子围绕中心做漩涡运动（随 bass/hype 加速）
    var swirlSpeed = isImm ? (0.35 + bass * 1.2 + hype * 0.8) * (light > 0.5 ? 0.6 : 1) : 0;
    var swirlRadiusBase = Math.min(w, h) * 0.18;
    var immCx = hcx, immCy = hcy;
    for (var pi2 = 0; pi2 < pool.length; pi2++) {
      var p = pool[pi2];
      // 漩涡：只有沉浸模式 + 中等以上能量才激活
      if (swirlSpeed > 0.02) {
        var dx0 = p.x * w - immCx;
        var dy0 = p.y * h - immCy;
        var dist = Math.sqrt(dx0 * dx0 + dy0 * dy0);
        if (dist > swirlRadiusBase * 0.4) {
          // 切向速度（漩涡方向 = 逆时针）
          var tx = -dy0 / dist;
          var ty = dx0 / dist;
          var sw = swirlSpeed * (0.4 + p.z * 0.6) * dt;
          p.x += (tx * sw + p.vx * speedF * dt) / w * w * 0;  // 不直接改 x
          // 用角度方式更稳定：计算角度增量
          var ang = Math.atan2(dy0, dx0);
          var newAng = ang - sw * (0.5 + hype * 0.6);
          var nr = dist * (1 + Math.sin(t * 0.9 + pi2) * 0.03);
          p.x = (immCx + Math.cos(newAng) * nr) / w;
          p.y = (immCy + Math.sin(newAng) * nr) / h;
          continue;
        }
      }
      p.x += p.vx * speedF * dt;
      p.y += p.vy * speedF * dt;
      if (p.y < -0.03) { p.y = 1.03; p.x = Math.random(); }
      if (p.x < -0.03) p.x = 1.03;
      else if (p.x > 1.03) p.x = -0.03;
      if (pi2 >= drawN) continue;
      var ppx = p.x * w + parX * p.z;
      var ppy = p.y * h + parY * p.z;
      var tw = 0.5 + 0.5 * Math.sin(t * (0.7 + p.twS) + p.tw);
      var tw2 = 0.5 + 0.5 * Math.sin(t * (1.3 + p.twS * 0.6) + p.tw * 1.7);
      var pcol = p.c === 0 ? pal.primary : (p.c === 1 ? pal.secondary : pal.accent);
      var pr = p.r * (1 + bass * 0.7 * bassGain * p.z + hype * 0.35);
      if (p.fire && weights.chill > 0.08) {
        var fa = weights.chill * (0.35 + 0.65 * tw2) * pAlphaBase;
        ctx.fillStyle = rgba(pal.accent, fa * 0.22);
        ctx.beginPath(); ctx.arc(ppx, ppy, pr * 4.2, 0, TAU); ctx.fill();
        ctx.fillStyle = rgba(pal.accent, fa);
        ctx.beginPath(); ctx.arc(ppx, ppy, pr * 1.25, 0, TAU); ctx.fill();
        continue;
      }
      var pa = (0.22 + 0.6 * tw) * pAlphaBase * (0.5 + p.z * 0.5);
      ctx.fillStyle = rgba(pcol, pa);
      ctx.beginPath(); ctx.arc(ppx, ppy, pr, 0, TAU); ctx.fill();
      if (p.z > 0.72) {
        ctx.fillStyle = rgba(pcol, pa * 0.2);
        ctx.beginPath(); ctx.arc(ppx, ppy, pr * 3.4, 0, TAU); ctx.fill();
      }
    }

    // 8) 电闪（摇滚 / 电音 drop）
    for (var li = s.bolts.length - 1; li >= 0; li--) {
      var bl = s.bolts[li];
      bl.life -= dt * 5;
      if (bl.life <= 0) { s.bolts.splice(li, 1); continue; }
      ctx.save();
      ctx.globalCompositeOperation = light > 0.5 ? 'source-over' : 'lighter';
      ctx.globalAlpha = clamp(bl.life, 0, 1);
      ctx.strokeStyle = rgba(bl.col, 0.9);
      ctx.lineWidth = bl.w;
      ctx.lineJoin = 'miter';
      ctx.shadowBlur = 14;
      ctx.shadowColor = rgba(bl.col, 0.9);
      ctx.beginPath();
      ctx.moveTo(bl.pts[0][0], bl.pts[0][1]);
      for (var lj = 1; lj < bl.pts.length; lj++) ctx.lineTo(bl.pts[lj][0], bl.pts[lj][1]);
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
  }

  // prefers-reduced-motion: 仅绘制静态渐变
  function drawStatic(s) {
    if (!s.w || !s.h) return;
    var ctx = s.ctx, w = s.w, h = s.h;
    var light = s.kind === 'lyric' ? (isDarkTheme() ? 0 : 1) : 0;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = rgba(mix3(DARK_BG, pal.lightBg, light), s.kind === 'lyric' ? 0.94 : 0.46);
    ctx.fillRect(0, 0, w, h);
    var g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, rgba(pal.primary, light > 0.5 ? 0.28 : 0.22));
    g.addColorStop(0.5, rgba(pal.secondary, light > 0.5 ? 0.16 : 0.12));
    g.addColorStop(1, rgba(pal.accent, light > 0.5 ? 0.2 : 0.16));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = rgba(pal.primary, light > 0.5 ? 0.3 : 0.38);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.46, Math.min(w, h) * 0.17, 0, TAU);
    ctx.stroke();
  }

  /* ============ 循环 / 生命周期 ============ */

  var rafId = 0, lastT = 0;
  var loopRunning = false;  // 循环是否应该持续运行（即使暂时没 surface 也保持循环）

  function startLoop() {
    if (loopRunning || reduced) return;
    loopRunning = true;
    lastT = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    loopRunning = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    lastT = 0;
  }

  function tick(ts) {
    if (!loopRunning) { rafId = 0; return; }
    rafId = requestAnimationFrame(tick);  // ⚠️ 关键：先 rAF 保循环，任何早 return 都不丢循环
    if (reduced) { rafId = 0; return; }
    if (document.hidden) return;
    if (window.GT_NO_2D_STAGE) return;
    var any = false;
    for (var i = 0; i < surfaces.length; i++) {
      if (surfaces[i].active) { any = true; break; }
    }
    if (!any) return;  // 暂时没 surface，继续等（循环已保持）
    var dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
    lastT = ts;
    updateAudio(dt, ts);
    for (var j = 0; j < surfaces.length; j++) {
      var s = surfaces[j];
      if (!s.active) continue;
      var cv = s.canvas;
      if (cv.clientWidth !== s.w || cv.clientHeight !== s.h) {
        if (!s.resize()) { s.active = false; continue; }
      }
      drawSurface(s, dt);
    }
  }

  function surfaceVisible(s) {
    var el = s.container;
    if (!el || el.hidden) return false;
    return el.getClientRects().length > 0;
  }

  function sync() {
    if (!surfaces.length) initSurfaces();
    if (!surfaces.length) return;
    var any = false;
    for (var i = 0; i < surfaces.length; i++) {
      var s = surfaces[i];
      var vis = surfaceVisible(s);
      if (vis && !s.active) {
        // 刚打开: 重置时间基准并重新测量尺寸
        s.t = 0;
        s.resize();
      }
      s.active = vis;
      if (vis) {
        any = true;
        if (!s.w || !s.h) s.resize();
        if (reduced) drawStatic(s);
      }
    }
    if (reduced) { stopLoop(); return; }
    if (any && !document.hidden) startLoop(); else stopLoop();
  }

  /* ============ 对外 API ============ */

  function setTrack(track) {
    target = PRESETS[detectPreset(track)] || PRESETS.pop;
    trackTitle = (track && track.title) || '';
    lastDrop = 0;
    highSince = 0;
    for (var i = 0; i < surfaces.length; i++) {
      surfaces[i].container.style.setProperty('--stage-glow',
        'rgba(' + target.colors.primary[0] + ',' + target.colors.primary[1] + ',' + target.colors.primary[2] + ',.55)');
    }
    if (reduced) sync();
  }

  function setPlaying(b) {
    playing = !!b;
    if (playing) {
      silentFrames = 0;
      if (!reduced) sync();
    }
  }

  function burst() {
    if (!surfaces.length) initSurfaces();
    dropAll(1.15);
  }

  GT.Stage = {
    sync: sync,
    setTrack: setTrack,
    setPlaying: setPlaying,
    burst: burst,
    preset: function () { return target.key; },
    reduced: reduced,
    // ⚠️ 轻量模式开关: true=限制粒子/关shadowBlur/只画粒子 (解决卡帧+眼花缭乱)
    setLightweight: function (b) { lightweight = !!b; sync(); },
    getLightweight: function () { return lightweight; }
  };

  function boot() {
    initSurfaces();
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
