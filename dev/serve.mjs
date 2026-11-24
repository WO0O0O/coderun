// Local static server for the game. Sends the headers from vercel.json (CSP and the rest), so the page is tested under the
// real policy. No dependencies. Usage: node dev/serve.mjs [port]   (default 8080; prints the address). Local use only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
// Vercel "source" patterns used here are a path prefix plus (.*); turn each into a regex.
const rules = (cfg.headers || []).map((h) => ({ re: new RegExp('^' + h.source.replace(/\(\.\*\)/g, '.*') + '$'), headers: h.headers }));
const DENY = /(^|\/)(\.[^/]*|node_modules|test|dev|research|spec|mockups)(\/|$)/;

// siteRoot: the folder to serve. Default is the repo root (dev use). Pass the dist/ folder (node dev/serve.mjs 8080 dist) to serve exactly what
// the host serves: then DENY is moot because the folder holds nothing else. An unknown path gets 404 with 404.html when the folder has one
// (the headers are sent on it too).
export function startServer(port = 8080, host = '127.0.0.1', siteRoot = root) {
  const base = normalize(siteRoot);
  const headersFor = (p, h) => { for (const r of rules) if (r.re.test(p)) for (const { key, value } of r.headers) h[key] = value; return h; };
  const notFound = async (res, p) => {
    let body = 'Not found', type = 'text/plain';
    try { body = await readFile(join(base, '404.html')); type = MIME['.html']; } catch (e) { /* no 404 page in this folder */ }
    res.writeHead(404, headersFor(p, { 'Content-Type': type }));
    res.end(body);
  };
  const server = createServer(async (req, res) => {
    let p = '/';
    try {
      p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(base, p));
      if (!file.startsWith(base + sep) || DENY.test(p.slice(1))) { await notFound(res, p); return; }
      const st = await stat(file);
      if (!st.isFile()) throw new Error('not a file');
      const body = await readFile(file);
      res.writeHead(200, headersFor(p, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' }));
      res.end(body);
    } catch (e) {
      await notFound(res, p);
    }
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 8080;
  const s = await startServer(port, '127.0.0.1', process.argv[3] ? join(process.cwd(), process.argv[3]) : root);
  console.log('ROW HEIST: http://127.0.0.1:' + s.address().port + '/   (Ctrl+C to stop)');
}
