/* ============================================================
 * GreenTune · Ins Aurora Visual 2026
 * - 全站 3D WebGL 星云/粒子背景（Three.js）
 * - 歌词页 / 沉浸模式：粒子文字歌词 + 柔光尘埃场
 * - 关闭旧版 2D 粒子舞台，避免晃眼
 * ============================================================ */
(function () {
  'use strict';
  window.GT_NO_2D_STAGE = true;

  // ==== EARLY EXIT: 新粒子 DIY 系统接管主页 ====
  // 关键: particles.js 在 aurora-stage.js 之后才加载, 但 DOM #gtParticlesLayer 已存在!
  // 所以检查 DOM 元素而非 window.GT.Particles
  try {
    if (document.getElementById && document.getElementById('gtParticlesLayer')) {
      console.log('[aurora-stage] Skipped — GT.Particles DIY system takes over homepage particles');
      return;
    }
  } catch (e) {}

  var REDUCED = false;
  try {
    REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}

  var PALETTE = [
    [0.78, 0.86, 1.00], // mist blue
    [0.92, 0.84, 1.00], // lilac
    [1.00, 0.87, 0.80], // peach
    [0.84, 0.96, 1.00], // ice
    [1.00, 0.97, 0.92]  // ivory
  ];
  // 浅色 Ins 背景下的墨色粒子（避免加色混合在奶油白上发虚）
  var PALETTE_INK = [
    [0.34, 0.45, 0.64], // mist ink
    [0.52, 0.40, 0.64], // lilac ink
    [0.68, 0.42, 0.34], // peach ink
    [0.30, 0.40, 0.52], // slate ink
    [0.44, 0.36, 0.30]  // warm ink
  ];

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function pickIdx() { return (Math.random() * PALETTE.length) | 0; }
  function isPlaying() {
    try { return !!(window.GT && GT.Player && GT.Player.ws && GT.Player.ws.isPlaying && GT.Player.ws.isPlaying()); } catch (e) { return false; }
  }

  /* ============================================================
   * 1. 全站 3D 极光粒子背景
   * ============================================================ */
  function initAurora() {
    var canvas = document.getElementById('gtAurora');
    if (!canvas || typeof THREE === 'undefined') return;
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
    } catch (e) { return; }
    renderer.setClearColor(0x000000, 0);
    var MOBILE = window.innerWidth <= 768;
    var dpr = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 1.75);
    renderer.setPixelRatio(dpr);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 0.4, 9.2);

    var group = new THREE.Group();
    scene.add(group);

    // --- 主粒子星云 ---
    var COUNT = REDUCED ? 500 : (MOBILE ? 820 : 1500);
    var positions = new Float32Array(COUNT * 3);
    var colors = new Float32Array(COUNT * 3);
    var sizes = new Float32Array(COUNT);
    for (var i = 0; i < COUNT; i++) {
      var radius = Math.pow(Math.random(), 0.62) * 10.5 + 0.3;
      var angle = Math.random() * Math.PI * 2 + radius * 0.48;
      var x = Math.cos(angle) * radius * rand(0.82, 1.12);
      var z = Math.sin(angle) * radius * rand(0.75, 1.05);
      var y = (Math.random() - 0.5) * 3.2 * (1 - radius / 16) + Math.sin(radius * 1.3) * 0.35;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z - 2.5;
      var c = pick(PALETTE);
      colors[i * 3] = c[0];
      colors[i * 3 + 1] = c[1];
      colors[i * 3 + 2] = c[2];
      sizes[i] = rand(1.1, 3.4);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uEnergy: { value: 0.25 }, uOpacity: { value: 1.0 } },
      vertexShader: [
        'attribute float aSize;',
        'attribute vec3 aColor;',
        'uniform float uTime;',
        'uniform float uEnergy;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  vColor = aColor;',
        '  vec3 p = position;',
        '  p.y += sin(uTime * 0.22 + position.x * 0.55) * 0.22;',
        '  p.x += cos(uTime * 0.16 + position.z * 0.35) * 0.12;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = aSize * (1.0 + uEnergy * 0.35) * (9.0 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '  vAlpha = 0.48 + 0.34 * sin(uTime * 0.65 + position.x * 2.2 + position.z * 1.7);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uOpacity;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  vec2 uv = gl_PointCoord - vec2(0.5);',
        '  float d = length(uv);',
        '  if (d > 0.5) discard;',
        '  float a = smoothstep(0.5, 0.02, d);',
        '  gl_FragColor = vec4(vColor, a * a * vAlpha * 0.62 * uOpacity);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var points = new THREE.Points(geo, mat);
    group.add(points);

    // --- 大颗柔光散景 ---
    var BOKEH = REDUCED ? 40 : (MOBILE ? 56 : 120);
    var bp = new Float32Array(BOKEH * 3);
    var bc = new Float32Array(BOKEH * 3);
    var bs = new Float32Array(BOKEH);
    for (var j = 0; j < BOKEH; j++) {
      bp[j * 3] = rand(-11, 11);
      bp[j * 3 + 1] = rand(-5, 5);
      bp[j * 3 + 2] = rand(-8, 1);
      var c2 = pick(PALETTE);
      bc[j * 3] = c2[0];
      bc[j * 3 + 1] = c2[1];
      bc[j * 3 + 2] = c2[2];
      bs[j] = rand(14, 46);
    }
    var bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
    bgeo.setAttribute('aColor', new THREE.BufferAttribute(bc, 3));
    bgeo.setAttribute('aSize', new THREE.BufferAttribute(bs, 1));
    var bmat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uEnergy: { value: 0.2 }, uOpacity: { value: 0.5 } },
      vertexShader: [
        'attribute float aSize;',
        'attribute vec3 aColor;',
        'uniform float uTime;',
        'varying vec3 vColor;',
        'void main() {',
        '  vColor = aColor;',
        '  vec3 p = position;',
        '  p.y += sin(uTime * 0.12 + position.x * 0.4) * 0.5;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = aSize * (8.0 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uOpacity;',
        'varying vec3 vColor;',
        'void main() {',
        '  vec2 uv = gl_PointCoord - vec2(0.5);',
        '  float d = length(uv);',
        '  if (d > 0.5) discard;',
        '  float a = smoothstep(0.5, 0.0, d);',
        '  gl_FragColor = vec4(vColor, a * a * 0.26 * uOpacity);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var bokeh = new THREE.Points(bgeo, bmat);
    group.add(bokeh);

    var mouseX = 0, mouseY = 0, tx = 0, ty = 0;
    window.addEventListener('pointermove', function (e) {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });

    function resize() {
      var w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    resize();
    window.addEventListener('resize', resize);

    var clock = new THREE.Clock();
    var energy = 0.25;
    function tick() {
      requestAnimationFrame(tick);
      if (document.hidden) return;
      var dt = Math.min(0.05, clock.getDelta());
      var t = clock.elapsedTime;
      var want = isPlaying() ? 1.0 : 0.25;
      energy += (want - energy) * Math.min(1, dt * 1.6);
      mat.uniforms.uTime.value = t;
      mat.uniforms.uEnergy.value = energy;
      bmat.uniforms.uTime.value = t;
      bmat.uniforms.uEnergy.value = energy;
      tx += (mouseX - tx) * Math.min(1, dt * 2.0);
      ty += (mouseY - ty) * Math.min(1, dt * 2.0);
      group.rotation.y += dt * (0.018 + energy * 0.022);
      group.rotation.x = Math.sin(t * 0.08) * 0.06 + ty * 0.05;
      group.position.x = -tx * 0.35;
      group.position.y = ty * 0.2;
      camera.position.x = tx * 0.35;
      camera.position.y = 0.4 + ty * 0.22;
      camera.lookAt(0, 0, -2);
      renderer.render(scene, camera);
    }
    if (!REDUCED) tick();
    else { renderer.render(scene, camera); }
  }

  /* ============================================================
   * 2. 柔光尘埃 / 光晕场（2D Canvas）
   * ============================================================ */
  function DustField(canvas, opts) {
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    opts = opts || {};
    var w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var parts = [];
    var N = REDUCED ? 26 : (opts.count || 64);
    function resize() {
      var rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width); h = Math.max(1, rect.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function seed() {
      parts = [];
      for (var i = 0; i < N; i++) {
        parts.push({
          x: Math.random() * w, y: Math.random() * h,
          r: rand(0.8, 2.8), a: rand(0.08, 0.34),
          vx: rand(-0.05, 0.05), vy: rand(-0.08, -0.015),
          ph: rand(0, Math.PI * 2), ci: pickIdx()
        });
      }
    }
    resize(); seed();
    window.addEventListener('resize', function () { resize(); seed(); });
    var t0 = performance.now();
    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      if (canvas.clientWidth !== w || canvas.clientHeight !== h) { resize(); seed(); }
      var t = (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      var energy = isPlaying() ? 1 : 0.4;
      var dark = isDarkTheme();
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.x += p.vx * (1 + energy * 0.5);
        p.y += p.vy * (1 + energy * 0.6);
        if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        var tw = 0.65 + 0.35 * Math.sin(t * 0.7 + p.ph);
        var pc = dark ? PALETTE[p.ci] : PALETTE_INK[p.ci];
        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + (pc[0] * 255 | 0) + ',' + (pc[1] * 255 | 0) + ',' + (pc[2] * 255 | 0) + ',' + ((dark ? p.a : p.a * 1.5) * tw).toFixed(3) + ')';
        ctx.arc(p.x, p.y, p.r * (1 + energy * 0.15), 0, Math.PI * 2);
        ctx.fill();
      }
      // 沉浸模式: 围绕唱片中心的柔和粒子环
      if (opts.ring) {
        var cx = w * 0.27, cy = h * 0.48;
        var R = Math.min(w, h) * 0.27;
        for (var k = 0; k < 46; k++) {
          var ang = (k / 46) * Math.PI * 2 + t * (0.06 + energy * 0.05);
          var rr = R + Math.sin(t * 0.6 + k) * 10;
          var px = cx + Math.cos(ang) * rr;
          var py = cy + Math.sin(ang) * rr * 0.82;
          var cc = PALETTE[k % PALETTE.length];
          ctx.beginPath();
          ctx.fillStyle = 'rgba(' + (cc[0] * 255 | 0) + ',' + (cc[1] * 255 | 0) + ',' + (cc[2] * 255 | 0) + ',' + (0.16 + 0.12 * Math.sin(t + k)).toFixed(3) + ')';
          ctx.arc(px, py, 1.2 + (k % 3) * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    requestAnimationFrame(frame);
    return { resize: resize };
  }

  /* ============================================================
   * 3. 粒子文字歌词（当前歌词由粒子构成）
   * ============================================================ */
  function ParticleLyric(canvas, root, lineSel, containerSel) {
    if (!canvas || !root) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = 1, h = 1;
    var stars = [];
    var measure = document.createElement('canvas').getContext('2d');

    function resize() {
      var rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width); h = Math.max(1, rect.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function seed() {
      stars = [];
      var n = REDUCED ? 26 : 72;
      for (var i = 0; i < n; i++) {
        stars.push({
          ang: rand(0, Math.PI * 2),
          rf: rand(0.84, 1.16),
          sp: rand(0.12, 0.42) * (i % 2 ? 1 : -1),
          r: rand(0.9, 2.5),
          ph: rand(0, Math.PI * 2),
          ci: pickIdx()
        });
      }
    }
    resize(); seed();
    window.addEventListener('resize', function () { resize(); });

    var t0 = performance.now();
    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      var rr = root.getBoundingClientRect();
      if (rr.width < 10 || root.hidden) return;
      if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize();
      var t = (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);

      var line = root.querySelector(lineSel + '.is-current');
      if (!line) return;
      var text = (line.innerText || line.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) return;

      var lr = line.getBoundingClientRect();
      var cr = canvas.getBoundingClientRect();
      var cx = lr.left - cr.left + lr.width / 2;
      var cy = lr.top - cr.top + lr.height / 2;
      var cs = window.getComputedStyle(line);
      var fs = parseFloat(cs.fontSize) || 34;
      var fam = cs.fontFamily || '"Noto Serif SC", serif';
      try {
        measure.font = '600 ' + fs + 'px ' + fam;
      } catch (e) {}
      var tw = 240;
      try { tw = measure.measureText(text).width || 240; } catch (e) {}
      var rx = Math.max(60, Math.min(w * 0.43, tw / 2 + 18));
      var ry = Math.max(26, fs * 0.78);
      var dark = isDarkTheme();
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

      // 环绕当前歌词的星尘粒子
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var ang = s.ang + t * s.sp;
        var wob = 1 + Math.sin(t * 0.7 + s.ph) * 0.07;
        var px = cx + Math.cos(ang) * rx * s.rf * wob;
        var py = cy + Math.sin(ang) * ry * s.rf * wob + Math.sin(t * 1.1 + s.ph) * 3;
        var twk = 0.55 + 0.45 * Math.sin(t * 1.6 + s.ph * 2);
        var c = dark ? PALETTE[s.ci] : PALETTE_INK[s.ci];
        var al = (dark ? 0.55 : 0.5) * twk;
        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + (c[0] * 255 | 0) + ',' + (c[1] * 255 | 0) + ',' + (c[2] * 255 | 0) + ',' + al.toFixed(3) + ')';
        ctx.arc(px, py, s.r * (dark ? 1 : 0.9), 0, Math.PI * 2);
        ctx.fill();
      }
      // 少量向上漂浮的细碎星尘
      for (var k = 0; k < 18; k++) {
        var ph = k * 1.7;
        var fx = cx + Math.sin(ph * 3.1) * rx * 0.9;
        var span = ry * 2.4;
        var fy = cy + ry * 0.7 - ((t * 10 * (0.4 + (k % 5) * 0.12) + k * 13) % span);
        var fa = 0.18 + 0.18 * Math.sin(t * 1.3 + ph);
        var fc = dark ? PALETTE[k % PALETTE.length] : PALETTE_INK[k % PALETTE_INK.length];
        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + (fc[0] * 255 | 0) + ',' + (fc[1] * 255 | 0) + ',' + (fc[2] * 255 | 0) + ',' + Math.max(0, fa).toFixed(3) + ')';
        ctx.arc(fx, fy, 1.1 + (k % 3) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    requestAnimationFrame(frame);
    return { resize: resize };
  }

  /* ============================================================
   * 4. 初始化
   * ============================================================ */
  function boot() {
    // 关闭旧 2D 舞台（仍保留 DOM 与 API，避免 app.js 报错）
    document.documentElement.classList.add('gt-aurora-on');
    var lyricPanel = document.getElementById('lyricPanel');
    var immersive = document.getElementById('immersive');
    if (lyricPanel) lyricPanel.classList.add('gt-particle-on');
    if (immersive) immersive.classList.add('gt-particle-on');

    initAurora();
    DustField(document.getElementById('lyricParticleField'), { count: 52 });
    DustField(document.getElementById('immParticleField'), { count: 70, ring: true });
    ParticleLyric(document.getElementById('lyricParticles'), lyricPanel || document.body,
      '.lyric__line', '.lyric__inner');
    ParticleLyric(document.getElementById('immLyricParticles'), immersive || document.body,
      '.lyric__line', '.immersive__lyrics');

    // 沉浸模式唱片 3D 鼠标视差
    if (immersive) {
      var disc = document.getElementById('immDisc');
      var left = immersive.querySelector('.immersive__left');
      immersive.addEventListener('pointermove', function (e) {
        if (!disc) return;
        var rx = (e.clientY / window.innerHeight - 0.5) * -10;
        var ry = (e.clientX / window.innerWidth - 0.5) * 16;
        disc.style.setProperty('--ry', ry.toFixed(2) + 'deg');
        disc.style.setProperty('--rx', rx.toFixed(2) + 'deg');
        if (left) {
          left.style.setProperty('--px', ((e.clientX / window.innerWidth - 0.5) * -8).toFixed(2) + 'px');
          left.style.setProperty('--py', ((e.clientY / window.innerHeight - 0.5) * -8).toFixed(2) + 'px');
        }
      }, { passive: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
