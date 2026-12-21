/* 音乐数据源适配层
 * - iTunes Search API : 权威曲目元数据(歌手/歌名/专辑/封面/时长) + 官方试听片段
 * - LRCLIB             : 开源歌词库，提供逐行 LRC 与逐字(词级)时间戳
 * - Audius             : 开源音乐平台，提供完整长度可播放音频流(CC 授权)
 */
(function () {
  'use strict';

  var ITUNES = 'https://itunes.apple.com/search?term=';
  var AUDIUS = 'https://discoveryprovider.audius.co/v1/';
  var LRCLIB = 'https://lrclib.net/api/';
  var APP_NAME = 'greentune';

  var jsonCache = Object.create(null);

  function fetchJSON(url, opts) {
    if (jsonCache[url]) return jsonCache[url];
    var p = fetch(url, opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
    jsonCache[url] = p;
    p.catch(function () { delete jsonCache[url]; });
    return p;
  }

  /* ---------------- iTunes ---------------- */

  /* iTunes 默认区店返回英文艺名（如 Jay Chou），
   * 因此中文搜索需要做别名扩展，否则"周杰伦"匹配不到。 */
  var ARTIST_ALIAS = {
    '周杰伦': ['Jay Chou'], '周杰倫': ['Jay Chou'],
    '陈奕迅': ['Eason Chan'], '陳奕迅': ['Eason Chan'],
    '邓紫棋': ['G.E.M.'], '邓紫棋G.E.M.': ['G.E.M.'],
    '王菲': ['Faye Wong'], '林俊杰': ['JJ Lin'], '林俊傑': ['JJ Lin'],
    '张学友': ['Jacky Cheung'], '張學友': ['Jacky Cheung'],
    '刘德华': ['Andy Lau'], '劉德華': ['Andy Lau'],
    '薛之谦': ['Joker Xue'], '薛之謙': ['Joker Xue'],
    '邓丽君': ['Teresa Teng'], '鄧麗君': ['Teresa Teng'],
    '蔡依林': ['Jolin Tsai'], '五月天': ['Mayday'], '五月天樂團': ['Mayday'],
    '莫文蔚': ['Karen Mok'], '梁静茹': ['Fish Leong'], '梁靜茹': ['Fish Leong'],
    '孙燕姿': ['Sun Yanzi', 'Stefanie Sun'], '孫燕姿': ['Sun Yanzi', 'Stefanie Sun'],
    '周深': ['Zhou Shen'], '毛不易': ['Mao Buyi'], '李荣浩': ['Li Ronghao'], '李榮浩': ['Li Ronghao'],
    '薛凯琪': ['Fiona Sit'], '薛凱琪': ['Fiona Sit'], '王力宏': ['Leehom Wang'], '王力宏': ['Leehom Wang'],
    '陶喆': ['David Tao'], '蔡健雅': ['Tanya Chua'], '萧敬腾': ['Jam Hsiao'], '蕭敬騰': ['Jam Hsiao'],
    '潘玮柏': ['Wilber Pan'], '潘瑋柏': ['Wilber Pan'], '吴克群': ['Kenji Wu'], '吳克群': ['Kenji Wu'],
    '朴树': ['Pu Shu'], '樸樹': ['Pu Shu'], '陈粒': ['Chen Li'], '陳粒': ['Chen Li'],
    '赵雷': ['Zhao Lei'], '趙雷': ['Zhao Lei'], '郝云': ['Hao Yun'], '郝雲': ['Hao Yun'],
    '宋冬野': ['Song Dongye'], '宋冬野': ['Song Dongye'], '马頔': ['Ma Di'], '馬頔': ['Ma Di'],
    '陈鸿宇': ['Chen Hongyu'], '陳鴻宇': ['Chen Hongyu'], '告五人': ['Accusefive'],
    '落日飞车': ['Sunset Rollercoaster'], '落日飛車': ['Sunset Rollercoaster'],
    '陈绮贞': ['Cheer Chen'], '陳綺貞': ['Cheer Chen'], '田馥甄': ['Hebe Tien'], '田馥甄': ['Hebe Tien'],
    '杨丞琳': ['Rainie Yang'], '楊丞琳': ['Rainie Yang'], '张韶涵': ['Angela Zhang'], '張韶涵': ['Angela Zhang'],
    '王心凌': ['Cyndi Wang'], '萧亚轩': ['Elva Hsiao'], '蕭亞軒': ['Elva Hsiao'],
    '周笔畅': ['Zhou Bichang'], '周筆暢': ['Zhou Bichang'], '李宇春': ['Li Yuchun'], '張靚穎': ['Jane Zhang'],
    '谭维维': ['Tan Weiwei'], '譚維維': ['Tan Weiwei'], '戴佩妮': ['Penny Tai'], '汪苏泷': ['Wang Sulong'],
    '泰勒·斯威夫特': ['Taylor Swift'], '泰勒史威夫': ['Taylor Swift'],
    '爱德华·希兰': ['Ed Sheeran'], '愛德華希蘭': ['Ed Sheeran'],
    '贾斯汀·比伯': ['Justin Bieber'], '賈斯汀比伯': ['Justin Bieber'],
    '碧昂丝': ['Beyonce'], '碧昂絲': ['Beyonce'],
    '艾薇儿': ['Avril Lavigne'], '艾薇兒': ['Avril Lavigne'],
    '查理·普尔': ['Charlie Puth'], '艾莉·桑希': ['Ellie Goulding'],
    '萨布丽娜·卡罗': ['Sabrina Carpenter'], '布兰妮': ['Britney Spears'], '布蘭妮': ['Britney Spears']
  };

  function expandTerm(term) {
    var out = [term];
    var alias = ARTIST_ALIAS[term];
    if (alias) alias.forEach(function (a) { if (out.indexOf(a) === -1) out.push(a); });
    // 同时尝试繁体/简体互查（常见姓氏写法差异）
    if (/[一-龥]/.test(term)) {
      var trad = { '杰': '傑', '伦': '倫', '陈': '陳', '张': '張', '刘': '劉', '杨': '楊', '谦': '謙', '荣': '榮', '华': '華', '东': '東', '飞': '飛', '车': '車' };
      var conv = term.replace(/[一-龥]/g, function (c) { return trad[c] || c; });
      if (conv !== term && out.indexOf(conv) === -1) out.push(conv);
    }
    return out;
  }

  function mapITunesResult(r) {
    return {
      id: 'it_' + r.trackId,
      source: 'itunes',
      title: r.trackName,
      artist: r.artistName,
      album: r.collectionName,
      genre: (r.primaryGenreName || '流行'),
      duration: Math.round((r.trackTimeMillis || 0) / 1000),
      year: r.releaseDate ? parseInt(String(r.releaseDate).slice(0, 4), 10) : 0,
      art: (r.artworkUrl100 || '').replace('100x100', '300x300'),
      artLarge: (r.artworkUrl100 || '').replace('100x100', '600x600'),
      src: r.previewUrl || '',
      preview: !!r.previewUrl,
      trackId: r.trackId,
      artistId: r.artistId,
      collectionId: r.collectionId
    };
  }

  function itunesSearch(term, limit) {
    var terms = expandTerm(term);
    var jobs = terms.map(function (t) {
      var url = ITUNES + encodeURIComponent(t) + '&entity=song&limit=' + (limit || 30);
      return fetchJSON(url).then(function (res) {
        return (res.results || []).map(mapITunesResult);
      }).catch(function () { return []; });
    });

    return Promise.all(jobs).then(function (lists) {
      var seen = Object.create(null);
      var out = [];
      lists.forEach(function (list) {
        list.forEach(function (t) {
          if (!t.src || seen[t.id]) return;
          seen[t.id] = 1;
          out.push(t);
        });
      });
      return out;
    });
  }

  /* 热门歌单来源: iTunes 官方精选合集 */
  function itunesCollections() {
    var url = 'https://itunes.apple.com/WebObjects/MZStoreServices.woa/ws/wsSearch' +
      '?term=' + encodeURIComponent('精选歌单') + '&media=music&entity=album&limit=24';
    return fetchJSON(url).then(function (res) {
      return (res.results || []).map(function (r) {
        return {
          id: 'col_' + r.collectionId,
          name: r.collectionName,
          artist: r.artistName,
          art: (r.artworkUrl100 || '').replace('100x100', '400x400'),
          count: r.trackCount || 0,
          collectionId: r.collectionId
        };
      });
    }).catch(function () { return []; });
  }

  function itunesAlbumTracks(collectionId, limit) {
    var url = 'https://itunes.apple.com/lookup?id=' + collectionId +
      '&entity=song&limit=' + (limit || 30);
    return fetchJSON(url).then(function (res) {
      return (res.results || []).filter(function (r) { return r.wrapperType === 'track' && r.previewUrl; })
        .map(function (r) {
          return {
            id: 'it_' + r.trackId,
            source: 'itunes',
            title: r.trackName,
            artist: r.artistName,
            album: r.collectionName,
            genre: (r.primaryGenreName || '流行'),
            duration: Math.round((r.trackTimeMillis || 0) / 1000),
            year: r.releaseDate ? parseInt(String(r.releaseDate).slice(0, 4), 10) : 0,
            art: (r.artworkUrl100 || '').replace('100x100', '300x300'),
            artLarge: (r.artworkUrl100 || '').replace('100x100', '600x600'),
            src: r.previewUrl,
            preview: true,
            trackId: r.trackId,
            artistId: r.artistId,
            collectionId: r.collectionId
          };
        });
    });
  }

  /* 艺人页: 热门歌曲 + 专辑 */
  function mapAlbum(r) {
    return {
      id: 'col_' + r.collectionId,
      name: r.collectionName,
      artist: r.artistName,
      art: (r.artworkUrl100 || '').replace('100x100', '400x400'),
      count: r.trackCount || 0,
      collectionId: r.collectionId
    };
  }

  function itunesArtist(artistId) {
    var base = 'https://itunes.apple.com/lookup?id=' + artistId + '&entity=';
    return Promise.all([
      fetchJSON(base + 'song&limit=20').catch(function () { return {}; }),
      fetchJSON(base + 'album&limit=12').catch(function () { return {}; })
    ]).then(function (rs) {
      return {
        songs: (rs[0].results || []).filter(function (r) { return r.wrapperType === 'track' && r.previewUrl; }).map(mapITunesResult),
        albums: (rs[1].results || []).filter(function (r) { return r.wrapperType === 'collection'; }).map(mapAlbum)
      };
    });
  }

  function itunesArtistByName(name) {
    return Promise.all([
      itunesSearch(name, 15),
      fetchJSON(ITUNES + encodeURIComponent(name) + '&entity=album&limit=10').catch(function () { return {}; })
    ]).then(function (rs) {
      return {
        songs: rs[0],
        albums: (rs[1].results || []).filter(function (r) { return r.wrapperType === 'collection'; }).map(mapAlbum)
      };
    });
  }

  /* 搜索: 歌手 / 专辑 (用于搜索类型 Tab)
   * iTunes 艺人实体的合法参数是 entity=musicArtist（entity=artist 会被接口 400 拒绝）；
   * 中文艺名先做别名扩展，仍为空则从歌曲搜索结果聚合歌手兜底。 */
  function itunesArtistSearch(term, limit) {
    var terms = expandTerm(term);
    var jobs = terms.map(function (t) {
      return fetchJSON(ITUNES + encodeURIComponent(t) + '&entity=musicArtist&limit=' + (limit || 20))
        .then(function (res) { return res.results || []; })
        .catch(function () { return []; });
    });
    return Promise.all(jobs).then(function (lists) {
      var seen = Object.create(null);
      var out = [];
      lists.forEach(function (list) {
        list.forEach(function (r) {
          if (!r.artistId || seen[r.artistId]) return;
          seen[r.artistId] = 1;
          out.push({
            id: 'ar_' + r.artistId,
            name: r.artistName,
            genre: r.primaryGenreName || '歌手',
            art: (r.artworkUrl100 || '').replace('100x100', '400x400'),
            artistId: r.artistId
          });
        });
      });
      if (out.length) return out;
      // 兜底: 聚合歌曲结果中的歌手
      return itunesSearch(term, 30).then(function (songs) {
        var s2 = Object.create(null);
        songs.forEach(function (t) {
          if (!t.artistId || s2[t.artistId]) return;
          s2[t.artistId] = 1;
          out.push({ id: 'ar_' + t.artistId, name: t.artist, genre: t.genre || '歌手', art: t.art, artistId: t.artistId });
        });
        return out.slice(0, limit || 20);
      });
    });
  }

  function itunesAlbumSearch(term, limit) {
    return fetchJSON(ITUNES + encodeURIComponent(term) + '&entity=album&limit=' + (limit || 20))
      .then(function (res) {
        return (res.results || []).filter(function (r) { return r.wrapperType === 'collection'; })
          .map(mapAlbum);
      }).catch(function () { return []; });
  }

  /* ---------------- Audius (开源平台, 完整长度音频) ---------------- */

  function mapAudius(t) {
    var art = t.artwork || {};
    return {
      id: 'au_' + t.id,
      source: 'audius',
      title: t.title,
      artist: (t.user && t.user.name) || '未知艺术家',
      album: t.genre || '开源曲库',
      genre: t.genre || '开源',
      duration: Math.round(t.duration || 0),
      year: (t.release_date ? parseInt(String(t.release_date).slice(0, 4), 10) : 0),
      art: art['480x480'] || art['150x150'] || '',
      artLarge: art['1000x1000'] || art['480x480'] || '',
      src: (t.stream && t.stream.url) || '',
      preview: false,
      plays: t.play_count || 0,
      likes: t.like_count || 0,
      audiusId: t.id
    };
  }

  function audiusTracks(query, limit) {
    var url = AUDIUS + 'tracks/search?query=' + encodeURIComponent(query) +
      '&app_name=' + APP_NAME;
    return fetchJSON(url).then(function (res) {
      return (res.data || []).slice(0, limit || 30).map(mapAudius)
        .filter(function (t) { return t.src; });
    });
  }

  function audiusTrending(genre, limit) {
    var url = AUDIUS + 'tracks/trending?genre=' + encodeURIComponent(genre || 'pop') +
      '&app_name=' + APP_NAME;
    return fetchJSON(url).then(function (res) {
      return (res.data || []).slice(0, limit || 30).map(function (t) {
        var art = t.artwork || {};
        return {
          id: 'au_' + t.id,
          source: 'audius',
          title: t.title,
          artist: (t.user && t.user.name) || '未知艺术家',
          album: t.genre || '开源曲库',
          genre: t.genre || '开源',
          duration: Math.round(t.duration || 0),
          year: 0,
          art: art['480x480'] || art['150x150'] || '',
          artLarge: art['1000x1000'] || art['480x480'] || '',
          src: (t.stream && t.stream.url) || '',
          preview: false,
          plays: t.play_count || 0,
          audiusId: t.id
        };
      }).filter(function (t) { return t.src; });
    });
  }

  /* 按曲目 id 还原元数据（刷新后恢复播放队列用） */
  function resolveTrack(id) {
    if (id.indexOf('it_') === 0) {
      return fetchJSON('https://itunes.apple.com/lookup?id=' + id.slice(3)).then(function (res) {
        var r = (res.results || []).filter(function (x) { return x.wrapperType === 'track' && x.previewUrl; })[0];
        return r ? mapITunesResult(r) : null;
      });
    }
    if (id.indexOf('au_') === 0) {
      return fetchJSON(AUDIUS + 'tracks/' + id.slice(3) + '?app_name=' + APP_NAME).then(function (res) {
        var t = (res.data || [])[0];
        return t ? mapAudius(t) : null;
      });
    }
    if (id.indexOf('lc') === 0) {
      var lt = (window.GT.Local.tracks() || []).filter(function (t) { return t.id === id; })[0];
      return Promise.resolve(lt || null);
    }
    return Promise.resolve(null);
  }

  /* ---------------- LRCLIB 歌词 ---------------- */

  /* 常见繁简字对照，用于把 iTunes 的繁体名对上 LRCLIB 的简体条目 */
  var T2S = {
    '愛': '爱', '樂': '乐', '夢': '梦', '傷': '伤', '淚': '泪', '們': '们', '個': '个',
    '這': '这', '那': '那', '說': '说', '話': '话', '時': '时', '間': '间', '還': '还',
    '沒': '没', '後': '后', '來': '来', '過': '过', '對': '对', '長': '长', '開': '开',
    '關': '关', '聽': '听', '見': '见', '讓': '让', '給': '给', '從': '从', '會': '会',
    '為': '为', '與': '与', '麼': '么', '樣': '样', '點': '点', '頭': '头', '邊': '边',
    '夢': '梦', '淺': '浅', '誰': '谁', '風': '风', '飛': '飞', '雲': '云', '電': '电',
    '車': '车', '門': '门', '風': '风', '雲': '云', '親': '亲', '聲': '声', '遠': '远',
    '離': '离', '記': '记', '約': '约', '舊': '旧', '歲': '岁', '歸': '归', '燈': '灯',
    '靜': '静', '樂': '乐', '島': '岛', '邊': '边', '願': '愿', '歲': '岁', '義': '义',
    '當': '当', '頭': '头', '們': '们', '問': '问', '間': '间', '學': '学', '會': '会',
    '國': '国', '語': '语', '愛': '爱', '歡': '欢', '樂': '乐', '寶': '宝', '夢': '梦',
    '記': '记', '憶': '忆', '認': '认', '識': '识', '單': '单', '獨': '独', '傷': '伤',
    '溫': '温', '暖': '暖', '總': '总', '有': '有', '些': '些', '時': '时', '候': '候',
    '知': '知', '道': '道', '請': '请', '把': '把', '這': '这', '份': '份', '愛': '爱',
    '給': '给', '最': '最', '美': '美', '好': '好', '記': '记', '得': '得', '讓': '让',
    '我': '我', '們': '们', '一': '一', '起': '起', '走': '走', '到': '到', '老': '老',
    '去': '去', '還': '还', '有': '有', '多': '多', '少': '少', '年': '年', '光': '光'
  };

  function toSimplified(s) {
    return String(s || '').split('').map(function (c) {
      return T2S[c] || c;
    }).join('');
  }

  function normKey(s) {
    return toSimplified(s).toLowerCase().replace(/[\s\-_·・'’"“”()（）\[\]【】.,!！?？:：;；]/g, '');
  }

  /* 精确匹配: 歌手 + 歌名 + 专辑 + 时长
   * iTunes 与 LRCLIB 的专辑名常不一致（如 繁体/简体、Deluxe 等），
   * 因此逐级放宽：先四项全匹配，再去掉专辑，再去掉时长。 */
  function lyricsExact(track) {
    var artist = track.artist || '';
    var title = track.title || '';
    var album = track.album || '';
    var dur = track.duration || 0;

    var attempts = [
      { artist_name: artist, track_name: title, album_name: album, duration: dur },
      { artist_name: artist, track_name: title, album_name: album },
      { artist_name: artist, track_name: title },
      { artist_name: artist, track_name: title, duration: dur }
    ];

    return attempts.reduce(function (chain, params) {
      return chain.then(function (acc) {
        if (acc) return acc;
        var url = LRCLIB + 'get?' + Object.keys(params).map(function (k) {
          return k + '=' + encodeURIComponent(params[k]);
        }).join('&');
        return fetchJSON(url).then(function (r) {
          return r || null;
        }).catch(function () { return null; });
      });
    }, Promise.resolve(null));
  }

  /* 模糊搜索兜底: 关键词搜索后按曲名/歌手/时长择优 */
  function lyricsSearch(track) {
    var artist = track.artist || '';
    var title = track.title || '';
    // 优先用曲名搜索，减少噪音
    var queries = [title, artist + ' ' + title].filter(function (v, i, a) {
      return v && a.indexOf(v) === i;
    });

    return queries.reduce(function (chain, q) {
      return chain.then(function (acc) {
        if (acc) return acc;
        var url = LRCLIB + 'search?q=' + encodeURIComponent(q);
        return fetchJSON(url).then(function (list) {
          if (!list || !list.length) return null;
          var target = track.duration || 0;
          var tKey = normKey(title);
          var aKey = normKey(artist);
          var scored = list.map(function (r) {
            var d = Math.abs((r.duration || 0) - target);
            var nameOk = normKey(r.trackName).indexOf(tKey) >= 0 || tKey.indexOf(normKey(r.trackName)) >= 0;
            var artistOk = normKey(r.artistName).indexOf(aKey) >= 0 || aKey.indexOf(normKey(r.artistName)) >= 0;
            var score = d + (nameOk ? 0 : 60) + (artistOk ? 0 : 25);
            return { r: r, score: score };
          }).sort(function (a, b) { return a.score - b.score; });
          var best = scored[0];
          // 要求曲名匹配且时长接近，否则视为不可靠
          if (best.score <= 45) return best.r;
          return null;
        }).catch(function () { return null; });
      });
    }, Promise.resolve(null));
  }

  /* 获取歌词时间轴: 优先逐字，其次逐行 */
  function fetchLyrics(track) {
    if (!track || !track.title) return Promise.resolve(null);
    return lyricsExact(track).then(function (rec) {
      if (!rec) return lyricsSearch(track);
      return rec;
    }).then(function (rec) {
      if (!rec) return null;
      var tl = window.GT.Lyrics.fromLRCLIB(rec);
      if (!tl) return null;
      var translation = rec.translationLyrics ?
        window.GT.Lyrics.parseLRC(rec.translationLyrics) : null;
      return {
        timeline: tl,
        plain: rec.plainLyrics || '',
        synced: !!(rec.syncedLyrics),
        wordSync: !!rec.hasWordSync,
        provider: 'LRCLIB',
        id: rec.id,
        translation: translation && translation.length ? translation : null
      };
    });
  }

  window.GT = window.GT || {};
  window.GT.Sources = {
    itunesSearch: itunesSearch,
    itunesCollections: itunesCollections,
    itunesAlbumTracks: itunesAlbumTracks,
    itunesArtist: itunesArtist,
    itunesArtistByName: itunesArtistByName,
    itunesArtistSearch: itunesArtistSearch,
    itunesAlbumSearch: itunesAlbumSearch,
    audiusTracks: audiusTracks,
    resolveTrack: resolveTrack,
    audiusTrending: audiusTrending,
    fetchLyrics: fetchLyrics
  };
})();
