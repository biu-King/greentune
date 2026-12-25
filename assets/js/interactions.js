/* ============================================================
 * GreenTune · 动态交互层 (interactions.js)
 * 滚动入场 / 卡片 3D 倾斜 / 点击水波纹 / 回到顶部 / 顶栏滚动状态
 * 尊重 prefers-reduced-motion 与 html[data-perf="on"]
 * ============================================================ */
(function () {
  'use strict';
  var docEl = document.documentElement;
  function reduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function perf() { return docEl.getAttribute('data-perf') === 'on'; }
  function isMobile() {
    try {
      return window.innerWidth <= 768 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) { return false; }
  }

  /* 1. 滚动入场 */
  function initReveal() {
    if (reduced() || perf() || isMobile() || !('IntersectionObserver' in window)) return;
    var targets = document.querySelectorAll('.section');
    if (!targets.length) return;
    targets.forEach(function (el) { el.classList.add('reveal'); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('is-inview');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
    targets.forEach(function (el) { io.observe(el); });
  }

  /* 2. 卡片 3D 倾斜 (桌面指针设备, 需 important 覆盖 v9 hover transform) */
  function initTilt() {
    if (reduced() || perf()) return;
    try { if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return; } catch (e) {}
    var cards = document.querySelectorAll('.pcard, .plq-card, .sng-card, .acard');
    cards.forEach(function (card) {
      card.classList.add('tilt-card');
      var raf = 0, lx = 0, ly = 0;
      card.addEventListener('pointermove', function (e) {
        if (reduced() || perf()) return;
        var r = card.getBoundingClientRect();
        if (!r.width || !r.height) return;
        lx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        ly = ((e.clientY - r.top) / r.height - 0.5) * 2;
        if (!raf) raf = requestAnimationFrame(function () {
          raf = 0;
          card.classList.add('is-tilting');
          card.style.setProperty(
            'transform',
            'perspective(820px) rotateX(' + (-ly * 4).toFixed(2) + 'deg) rotateY(' + (lx * 5).toFixed(2) + 'deg) translateY(-4px)',
            'important'
          );
        });
      }, { passive: true });
      card.addEventListener('pointerleave', function () {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        card.style.removeProperty('transform');
        setTimeout(function () { card.classList.remove('is-tilting'); }, 180);
      });
    });
  }

  /* 3. 点击水波纹 */
  function initRipple() {
    if (reduced() || perf() || isMobile()) return;
    var sel = '.btn, .ctrl, .icon-btn, .side-item, .tab, .chip, .skin-card';
    document.addEventListener('pointerdown', function (e) {
      var host = e.target && e.target.closest ? e.target.closest(sel) : null;
      if (!host) return;
      var r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var size = Math.max(r.width, r.height) * 1.15;
      var sp = document.createElement('span');
      sp.className = 'gt-ripple';
      sp.style.width = sp.style.height = size + 'px';
      sp.style.left = (e.clientX - r.left - size / 2) + 'px';
      sp.style.top = (e.clientY - r.top - size / 2) + 'px';
      host.classList.add('gt-ripple-host');
      host.appendChild(sp);
      setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 620);
    }, { passive: true });
  }

  /* 4. 回到顶部 + 顶栏滚动状态 */
  function initBackTop() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gt-backtop';
    btn.setAttribute('aria-label', '回到顶部');
    btn.title = '回到顶部';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>';
    document.body.appendChild(btn);
    var ticking = false;
    var tb = document.querySelector('.topbar');
    function update() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      btn.classList.toggle('is-show', y > 520);
      if (!tb) tb = document.querySelector('.topbar');
      if (tb) tb.classList.toggle('is-scrolled', y > 8);
    }
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    }, { passive: true });
    btn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    });
    update();
  }

  /* 5. 手机端粒子 FAB 滚动智能隐藏：下滑让出内容，上滑/到顶/停稳后恢复；
        遮罩（沉浸/抽屉/弹窗/年度报告）打开时不干预，交给 CSS :has 规则 */
  function initFabAutoHide() {
    if (!isMobile()) return;
    // 不同视图的滚动主体可能是 window 或内层容器；用 WeakMap 按滚动元素记录上次位置
    var lastTop = new WeakMap();
    var ticking = false;
    var pendingTarget = document;
    var restoreTimer = 0;
    function overlayOpen() {
      return !!(document.querySelector('#drawer.is-open') ||
        (function () { var i = document.getElementById('immersive'); return i && !i.hidden; })() ||
        (function () { var a = document.getElementById('arOverlay'); return a && !a.hidden; })() ||
        document.querySelector('.modal:not([hidden])'));
    }
    function apply(target) {
      ticking = false;
      var isWin = target === document || target === window || target === document.documentElement || target === document.body;
      var top = isWin ? (window.scrollY || window.pageYOffset || 0) : (target.scrollTop || 0);
      var prev = lastTop.has(target) ? lastTop.get(target) : 0;
      var dy = top - prev;
      lastTop.set(target, top);
      if (overlayOpen()) {
        docEl.classList.remove('fab-scroll-hidden');
      } else if (top > 140 && dy > 6) {
        docEl.classList.add('fab-scroll-hidden');
        clearTimeout(restoreTimer);
        restoreTimer = setTimeout(function () { docEl.classList.remove('fab-scroll-hidden'); }, 1500);
      } else if (dy < -3 || top < 80) {
        docEl.classList.remove('fab-scroll-hidden');
        clearTimeout(restoreTimer);
      }
    }
    // capture:true —— scroll 不冒泡，document 捕获阶段可收到任意内层滚动容器的事件
    document.addEventListener('scroll', function (e) {
      pendingTarget = e.target || document;
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { apply(pendingTarget); });
    }, { passive: true, capture: true });
  }

  function boot() {
    try { initReveal(); } catch (e) {}
    try { initTilt(); } catch (e) {}
    try { initRipple(); } catch (e) {}
    try { initBackTop(); } catch (e) {}
    try { initFabAutoHide(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
