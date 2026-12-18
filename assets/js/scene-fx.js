/* ============================================================
 * GreenTune · SceneFX 2026
 * 可切换 3D 氛围场景引擎（Three.js r128）
 * 模式：aurora(沿用旧引擎) / wave 波浪 / snow 飘雪 / galaxy 星系 / stars 星空
 * 双挂载：全站固定背景 + 沉浸模式舞台；深色/浅色双配色；移动降配；隐藏暂停
 * ============================================================ */
(function () {
  'use strict';
  if (window.GTSceneFX) return;
  // 新粒子 DIY 系统接管 → SceneFX 和 aurora-stage 同样 early exit
  try {
    if (document.getElementById && document.getElementById('gtParticlesLayer')) {
      console.log('[scene-fx] Skipped — GT.Particles DIY system takes over');
      return;
    }
  } catch (e) {}
  var THREE = window.THREE;
  var STORE_KEY = 'gt-scene-mode';
  var MODES = ['aurora', 'wave', 'snow', 'galaxy', 'stars'];
  var LABELS = { aurora: '极光', wave: '波浪', snow: '飘雪', galaxy: '星系', stars: '星空' };

  var REDUCED = false;
  try { REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  function isMobile() { return window.innerWidth <= 768; }
  function isPlaying() {
    try { return !!(window.GT && GT.Player && GT.Player.ws && GT.Player.ws.isPlaying && GT.Player.ws.isPlaying()); } catch (e) { return false; }
  }
  function rand(a, b) { return a + Math.random() * (b - a); }

  /* 通用柔光圆点粒子片元 */
  var FRAG_SOFT = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 uv = gl_PointCoord - vec2(0.5);',
    '  float d = length(uv);',
    '  if (d > 0.5) discard;',
    '  float a = smoothstep(0.5, 0.04, d);',
    '  gl_FragColor = vec4(vColor, a * vAlpha);',
    '}'
  ].join('\n');

  /* ============================================================
   * Engine：一个 canvas 对应一个引擎实例，切模式时重建场景
   * ============================================================ */
  function Engine(canvas, opts) {
    this.canvas = canvas;
    this.opts = opts || {};
    this.immersive = !!this.opts.immersive;
    this.dark = !!this.opts.dark;
    this.active = false;
    this.mode = 'aurora';
    this.energy = 0.3;
    this._actor = null;
    this._lastW = 0;
    this._lastH = 0;
    this._disposed = false;
    this.mx = 0; this.my = 0; this.tx = 0; this.ty = 0;
    this._onPointer = this._pointer.bind(this);
    window.addEventListener('pointermove', this._onPointer, { passive: true });
    this._initRenderer();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  Engine.prototype._initRenderer = function () {
    if (!THREE) return;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas, alpha: true, antialias: false,
        powerPreference: this.immersive ? 'high-performance' : 'low-power'
      });
    } catch (e) { this.renderer = null; return; }
    this.dpr = Math.min(window.devicePixelRatio || 1, this.immersive ? (isMobile() ? 1.5 : 1.75) : (isMobile() ? 1.25 : 1.5));
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 120);
    this.camera.position.set(0, 0.4, 9);
    this.clock = new THREE.Clock();
  };

  Engine.prototype._pointer = function (e) {
    this.mx = (e.clientX / window.innerWidth - 0.5) * 2;
    this.my = (e.clientY / window.innerHeight - 0.5) * 2;
  };

  Engine.prototype.setDark = function (dark) {
    if (this.dark === dark) return;
    this.dark = dark;
    if (this.mode && this.mode !== 'aurora') this._build(this.mode);
  };

  Engine.prototype.setActive = function (on) {
    this.active = !!on;
    if (this.active) this._resize(true);
  };

  Engine.prototype.setMode = function (mode) {
    if (MODES.indexOf(mode) < 0) mode = 'aurora';
    this.mode = mode;
    if (mode === 'aurora' || !this.renderer) return;
    this._resize(true);
    this._build(mode);
  };

  Engine.prototype._viewport = function () {
    var w = this.canvas.clientWidth || window.innerWidth;
    var h = this.canvas.clientHeight || window.innerHeight;
    return { w: Math.max(2, w), h: Math.max(2, h) };
  };

  Engine.prototype._resize = function (force) {
    if (!this.renderer) return;
    var vp = this._viewport();
    if (!force && vp.w === this._lastW && vp.h === this._lastH) return;
    this._lastW = vp.w; this._lastH = vp.h;
    this.renderer.setSize(vp.w, vp.h, false);
    this.camera.aspect = vp.w / vp.h;
    this.camera.updateProjectionMatrix();
  };

  Engine.prototype._clearActor = function () {
    if (!this._actor) return;
    var g = this._actor.group;
    this.scene.remove(g);
    g.traverse(function (obj) {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        var mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(function (m) {
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
    });
    this._actor = null;
  };

  Engine.prototype._build = function (mode) {
    this._clearActor();
    if (mode === 'wave') this._actor = buildWave(this);
    else if (mode === 'snow') this._actor = buildSnow(this);
    else if (mode === 'galaxy') this._actor = buildGalaxy(this);
    else if (mode === 'stars') this._actor = buildStars(this);
    if (this._actor && this._actor.group) this.scene.add(this._actor.group);
  };

  Engine.prototype._loop = function () {
    requestAnimationFrame(this._loop);
    if (this._disposed || !this.renderer) return;
    this._resize(false);
    if (!this.active || document.hidden) return;
    var dt = Math.min(0.05, this.clock.getDelta());
    var t = this.clock.elapsedTime;
    var want = isPlaying() ? 1 : 0.32;
    this.energy += (want - this.energy) * Math.min(1, dt * 1.8);
    var beat = Math.pow(Math.max(0, Math.sin(t * 2.15)), 10) * this.energy;
    this.tx += (this.mx - this.tx) * Math.min(1, dt * 2.2);
    this.ty += (this.my - this.ty) * Math.min(1, dt * 2.2);
    if (this._actor && this._actor.update) this._actor.update(t, dt, this.energy, beat, this.tx, this.ty);
    this.renderer.render(this.scene, this.camera);
  };

  Engine.prototype.dispose = function () {
    this._disposed = true;
    window.removeEventListener('pointermove', this._onPointer);
    this._clearActor();
    if (this.renderer) this.renderer.dispose();
  };

  /* ============================================================
   * 场景 1：波浪（GPU 正弦波粒子矩阵 + 透视网格）
   * ============================================================ */
  function buildWave(engine) {
    var dark = engine.dark;
    var mobile = isMobile();
    var COLS = REDUCED ? 48 : (mobile ? 66 : 132);
    var ROWS = REDUCED ? 22 : (mobile ? 32 : 66);
    var N = COLS * ROWS;
    var positions = new Float32Array(N * 3);
    var xs = new Float32Array(N);
    var zs = new Float32Array(N);
    var i = 0;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var x = -9.5 + (c / (COLS - 1)) * 19;
        var z = -7.5 + (r / (ROWS - 1)) * 12.5;
        xs[i] = x; zs[i] = z;
        positions[i * 3] = x; positions[i * 3 + 1] = 0; positions[i * 3 + 2] = z;
        i++;
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uEnergy: { value: engine.energy },
        uDpr: { value: engine.dpr },
        uAmp: { value: dark ? 1.05 : 0.8 },
        uDark: { value: dark ? 1 : 0 }
      },
      vertexShader: [
        'uniform float uTime; uniform float uEnergy; uniform float uDpr; uniform float uAmp;',
        'varying vec3 vColor; varying float vAlpha;',
        'void main() {',
        '  float h = sin(position.x * 0.55 + uTime * 1.25) * 0.55',
        '          + cos(position.z * 0.62 + uTime * 0.90) * 0.50',
        '          + sin((position.x + position.z) * 0.22 + uTime * 0.55) * 0.32;',
        '  h *= uAmp * (0.55 + uEnergy * 0.9);',
        '  vec3 p = vec3(position.x, h - 0.35, position.z);',
        '  vec3 cLow  = vec3(0.16, 0.34, 0.95);',
        '  vec3 cMid  = vec3(0.30, 0.86, 1.00);',
        '  vec3 cHigh = vec3(0.78, 0.60, 1.00);',
        '  float k = clamp((h + 1.1) / 2.2, 0.0, 1.0);',
        '  vColor = k < 0.5 ? mix(cLow, cMid, k * 2.0) : mix(cMid, cHigh, (k - 0.5) * 2.0);',
        '  if (abs(h) < 0.22) vColor = mix(vColor, vec3(0.92, 0.97, 1.0), 0.35);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = (2.1 + uEnergy * 0.9) * uDpr * (9.0 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '  vAlpha = (0.55 + 0.45 * sin(uTime * 1.4 + position.x * 0.7 + position.z * 0.5)) * 0.9;',
        '}'
      ].join('\n'),
      fragmentShader: FRAG_SOFT,
      transparent: true,
      depthWrite: false,
      blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    var points = new THREE.Points(geo, mat);

    var grid = new THREE.GridHelper(28, 28, dark ? 0x4657b8 : 0x8fa6d8, dark ? 0x232c66 : 0xc3cdea);
    grid.position.y = -2.7;
    grid.material.transparent = true;
    grid.material.opacity = dark ? 0.22 : 0.32;
    grid.material.depthWrite = false;

    var group = new THREE.Group();
    group.add(grid);
    group.add(points);
    engine.camera.position.set(0, 3.1, 9.6);
    engine.camera.lookAt(0, -0.35, -1);

    return {
      group: group,
      update: function (t, dt, energy, beat, tx, ty) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uEnergy.value += (energy - mat.uniforms.uEnergy.value) * Math.min(1, dt * 3);
        group.rotation.y = Math.sin(t * 0.1) * 0.07 + tx * 0.16;
        group.rotation.x = ty * 0.05;
        grid.material.opacity = (dark ? 0.20 : 0.30) + beat * 0.10;
      }
    };
  }

  /* ============================================================
   * 场景 2：飘雪（景深雪粒 + 透视网格地面）
   * ============================================================ */
  function buildSnow(engine) {
    var dark = engine.dark;
    var mobile = isMobile();
    var N = REDUCED ? 800 : (mobile ? 2400 : (engine.immersive ? 6800 : 5200));
    var pos = new Float32Array(N * 3);
    var sizes = new Float32Array(N);
    var alphas = new Float32Array(N);
    var speeds = new Float32Array(N);
    var phases = new Float32Array(N);
    var freqs = new Float32Array(N);
    var amps = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      pos[i * 3] = rand(-12, 12);
      pos[i * 3 + 1] = rand(-6.5, 6.5);
      pos[i * 3 + 2] = rand(-9, 6);
      var depth = (pos[i * 3 + 2] + 9) / 15; // 0 远 → 1 近
      sizes[i] = rand(0.9, 2.0) + depth * rand(1.2, 3.4);
      alphas[i] = rand(0.25, 0.6) + depth * 0.45;
      speeds[i] = rand(0.25, 0.95) * (0.6 + depth * 0.8);
      phases[i] = rand(0, Math.PI * 2);
      freqs[i] = rand(0.4, 1.3);
      amps[i] = rand(0.15, 0.55);
    }
    var geo = new THREE.BufferGeometry();
    var attr = new THREE.BufferAttribute(pos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uDpr: { value: engine.dpr },
        uColor: { value: new THREE.Color(dark ? 0xf2f7ff : 0x46587c) }
      },
      vertexShader: [
        'attribute float aSize; attribute float aAlpha;',
        'uniform float uDpr; uniform vec3 uColor;',
        'varying vec3 vColor; varying float vAlpha;',
        'void main() {',
        '  vColor = uColor; vAlpha = aAlpha;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * uDpr * (10.0 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: FRAG_SOFT,
      transparent: true,
      depthWrite: false,
      blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    var points = new THREE.Points(geo, mat);

    var grid = new THREE.GridHelper(34, 34, dark ? 0x3a4690 : 0x93a6d4, dark ? 0x1d2450 : 0xc8d2ee);
    grid.position.y = -6.4;
    grid.material.transparent = true;
    grid.material.opacity = dark ? 0.16 : 0.22;
    grid.material.depthWrite = false;

    var group = new THREE.Group();
    group.add(grid);
    group.add(points);
    engine.camera.position.set(0, 0.5, 9.5);
    engine.camera.lookAt(0, 0, 0);

    return {
      group: group,
      update: function (t, dt, energy, beat, tx, ty) {
        var fall = 0.55 + energy * 0.85;
        for (var k = 0; k < N; k++) {
          var iy = k * 3 + 1, ix = k * 3;
          pos[iy] -= speeds[k] * fall * dt;
          pos[ix] += Math.sin(t * freqs[k] + phases[k]) * amps[k] * dt;
          if (pos[iy] < -6.8) {
            pos[iy] = 6.8;
            pos[ix] = rand(-12, 12);
          }
        }
        attr.needsUpdate = true;
        group.rotation.y = tx * 0.08 + Math.sin(t * 0.06) * 0.04;
        engine.camera.position.x += (tx * 0.7 - engine.camera.position.x) * Math.min(1, dt * 2);
        engine.camera.position.y += (0.5 - ty * 0.45 - engine.camera.position.y) * Math.min(1, dt * 2);
        engine.camera.lookAt(0, 0, 0);
      }
    };
  }

  /* ============================================================
   * 场景 3：星系（三旋臂粒子盘 + 核心辉光 + 远景星）
   * ============================================================ */
  function makeGlowTexture() {
    var cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,226,190,.85)');
    g.addColorStop(0.55, 'rgba(255,150,205,.38)');
    g.addColorStop(1, 'rgba(120,150,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(cv);
    return tex;
  }

  function buildGalaxy(engine) {
    var dark = engine.dark;
    var mobile = isMobile();
    var N = REDUCED ? 1200 : (mobile ? 4600 : (engine.immersive ? 13500 : 9000));
    var R = 6.6, BRANCHES = 3, SPIN = 1.28, RAND = 0.46, POWER = 2.9;
    var pos = new Float32Array(N * 3);
    var col = new Float32Array(N * 3);
    var siz = new Float32Array(N);
    var cIn = new THREE.Color(0xffe6b8);
    var cMid = new THREE.Color(0xff9ed2);
    var cOut = new THREE.Color(dark ? 0x729dff : 0x5b74d6);
    var tmp = new THREE.Color();
    for (var i = 0; i < N; i++) {
      var r = Math.pow(Math.random(), 1.35) * R;
      var branch = ((i % BRANCHES) / BRANCHES) * Math.PI * 2;
      var spin = r * SPIN;
      var rx = Math.pow(Math.random(), POWER) * (Math.random() < 0.5 ? 1 : -1) * RAND * r;
      var ry = Math.pow(Math.random(), POWER) * (Math.random() < 0.5 ? 1 : -1) * RAND * r * 0.42;
      var rz = Math.pow(Math.random(), POWER) * (Math.random() < 0.5 ? 1 : -1) * RAND * r;
      pos[i * 3] = Math.cos(branch + spin) * r + rx;
      pos[i * 3 + 1] = ry;
      pos[i * 3 + 2] = Math.sin(branch + spin) * r + rz;
      if (r < R * 0.34) tmp.copy(cIn).lerp(cMid, r / (R * 0.34));
      else tmp.copy(cMid).lerp(cOut, (r - R * 0.34) / (R * 0.66));
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
      siz[i] = rand(0.8, 2.1) + (r < 1.4 ? rand(0.3, 1.0) : 0);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDpr: { value: engine.dpr }, uEnergy: { value: engine.energy } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize;',
        'uniform float uTime; uniform float uDpr; uniform float uEnergy;',
        'varying vec3 vColor; varying float vAlpha;',
        'void main() {',
        '  vColor = aColor;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * (1.0 + uEnergy * 0.35) * uDpr * (9.5 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '  vAlpha = 0.5 + 0.32 * sin(uTime * 1.8 + position.x * 3.1 + position.z * 2.7);',
        '}'
      ].join('\n'),
      fragmentShader: FRAG_SOFT,
      transparent: true, depthWrite: false,
      blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    var points = new THREE.Points(geo, mat);

    var core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: dark ? 0.66 : 0.5
    }));
    core.scale.set(2.5, 2.5, 1);

    // 远景恒星
    var SN = REDUCED ? 200 : 800;
    var sp = new Float32Array(SN * 3);
    for (var s = 0; s < SN; s++) {
      var rr = rand(16, 42), th = Math.random() * Math.PI * 2, ph = Math.acos(rand(-1, 1));
      sp[s * 3] = rr * Math.sin(ph) * Math.cos(th);
      sp[s * 3 + 1] = rr * Math.cos(ph) * 0.7;
      sp[s * 3 + 2] = rr * Math.sin(ph) * Math.sin(th);
    }
    var sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    var smat = new THREE.PointsMaterial({
      color: dark ? 0xdfe9ff : 0x6d7fc0, size: 0.16, sizeAttenuation: true,
      transparent: true, opacity: dark ? 0.75 : 0.55, depthWrite: false
    });
    var farStars = new THREE.Points(sgeo, smat);

    var group = new THREE.Group();
    group.add(farStars);
    group.add(points);
    group.add(core);
    group.rotation.x = 0.46;
    // 核心上移到唱片/标题区后方，避免亮核压住进度条与控制按钮
    group.position.y = engine.immersive ? 2.05 : 0.55;
    engine.camera.position.set(0, 2.3, 8.4);
    engine.camera.lookAt(0, 0, 0);

    return {
      group: group,
      update: function (t, dt, energy, beat, tx, ty) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uEnergy.value += (energy - mat.uniforms.uEnergy.value) * Math.min(1, dt * 3);
        points.rotation.y = t * 0.055 * (1 + energy * 1.25);
        farStars.rotation.y = t * 0.006;
        var sc = 2.4 + energy * 0.45 + beat * 0.32;
        core.scale.set(sc, sc, 1);
        core.material.opacity = (dark ? 0.6 : 0.46) + beat * 0.14;
        group.rotation.z = Math.sin(t * 0.07) * 0.05 + tx * 0.08;
      }
    };
  }

  /* ============================================================
   * 场景 4：星空（闪烁星幕 + 流星）
   * ============================================================ */
  function buildStars(engine) {
    var dark = engine.dark;
    var mobile = isMobile();
    var N = REDUCED ? 900 : (mobile ? 3200 : (engine.immersive ? 9000 : 6800));
    var pos = new Float32Array(N * 3);
    var col = new Float32Array(N * 3);
    var siz = new Float32Array(N);
    var pha = new Float32Array(N);
    var spd = new Float32Array(N);
    var palette = dark
      ? [[0.95, 0.97, 1], [0.72, 0.85, 1], [1, 0.9, 0.76], [0.86, 0.78, 1]]
      : [[0.30, 0.40, 0.62], [0.40, 0.46, 0.78], [0.52, 0.40, 0.64], [0.36, 0.50, 0.66]];
    for (var i = 0; i < N; i++) {
      // 相机前方均匀星盒（宽幅 > 高度，贴合屏幕），避免球壳分布在画面上显得稀疏
      pos[i * 3] = rand(-28, 28);
      pos[i * 3 + 1] = rand(-17, 17);
      pos[i * 3 + 2] = rand(-34, 4);
      var c = palette[(Math.random() * palette.length) | 0];
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      siz[i] = Math.random() < 0.06 ? rand(2.4, 3.6) : rand(0.8, 2.2);
      pha[i] = rand(0, Math.PI * 2);
      spd[i] = rand(0.5, 2.2);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(pha, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(spd, 1));
    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDpr: { value: engine.dpr } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aPhase; attribute float aSpeed;',
        'uniform float uTime; uniform float uDpr;',
        'varying vec3 vColor; varying float vAlpha;',
        'void main() {',
        '  vColor = aColor;',
        '  float tw = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);',
        '  vAlpha = 0.35 + 0.65 * tw;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * (0.75 + 0.55 * tw) * uDpr * (12.0 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: FRAG_SOFT,
      transparent: true, depthWrite: false,
      blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    var stars = new THREE.Points(geo, mat);

    // 流星对象池
    var TRAIL = 26, METEORS = 3;
    var meteors = [];
    var meteorMat = new THREE.ShaderMaterial({
      uniforms: { uDpr: { value: engine.dpr } },
      vertexShader: [
        'attribute float aAlpha; attribute float aSize;',
        'uniform float uDpr;',
        'varying vec3 vColor; varying float vAlpha;',
        'void main() {',
        '  vColor = vec3(0.85, 0.93, 1.0); vAlpha = aAlpha;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * uDpr * (14.0 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: FRAG_SOFT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    for (var m = 0; m < METEORS; m++) {
      var mg = new THREE.BufferGeometry();
      var mp = new Float32Array(TRAIL * 3);
      var ma = new Float32Array(TRAIL);
      var ms = new Float32Array(TRAIL);
      for (var q = 0; q < TRAIL; q++) { ma[q] = 0; ms[q] = (1 - q / TRAIL) * 2.6 + 0.4; }
      var mattr = new THREE.BufferAttribute(mp, 3); mattr.setUsage(THREE.DynamicDrawUsage);
      mg.setAttribute('position', mattr);
      mg.setAttribute('aAlpha', new THREE.BufferAttribute(ma, 1));
      mg.setAttribute('aSize', new THREE.BufferAttribute(ms, 1));
      var pts = new THREE.Points(mg, meteorMat);
      pts.visible = false;
      meteors.push({
        points: pts, pos: mp, alpha: ma, attr: mattr, alphaAttr: mg.getAttribute('aAlpha'),
        active: false, t: 0, next: rand(0.8, 4.5),
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1
      });
    }

    var group = new THREE.Group();
    group.add(stars);
    meteors.forEach(function (mt) { group.add(mt.points); });
    engine.camera.position.set(0, 0, 9);
    engine.camera.lookAt(0, 0, 0);

    function launch(mt) {
      mt.active = true; mt.t = 0; mt.life = rand(0.85, 1.25);
      mt.x = rand(-7, 7); mt.y = rand(4.5, 7.5); mt.z = rand(-5, 2);
      var sp = rand(9, 14);
      mt.vx = -sp * rand(0.75, 1.05);
      mt.vy = -sp * rand(0.85, 1.15);
      mt.vz = rand(-1.2, 1.2);
      mt.points.visible = true;
    }

    return {
      group: group,
      update: function (t, dt, energy, beat, tx, ty) {
        mat.uniforms.uTime.value = t;
        group.rotation.x = tx * 0.02;
        group.rotation.y = ty * 0.02;
        for (var i = 0; i < METEORS; i++) {
          var mt = meteors[i];
          if (!mt.active) {
            mt.next -= dt * (0.6 + energy * 0.9);
            if (mt.next <= 0) launch(mt);
            continue;
          }
          mt.t += dt;
          mt.x += mt.vx * dt; mt.y += mt.vy * dt; mt.z += mt.vz * dt;
          var fade = Math.max(0, 1 - mt.t / mt.life);
          for (var q = 0; q < TRAIL; q++) {
            var back = q * 0.17;
            mt.pos[q * 3] = mt.x - mt.vx * back * 0.12;
            mt.pos[q * 3 + 1] = mt.y - mt.vy * back * 0.12;
            mt.pos[q * 3 + 2] = mt.z - mt.vz * back * 0.12;
            mt.alpha[q] = Math.pow(1 - q / TRAIL, 1.9) * fade;
          }
          mt.attr.needsUpdate = true;
          mt.alphaAttr.needsUpdate = true;
          if (mt.t >= mt.life || mt.y < -8) {
            mt.active = false;
            mt.points.visible = false;
            mt.next = rand(2.2, 6.5);
          }
        }
      }
    };
  }

  /* ============================================================
   * UI 与接线
   * ============================================================ */
  var mainEngine = null;
  var immEngine = null;
  var current = 'aurora';
  var menu = null;

  function readMode() {
    try {
      var m = localStorage.getItem(STORE_KEY);
      if (m && MODES.indexOf(m) >= 0) return m;
    } catch (e) {}
    return 'aurora';
  }
  function saveMode(m) {
    try { localStorage.setItem(STORE_KEY, m); } catch (e) {}
  }
  function themeDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function ensureMainEngine() {
    if (mainEngine || !THREE) return mainEngine;
    var cv = document.getElementById('gtSceneFx');
    if (!cv) return null;
    mainEngine = new Engine(cv, { dark: themeDark(), immersive: false });
    return mainEngine;
  }
  function ensureImmEngine() {
    if (immEngine || !THREE) return immEngine;
    var cv = document.getElementById('immScene3d');
    if (!cv) return null;
    immEngine = new Engine(cv, { dark: true, immersive: true });
    return immEngine;
  }

  function applyMode(mode) {
    current = mode;
    saveMode(mode);
    var aurora = document.getElementById('gtAurora');
    var fx = document.getElementById('gtSceneFx');
    var immCv = document.getElementById('immScene3d');
    var immDust = document.getElementById('immParticleField');

    if (mode === 'aurora') {
      if (aurora) aurora.style.display = '';
      if (fx) fx.style.display = 'none';
      if (mainEngine) mainEngine.setActive(false);
      if (immCv) immCv.style.display = 'none';
      if (immDust) immDust.style.display = '';
      if (immEngine) immEngine.setActive(false);
    } else {
      if (aurora) aurora.style.display = 'none';
      var immOpen = !document.getElementById('immersive').hidden;
      if (fx) {
        fx.style.display = 'block';
        var me = ensureMainEngine();
        // 沉浸层为不透明背景，打开时暂停主引擎，避免双 WebGL 满帧渲染
        if (me) { me.setDark(themeDark()); me.setMode(mode); me.setActive(!immOpen); }
      }
      if (immCv) {
        immCv.style.display = 'block';
        var ie = ensureImmEngine();
        if (ie) { ie.setMode(mode); ie.setActive(immOpen); }
      }
      if (immDust) immDust.style.display = 'none';
    }
    syncMenuActive();
    document.documentElement.setAttribute('data-scene', mode);
  }

  function setImmersive(on) {
    if (current === 'aurora') return;
    var ie = ensureImmEngine();
    if (!ie) return;
    var immCv = document.getElementById('immScene3d');
    if (immCv) immCv.style.display = on ? 'block' : 'none';
    ie.setMode(current);
    ie.setActive(on);
    if (mainEngine) mainEngine.setActive(!on);
  }

  function syncMenuActive() {
    if (!menu) return;
    var btns = menu.querySelectorAll('[data-scene]');
    btns.forEach(function (b) {
      var on = b.getAttribute('data-scene') === current;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  var ICONS = {
    aurora: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2.1L22 18l-2.3.9L19 21l-.7-2.1L16 18l2.3-.9z"/></svg>',
    wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 8c2.4 0 2.4 2.2 4.8 2.2S9.2 8 11.6 8s2.4 2.2 4.8 2.2S18.8 8 22 8"/><path d="M2 15c2.4 0 2.4 2.2 4.8 2.2S9.2 15 11.6 15s2.4 2.2 4.8 2.2S18.8 15 22 15"/></svg>',
    snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M4 6l16 12M20 6L4 18"/><path d="M12 5l-2-2m2 2l2-2M12 19l-2 2m2-2l2 2M6.5 7.5l-2.6-.4m2.6.4l-.4 2.6M17.5 16.5l2.6.4m-2.6-.4l.4-2.6M17.5 7.5l.4 2.6m-.4-2.6l2.6-.4M6.5 16.5l-.4-2.6m.4 2.6l-2.6.4"/></svg>',
    galaxy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="2.1"/><path d="M12 3.5A8.5 8.5 0 0 1 20.5 12"/><path d="M12 20.5A8.5 8.5 0 0 1 3.5 12"/><path d="M12 7.2A4.8 4.8 0 0 1 16.8 12"/><path d="M12 16.8A4.8 4.8 0 0 1 7.2 12"/></svg>',
    stars: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3.2l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17.1l-5.6 3.1 1.2-6.2L3 9.7l6.3-.8z"/></svg>'
  };

  function buildMenu() {
    menu = document.getElementById('sceneMenu');
    if (!menu) {
      menu = document.createElement('div');
      menu.id = 'sceneMenu';
      menu.className = 'scene-menu';
      menu.hidden = true;
      document.body.appendChild(menu);
    }
    var html = '<p class="scene-menu__title">氛围场景 · SCENE</p><div class="scene-menu__grid">';
    MODES.forEach(function (m) {
      html += '<button type="button" class="scene-menu__item" data-scene="' + m + '" role="menuitemradio" aria-checked="false">'
        + '<span class="scene-menu__ico">' + ICONS[m] + '</span>'
        + '<span class="scene-menu__label">' + LABELS[m] + '</span>'
        + '<span class="scene-menu__check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span>'
        + '</button>';
    });
    html += '</div>';
    menu.innerHTML = html;
    menu.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-scene]');
      if (!btn) return;
      applyMode(btn.getAttribute('data-scene'));
      closeMenu();
    });
  }

  function setExpanded(v) {
    [document.getElementById('sceneBtn'), document.getElementById('immSceneBtn')].forEach(function (b) {
      if (b) b.setAttribute('aria-expanded', v ? 'true' : 'false');
    });
  }
  function openMenu(anchorBtn) {
    if (!menu) return;
    syncMenuActive();
    setExpanded(true);
    menu.hidden = false;
    // 依据触发按钮定位（顶栏 / 沉浸右上角）
    var r = anchorBtn ? anchorBtn.getBoundingClientRect() : { right: window.innerWidth - 18, bottom: 60 };
    var mw = Math.min(214, window.innerWidth - 20);
    menu.style.width = mw + 'px';
    var left = Math.min(window.innerWidth - mw - 12, Math.max(12, r.right - mw));
    menu.style.top = Math.round(r.bottom + 10) + 'px';
    menu.style.left = Math.round(left) + 'px';
    requestAnimationFrame(function () { menu.classList.add('is-open'); });
  }
  function closeMenu() {
    if (!menu) return;
    menu.classList.remove('is-open');
    setExpanded(false);
    setTimeout(function () { if (menu) menu.hidden = true; }, 160);
  }
  function toggleMenu(btn) {
    if (menu.hidden) openMenu(btn); else closeMenu();
  }

  function bindUI() {
    buildMenu();
    var b1 = document.getElementById('sceneBtn');
    var b2 = document.getElementById('immSceneBtn');
    if (b1) b1.addEventListener('click', function (e) { e.stopPropagation(); toggleMenu(b1); });
    if (b2) b2.addEventListener('click', function (e) { e.stopPropagation(); toggleMenu(b2); });
    document.addEventListener('pointerdown', function (e) {
      if (!menu || menu.hidden) return;
      if (menu.contains(e.target) || (b1 && b1.contains(e.target)) || (b2 && b2.contains(e.target))) return;
      closeMenu();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    window.addEventListener('resize', function () { if (menu && !menu.hidden) closeMenu(); });

    // 主题切换 → 主场景换配色
    try {
      new MutationObserver(function () {
        if (mainEngine) mainEngine.setDark(themeDark());
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    } catch (e) {}

    // 沉浸开关（app.js 也会显式调用，这里做事件兜底）
    var imm = document.getElementById('immersive');
    if (imm) {
      new MutationObserver(function () {
        var on = !imm.hidden;
        if (window.GTSceneFX) window.GTSceneFX.setImmersive(on);
      }).observe(imm, { attributes: true, attributeFilter: ['hidden'] });
    }
  }

  function boot() {
    if (!THREE) { console.warn('[SceneFX] THREE missing, skip'); return; }
    current = readMode();
    bindUI();
    applyMode(current);
  }

  window.GTSceneFX = {
    init: boot,
    setMode: applyMode,
    getMode: function () { return current; },
    setImmersive: setImmersive,
    labels: LABELS
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
