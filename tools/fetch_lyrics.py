#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GreenTune 歌词爬取脚本
从网易云音乐爬取歌词 → 生成 lyrics.json（供前端时间晶体换色用）
用法:
  python tools/fetch_lyrics.py "晴天" "周杰伦"
  python tools/fetch_lyrics.py "屋顶" "周杰伦 温岚"
"""
import sys, json, urllib.request, urllib.parse, pathlib, time

OUT = pathlib.Path(__file__).resolve().parent.parent / "assets" / "data" / "lyrics.json"

def search_song(keyword):
    """网易云搜索歌曲"""
    url = "https://music.163.com/api/search/get/web?s=" + urllib.parse.quote(keyword) + "&type=1&limit=5"
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://music.163.com/"
    })
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.loads(r.read().decode("utf-8"))
            return data.get("result", {}).get("songs", [])
    except Exception as e:
        print(f"[ERR] 搜索失败: {e}")
        return []

def get_lyric(song_id):
    """获取歌词"""
    url = f"https://music.163.com/api/song/lyric?id={song_id}&lv=1&kv=1&tv=-1"
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://music.163.com/"
    })
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.loads(r.read().decode("utf-8"))
            return data.get("lrc", {}).get("lyric", "")
    except Exception as e:
        print(f"[ERR] 获取歌词失败: {e}")
        return ""

def parse_lrc(lrc_text):
    """解析 LRC 格式歌词 → [{t: 秒, text: 行}]"""
    lines = []
    for line in lrc_text.strip().split("\n"):
        # 匹配 [00:12.34] 歌词
        m = __import__("re").match(r'\[(\d+):(\d+\.?\d*)\]\s*(.*)', line)
        if m:
            t = int(m.group(1)) * 60 + float(m.group(2))
            text = m.group(3).strip()
            if text:
                lines.append({"t": round(t, 2), "text": text})
    return lines

def main():
    if len(sys.argv) < 3:
        print("用法: python tools/fetch_lyrics.py <歌曲名> <歌手>")
        print("示例: python tools/fetch_lyrics.py 晴天 周杰伦")
        return
    song_name = sys.argv[1]
    artist = sys.argv[2]
    keyword = f"{song_name} {artist}"
    print(f"[搜索] {keyword}")
    songs = search_song(keyword)
    if not songs:
        print("[ERR] 未找到歌曲")
        return
    song = songs[0]
    song_id = song["id"]
    print(f"[找到] {song['name']} - {','.join(a['name'] for a in song['artists'])} (id={song_id})")
    lrc = get_lyric(song_id)
    if not lrc:
        print("[ERR] 无歌词")
        return
    lines = parse_lrc(lrc)
    print(f"[解析] {len(lines)} 行歌词")
    # 加载已有 lyrics.json
    OUT.parent.mkdir(parents=True, exist_ok=True)
    if OUT.exists():
        db = json.loads(OUT.read_text(encoding="utf-8"))
    else:
        db = {}
    key = f"{song_name}|{artist}"
    db[key] = {
        "song": song_name,
        "artist": artist,
        "netease_id": song_id,
        "lines": lines
    }
    OUT.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] 已保存到 {OUT}")
    print(f"     键: {key}")

if __name__ == "__main__":
    main()
