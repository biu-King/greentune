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
  var MAX_DPR = lowEnd ? 1 : 1.25;
  var QUALITY = lowEnd ? 0.55 : 1;
  var reducedMotion = false;
  try { reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  function isSmallScreen() { return (window.innerWidth || 1280) < 768; }
  function isTouch() { try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; } }
  // 按视口面积自适应粒子密度: 手机降密保帧率, 大屏适度加密保持观感
  // P0 2026-12-29 跨时代升级: 整体密度降 35% (基准等效面积 ×1.54), 低端机/reduced-motion 再降
  function densityFactor() {
    var area = (window.innerWidth || 1280) * (window.innerHeight || 800);
    var f = clamp(area / (1920 * 1080 * 1.54), 0.3, 0.9);
    if (reducedMotion) f *= 0.5;        // 减少动效偏好: 粒子数减半
    if (lowEnd) f *= 0.7;               // 低端机: 再降 30%
    return f;
  }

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
      // SR-particle 风格 3D 波浪点阵（默认最佳预设）
      // 按宽高比自适应行列 + shader 驱动 y 波浪起伏 + 柔和蓝青渐变 + 温和发光
      particleCount: 6400, particleSize: 0.055, emissionForce: 0.65,
      shape: 'soft-circle', edgeSoftness: 0.5,
      color: '#4f7cff', color2: '#1fb6c9', colorBlend: 0.5,
      gravity: { x: 0, y: 0, z: 0 }, wind: { x: 0, z: 0 },
      scale: 10, opacity: 0.85, blendMode: 'normal',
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
    },
    /* P1 2026-12-29: ins 雾蓝 —— 低饱和淡蓝白 / 慢速 / 低密度, 适合长时间观看 */
    'ins-fog': {
      particleCount: 1800, particleSize: 0.20, emissionForce: 0.35,
      shape: 'soft-circle', edgeSoftness: 0.7,
      color: '#c7dbf5', color2: '#e8f1fb', colorBlend: 0.5,
      gravity: { x: 0, y: -0.01, z: 0 }, wind: { x: 0.015, z: 0 },
      scale: 12, opacity: 0.6, blendMode: 'normal'
    }
  };

  /* 深色(默认)高对比调校: 黑底上用 additive 发光 + 更亮的蓝/青/紫渐变, 配合泛光让特效足够显眼。
     浅色主题(html[data-theme="light"])自动回退上面的浅底深色参数。 */
  /* 温和配色: 降低饱和度/亮度与整体透明度, 长时间观看不刺眼、不晃眼 */
  var DARK_TUNE = {
    aurora: { blendMode: 'additive', color: '#8aa2ff', color2: '#c4a8ff', opacity: 0.78, particleSize: 0.14, emissionForce: 0.65 },
    galaxy: { color: '#e4eaff', color2: '#ffe2b0', opacity: 0.82, particleSize: 0.13 },
    wave: { blendMode: 'additive', color: '#86a9ff', color2: '#93e3e6', opacity: 0.74, particleSize: 0.055, emissionForce: 0.6 },
    'heart-rain': { blendMode: 'additive', color: '#ffa6c2', color2: '#dcc0ff', opacity: 0.78, particleSize: 0.125 },
    fireworks: { blendMode: 'additive', color: '#ffd59a', color2: '#ffa8b6', opacity: 0.78, particleSize: 0.09 },
    'tech-grid': { blendMode: 'additive', color: '#8fdcd2', color2: '#b3bfff', opacity: 0.7, particleSize: 0.095 },
    /* ins-fog 深色下略提亮但保持低饱和雾蓝白质感 */
    'ins-fog': { blendMode: 'additive', color: '#9db8dd', color2: '#cdd9ec', opacity: 0.5, particleSize: 0.16 }
  };

  /* ============================================================
   * Shader 源码
   * ============================================================ */
  function buildVertexShader() {
    return [
      'attribute float aSize;',
      'attribute vec3 aColor;',
      'attribute float aSeed;',
      'attribute float aExtra;', // 1 = 副歌加密粒子 (平时不渲染, 仅高潮段淡入)
      'uniform float uTime;',
      'uniform vec3 uGravity;',
      'uniform vec2 uWind;',
      'uniform float uEnergy;',
      'uniform float uScale;',
      'uniform float uPixelRatio;',
      'uniform float uWave;',
      'uniform float uAudio;', // 音乐能量 (0..1): 音量越大, 律动越强
      'uniform float uBass;',  // 低频节拍脉冲 (0..1): 鼓点驱动
      'uniform float uHighFreq;', // 高频爆发 (0..1): 高音驱动星点闪烁
      'uniform vec2 uRipA;',   // 节拍涟漪槽 A: x=归一化半径, y=强度
      'uniform vec2 uRipB;',   // 节拍涟漪槽 B
      'uniform float uRippleR;', // 粒子分布最大半径 (涟漪归一化用)
      'uniform float uChorus;', // 副歌跃升 (0..1): 加密粒子淡入 + 轻微提亮
      'uniform vec4 uTapA;',    // L4 交互涟漪槽 A: xy=中心(NDC), z=半径, w=强度
      'uniform vec4 uTapB;',
      'uniform float uAspect;', // 视口宽高比, 校正 NDC 圆形
      'uniform float uLyric;',  // L5 歌词换行脉冲 (0..1 快起慢落): 波浪轻涌 + 粒子微提亮
      'uniform float uLyricFlow;', // L5.1 当前歌词行演唱电平 (0..1): 演唱期间波浪持续温和流动
      'uniform float uImm;',       // L6 沉浸播放页状态 (0..1 平滑): 开启歌词-粒子纵深联动',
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
      '  p.y += uWave * (1.0 + uAudio * 0.9 + uBass * 0.55 + uLyric * 0.6 + uLyricFlow * 0.32) * (sin(p.x * 0.9 + t * 1.6) * 1.0 + sin(p.x * 1.7 - t * 1.2) * 0.3);',
      '  // L6 沉浸页歌词纵深联动: wave 点阵沿 z 轴做与歌词进度/换行同相的纵浪, 近大远小形成纵深; 只动 z, xy 保持网格规则',
      '  float immPhase = uLyricFlow * 3.14159 + uLyric * 1.2;',
      '  p.z += uWave * uImm * (0.5 + uLyricFlow * 0.85 + uLyric * 0.7) * sin(p.y * 1.15 - t * 2.1 + immPhase) * 1.15;',
      '  // 非网格预设: 随节拍整体呼吸扩张 (以原点为中心)',
      '  p *= 1.0 + nz * (uBass * 0.09 + uAudio * 0.04);',
      '',
      '  // 节拍涟漪 (L2): 以画面中心为圆心向外扩散的柔光环; 只沿 z 抬起 + wave 面轻微隆起 + 放大提亮,',
      '  // 不改 wave 点阵 xy → 网格保持规则, 不会出现遮挡或异常光束',
      '  float rn = length(position.xy) / max(0.001, uRippleR);',
      '  float dA = rn - uRipA.x;',
      '  float dB = rn - uRipB.x;',
      '  float ring = min(1.0, uRipA.y * exp(-dA * dA * 60.0) + uRipB.y * exp(-dB * dB * 60.0));',
      '  p.z += ring * 1.6;',
      '  p.y += uWave * ring * 0.6;',
      '  p.xy += nz * ring * 0.3 * (position.xy / max(0.001, length(position.xy)));',
      '',
      '  // 噪声漂浮 (wave 时关闭, 保持网格整齐)',
      '  p.x += nz * sin(t * 0.4 + s * 2.1) * 0.25;',
      '  p.y += nz * cos(t * 0.35 + s * 1.7) * 0.2;',
      '  p.z += nz * sin(t * 0.3 + s * 2.8) * 0.22;',
      '',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
      '  float dist = -mv.z;',
      '  // L4 交互涟漪: 在裁剪空间按指针/触摸点计算扩散圆环 (aspect 校正为正圆)',
      '  vec4 clipPos = projectionMatrix * mv;',
      '  vec2 ndc = clipPos.xy / max(0.001, clipPos.w);',
      '  vec2 ap = vec2(ndc.x * uAspect, ndc.y);',
      '  float tdA = distance(ap, vec2(uTapA.x * uAspect, uTapA.y));',
      '  float tdB = distance(ap, vec2(uTapB.x * uAspect, uTapB.y));',
      '  float ga = (tdA - uTapA.z) * 9.0;',
      '  float gb = (tdB - uTapB.z) * 9.0;',
      '  float tRing = min(1.0, uTapA.w * exp(-ga * ga) + uTapB.w * exp(-gb * gb));',
      '  // 副歌加密粒子: 平时 reveal=0 (不渲染), 高潮段随 uChorus 淡入 → 密度提升且无突变',
      '  float reveal = mix(1.0, uChorus, aExtra);',
      '  // 高频轻微放大: wave 点阵保持规则感 (0.12), 非 wave 预设略明显 (0.35); L4 触摸环带内粒子温和放大',
      '  gl_PointSize = aSize * (1.0 + uEnergy * 0.32 + uAudio * 0.25 + uBass * 0.35 + uHighFreq * mix(0.35, 0.12, uWave) + ring * 0.6 + tRing * 0.5 + uLyric * 0.18 + uLyricFlow * 0.06 + uChorus * 0.08 - uImm * 0.04) * (300.0 / max(10.0, dist)) * uPixelRatio * reveal;',
      '  gl_Position = clipPos;',
      '  if (reveal < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; }',
      '  // wave 时亮度稳定不闪烁 (闪烁会破坏点阵规则感); 节拍/高频/涟漪/触摸/副歌脉冲温和提亮 (避免刺眼, 保持低饱和)',
      '  vAlpha = (mix(0.68 + 0.22 * sin(t * 1.2 + s), 0.72, uWave) + uBass * 0.12 + uAudio * 0.05 + uHighFreq * mix(0.18, 0.06, uWave) + ring * 0.30 + tRing * 0.24 + uLyric * 0.10 + uLyricFlow * 0.04 + uChorus * 0.06 - uImm * 0.05) * reveal;',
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
      'uniform float uTwinkle;',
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
      '  // wave 点阵关闭逐点闪烁 (mix=1 时恒为 1), 避免整屏细碎抖动显得卡顿',
      '  float tw = mix(1.0, 0.75 + 0.25 * sin(uTime * 1.5 + vSeed * 6.28), uTwinkle);',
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
    // 音频律动平滑值 (由 app.js 的 __gtAudioEnergy / __gtHighFreq 驱动)
    this._audio = 0;
    this._bass = 0;
    this._hi = 0; // 高频平滑值: 必须初始化, 否则 undefined 参与运算 → NaN 污染 shader 导致粒子整体不渲染
    // L2 节拍涟漪: 两个槽位循环复用 (同一时刻最多两圈涟漪), 由 app.js 的 beatSeq 事件触发
    this._beatSeq = 0;
    this._rip = [{ r: 1.5, a: 0 }, { r: 1.5, a: 0 }];
    this._ripI = 0;
    this._ripSpeed = 2;   // 归一化半径/秒 = 1 / 节拍周期 → 涟漪正好在下一拍抵达边缘
    this._lastT = 0;
    // L3 副歌跃升: 能量慢速滑动均值做基线, 高于基线一定比例即判定副歌
    this._eAvg = 0;
    this._eAvgInit = false;
    this._chorus = 0;
    this._rippleR = 1;
    // L4 指针/触摸交互涟漪: 双槽 {x,y 归一化设备坐标, r 半径, a 强度}, 点击/触摸时在触点绽放
    this._tap = [{ x: 0, y: 0, r: 1.5, a: 0 }, { x: 0, y: 0, r: 1.5, a: 0 }];
    this._tapI = 0;
    this._onTap = null;
    // L5 歌词随动: 换行事件计数 + 当前脉冲值 (快起慢落)
    this._lyricSeq = 0;
    this._lyric = 0;
    this._lyricFlow = 0; // L5.1 行内演唱电平平滑值
    this._imm = 0;       // L6 沉浸页状态平滑值
    // 自适应性能降级状态
    this._degraded = false;
    this._frames = 0;
    this._fpsT0 = 0;
    this._stage = 0;      // 0 全特效 / 1 关泛光 / 2 DPR=1 / 3 降粒子绘制量
    this.lastFps = 60;
    // 3D 指针视差 (相机 + 点阵微倾, 桌面端增强立体感)
    this._px = 0; this._py = 0; this._tx = 0; this._ty = 0;
    this._onPointer = null;
    this._resizeRaf = 0;
    this._ro = null;
    this._drawFrac = 1;
    this._perf = false;   // 用户「性能模式」: 关泛光/降密/DPR1/停止视差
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
      // 分布标记必须透传: 否则预设里的 wave/spiral/burst/grid 被丢弃, 点阵退化成普通球形
      wave: !!opts.wave,
      spiral: !!opts.spiral,
      burst: !!opts.burst,
      grid: !!opts.grid,
      heartMode: !!opts.heartMode,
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
    // resize 合并到每帧一次, 拖拽窗口/旋转屏幕不抖动
    this._resizeHandler = function () {
      if (self._resizeRaf) return;
      self._resizeRaf = requestAnimationFrame(function () {
        self._resizeRaf = 0;
        self._resize();
      });
    };
    this._visibilityHandler = function () {
      if (document.hidden) self._pause();
      else self._resume();
    };
    window.addEventListener('resize', this._resizeHandler);
    window.addEventListener('orientationchange', this._resizeHandler);
    document.addEventListener('visibilitychange', this._visibilityHandler);
    // 3D 视差: 指针位置驱动相机/点阵微动 (仅非触屏, 触屏不打扰)
    if (!isTouch()) {
      this._onPointer = function (e) {
        self._tx = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * 2;
        self._ty = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * 2;
      };
      window.addEventListener('pointermove', this._onPointer, { passive: true });
    }
    // L4 交互涟漪: 点击/触摸任意位置在触点绽放一圈柔环 (触屏也有反馈; 减少动效/性能模式关闭)
    this._onTap = function (e) {
      if (reducedMotion || self._perf || document.documentElement.hasAttribute('data-perf')) return;
      var w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      var tx = (e.clientX / w) * 2 - 1;
      var ty = -((e.clientY / h) * 2 - 1);
      var slot = self._tap[self._tapI];
      slot.x = tx; slot.y = ty; slot.r = 0; slot.a = 0.9;
      self._tapI = (self._tapI + 1) % 2;
    };
    window.addEventListener('pointerdown', this._onTap, { passive: true });
    // 容器尺寸变化监听 (布局变化/侧栏折叠也能自适应)
    if (window.ResizeObserver) {
      try {
        this._ro = new ResizeObserver(function () { self._resizeHandler(); });
        this._ro.observe(this.canvas.parentElement || document.body);
      } catch (e) {}
    }

    this._resize();
    this._start();
    this.running = true;
  };

  ParticleSystem.prototype._resize = function () {
    if (!this.renderer) return;
    var parent = this.canvas.parentElement || document.body;
    var w = Math.max(2, parent.clientWidth || window.innerWidth);
    var h = Math.max(2, parent.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.material && this.material.uniforms && this.material.uniforms.uPixelRatio) {
      this.material.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
      if (this.material.uniforms.uAspect) this.material.uniforms.uAspect.value = this.camera.aspect;
    }
    if (this._composer) {
      // 泛光后处理固定 1x 内部分辨率 (DPR2 下像素量减少 4 倍, 视觉几乎无损, FPS 明显提升)
      if (this._composer.setPixelRatio) this._composer.setPixelRatio(1);
      this._composer.setSize(w, h);
    }
    // 宽高比大幅变化 (横竖屏切换/窗口拉伸) 时重建 wave 网格行列, 保持点距均匀
    if (this.params && this.params.wave && this._waveAspect && this.points) {
      var curAspect = Math.max(0.35, Math.min(3.2, w / Math.max(1, h)));
      if (Math.abs(curAspect - this._waveAspect) / this._waveAspect > 0.25) {
        this._buildGeometry();
        this.points.geometry = this.geometry;
      }
    }
    this._fitScale(w, h);
  };

  /* 视口自适应: 任意宽高比下粒子画面都铺满且不被裁切 */
  ParticleSystem.prototype._fitScale = function (w, h) {
    if (!this.points) return;
    w = w || this.canvas.clientWidth || window.innerWidth || 1280;
    h = h || this.canvas.clientHeight || window.innerHeight || 800;
    var aspect = w / Math.max(1, h);
    var camZ = this.camera ? this.camera.position.z : 10;
    var fov = this.camera ? this.camera.fov : 55;
    var visH = 2 * Math.tan((fov * Math.PI / 180) / 2) * Math.abs(camZ);
    var visW = visH * aspect;
    if (this.params && this.params.wave) {
      // wave 点阵原始范围 x∈[-5.5,5.5], y∈[-4.7,4.7]; 横纵各自铺满视口 (配合按宽高比生成的网格,
      // 任意屏幕尺寸/宽高比下点阵密度均匀且不留白、不过度裁切)
      var sx = (visW / 11.0) * 1.04;
      var sy = (visH / 9.4) * 1.06;
      this.points.scale.set(sx, sy, 1);
    } else {
      // 立体分布: 竖屏/窄屏时整体收缩, 保证主体完整在视野内
      var s2 = Math.min(1.0, Math.min(visW / 8.8, visH / 8.0));
      s2 = Math.max(0.42, s2);
      this.points.scale.set(s2, s2, s2);
    }
  };

  /* ---- 开源泛光后处理: three.js UnrealBloomPass (MIT) ----
   * 黑底 + additive 粒子上叠加 HDR 泛光, 让特效在黑底更亮更显眼;
   * 渲染为不透明黑底 + canvas CSS mix-blend-mode:screen → 黑色视觉透明, 泛光叠在页面之上。
   * 低端机 / prefers-reduced-motion / 浅色主题 / 低帧率降级时自动关闭, 回退直接渲染。 */
  ParticleSystem.prototype._setupPost = function () {
    if (!THREE.EffectComposer || !THREE.RenderPass || !THREE.UnrealBloomPass) return;
    // 低端机 / 减少动效 / 浅色主题 / 手机窄屏: 默认关闭泛光后处理, 优先保帧率
    if (lowEnd || reducedMotion || !isDarkTheme() || isSmallScreen()) return;
    try {
      var w = this.canvas.parentElement ? (this.canvas.parentElement.clientWidth || window.innerWidth) : window.innerWidth;
      var h = this.canvas.parentElement ? (this.canvas.parentElement.clientHeight || window.innerHeight) : window.innerHeight;
      var composer = new THREE.EffectComposer(this.renderer);
      if (composer.setPixelRatio) composer.setPixelRatio(1);
      composer.addPass(new THREE.RenderPass(this.scene, this.camera));
      var bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), 0.45, 0.5, 0.12);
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
    if (dark && !this._composer && !this._degraded && !isSmallScreen()) this._setupPost();
    if (this._composer) this.setBloom(dark && !this._degraded && !lowEnd && !reducedMotion && !isSmallScreen());
  };

  /* 用户「性能模式」开关: 优先帧率 (关泛光 / 粒子数 55% / DPR1 / 关闭指针视差) */
  ParticleSystem.prototype.setPerfMode = function (on) {
    on = !!on;
    if (this._perf === on) return;
    this._perf = on;
    if (!this.renderer || !this.points) return;
    if (on) {
      this._degraded = true;
      this._stage = 4;
      this._drawFrac = 0.5;
      if (this._bloomOn) this.setBloom(false);
      if (this.renderer.getPixelRatio() > 1) this.renderer.setPixelRatio(1);
      this._tx = 0; this._ty = 0; this._px = 0; this._py = 0;
    } else {
      this._degraded = false;
      this._stage = 0;
      this._drawFrac = 1;
      var targetDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      if (this.renderer.getPixelRatio() < targetDpr) this.renderer.setPixelRatio(targetDpr);
    }
    this._buildGeometry();
    if (this.points) this.points.geometry = this.geometry;
    if (this.material && this.material.uniforms.uPixelRatio) {
      this.material.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    }
    this._resize();
    if (!on) {
      if (isDarkTheme() && !isSmallScreen() && !lowEnd && !reducedMotion) {
        if (!this._composer) this._setupPost();
        if (this._composer) this.setBloom(true);
      }
    }
  };

  ParticleSystem.prototype._buildGeometry = function () {
    var n = Math.max(200, Math.round(this.params.particleCount * QUALITY * densityFactor() * (this._perf ? 0.55 : 1)));
    // 手机端上限保护: 防止 DIY 把粒子数拉到 10 万导致重建缓冲卡顿/闪频
    if (isSmallScreen()) n = Math.min(n, 9000);
    if (this.params.wave) {
      // 按视口宽高比分配行列: 竖屏多行少列 / 宽屏多列少行 → 屏幕点距横纵一致, 不糊也不空
      var vpAspect = (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 800);
      vpAspect = Math.max(0.35, Math.min(3.2, vpAspect));
      var cols = Math.max(16, Math.round(Math.sqrt(n * vpAspect)));
      var rows = Math.max(16, Math.round(n / cols));
      n = cols * rows;
      this._waveCols = cols;
      this._waveRows = rows;
      this._waveAspect = vpAspect;
    }
    // L3 副歌加密粒子: 追加在基础粒子之后, 平时不渲染 (shader 里 aExtra=1 → reveal=0),
    // 高潮段淡入 → 密度提升而基础画面 (nonZeroPx / 点阵规则) 保持不变。性能模式不追加。
    var nBase = n;
    var nExtra = this._perf ? 0 : Math.min(Math.round(nBase * 0.22), 2600);
    n = nBase + nExtra;
    this._positions = new Float32Array(n * 3);
    this._colors = new Float32Array(n * 3);
    this._sizes = new Float32Array(n);
    this._seeds = new Float32Array(n);
    this._extra = new Float32Array(n);
    // 缓存每颗粒子的随机基准, 调色/调大小可原地更新 attribute, 无需整块重建几何体
    this._colorT = new Float32Array(n);
    this._bright = new Float32Array(n);
    this._sizeBase = new Float32Array(n);
    var maxR = 0.001;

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
        // 3D 波浪网格 (SR-particle 风格): 按宽高比自适应行列的 XY 点阵 + 倾斜透视, shader 驱动波浪起伏
        // 注意 double scale: 下面 pos = x*scale*0.3, shader 里又 ×uScale(=scale*0.3) → 总 ×9
        var wcols = this._waveCols || Math.ceil(Math.sqrt(nBase));
        var wrows = this._waveRows || wcols;
        var wgx, wgy;
        if (i >= nBase) {
          // 副歌加密粒子: 落在 2x2 网格块中心 (与基础点错开半格) → 规则子点阵, 不与基础点重合
          var ecols = Math.max(2, Math.floor(wcols / 2));
          var erows = Math.max(2, Math.floor(wrows / 2));
          var j = (i - nBase) % (ecols * erows);
          wgx = ((j % ecols) * 2 + 0.5) / Math.max(1, wcols - 1) - 0.5;
          wgy = (Math.floor(j / ecols) * 2 + 0.5) / Math.max(1, wrows - 1) - 0.5;
        } else {
          wgx = (i % wcols) / Math.max(1, wcols - 1) - 0.5;
          wgy = Math.floor(i / wcols) / Math.max(1, wrows - 1) - 0.5;
        }
        x = wgx * 1.22;
        y = wgy * 1.05;
        z = 0; // 平整网格: 深度随机会让点阵透视糊掉, 看不出规则网格
      } else if (this.params.grid) {
        // 网格分布
        var gs = Math.sqrt(nBase);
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
      // 涟漪归一化半径: 取分布最大半径 (xy 平面), shader 里 rn = length(position.xy) / uRippleR
      var rr = Math.sqrt(this._positions[i * 3] * this._positions[i * 3] + this._positions[i * 3 + 1] * this._positions[i * 3 + 1]);
      if (rr > maxR) maxR = rr;
      this._extra[i] = i >= nBase ? 1 : 0;

      var rawT = (this.params.wave && typeof wgx === 'number') ? (wgx + 0.5) : r1;
      this._colorT[i] = rawT;
      var cb = this.params.wave ? rawT : (rawT * blend + (1 - rawT) * (1 - blend));
      var br = rand(0.7, 1.0);
      this._bright[i] = br;
      this._colors[i * 3] = lerp(c1.r, c2.r, cb) * br;
      this._colors[i * 3 + 1] = lerp(c1.g, c2.g, cb) * br;
      this._colors[i * 3 + 2] = lerp(c1.b, c2.b, cb) * br;

      var sb = rand(0.6, 1.6);
      this._sizeBase[i] = sb;
      this._sizes[i] = this.params.particleSize * sb * (1 + this.params.emissionForce * 0.1);
      this._seeds[i] = Math.random();
    }

    if (this.geometry) this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this._positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this._colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this._sizes, 1));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(this._seeds, 1));
    this.geometry.setAttribute('aExtra', new THREE.BufferAttribute(this._extra, 1));
    this._rippleR = Math.max(0.5, maxR);
    if (this._drawFrac < 1) this.geometry.setDrawRange(0, Math.max(200, Math.floor(n * this._drawFrac)));
    this._fitScale();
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
        uHighFreq: { value: 0 },
        uRipA: { value: new THREE.Vector2(1.5, 0) },
        uRipB: { value: new THREE.Vector2(1.5, 0) },
        uRippleR: { value: this._rippleR || 1 },
        uChorus: { value: 0 },
        uTapA: { value: new THREE.Vector4(0, 0, 1.5, 0) },
        uTapB: { value: new THREE.Vector4(0, 0, 1.5, 0) },
        uLyric: { value: 0 },
        uLyricFlow: { value: 0 },
        uImm: { value: 0 },
        uAspect: { value: (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 800) },
        uOpacity: { value: this.params.opacity },
        uEdgeSoftness: { value: this.params.edgeSoftness },
        uTwinkle: { value: this.params.wave ? 0 : 1 }
      },
      vertexShader: buildVertexShader(),
      fragmentShader: buildFragmentShader(this.params.shape),
      transparent: true,
      depthWrite: false,
      blending: blend
    });
  };

  ParticleSystem.prototype._start = function () {
    if (this._rafId) return; // 防止重复启动多个 rAF 循环
    var self = this;
    // P0 2026-12-29: reduced-motion / 低端机 主动降帧到 ~30fps (隔帧渲染), 省 GPU/电量
    var frameSkip = (reducedMotion || lowEnd) ? 2 : 1;
    self._frameCount = 0;
    function tick() {
      self._rafId = requestAnimationFrame(tick);
      if (!self.renderer || !self.material) return;
      if (document.hidden) return;
      self._frameCount++;
      if (frameSkip > 1 && (self._frameCount % frameSkip !== 0)) return;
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
      if (u.uHighFreq) {
        // 减少动效 / 性能模式: 高频驱动关闭, 保持静态点阵
        var hf = (reducedMotion || self._perf) ? 0
               : (typeof window.__gtHighFreq === 'function' ? window.__gtHighFreq() : 0);
        self._hi += (hf - self._hi) * 0.12; // 指数平滑防抖动
        u.uHighFreq.value = self._hi;
      }

      // L2 节拍涟漪 + L3 副歌跃升 (减少动效 / 性能模式 / data-perf 下全部关闭)
      var dt = self._lastT ? clamp(t - self._lastT, 0, 0.1) : 0.016;
      self._lastT = t;
      var fxOn = !reducedMotion && !self._perf && !document.documentElement.hasAttribute('data-perf');
      var seq = (ae && ae.beatSeq) || 0;
      if (seq !== self._beatSeq) {
        self._beatSeq = seq;
        if (fxOn) {
          // 每拍放出一圈涟漪, 扩散速度 = 1/BPM 周期 → 正好在下一拍抵达边缘
          var per = (ae && ae.bpmPeriod) || 0.5;
          var slot = self._rip[self._ripI];
          slot.r = 0;
          slot.a = clamp(0.75 + ((ae && ae.bass) || 0) * 0.35, 0.7, 1.0);
          self._ripI = (self._ripI + 1) % 2;
          self._ripSpeed = 1 / Math.max(0.25, per);
        }
      }
      if (!fxOn) { self._rip[0].a = 0; self._rip[1].a = 0; }
      for (var ri = 0; ri < 2; ri++) {
        var rp = self._rip[ri];
        if (rp.a > 0) { rp.r += dt * self._ripSpeed; if (rp.r > 1.45) rp.a = 0; }
      }
      if (u.uRipA) u.uRipA.value.set(self._rip[0].r, self._rip[0].a * Math.max(0, 1 - self._rip[0].r / 1.45));
      if (u.uRipB) u.uRipB.value.set(self._rip[1].r, self._rip[1].a * Math.max(0, 1 - self._rip[1].r / 1.45));
      if (u.uRippleR) u.uRippleR.value = self._rippleR || 1;
      // L4 交互涟漪扩散/衰减 (半径单位为半屏高; 到达 1.35 后消亡)
      var tapSpeed = 1.7;
      for (var ti = 0; ti < 2; ti++) {
        var tp = self._tap[ti];
        if (!fxOn) { tp.a = 0; }
        else if (tp.a > 0) { tp.r += dt * tapSpeed; if (tp.r > 1.35) tp.a = 0; }
      }
      if (u.uTapA) u.uTapA.value.set(self._tap[0].x, self._tap[0].y, self._tap[0].r, self._tap[0].a * Math.max(0, 1 - self._tap[0].r / 1.35));
      if (u.uTapB) u.uTapB.value.set(self._tap[1].x, self._tap[1].y, self._tap[1].r, self._tap[1].a * Math.max(0, 1 - self._tap[1].r / 1.35));
      // L5 歌词随动: 监听到换行行事件 → 脉冲置 1; 帧率无关指数衰减 (约 0.7s 落到 0.05); 门控关闭时不触发
      var lfx = window.__gtLyricFx;
      if (lfx && lfx.lineSeq !== self._lyricSeq) {
        self._lyricSeq = lfx.lineSeq;
        if (fxOn) self._lyric = 1;
      }
      self._lyric += (0 - self._lyric) * Math.min(1, dt * 4.2);
      if (u.uLyric) u.uLyric.value = self._lyric;
      // L5.1 行内进度持续随动: 仅在播放且门控开启时保持温和演唱电平 (0.30~1.0 随行进度), 否则平滑回落
      var flowTarget = 0;
      if (fxOn && lfx && lfx.active && ae && ae.playing) {
        flowTarget = 0.3 + 0.7 * clamp(lfx.progress || 0, 0, 1);
      }
      self._lyricFlow += (flowTarget - self._lyricFlow) * Math.min(1, dt * 3.0);
      if (u.uLyricFlow) u.uLyricFlow.value = self._lyricFlow;
      // L6 沉浸播放页纵深联动: html.imm-open 由 openImmersive/closeImmersive 同步维护 (退场延迟 380ms 与动画匹配)
      var immTarget = 0;
      if (fxOn && document.documentElement.classList.contains('imm-open')) immTarget = 1;
      self._imm += (immTarget - self._imm) * Math.min(1, dt * 3.2);
      if (u.uImm) u.uImm.value = self._imm;
      // 副歌判定: 能量高于慢速滑动均值(约 3s) 25% 且基线/绝对值够大 → 快起慢落, 避免频繁抖动
      // 基线只在播放时更新 (暂停不衰减到 0), 否则每次起播都会误判成副歌
      var playing = !!(ae && ae.playing);
      if (playing) {
        if (!self._eAvgInit) { self._eAvg = tgtE; self._eAvgInit = true; }
        else self._eAvg += (tgtE - self._eAvg) * 0.005;
      }
      var chT = (fxOn && playing && self._eAvg > 0.1 && self._audio > 0.2 && self._audio > self._eAvg * 1.25) ? 1 : 0;
      self._chorus += (chT - self._chorus) * (chT > self._chorus ? 0.07 : 0.03);
      if (u.uChorus) u.uChorus.value = self._chorus;
      if (u.uTwinkle) u.uTwinkle.value = p.wave ? 0 : 1;

      // 3D 指针视差: 相机与点阵缓慢跟随 (指数平滑, 无突变; 性能模式关闭视差)
      if (self._perf) { self._tx = 0; self._ty = 0; }
      self._px += (self._tx - self._px) * 0.045;
      self._py += (self._ty - self._py) * 0.045;
      if (self.camera) {
        self.camera.position.x = self._px * 0.42;
        self.camera.position.y = -self._py * 0.28;
        self.camera.lookAt(0, 0, 0);
      }
      if (p.wave) {
        // 波浪点阵微倾成 3D 透视平面 + 跟随指针轻微摆动 (保持网格清晰, 但不再是纯 2D 平面)
        self.points.rotation.x = -0.16 + self._py * 0.055;
        self.points.rotation.y = self._px * 0.11;
        self.points.rotation.z = 0;
      } else {
        self.points.rotation.y += 0.0004 + p.wind.x * 0.002;
        self.points.rotation.x = self._py * 0.12;
      }

      // 三段自适应降级 (1.5s 窗口均帧): 1 关泛光 → 2 DPR=1 → 3 降低粒子绘制量 (性能模式跳过)
      var nowMs = performance.now();
      if (!self._fpsT0) self._fpsT0 = nowMs;
      self._frames++;
      if (!self._perf && nowMs - self._fpsT0 >= 1500) {
        var fps = self._frames * 1000 / (nowMs - self._fpsT0);
        self.lastFps = fps;
        if (fps < 55 && self._stage < 1 && self._bloomOn) {
          self._stage = 1;
          self._degraded = true;
          self.setBloom(false);
        } else if (fps < 42 && self._stage < 2) {
          self._stage = 2;
          self._degraded = true;
          if (self._bloomOn) self.setBloom(false);
          if (self.renderer.getPixelRatio() > 1) {
            self.renderer.setPixelRatio(1);
            self._resize();
          }
        } else if (fps < 34 && self._stage < 3) {
          self._stage = 3;
          self._degraded = true;
          self._drawFrac = 0.62;
          if (self.geometry) {
            var total = self.geometry.attributes.position ? self.geometry.attributes.position.count : 0;
            if (total) self.geometry.setDrawRange(0, Math.max(200, Math.floor(total * self._drawFrac)));
          }
        } else if (fps < 26 && self._stage < 4) {
          self._stage = 4;
          self._degraded = true;
          self._drawFrac = 0.4;
          if (self.geometry) {
            var total2 = self.geometry.attributes.position ? self.geometry.attributes.position.count : 0;
            if (total2) self.geometry.setDrawRange(0, Math.max(200, Math.floor(total2 * self._drawFrac)));
          }
        }
        self._frames = 0;
        self._fpsT0 = nowMs;
      }
      // 泛光强度随音乐能量/节拍/副歌呼吸 (音乐联动发光, 副歌只温和上浮 0.12, 不过曝)
      if (self._bloomOn && self._composer) {
        if (self._bloomPass) self._bloomPass.strength = 0.42 + self._audio * 0.22 + self._bass * 0.28 + self._chorus * 0.12;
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
  /* 原地更新颜色 attribute (调色/颜色混合不再重建整个几何体, 消除手机端闪频卡顿) */
  ParticleSystem.prototype._updateColors = function () {
    if (!this.geometry || !this._colorT) return;
    var attr = this.geometry.attributes.aColor;
    if (!attr) return;
    var arr = attr.array;
    var c1 = hexToRgb(this.params.color), c2 = hexToRgb(this.params.color2);
    var blend = this.params.colorBlend;
    var isWave = !!this.params.wave;
    var n = this._colorT.length;
    for (var i = 0; i < n; i++) {
      var rawT = this._colorT[i];
      var cb = isWave ? rawT : (rawT * blend + (1 - rawT) * (1 - blend));
      var br = this._bright ? this._bright[i] : 1;
      arr[i * 3] = lerp(c1.r, c2.r, cb) * br;
      arr[i * 3 + 1] = lerp(c1.g, c2.g, cb) * br;
      arr[i * 3 + 2] = lerp(c1.b, c2.b, cb) * br;
    }
    attr.needsUpdate = true;
  };

  /* 原地更新粒子大小 attribute */
  ParticleSystem.prototype._updateSizes = function () {
    if (!this.geometry || !this._sizeBase) return;
    var attr = this.geometry.attributes.aSize;
    if (!attr) return;
    var arr = attr.array;
    var factor = 1 + (this.params.emissionForce || 0) * 0.1;
    var n = this._sizeBase.length;
    for (var i = 0; i < n; i++) arr[i] = this.params.particleSize * this._sizeBase[i] * factor;
    attr.needsUpdate = true;
  };

  ParticleSystem.prototype.setParams = function (newParams) {
    if (!newParams) return;
    var needsRebuildGeo = false;
    var needsRebuildMat = false;
    var needsColors = false;
    var needsSizes = false;
    var changed = false;

    for (var k in newParams) {
      if (!Object.prototype.hasOwnProperty.call(newParams, k)) continue;
      var oldV = this.params[k];
      var newV = newParams[k];
      if (newV == null) continue;
      if (k === 'gravity' || k === 'wind') {
        if (oldV && newV && oldV.x === newV.x && oldV.y === newV.y && oldV.z === newV.z) continue;
        this.params[k] = newV;
        changed = true;
        continue;
      }
      // 值未变化 → 跳过, 避免切页/换主题时无意义重建几何体造成闪频
      if (oldV === newV) continue;
      this.params[k] = newV;
      changed = true;

      if (k === 'particleCount') needsRebuildGeo = true;
      else if (k === 'shape' || k === 'blendMode') needsRebuildMat = true;
      else if (k === 'wave' || k === 'spiral' || k === 'burst' || k === 'grid') { needsRebuildGeo = true; needsRebuildMat = true; }
      else if (k === 'color' || k === 'color2' || k === 'colorBlend') needsColors = true;
      else if (k === 'particleSize' || k === 'emissionForce') needsSizes = true;
    }

    if (!changed) return;

    if (needsRebuildGeo) {
      this._buildGeometry();
      if (this.points) this.points.geometry = this.geometry;
    } else {
      if (needsColors) this._updateColors();
      if (needsSizes) this._updateSizes();
    }
    if (needsRebuildMat) {
      this._buildMaterial();
      if (this.points) this.points.material = this.material;
    }
    if (needsRebuildGeo) this._fitScale();
  };

  ParticleSystem.prototype.dispose = function () {
    this._pause();
    if (this._resizeRaf) { cancelAnimationFrame(this._resizeRaf); this._resizeRaf = 0; }
    if (this._resizeHandler) {
      window.removeEventListener('resize', this._resizeHandler);
      window.removeEventListener('orientationchange', this._resizeHandler);
    }
    if (this._onPointer) window.removeEventListener('pointermove', this._onPointer);
    if (this._onTap) window.removeEventListener('pointerdown', this._onTap);
    if (this._ro) { try { this._ro.disconnect(); } catch (e) {} this._ro = null; }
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
