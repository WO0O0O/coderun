// Engine check (dev only): builds the deploy set into a temp folder, adds the check page to that TEMP copy (never to dist/ or the repo),
// serves it with the headers from vercel.json, and runs dev/engine-check/check.js in headless Chrome. Exit 0 only if every case passes and
// the page saw no CSP violation. Usage: node dev/engine-check.mjs
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { buildDist } from '../tools/make-dist.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = mkdtempSync(join(tmpdir(), 'rowheist-engine-site-'));
const files = buildDist(root, site, { allowPlaceholder: true }); // dev only
copyFileSync(join(root, 'dev', 'engine-check', 'check.html'), join(site, 'engine-check.html'));
copyFileSync(join(root, 'dev', 'engine-check', 'check.js'), join(site, 'engine-check.js'));
const srv = await startServer(0, '127.0.0.1', site);
const url = `http://127.0.0.1:${srv.address().port}/engine-check.html`;

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile = mkdtempSync(join(tmpdir(), 'rowheist-engine-chrome-'));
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
await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.setCacheDisabled', { cacheDisabled: true });
await cdp('Page.navigate', { url });
let R = null;
const t0 = Date.now();
while (Date.now() - t0 < 90000) {
  const r = await cdp('Runtime.evaluate', { expression: 'JSON.stringify(window.__check && window.__check.done ? window.__check : null)', returnByValue: true });
  if (r.result.value && r.result.value !== 'null') { R = JSON.parse(r.result.value); break; }
  await new Promise((x) => setTimeout(x, 150));
}
try { await send('Browser.close'); } catch (e) { /* closing */ }
ws.close(); chrome.kill(); srv.close();

if (!R) { console.log('FAIL: no result within 90 s'); process.exit(1); }
console.log(`deploy set: ${files.length} files (engine files included: ${files.filter((f) => f.startsWith('vendor/') || f.startsWith('worker/')).join(', ')})`);
for (const c of R.cases) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${String(c.ms).padStart(5)} ms  ${c.name}  | want: ${c.want} | got: ${c.got}`);
console.log('CSP violations seen by the page:', JSON.stringify(R.csp));
const failed = R.cases.filter((c) => !c.pass).length + (R.csp.length ? 1 : 0);
console.log(`TOTAL ${R.cases.length} cases, failed ${failed}`);
process.exit(failed ? 1 : 0);
