/* 歌词模块：LRC / LRCLIB lyricsfile 解析 + 逐行逐字时间轴 */
(function () {
  'use strict';

  function parseTime(mm) {
    // "01:23.45" -> 83.45 ; "[mm:ss.xx]" -> seconds
    var m = /^(\d+):(\d+(?:[.:]\d+)?)$/.exec(String(mm).trim());
    if (!m) return null;
    var min = parseInt(m[1], 10);
    var sec = parseFloat(m[2].replace(':', '.'));
    if (isNaN(min) || isNaN(sec)) return null;
    return min * 60 + sec;
  }

  /* 解析标准 LRC: [mm:ss.xx]文本 */
  function parseLRC(text) {
    var lines = [];
    if (!text) return lines;
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var stamps = [];
      var m;
      var re = /\[(\d+:\d+(?:[.:]\d+)?)\]/g;
      while ((m = re.exec(line)) !== null) {
        var t = parseTime(m[1]);
        if (t !== null) stamps.push(t);
      }
      if (!stamps.length) return;
      var body = line.replace(re, '').trim();
      stamps.forEach(function (t) {
        lines.push({ time: t, text: body });
      });
    });
    lines.sort(function (a, b) { return a.time - b.time; });
    return lines;
  }

  /* 解析 LRCLIB lyricsfile (YAML 子集) -> 逐行 + 逐字 */
  function parseLyricsFile(yaml) {
    var lines = [];
    if (!yaml) return lines;
    var text = String(yaml).replace(/\r\n/g, '\n');
    var rawLines = text.split('\n');

    var cur = null;      // 当前行
    var curWord = null;  // 当前字
    var inWords = false;

    for (var i = 0; i < rawLines.length; i++) {
      var L = rawLines[i];
      if (!L.trim()) continue;

      // 行开始: "- text: ..."
      var mLine = /^-\s+text:\s*(.*)$/.exec(L);
      if (mLine) {
        if (cur) lines.push(cur);
        cur = { time: null, endTime: null, text: unquote(mLine[1]), words: [] };
        curWord = null;
        inWords = false;
        continue;
      }
      // 行级 start_ms / end_ms
      var mStart = /^\s{2}start_ms:\s*([\d.]+)/.exec(L);
      if (mStart && cur) { cur.time = parseFloat(mStart[1]) / 1000; continue; }
      var mEnd = /^\s{2}end_ms:\s*([\d.]+)/.exec(L);
      if (mEnd && cur) { cur.endTime = parseFloat(mEnd[1]) / 1000; continue; }
      // 进入 words 区
      if (/^\s{2}words:\s*$/.test(L)) { inWords = true; continue; }
      // 字: "  - text: ..."
      var mWord = /^\s{2}-\s+text:\s*(.*)$/.exec(L);
      if (mWord && cur) {
        curWord = { text: unquote(mWord[1]), start: null, end: null };
        cur.words.push(curWord);
        inWords = true;
        continue;
      }
      var mWStart = /^\s{4}start_ms:\s*([\d.]+)/.exec(L);
      if (mWStart && curWord) { curWord.start = parseFloat(mWStart[1]) / 1000; continue; }
      var mWEnd = /^\s{4}end_ms:\s*([\d.]+)/.exec(L);
      if (mWEnd && curWord) { curWord.end = parseFloat(mWEnd[1]) / 1000; continue; }
      // 新的 section 结束后重置
      if (/^\S/.test(L) && !/^-\s/.test(L)) { inWords = false; }
    }
    if (cur) lines.push(cur);

    lines = lines.filter(function (l) {
      return l.time !== null && l.time !== undefined && !isNaN(l.time);
    });
    lines.sort(function (a, b) { return a.time - b.time; });

    // 补齐缺失的字时间（按行内均分）
    lines.forEach(function (l) {
      var ws = l.words.filter(function (w) { return w.start !== null; });
      if (!ws.length) return;
      l.words.forEach(function (w) {
        if (w.start === null || w.start === undefined) {
          var idx = l.words.indexOf(w);
          var prev = l.words[idx - 1];
          w.start = prev && prev.end !== null ? prev.end : l.time;
          w.end = w.end === null ? w.start : w.end;
        }
      });
    });
    return lines;
  }

  function unquote(s) {
    var v = String(s).trim();
    if ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'")) {
      return v.slice(1, -1).replace(/\\"/g, '"');
    }
    return v;
  }

  /* 构建可查询的时间轴 */
  function Timeline(lines, plainText) {
    this.lines = lines || [];
    this.plain = plainText || '';
    this.hasWords = this.lines.some(function (l) { return l.words && l.words.length; });
  }

  Timeline.prototype.currentLine = function (t) {
    var idx = -1;
    for (var i = 0; i < this.lines.length; i++) {
      if (this.lines[i].time <= t) idx = i; else break;
    }
    return idx;
  };

  /* 当前逐字位置: 返回 {lineIndex, wordIndex, progress} */
  Timeline.prototype.currentWord = function (t) {
    for (var i = 0; i < this.lines.length; i++) {
      var l = this.lines[i];
      if (!l.words || !l.words.length) continue;
      var next = this.lines[i + 1];
      var limit = next ? next.time : Infinity;
      if (t >= l.time && t < limit) {
        for (var w = 0; w < l.words.length; w++) {
          var word = l.words[w];
          if (word.start === null) continue;
          var wordEnd = word.end !== null ? word.end : word.start + 0.4;
          if (t >= word.start && t < wordEnd) {
            return { lineIndex: i, wordIndex: w, progress: (t - word.start) / Math.max(0.001, wordEnd - word.start) };
          }
        }
        return { lineIndex: i, wordIndex: -1, progress: 0 };
      }
    }
    return { lineIndex: this.currentLine(t), wordIndex: -1, progress: 0 };
  };

  Timeline.prototype.toLRC = function () {
    return this.lines.map(function (l) {
      var m = Math.floor(l.time / 60);
      var s = (l.time % 60).toFixed(2);
      return '[' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + ']' + l.text;
    }).join('\n');
  };

  /* 增强型 LRC (A2 逐字标签 <mm:ss.xx>) 解析:
   * 优先调用开源 Lyrica.js (MIT) advanced 解析; 不可用时回退内置正则。
   * 输出本项目行结构 { time, endTime, text, words:[{text,start,end}] } */
  function parseEnhancedLRC(raw) {
    if (!raw || String(raw).indexOf('<') === -1) return null;
    var lines = [];
    var LyricaCtor = (typeof window !== 'undefined' && window.Lyrica) ? window.Lyrica : null;
    if (LyricaCtor) {
      try {
        var inst = new LyricaCtor(raw, { type: 'parse', isAdvanced: true });
        var d = inst && inst.getData ? inst.getData() : null;
        if (d && d.lines && d.times && d.linesCounts) {
          for (var i = 0; i < d.lines.length; i++) {
            var segs = d.lines[i] || [];
            var base = d.linesCounts[i];
            var nextBase = (i + 1 < d.linesCounts.length) ? d.linesCounts[i + 1] : d.times.length;
            var lineTime = d.times[base] / 1000;
            if (isNaN(lineTime)) continue;
            var words = [];
            var advSlots = nextBase - base - 1;
            if (advSlots >= segs.length && segs.length >= 1) {
              for (var j = 0; j < segs.length; j++) {
                var st = d.times[base + 1 + j] / 1000;
                var en = (j + 1 < segs.length) ? d.times[base + 2 + j] / 1000 : null;
                words.push({ text: segs[j], start: st, end: en });
              }
            }
            lines.push({ time: lineTime, endTime: null, text: segs.join(''), words: words });
          }
          if (lines.length) {
            lines.sort(function (a, b) { return a.time - b.time; });
            return lines;
          }
        }
      } catch (e) { /* 回退内置解析 */ }
    }
    raw.split(/\r?\n/).forEach(function (line) {
      var s = line.trim();
      var lineM = /^\[(\d+:\d+(?:[.:]\d+)?)\]/.exec(s);
      if (!lineM) return;
      var lt = parseTime(lineM[1]);
      var rest = s.slice(lineM[0].length);
      if (lt === null || rest.indexOf('<') === -1) return;
      var words = [], text = '';
      var re = /<(\d+:\d+(?:[.:]\d+)?)>([^<]*)/g, m;
      while ((m = re.exec(rest)) !== null) {
        var wt = parseTime(m[1]);
        if (wt === null || !m[2]) continue;
        words.push({ text: m[2], start: wt, end: null });
        text += m[2];
      }
      if (!words.length) return;
      for (var k = 0; k < words.length; k++) {
        words[k].end = (k + 1 < words.length) ? words[k + 1].start : null;
      }
      lines.push({ time: lt, endTime: null, text: text, words: words });
    });
    return lines.length ? lines : null;
  }

  /* 从 LRCLIB 记录构建时间轴，优先逐字 */
  function fromLRCLIB(rec) {
    if (!rec) return null;
    var lines = parseLyricsFile(rec.lyricsfile);
    if (!lines.length && rec.syncedLyrics) {
      // 增强型 LRC (含 <mm:ss.xx> 逐字标签) → Lyrica 解析逐字时间轴
      var enh = parseEnhancedLRC(rec.syncedLyrics);
      if (enh && enh.length) {
        lines = enh;
      } else {
        lines = parseLRC(rec.syncedLyrics).map(function (l) {
          return { time: l.time, endTime: null, text: l.text, words: [] };
        });
      }
    }
    if (!lines.length) return null;
    return new Timeline(lines, rec.plainLyrics || '');
  }

  window.GT = window.GT || {};
  window.GT.Lyrics = {
    parseLRC: parseLRC,
    parseLyricsFile: parseLyricsFile,
    parseEnhancedLRC: parseEnhancedLRC,
    fromLRCLIB: fromLRCLIB,
    Timeline: Timeline
  };
})();
