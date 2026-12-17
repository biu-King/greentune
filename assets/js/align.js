/* 音频-歌词对齐模块
 *
 * 背景：iTunes 官方试听片段是从整首歌中截取的 30 秒，起点未知。
 * LRCLIB 的歌词时间戳相对整首歌。若不校正偏移，播放时高亮的歌词行
 * 就会与实际唱到的位置错位（"唱到哪里歌词到哪里"就无法成立）。
 *
 * 做法（匹配滤波 / 归一化互相关）：
 *  1. 解码试听片段 -> 抽取连续能量包络 e[n]（每 50ms 一帧）；
 *  2. 用 LRCLIB 逐字时间戳构造整首歌的"演唱掩膜" m[n]；
 *  3. 对每个候选偏移 shift 计算归一化互相关 NCC(shift)，
 *     取峰值位置作为对齐偏移。
 *
 * 相比二值化活动匹配，连续包络保留了力度变化，可区分周期性相似的
 * 乐句（例如 2.7 秒一句的循环），峰值更锐利。
 */
(function () {
  'use strict';

  var HOP = 0.05;          // 50ms 分析帧

  /* ---------- 音频包络 ---------- */

  function envelopeFromBuffer(buffer) {
    var chans = buffer.numberOfChannels;
    var len = buffer.length;
    var sr = buffer.sampleRate;
    var hopSamples = Math.max(1, Math.round(HOP * sr));
    var n = Math.floor(len / hopSamples);
    var env = new Float32Array(n);

    for (var c = 0; c < chans; c++) {
      var data = buffer.getChannelData(c);
      for (var i = 0; i < n; i++) {
        var sum = 0;
        var base = i * hopSamples;
        for (var k = 0; k < hopSamples; k++) {
          var s = data[base + k] || 0;
          sum += s * s;
        }
        env[i] += Math.sqrt(sum / hopSamples);
      }
    }
    for (var j = 0; j < n; j++) env[j] /= chans;

    // 对数压缩，接近人耳对动态的感受
    var log = new Float32Array(n);
    for (var t = 0; t < n; t++) log[t] = Math.log(1 + 1000 * env[t]);

    // 去均值 + 归一化 -> 便于做相关
    var mean = 0;
    for (var m = 0; m < n; m++) mean += log[m];
    mean /= n || 1;
    var norm = new Float32Array(n);
    var ss = 0;
    for (var q = 0; q < n; q++) { norm[q] = log[q] - mean; ss += norm[q] * norm[q]; }
    var sd = Math.sqrt(ss / (n || 1)) || 1;
    for (var z = 0; z < n; z++) norm[z] /= sd;

    return { env: norm, raw: log, hop: HOP, duration: buffer.duration };
  }

  /* ---------- 演唱掩膜 ---------- */

  function maskFromTimeline(timeline, totalDuration) {
    var last = 0;
    timeline.lines.forEach(function (l) {
      if (l.time > last) last = l.time;
      if (l.endTime && l.endTime > last) last = l.endTime;
      (l.words || []).forEach(function (w) {
        if (w.start && w.start > last) last = w.start;
      });
    });
    var total = Math.max(totalDuration || 0, last + 5);
    var n = Math.max(1, Math.ceil(total / HOP));
    var mask = new Float32Array(n);

    timeline.lines.forEach(function (line) {
      var words = (line.words && line.words.length) ? line.words : null;
      if (words) {
        words.forEach(function (w) {
          if (w.start === null || w.start === undefined) return;
          var s = Math.max(0, Math.floor(w.start / HOP));
          var e = Math.min(n, Math.ceil(((w.end !== null && w.end !== undefined) ? w.end : w.start + 0.25) / HOP));
          for (var i = s; i < e; i++) mask[i] = 1;
        });
      } else {
        var ls = Math.max(0, Math.floor(line.time / HOP));
        var le = Math.min(n, Math.ceil((line.time + 2.5) / HOP));
        for (var j = ls; j < le; j++) mask[j] = 1;
      }
    });

    // 掩膜同样做零均值归一化，配合互相关使用
    var mm = 0, i2;
    for (i2 = 0; i2 < n; i2++) mm += mask[i2];
    mm /= n || 1;
    var ss2 = 0;
    for (i2 = 0; i2 < n; i2++) { mask[i2] -= mm; ss2 += mask[i2] * mask[i2]; }
    var msd = Math.sqrt(ss2 / (n || 1)) || 1;
    for (i2 = 0; i2 < n; i2++) mask[i2] /= msd;

    return { mask: mask, hop: HOP, duration: total };
  }

  /* ---------- 归一化互相关搜索 ---------- */

  function bestOffset(previewEnv, songMask) {
    var p = previewEnv.env;
    var m = songMask.mask;
    var pLen = p.length;
    if (!pLen || !m.length) return { offset: 0, score: 0, confidence: 0 };

    var pNorm = 0;
    for (var i = 0; i < pLen; i++) pNorm += p[i] * p[i];
    pNorm = Math.sqrt(pNorm) || 1;

    var maxShift = m.length - pLen;
    if (maxShift < 0) {
      // 歌词总时长短于试听片段：无法对齐
      return { offset: 0, score: 0, confidence: 0, candidates: 0 };
    }

    var best = { offset: 0, score: -2 };
    var scores = [];
    for (var shift = 0; shift <= maxShift; shift++) {
      var dot = 0;
      for (var j = 0; j < pLen; j++) dot += p[j] * m[shift + j];
      var mNorm = 0;
      for (var k = 0; k < pLen; k++) mNorm += m[shift + k] * m[shift + k];
      mNorm = Math.sqrt(mNorm) || 1;
      var ncc = dot / (pNorm * mNorm);
      scores.push(ncc);
      if (ncc > best.score) best = { offset: shift * HOP, score: ncc };
    }

    // 置信度：峰值相对次峰与整体分布的突出程度
    var sorted = scores.slice().sort(function (a, b) { return a - b; });
    var median = sorted[Math.floor(sorted.length / 2)] || 0;
    var second = sorted[sorted.length - 2] || 0;
    var separation = best.score - Math.max(second, median);
    var confidence = Math.max(0, Math.min(1, separation / Math.max(0.08, Math.abs(best.score))));

    return {
      offset: best.offset,
      score: best.score,
      confidence: confidence,
      candidates: scores.length
    };
  }

  /* ---------- 主入口 ---------- */

  function align(track, timeline, opts) {
    opts = opts || {};
    if (!timeline || !timeline.lines.length) return Promise.resolve(null);
    if (!track || !track.src) return Promise.resolve(null);
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve(null);

    var ctx = new AC();

    return fetch(track.src)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      })
      .then(function (buf) { return ctx.decodeAudioData(buf); })
      .then(function (audioBuf) {
        var prev = envelopeFromBuffer(audioBuf);
        var song = maskFromTimeline(timeline, track.duration);
        var res = bestOffset(prev, song);
        res.previewDuration = prev.duration;
        res.songDuration = song.duration;
        return res;
      })
      .catch(function () { return null; })
      .then(function (r) {
        try { ctx.close(); } catch (e) { /* ignore */ }
        return r;
      });
  }

  window.GT = window.GT || {};
  window.GT.Align = {
    align: align,
    envelopeFromBuffer: envelopeFromBuffer,
    maskFromTimeline: maskFromTimeline,
    bestOffset: bestOffset,
    HOP: HOP
  };
})();
