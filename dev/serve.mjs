// Local static server for the game. Sends the headers from vercel.json (CSP and the rest), so the page is tested under the
// real policy. No dependencies. Usage: node dev/serve.mjs [port]   (default 8080; prints the address). Local use only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
// Vercel "source" patterns used here are a path prefix plus (.*); turn each into a regex.
const rules = (cfg.headers || []).map((h) => ({ re: new RegExp('^' + h.source.replace(/\(\.\*\)/g, '.*') + '$'), headers: h.headers }));
const DENY = /(^|\/)(\.[^/]*|node_modules|test|dev|research|spec|mockups)(\/|$)/;

export function startServer(port = 8080, host = '127.0.0.1') {
  const server = createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(root, p));
      if (!file.startsWith(root + sep) || DENY.test(p.slice(1))) { res.writeHead(404); res.end('Not found'); return; }
      const st = await stat(file);
      if (!st.isFile()) throw new Error('not a file');
      const body = await readFile(file);
      const h = { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' };
      for (const r of rules) if (r.re.test(p)) for (const { key, value } of r.headers) h[key] = value;
      res.writeHead(200, h);
      res.end(body);
    } catch (e) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    }
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 8080;
  const s = await startServer(port);
  console.log('Ship or Wait: http://127.0.0.1:' + s.address().port + '/   (Ctrl+C to stop)');
}
