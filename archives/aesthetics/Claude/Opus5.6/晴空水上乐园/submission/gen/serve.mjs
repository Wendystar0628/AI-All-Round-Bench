// 开发用静态服务器：以作品目录为根；POST /__save?p=scratch/xxx 可把浏览器里的数据存进 scratch 或 assets/gen
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = +(process.argv[2] || 18105);
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg', '.bin':'application/octet-stream', '.gz':'application/octet-stream', '.md':'text/markdown; charset=utf-8' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (req.method === 'POST' && p === '/__save') {
    const rel = u.searchParams.get('p') || '';
    const f = path.resolve(ROOT, rel);
    if (!f.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
    const bufs = [];
    req.on('data', d => bufs.push(d));
    req.on('end', () => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.concat(bufs)); res.writeHead(200); res.end('ok'); });
    return;
  }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.resolve(ROOT, '.' + p);
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
}).listen(PORT, '127.0.0.1', () => console.log('serving', ROOT, 'on', PORT, 'pid', process.pid));
