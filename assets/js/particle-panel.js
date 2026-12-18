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
    '          <option value="aurora">极光 Aurora</option>',
    '          <option value="wave">波浪 Wave</option>',
    '          <option value="galaxy">银河 Galaxy</option>',
    '          <option value="heart-rain">心雨 Heart-Rain</option>',
    '          <option value="fireworks">烟花 Fireworks</option>',
    '          <option value="tech-grid">科技网格 Tech-Grid</option>',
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

  function bindControls(panel, system) {
    if (!system) return;
    var params = system.params;

    // 预设切换
    var presetSel = document.getElementById('gtPresetSelect');
    presetSel.addEventListener('change', function () {
      var p = GT.Particles.getPreset(presetSel.value);
      if (!p) return;
      applyParamsToUI(panel, p);
      system.setParams(p);
    });

    // 随机
    document.getElementById('gtRandomBtn').addEventListener('click', function () {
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
      var burst = GT.Particles.getPreset('fireworks');
      burst.burst = true;
      system.setParams(burst);
      setTimeout(function () {
        var p = GT.Particles.getPreset(presetSel.value || 'aurora');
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

})(window);
