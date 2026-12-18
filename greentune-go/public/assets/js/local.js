/* 本地原创曲库（离线可用）
 * 音频由本地合成脚本生成（oscillator + 包络），MP3 编码，随站点一同部署。
 * 作为在线数据源不可用时的兜底，保证站点始终有可播放内容。
 */
(function () {
  'use strict';

  var LOCAL = [
    { id: 'lc1', title: '晚风与旧信封', artist: '绿音工作室', album: '慢速列车', genre: '民谣', file: 'w-feng.mp3', duration: 28.13, c1: '#31c27c', c2: '#0d6b47',
      lyrics: [[0, '风把信纸吹成了帆'], [4.2, '落在我没写完的那一行'], [8.6, '邮差说地址早就搬了家'], [13, '我把晚风折进口袋里藏'], [17.4, '慢一点 再慢一点'], [21, '让这封信走完这条路']] },
    { id: 'lc2', title: '霓虹雨夜', artist: '绿音工作室', album: '城市信号', genre: '电子', file: 'neon.mp3', duration: 19.83, c1: '#4f7cff', c2: '#22359c',
      lyrics: [[0, '雨点砸在信号塔上'], [3, '蓝屏的城市在倒带'], [6, '霓虹掉进积水里'], [9.4, '碎成一万块玻璃糖'], [12.4, '谁在雨里按下了播放']] },
    { id: 'lc3', title: '一杯拿铁的午后', artist: '绿音工作室', album: '第二杯半价', genre: '轻音乐', file: 'latte.mp3', duration: 32.51, c1: '#ffb347', c2: '#b25c12',
      lyrics: [[0, '奶泡还没散开'], [5, '窗外的光斜斜地照'], [10, '时针停在三点一刻'], [15, '整个下午都变得很慢'], [20, '喝完这杯再去吧'], [25, '把烦恼留在杯底']] },
    { id: 'lc4', title: '星尘', artist: '绿音工作室', album: '鲸落之前', genre: '流行', file: 'stardust.mp3', duration: 25.73, c1: '#a06bff', c2: '#4a2196',
      lyrics: [[0, '把银河折成纸飞机'], [5, '掷向没有尽头的夜'], [10, '我们都是没名字的星尘'], [15, '亮一次就够了']] },
    { id: 'lc5', title: '城市猎人', artist: '绿音工作室', album: '深夜追击', genre: '电子', file: 'hunter.mp3', duration: 18.99, c1: '#ff5b5b', c2: '#8c1d1d',
      lyrics: [[0, '霓虹灯是我的瞄准镜'], [3.8, '影子比人更诚实'], [7.6, '猎物其实是我自己'], [11.4, '在午夜十二点整']] },
    { id: 'lc6', title: '慢速列车', artist: '绿音工作室', album: '慢速列车', genre: '民谣', file: 'slowtrain.mp3', duration: 34.19, c1: '#4ecdc4', c2: '#1d6f6a',
      lyrics: [[0, '站台上的钟慢了三年'], [6, '没人愿意赶这班车'], [12, '窗外的山一帧一帧退'], [18, '我把终点改成沿途'], [25, '慢一点 再慢一点']] },
    { id: 'lc7', title: '雨落三分钟', artist: '绿音工作室', album: '第二杯半价', genre: '轻音乐', file: 'rain.mp3', duration: 29.48, c1: '#7aa7ff', c2: '#2b4c96',
      lyrics: [[0, '雨落了三分钟'], [5.5, '刚好够你说一句喜欢'], [11, '窗玻璃是旧的鼓面'], [16.5, '每一滴都在倒数'], [21, '三分钟 也算永远']] },
    { id: 'lc8', title: '写给未来的信', artist: '绿音工作室', album: '慢速列车', genre: '民谣', file: 'letter.mp3', duration: 30.77, c1: '#f06292', c2: '#8e2455',
      lyrics: [[0, '把今天折起来放进抽屉'], [6, '署名是明天的自己'], [12, '希望你还留着那张唱片'], [18, '也希望你还愿意听下去']] },
    { id: 'lc9', title: '你的影子', artist: '绿音工作室', album: '回声房间', genre: '轻音乐', file: 'shadow.mp3', duration: 26.92, c1: '#ffd166', c2: '#a9761a',
      lyrics: [[0, '你的影子比人先到'], [5, '在门口替我按了灯'], [10.5, '它比谁都了解我的沉默'], [16, '却从不替我开口']] },
    { id: 'lc10', title: '无人之境', artist: '绿音工作室', album: '旷野信号', genre: '轻音乐', file: 'nowhere.mp3', duration: 36.01, c1: '#48c9b0', c2: '#17604f',
      lyrics: [[0, '一直往东 越过最后一块路牌'], [7, '风变得很轻 像有人在告别'], [14, '没有人知道这里的名字'], [21, '也没有人听见我的歌']] },
    { id: 'lc11', title: '归途', artist: '绿音工作室', album: '慢速列车', genre: '流行', file: 'hometown.mp3', duration: 23.87, c1: '#ff8a5c', c2: '#a33f18',
      lyrics: [[0, '行李箱在站台画了个圈'], [4.5, '车灯一盏一盏亮起来'], [9, '我把回家的路记在心里'], [13.5, '闭上眼就到了']] },
    { id: 'lc12', title: '海边的第七天', artist: '绿音工作室', album: '旷野信号', genre: '民谣', file: 'sea7.mp3', duration: 28.48, c1: '#38b6ff', c2: '#134f80',
      lyrics: [[0, '第七天的海是青灰色'], [5.5, '浪把脚印一遍遍擦掉'], [11, '我们说好不告别'], [16, '只是换个方向继续找']] }
  ];

  function localTracks() {
    return LOCAL.map(function (t) {
      return {
        id: t.id, source: 'local', title: t.title, artist: t.artist, album: t.album,
        genre: t.genre, duration: t.duration, year: 2026,
        art: 'assets/img/covers/' + t.id + '.svg',
        artLarge: 'assets/img/covers/' + t.id + '.svg',
        src: 'assets/audio/' + t.file, preview: false, plays: 0,
        c1: t.c1, c2: t.c2, localLyrics: t.lyrics
      };
    });
  }

  /* 本地曲目歌词 -> 时间轴（逐行） */
  function localTimeline(track) {
    var entry = LOCAL.filter(function (t) { return t.id === track.id; })[0];
    if (!entry) return null;
    var lines = entry.lyrics.map(function (l) {
      return { time: l[0], endTime: null, text: l[1], words: [] };
    });
    return new window.GT.Lyrics.Timeline(lines, entry.lyrics.map(function (l) { return l[1]; }).join('\n'));
  }

  window.GT = window.GT || {};
  window.GT.Local = {
    tracks: localTracks,
    timeline: localTimeline
  };
})();
