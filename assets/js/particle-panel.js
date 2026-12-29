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
    '          <option value="ins-fog">ins 雾蓝 Ins-Fog</option>',
    '          <option value="custom">自定义（我的配置）</option>',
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
    '        <button class="gt-panel__btn" id="gtResetBtn" type="button">↺ 恢复默认</button>',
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
    // 已停用: Vissonance 全屏可视化在沉浸页会遮挡粒子并出现拉伸光束/低帧率
    return false;
  }

  function startMusicVizLegacy(key, system) {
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
    var CUSTOM_KEY = 'gt_particles_custom';
    function readCustom() {
      try {
        var s = localStorage.getItem(CUSTOM_KEY);
        return s ? JSON.parse(s) : null;
      } catch (e) { return null; }
    }
    function writeCustom(p) {
      try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(p)); return true; } catch (e) { return false; }
    }
    function clearCustom() {
      try { localStorage.removeItem(CUSTOM_KEY); } catch (e) {}
      try { localStorage.removeItem('gt-particles-save'); } catch (e) {}
    }
    function notifyCustom(p) {
      try { window.dispatchEvent(new CustomEvent('gt-particles-custom', { detail: p || null })); } catch (e) {}
    }
    function snapshot() {
      var ui = collectParamsFromUI(panel, system.params);
      var full = {};
      var src = system.params || {};
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) full[k] = src[k];
      for (var k2 in ui) if (Object.prototype.hasOwnProperty.call(ui, k2)) full[k2] = ui[k2];
      var activeShape = panel.querySelector('.gt-shape.is-active');
      if (activeShape) full.shape = activeShape.getAttribute('data-shape');
      return full;
    }
    function markCustom(p) {
      if (presetSel) presetSel.value = 'custom';
      writeCustom(p);
      notifyCustom(p);
      try { window.dispatchEvent(new CustomEvent('gt-bg-preset-change', { detail: 'custom' })); } catch (e) {}
    }
    function applyNowAndSave() {
      system.setParams(collectParamsFromUI(panel, system.params));
      var full = snapshot();
      markCustom(full);
      return full;
    }

    // 初始化下拉框状态: 自定义配置 > 上次预设 > wave
    if (presetSel) {
      if (readCustom()) presetSel.value = 'custom';
      else {
        var sp = '';
        try { sp = localStorage.getItem('gt_bgPreset'); } catch (e) {}
        sp = sp ? String(sp).replace(/^"|"$/g, '') : '';
        presetSel.value = (sp && GT.Particles.PRESETS && GT.Particles.PRESETS[sp]) ? sp : 'wave';
      }
    }
    presetSel.addEventListener('change', function () {
      var val = presetSel.value;
      // 自定义项: 保持当前参数不变
      if (val === 'custom') return;
      // 音乐可视化(vv:) 已下线: 其全屏画布会遮挡粒子并导致掉帧/异常光束, 统一回退到粒子预设
      if (val.indexOf('vv:') === 0) {
        presetSel.value = 'wave';
        return;
      }
      stopMusicViz(system);
      var p = GT.Particles.getPreset(val);
      if (!p) return;
      clearCustom();
      notifyCustom(null);
      applyParamsToUI(panel, p);
      system.setParams(p);
      try { localStorage.setItem('gt_bgPreset', JSON.stringify(val)); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('gt-bg-preset-change', { detail: val })); } catch (e) {}
    });

    // 随机
    document.getElementById('gtRandomBtn').addEventListener('click', function () {
      stopMusicViz(system);
      var p = GT.Particles.randomize();
      applyParamsToUI(panel, p);
      system.setParams(p);
      markCustom(snapshot());
      toast('已生成随机效果并自动保存');
    });

    // 形状按钮
    var shapeBtns = panel.querySelectorAll('.gt-shape');
    shapeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        shapeBtns.forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        system.setParams({ shape: btn.getAttribute('data-shape') });
        markCustom(snapshot());
      });
    });

    // 滑杆 & 色板 & 单选 —— 统一绑定: 实时预览 + 自动保存自定义配置
    var debounceTimer = null;
    var saveTimer = null;
    var isMobilePanel = false;
    try {
      isMobilePanel = window.innerWidth <= 768 ||
        !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) {}
    var scheduleUpdate = function () {
      if (presetSel && presetSel.value !== 'custom') presetSel.value = 'custom';
      if (debounceTimer) clearTimeout(debounceTimer);
      // 手机端放慢重建频率, 避免拖动滑杆时频繁重建几何体造成卡顿/闪频
      debounceTimer = setTimeout(function () {
        system.setParams(collectParamsFromUI(panel, system.params));
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(function () {
          saveTimer = null;
          markCustom(snapshot());
        }, isMobilePanel ? 320 : 220);
      }, isMobilePanel ? 80 : 16);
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
        // 手机端拖动「粒子数量」滑杆时先不重建几何体, 松手(change)后再应用一次, 避免连续重建闪频
        if (isMobilePanel && key === 'particleCount') return;
        scheduleUpdate();
      });
      if (isMobilePanel && key === 'particleCount') {
        input.addEventListener('change', function () {
          updateValLabel(panel, key, input.value);
          scheduleUpdate();
        });
      }
    });

    // 混合模式
    panel.querySelectorAll('input[name="blendMode"]').forEach(function (r) {
      r.checked = (params.blendMode === r.value);
      r.addEventListener('change', function () {
        system.setParams({ blendMode: r.value });
        markCustom(snapshot());
      });
    });

    // 爆发按钮 (临时特效, 结束后恢复之前的自定义/预设)
    var burstBtn = document.getElementById('gtBurstBtn');
    burstBtn.addEventListener('click', function () {
      stopMusicViz(system);
      var prevSnapshot = snapshot();
      var prevPreset = presetSel ? presetSel.value : 'wave';
      var burst = GT.Particles.getPreset('fireworks');
      burst.burst = true;
      system.setParams(burst);
      if (presetSel) presetSel.value = 'fireworks';
      setTimeout(function () {
        system.setParams(prevSnapshot);
        applyParamsToUI(panel, prevSnapshot);
        if (presetSel) presetSel.value = prevPreset || 'custom';
      }, 1200);
    });

    // 保存按钮: 立即应用 + 持久化 (刷新/切页/换皮肤后都保持)
    document.getElementById('gtSaveBtn').addEventListener('click', function () {
      var full = applyNowAndSave();
      toast(writeCustom(full) ? '配置已保存并应用，刷新后仍然生效 ✅' : '保存失败');
    });

    // 恢复默认
    var resetBtn = document.getElementById('gtResetBtn');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      clearCustom();
      notifyCustom(null);
      var p = GT.Particles.getPreset('wave');
      applyParamsToUI(panel, p);
      system.setParams(p);
      if (presetSel) presetSel.value = 'wave';
      try { localStorage.setItem('gt_bgPreset', JSON.stringify('wave')); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('gt-bg-preset-change', { detail: 'wave' })); } catch (e) {}
      toast('已恢复默认波浪效果');
    });

    // 尝试恢复保存的自定义配置 (新键 gt_particles_custom, 兼容旧 gt-particles-save)
    try {
      var saved = readCustom();
      if (!saved) {
        var legacy = localStorage.getItem('gt-particles-save');
        if (legacy) saved = JSON.parse(legacy);
      }
      if (saved) {
        var baseP = GT.Particles.getPreset('wave');
        var merged = {};
        for (var bk in baseP) if (Object.prototype.hasOwnProperty.call(baseP, bk)) merged[bk] = baseP[bk];
        for (var sk in saved) if (Object.prototype.hasOwnProperty.call(saved, sk)) merged[sk] = saved[sk];
        applyParamsToUI(panel, merged);
        system.setParams(merged);
        if (presetSel) presetSel.value = 'custom';
      }
    } catch (e) {}
  }

  function collectParamsFromUI(panel, base) {
    var p = {};
    base = base || {};
    panel.querySelectorAll('input[type="range"], input[type="color"]').forEach(function (input) {
      var key = input.getAttribute('data-param');
      if (!key) return;
      var v = parseFloat(input.value);
      if (key === 'gravityY') {
        var bg = base.gravity || {};
        p.gravity = { x: bg.x || 0, y: v, z: bg.z || 0 };
      } else if (key === 'windX') {
        var bw = base.wind || {};
        p.wind = { x: v, y: bw.y || 0, z: bw.z || 0 };
      } else if (key === 'windZ') {
        var bw2 = p.wind || base.wind || {};
        p.wind = { x: bw2.x != null ? bw2.x : 0, y: bw2.y || 0, z: v };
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
