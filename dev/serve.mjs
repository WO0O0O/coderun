// Local static server for the game. Sends the headers from vercel.json (CSP and the rest), so the page is tested under the
// real policy. No dependencies. Usage: node dev/serve.mjs [port]   (default 8080; prints the address). Local use only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dateOfDay } from '../js/model.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.png': 'image/png', '.md': 'text/plain; charset=utf-8' };
const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
// Vercel "source" patterns used here are a path prefix plus (.*); turn each into a regex.
const rules = (cfg.headers || []).map((h) => ({ re: new RegExp('^' + h.source.replace(/\(\.\*\)/g, '.*') + '$'), headers: h.headers }));
const DENY = /(^|\/)(\.[^/]*|node_modules|test|dev|research|spec|mockups)(\/|$)/;

// DEV-ONLY day preview. With the repo root as siteRoot, ?day=N (N from -2 to 30) or ?date=YYYY-MM-DD on the page URL injects a same-origin script
// (the CSP forbids inline script) that sets globalThis.__quipuNow to local noon of that day before the app module loads. Not shipped: make-dist
// has no such file, and a dist server (siteRoot other than the repo root) ignores the query. Play in preview writes to the same localStorage
// (key quipu.v1) as normal play on this origin; clear it or use another port when you want a clean slate.
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export function previewDate(params) {
  const day = params.get('day'), date = params.get('date');
  if (day !== null && /^-?\d{1,2}$/.test(day) && Number(day) >= -2 && Number(day) <= 30) return isoOf(dateOfDay(Number(day)));
  if (date !== null && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, m, d] = date.split('-').map(Number), t = new Date(y, m - 1, d, 12);
    if (t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d) return date;
  }
  return null;
}
const previewScript = (iso) => { const [y, m, d] = iso.split('-').map(Number); return 'globalThis.__quipuNow = new Date(' + y + ', ' + (m - 1) + ', ' + d + ', 12).getTime(); // dev preview only\n'; };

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
  const preview = base === normalize(root);
  const server = createServer(async (req, res) => {
    let p = '/';
    try {
      const url = new URL(req.url, 'http://x');
      p = decodeURIComponent(url.pathname);
      const iso = preview ? previewDate(url.searchParams) : null;
      if (preview && p === '/__dev-preview.js') {
        if (!iso) { await notFound(res, p); return; }
        res.writeHead(200, headersFor(p, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' }));
        res.end(previewScript(iso));
        return;
      }
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(base, p));
      if (!file.startsWith(base + sep) || DENY.test(p.slice(1))) { await notFound(res, p); return; }
      const st = await stat(file);
      if (!st.isFile()) throw new Error('not a file');
      let body = await readFile(file);
      if (iso && p === '/index.html') body = Buffer.from(body.toString('utf8').replace('<script type="module" src="js/app.js">', '<script src="/__dev-preview.js?date=' + iso + '"></script>\n<script type="module" src="js/app.js">'));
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
  console.log('QUIPU: http://127.0.0.1:' + s.address().port + '/   (Ctrl+C to stop)');
}
