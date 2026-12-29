/* GreenTune 本地静态服务器（零依赖）
 * 升级 2026-12-28：
 *  1) 文本类资源 gzip/br 压缩（CSS/JS/JSON/SVG/HTML），二次启动走压缩内存缓存；
 *  2) 带 ?v=版本戳 的资源 immutable 长缓存（与 GitHub Pages 缓存策略对齐），HTML 始终校验；
 *  3) 修复 path.join 目录穿越隐患（解析后必须仍在站点根目录内）；
 *  4) 补齐 mjs/woff2/webp 等 MIME，加 nosniff 安全头。
 * 用法：node _http_server.js  （默认 127.0.0.1:8765，可用 PORT 环境变量覆盖）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.resolve(process.cwd());
const PORT = Number(process.env.PORT || 8765);
const HOST = process.env.HOST || '127.0.0.1';
// 本地开发默认 no-cache（每次带 If-Modified-Since 校验，文件改动立即生效，未变走 304）；
// 仅在 LONG_CACHE=1 时对 ?v= 版本化资源下发 immutable（模拟 GitHub Pages 生产策略）。
const LONG_CACHE = process.env.LONG_CACHE === '1';

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

// 仅对文本类做压缩；音视频/图片/字体已压缩，不再耗 CPU
const COMPRESSIBLE = new Set([
  '.html', '.htm', '.js', '.mjs', '.css', '.json', '.map', '.svg', '.txt', '.md'
]);
const MIN_COMPRESS_BYTES = 1024;
// 压缩结果缓存：key = absPath + ':' + mtimeMs + ':' + encoding
const zipCache = new Map();
const ZIP_CACHE_MAX = 200;

function getCompressed(buf, encoding, cacheKey) {
  const ck = cacheKey + ':' + encoding;
  const hit = zipCache.get(ck);
  if (hit) return hit;
  let out;
  if (encoding === 'br') out = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
  else if (encoding === 'gzip') out = zlib.gzipSync(buf, { level: 6 });
  else out = zlib.deflateSync(buf, { level: 6 });
  if (zipCache.size >= ZIP_CACHE_MAX) zipCache.clear();
  zipCache.set(ck, out);
  return out;
}

function acceptedEncoding(req) {
  const ae = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(ae)) return 'br';
  if (/\bgzip\b/.test(ae)) return 'gzip';
  if (/\bdeflate\b/.test(ae)) return 'deflate';
  return null;
}

const server = http.createServer((req, res) => {
  let urlPath;
  let query = '';
  try {
    const u = new URL(req.url, 'http://localhost');
    urlPath = decodeURIComponent(u.pathname);
    query = u.search || '';
  } catch (e) {
    res.writeHead(400); res.end('Bad Request'); return;
  }
  if (urlPath === '/') urlPath = '/index.html';

  const filePath = path.resolve(root, '.' + urlPath);
  // 目录穿越防护：解析后的真实路径必须位于 root 之内
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = mime[ext] || 'application/octet-stream';
    const versioned = /[?&]v=/.test(query);

    // 缓存策略：生产模拟(LONG_CACHE=1)下带版本戳资源 immutable；
    // 默认本地开发一律 no-cache（配合 Last-Modified/304，既即时可见又省重复传输）。
    let cacheControl;
    if (LONG_CACHE && versioned) cacheControl = 'public, max-age=31536000, immutable';
    else cacheControl = 'no-cache';

    const baseHeaders = {
      'Content-Type': type,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Vary': 'Accept-Encoding'
    };

    // 条件请求：If-Modified-Since 命中返回 304
    const lm = stat.mtime.toUTCString();
    if (req.headers['if-modified-since'] && new Date(req.headers['if-modified-since']) >= stat.mtime) {
      res.writeHead(304, { 'Last-Modified': lm, 'Cache-Control': cacheControl });
      res.end();
      return;
    }

    const canCompress = COMPRESSIBLE.has(ext) && stat.size >= MIN_COMPRESS_BYTES;
    const enc = canCompress ? acceptedEncoding(req) : null;

    if (!enc) {
      res.writeHead(200, Object.assign({ 'Content-Length': stat.size, 'Last-Modified': lm }, baseHeaders));
      fs.createReadStream(filePath).on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end('Read Error');
      }).pipe(res);
      return;
    }

    // 文本类：读入并压缩（结果按 mtime 缓存，文件改动后 mtime 变化自动失效）
    fs.readFile(filePath, (readErr, buf) => {
      if (readErr) { res.writeHead(500); res.end('Read Error'); return; }
      const cacheKey = filePath + ':' + stat.mtimeMs + ':' + stat.size;
      const zbuf = getCompressed(buf, enc, cacheKey);
      res.writeHead(200, Object.assign({
        'Content-Length': zbuf.length,
        'Last-Modified': lm,
        'Content-Encoding': enc
      }, baseHeaders));
      res.end(zbuf);
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`GreenTune static server running at http://${HOST}:${PORT}/ (root: ${root})`);
});
