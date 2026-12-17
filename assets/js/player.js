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
      this.ws.on('error', function (err) { self.emit('error', err); });
      this.ws.on('loading', function (p) { self.emit('loading', p); });
      this.ws.on('decode', function (d) { self.emit('decode', d); });

      this.ws.setVolume(this.volume);

      // 允许 WebAudio 分析(频谱)与 canvas 取色(封面主题)读取跨源音频
      try {
        var me = this.ws.getMediaElement();
        if (me) me.crossOrigin = 'anonymous';
      } catch (e) { /* 忽略 */ }

      // Howler: 用于"试听"(短片段)与收藏/播放等音效
      this.howl = new Howl({
        src: [''],
        format: ['mp3'],
        preload: false,
        html5: true,
        volume: 0.8,
        onend: function () { self.emit('preview-end'); }
      });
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
      this.queue = (ids || []).slice();
      this.index = typeof startIndex === 'number' ? startIndex : 0;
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

    load: function (index, autoplay) {
      if (index < 0 || index >= this.queue.length) return;
      this.index = index;
      var track = GT.getTrack(this.queue[index]);
      if (!track) {
        console.warn('[P] track not found for id=' + this.queue[index]);
        return;
      }

      this.isPreview = !!track.preview;
      this.fullDuration = track.duration || 0;
      this.songOffset = 0;
      this.emit('track', track);
      this.emit('loading', 0);

      var self = this;
      var src = track.src;
      if (!src) {
        console.warn('[P] track has no src: ' + track.id);
        this.emit('error', new Error('no src'));
        return;
      }

      // === 预取 blob URL（已有的话秒开） ===
      var useSrc = this._urlCache[src] || src;

      // === 1) 先给原生 <audio> 设置 autoplay + canplay 监听（最秒播路径）===
      var me = null;
      try { me = this.ws.getMediaElement(); } catch (e) {}

      var didPlay = false;
      var playNow = function () {
        if (didPlay) return;
        didPlay = true;
        self.emit('ready', self.displayDuration());
        if (autoplay) self.play();
      };

      if (me) {
        // 原生 canplay 事件 — 只要有一点缓冲就播（不等 WaveSurfer 解码波形）
        var onCanPlay = function () {
          playNow();
          me.removeEventListener('canplay', onCanPlay);
          me.removeEventListener('playing', onCanPlay);
        };
        me.addEventListener('canplay', onCanPlay, { once: true });
        me.addEventListener('playing', onCanPlay, { once: true });
        // autoplay 属性 — 浏览器自动缓冲到可播就开始
        if (autoplay) me.autoplay = true;
        me.preload = 'auto';
        // remove 可能残留的 old src 事件
      }

      // === 2) WaveSurfer load（它还会解码波形用于进度条，但我们不等待它播）===
      this.ws.load(useSrc);

      // === 3) 多路径保底（防止 WaveSurfer ready/canplay 长时间不来）===
      this.ws.once('ready', playNow);
      this.ws.once('error', function () { playNow(); });
      // 800ms 硬超时 — 不管怎样都 try play
      setTimeout(function () { playNow(); }, 800);

      // === 4) 预取前后一首 ===
      var nextIdx = index + 1;
      if (nextIdx < this.queue.length) {
        var nt = GT.getTrack(this.queue[nextIdx]);
        if (nt && nt.src) this.prefetch(nt.src);
      }
      if (index - 1 >= 0) {
        var pt = GT.getTrack(this.queue[index - 1]);
        if (pt && pt.src) this.prefetch(pt.src);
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
      this.emit('time', this.songTime(this.ws.getCurrentTime()), this.displayDuration());
    },

    play: function () {
      var p = this.ws.play();
      if (p && p.catch) p.catch(function () { /* 自动播放被拦截时忽略 */ });
    },
    pause: function () { this.ws.pause(); },
    toggle: function () {
      if (this.ws.isPlaying()) this.ws.pause();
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

    preview: function (src, from) {
      if (!src) return;
      var self = this;
      try {
        this.howl.stop();
        this.howl = new Howl({
          src: [src],
          format: ['mp3', 'm4a', 'aac'],
          preload: true,
          html5: true,
          volume: 0.35,
          onend: function () { self.emit('preview-end'); }
        });
        this.howl.play();
        if (from) this.howl.seek(from);
      } catch (e) { /* 忽略试听失败 */ }
    },
    stopPreview: function () { try { this.howl.stop(); } catch (e) {} }
  };

  window.GT = window.GT || {};
  window.GT.Player = Player;
})();
