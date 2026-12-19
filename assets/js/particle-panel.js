/* ============================================================
 * GreenTune · Particle DIY Panel
 * 毛玻璃风格 / 右侧滑出 / F 键唤起
 * 实时调参：不重建几何体，只更新 attribute
 * ============================================================ */
(function (global) {
  'use strict';

  var PANEL_HTML = [
    '<div class="gt-particle-panel" id="gtParticlePanel" aria-hidden="true">',
    '  <div class="gt-panel__header">',
    '    <div class="gt-panel__title">',
    '      <span class="gt-panel__dot"></span>',
    '      <span>粒子 DIY Studio</span>',
    '    </div>',
    '    <div class="gt-panel__fps" id="gtPanelFps">— FPS</div>',
    '    <button class="gt-panel__close" id="gtPanelClose" type="button" aria-label="关闭">×</button>',
    '  </div>',
    '',
    '  <div class="gt-panel__body">',
    '',
    '    <!-- 预设 -->',
    '    <section class="gt-panel__section">',
    '      <div class="gt-panel__section-title">预设</div>',
    '      <div class="gt-panel__row">',
    '        <select class="gt-panel__select" id="gtPresetSelect">',
    '          <option value="wave" selected>波浪 Wave（默认）</option>',
    '          <option value="aurora">极光 Aurora</option>',
    '          <option value="galaxy">银河 Galaxy</option>',
    '          <option value="heart-rain">心雨 Heart-Rain</option>',
    '          <option value="fireworks">烟花 Fireworks</option>',
    '          <option value="tech-grid">科技网格 Tech-Grid</option>',
    '          <optgroup label="音乐可视化 · Vissonance 开源">',
    '            <option value="vv:iris">Iris 环形脉冲</option>',
    '            <option value="vv:barred">Barred 律动频谱</option>',
    '            <option value="vv:tricentric">Tricentric 三色律动</option>',
    '            <option value="vv:fracture">Fracture 碎片光场</option>',
    '            <option value="vv:silk">Silk 丝滑流光</option>',
    '            <option value="vv:siphon">Siphon 流光漩涡</option>',
    '            <option value="vv:hillfog">HillFog 雾丘波形</option>',
    '          </optgroup>',
    '        </select>',
    '        <button class="gt-panel__btn gt-panel__btn--random" id="gtRandomBtn" type="button" title="随机生成">🎲</button>',
    '      </div>',
    '    </section>',
    '',
    '    <!-- 形状 -->',
    '    <section class="gt-panel__section">',
    '      <div class="gt-panel__section-title">粒子形状</div>',
    '      <div class="gt-panel__shapes" id="gtShapeBtns">',
    '        <button class="gt-shape is-active" data-shape="soft-circle" type="button" title="柔光圆">',
    '          <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="currentColor"/></svg>',
    '          <span>柔光</span>',
    '        </button>',
    '        <button class="gt-shape" data-shape="hard-circle" type="button" title="硬边圆">',
    '          <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    '          <span>硬圆</span>',
    '        </button>',
    '        <button class="gt-shape" data-shape="square" type="button" title="方形">',
    '          <svg viewBox="0 0 32 32"><rect x="7" y="7" width="18" height="18" fill="currentColor"/></svg>',
    '          <span>方形</span>',
    '        </button>',
    '        <button class="gt-shape" data-shape="diamond" type="button" title="菱形">',
    '          <svg viewBox="0 0 32 32"><polygon points="16,4 28,16 16,28 4,16" fill="currentColor"/></svg>',
    '          <span>菱形</span>',
    '        </button>',
    '        <button class="gt-shape" data-shape="heart" type="button" title="心形">',
    '          <svg viewBox="0 0 32 32"><path d="M16 27s-11-6.5-11-14a7 7 0 0 1 11-5.2A7 7 0 0 1 27 13c0 7.5-11 14-11 14z" fill="currentColor"/></svg>',
    '          <span>心形</span>',
    '        </button>',
    '        <button class="gt-shape" data-shape="ring" type="button" title="环形">',
    '          <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="4"/></svg>',
    '          <span>环形</span>',
    '        </button>',
    '      </div>',
    '    </section>',
    '',
    '    <!-- 数量与大小 -->',
    '    <section class="gt-panel__section">',
    '      <div class="gt-panel__section-title">基础参数</div>',
    '      <div class="gt-panel__sliders">',
    '        <div class="gt-slider">',
    '          <div class="gt-slider__label"><span>粒子数量</span><span class="gt-slider__val" data-key="particleCount">2000</span></div>',
    '          <input type="range" min="100" max="100000" step="100" value="2000" data-param="particleCount">',
    '        </div>',
    '        <div class="gt-slider">',
    '          <div class="gt-slider__label"><span>基础大小</span><span class="gt-slider__val" data-key="particleSize">0.035</span></div>',
    '          <input type="range" min="0.001" max="0.1" step="0.001" value="0.035" data-param="particleSize">',
    '        </div>',
    '        <div class="gt-slider">',
    '          <div class="gt-slider__label"><span>发射冲力</span><span class="gt-slider__val" data-key="emissionForce">0.6</span></div>',
    '          <input type="range" min="0" max="10" step="0.1" value="0.6" data-param="emissionForce">',
    '        </div>',
    '        <div class="gt-slider">',
    '          <div class="gt-slider__label"><span>边缘柔化</span><span class="gt-slider__val" data-key="edgeSoftness">0.55</span></div>',
    '          <input type="range" min="0" max="1" step="0.01" value="0.55" data-param="edgeSoftness">',
    '        </div>',
    '        <div class="gt-slider">',
    '          <div class="gt-slider__label"><span>颜色混合</span><span class="gt-slider__val" data-key="colorBlend">0.5</span></div>',
    '          <input type="range" min="0" max="1" step="0.01" value="0.5" data-param="colorBlend">',
    '        </div>',
    '        <div class="gt-slider">',
    '          <div class="gt-slider__label"><span>缩放</span><span class="gt-slider__val" data-key="scale">12</span></div>',
    '          <input type="range" min="2" max="40" step="0.5" value="12" data-param="scale">',
    '        </div>',
    '        <div class="gt-slider">',
    '          <div class="gt-slider__label"><span>整体透明度</span><span class="gt-slider__val" data-key="opacity">0.85</span></div>',
    '          <input type="range" min="0.1" max="1" step="0.01" value="0.85" data-param="opacity">',
    '        </div>',
    '      </div>',
    '    </section>',
    '',
    '    <!-- 颜色 -->',
    '    <section class="gt-panel__section">',
    '      <div class="gt-panel__section-title">颜色</div>',
    '      <div class="gt-panel__colors">',
    '        <label class="gt-color">',
    '          <span>主色</span>',
    '          <input type="color" value="#88bbff" data-param="color">',
    '        </label>',
    '        <label class="gt-color">',
    '          <span>副色</span>',
    '          <input type="color" value="#cc88ff" data-param="color2">',
    '        </label>',
    '      </div>',
    '      <div class="gt-panel__blend-mode">',
    '        <span>混合模式</span>',
    '        <label><input type="radio" name="blendMode" value="additive" checked> 叠加</label>',
    '        <label><input type="radio" name="blendMode" value="normal"> 正常</label>',
    '      </div>',
    '    </section>',
    '',
    '    <!-- 物理 -->',
    '    <section class="gt-panel__section">',
    '      <div class="gt-panel__section-title">物理参数</div>',
    '      <div class="gt-panel__physics">',
    '        <div class="gt-slider gt-slider--inline">',
    '          <div class="gt-slider__label"><span>重力 Y</span><span class="gt-slider__val" data-key="gravityY">0</span></div>',
    '          <input type="range" min="-0.5" max="0.5" step="0.01" value="0" data-param="gravityY">',
    '        </div>',
    '        <div class="gt-slider gt-slider--inline">',
    '          <div class="gt-slider__label"><span>风力 X</span><span class="gt-slider__val" data-key="windX">0.05</span></div>',
    '          <input type="range" min="-0.5" max="0.5" step="0.01" value="0.05" data-param="windX">',
    '        </div>',
    '        <div class="gt-slider gt-slider--inline">',
    '          <div class="gt-slider__label"><span>风力 Z</span><span class="gt-slider__val" data-key="windZ">0.02</span></div>',
    '          <input type="range" min="-0.5" max="0.5" step="0.01" value="0.02" data-param="windZ">',
    '        </div>',
    '      </div>',
    '    </section>',
    '',
    '    <section class="gt-panel__section">',
    '      <div class="gt-panel__section-title">发射器</div>',
    '      <div class="gt-panel__spawn">',
    '        <button class="gt-panel__btn gt-panel__btn--burst" id="gtBurstBtn" type="button">💥 单发爆发</button>',
    '        <button class="gt-panel__btn gt-panel__btn--save" id="gtSaveBtn" type="button">💾 保存配置</button>',
    '      </div>',
    '      <p class="gt-panel__hint">按 <kbd>F</kbd> 或点击右下角 <span>🔬</span> 唤起/收起面板</p>',
    '    </section>',
    '',
    '  </div>',
    '</div>',
    '',
    '<button class="gt-panel__toggle" id="gtPanelToggle" type="button" aria-label="打开粒子DIY面板">',
    '  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">',
    '    <circle cx="12" cy="12" r="3"/>',
    '    <circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>',
    '    <circle cx="12" cy="12" r="11" stroke-dasharray="1 4"/>',
    '  </svg>',
    '  <span>粒子</span>',
    '</button>'
  ].join('\n');

  function initPanel(system) {
    var body = document.body;
    body.insertAdjacentHTML('beforeend', PANEL_HTML);
    var panel = document.getElementById('gtParticlePanel');
    var toggle = document.getElementById('gtPanelToggle');
    var closeBtn = document.getElementById('gtPanelClose');

    var open = function () { panel.classList.add('is-open'); panel.setAttribute('aria-hidden', 'false'); };
    var close = function () { panel.classList.remove('is-open'); panel.setAttribute('aria-hidden', 'true'); };
    var toggleFn = function () { panel.classList.contains('is-open') ? close() : open(); };

    toggle.addEventListener('click', toggleFn);
    closeBtn.addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'f' || e.key === 'F') toggleFn();
      if (e.key === 'Escape') close();
    });

    bindControls(panel, system);
    startFpsCounter(panel);
    return { open: open, close: close, toggle: toggleFn };
  }

  /* ============================================================
   * 开源音乐可视化整合: Vissonance (MIT, Three.js WebGL)
   * 仅在选择面板「音乐可视化」预设时启动, 复用 GT.Audio 共享分析器;
   * 切回普通粒子预设时销毁, 不影响默认 wave 粒子与性能。
   * ============================================================ */
  var mv = { vis: null, canvas: null, tap: null, active: false };

  function vvCtor() {
    var V = window.Vissonance;
    if (!V) return null;
    return V.default || V;
  }
  function vvPresets() {
    var root = window.Vissonance;
    if (!root) return {};
    var src = root.presets || (root.default && root.default.presets) || null;
    if (!src) return {};
    if (typeof src.getPresets === 'function') return src.getPresets();
    return src;
  }
  function pickPreset(presets, name) {
    if (!presets) return null;
    if (presets[name]) return presets[name];
    var map = { iris: 'Iris', barred: 'Barred', tricentric: 'Tricentric', fracture: 'Fracture', silk: 'Silk', siphon: 'Siphon', hillfog: 'Hill Fog' };
    if (map[name] && presets[map[name]]) return presets[map[name]];
    var keys = Object.keys(presets);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase().replace(/\s+/g, '') === name) return presets[keys[i]];
    }
    return null;
  }

  function stopMusicViz(system) {
    var tap = mv.tap;
    if (mv.vis) { try { mv.vis.destroy(); } catch (e) {} mv.vis = null; }
    if (tap) {
      // 注意: Vissonance.destroy() 会 disconnect 传入节点 → 我们传独立 tap, 绝不碰共享 analyser 的主输出
      try {
        var eng = window.__gtAudioEngine;
        if (eng && eng.analyser) eng.analyser.disconnect(tap);
      } catch (e) {}
      try { tap.disconnect(); } catch (e) {}
      mv.tap = null;
    }
    if (mv.canvas && mv.canvas.parentNode) mv.canvas.parentNode.removeChild(mv.canvas);
    mv.canvas = null;
    mv.active = false;
    if (system) {
      if (system.canvas) system.canvas.style.display = '';
      if (!system._rafId && system._resume) { try { system._resume(); } catch (e) {} }
    }
  }

  function startMusicViz(key, system) {
    var V = vvCtor();
    var layer = document.getElementById('gtParticlesLayer');
    if (!V || !layer || typeof V.createVisualizer !== 'function') {
      console.warn('[MusicViz] Vissonance 未就绪');
      return false;
    }
    stopMusicViz(system);
    var audio = (window.GT && GT.Audio) ? GT.Audio.ensure() : null;
    var actx = audio && (audio.ac || audio.ctx);
    if (!actx) {
      console.warn('[MusicViz] 音频引擎未就绪');
      return false;
    }
    if (window.GT.Audio.resume) GT.Audio.resume();
    var presets = vvPresets();
    var presetName = key.slice(3);
    var preset = pickPreset(presets, presetName) || presets[Object.keys(presets)[0]];
    if (!preset) {
      console.warn('[MusicViz] 未找到预设', presetName);
      return false;
    }
    var canvas = document.createElement('canvas');
    canvas.className = 'gt-musicviz-canvas';
    layer.appendChild(canvas);
    if (system && system._pause) { try { system._pause(); } catch (e) {} }
    if (system && system.canvas) system.canvas.style.display = 'none';
    try {
      var vis = V.createVisualizer(actx, canvas, { width: window.innerWidth, height: window.innerHeight });
      // 独立 tap 节点接入共享 analyser: 销毁时只断 tap, 不影响主音频输出
      var tap = actx.createGain();
      if (audio.analyser) audio.analyser.connect(tap);
      vis.connectAudio(tap);
      // 静音 Vissonance 内部 gain (避免与主链路叠加出声)
      if (vis.audioAnalyser && vis.audioAnalyser.setGain) vis.audioAnalyser.setGain(0);
      vis.loadPreset(preset);
      mv.vis = vis;
      mv.tap = tap;
      mv.canvas = canvas;
      mv.active = true;
      return true;
    } catch (e) {
      console.warn('[MusicViz] 启动失败:', e && e.message ? e.message : e);
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      if (system && system.canvas) system.canvas.style.display = '';
      if (system && !system._rafId && system._resume) { try { system._resume(); } catch (e2) {} }
      return false;
    }
  }

  function bindControls(panel, system) {
    if (!system) return;
    var params = system.params;

    // 预设切换
    var presetSel = document.getElementById('gtPresetSelect');
    if (presetSel) presetSel.value = 'wave';
    presetSel.addEventListener('change', function () {
      var val = presetSel.value;
      if (val.indexOf('vv:') === 0) {
        if (startMusicViz(val, system)) return;
        toast('音乐可视化暂不可用');
        presetSel.value = 'wave';
        return;
      }
      stopMusicViz(system);
      var p = GT.Particles.getPreset(val);
      if (!p) return;
      applyParamsToUI(panel, p);
      system.setParams(p);
    });

    // 随机
    document.getElementById('gtRandomBtn').addEventListener('click', function () {
      stopMusicViz(system);
      presetSel.value = '';
      var p = GT.Particles.randomize();
      applyParamsToUI(panel, p);
      system.setParams(p);
    });

    // 形状按钮
    var shapeBtns = panel.querySelectorAll('.gt-shape');
    shapeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        shapeBtns.forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        system.setParams({ shape: btn.getAttribute('data-shape') });
      });
    });

    // 滑杆 & 色板 & 单选 —— 统一绑定
    var debounceTimer = null;
    var scheduleUpdate = function () {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        var p = collectParamsFromUI(panel);
        system.setParams(p);
      }, 16); // 限帧 60fps
    };

    panel.querySelectorAll('input[type="range"], input[type="color"]').forEach(function (input) {
      var key = input.getAttribute('data-param');
      if (!key) return;
      // 初始化值
      if (params[key] != null) {
        input.value = params[key];
        updateValLabel(panel, key, input.value);
      } else if (key === 'gravityY') {
        input.value = params.gravity.y;
        updateValLabel(panel, 'gravityY', params.gravity.y);
      } else if (key === 'windX') {
        input.value = params.wind.x;
        updateValLabel(panel, 'windX', params.wind.x);
      } else if (key === 'windZ') {
        input.value = params.wind.z;
        updateValLabel(panel, 'windZ', params.wind.z);
      }

      input.addEventListener('input', function () {
        var v = parseFloat(input.value);
        updateValLabel(panel, key, input.value);
        scheduleUpdate();
      });
    });

    // 混合模式
    panel.querySelectorAll('input[name="blendMode"]').forEach(function (r) {
      r.checked = (params.blendMode === r.value);
      r.addEventListener('change', function () {
        system.setParams({ blendMode: r.value });
      });
    });

    // 爆发按钮
    var burstBtn = document.getElementById('gtBurstBtn');
    burstBtn.addEventListener('click', function () {
      stopMusicViz(system);
      presetSel.value = 'fireworks';
      var burst = GT.Particles.getPreset('fireworks');
      burst.burst = true;
      system.setParams(burst);
      setTimeout(function () {
        var back = presetSel.value === 'fireworks' ? 'wave' : (presetSel.value || 'wave');
        var p = GT.Particles.getPreset(back);
        system.setParams(p);
        applyParamsToUI(panel, p);
      }, 1200);
    });

    // 保存按钮
    document.getElementById('gtSaveBtn').addEventListener('click', function () {
      var p = collectParamsFromUI(panel);
      try {
        localStorage.setItem('gt-particles-save', JSON.stringify(p));
        toast('配置已保存 ✅');
      } catch (e) { toast('保存失败'); }
    });

    // 尝试恢复保存的配置
    try {
      var saved = localStorage.getItem('gt-particles-save');
      if (saved) {
        var p = JSON.parse(saved);
        applyParamsToUI(panel, p);
        system.setParams(p);
      }
    } catch (e) {}
  }

  function collectParamsFromUI(panel) {
    var p = {};
    panel.querySelectorAll('input[type="range"], input[type="color"]').forEach(function (input) {
      var key = input.getAttribute('data-param');
      if (!key) return;
      var v = parseFloat(input.value);
      if (key === 'gravityY') {
        p.gravity = { y: v };
      } else if (key === 'windX') {
        if (!p.wind) p.wind = {};
        p.wind.x = v;
      } else if (key === 'windZ') {
        if (!p.wind) p.wind = {};
        p.wind.z = v;
      } else if (key === 'gravity' || key === 'wind') {
        // skip
      } else {
        p[key] = isNaN(v) ? input.value : v;
      }
    });
    panel.querySelectorAll('input[name="blendMode"]').forEach(function (r) {
      if (r.checked) p.blendMode = r.value;
    });
    return p;
  }

  function applyParamsToUI(panel, p) {
    if (!p) return;
    panel.querySelectorAll('input[type="range"], input[type="color"]').forEach(function (input) {
      var key = input.getAttribute('data-param');
      if (!key) return;
      var v;
      if (key === 'gravityY' && p.gravity) v = p.gravity.y;
      else if (key === 'windX' && p.wind) v = p.wind.x;
      else if (key === 'windZ' && p.wind) v = p.wind.z;
      else v = p[key];
      if (v != null) {
        input.value = v;
        updateValLabel(panel, key, v);
      }
    });
    if (p.shape) {
      panel.querySelectorAll('.gt-shape').forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-shape') === p.shape);
      });
    }
    if (p.blendMode) {
      panel.querySelectorAll('input[name="blendMode"]').forEach(function (r) {
        r.checked = (r.value === p.blendMode);
      });
    }
  }

  function updateValLabel(panel, key, val) {
    var label = panel.querySelector('.gt-slider__val[data-key="' + key + '"]');
    if (!label) return;
    if (typeof val === 'number') val = val.toFixed(val < 1 ? 3 : 1);
    label.textContent = val;
  }

  function startFpsCounter(panel) {
    var fpsEl = document.getElementById('gtPanelFps');
    var frames = 0, last = performance.now();
    function tick() {
      requestAnimationFrame(tick);
      frames++;
      var now = performance.now();
      if (now - last >= 500) {
        var fps = Math.round((frames * 1000) / (now - last));
        fpsEl.textContent = fps + ' FPS';
        fpsEl.style.color = fps >= 50 ? '#4ade80' : fps >= 30 ? '#fbbf24' : '#f87171';
        frames = 0; last = now;
      }
    }
    tick();
  }

  function toast(msg) {
    var el = document.createElement('div');
    el.className = 'gt-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.classList.add('is-out'); }, 1200);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1800);
  }

  global.GT = global.GT || {};
  GT.ParticlePanel = {
    init: initPanel
  };
  GT.MusicViz = {
    isActive: function () { return mv.active; },
    start: function (key) { return startMusicViz(key, window.__gtParticleSys); },
    stop: function () { stopMusicViz(window.__gtParticleSys); }
  };

})(window);
