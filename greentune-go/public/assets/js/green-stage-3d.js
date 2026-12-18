/* ============================================================================
 * GreenTune 3D Visualizer — 基于 Mineradio 核心库（Three.js r128 + GSAP 3）
 * ----------------------------------------------------------------------------
 * 设计思路:
 *   - 不替换现有 Canvas 2D stage.js，而是叠加一层 WebGL 3D 粒子场
 *   - 当 Three.js 可用时自动激活，不可用时回退到 2D（零侵入）
 *   - 纯 ES5 兼容写法，无框架依赖，直接 CDN 引入即可
 *   - 粒子数上限 800（WebGL 轻松 hold 住，比 2D 的 50/70 提升 10 倍）
 * ========================================================================== */
(function (w) {
  if (!w.THREE) { console.warn('[GreenTune 3D] Three.js not found, skipping'); return; }
  var GT3D = w.GT3D = { active: false };

  var scene, camera, renderer, points, particles;
  var audioData = new Uint8Array(128);  // 频谱输入
  var rafId = 0, lastT = 0;
  var target = new THREE.Vector3(0, 0, 0);
  var time = 0;
  var particleCount = 600;

  /* ---------------- 初始化 ---------------- */
  GT3D.init = function (container) {
    if (GT3D.active) return;
    var el = typeof container === 'string' ? document.querySelector(container) : container;
    if (!el) { console.warn('[GreenTune 3D] container not found'); return; }

    try {
      // Scene
      scene = new THREE.Scene();
      // Camera
      camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
      camera.position.set(0, 0, 55);
      camera.lookAt(0, 0, 0);
      // Renderer
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(0x000000, 0);  // 透明背景，让底层 Canvas 2D 透上来
      el.appendChild(renderer.domElement);
      // 让 3D canvas 覆盖在 2D canvas 之上
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;';

      // Particles — 球体分布 + 随机颜色
      var geo = new THREE.BufferGeometry();
      var pos = new Float32Array(particleCount * 3);
      var col = new Float32Array(particleCount * 3);
      var baseR = 18;
      for (var i = 0; i < particleCount; i++) {
        // 球面分布（均匀）
        var u = Math.random(), v = Math.random();
        var theta = 2 * Math.PI * u;
        var phi = Math.acos(2 * v - 1);
        var r = baseR * (0.6 + Math.random() * 0.8);
        pos[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
        pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        pos[i * 3 + 2] = r * Math.cos(phi);
        // Ins风 + 韩风 调色盘（粉紫/珊瑚/奶油/雾霾蓝）
        var palettes = [
          [0.82, 0.65, 0.95],  // 粉紫
          [0.93, 0.45, 0.60],  // 珊瑚/玫红
          [1.00, 0.98, 0.92],  // 奶油白
          [0.58, 0.85, 0.90],  // 雾霾蓝
          [0.98, 0.75, 0.30],  // 暖金
        ];
        var p = palettes[i % palettes.length];
        col[i * 3]     = p[0];
        col[i * 3 + 1] = p[1];
        col[i * 3 + 2] = p[2];
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color',    new THREE.BufferAttribute(col, 3));

      // PointsMaterial — 圆形点 + 柔和发光
      var mat = new THREE.PointsMaterial({
        size: 0.55,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      points = new THREE.Points(geo, mat);
      scene.add(points);

      GT3D.active = true;
      GT3D.resize();
      window.addEventListener('resize', GT3D.resize);
      start();  // ⚠️ 必须直接调内部 start()，不是 GT3D.start()
      console.log('[GreenTune 3D] Three.js scene ready —', particleCount, 'particles');
    } catch (e) {
      console.warn('[GreenTune 3D] init failed:', e.message);
    }
  };

  /* ---------------- resize ---------------- */
  GT3D.resize = function () {
    if (!renderer) return;
    var el = renderer.domElement.parentElement;
    if (!el) return;
    var w = el.clientWidth || 800, h = el.clientHeight || 600;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  /* ---------------- 音频数据输入（从 fx.js AnalyserNode 取） ---------------- */
  GT3D.setAudioData = function (data) {
    if (data && data.length === audioData.length) {
      audioData.set(data);
    }
  };

  /* ---------------- 播放状态 ---------------- */
  GT3D.setPlaying = function (b) { GT3D._playing = !!b; };
  GT3D.setLightweight = function (b) { GT3D._lightweight = !!b; };

  /* ---------------- 循环 ---------------- */
  function start() {
    if (rafId) return;
    lastT = performance.now();
    tick();
  }
  function stop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }
  function tick() {
    rafId = requestAnimationFrame(tick);
    if (!GT3D.active || !renderer) return;
    if (document.hidden) { lastT = performance.now(); return; }

    var now = performance.now();
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;

    // 音频能量（取低频段平均）
    var bass = 0, treble = 0;
    for (var i = 0; i < 16; i++) bass += audioData[i];
    for (var j = 60; j < audioData.length; j++) treble += audioData[j];
    bass   = bass / 16 / 255;
    treble = treble / 68 / 255;
    var energy = bass * 0.7 + treble * 0.3;

    // 相机呼吸 + 旋转
    camera.position.x = Math.sin(time * 0.15) * 2.5;
    camera.position.y = Math.sin(time * 0.22) * 1.8;
    camera.position.z = 52 + bass * 18 * (1 - (GT3D._lightweight ? 0.5 : 0));
    camera.lookAt(0, 0, 0);

    // 粒子场整体旋转（GSAP-like easing 手动实现）
    points.rotation.y += dt * (0.18 + energy * 0.35);
    points.rotation.x  = Math.sin(time * 0.25) * 0.12;

    // 每个粒子的脉冲 + 呼吸（按频率驱动）
    var pos = points.geometry.attributes.position.array;
    var isLite = !!GT3D._lightweight;
    var drawEvery = isLite ? 2 : 1;  // 轻量模式跳一半
    for (var k = 0; k < particleCount; k += drawEvery) {
      var idx = k * 3;
      var freqIdx = Math.floor((k / particleCount) * audioData.length);
      var amp = audioData[freqIdx] / 255;  // 0..1
      var pulse = 1 + amp * (2.2 - (isLite ? 1.2 : 0));  // 重音时膨胀
      var breathe = 1 + Math.sin(time * 1.8 + k * 0.13) * 0.08;
      // 原始方向归一化
      var ox = pos[idx], oy = pos[idx + 1], oz = pos[idx + 2];
      var len = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
      var nx = ox / len, ny = oy / len, nz = oz / len;
      // 从 baseR 方向按 pulse*breathe 缩放
      var baseR2 = 18;
      pos[idx]     = nx * baseR2 * pulse * breathe * (0.6 + Math.random() * 0.02);
      pos[idx + 1] = ny * baseR2 * pulse * breathe * (0.6 + Math.random() * 0.02);
      pos[idx + 2] = nz * baseR2 * pulse * breathe * (0.6 + Math.random() * 0.02);
    }
    points.geometry.attributes.position.needsUpdate = true;

    // 重音爆发 — 瞬间放大 + 颜色轻微 shift
    if (bass > 0.55 && Math.random() < 0.06) {
      gsapKick();
    }

    renderer.render(scene, camera);
  }

  /* ---------------- GSAP 重音爆发 ---------------- */
  function gsapKick() {
    if (!window.gsap) return;
    try {
      var mat = points.material;
      gsap.to(camera.position, { z: 42, duration: 0.18, ease: 'power2.out',
        onComplete: function () {
          gsap.to(camera.position, { z: 52, duration: 0.35, ease: 'power2.inOut' });
        }});
      gsap.to(mat, { opacity: 1.0, duration: 0.12, ease: 'power1.out',
        onComplete: function () { gsap.to(mat, { opacity: 0.85, duration: 0.4 }); }});
    } catch (e) {}
  }

  /* ---------------- 清理 ---------------- */
  GT3D.dispose = function () {
    stop();
    if (points) {
      points.geometry.dispose();
      points.material.dispose();
      scene.remove(points);
      points = null;
    }
    if (renderer) {
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer = null;
    }
    window.removeEventListener('resize', GT3D.resize);
    GT3D.active = false;
  };

})(window);

/* ============================================================================
 * GreenTune 3D — 与现有 stage.js / app.js 集成桥接
 * ========================================================================== */
(function () {
  var tryCount = 0;
  function tryMount() {
    tryCount++;
    if (!window.GT3D || !window.GT3D.init) {
      if (tryCount < 20) return setTimeout(tryMount, 100);
      return;
    }

    // 1. 沉浸模式 canvas 就位时自动挂载 Three.js 3D 层
    var immEl = document.getElementById('immStageCanvas') ||
                document.getElementById('immCanvas');
    if (immEl && immEl.parentElement) {
      GT3D.init(immEl.parentElement);
      GT3D.setLightweight(true);  // 先从轻量模式开始，后续可动态切换
    }

    // 2. 从 fx.js AudioContext 取音频数据
    function bindAudio() {
      if (!window.GT || !window.GT.FX) return setTimeout(bindAudio, 200);
      // 代理到 fx.js 已有的 AnalyserNode
      var origSync = (window.GT.Stage && window.GT.Stage._sync);
      // 每隔 60ms 抓一次频谱喂给 3D
      setInterval(function () {
        try {
          var an = (window.GT && window.GT.FX && window.GT.FX.audio && window.GT.FX.audio.analyser);
          if (an && GT3D.active) {
            var buf = new Uint8Array(an.frequencyBinCount);
            an.getByteFrequencyData(buf);
            GT3D.setAudioData(buf.slice(0, 128));
          }
        } catch (e) {}
      }, 60);
    }
    bindAudio();

    console.log('[GreenTune 3D] mount complete — Three.js + GSAP WebGL particle field active');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryMount);
  } else {
    tryMount();
  }
})();
