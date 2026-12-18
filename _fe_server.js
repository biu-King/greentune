require('http').createServer((req, res) => {
  const fs = require('fs');
  const path = require('path');
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') url = '/index.html';
  const fp = path.join('D:/Users/李炳辉biubiu/Documents/Trae-CN/temp_20261216_01', url);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    const ext = fp.split('.').pop();
    const types = { html:'text/html', js:'application/javascript', css:'text/css', png:'image/png', jpg:'image/jpeg', svg:'image/svg+xml', woff:'font/woff', woff2:'font/woff2', json:'application/json', map:'application/json' };
    res.writeHead(200, { 'Content-Type': (types[ext]||'application/octet-stream') + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  } else { res.writeHead(404); res.end('404: ' + url); }
}).listen(8765);
