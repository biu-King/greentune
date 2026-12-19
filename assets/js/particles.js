/* ============================================================
 * GreenTune · Particles Core
 * Three.js 高性能粒子 DIY 系统
 * - BufferGeometry + ShaderMaterial
 * - 支持 6 种形状：soft-circle / hard-circle / square / diamond / heart / ring
 * - 10万粒子 FPS ≥ 45
 * ============================================================ */
(function (global) {
  'use strict';

  var hasThree = typeof THREE !== 'undefined';

  /* ---- 设备能力预判 (低端机: 降 DPR 上限 + 粒子数打 55 折, 首帧即流畅) ---- */
  var lowEnd = false;
  try {
    lowEnd = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
             (navigator.deviceMemory && navigator.deviceMemory <= 2) || false;
  } catch (e) {}
  var MAX_DPR = lowEnd ? 1 : 2;
  var QUALITY = lowEnd ? 0.55 : 1;
  var reducedMotion = false;
  try { reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}

  function isDarkTheme() {
    try { return document.documentElement.getAttribute('data-theme') !== 'light'; } catch (e) { return true; }
  }

  /* ---- 工具函数 ---- */
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hexToRgb(hex) {
    hex = hex || '#ffffff';
    if (hex.charAt(0) === '#') hex = hex.slice(1);
    if (hex.length === 3) hex = hex.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(hex, 16);
    return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
  }

  /* ============================================================
   * 预设配置
   * ============================================================ */
  var PRESETS = {
    aurora: {
      // 2026-12-19 修复: 浅色 ins 主题下 additive 会被白底冲掉不可见 + 原 particleSize
      // 0.035 渲染出来只有 1~2px 几乎看不到 → 改 normal blending + 深饱和蓝紫 + 0.22 尺寸
      // 第二版: 0.16 仍太淡（浅底上 alpha 平均 0.28 看不见）→ 加深颜色/加大尺寸/提亮 alpha
      particleCount: 4200, particleSize: 0.22, emissionForce: 0.7,
      shape: 'soft-circle', edgeSoftness: 0.55,
      color: '#2f5cff', color2: '#8b3dff', colorBlend: 0.5,
      gravity: { x: 0, y: 0, z: 0 }, wind: { x: 0.05, z: 0.02 },
      scale: 10, opacity: 1.0, blendMode: 'normal'
    },
    galaxy: {
      // 2026-12-19: scale 18 太大 → 螺旋粒子多落在屏外，沉浸页只剩零星点；改 9 让粒子铺满屏
      particleCount: 6000, particleSize: 0.16, emissionForce: 1.2,
      shape: 'ring', edgeSoftness: 0.6,
      color: '#ffffff', color2: '#ffd700', colorBlend: 0.45,
      gravity: { x: 0, y: 0, z: 0 }, wind: { x: 0, z: 0 },
      scale: 9, opacity: 0.95, blendMode: 'additive',
      spiral: true
    },
    wave: {
      // 2026-12-19 SR-particle 风格 3D 波浪点阵（沉浸/歌词页默认最佳预设）
      // 80×80 网格点阵正对相机 + shader 驱动 y 波浪起伏 + 蓝→青渐变 + additive 发光
      // (点距 ~7.4px, 点大小 ~2.4-4.8px → 清晰点阵有空隙, 不像糊成一片)
      particleCount: 6400, particleSize: 0.06, emissionForce: 0.8,
      shape: 'soft-circle', edgeSoftness: 0.5,
      color: '#2f6bff', color2: '#19e3ff', colorBlend: 0.5,
      gravity: { x: 0, y: 0, z: 0 }, wind: { x: 0, z: 0 },
      scale: 10, opacity: 0.95, blendMode: 'additive',
      wave: true
    },
    'heart-rain': {
      particleCount: 4000, particleSize: 0.15, emissionForce: 2.5,
      shape: 'heart', edgeSoftness: 0.25,
      color: '#ff6b9d', color2: '#c084fc', colorBlend: 0.6,
      gravity: { x: 0, y: 0.15, z: 0 }, wind: { x: 0.02, z: 0 },
      scale: 10, opacity: 0.9, blendMode: 'normal'
    },
    fireworks: {
      particleCount: 12000, particleSize: 0.11, emissionForce: 5.0,
      shape: 'hard-circle', edgeSoftness: 0.1,
      color: '#ffcc33', color2: '#ff5577', colorBlend: 0.7,
      gravity: { x: 0, y: 0.08, z: 0 }, wind: { x: 0, z: 0 },
      scale: 14, opacity: 0.95, blendMode: 'normal',
      burst: true
    },
    'tech-grid': {
      particleCount: 5000, particleSize: 0.12, emissionForce: 0.8,
      shape: 'square', edgeSoftness: 0.0,
      color: '#00c8b4', color2: '#7b68ee', colorBlend: 0.3,
      gravity: { x: 0, y: 0, z: 0 }, wind: { x: 0.08, z: 0.04 },
      scale: 16, opacity: 0.75, blendMode: 'normal',
      grid: true
    }
  };

  /* 深色(默认)高对比调校: 黑底上用 additive 发光 + 更亮的蓝/青/紫渐变, 配合泛光让特效足够显眼。
     浅色主题(html[data-theme="light"])自动回退上面的浅底深色参数。 */
  var DARK_TUNE = {
    aurora: { blendMode: 'additive', color: '#4d7cff', color2: '#b06bff', opacity: 1.0, particleSize: 0.18, emissionForce: 0.9 },
    galaxy: { color: '#ffffff', color2: '#ffd76a', opacity: 1.0, particleSize: 0.17 },
    wave: { color: '#5a9bff', color2: '#4df2ff', opacity: 1.0, particleSize: 0.075 },
    'heart-rain': { blendMode: 'additive', color: '#ff6b9d', color2: '#c084fc', opacity: 1.0, particleSize: 0.16 },
    fireworks: { blendMode: 'additive', opacity: 1.0, particleSize: 0.12 },
    'tech-grid': { blendMode: 'additive', color: '#19e3c8', color2: '#8b7bff', opacity: 0.95, particleSize: 0.13 }
  };

  /* ============================================================
   * Shader 源码
   * ============================================================ */
  function buildVertexShader() {
    return [
      'attribute float aSize;',
      'attribute vec3 aColor;',
      'attribute float aSeed;',
      'uniform float uTime;',
      'uniform vec3 uGravity;',
      'uniform vec2 uWind;',
      'uniform float uEnergy;',
      'uniform float uScale;',
      'uniform float uPixelRatio;',
      'uniform float uWave;',
      'uniform float uAudio;', // 音乐能量 (0..1): 音量越大, 律动越强
      'uniform float uBass;',  // 低频节拍脉冲 (0..1): 鼓点驱动
      'varying vec3 vColor;',
      'varying float vAlpha;',
      'varying float vSeed;',
      '',
      'void main() {',
      '  vColor = aColor;',
      '  vSeed = aSeed;',
      '  vec3 p = position * uScale;',
      '  float t = uTime;',
      '  float s = aSeed * 6.28318;',
      '  float nz = 1.0 - uWave; // wave 预设关闭所有随机抖动, 保持点阵整齐',
      '',
      '  // 风力 & 重力偏移 (wave 时随机抖动项关闭 — 否则每点 x 随机抖 ±4px 把网格抖成散点)',
      '  p.x += uWind.x * t * 0.3 + nz * sin(t * 0.6 + s) * 0.08;',
      '  p.z += uWind.y * t * 0.3 + nz * cos(t * 0.5 + s * 1.3) * 0.08;',
      '  p.y -= uGravity.y * t * t * 0.02 + uGravity.x * t * 0.1;',
      '  p.x += uGravity.z * t * 0.05;',
      '',
      '  // 3D 波浪起伏 (SR-particle wave preset): 网格点阵随时间波浪流动, 音乐能量放大波幅',
      '  p.y += uWave * (1.0 + uAudio * 0.9 + uBass * 0.55) * (sin(p.x * 0.9 + t * 1.6) * 1.0 + sin(p.x * 1.7 - t * 1.2) * 0.3);',
      '  // 非网格预设: 随节拍整体呼吸扩张 (以原点为中心)',
      '  p *= 1.0 + nz * (uBass * 0.09 + uAudio * 0.04);',
      '',
      '  // 噪声漂浮 (wave 时关闭, 保持网格整齐)',
      '  p.x += nz * sin(t * 0.4 + s * 2.1) * 0.25;',
      '  p.y += nz * cos(t * 0.35 + s * 1.7) * 0.2;',
      '  p.z += nz * sin(t * 0.3 + s * 2.8) * 0.22;',
      '',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
      '  float dist = -mv.z;',
      '  gl_PointSize = aSize * (1.0 + uEnergy * 0.4 + uAudio * 0.35 + uBass * 0.5) * (300.0 / max(10.0, dist)) * uPixelRatio;',
      '  gl_Position = projectionMatrix * mv;',
      '  // wave 时亮度稳定不闪烁 (闪烁会破坏点阵规则感); 节拍脉冲提亮',
      '  vAlpha = mix(0.75 + 0.25 * sin(t * 1.2 + s), 0.95, uWave) + uBass * 0.22 + uAudio * 0.08;',
      '}'
    ].join('\n');
  }

  function buildFragmentShader(shape) {
    var shapeFunc;
    switch (shape) {
      case 'hard-circle':
        shapeFunc = [
          '  float d = length(uv);',
          '  float edge = uEdgeSoftness * 0.3 + 0.02;',
          '  float a = smoothstep(0.5 + edge, 0.5 - edge, d);'
        ].join('\n');
        break;
      case 'square':
        shapeFunc = [
          '  vec2 a = abs(uv);',
          '  float d = max(a.x, a.y);',
          '  float edge = uEdgeSoftness * 0.3 + 0.02;',
          '  float a = smoothstep(0.5 + edge, 0.5 - edge, d);'
        ].join('\n');
        break;
      case 'diamond':
        shapeFunc = [
          '  float d = abs(uv.x) + abs(uv.y);',
          '  float edge = uEdgeSoftness * 0.25 + 0.01;',
          '  float a = smoothstep(0.5 + edge, 0.5 - edge, d);'
        ].join('\n');
        break;
      case 'heart':
        shapeFunc = [
          '  vec2 p = uv * 2.0;',
          '  float x = p.x;',
          '  float y = -p.y;',
          '  float h = pow(x*x + y*y - 1.0, 3.0) - x*x*y*y*y;',
          '  float d = abs(h);',
          '  float a = smoothstep(0.25 + uEdgeSoftness * 0.3, 0.0, d);'
        ].join('\n');
        break;
      case 'ring':
        shapeFunc = [
          '  float d = length(uv);',
          '  float ringW = 0.12;',
          '  float inner = d - (0.5 - ringW);',
          '  float outer = (0.5 + ringW) - d;',
          '  float ring = min(inner, outer);',
          '  float a = smoothstep(0.0, 0.08 + uEdgeSoftness * 0.15, ring);'
        ].join('\n');
        break;
      case 'soft-circle':
      default:
        shapeFunc = [
          '  float d = length(uv);',
          '  float a = pow(smoothstep(0.5, 0.0, d), 1.2 + uEdgeSoftness * 2.0);'
        ].join('\n');
        break;
    }

    return [
      'uniform float uOpacity;',
      'uniform float uEdgeSoftness;',
      'uniform float uTime;',
      'varying vec3 vColor;',
      'varying float vAlpha;',
      'varying float vSeed;',
      '',
      'void main() {',
      '  vec2 uv = gl_PointCoord - vec2(0.5);',
      '  float dist2 = dot(uv, uv);',
      '  if (dist2 > 0.25) discard;',
      '',
      shapeFunc,
      '',
      '  if (a < 0.02) discard;',
      '  float tw = 0.75 + 0.25 * sin(uTime * 1.5 + vSeed * 6.28);',
      '  gl_FragColor = vec4(vColor, a * vAlpha * tw * uOpacity);',
      '}'
    ].join('\n');
  }

  /* ============================================================
   * 粒子系统主类
   * ============================================================ */
  function ParticleSystem(container, opts) {
    opts = opts || {};
    this.container = container;
    this.opts = opts;
    this.running = false;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.points = null;
    this.geometry = null;
    this.material = null;
    this.clock = null;
    this._rafId = null;
    this._resizeHandler = null;
    this._visibilityHandler = null;
    // 音频律动平滑值 (由 app.js 的 __gtAudioEnergy 驱动)
    this._audio = 0;
    this._bass = 0;
    // 自适应性能降级状态
    this._degraded = false;
    this._frames = 0;
    this._fpsT0 = 0;
    // 开源泛光后处理 (three.js UnrealBloomPass, MIT)
    this._composer = null;
    this._bloomPass = null;
    this._bloomOn = false;

    var defaults = PRESETS.aurora;
    this.params = {
      particleCount: opts.particleCount || defaults.particleCount,
      particleSize: opts.particleSize || defaults.particleSize,
      emissionForce: opts.emissionForce || defaults.emissionForce,
      shape: opts.shape || defaults.shape,
      edgeSoftness: opts.edgeSoftness != null ? opts.edgeSoftness : defaults.edgeSoftness,
      color: opts.color || defaults.color,
      color2: opts.color2 || defaults.color2,
      colorBlend: opts.colorBlend != null ? opts.colorBlend : defaults.colorBlend,
      gravity: opts.gravity || { x: 0, y: 0, z: 0 },
      wind: opts.wind || { x: 0.05, z: 0.02 },
      scale: opts.scale || defaults.scale,
      opacity: opts.opacity != null ? opts.opacity : defaults.opacity,
      blendMode: opts.blendMode || defaults.blendMode,
      randomSeed: opts.randomSeed || Math.random() * 1000
    };

    if (!hasThree) {
      // 降级模式
      this._initFallback();
      return;
    }
    this._init();
  }

  ParticleSystem.prototype._init = function () {
    var canvas = this.container;
    if (canvas.tagName !== 'CANVAS') {
      canvas = document.createElement('canvas');
      canvas.className = 'gt-particles-canvas';
      canvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:1;';
      this.container.appendChild(canvas);
      this.canvasCreated = true;
    }
    this.canvas = canvas;

    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
    } catch (e) {
      this._initFallback();
      return;
    }
    this.renderer.setClearColor(0x000000, 0);
    var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.renderer.setPixelRatio(dpr);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
    this.camera.position.set(0, 0, 10);
    this.camera.lookAt(0, 0, 0);

    this._buildGeometry();
    this._buildMaterial();
    this.points = new THREE.Points(this.geometry, this.material);
    this.scene.add(this.points);

    this.clock = new THREE.Clock();
    this._setupPost();

    var self = this;
    this._resizeHandler = function () { self._resize(); };
    this._visibilityHandler = function () {
      if (document.hidden) self._pause();
      else self._resume();
    };
    window.addEventListener('resize', this._resizeHandler);
    document.addEventListener('visibilitychange', this._visibilityHandler);

    this._resize();
    this._start();
    this.running = true;
  };

  ParticleSystem.prototype._resize = function () {
    if (!this.renderer) return;
    var parent = this.canvas.parentElement || document.body;
    var w = parent.clientWidth || window.innerWidth;
    var h = parent.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.material && this.material.uniforms && this.material.uniforms.uPixelRatio) {
      this.material.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    }
    if (this._composer) {
      if (this._composer.setPixelRatio) this._composer.setPixelRatio(this.renderer.getPixelRatio());
      this._composer.setSize(w, h);
    }
  };

  /* ---- 开源泛光后处理: three.js UnrealBloomPass (MIT) ----
   * 黑底 + additive 粒子上叠加 HDR 泛光, 让特效在黑底更亮更显眼;
   * 渲染为不透明黑底 + canvas CSS mix-blend-mode:screen → 黑色视觉透明, 泛光叠在页面之上。
   * 低端机 / prefers-reduced-motion / 浅色主题 / 低帧率降级时自动关闭, 回退直接渲染。 */
  ParticleSystem.prototype._setupPost = function () {
    if (!THREE.EffectComposer || !THREE.RenderPass || !THREE.UnrealBloomPass) return;
    if (lowEnd || reducedMotion || !isDarkTheme()) return;
    try {
      var w = this.canvas.parentElement ? (this.canvas.parentElement.clientWidth || window.innerWidth) : window.innerWidth;
      var h = this.canvas.parentElement ? (this.canvas.parentElement.clientHeight || window.innerHeight) : window.innerHeight;
      var composer = new THREE.EffectComposer(this.renderer);
      composer.addPass(new THREE.RenderPass(this.scene, this.camera));
      var bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), 0.85, 0.55, 0.06);
      composer.addPass(bloom);
      this._composer = composer;
      this._bloomPass = bloom;
      this._bloomOn = true;
      this._applyPostStyle();
    } catch (e) {
      this._composer = null;
      this._bloomPass = null;
      this._bloomOn = false;
    }
  };

  ParticleSystem.prototype._applyPostStyle = function () {
    if (!this.canvas || !this.renderer) return;
    if (this._bloomOn) {
      this.renderer.setClearColor(0x000000, 1);
      this.canvas.style.mixBlendMode = 'screen';
    } else {
      this.renderer.setClearColor(0x000000, 0);
      this.canvas.style.mixBlendMode = '';
    }
  };

  ParticleSystem.prototype.setBloom = function (on) {
    if (!this._composer) return;
    this._bloomOn = !!on;
    this._applyPostStyle();
  };

  /* 主题切换时由 app.js 调用: 深色开泛光, 浅色回退 alpha 透明渲染 */
  ParticleSystem.prototype.setTheme = function (theme) {
    var dark = theme !== 'light';
    if (dark && !this._composer && !this._degraded) this._setupPost();
    if (this._composer) this.setBloom(dark && !this._degraded && !lowEnd && !reducedMotion);
  };

  ParticleSystem.prototype._buildGeometry = function () {
    var n = Math.max(200, Math.round(this.params.particleCount * QUALITY));
    this._positions = new Float32Array(n * 3);
    this._colors = new Float32Array(n * 3);
    this._sizes = new Float32Array(n);
    this._seeds = new Float32Array(n);

    var c1 = hexToRgb(this.params.color);
    var c2 = hexToRgb(this.params.color2);
    var blend = this.params.colorBlend;
    var scale = this.params.scale;
    var shape = this.params.shape;

    for (var i = 0; i < n; i++) {
      var r1 = Math.random(), r2 = Math.random(), r3 = Math.random();
      var x, y, z;

      if (shape === 'heart' || this.params.heartMode) {
        // 心形分布
        var t = Math.random() * Math.PI * 2;
        var hx = 16 * Math.pow(Math.sin(t), 3);
        var hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        x = hx * 0.15 * rand(0.7, 1.3);
        y = hy * 0.15 * rand(0.7, 1.3);
        z = rand(-3, 3);
      } else if (this.params.burst) {
        // 球形爆发分布
        var br = Math.pow(r1, 1 / 3) * 2.5;
        var btheta = r2 * Math.PI * 2;
        var bphi = Math.acos(2 * r3 - 1);
        x = br * Math.sin(bphi) * Math.cos(btheta);
        y = br * Math.sin(bphi) * Math.sin(btheta);
        z = br * Math.cos(bphi);
      } else if (this.params.spiral) {
        // 螺旋银河分布
        var sr = Math.pow(r1, 0.6) * 3;
        var sang = sr * 2.5 + r2 * Math.PI * 2;
        x = Math.cos(sang) * sr * rand(0.85, 1.15);
        z = Math.sin(sang) * sr * rand(0.85, 1.15);
        y = (r3 - 0.5) * 0.8 * (1 - sr / 4);
      } else if (this.params.wave) {
        // 3D 波浪网格 (SR-particle 风格): XY 平面点阵 + 浅景深, shader 驱动波浪起伏
        // 注意 double scale: 下面 pos = x*scale*0.3, shader 里又 ×uScale(=scale*0.3) → 总 ×9
        // 目标最终世界坐标 x∈[-5.5,5.5] y∈[-3.8,3.8] → 原始 x 用 wgx*1.22, y 用 wgy*0.84
        var wsq = Math.ceil(Math.sqrt(n));
        var wgx = (i % wsq) / Math.max(1, wsq - 1) - 0.5;
        var wgy = Math.floor(i / wsq) / Math.max(1, wsq - 1) - 0.5;
        x = wgx * 1.22;
        y = wgy * 1.05;
        z = 0; // 平整网格: 深度随机会让点阵透视糊掉, 看不出规则网格
      } else if (this.params.grid) {
        // 网格分布
        var gs = Math.sqrt(n);
        var gx = (i % gs) / gs - 0.5;
        var gz = Math.floor(i / gs) / gs - 0.5;
        x = gx * 4 + rand(-0.05, 0.05);
        z = gz * 4 + rand(-0.05, 0.05);
        y = rand(-0.3, 0.3);
      } else {
        // 默认球形 + 盘形混合
        var pr = Math.pow(r1, 0.6) * 3;
        var ptheta = r2 * Math.PI * 2;
        x = Math.cos(ptheta) * pr * rand(0.7, 1.1);
        z = Math.sin(ptheta) * pr * rand(0.7, 1.1);
        y = (r3 - 0.5) * 1.6 * (1 - pr / 4);
      }

      this._positions[i * 3] = x * scale * 0.3;
      this._positions[i * 3 + 1] = y * scale * 0.3;
      this._positions[i * 3 + 2] = z * scale * 0.3;

      var cb = r1 * blend + (1 - r1) * (1 - blend);
      if (this.params.wave && typeof wgx === 'number') cb = wgx + 0.5; // wave: 左蓝右青渐变
      this._colors[i * 3] = lerp(c1.r, c2.r, cb) * rand(0.7, 1.0);
      this._colors[i * 3 + 1] = lerp(c1.g, c2.g, cb) * rand(0.7, 1.0);
      this._colors[i * 3 + 2] = lerp(c1.b, c2.b, cb) * rand(0.7, 1.0);

      this._sizes[i] = this.params.particleSize * rand(0.6, 1.6) * (1 + this.params.emissionForce * 0.1);
      this._seeds[i] = Math.random();
    }

    if (this.geometry) this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this._positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this._colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this._sizes, 1));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(this._seeds, 1));
  };

  ParticleSystem.prototype._buildMaterial = function () {
    if (this.material) this.material.dispose();
    var blend = this.params.blendMode === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGravity: { value: new THREE.Vector3(this.params.gravity.x, this.params.gravity.y, this.params.gravity.z) },
        uWind: { value: new THREE.Vector2(this.params.wind.x, this.params.wind.z) },
        uEnergy: { value: this.params.emissionForce },
        uScale: { value: this.params.scale * 0.3 },
        uPixelRatio: { value: this.renderer ? this.renderer.getPixelRatio() : 1 },
        uWave: { value: this.params.wave ? 1 : 0 },
        uAudio: { value: 0 },
        uBass: { value: 0 },
        uOpacity: { value: this.params.opacity },
        uEdgeSoftness: { value: this.params.edgeSoftness }
      },
      vertexShader: buildVertexShader(),
      fragmentShader: buildFragmentShader(this.params.shape),
      transparent: true,
      depthWrite: false,
      blending: blend
    });
  };

  ParticleSystem.prototype._start = function () {
    var self = this;
    function tick() {
      self._rafId = requestAnimationFrame(tick);
      if (!self.renderer || !self.material) return;
      if (document.hidden) return;
      var t = self.clock.getElapsedTime();
      var u = self.material.uniforms;
      var p = self.params;

      // 音频律动: 读取 app.js 音频引擎写入的全局能量, 指数平滑 → 无突变抖动
      var ae = window.__gtAudioEnergy;
      var tgtE = ae ? Math.min(1, (ae.energy || 0) * 1.7) : 0;
      var tgtB = ae ? Math.min(1, (ae.bass || 0) * 1.4 + (ae.beat || 0) * 0.6) : 0;
      self._audio += (tgtE - self._audio) * 0.16;
      self._bass += (tgtB - self._bass) * 0.3;

      u.uTime.value = t;
      u.uGravity.value.set(p.gravity.x, p.gravity.y, p.gravity.z);
      u.uWind.value.set(p.wind.x, p.wind.z);
      u.uEnergy.value = p.emissionForce;
      u.uScale.value = p.scale * 0.3;
      u.uOpacity.value = p.opacity;
      u.uEdgeSoftness.value = p.edgeSoftness;
      if (u.uWave) u.uWave.value = p.wave ? 1 : 0;
      if (u.uAudio) u.uAudio.value = self._audio;
      if (u.uBass) u.uBass.value = self._bass;
      // wave 网格保持正对相机不旋转: 重置之前累积的 rotation (否则网格斜 20° 像散点)
      if (!p.wave) self.points.rotation.y += 0.0004 + p.wind.x * 0.002;
      else self.points.rotation.y = 0;

      // 自适应降级: 2s 窗口均帧 < 30fps → DPR 降到 1 (一次性, 避免来回抖动)
      if (!self._degraded) {
        var nowMs = performance.now();
        if (!self._fpsT0) self._fpsT0 = nowMs;
        self._frames++;
        if (nowMs - self._fpsT0 >= 2000) {
          var fps = self._frames * 1000 / (nowMs - self._fpsT0);
          if (fps < 30) {
            self._degraded = true;
            if (self._bloomOn) self.setBloom(false); // 先关泛光后处理省 GPU
            if (self.renderer.getPixelRatio() > 1) {
              self.renderer.setPixelRatio(1);
              self._resize();
            }
          }
          self._frames = 0;
          self._fpsT0 = nowMs;
        }
      }
      // 泛光强度随音乐能量/节拍呼吸 (音乐联动发光)
      if (self._bloomOn && self._composer) {
        if (self._bloomPass) self._bloomPass.strength = 0.9 + self._audio * 0.5 + self._bass * 0.65;
        self._composer.render();
      } else {
        self.renderer.render(self.scene, self.camera);
      }
    }
    tick();
  };

  ParticleSystem.prototype._pause = function () {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._rafId = null;
  };
  ParticleSystem.prototype._resume = function () { this._start(); };

  /* ---- 公开 API ---- */
  ParticleSystem.prototype.setParams = function (newParams) {
    if (!newParams) return;
    var needsRebuildGeo = false;
    var needsRebuildMat = false;
    var needsUpdateAttr = false;

    for (var k in newParams) {
      if (!newParams.hasOwnProperty(k)) continue;
      var oldV = this.params[k];
      var newV = newParams[k];
      if (newV == null) continue;
      this.params[k] = newV;

      if (k === 'particleCount') needsRebuildGeo = true;
      else if (k === 'shape' || k === 'blendMode') needsRebuildMat = true;
      else if (k === 'wave' || k === 'spiral' || k === 'burst' || k === 'grid') needsRebuildGeo = true;
      else if (k === 'particleSize' || k === 'color' || k === 'color2' || k === 'colorBlend') needsRebuildGeo = true;
    }

    if (needsRebuildGeo) {
      this._buildGeometry();
      if (this.points) {
        this.points.geometry = this.geometry;
      }
    } else if (needsUpdateAttr) {
      if (this._positionsAttr) this._positionsAttr.needsUpdate = true;
    }
    if (needsRebuildMat) {
      this._buildMaterial();
      if (this.points) this.points.material = this.material;
    }
  };

  ParticleSystem.prototype.dispose = function () {
    this._pause();
    if (this._resizeHandler) window.removeEventListener('resize', this._resizeHandler);
    if (this._visibilityHandler) document.removeEventListener('visibilitychange', this._visibilityHandler);
    if (this.geometry) this.geometry.dispose();
    if (this.material) this.material.dispose();
    if (this._composer) {
      try {
        if (this._composer.renderTarget1) this._composer.renderTarget1.dispose();
        if (this._composer.renderTarget2) this._composer.renderTarget2.dispose();
      } catch (e) {}
      this._composer = null;
      this._bloomPass = null;
      this._bloomOn = false;
    }
    if (this.renderer) {
      this.renderer.dispose();
      if (this.canvas && this.canvasCreated && this.canvas.parentNode) {
        this.canvas.parentNode.removeChild(this.canvas);
      }
    }
    this.running = false;
  };

  /* ---- Fallback: 2D Canvas 粒子 ---- */
  ParticleSystem.prototype._initFallback = function () {
    var canvas = this.container;
    if (canvas.tagName !== 'CANVAS') {
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:1;';
      this.container.appendChild(canvas);
      this.canvasCreated = true;
    }
    this.canvas = canvas;
    this._fallback = true;
    this._fallbackParts = [];
    this._fallbackCtx = canvas.getContext('2d');
    var self = this;

    var resize = function () {
      var parent = canvas.parentElement || document.body;
      canvas.width = parent.clientWidth * (window.devicePixelRatio || 1);
      canvas.height = parent.clientHeight * (window.devicePixelRatio || 1);
      self._fallbackCtx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
    };
    resize();
    this._resizeHandler = resize;
    window.addEventListener('resize', resize);
    this._seedFallback();
    this._fallbackTick();
    this.running = true;
  };

  ParticleSystem.prototype._seedFallback = function () {
    this._fallbackParts = [];
    var n = Math.min(Math.round(this.params.particleCount * QUALITY), 3000); // 2D canvas 限 3k
    var c1 = hexToRgb(this.params.color);
    var c2 = hexToRgb(this.params.color2);
    for (var i = 0; i < n; i++) {
      this._fallbackParts.push({
        x: Math.random() * 2000 - 1000,
        y: Math.random() * 1200 - 600,
        z: Math.random() * 10 - 5,
        r: Math.random() * 4 + 0.5,
        vx: rand(-0.5, 0.5),
        vy: rand(-0.5, 0.5),
        ci: Math.random() < this.params.colorBlend ? c2 : c1,
        ph: Math.random() * Math.PI * 2
      });
    }
  };

  ParticleSystem.prototype._fallbackTick = function () {
    var self = this;
    function tick() {
      self._rafId = requestAnimationFrame(tick);
      if (!self._fallbackCtx) return;
      if (document.hidden) return;
      var ctx = self._fallbackCtx;
      var w = self.canvas.clientWidth;
      var h = self.canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      var t = performance.now() / 1000;
      var ae = window.__gtAudioEnergy;
      var boost = ae ? Math.min(1, (ae.bass || 0) * 1.4 + (ae.beat || 0) * 0.6) : 0;
      for (var i = 0; i < self._fallbackParts.length; i++) {
        var p = self._fallbackParts[i];
        p.x += p.vx + self.params.wind.x;
        p.y += p.vy - self.params.gravity.y * 2;
        if (p.x > w + 20) p.x = -20;
        if (p.x < -20) p.x = w + 20;
        if (p.y > h + 20) p.y = -20;
        if (p.y < -20) p.y = h + 20;
        var tw = 0.5 + 0.5 * Math.sin(t * 1.5 + p.ph);
        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + (p.ci.r * 255 | 0) + ',' + (p.ci.g * 255 | 0) + ',' + (p.ci.b * 255 | 0) + ',' + (tw * self.params.opacity).toFixed(3) + ')';
        ctx.arc(p.x, p.y, p.r * (1 + boost * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    tick();
  };

  /* ============================================================
   * 全局命名空间
   * ============================================================ */
  var GT = global.GT || (global.GT = {});
  GT.Particles = {
    create: function (container, opts) {
      return new ParticleSystem(container, opts);
    },
    getPreset: function (name, theme) {
      var p = PRESETS[name];
      if (!p) return null;
      var out = JSON.parse(JSON.stringify(p));
      var dark = theme ? theme === 'dark' : isDarkTheme();
      if (dark && DARK_TUNE[name]) {
        var tune = DARK_TUNE[name];
        for (var tk in tune) if (tune.hasOwnProperty(tk)) out[tk] = tune[tk];
      }
      // 补全分布标记字段: 否则从 galaxy/wave 切回 aurora 时旧的 spiral/wave 残留
      out.wave = !!out.wave;
      out.spiral = !!out.spiral;
      out.burst = !!out.burst;
      out.grid = !!out.grid;
      return out;
    },
    randomize: function (opts) {
      var shapes = ['soft-circle', 'hard-circle', 'square', 'diamond', 'heart', 'ring'];
      var presets = Object.keys(PRESETS);
      var base = PRESETS[presets[(Math.random() * presets.length) | 0]];
      return {
        particleCount: clamp(500 + Math.random() * 25000, 500, 100000) | 0,
        particleSize: clamp(Math.random() * 0.09 + 0.01, 0.005, 0.1),
        emissionForce: clamp(Math.random() * 8 + 0.5, 0.1, 10),
        shape: shapes[(Math.random() * shapes.length) | 0],
        edgeSoftness: Math.random(),
        color: '#' + ((Math.random() * 0xffffff) | 0).toString(16).padStart(6, '0'),
        color2: '#' + ((Math.random() * 0xffffff) | 0).toString(16).padStart(6, '0'),
        colorBlend: Math.random(),
        gravity: { x: 0, y: Math.random() * 0.3 - 0.15, z: 0 },
        wind: { x: (Math.random() - 0.5) * 0.2, z: (Math.random() - 0.5) * 0.2 },
        opacity: clamp(Math.random() * 0.4 + 0.6, 0.3, 1.0),
        blendMode: Math.random() > 0.3 ? 'additive' : 'normal',
        scale: base.scale
      };
    },
    PRESETS: PRESETS
  };

})(window);
