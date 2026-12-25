/* 播放引擎：WaveSurfer.js 负责音频解码/波形/播放，Howler.js 负责试听片段与音效。
 * 对外暴露统一的事件接口，UI 只依赖这个接口。
 */
(function () {
  'use strict';

  var MODES = [
    { key: 'order', icon: 'i-repeat', label: '顺序播放' },
    { key: 'single', icon: 'i-repeat-1', label: '单曲循环' },
    { key: 'shuffle', icon: 'i-shuffle', label: '随机播放' }
  ];

  var Player = {
    ws: null,
    queue: [],
    index: -1,
    mode: 0,
    volume: 0.8,
    muted: false,
    liked: {},
    rate: 1,
    listeners: {},
    fullDuration: 0,    // 整首歌真实时长（秒），来自 iTunes trackTimeMillis / Audius duration
    songOffset: 0,      // 当前播放位置映射到整曲的偏移（试听片段起点 + 歌词手动偏移）
    isPreview: false,
    // === 状态机 token: 每次切歌递增, 异步回调过期时丢弃 ===
    _switchToken: 0,
    _isSwitching: false,

    init: function (opts) {
      opts = opts || {};
      var self = this;

      this.ws = WaveSurfer.create({
        container: opts.container,
        waveColor: opts.waveColor || 'rgba(255,255,255,.22)',
        progressColor: opts.progressColor || '#31c27c',
        cursorColor: '#ffffff',
        cursorWidth: 2,
        height: opts.height || 40,
        barWidth: 2,
        barGap: 2,
        barRadius: 2,
        normalize: true,
        backend: 'MediaElement',
        dragToSeek: true,
        interact: true
      });

      this.ws.on('ready', function () { self.emit('ready', self.displayDuration()); });
      this.ws.on('timeupdate', function (t) { self.emit('time', self.songTime(t), self.displayDuration()); });
      this.ws.on('play', function () { self.emit('state', 'playing'); });
      this.ws.on('pause', function () { self.emit('state', 'paused'); });
      this.ws.on('finish', function () { self.onFinished(); });
      this.ws.on('seeking', function (t) { self.emit('seek', t); });
      this.ws.on('error', function (err) {
        if (!self._isSwitching && Date.now() >= (self._suppressErrorUntil || 0)) self.emit('error', err);
      });
      this.ws.on('loading', function (p) { self.emit('loading', p); });
      this.ws.on('decode', function (d) { self.emit('decode', d); });

      this.ws.setVolume(this.volume);

      // 允许 WebAudio 分析(频谱)与 canvas 取色(封面主题)读取跨源音频
      try {
        var me = this.ws.getMediaElement();
        if (me) me.crossOrigin = 'anonymous';
      } catch (e) { /* 忽略 */ }

      // v20261224h：Howler 改为首次试听时按需加载（见 preview），首屏不再创建 Howl/AudioContext
      this.howl = null;
      this._pv = 0;
    },

    autoNext: true,     // 播完自动切下一首（可在个人中心关闭）

    on: function (evt, fn) {
      (this.listeners[evt] = this.listeners[evt] || []).push(fn);
      return this;
    },
    off: function (evt, fn) {
      var l = this.listeners[evt] || [];
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
      return this;
    },
    emit: function (evt) {
      var args = Array.prototype.slice.call(arguments, 1);
      (this.listeners[evt] || []).forEach(function (fn) { fn.apply(null, args); });
    },

    /* ---------- 队列 ---------- */

    setQueue: function (ids, startIndex) {
      var list = (ids || []).slice();
      var idx = typeof startIndex === 'number' ? startIndex : 0;
      // v20261224f 人性化：点击当前正在播放/已暂停的同一首歌时不重新 load（旧逻辑会重载音源、
      // 打断播放），改为与主流平台一致的 播放/暂停 切换；队列上下文仍同步为当前列表
      var targetId = list.length && idx >= 0 && idx < list.length ? list[idx] : null;
      var cur = this.currentTrack();
      if (cur && targetId != null && String(targetId) === String(cur.id)) {
        this.queue = list;
        this.index = idx;
        this.emit('queue', this.queue);
        var media = null;
        try { media = this.ws && this.ws.getMediaElement ? this.ws.getMediaElement() : null; } catch (e) {}
        if (media && media.ended) { this.load(this.index, true); return; }
        this.toggle();
        return;
      }
      this.queue = list;
      this.index = idx;
      this.emit('queue', this.queue);
      if (this.queue.length) this.load(this.index, true);
    },

    addToQueue: function (id, playNow) {
      if (this.queue.indexOf(id) === -1) {
        this.queue.push(id);
        this.emit('queue', this.queue);
      }
      if (playNow) {
        this.index = this.queue.indexOf(id);
        this.load(this.index, true);
      }
    },

    /** 下一首播放: 插入到当前歌曲之后 (已在队列中则移动过来) */
    playNext: function (id) {
      if (!id) return false;
      var curId = this.currentTrack ? (this.currentTrack() || {}).id : null;
      if (!this.queue.length || curId === id) {
        if (this.queue.length === 1 && curId === id) return false;
      }
      var i = this.queue.indexOf(id);
      if (i !== -1) {
        // 正在播放的就是它: 无需移动
        if (i === this.index) return false;
        this.queue.splice(i, 1);
        if (i < this.index) this.index--;
      }
      var insertAt = this.index >= 0 ? this.index + 1 : 0;
      if (insertAt > this.queue.length) insertAt = this.queue.length;
      this.queue.splice(insertAt, 0, id);
      if (this.index < 0) this.index = 0;
      this.emit('queue', this.queue);
      return true;
    },

    removeFromQueue: function (id) {
      var i = this.queue.indexOf(id);
      if (i === -1) return;
      var wasCurrent = i === this.index;
      this.queue.splice(i, 1);
      if (wasCurrent) {
        this.index = Math.min(i, this.queue.length - 1);
        if (this.queue.length) this.load(this.index, true);
        else {
          this.ws.pause();
          this.emit('track', null);
          this.emit('state', 'paused');
        }
      } else if (i < this.index) {
        this.index -= 1;
      }
      this.emit('queue', this.queue);
    },

    clearQueue: function () {
      this.queue = [];
      this.index = -1;
      this.ws.pause();
      this.emit('queue', this.queue);
      this.emit('track', null);
      this.emit('state', 'paused');
    },

    /* ---------- 播放 ---------- */

    // URL 对象缓存（避免反复 fetch 同一 src）
    _urlCache: Object.create(null),
    // 预取队列: 已经在后台 fetch 的 src
    _prefetchInFlight: Object.create(null),
    _warmAudio: null,
    _warmUrl: '',
    // 音源健康负缓存: 失败过的源 5 分钟内排到后面, 避免每次点歌都先撞坏源
    _badSrc: Object.create(null),
    _markBad: function (src) {
      if (!src) return;
      this._badSrc[src] = Date.now();
      // 顺手清理过期项 (Object.create(null) 没有 hasOwnProperty, 用 Object.prototype 调用)
      var now = Date.now(), k;
      for (k in this._badSrc) {
        if (Object.prototype.hasOwnProperty.call(this._badSrc, k) && now - this._badSrc[k] > 300000) delete this._badSrc[k];
      }
    },
    _isBad: function (src) {
      return !!(src && this._badSrc[src] && (Date.now() - this._badSrc[src] < 300000));
    },

    /** 预热下一首音频 (new Audio preload=auto), 让切歌时浏览器缓存命中、秒开 */
    _warm: function (url) {
      if (!url || url.indexOf('blob:') === 0) return;
      if (this._warmUrl === url) return;
      this._warmUrl = url;
      try {
        if (this._warmAudio) { try { this._warmAudio.src = ''; } catch (e) {} }
        var a = new Audio();
        a.preload = 'auto';
        a.muted = true;
        a.src = url;
        try { a.load(); } catch (e) {}
        this._warmAudio = a;
      } catch (e) {}
    },

    /** 预取一首 src: 后台 fetch → blob URL, 下次加载时秒开 */
    prefetch: function (src) {
      if (!src || this._urlCache[src] || this._prefetchInFlight[src]) return;
      this._prefetchInFlight[src] = true;
      var self = this;
      fetch(src, { credentials: 'omit' }).then(function (r) {
        if (!r.ok) throw new Error('prefetch fail ' + r.status);
        return r.blob();
      }).then(function (blob) {
        self._urlCache[src] = URL.createObjectURL(blob);
        delete self._prefetchInFlight[src];
        // 最多缓存 8 首, LRU 淘汰
        var keys = Object.keys(self._urlCache);
        if (keys.length > 8) {
          var old = keys[0];
          URL.revokeObjectURL(self._urlCache[old]);
          delete self._urlCache[old];
        }
      }).catch(function () { delete self._prefetchInFlight[src]; });
    },

    /** 判断返回的音频是否为试听片段：阈值放宽给后端 4 层回退留时间 */
    _isClip: function (actual, expected) {
      if (!actual || actual <= 0) return false;
      if (expected && expected > 60) {
        // 放宽: 0.65→0.50, -15→-30 → 只有真·30s 试听片段才触发换源
        return actual < Math.min(expected * 0.50, expected - 30);
      }
      // 元数据时长缺失时，只有 < 25s 才视为片段（给后端回退）
      return actual < 25;
    },

    // 即时占位波形：WaveSurfer 若不传 peaks，会先 fetch 整曲并 decodeAudioData，
    // 导致“点歌后等整曲下载/解码完才 ready/play”。用稳定伪峰值先让 MediaElement 起播，
    // 波形仅作进度视觉，真实播放链路仍走音频直连/缓存。
    _peaksCache: Object.create(null),
    _makePeaks: function (seed, bars) {
      bars = bars || 720;
      var key = String(seed || 'gt');
      if (this._peaksCache[key]) return this._peaksCache[key];
      var h = 2166136261 >>> 0, i, code;
      for (i = 0; i < key.length; i++) {
        code = key.charCodeAt(i);
        h = Math.imul(h ^ code, 16777619) >>> 0;
      }
      var phase = (h % 1000) / 1000;
      var arr = new Array(bars);
      for (i = 0; i < bars; i++) {
        h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
        var r = h / 4294967296;
        var edgeEnvelope = 0.42 + 0.58 * Math.sin(Math.PI * (i + 1) / (bars + 1));
        var pulse = 0.70 + 0.30 * Math.sin(i * 0.115 + phase * 6.283);
        arr[i] = Math.max(-1, Math.min(1, ((r * 2 - 1) * 0.58 * edgeEnvelope * pulse)
          + Math.sin(i * 0.37 + phase * 6.283) * 0.10 * edgeEnvelope));
      }
      this._peaksCache[key] = arr;
      var keys = Object.keys(this._peaksCache);
      if (keys.length > 40) delete this._peaksCache[keys[0]];
      return arr;
    },

    /** 解析单个源 → 返回可直接播放的 URL */
    _resolveCandidate: function (src, switchToken) {
      var self = this;
      if (switchToken !== undefined && switchToken !== self._switchToken) {
        return Promise.reject(new Error('switched-away'));
      }
      if (!src) return Promise.reject(new Error('empty src'));
      if (this._urlCache[src]) return Promise.resolve(this._urlCache[src]);
      if (src.indexOf('blob:') === 0) return Promise.resolve(src);
      if (/\.(mp3|m4a|flac|wav|aac)(\?|$)/i.test(src)) return Promise.resolve(src);

      var isGDStudio = src.indexOf('music-api.gdstudio.xyz') >= 0;
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      // 解析超时 14s → 4.5s: 单个源卡住时更快切到备用源, 提升点歌/切歌响应
      var timer = controller ? setTimeout(function () { controller.abort(); }, 4500) : null;
      function dropBody(r) { try { if (r && r.body && r.body.cancel) r.body.cancel(); } catch (e) {} }
      return fetch(src, { credentials: 'omit', signal: controller ? controller.signal : undefined }).then(function (r) {
        if (timer) clearTimeout(timer);
        if (switchToken !== undefined && switchToken !== self._switchToken) {
          dropBody(r);
          throw new Error('switched-away');
        }
        if (!r.ok) { dropBody(r); throw new Error('HTTP ' + r.status); }
        // 302 重定向 (Meting 等): fetch 已跟随, r.url 是最终 URL (mp3)
        if (r.url && /mp3|m4a|flac|wav|aac/i.test(r.url)) {
          dropBody(r);
          self._urlCache[src] = r.url;
          return r.url;
        }
        // GDStudio JSON: 解析 .url 字段
        if (isGDStudio) {
          return r.json().then(function (j) {
            var cd = j && j.url;
            if (cd && /mp3|m4a|flac/i.test(cd)) {
              self._urlCache[src] = cd;
              return cd;
            }
            throw new Error('GDStudio no url field');
          });
        }
        // 音频代理 (audio/*) 直接用原始 URL; 立即取消响应体, 避免后台把整首歌偷偷下载一遍
        var ct = r.headers.get('content-type') || '';
        if (ct.indexOf('audio') >= 0) {
          dropBody(r);
          self._urlCache[src] = src;
          return src;
        }
        var loc = r.headers.get('location');
        if (loc && /mp3|m4a/i.test(loc)) {
          dropBody(r);
          self._urlCache[src] = loc;
          return loc;
        }
        dropBody(r);
        throw new Error('unexpected response');
      }).catch(function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
    },

    /** 兼容旧调用：多源回退链逐个尝试 → 返回第一个可用 CDN mp3 URL */
    _resolveSrc: function (rawSrc, switchToken) {
      var self = this;
      if (!rawSrc) return Promise.reject(new Error('empty src'));
      if (this._urlCache[rawSrc]) return Promise.resolve(this._urlCache[rawSrc]);
      if (rawSrc.indexOf('blob:') === 0) return Promise.resolve(rawSrc);
      var sources = rawSrc.split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      if (!sources.length) return Promise.reject(new Error('no sources'));
      // 多源并行竞速: 哪个源先解析成功就用哪个 (原串行最坏要等 N×4.5s)
      return new Promise(function (resolve, reject) {
        var pending = sources.length, settled = false;
        sources.forEach(function (one, idx) {
          self._resolveCandidate(one, switchToken).then(function (u) {
            if (settled) return;
            if (switchToken !== undefined && switchToken !== self._switchToken) {
              settled = true; reject(new Error('switched-away')); return;
            }
            settled = true;
            self._urlCache[rawSrc] = u;
            resolve(u);
          }).catch(function (err) {
            if (settled) return;
            pending--;
            if (switchToken !== undefined && switchToken !== self._switchToken) {
              settled = true; reject(err); return;
            }
            if (pending <= 0) { settled = true; reject(new Error('all sources failed')); }
          });
        });
      });
    },

    load: function (index, autoplay) {
      if (index < 0 || index >= this.queue.length) return;
      var self = this;
      this.index = index;
      var track = GT.getTrack(this.queue[index]);
      if (!track) {
        console.warn('[P] track not found for id=' + this.queue[index]);
        return;
      }

      // === 状态机: 递增 token, 标记切换中; 立即暂停旧源 ===
      var expectedToken = ++this._switchToken;
      this._isSwitching = true;
      try { this.ws.pause(); } catch (e) {}

      this.isPreview = !!track.preview;
      this.fullDuration = track.duration || 0;
      this.songOffset = 0;
      this._sources = [];
      this._sourceIndex = -1;
      this._suppressErrorUntil = 0;
      this.emit('track', track);
      this.emit('loading', 0);

      var rawSrc = track.src;
      if (!rawSrc) {
        console.warn('[P] track has no src: ' + track.id);
        this.emit('error', new Error('no src'));
        this._isSwitching = false;
        return;
      }

      var sources = rawSrc.split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      // 健康负缓存: 最近失败过的源排到最后 (保持其余原始优先级)
      sources = sources.map(function (s, i) { return { s: s, bad: self._isBad(s) ? 1 : 0, i: i }; })
        .sort(function (a, b) { return (a.bad - b.bad) || (a.i - b.i); })
        .map(function (o) { return o.s; });
      var expectedList = sources.map(function () { return track.duration || 0; });
      this._sources = sources;
      var tried = 0;
      var didPlay = false;
      var crossTried = false;
      var yykTried = false;

      function onError(err) {
        if (self._switchToken !== expectedToken) return;
        self._isSwitching = false;
        if (!didPlay) {
          didPlay = true;
          self.emit('error', err || new Error('load failed'));
        }
      }

      // 逐源解析并校验实际音频时长；30s 试听片段自动跳过换下一个完整源
      function tryNext(reason) {
        if (self._switchToken !== expectedToken) return;
        if (tried >= sources.length) {
          var OnlineMod = window.GT && GT.Online;
          var kw = ((track.title || '') + ' ' + (track.artist || '')).trim();
          // 跨源兜底 1：音乐库 JSONP（yinyueku → 网易/QQ 完整 CDN 直链）
          if (!yykTried && kw && OnlineMod && OnlineMod.yykResolveForTrack) {
            yykTried = true;
            self.emit('notice', '正在音乐库匹配完整音源…');
            OnlineMod.yykResolveForTrack(track.title, track.artist).then(function (directUrl) {
              if (self._switchToken !== expectedToken) return;
              sources.push(directUrl);
              expectedList.push(track.duration || 0);
              self._sources = sources;
              tried = sources.length - 1;
              tryNext('fallback');
            }).catch(function () {
              if (self._switchToken !== expectedToken) return;
              tryNext('yyk-fail');
            });
            return;
          }
          // 跨源兜底 2：所有主源失败/仅为 30s 片段时，用歌名+歌手去酷狗匹配其他完整版本
          if (!crossTried) {
            crossTried = true;
            if (kw && OnlineMod && OnlineMod.kugouSearch && OnlineMod.kugouToTrack) {
              self.emit('notice', '正在为你匹配其他完整音源…');
              OnlineMod.kugouSearch(kw, 5).then(function (res) {
                if (self._switchToken !== expectedToken) return;
                var list = (res && res.list) || [];
                var titleLow = (track.title || '').toLowerCase();
                var cand = list.filter(function (s) {
                  var n = (s.name || '').toLowerCase();
                  return n && titleLow && (n.indexOf(titleLow.slice(0, 4)) >= 0 || titleLow.indexOf(n.slice(0, 4)) >= 0);
                })[0] || list[0];
                var kt = cand ? OnlineMod.kugouToTrack(cand) : null;
                if (kt && kt.src) {
                  sources.push(kt.src);
                  expectedList.push(kt.duration || 0);
                  self._sources = sources;
                  tried = sources.length - 1;
                  tryNext('fallback');
                } else {
                  onError(new Error(reason === 'clip' ? '仅找到试听片段，暂无完整音源' : 'all sources failed'));
                }
              }).catch(function () {
                if (self._switchToken !== expectedToken) return;
                onError(new Error(reason === 'clip' ? '仅找到试听片段，暂无完整音源' : 'all sources failed'));
              });
              return;
            }
          }
          onError(new Error(reason === 'clip' ? '仅找到试听片段，暂无完整音源' : 'all sources failed'));
          return;
        }
        var srcIdx = tried;
        var src = sources[srcIdx];
        self._sourceIndex = srcIdx;
        tried++;
        var expectedForSource = expectedList[srcIdx] || 0;
        if (reason === 'clip') self.emit('notice', '已切换到完整音源');

        self._resolveCandidate(src, expectedToken).then(function (useSrc) {
          if (self._switchToken !== expectedToken) return;
          var readyHandled = false;
          var expected = expectedForSource || track.duration || 0;
          var clipProtected = !track.preview && track.source !== 'itunes' && track.source !== 'audius';
          var durationVerifyArmed = false;

          function verifyDurationLater() {
            var me2 = null, timer = 0, done = false;
            try { me2 = self.ws.getMediaElement(); } catch (e) {}
            if (!me2) return;
            function cleanup() {
              if (timer) clearTimeout(timer);
              try { me2.removeEventListener('loadedmetadata', check); } catch (e) {}
              try { me2.removeEventListener('durationchange', check); } catch (e) {}
            }
            function check() {
              if (done) return;
              if (self._switchToken !== expectedToken) { done = true; cleanup(); return; }
              var actual = 0;
              try { actual = self.ws.getDuration() || me2.duration || 0; } catch (e) {}
              if (!(actual > 0)) return;
              done = true;
              cleanup();
              if (clipProtected && self._isClip(actual, expected)) {
                console.warn('[P] late clip detected (' + actual.toFixed(1) + 's), trying next full source');
                try { self.ws.pause(); } catch (e) {}
                self._markBad(src);
                tryNext('clip');
                return;
              }
              self.fullDuration = actual;
              self.emit('ready', self.displayDuration());
            }
            me2.addEventListener('loadedmetadata', check);
            me2.addEventListener('durationchange', check);
            timer = setTimeout(function () { done = true; cleanup(); }, 6000);
          }

          function handleReady() {
            if (readyHandled || self._switchToken !== expectedToken) return;
            readyHandled = true;
            var actual = 0;
            try { actual = self.ws.getDuration() || 0; } catch (e) {}
            // 传入 peaks 后 WaveSurfer 不等整曲解码；若元数据已就绪则当场识别试听片段。
            if (actual > 0 && clipProtected && self._isClip(actual, expected)) {
              console.warn('[P] clip detected (' + actual.toFixed(1) + 's), trying next full source');
              try { self.ws.pause(); } catch (e) {}
              self._markBad(src);
              tryNext('clip');
              return;
            }
            if (actual > 0) self.fullDuration = actual;
            else if (!self.fullDuration) self.fullDuration = expected;
            self._suppressErrorUntil = Date.now() + 1500;
            delete self._badSrc[src];
            self.emit('ready', self.displayDuration());
            self._isSwitching = false;
            didPlay = true;
            if (autoplay) self.play();
            // 元数据尚未到达时先让音频起播，后台拿到真实时长再补做 30s 片段校验。
            if (actual <= 0 && clipProtected && !durationVerifyArmed) {
              durationVerifyArmed = true;
              verifyDurationLater();
            }
          }

          var me = null;
          try { me = self.ws.getMediaElement(); } catch (e) {}
          if (me) {
            try { me.autoplay = false; me.preload = 'auto'; } catch (e) {}
          }
          self.ws.once('ready', handleReady);
          self.ws.once('error', function (err) {
            if (self._switchToken !== expectedToken || readyHandled) return;
            readyHandled = true;
            self._markBad(src);
            tryNext('error');
          });
          // 关键提速：提供本地稳定 peaks + 预估时长，跳过 WaveSurfer 默认整曲 fetch/decode。
          // MediaElement 直接边缓冲边播；peaks 只负责即时波形外观与进度反馈。
          var instantPeaks = self._makePeaks(track.id + '|' + src);
          self.ws.load(useSrc, instantPeaks, expected || track.duration || 180);
          // 兜底：ready 事件偶发丢失时继续下一源
          setTimeout(function () {
            if (self._switchToken !== expectedToken || readyHandled) return;
            var actual = 0;
            try { actual = self.ws.getDuration() || 0; } catch (e) {}
            if (actual > 0) { handleReady(); return; }
            readyHandled = true;
            self._markBad(src);
            tryNext('timeout');
          }, 8000);
        }).catch(function (err) {
          if (self._switchToken !== expectedToken) return;
          self._markBad(src);
          console.debug('[P] source resolve fail: ' + (err && err.message));
          tryNext('error');
        });
      }
      tryNext();

      // === 预取前后一首 (后台解析, 不用 token); 下一首解析后预热音频, 切歌秒开 ===
      var nextIdx = index + 1;
      if (nextIdx < this.queue.length) {
        var nt = GT.getTrack(this.queue[nextIdx]);
        if (nt && nt.src) this._resolveSrc(nt.src).then(function (u) { self._warm(u); }).catch(function () {});
      }
      if (index - 1 >= 0) {
        var pt = GT.getTrack(this.queue[index - 1]);
        if (pt && pt.src) this._resolveSrc(pt.src).catch(function () {});
      }
    },

    currentTrack: function () {
      return this.index >= 0 && this.index < this.queue.length ? GT.getTrack(this.queue[this.index]) : null;
    },

    /* ---------- 整曲时长映射 ---------- */

    // 播放源内的时间 -> 整首歌里的时间
    songTime: function (t) { return t + this.songOffset; },

    // 播放器应展示的总时长：优先整曲真实时长，未知时回退音频长度
    displayDuration: function () {
      return this.fullDuration || this.ws.getDuration() || 0;
    },

    setSongOffset: function (sec) {
      this.songOffset = Math.max(0, sec || 0);
      // 只有 WaveSurfer 真在 playing 才更新进度 —— 防止 Audius 403 / CDN 拒时 UI 虚假推进
      try {
        if (this.ws && this.ws.isPlaying()) {
          this.emit('time', this.songTime(this.ws.getCurrentTime()), this.displayDuration());
        }
      } catch (e) { /* ws 可能未 ready */ }
    },

    /** 音量渐入渐出 (不改变用户音量设置, 只临时作用于 ws) */
    _fadeRaf: 0,
    _fadeVol: function (from, to, ms, done) {
      var self = this;
      if (this._fadeRaf) { cancelAnimationFrame(this._fadeRaf); this._fadeRaf = 0; }
      var t0 = performance.now();
      function step() {
        var k = Math.min(1, (performance.now() - t0) / Math.max(1, ms));
        var v = from + (to - from) * k;
        try { self.ws.setVolume(Math.max(0, Math.min(1, v))); } catch (e) {}
        if (k < 1) self._fadeRaf = requestAnimationFrame(step);
        else { self._fadeRaf = 0; if (done) done(); }
      }
      step();
    },
    play: function () {
      var target = this.muted ? 0 : this.volume;
      if (this._fadeRaf) { cancelAnimationFrame(this._fadeRaf); this._fadeRaf = 0; }
      try { this.ws.setVolume(0); } catch (e) {}
      var p = this.ws.play();
      if (p && p.catch) p.catch(function () { /* 自动播放被拦截时忽略 */ });
      this._fadeVol(0, target, 260);
    },
    pause: function () {
      var self = this, cur = this.volume;
      try { if (this.ws.getVolume) cur = this.ws.getVolume(); } catch (e) {}
      this._fadeVol(cur, 0, 140, function () {
        try { self.ws.pause(); } catch (e) {}
        try { self.ws.setVolume(self.muted ? 0 : self.volume); } catch (e) {}
      });
    },
    toggle: function () {
      if (this.ws.isPlaying()) this.pause();
      else this.play();
    },

    onFinished: function () {
      if (this.mode === 1) { this.load(this.index, true); return; }
      if (!this.autoNext) {
        this.ws.pause();
        this.emit('state', 'paused');
        return;
      }
      this.next(false);
    },

    next: function (user) {
      if (!this.queue.length) return;
      if (this.mode === 1 && !user) { this.load(this.index, true); return; }
      var next = this.index + 1;
      if (this.mode === 2) next = Math.floor(Math.random() * this.queue.length);
      else if (next >= this.queue.length) next = 0;
      this.load(next, true);
    },

    prev: function () {
      if (!this.queue.length) return;
      if (this.ws.getCurrentTime() > 3) { this.ws.setTime(0); return; }
      var prev = this.index - 1;
      if (this.mode === 2) prev = Math.floor(Math.random() * this.queue.length);
      if (prev < 0) prev = this.queue.length - 1;
      this.load(prev, true);
    },

    seek: function (ratio) {
      var d = this.ws.getDuration();
      if (!d) return;
      var r = Math.max(0, Math.min(1, ratio));
      if (this.isPreview && this.fullDuration) {
        // 进度条按整曲时长展示，跳转需换算回 30s 试听片段的可用范围
        this.ws.setTime(Math.max(0, Math.min(d, r * this.fullDuration - this.songOffset)));
      } else {
        this.ws.setTime(r * d);
      }
    },

    seekBy: function (delta) {
      var full = this.displayDuration();
      if (!full) return;
      this.seek((this.songTime(this.ws.getCurrentTime()) + delta) / full);
    },

    setVolume: function (v) {
      if (this._fadeRaf) { cancelAnimationFrame(this._fadeRaf); this._fadeRaf = 0; }
      this.volume = Math.max(0, Math.min(1, v));
      this.muted = false;
      this.ws.setVolume(this.volume);
      this.emit('volume', this.volume);
    },

    toggleMute: function () {
      this.muted = !this.muted;
      this.ws.setVolume(this.muted ? 0 : this.volume);
      this.emit('volume', this.muted ? 0 : this.volume);
      return this.muted;
    },

    setRate: function (r) {
      this.rate = r;
      this.ws.setPlaybackRate(r, true);
      this.emit('rate', r);
    },

    cycleMode: function () {
      this.mode = (this.mode + 1) % MODES.length;
      this.emit('mode', this.mode);
      return MODES[this.mode];
    },
    getMode: function () { return MODES[this.mode]; },

    toggleLike: function (id) {
      this.liked[id] = !this.liked[id];
      this.emit('like', id, this.liked[id]);
      return this.liked[id];
    },
    isLiked: function (id) { return !!this.liked[id]; },

    /* ---------- 试听（列表悬停短片段） ---------- */

    /** v20261224h：Howler 按需加载——只在首次试听时注入脚本（版本戳沿用 player.js 当前 ?v=） */
    ensureHowler: function (cb) {
      if (window.Howl) { cb(); return; }
      if (Player._howlerCbs) { Player._howlerCbs.push(cb); return; }
      Player._howlerCbs = [cb];
      var tag = document.querySelector('script[src*="assets/js/player.js"]');
      var m = tag && /[?&]v=([^&]+)/.exec(tag.src || '');
      var s = document.createElement('script');
      s.src = 'assets/vendor/howler.min.js' + (m ? '?v=' + m[1] : '');
      s.onload = function () {
        var list = Player._howlerCbs || [];
        Player._howlerCbs = null;
        list.forEach(function (f) { try { f(); } catch (e) {} });
      };
      s.onerror = function () { Player._howlerCbs = null; };
      document.head.appendChild(s);
    },

    preview: function (src, from) {
      if (!src) return;
      var self = this;
      var tok = ++this._pv;
      this.ensureHowler(function () {
        if (tok !== self._pv) return;             // 已失焦/切走：放弃迟到的试听
        if (typeof window.Howl !== 'function') return;
        try {
          if (self.howl) { try { self.howl.stop(); } catch (e) {} }
          self.howl = new Howl({
            src: [src],
            format: ['mp3', 'm4a', 'aac'],
            preload: true,
            html5: true,
            volume: 0.35,
            onend: function () { self.emit('preview-end'); }
          });
          self.howl.play();
          if (from) self.howl.seek(from);
        } catch (e) { /* 忽略试听失败 */ }
      });
    },
    stopPreview: function () {
      this._pv = (this._pv || 0) + 1;             // 作废尚未完成的按需加载回调
      if (this.howl) { try { this.howl.stop(); } catch (e) {} }
    }
  };

  window.GT = window.GT || {};
  window.GT.Player = Player;
})();
