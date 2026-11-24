// M1a engine spike runner (dev only). Serves dev/spike and vendor/sql.js with a chosen CSP, loads the page in headless Chrome over the DevTools
// protocol, and prints the numbers. Usage: node dev/spike/run.mjs [--cold=3] [--warm=3]
// Variants: A wasm under the CURRENT CSP; B wasm with 'wasm-unsafe-eval' (and worker-src 'self'); C asm.js under the CURRENT CSP;
// E = B but the .wasm file is served with the wrong content type (application/octet-stream).
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? Number(a.split('=')[1]) : d; };
const COLD = arg('cold', 3), WARM = arg('warm', 3);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
const CURRENT = cfg.headers.find((h) => h.source === '/(.*)').headers.find((h) => h.key === 'Content-Security-Policy').value;
const WITH_WASM = CURRENT.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") + "; worker-src 'self'";
const VARIANTS = [
  { name: 'A wasm, current CSP', build: 'wasm', csp: CURRENT, wasmType: 'application/wasm' },
  { name: 'B wasm, CSP + wasm-unsafe-eval', build: 'wasm', csp: WITH_WASM, wasmType: 'application/wasm' },
  { name: 'C asm.js, current CSP', build: 'asm', csp: CURRENT, wasmType: 'application/wasm' },
  { name: 'E wasm, CSP + wasm-unsafe-eval, wasm served as octet-stream', build: 'wasm', csp: WITH_WASM, wasmType: 'application/octet-stream' },
];
const MIME = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.wasm': 'application/wasm' };

function serve(v) {
  return new Promise((res) => {
    const s = createServer((req, rsp) => {
      const u = new URL(req.url, 'http://x').pathname;
      let f = null;
      if (u === '/spike.html') f = join(here, 'spike.html');
      else if (u.startsWith('/spike/')) f = join(here, u.slice(7));
      else if (u.startsWith('/vendor/')) f = join(root, 'vendor', 'sql.js', u.slice(8));
      if (!f || f.includes('..') || !existsSync(f)) { rsp.writeHead(404); rsp.end('nf'); return; }
      const ext = f.slice(f.lastIndexOf('.'));
      const type = ext === '.wasm' ? v.wasmType : (MIME[ext] || 'application/octet-stream');
      // CSP on every response, as vercel.json does, including the worker script (a worker takes its CSP from its own script response)
      rsp.writeHead(200, { 'Content-Type': type, 'Content-Security-Policy': v.csp, 'Cache-Control': 'public, max-age=3600' });
      rsp.end(readFileSync(f));
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}

async function withChrome(fn) {
  const profile = mkdtempSync(join(tmpdir(), 'rowheist-spike-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => { let b = ''; const t = setTimeout(() => rej(new Error('chrome did not start')), 15000); chrome.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/[^\s]+/); if (m) { clearTimeout(t); res(m[0]); } }); });
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (m, p) => send(m, p, sessionId);
  try { return await fn(cdp, await send('Browser.getVersion')); } finally { try { await send('Browser.close'); } catch (e) { /* closing */ } ws.close(); chrome.kill(); }
}

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

async function load(cdp, url) {
  await cdp('Page.navigate', { url });
  const t0 = Date.now();
  for (;;) {
    const r = await cdp('Runtime.evaluate', { expression: 'JSON.stringify(window.__spike && window.__spike.done ? window.__spike : null)', returnByValue: true });
    if (r.result.value && r.result.value !== 'null') return JSON.parse(r.result.value);
    if (Date.now() - t0 > 60000) return { fatal: 'no result in 60 s' };
    await new Promise((x) => setTimeout(x, 100));
  }
}

console.log('CURRENT CSP :', CURRENT);
console.log('WITH WASM   :', WITH_WASM);
await withChrome(async (_c, ver) => console.log('Browser     :', ver.product));
for (const v of VARIANTS) {
  const srv = await serve(v);
  const url = `http://127.0.0.1:${srv.address().port}/spike.html?build=${v.build}`;
  await withChrome(async (cdp) => {
    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
    const cold = [], warm = []; let last = null;
    await cdp('Network.setCacheDisabled', { cacheDisabled: true });
    for (let i = 0; i < COLD; i++) { last = await load(cdp, url); cold.push(last); }
    await cdp('Network.setCacheDisabled', { cacheDisabled: false });
    await load(cdp, url); // prime the cache
    for (let i = 0; i < WARM; i++) { last = await load(cdp, url); warm.push(last); }
    const ok = (r) => !!(r && r.init && r.init.ok);
    console.log('\n=== ' + v.name + ' ===');
    console.log('engine loads:', cold.every(ok) && warm.every(ok) ? 'yes' : 'NO', cold[0].initError ? '| error: ' + cold[0].initError : '', cold[0].fatal ? '| fatal: ' + cold[0].fatal : '');
    console.log('CSP violations seen by page:', JSON.stringify(cold[0].csp), '| by worker:', JSON.stringify(cold[0].init && cold[0].init.violations));
    if (ok(cold[0])) {
      console.log(`ready since navigation, cold (cache disabled) ms: ${cold.map((r) => r.readyAtMs).join(', ')}  median ${med(cold.map((r) => r.readyAtMs))}`);
      console.log(`ready since navigation, warm (cached) ms:         ${warm.map((r) => r.readyAtMs).join(', ')}  median ${med(warm.map((r) => r.readyAtMs))}`);
      console.log(`worker init split cold [script, engine, total] ms: ${JSON.stringify(cold.map((r) => [r.init.scriptMs, r.init.engineMs, r.init.totalMs]))}`);
      console.log(`worker init split warm [script, engine, total] ms: ${JSON.stringify(warm.map((r) => [r.init.scriptMs, r.init.engineMs, r.init.totalMs]))}`);
      console.log('worker JS heap after init (MB):', last.init.heap === null ? 'n/a' : (last.init.heap / 1048576).toFixed(1), '| page JS heap at end (MB):', last.pageHeapMB);
      console.log('tests (last warm run):', JSON.stringify(last.tests, null, 1));
    }
  });
  srv.close();
}
process.exit(0);
