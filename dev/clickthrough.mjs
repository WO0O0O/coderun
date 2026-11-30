// Headless Chrome click-through over the DevTools protocol (no dependencies). Plays the whole guest flow through real mouse and key input,
// records every transition (kind, time, flashes, frame times), console errors, CSP violations, foreign requests and horizontal scroll,
// and saves a screenshot per screen state.
// Usage: node dev/clickthrough.mjs [--w=1470] [--h=956] [--mode=full|calm] [--prm] [--block-motion] [--stub-animate=remove|noop]
//        [--block-fonts] [--block-storage] [--block-data] [--hang-motion] [--break-boot] [--date=YYYY-MM-DD] [--dist] [--shots=DIR] [--throttle=4] [--tag=name] [--url=http://...]
// Exit code 0 if every check passed, 1 otherwise. Output: one JSON summary line plus a table.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './serve.mjs';
import { buildDist } from '../tools/make-dist.mjs';
import { dayIso, LY, LM, LD } from './launch-days.mjs';
import { DAYS } from './cases-source.mjs';
import { pngDecode, signature, sigDist } from './cdp-lib.mjs';
import * as MOT from '../js/motion.js'; // namespace import: parPlan and SKEW exist only after the fix (the probe falls back to the old behaviour)

const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a === undefined ? d : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true; };
const W = Number(arg('w', 1470)), H = Number(arg('h', 956));
const MODE = arg('mode', 'full'), PRM = !!arg('prm', false), BLOCK_MOTION = !!arg('block-motion', false), STUB = arg('stub-animate', ''), BLOCK_FONTS = !!arg('block-fonts', false);
const HANG_MOTION = !!arg('hang-motion', false), BREAK_BOOT = !!arg('break-boot', false);
const HISTORY = !!arg('history', false); // seed localStorage with earlier plays (backlog day -2 played from the archive, -1 left open, days 0 and 1 played on their own day)
const BLOCK_STORAGE = !!arg('block-storage', false), BLOCK_DATA = !!arg('block-data', false), CASES = !!arg('cases', false), DATE = arg('date', dayIso(arg('cases', false) ? 1 : 2)), SHOTS = arg('shots', ''), THROTTLE = Number(arg('throttle', 1));
const LASTDAY = Math.max(...DAYS.map((d) => d.day)); // last authored pool day (15 since the spread)
const DAYN = DAYS.map((d) => d.day).filter((n) => n >= 2).find((n) => dayIso(n) === DATE) || 0; // authored pool day played by --cases (0 when the date is another day)
const TAG = arg('tag', `${W}x${H}-${MODE}${DATE !== dayIso(2) ? '-' + DATE : ''}${HISTORY ? '-hist' : ''}${BLOCK_MOTION ? '-nomotion' : ''}${STUB ? '-stub' + STUB : ''}${BLOCK_FONTS ? '-nofonts' : ''}${BLOCK_STORAGE ? '-nostorage' : ''}${HANG_MOTION ? '-hangmotion' : ''}${BREAK_BOOT ? '-breakboot' : ''}`);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --dist: serve the built deploy set (tools/make-dist.mjs) instead of the repo root, so the run sees only what the host serves.
const DIST_DIR = arg('dist', false) ? mkdtempSync(join(tmpdir(), 'quipu-dist-run-')) : '';
if (DIST_DIR) buildDist(join(import.meta.dirname, '..'), DIST_DIR, { allowPlaceholder: true }); // dev only: the host build refuses placeholders
const server = arg('url', '') ? null : await startServer(0, '127.0.0.1', DIST_DIR || undefined);
const BASE = arg('url', '') || 'http://127.0.0.1:' + server.address().port + '/';
const origin = new URL(BASE).origin;

// ---- Chrome and a minimal CDP client ----
const profile = mkdtempSync(join(tmpdir(), 'quipu-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => {
  let buf = '';
  const t = setTimeout(() => rej(new Error('chrome did not start')), 15000);
  chrome.stderr.on('data', (d) => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) { clearTimeout(t); res(m[0]); } });
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => { ws.onopen = r; });
let nid = 0;
const pending = new Map();
const listeners = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(p.method + ': ' + d.error.message)) : p.res(d.result); }
  else if (d.method) listeners.forEach((l) => l(d));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++nid; pending.set(id, { res, rej, method }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const cdp = (method, params) => send(method, params, sessionId);

// ---- collectors ----
const consoleErrors = [], expected = [], foreign = [], csp = [];
const engineReq = []; // requests for the SQL engine or its worker: the shell must make none until a query is run (lazy)
const blockedUrls = [];
const isBlocked = (u) => blockedUrls.some((p) => u && u.includes(p));
listeners.push((d) => {
  if (d.sessionId !== sessionId) return;
  const p = d.params;
  if (d.method === 'Runtime.exceptionThrown') consoleErrors.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 200));
  if (d.method === 'Runtime.consoleAPICalled' && p.type === 'error') { const t = p.args.map((a) => a.value || a.description || '').join(' ').slice(0, 200); (isBlocked(t) ? expected : consoleErrors).push('console.error: ' + t); }
  if (d.method === 'Log.entryAdded' && p.entry.level === 'error') { const t = (p.entry.text + ' ' + (p.entry.url || '')).slice(0, 220); (isBlocked(t) ? expected : consoleErrors).push('log: ' + t); }
  if (d.method === 'Network.requestWillBeSent' && /\/(vendor|worker)\//.test(p.request.url)) engineReq.push(p.request.url);
  if (d.method === 'Network.requestWillBeSent') { try { const o = new URL(p.request.url).origin; if (o !== origin && !p.request.url.startsWith('data:')) foreign.push(p.request.url); } catch (e) { /* ignore */ } }
  if (d.method === 'Fetch.requestPaused') {
    const u = p.request.url;
    if (HANG_MOTION && u.includes('/js/motion.js')) return; // never answered: the module import hangs
    const block = (BLOCK_MOTION && u.includes('/js/motion.js')) || (BLOCK_FONTS && u.includes('/fonts/')) || (BLOCK_DATA && u.includes('/data/puzzles.json'));
    cdp(block ? 'Fetch.failRequest' : 'Fetch.continueRequest', block ? { requestId: p.requestId, errorReason: 'BlockedByClient' } : { requestId: p.requestId }).catch(() => {});
  }
});
blockedUrls.push('/_vercel/insights/script.js'); // Vercel Web Analytics: same-origin on the host, 404 on the local server; the one path allowed to fail here
if (BLOCK_MOTION) blockedUrls.push('motion.js');
if (BLOCK_FONTS) blockedUrls.push('/fonts/');
if (BLOCK_DATA) blockedUrls.push('puzzles.json');
await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Network.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
if (PRM) await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
if (THROTTLE > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
if (BLOCK_MOTION || BLOCK_FONTS || BLOCK_DATA || HANG_MOTION) await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

const [dy, dm, dd] = DATE.split('-').map(Number);
const probe = `
(() => {
  window.__quipuNow = ${new Date(dy, dm - 1, dd, 12).getTime()};
  ${STUB === 'remove' ? 'Element.prototype.animate = undefined;' : ''}
  ${STUB === 'noop' ? 'Element.prototype.animate = function () { return undefined; };' : ''}
  ${BREAK_BOOT ? "const sa = Element.prototype.setAttribute; Element.prototype.setAttribute = function (k, v) { if (this.id === 'motionBtn' && k === 'aria-pressed') throw new Error('injected boot failure'); return sa.call(this, k, v); };" : ''}
  ${BLOCK_STORAGE ? "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });" : ''}
  ${HISTORY && !BLOCK_STORAGE ? `try { if (!localStorage.getItem('quipu.v1')) { const e = (puzzle, arch) => ({ results: ['hit', 'hit', 'hit', 'miss', 'miss'], score: 3, runs: 0, puzzle, arch, ts: 1 });
    localStorage.setItem('quipu.v1', JSON.stringify({ v: 1, seenStrip: false, prefs: { motion: 'auto', sound: 'off' }, langs: { sql: { days: { '-2': e(1, true), '0': e(3, false), '1': e(4, false) } } } })); } } catch (e) { /* storage unavailable */ }` : ''}
  window.__tl = []; window.__frames = []; window.__csp = []; window.__flashes = 0; window.__lastInput = 0; window.__inputs = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI), true);
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, (e) => { window.__lastInput = performance.now(); window.__inputs.push(window.__lastInput); }, true));
  document.addEventListener('quipu:transition', (e) => { window.__tl.push(Object.assign({}, e.detail, { t: performance.now(), input: window.__lastInput, flashes: window.__flashes })); window.__flashes = 0; });
  let last = 0; const loop = (t) => { if (last) window.__frames.push([t, t - last]); last = t; if (window.__frames.length < 40000) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  window.__post = [];
  document.addEventListener('quipu:transition', (e) => { const d = e.detail || {}; const rec = { edge: (d.from || '-') + '>' + d.to, skipped: !!d.skipped, fallback: d.fallback || null, used: d.used, maxCov: 0, bad: 0, frames: 0 }; window.__post.push(rec); const t0 = performance.now();
    const cov = (id) => { const el = document.getElementById(id); if (!el || el.hidden) return 0; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.02) return 0; const r = el.getBoundingClientRect(), vw = innerWidth, vh = innerHeight; return Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / (vw * vh); };
    const step = (t) => { if (window.__lastInput > t0) return; rec.frames++; const c = Math.max(cov("wipe"), cov("flash")); if (c > rec.maxCov) rec.maxCov = +c.toFixed(3); if (c > 0.02) rec.bad++; if (t - t0 < 300) requestAnimationFrame(step); };
    requestAnimationFrame(step); }, true);
  window.__splashes = [];
  document.addEventListener('DOMContentLoaded', () => { const sp = document.getElementById('splash'); if (sp) new MutationObserver(() => { if (!sp.hidden) window.__splashes.push({ t0: performance.now(), t1: null, word: document.getElementById('spWord').textContent, tone: sp.dataset.tone }); else if (window.__splashes.length && window.__splashes[window.__splashes.length - 1].t1 === null) window.__splashes[window.__splashes.length - 1].t1 = performance.now(); }).observe(sp, { attributes: true, attributeFilter: ['hidden'] }); });
  document.addEventListener('DOMContentLoaded', () => { const f = document.getElementById('flash'); if (f) new MutationObserver(() => { if (!f.hidden) window.__flashes++; }).observe(f, { attributes: true, attributeFilter: ['hidden'] }); });
})();`;
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: probe });

const ev = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
const center = (sel) => ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.offsetParent !== null && !x.disabled); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const mouse = async (x, y) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
const click = async (sel) => { const c = await center(sel); if (!c) throw new Error('no clickable ' + sel); await mouse(c.x, c.y); };
const key = async (k, code) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: code || k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 0, text: k === 'Enter' ? '\r' : undefined }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code || k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 0 }); };
const tlen = () => ev('window.__tl.length');
async function waitTl(prev, ms = 4000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await tlen()) > prev) { await sleep(150); return ev(`window.__tl[${prev}]`); } await sleep(15); } throw new Error('no transition within ' + ms + ' ms'); }
const reached = [];
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); if (process.env.CT_TRACE) console.error((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 150)); };
let shotN = 0;
const shotDir = SHOTS ? join(SHOTS, TAG) : '';
if (shotDir) mkdirSync(shotDir, { recursive: true });
async function state(name, wantShot = true) {
  reached.push(name);
  const m = await ev(`(() => { const de = document.documentElement; let min = 99, who = ''; document.querySelectorAll('.stage *, .bar *').forEach((e) => { if (e.closest('svg') || e.closest('[hidden]') || e.offsetParent === null || !e.childNodes.length) return; if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return; if (getComputedStyle(e).position === 'absolute' && e.className && String(e.className).includes('sr')) return; const s = parseFloat(getComputedStyle(e).fontSize); if (s < min) { min = s; who = e.tagName + '.' + e.className; } }); return { sw: de.scrollWidth, iw: window.innerWidth, body: parseFloat(getComputedStyle(document.body).fontSize), app: parseFloat(getComputedStyle(document.getElementById('app')).fontSize), minFont: min, who, screen: document.getElementById('app').dataset.screen, motion: document.getElementById('app').dataset.motion, h: Math.max(de.scrollHeight, document.body.scrollHeight) }; })()`);
  check(`${name}: no horizontal scroll`, m.sw <= m.iw, `scrollWidth ${m.sw} vs ${m.iw}`);
  check(`${name}: text 16px or more`, m.minFont >= 16, `min ${m.minFont}px (${m.who})`);
  if (m.screen === 'call' && W > 1000) check(`${name}: no vertical page scroll on the case screen at ${W}x${H}`, m.h <= H + 1, `document height ${m.h} against viewport ${H}`);
  if (m.screen === 'dash' && W > 1000) check(`${name}: no vertical page scroll on the briefing screen at ${W}x${H}`, m.h <= H + 1, `document height ${m.h} against viewport ${H}`);
  if (m.screen === 'dash' && W > 1000) { const hs = await ev("[...document.querySelectorAll('#ctxDl .card')].map((c) => Math.round(c.getBoundingClientRect().height))"); const played = await ev("!!document.querySelector('#dashActions .played-band')"); if (!played) { const dn = Number((await ev("document.getElementById('dashNo').textContent")).replace('#', '')) - 3; const want = dn >= 5 ? 2 : 5; /* every pool day is real; S17: days 5 and up have two cases, days before have five (puzzle number = day + 3) */ check(`${name}: the briefing shows exactly ${want} case cards at ${W}x${H}`, hs.length === want, `${hs.length} cards`); } if (hs.length) check(`${name}: every case card stays on one row (equal heights) at ${W}x${H}`, Math.max(...hs) - Math.min(...hs) <= 2, hs.join(',')); }
  if (m.screen === 'home' || m.screen === 'dash') {
    // Round 3: every infinite animation is an ambient loop from motion.js. Calm and reduced motion: none running. Full: the loops are alive (so the Calm check is not vacuous).
    const inf = await ev("document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity).length");
    const motionOn = !BLOCK_MOTION && !STUB && !HANG_MOTION;
    if (m.motion === 'calm') check(`${name}: Calm has no running infinite animation`, inf === 0, `${inf} running`);
    else if (motionOn) { const want = m.screen === 'home' ? 6 : (await ev("!!document.querySelector('#dashActions .played-band')")) ? 0 : 2; /* played: no loops; else the CTA pulse and its ping (motion.js) */ check(`${name}: Full has its ambient loops running`, inf >= want, `${inf} running, ${want} expected`); }
  }
  if (m.screen === 'home') {
    // Home layout (Slice Gate S7). Title box top-left just under the header, menu bottom-left, the art fills the area under the header:
    // the scene starts at the header edge, a structure is painted at the header edge, and a row of points just under the header hits painted polygons.
    const g = await ev(`(() => {
      const bar = document.querySelector('.bar').getBoundingClientRect().bottom, sc = document.getElementById('scene').getBoundingClientRect();
      const ttl = document.querySelector('#s-home .brand').getBoundingClientRect(), menu = document.getElementById('menu').getBoundingClientRect();
      const tops = [...document.querySelectorAll('#scene polygon.t')].map((p) => p.getBoundingClientRect().top);
      const hit = (x, y) => document.elementsFromPoint(x, y).some((e) => ['polygon', 'rect', 'circle', 'path'].includes(e.tagName.toLowerCase()) && e.closest('#scene'));
      const row = (y, a, b) => { let n = 0, h = 0; for (let x = a; x < b; x += 10) { n++; if (hit(x, y)) h++; } return +(h / n).toFixed(2); };
      return { bar, scTop: sc.top, scLeft: sc.left, scRight: sc.right, scBottom: sc.bottom, ttlTop: ttl.top, ttlLeft: ttl.left, menuBottom: menu.bottom, menuLeft: menu.left, artTop: Math.min.apply(null, tops), full: row(bar + 6, sc.left, sc.right), left: row(bar + 6, sc.left, sc.left + sc.width / 2), docH: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) };
    })()`);
    const lap = W > 1000;
    check(`${name}: scene starts at the header edge (no empty band)`, Math.abs(g.scTop - g.bar) <= 1, `scene top ${g.scTop} header bottom ${g.bar}`);
    check(`${name}: scene is full-bleed: left edge <= 1 px, right edge >= viewport width - 1 px (no black gutter)`, g.scLeft <= 1 && g.scRight >= (await ev('document.documentElement.clientWidth')) - 1, `scene ${Math.round(g.scLeft)} to ${Math.round(g.scRight)}, viewport ${W}`);
    check(`${name}: sky shows: the highest tower top is well below the header edge (at least 12 percent of the scene)`, g.artTop >= g.bar + 0.12 * (g.scBottom - g.scTop), `highest tower top ${Math.round(g.artTop)} header bottom ${g.bar}`);
    check(`${name}: the row just under the header is painted by the sky, never black (whole width, left half)`, g.full >= 0.95 && g.left >= 0.95, `painted share ${g.full} whole, ${g.left} left half`);
    check(`${name}: title box top is within the header + 32 px`, g.ttlTop <= g.bar + 34, `title top ${Math.round(g.ttlTop)} header bottom ${g.bar}`);
    check(`${name}: title box and menu are on the left`, g.ttlLeft < W * 0.2 && g.menuLeft < W * 0.2, `title left ${Math.round(g.ttlLeft)} menu left ${Math.round(g.menuLeft)}`);
    check(`${name}: menu bottom is near the viewport bottom`, g.menuBottom >= H - 70 && g.menuBottom <= H, `menu bottom ${Math.round(g.menuBottom)} viewport ${H}`);
    if (lap) check(`${name}: no vertical page scroll on home at ${W}x${H}`, g.docH <= H + 1, `document height ${g.docH} against viewport ${H}`);
    // Parallax edges: with the pointer at every corner (and flicked corner to corner), no depth layer may show an edge. Each layer box must cover the scene box
    // sideways, and vertically where the layer is full height (top only for the cords, bottom only for the foreground slashes).
    if (m.motion === 'full' && (await ev("matchMedia('(hover: hover) and (pointer: fine)').matches"))) {
      const EDGE = "(() => { const sc = document.getElementById('scene').getBoundingClientRect(); const need = { cb: 't', cf: 't', fg: 'b' }; return [...document.querySelectorAll('[data-rig]')].map((r) => { const l = r.firstElementChild.getBoundingClientRect(), k = need[r.dataset.rig] || 'tb'; const gap = Math.max(l.left - sc.left, sc.right - l.right, k.includes('t') ? l.top - sc.top : -1e9, k.includes('b') ? sc.bottom - l.bottom : -1e9); return { n: r.dataset.rig, gap: +gap.toFixed(1) }; }); })()";
      const probeEdges = async (label) => { let worst = { n: '-', gap: -1e9 }; for (let i = 0; i < 8; i++) { await sleep(90); for (const e of await ev(EDGE)) if (e.gap > worst.gap) worst = e; } check(`${name}: parallax ${label}: no layer edge inside the scene (worst layer ${worst.n}, gap ${worst.gap} px, must be <= 0)`, worst.gap <= 0.5, `layer ${worst.n} edge ${worst.gap} px inside the scene`); };
      for (const [cx, cy, label] of [[2, 70, 'top-left corner'], [W - 2, 70, 'top-right corner'], [2, H - 2, 'bottom-left corner'], [W - 2, H - 2, 'bottom-right corner']]) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy }); await probeEdges(label); }
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 70 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: W - 2, y: H - 2 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: H - 2 }); await probeEdges('flick corner to corner');
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(W * 0.6), y: Math.round(H * 0.5) });
    }
    // Extreme skew phase (review finding 6): force every layer to its largest cord skew and idle drift (the numbers the code allows for the REAL layer sizes), with the pointer
    // in the corner that pushes the same way. The bottom corner points of each layer (a probe point in the skewed layer, so the skew is in its position) must stay outside the scene.
    if (m.motion === 'full') {
      const planOf = MOT.parPlan || ((n) => ({ skew: 1, drift: MOT.DRIFT[n] || 0 }));
      const SKEWS = MOT.SKEW || { cb: 2.2, cf: 3.4 };
      const geo = await ev("(() => { const sc = document.getElementById('scene'); return [...document.querySelectorAll('[data-rig]')].map((r) => ({ n: r.dataset.rig, sw: sc.clientWidth, sh: sc.clientHeight, lw: r.firstElementChild.offsetWidth, rh: r.offsetHeight })); })()");
      const plans = Object.fromEntries(geo.map((g) => { const pl = planOf(g.n, g.sw, g.sh, g.lw, g.rh); return [g.n, { deg: (SKEWS[g.n] || 0) * pl.skew, drift: pl.drift / 2 }]; }));
      for (const [sign, label, cx, cy] of [[1, 'top-left', 2, 70], [1, 'bottom-left', 2, H - 2], [-1, 'top-right', W - 2, 70], [-1, 'bottom-right', W - 2, H - 2]]) {
        await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy }); await sleep(1100);
        const worst = await ev(`((plans, sign) => new Promise((res) => { const sr = document.getElementById('scene').getBoundingClientRect(); const forced = [], pts = []; let w = { n: '-', gap: -1e9 };
          document.querySelectorAll('[data-rig]').forEach((rig) => { const lyr = rig.firstElementChild, p = plans[rig.dataset.rig]; if (!p) return;
            if (p.deg) forced.push(lyr.animate([{ transform: 'skewX(' + sign * p.deg + 'deg)' }, { transform: 'skewX(' + sign * p.deg + 'deg)' }], { duration: 1e7, fill: 'forwards' }));
            if (p.drift) forced.push(lyr.animate([{ translate: sign * p.drift + 'px 0' }, { translate: sign * p.drift + 'px 0' }], { duration: 1e7, fill: 'forwards' }));
            for (const side of ['left', 'right']) { if (lyr instanceof HTMLElement) { const pt = document.createElement('i'); pt.style.cssText = 'position:absolute;bottom:0;width:0;height:0;pointer-events:none;' + side + ':0'; lyr.appendChild(pt); pts.push([rig.dataset.rig, side, () => pt.getBoundingClientRect().left, pt]); } else pts.push([rig.dataset.rig, side, () => lyr.getBoundingClientRect()[side], null]); } });
          requestAnimationFrame(() => requestAnimationFrame(() => { pts.forEach(([n, side, at, pt]) => { const x = at(); const gap = side === 'left' ? x - sr.left : sr.right - x; if (gap > w.gap) w = { n: n + ' ' + side, gap: +gap.toFixed(1) }; if (pt) pt.remove(); }); forced.forEach((a) => a.cancel()); res(w); })); }))(${JSON.stringify(plans)}, ${sign})`);
        check(`${name}: extreme skew and drift with the pointer at the ${label} corner: no layer bottom corner inside the scene (worst ${worst.n}, gap ${worst.gap} px, must be <= 0)`, worst.gap <= 0.5, `layer ${worst.n} corner ${worst.gap} px inside the scene`);
      }
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(W * 0.6), y: Math.round(H * 0.5) });
    }
  }
  const au = await ev(AUDIT_SRC);
  if (au.calls.length) LAYOUT.calls = au.calls;
  for (const k of ['overlap', 'clip', 'outside']) {
    LAYOUT[k] += au[k].length;
    if (k === 'overlap') LAYOUT.viaGuide += au[k].filter((s) => s.includes('.guide')).length;
    check(`${name}: layout ${k} (${W}x${H} ${MODE})`, au[k].length === 0, au[k].slice(0, 6).join(' || ') + (au[k].length > 6 ? ` (+${au[k].length - 6} more)` : ''));
  }
  if (shotDir && wantShot) {
    const shot =await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: Math.min(Math.max(m.h, H), 4000), scale: 1 } });
    writeFileSync(join(shotDir, String(++shotN).padStart(2, '0') + '-' + name + '.png'), Buffer.from(shot.data, 'base64'));
  }
  return m;
}

// transitions, frames and CSP reports are read from the page before a reload and at the end
const allRows = [], allCsp = [];
const BUD = { entrance: 600, shatter: 800 };
// Frame pacing of the ambient loop: median frame time over 2 s of idle (nothing else running). SANITY under load, like the other timing checks.
async function pace(name) {
  if (MODE !== 'full' || PRM || BLOCK_MOTION || STUB || HANG_MOTION) return;
  const i0 = await ev('window.__frames.length');
  await sleep(2000);
  const d = await ev(`window.__frames.slice(${i0}).map((f) => f[1]).sort((a, b) => a - b)`);
  const med = d.length ? d[Math.floor(d.length / 2)] : 999, worst = d.length ? d[d.length - 1] : 999;
  check(`${name}: ambient loop frame pace, median frame 17.5 ms or less over 2 s at ${W}x${H} (SANITY under load)`, d.length >= 60 && med <= 17.5, `median ${med.toFixed(1)} ms, worst ${worst.toFixed(1)} ms, ${d.length} frames`);
}
async function harvest() {
  const tl = (await ev('window.__tl').catch(() => [])) || [];
  const frames = (await ev('window.__frames').catch(() => [])) || [];
  (await ev('window.__csp').catch(() => []) || []).forEach((c) => allCsp.push(c));
  tl.forEach((x) => {
    const fr = frames.filter(([t]) => t >= x.t - x.ms && t <= x.t).map((f) => f[1]).sort((a, b) => a - b);
    const budget = x.from ? (x.used === 'shatter' ? 800 : 450) : (BUD[x.used] || 450);
    allRows.push({ edge: `${x.from || '-'}>${x.to}`, kind: x.kind, used: x.used, ms: x.ms, inputToSettled: x.input ? Math.round(x.t - x.input) : null, budget, ok: x.skipped || x.ms <= budget, skipped: x.skipped, flashes: x.flashes, medFrame: fr.length ? +fr[Math.floor(fr.length / 2)].toFixed(1) : null, worstFrame: fr.length ? +fr[fr.length - 1].toFixed(1) : null, fallback: x.fallback });
  });
}

// ---- helpers for playing a run through real input ----
const splashShots = {};
const DAY0 = [
  { kind: 'write', text: "SELECT customer FROM subscriptions WHERE plan = 'team'", want: 'hit' },
  { kind: 'read', text: '5', want: 'hit' },
  { kind: 'write', text: "SELECT plan, COUNT(*) AS n FROM subscriptions WHERE status = 'active' GROUP BY plan", want: 'hit' },
  { kind: 'read', text: '2', want: 'miss', skip: true }, // played with Skip: the BUSTED splash and a miss, like a wrong answer
  { kind: 'write', text: "SELECT customer, mrr, SUM(mrr) OVER (ORDER BY id) AS running FROM subscriptions WHERE status = 'active'", want: 'hit' },
];
const DAY1 = [
  { kind: 'read', text: '2', want: 'hit' },
  { kind: 'write', text: "SELECT customer_id, SUM(total) AS revenue FROM orders WHERE status = 'paid' GROUP BY customer_id", want: 'hit' },
  { kind: 'read', text: '1', want: 'miss' },
  { kind: 'write', text: "SELECT c.name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND o.status = 'paid')", want: 'hit' },
  { kind: 'read', text: '50', want: 'hit' },
];
const waitCase = (i) => ev("new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { const ok = document.getElementById('app').dataset.screen === 'call' && document.getElementById('recap').textContent.includes('Case " + (i + 1) + " of ') && !document.getElementById('pzSubmit').disabled; if (ok || Date.now() - t0 > 8000) { clearInterval(iv); res(ok); } }, 30); })");
const setField = async (kind, text) => {
  const id = kind === 'write' ? 'pzEditor' : 'pzAnswer';
  await ev(`(() => { const e = document.getElementById('${id}'); e.focus(); e.value = ''; })()`);
  if (text) await cdp('Input.insertText', { text });
};
const splashesNow = () => ev('window.__splashes.length');
const waitSplash = (count) => ev("new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { const a = window.__splashes; const l = a[a.length - 1]; if ((a.length > " + count + " && l.t1 !== null) || Date.now() - t0 > 8000) { clearInterval(iv); res(a.length > " + count + " ? { word: l.word, tone: l.tone, ms: Math.round(l.t1 - l.t0) } : null); } }, 15); })");
// Skip with the in-page confirmation (S14): Skip opens "Skip this case?" with Yes and No, No has focus, Esc and No back out, Yes busts the case.
const askShown = () => ev("(() => { const a = document.getElementById('pzSkipAsk'); return !a.hidden && a.offsetParent !== null && document.getElementById('pzSkip').hidden; })()");
async function skipCase(i, kind) {
  const L = 'case ' + (i + 1) + ' (' + kind.toUpperCase() + ') skip: ';
  const sp0 = await splashesNow();
  check(L + 'a Skip button is there, the confirmation is not', await ev("(() => { const b = document.getElementById('pzSkip'); return !b.hidden && b.offsetParent !== null && document.getElementById('pzSkipAsk').hidden; })()"), '');
  await ev("document.getElementById('pzSkip').focus()");
  await key('Enter'); await sleep(150); // keyboard: Enter on the focused Skip button
  check(L + 'Enter opens "Skip this case?" in the page, No has focus, nothing is recorded yet', (await askShown()) && (await ev('document.activeElement.id')) === 'pzSkipNo' && (await splashesNow()) === sp0 && (await ev("document.getElementById('pzSkipAsk').textContent")).includes('Skip this case?') && (await ev("document.getElementById('recap').textContent")).includes('Case ' + (i + 1) + ' of 5'), await ev('document.activeElement.id'));
  await state('skip-ask-' + kind);
  await key('Escape'); await sleep(120);
  check(L + 'Esc backs out: confirmation closed, focus back on Skip, same case, no splash', !(await askShown()) && (await ev('document.activeElement.id')) === 'pzSkip' && (await splashesNow()) === sp0, await ev('document.activeElement.id'));
  await click('#pzSkip'); await sleep(120);
  await click('#pzSkipNo'); await sleep(120);
  check(L + 'Skip then No also backs out, the case is still open', !(await askShown()) && (await ev("document.getElementById('recap').textContent")).includes('Case ' + (i + 1) + ' of 5') && (await splashesNow()) === sp0, '');
  await click('#pzSkip'); await sleep(120);
  await click('#pzSkipYes');
}
// Answers case i of a run and returns what the splash showed. On the last case it waits for the wipe to the result screen.
async function answerCase(script, i, last) {
  check('case ' + (i + 1) + ' is on screen with its input ready', await waitCase(i), '');
  const st = script[i];
  await setField(st.kind, st.text);
  const c = await splashesNow();
  const n = await tlen();
  if (st.skip) await skipCase(i, st.kind);
  else await click('#pzSubmit');
  if (shotDir && !splashShots[st.want]) { splashShots[st.want] = 1; await sleep(230); const shot = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(shotDir, 'splash-' + st.want + '.png'), Buffer.from(shot.data, 'base64')); }
  const sp = await waitSplash(c);
  if (last) await waitTl(n);
  return sp;
}
async function playRun(script, label, shots) {
  const seen = [];
  for (let i = 0; i < script.length; i++) {
    if (shots) await state(label + '-case-' + (i + 1));
    const sp = await answerCase(script, i, i === script.length - 1);
    seen.push(sp);
    check(label + ' case ' + (i + 1) + ': splash says ' + (script[i].want === 'hit' ? 'CRACKED' : 'BUSTED'), !!sp && sp.word === (script[i].want === 'hit' ? 'CRACKED' : 'BUSTED') && sp.tone === script[i].want, JSON.stringify(sp));
    check(label + ' case ' + (i + 1) + ': splash is short (700 ms plus 60 ms of frame slack)', !!sp && sp.ms <= 760, JSON.stringify(sp) + ' (SANITY under load)');
  }
  await sleep(450);
  return seen;
}

// ---- layout audit (runs in the page after every settled screen state) ----
// (a) overlap: every visible text unit against every marker, bar or decorative element, text against text, and slab against slab.
//     SENSITIVITY, stated plainly (Droideka M3b finding 1): tight() trims every TEXT box by 20 percent of its height at the top and at the
//     bottom (and 1 px at the sides) before a hit is tested, and a hit needs more than 2 px of overlap in both axes. The trim is there because
//     display type has line-height slack: with the trim removed 9 of 10 matrix runs reported 101 hits on display line boxes that touch
//     ("0 of 2" and "picked", "Bottom 49%" and its sentence) without any glyph overlap (main-session reading of the PNGs, 2026-11-24).
//     So two text lines that touch by less than the trim are NOT flagged, and neither is a bar that overlaps only the outer fifth of a text box.
//     The slab-on-slab test uses element bounding boxes shrunk 2 px on each side and needs more than 2 px of overlap after that, so it
//     flags about 6 px of true overlap (skew overshoot is inside the box).
//     The "All three calls" check is geometric: each call's bar must sit inside its own group box, groups must not touch (8 px apart at least)
//     and the gap between groups must exceed the gap inside a group by half again.
//     (b) clip: text outside an ancestor that clips it (overflow hidden, clip, auto), text whose container scrolls sideways, and text outside
//     the skewed slab parallelogram it sits in (three heights sampled, 1 px tolerance, the 3 px border is not subtracted); (c) outside: text,
//     marker or slab boxes beyond the viewport edges. A text unit is one text-owning element; a mixed-letter heading (data-r) is one unit.
// Heuristics: a finding can be a false positive (list shows both selectors); none is silenced. It is GATE: 0 findings required.
// Not covered (D18): rendered contrast (dev/contrast.mjs checks the token pairs only), real phone, Safari, Firefox, screen reader.
function auditLayout() {
  const out = { overlap: [], clip: [], outside: [], calls: [] }; // calls stays empty: the per-call bars of the copy were removed
  const vw = window.innerWidth;
  const cls = (e) => ((e.getAttribute && e.getAttribute('class')) || '').split(/\s+/).filter((c) => c && !/^(rl|r[123]|up|dn|wd|sp|slab|lay|disp|num|k|w|h)$/.test(c)).slice(0, 3).join('.');
  const nm = (e) => { const s = e.closest && e.closest('.scr'); const t = (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24); return (s ? s.id + ' ' : '') + e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (cls(e) ? '.' + cls(e) : '') + (t ? ' "' + t + '"' : ''); };
  const shown = (e) => { for (let x = e; x && x.nodeType === 1; x = x.parentElement) { if (x.hidden) return false; const cs = getComputedStyle(x); if (cs.display === 'none' || (x === e && cs.visibility === 'hidden') || parseFloat(cs.opacity) < 0.05) return false; } return true; };
  const skip = '.sr, svg, noscript, script, style, .scene, .ov, .flashlayer, .sprite';
  const units = [];
  const byEl = new Map();
  const tw = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!n.textContent.trim()) continue;
    const p = n.parentElement;
    if (!p || p.closest(skip) || !shown(p)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    const rects = Array.prototype.slice.call(rg.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) continue;
    const el = p.closest('[data-r], #echo') || p; // a mixed-letter heading or the rotated home word is ONE unit (its letters touch by design)
    let u = byEl.get(el);
    if (!u) { u = { el, p, rects: [] }; byEl.set(el, u); units.push(u); }
    if (el.hasAttribute('data-r') || el.id === 'echo') {
      const all = u.rects.concat(rects);
      u.rects = [{ left: Math.min.apply(null, all.map((r) => r.left)), right: Math.max.apply(null, all.map((r) => r.right)), top: Math.min.apply(null, all.map((r) => r.top)), bottom: Math.max.apply(null, all.map((r) => r.bottom)) }].map((r) => Object.assign(r, { width: r.right - r.left, height: r.bottom - r.top }));
    } else u.rects = u.rects.concat(rects);
  }
  const decorEls = Array.prototype.slice.call(document.querySelectorAll('#app .mkyou .slab, #app .mkbest .dm, #app .cap, #app .burst, #app .guide, #app .copied, #app .mt, #app svg.ico, #app .bar2, #app .seg2, #app .meter')).filter((e) => !e.closest(skip.replace('svg, ', '')) && shown(e));
  const decor = decorEls.map((e) => ({ e, r: e.getBoundingClientRect() })).filter((d) => d.r.width > 0.5 && d.r.height > 0.5);
  const tight = (r) => ({ l: r.left + 1, r: r.right - 1, t: r.top + r.height * 0.2, b: r.bottom - r.height * 0.2 });
  const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2;
  const seen = new Set();
  const add = (list, s) => { if (!seen.has(list + s)) { seen.add(list + s); out[list].push(s); } };
  // (a) overlap
  decor.forEach((d) => units.forEach((u) => {
    if (d.e.contains(u.el)) return;
    const dr = { l: d.r.left + 1, r: d.r.right - 1, t: d.r.top + 1, b: d.r.bottom - 1 };
    if (u.rects.some((r) => hit(dr, tight(r)))) add('overlap', nm(u.el) + '  X  ' + nm(d.e));
  }));
  for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
    const a = units[i], b = units[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    if (a.rects.some((ra) => b.rects.some((rb) => hit(tight(ra), tight(rb))))) add('overlap', nm(a.el) + '  X  ' + nm(b.el));
  }
  // slab against slab (bounding boxes, nested slabs excluded)
  const slabEls = Array.prototype.slice.call(document.querySelectorAll('#app .slab')).filter((e) => shown(e) && !e.closest('.ov') && !e.closest('.copied')).map((e) => ({ e, r: e.getBoundingClientRect() })).filter((s) => s.r.width > 0.5 && s.r.height > 0.5);
  const shrink = (r, k) => ({ l: r.left + k, r: r.right - k, t: r.top + k, b: r.bottom - k });
  for (let i = 0; i < slabEls.length; i++) for (let j = i + 1; j < slabEls.length; j++) {
    const a = slabEls[i], b = slabEls[j];
    if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    if (hit(shrink(a.r, 2), shrink(b.r, 2))) add('overlap', 'slab ' + nm(a.e) + '  X  slab ' + nm(b.e));
  }
  // (b) clip
  units.forEach((u) => {
    for (let x = u.p; x && x !== document.body && x !== document.documentElement; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const ar = x.getBoundingClientRect();
      u.rects.forEach((r) => {
        if (cs.overflowX !== 'visible' && (r.left < ar.left - 1 || r.right > ar.right + 1)) add('clip', nm(u.el) + '  cut by x-overflow of  ' + nm(x));
        if (cs.overflowY !== 'visible' && (r.top < ar.top - 1 || r.bottom > ar.bottom + 1)) add('clip', nm(u.el) + '  cut by y-overflow of  ' + nm(x));
      });
    }
    [u.p, u.p.parentElement].forEach((x) => { if (x) { const cs = getComputedStyle(x); if (cs.overflowX !== 'visible' && x.scrollWidth > x.clientWidth + 1) add('clip', nm(u.el) + '  scrolls sideways in  ' + nm(x)); } });
    const slab = u.el.closest('.slab');
    if (!slab || u.el.closest('.copied')) return;
    const deg = parseFloat(getComputedStyle(slab).getPropertyValue('--shear')) || 0;
    const tn = Math.tan(deg * Math.PI / 180), sr = slab.getBoundingClientRect(), cy = sr.top + sr.height / 2;
    let skewed = false;
    for (let x = u.p; x && x !== slab; x = x.parentElement) if (getComputedStyle(x).transform !== 'none') skewed = true;
    const lo = (y) => sr.left - tn * (y - cy) - 1, hi = (y) => sr.right - tn * (y - cy) + 1;
    u.rects.forEach((r) => {
      const ys = skewed ? [r.top + r.height / 2] : [r.top + r.height * 0.25, r.top + r.height / 2, r.bottom - r.height * 0.25];
      if (ys.some((y) => r.left < lo(y) || r.right > hi(y))) add('clip', nm(u.el) + '  outside the slanted edge of  ' + nm(slab));
    });
  });
  // (c) outside the viewport, horizontally
  units.forEach((u) => { if (u.rects.some((r) => r.left < -1 || r.right > vw + 1)) add('outside', nm(u.el)); });
  decor.forEach((d) => { if (d.r.left < -1 || d.r.right > vw + 1) add('outside', nm(d.e)); });
  // slab boxes, and the slanted background of each slab (its skew overshoot plus the offset layer) against the stage, which clips sideways
  const stg = document.getElementById('stage').getBoundingClientRect();
  Array.prototype.slice.call(document.querySelectorAll('#app .slab')).filter((e) => shown(e) && !e.closest('.ov')).forEach((e) => {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && (r.left < -1 || r.right > vw + 1)) add('outside', nm(e));
    const cs = getComputedStyle(e), tn = Math.tan((parseFloat(cs.getPropertyValue('--shear')) || 0) * Math.PI / 180), off = e.classList.contains('lay') ? (parseFloat(cs.getPropertyValue('--off')) || 0) : 0;
    if (r.width > 0 && (r.left - tn * r.height / 2 < stg.left - 1 || r.right + tn * r.height / 2 + off > stg.right + 1)) add('outside', nm(e) + '  (slanted edge cut by the stage)');
  });
  return out;
}
const AUDIT_SRC = '(' + auditLayout.toString() + ')()';
const LAYOUT = { overlap: 0, clip: 0, outside: 0, viaGuide: 0, balance: null }; // viaGuide: the part of overlap that involves a .guide line

// ---- the run ----
let fatal = null;
try {
  await cdp('Page.navigate', { url: BASE });
  const t0 = Date.now();
  // first paint timing: when does the page first show anything real (the loading shell or a screen), and when the first screen (E1 600 ms)
  let tShell = null, tScreen = null, ready = '';
  while (Date.now() - t0 < 8000) {
    const s = await ev("(() => { const a = document.getElementById('app'); if (!a) return [0, 0, '']; const b = document.getElementById('boot'); const sc = !!document.querySelector('.scr:not([hidden])'); return [(b && !b.hidden && b.textContent.trim().length > 0 && b.getBoundingClientRect().height > 0) || sc ? 1 : 0, sc ? 1 : 0, a.dataset.ready || '']; })()").catch(() => [0, 0, '']);
    const el = Date.now() - t0;
    if (s[0] && tShell === null) tShell = el;
    if (s[1] && tScreen === null) tScreen = el;
    ready = s[2];
    if (ready) break;
    await sleep(15);
  }
  const FP = HANG_MOTION ? 'GATE' : 'SANITY';
  check(`first paint shows the shell or a screen within 300 ms of navigation (${FP})`, tShell !== null && tShell <= 300, `shell ${tShell} ms`);
  check(`first screen shows within 600 ms of navigation, E1 (${FP})`, tScreen !== null && tScreen <= 600, `screen ${tScreen} ms`);
  if (BREAK_BOOT) {
    check('boot failure: data-ready is "fail"', ready === 'fail', ready);
    check('boot failure: Home is visible', await ev("!document.getElementById('s-home').hidden"), '');
    check('boot failure: an error line is shown on Home', await ev("(() => { const n = document.getElementById('homeNote'); return !n.hidden && n.textContent.trim().length > 10; })()"), await ev("document.getElementById('homeNote').textContent"));
    await state('home-boot-failed');
    await click('[data-go="dash"]'); await sleep(600);
    check('boot failure: Play shows the load error, not an empty dashboard', (await ev("document.getElementById('app').dataset.screen")) === 'err' && (await ev("document.getElementById('errTitle').textContent")).startsWith('Could not load'), await ev("document.getElementById('app').dataset.screen"));
    await state('err-after-boot-failure');
  } else {
  const readyOk = ready === '1';
  check('app boots (data-ready)', readyOk, ready);
  await sleep(700);
  if (!readyOk) throw new Error('app did not become ready');
  const first = await ev("document.getElementById('app').dataset.screen");
  if (HANG_MOTION) {
    check('motion hung: Home is up and playable', first === 'home' && await ev("!document.getElementById('s-home').hidden"), first);
    await state('home');
    let n = await tlen(); await key('Enter'); await waitTl(n); await state('dash');
    n = await tlen(); await click('[data-go="call"]'); await waitTl(n); await state('call');
    check('motion hung: every transition was an instant swap', await ev('window.__tl.length > 0 && window.__tl.every((x) => x.used === "instant")'), '');
  } else if (DATE < dayIso(0)) {
    check('before launch day shows the launches-soon screen', first === 'err' && (await ev("document.getElementById('errTitle').textContent")) === 'Launches soon', first);
    await state('err-soon');
  } else if (DATE > dayIso(LASTDAY) && !BLOCK_DATA) {
    // after the last day (day 15) the pool is used up: Play says so (never a wrapped repeat), the archive still lists and plays all 18
    check('after the last day the game boots to Home', first === 'home', first);
    await state('home-later');
    let n = await tlen(); await key('Enter'); await waitTl(n); await state('err-later');
    check('after the last day Play shows the no-puzzle-today screen', (await ev("document.getElementById('errTitle').textContent")) === 'No puzzle today', await ev("document.getElementById('errTitle').textContent"));
    n = await tlen(); await click('#errBtn'); await waitTl(n);
    n = await tlen(); await click('[data-go="arch"]'); await waitTl(n); await state('archive-later');
    const cells = await ev("document.querySelectorAll('[data-day]').length");
    check('after the last day the archive lists all published days', cells === LASTDAY + 3, String(cells));
    check('after the last day the archive highlights no day and the detail says no puzzle today', await ev("document.querySelectorAll('[data-day][aria-pressed=true]').length === 0 && document.getElementById('dtl').textContent.includes('No puzzle today')"), await ev("document.querySelectorAll('[data-day][aria-pressed=true]').length + ' pressed, ' + document.getElementById('dtl').textContent.slice(0, 60)"));
  } else if (BLOCK_DATA) {
    check('failed data load shows the error screen', first === 'err' && (await ev("document.getElementById('errTitle').textContent")).startsWith('Could not load'), first);
    await state('err-load');
  } else if (CASES && DAYN >= 2) {
    // Authored days 2 and up: the run is played from the authoring source (WRITE: the reference query; READ: the answer, except the first READ after case 1, which gets the trap).
    const day = DAYS.find((d) => d.day === DAYN);
    const txt = (id) => ev(`document.getElementById('${id}').textContent`);
    check('app boots (data-ready)', ready === '1', ready);
    check('the authoring source has day ' + DAYN + ' with ' + (DAYN < 5 ? 5 : 2) + ' cases', !!day && day.cases.length === (DAYN < 5 ? 5 : 2), String(!!day));
    const missAt = day.cases.findIndex((c, i) => i > 0 && c.kind === 'read');
    const script = day.cases.map((c, i) => ({ kind: c.kind, text: c.kind === 'write' ? c.reference : String(i === missAt ? c.trap : c.answer), want: i === missAt ? 'miss' : 'hit' }));
    const hits = script.filter((s) => s.want === 'hit').length;
    const no = DAYN + 3;
    const N = day.cases.length;
    await sleep(700); await state('home'); await pace('home');
    let n = await tlen(); await key('Enter'); await waitTl(n); await state('dash-day' + DAYN); await pace('briefing');
    check('dash lists the ' + N + ' cases as case-file cards, not a placeholder', await ev("document.querySelectorAll('#ctxDl .card').length === " + N + " && /Case 1/.test(document.getElementById('ctxDl').textContent) && !/Placeholder/i.test(document.getElementById('ctxQ').textContent)"), await txt('ctxDl'));
    if (N === 2) {
      check('briefing: two cards labelled EASIER and HARDER', await ev("[...document.querySelectorAll('#ctxDl .card .tier')].map((e) => e.textContent).join() === 'EASIER,HARDER'"), await ev("[...document.querySelectorAll('#ctxDl .tier')].map((e) => e.textContent).join()"));
      check('briefing: the two cards fill the case column (no big empty gap under them)', await ev("(() => { const l = document.getElementById('ctxDl').getBoundingClientRect(), c = [...document.querySelectorAll('#ctxDl .card')].map((e) => e.getBoundingClientRect()); return c.length === 2 && c[1].bottom >= l.bottom - 4 && c[0].height >= 110 && c[1].height >= 110 && Math.abs(c[0].height - c[1].height) < 8; })()"), await ev("JSON.stringify([...document.querySelectorAll('#ctxDl .card')].map((e) => Math.round(e.getBoundingClientRect().height)))"));
    }
    check("the targets panel shows the day's own flavour line", (await txt('tgtFlavour')) === day.flavour, await txt('tgtFlavour'));
    check('the puzzle number is #' + no, (await txt('dashNo')).includes('#' + no), await txt('dashNo'));
    n = await tlen(); await click('[data-go="call"]'); await waitTl(n);
    await playRun(script, 'day ' + DAYN, true);
    await sleep(500);
    const statuses = await ev("[...document.querySelectorAll('#revList .rv-st')].map((e) => e.textContent).join()");
    check('the calling card shows ' + hits + ' of ' + N + ' and one row per case', (await txt('scoreNum')) === String(hits) && statuses === script.map((s) => (s.want === 'hit' ? 'Cracked' : 'Busted')).join(), statuses);
    await state('reveal-day' + DAYN);
    n = await tlen(); await click('[data-go="share"]'); await waitTl(n); await state('share-day' + DAYN);
    const share = await txt('shareTxt');
    check('share line is spoiler-free: QUIPU SQL #' + no + ', ' + hits + '/' + N + ' and ' + N + ' tiles', share.startsWith('QUIPU SQL #' + no + '  ' + hits + '/' + N + '\n') && new RegExp('^[■□]{' + N + '}$').test(share.split('\n')[1]), share.replace(/\n/g, ' | '));
  } else if (CASES) {
    // The ten real cases through real input: today is day 1 (READ, WRITE, READ, WRITE, READ); day 0 is played from the archive.
    const val = (id) => ev(`document.getElementById('${id}').value`);
    const txt = (id) => ev(`document.getElementById('${id}').textContent`);
    const engineReqs = () => ev("performance.getEntriesByType('resource').filter((e) => /\\/(vendor|worker)\\//.test(e.name)).length");
    const mod = async (k, m) => { await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : k === 'Tab' ? 9 : k === 'Escape' ? 27 : 0, modifiers: m }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : k === 'Tab' ? 9 : k === 'Escape' ? 27 : 0, modifiers: m }); };
    check('app boots (data-ready)', ready === '1', ready);
    await sleep(700);
    const ringOff = await ev("(() => { const e = document.activeElement; const cs = getComputedStyle(e); return e.id === 'menuPlay' && cs.outlineStyle === 'none' && !/6px/.test(cs.boxShadow); })()");
    check('home on load: Play has focus but NO focus ring for a mouse user', ringOff, await ev("(() => { const cs = getComputedStyle(document.activeElement); return document.activeElement.id + ' outline ' + cs.outlineStyle + ' shadow ' + cs.boxShadow; })()"));
    await state('home'); await pace('home');
    check('engine not requested on home', (await engineReqs()) === 0, String(await engineReqs()));
    await key('ArrowDown'); await sleep(120);
    check('after the first key press the focus ring shows (keyboard focus is visible)', await ev("(() => { const cs = getComputedStyle(document.activeElement); return document.activeElement.id !== 'menuPlay' && cs.outlineStyle !== 'none'; })()"), await ev("getComputedStyle(document.activeElement).outlineStyle"));
    await key('ArrowUp'); await sleep(120);
    let n = await tlen(); await key('Enter'); await waitTl(n); await state('dash-day1'); await pace('briefing');
    check('dash lists the five cases as case-file cards, easy to hard, and says nothing about the answers', await ev("document.querySelectorAll('#ctxDl .card').length === 5 && /Case 1/.test(document.getElementById('ctxDl').textContent) && /Level 5/.test(document.getElementById('ctxDl').textContent) && document.querySelectorAll('#ctxDl .card .stamp').length === 5"), await txt('ctxDl'));
    check('dash targets panel shows language, tables, run, date and streak, and a flavour line', await ev("document.getElementById('tgtLang').textContent === 'SQL' && Number(document.getElementById('tgtTables').textContent) >= 1 && /#4/.test(document.getElementById('dashNo').textContent) && document.getElementById('dashStreak').textContent.length > 0 && document.getElementById('tgtFlavour').textContent.length > 20"), '');
    n = await tlen(); await click('[data-go="call"]'); await waitTl(n);
    check('case 1 (READ): the query and the tables are shown, the answer box has focus, there is no Run button', await ev("!document.getElementById('pzQueryBox').hidden && document.querySelectorAll('#pzTables table').length === 1 && document.activeElement.id === 'pzAnswer' && document.getElementById('pzRun').hidden"), '');
    check('engine still not requested for a READ case', (await engineReqs()) === 0, String(await engineReqs()));
    await setField('read', 'abc'); await click('#pzSubmit'); await sleep(200);
    check('READ: text is an input error, the answer is not used up and no splash appears', (await txt('pzStatus')).includes('number') && (await splashesNow()) === 0 && (await txt('recap')).includes('Case 1 of 5'), await txt('pzStatus'));
    // case 1 right, case 2 (WRITE): errors and runs are free, then one submit
    let sp = await answerCase(DAY1, 0, false);
    check('case 1 right: CRACKED', sp && sp.word === 'CRACKED', JSON.stringify(sp));
    check('case 1 splash is short (SANITY under load)', sp && sp.ms <= 760, JSON.stringify(sp));
    check('case 2 (WRITE): Run and Submit are there, the editor has focus, no hint button anywhere', await ev("!document.getElementById('pzRun').hidden && document.activeElement.id === 'pzEditor' && !document.getElementById('pzHintBtn')"), '');
    await state('case-2-write');
    await setField('write', 'SELEC 1'); await click('#pzSubmit'); await sleep(500);
    check('WRITE: a syntax error on Submit shows the message and does NOT use the Submit', (await txt('pzStatus')).includes('syntax error') && (await txt('pzStatus')).includes('submit is not used') && (await txt('recap')).includes('Case 2 of 5') && (await splashesNow()) === 1, await txt('pzStatus'));
    await setField('write', 'SELECT 1 AS "<img src=x onerror=alert(1)>"'); await mod('Enter', process.platform === 'darwin' ? 4 : 2);
    await ev('new Promise((r) => { const t0 = Date.now(); const i = setInterval(() => { if (document.querySelector("#pzResult table") || Date.now() - t0 > 8000) { clearInterval(i); r(); } }, 50); })'); await sleep(200);
    check('WRITE: Cmd or Ctrl + Enter runs the query and shows the result without judging it (no splash, same case)', (await ev("!!document.querySelector('#pzResult table')")) && (await splashesNow()) === 1 && (await txt('recap')).includes('Case 2 of 5') && (await txt('pzStatus')).includes('Submit when you are ready'), await txt('pzStatus'));
    check('WRITE: markup in a column name stays plain text (no element created)', await ev("document.querySelectorAll('#pzResult img, #pzStatus img').length === 0 && document.querySelector('#pzResult th').textContent === '<img src=x onerror=alert(1)>'"), '');
    check('the engine was requested only now, by the first run', (await engineReqs()) > 0, String(await engineReqs()));
    await state('case-2-write-result');
    await ev("document.getElementById('pzEditor').focus(); document.getElementById('pzEditor').value = 'a'; document.getElementById('pzEditor').setSelectionRange(1, 1)"); await mod('Tab', 0);
    check('WRITE: Tab indents (two spaces) and keeps focus in the box', (await val('pzEditor')) === 'a  ' && (await ev('document.activeElement.id')) === 'pzEditor', JSON.stringify(await val('pzEditor')));
    await mod('Escape', 0); await mod('Tab', 0);
    check('WRITE: Esc then Tab leaves the editor (the keyboard is never trapped)', (await ev('document.activeElement && document.activeElement.id')) !== 'pzEditor', await ev('document.activeElement && document.activeElement.id'));
    sp = await answerCase(DAY1, 1, false);
    check('case 2 submitted with the right query: CRACKED', sp && sp.word === 'CRACKED', JSON.stringify(sp));
    // reload in the middle of the run: the run resumes at case 3, the answered cases are not given back
    await harvest();
    await cdp('Page.reload');
    { const t1 = Date.now(); while (Date.now() - t1 < 8000 && !(await ev("document.getElementById('app') && document.getElementById('app').dataset.ready === '1'"))) await sleep(25); }
    await sleep(600);
    check('after a reload mid-run, Home offers to continue', (await txt('playNo')) === 'continue', await txt('playNo'));
    n = await tlen(); await key('Enter'); await waitTl(n);
    check('dash says how many cases are done', (await txt('dashActions')).includes('2 of 5 done'), await txt('dashActions'));
    n = await tlen(); await click('[data-go="call"]'); await waitTl(n);
    check('the run resumes at case 3', await waitCase(2), await txt('recap'));
    check('progress pips show two cracked cases', await ev("[...document.querySelectorAll('#pips li')].map((l) => l.className).join() === 'hit,hit,cur,,'"), await ev("[...document.querySelectorAll('#pips li')].map((l) => l.className).join()"));
    // switching days must not reset the run: open archive day 0, come back, today still has its two answered cases
    n = await tlen(); await click('[data-go="home"]'); await waitTl(n);
    n = await tlen(); await click('[data-go="arch"]'); await waitTl(n);
    await click('[data-day="0"]'); await sleep(200);
    n = await tlen(); await click('[data-play]'); await waitTl(n);
    check('archive day 0 starts clean (0 of 5 done)', !(await txt('dashActions')).includes('of 5 done') || (await txt('dashActions')).includes('0 of 5'), await txt('dashActions'));
    n = await tlen(); await click('[data-go="home"]'); await waitTl(n);
    check('home still offers to continue today after a visit to another day', (await txt('playNo')) === 'continue', await txt('playNo'));
    n = await tlen(); await key('Enter'); await waitTl(n);
    check('today resumed after the archive visit: still 2 of 5 done', (await txt('dashActions')).includes('2 of 5 done'), await txt('dashActions'));
    n = await tlen(); await click('[data-go="call"]'); await waitTl(n);
    check('today resumes at case 3 after the archive visit, answered cases stay locked', await waitCase(2), await txt('recap'));
    // case 3 wrong (the tempting answer), 4 right, 5 right
    sp = await answerCase(DAY1, 2, false);
    check('case 3 answered with the tempting wrong number: BUSTED', sp && sp.word === 'BUSTED' && sp.tone === 'miss', JSON.stringify(sp));
    await state('case-4-write');
    sp = await answerCase(DAY1, 3, false);
    check('case 4 right', sp && sp.word === 'CRACKED', JSON.stringify(sp));
    await state('case-5-read');
    sp = await answerCase(DAY1, 4, true);
    check('case 5 right', sp && sp.word === 'CRACKED', JSON.stringify(sp));
    await sleep(500);
    check('the calling card shows 4 of 5 and one row per case with right or wrong', (await txt('scoreNum')) === '4' && (await ev("[...document.querySelectorAll('#revList .rv-st')].map((e) => e.textContent).join()")) === 'Cracked,Cracked,Busted,Cracked,Cracked', await ev("[...document.querySelectorAll('#revList .rv-st')].map((e) => e.textContent).join()"));
    await state('reveal-day1');
    n = await tlen(); await click('[data-go="share"]'); await waitTl(n); await state('share-day1');
    check('share line is spoiler-free: QUIPU SQL, 4/5 and five tiles', await ev("/^QUIPU SQL #4  4\\/5\\n■■□■■\\n/.test(document.getElementById('shareTxt').textContent)"), await ev("document.getElementById('shareTxt').textContent.replace(/\\n/g, ' | ')"));
    // day 0 from the archive
    n = await tlen(); await click('[data-go="arch"]'); await waitTl(n); await state('archive-cases');
    await click('[data-day="0"]'); await sleep(200);
    n = await tlen(); await click('[data-play]'); await waitTl(n);
    check('archive play shows the streak banner', await ev("[...document.querySelectorAll('[data-banner]')].some((b) => !b.hidden && b.offsetParent !== null)"), '');
    n = await tlen(); await click('[data-go="call"]'); await waitTl(n);
    await playRun(DAY0, 'day 0', true);
    check('day 0 calling card shows 4 of 5', (await txt('scoreNum')) === '4', await txt('scoreNum'));
    await state('reveal-day0');
    check('both days are stored under quipu.v1 langs.sql with five results and no open run left', await ev("(() => { const o = JSON.parse(localStorage.getItem('quipu.v1')); const d = o.langs.sql.days; return !!d[0] && !!d[1] && d[1].score === 4 && d[0].score === 4 && d[1].results.join() === 'hit,hit,miss,hit,hit' && d[0].results.join() === 'hit,hit,hit,miss,hit' && o.langs.sql.open === undefined; })()"), '');
    n = await tlen(); await click('[data-go="home"]'); await waitTl(n);
    check('home after the run shows the day score', (await txt('playNo')) === 'played 4/5', await txt('playNo'));
  } else {
    // mode: the player's explicit choice is set through the in-game toggle (U4); with --prm the OS default is Calm
    const cur = await ev("document.getElementById('app').dataset.motion");
    check('Play today has default focus', (await ev('document.activeElement && document.activeElement.id')) === 'menuPlay', '');
    check('home on load: no focus ring for a mouse user', await ev("(() => { const cs = getComputedStyle(document.activeElement); return cs.outlineStyle === 'none' && !/6px/.test(cs.boxShadow); })()"), '');
    if (PRM) check('reduced motion: Calm is the default', cur === 'calm', cur);
    if (!PRM && cur !== MODE) { const n = await tlen(); await click('#motionBtn'); await sleep(100); check('toggle switches mode at once', (await ev("document.getElementById('app').dataset.motion")) === MODE, ''); void n; }
    await ev("document.getElementById('menuPlay').focus()");
    await state('home'); await pace('home');
    // home -> dash by keyboard (default focus, one Enter)
    let n = await tlen(); await key('Enter'); let r = await waitTl(n); await state('dash'); await pace('briefing');
    // dash -> puzzle screen (placeholder), finish it -> reveal (E2), then test skip: click during the transition, then a second click inside 300 ms must be ignored
    n = await tlen(); await click('[data-go="call"]'); r = await waitTl(n); await state('puzzle');
    // today is a placeholder case on most dates; on the launch day (day 0) it is the real WRITE case, which is finished with the right query
    const realToday = await ev("document.getElementById('pzPlaceholder').hidden");
    check('case screen: placeholder block for a placeholder day, the real case block for a real one', await ev("document.getElementById('pzPlaceholder').hidden !== document.getElementById('pz').hidden"), String(realToday));
    // Every pool day is real now, so today's run is played from the authoring source (as --cases does); DAY0 is the fallback for a date outside the pool.
    const todaySrc = DAYS.find((d) => d.day === Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(LY, LM - 1, LD)) / 86400000));
    const todayScript = todaySrc ? todaySrc.cases.map((c, i) => ({ kind: c.kind, text: c.kind === 'write' ? c.reference : String(i === 3 && c.kind === 'read' ? c.trap : c.answer), want: i === 3 && c.kind === 'read' ? 'miss' : 'hit' })) : DAY0;
    if (realToday) { await playRun(todayScript, 'launch day', false); n = await tlen() - 1; } else { n = await tlen(); await click('#lockCall'); }
    if (!realToday && MODE === 'full' && !BLOCK_MOTION && !STUB) {
      await sleep(70); const c = await center('.bar #motionBtn'); const t1 = Date.now(); await mouse(c.x, c.y); r = await waitTl(n); const tSkip = Date.now() - t1;
      check('input during the reveal skips it to the end state', r.skipped === true || r.used === 'instant', JSON.stringify({ skipped: r.skipped, used: r.used }));
      check('skip settles within 300 ms of the input', tSkip < 450, tSkip + ' ms incl. 150 ms wait');
      check('the skipping click did not toggle motion', (await ev("document.getElementById('app').dataset.motion")) === 'full', '');
    } else r = await waitTl(n);
    await sleep(500);
    check('reveal shows the final score', (await ev("document.getElementById('scoreNum').textContent")) === (await ev("document.getElementById('scoreNum').dataset.final")), '');
    const sc = await ev("document.getElementById('scoreNum').textContent");
    await state('reveal');
    // reveal -> share
    n = await tlen(); await click('[data-go="share"]'); r = await waitTl(n); await state('share');
    await click('#shareBtn'); await sleep(300);
    check('copy gives feedback', (await ev("!!document.querySelector('.copied')")), '');
    check('share text under 100 characters, names QUIPU SQL and ends in n/N with N tiles (2 or 5)', await ev("(() => { const t = document.getElementById('shareTxt').textContent; return t.length < 100 && /^QUIPU SQL #\\d+  \\d\\/(2|5)\\n[■□]{2,5}\\n/.test(t); })()"), await ev("document.getElementById('shareTxt').textContent.replace(/\\n/g, ' | ')"));
    // share -> archive -> play an earlier day -> dash (archive banner)
    n = await tlen(); await click('[data-go="arch"]'); r = await waitTl(n); await state('archive');
    const tiles = await ev("[...document.querySelectorAll('[data-day]')].map((b) => b.dataset.day + ':' + b.className.includes('un')).join()");
    const dayNow = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(LY, LM - 1, LD)) / 86400000);
    check('archive offers every published day from -2 to today (backlog included)', tiles.split(',').length === Math.min(dayNow, Math.max(...DAYS.map((d) => d.day))) + 3 && tiles.startsWith('-2:'), tiles);
    check('archive shows the played days with a score and the others as open', HISTORY ? (await ev("[...document.querySelectorAll('[data-day]')].filter((b) => !b.className.includes('un')).length")) >= 3 : true, '');
    const archN = Number(await ev("document.querySelector('.day.un').dataset.day")); // the first open archive day (-2, or -1 once -2 is played)
    await click('.day.un'); await sleep(200); await state('archive-detail');
    n = await tlen(); await click('[data-play]'); r = await waitTl(n); await state('archive-dash');
    check('archive play shows the streak banner', await ev("[...document.querySelectorAll('[data-banner]')].some((b) => !b.hidden && b.offsetParent !== null)"), '');
    n = await tlen(); await click('[data-go="call"]'); r = await waitTl(n);
    // The archive day is real (B4 filled -2 and -1): play it from the authoring source, as for today.
    const archSrc = DAYS.find((d) => d.day === archN);
    check('the authoring source has the archive day ' + archN, !!archSrc && archSrc.cases.length === (archN < 5 ? 5 : 2), String(archN));
    await playRun(archSrc.cases.map((c, i) => ({ kind: c.kind, text: c.kind === 'write' ? c.reference : String(i === 3 && c.kind === 'read' ? c.trap : c.answer), want: i === 3 && c.kind === 'read' ? 'miss' : 'hit' })), 'archive day ' + archN, false);
    n = await tlen() - 1; r = await waitTl(n); await sleep(500); await state('archive-reveal');
    // Home via the bar -> how -> home -> settings -> home
    n = await tlen(); await click('#homeBtn'); r = await waitTl(n);
    check('home after a play shows the played score', (await ev("document.getElementById('playNo').textContent")).startsWith('played'), await ev("document.getElementById('playNo').textContent"));
    n = await tlen(); await click('[data-go="how"]'); r = await waitTl(n); await state('how');
    n = await tlen(); await click('[data-go="home"]'); r = await waitTl(n);
    n = await tlen(); await click('[data-go="set"]'); r = await waitTl(n); await state('settings');
    const other = MODE === 'full' ? 'calm' : 'full';
    await click(`[data-mode="${other}"]`); await sleep(150);
    check('settings toggle changes the mode and it persists in the page', (await ev("document.getElementById('app').dataset.motion")) === other, '');
    await click(`[data-mode="${MODE}"]`); await sleep(150);
    n = await tlen(); await click('[data-go="home"]'); r = await waitTl(n);
    // play today again: already played -> dash shows the result band -> see result (reveal from storage) -> back
    n = await tlen(); await key('Enter'); r = await waitTl(n); await state('dash-played');
    check('played today shows the played band', await ev("!!document.querySelector('.played-band')"), '');
    n = await tlen(); await click('[data-view]'); r = await waitTl(n); await sleep(500);
    check('stored result redraws the same score', (await ev("document.getElementById('scoreNum').textContent")) === sc, sc);
    // more edges: reveal -> share -> archive -> home (from-screens differ from the first pass)
    n = await tlen(); await click('[data-go="share"]'); r = await waitTl(n);
    n = await tlen(); await click('[data-go="arch"]'); r = await waitTl(n);
    n = await tlen(); await click('[data-go="dash"]'); r = await waitTl(n);
    n = await tlen(); await click('#homeBtn'); r = await waitTl(n);
    if (!STUB && !BLOCK_MOTION) check('motion layer actually ran in Full', MODE !== 'full' || (await ev('window.__tl.some((x) => x.used !== "instant")')), '');
    if (BLOCK_MOTION || STUB === 'remove') check('with the motion layer dead every transition fell back to an instant swap', await ev('window.__tl.every((x) => x.used === "instant")'), '');
    // storage: after a reload the stored plays are still there (unless storage is blocked)
    await harvest();
    await cdp('Page.reload'); await sleep(200);
    const t1 = Date.now(); while (Date.now() - t1 < 8000 && !(await ev("document.getElementById('app') && document.getElementById('app').dataset.ready === '1'"))) await sleep(25);
    await sleep(600);
    const label = await ev("document.getElementById('playNo').textContent");
    check(BLOCK_STORAGE ? 'storage blocked: progress is not kept after reload, game still boots' : 'after reload the played score is remembered', BLOCK_STORAGE ? label.startsWith('#') : label.startsWith('played'), label);
    if (BLOCK_STORAGE) check('storage blocked: the player is told', await ev("!document.getElementById('homeNote').hidden"), '');
  }
  }
} catch (e) { fatal = e; }

// ---- After-settle, skip, timeout and Full-vs-Lite checks (Droideka review 2026-11-28, findings 1 and 5). Run once after the main flow, on a fresh page. ----
const FULL_RUN = MODE === 'full' && !PRM && !BLOCK_MOTION && !STUB && !HANG_MOTION && !BREAK_BOOT && !BLOCK_STORAGE && !BLOCK_DATA && DATE >= dayIso(0) && DATE <= dayIso(LASTDAY);
async function freshHome(m) {
  await ev("localStorage.setItem('quipu.v1', JSON.stringify({ v: 1, seenStrip: false, prefs: { motion: " + JSON.stringify(m) + ", sound: 'off' }, langs: { sql: { days: {} } } })); 0");
  await cdp('Page.navigate', { url: BASE }); await sleep(300);
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await ev("(() => { const a = document.getElementById('app'); return !!a && a.dataset.screen === 'home' && a.dataset.ready === '1'; })()").catch(() => false))) await sleep(30);
  await sleep(1800);
}
// Runs action() under a screencast, waits for the transition it causes, and checks the 300 ms after it settled: (a) per frame, from the page, the wipe slab and the flash cover
// nothing; (b) from the screencast, the picture takes no step above 7 (the splash gate's stepMax) and no frame is more than 7 away from the median luminance.
async function settleCheck(label, action) {
  const frames = [];
  const onf = (d) => { if (d.sessionId === sessionId && d.method === 'Page.screencastFrame') { frames.push({ ts: d.params.metadata.timestamp * 1000, img: pngDecode(Buffer.from(d.params.data, 'base64')) }); cdp('Page.screencastFrameAck', { sessionId: d.params.sessionId }).catch(() => {}); } };
  listeners.push(onf);
  await cdp('Page.startScreencast', { format: 'png', maxWidth: 245, maxHeight: 160, everyNthFrame: 1 }); await sleep(150);
  let tl, rec, origin0;
  try {
    const n = await tlen();
    await action();
    tl = await waitTl(n, 6000);
    await sleep(400);
    rec = await ev(`window.__post[${n}] || null`);
    origin0 = await ev('performance.timeOrigin');
  } finally { await cdp('Page.stopScreencast').catch(() => {}); listeners.splice(listeners.indexOf(onf), 1); }
  const tSettle = origin0 + tl.t;
  check(`settle ${label}: no frame within 300 ms shows the wipe slab or a flash (max coverage ${rec ? rec.maxCov : '?'}, ${rec ? rec.frames : 0} frames sampled)`, !!rec && rec.frames >= 2 && rec.bad === 0, JSON.stringify(rec));
  const post = frames.filter((f) => f.ts >= tSettle && f.ts <= tSettle + 300);
  const sg = post.map((f) => signature(f.img)), lum = sg.map((x) => x.reduce((a, v) => a + v, 0) / x.length);
  // The picture must ARRIVE at its settled look within 3 screencast frames of the report (a skip jumps to the end state in one step; the paint of the report lands a frame or two
  // later), and then stay there: after arrival no frame is more than 7 away in mean luminance, and no step between frames is above 20 (a wipe slab or flash steps by 50 or more;
  // the home scene's own loops step by up to 8).
  const fin = lum.length ? lum.slice(-4).sort((x, y) => x - y)[2] : 0;
  const arrived = lum.findIndex((l) => Math.abs(l - fin) <= 7);
  let maxStep = 0, spike = 0;
  if (arrived >= 0) { for (let k = arrived; k < lum.length; k++) spike = Math.max(spike, Math.abs(lum[k] - fin)); for (let k = arrived + 1; k < sg.length; k++) maxStep = Math.max(maxStep, sigDist(sg[k], sg[k - 1])); }
  check(`settle ${label}: no luminance or picture spike after settle (${post.length} screencast frames, arrived at frame ${arrived}, luminance spike ${spike.toFixed(1)} must be <= 7, picture step ${maxStep.toFixed(1)} must be <= 20)`, frames.length >= 3 && (post.length === 0 || (arrived >= 0 && arrived <= 3 && spike <= 7 && maxStep <= 20)), `${frames.length} frames in all, ${post.length} after settle, luminance ${lum.map((l) => l.toFixed(0)).join(',')}`);
  return { tl, rec };
}
const BOXES = "(() => { document.getAnimations().forEach((a) => a.cancel()); const scr = document.getElementById('s-' + document.getElementById('app').dataset.screen); return [...scr.querySelectorAll('h1,h2,h3,.ttl,.mi,.card,button,.btn,.panel,textarea,input,#recap,#pz')].filter((e) => e.offsetParent !== null).map((e, i) => { const r = e.getBoundingClientRect(); return { k: i + ':' + e.tagName + '#' + e.id + '.' + String(e.className && e.className.baseVal === undefined ? e.className : '').split(' ')[0], x: r.left, y: r.top, w: r.width, h: r.height }; }); })()";
async function measureMode(m) {
  await freshHome(m);
  const out = { mode: await ev("document.getElementById('app').dataset.motion"), home: await ev(BOXES) };
  let n = await tlen(); await click('#menuPlay'); await waitTl(n); await sleep(800); out.dash = await ev(BOXES);
  n = await tlen(); await click('[data-go="call"]'); await waitTl(n); await sleep(800); out.call = await ev(BOXES);
  return out;
}
async function settleAndNeutrality() {
  const mainPost = (await ev('window.__post || []').catch(() => [])) || [];
  check(`after every transition of the run (${mainPost.length}), no frame within 300 ms shows the wipe slab or a flash`, mainPost.length > 0 && mainPost.every((r) => r.bad === 0), JSON.stringify(mainPost.filter((r) => r.bad).slice(0, 3)));
  if (!FULL_RUN) return;
  await freshHome('full');
  await settleCheck('home>dash', () => click('#menuPlay'));
  await settleCheck('dash>home', () => click('#homeBtn'));
  const sk = await settleCheck('home>dash with a second input during it (skip path)', async () => { await click('#menuPlay'); await sleep(120); await key('Enter'); });
  check('the skip path was a skip', sk.tl.skipped === true, JSON.stringify(sk.tl));
  await settleCheck('dash>home (after the skip)', () => click('#homeBtn'));
  // timeout path: every animation reports it never finishes and cannot be finished, so the sequence ends by its timeout or the router guard
  await ev("(() => { if (!window.__realAnimate) { window.__realAnimate = Element.prototype.animate; Element.prototype.animate = function (kf, o) { const a = window.__realAnimate.call(this, kf, o); if (window.__hang) { try { Object.defineProperty(a, 'finished', { value: new Promise(() => {}) }); a.finish = () => {}; } catch (e) { /* kept */ } } return a; }; } window.__hang = true; })()");
  let to; try { to = await settleCheck('home>dash with animations that never finish (timeout path)', () => click('#menuPlay')); } finally { await ev('window.__hang = false; 0'); }
  check('the timeout path ended by a fallback or by the hang guard, not by finishing (ms ' + to.tl.ms + ', ' + (to.tl.fallback || 'no fallback') + ')', to.tl.fallback !== null || to.tl.ms >= 400, JSON.stringify(to.tl));
  // layout neutrality: Lite only hides decorations. Title, menu, buttons and case panels must sit in the same place in Full and Lite (all animations cancelled first: boxes at rest).
  const full = await measureMode('full'), lite = await measureMode('lite');
  check(`layout neutrality: the Full run was Full and the Lite run was Lite (${full.mode}, ${lite.mode})`, full.mode === 'full' && lite.mode === 'lite', '');
  for (const sc of ['home', 'dash', 'call']) {
    const a = full[sc], b = lite[sc]; let worst = 0, who = '';
    for (let i = 0; i < Math.min(a.length, b.length); i++) for (const f of ['x', 'y', 'w', 'h']) { const d = Math.abs(a[i][f] - b[i][f]); if (d > worst) { worst = d; who = a[i].k + ' ' + f; } }
    check(`layout neutrality ${sc} at ${W}x${H}: ${a.length} boxes (title, menu, buttons, case panels) match between Full and Lite within 1 px (worst ${worst.toFixed(2)} px ${who})`, a.length > 0 && a.length === b.length && worst <= 1, `${a.length} vs ${b.length} boxes`);
  }
}
// ---- results ----
const splashMs = (await ev('window.__splashes.map((s) => (s.t1 === null ? -1 : Math.round(s.t1 - s.t0)))').catch(() => [])) || [];
await harvest();
try { await settleAndNeutrality(); } catch (e) { check('settle and layout-neutrality checks completed', false, String(e && e.message || e)); }
const rows = allRows, cspv = allCsp;
const ent = rows.find((r) => r.edge === '->home' && r.used === 'entrance');
if (ent) check(`home entrance (skyline, title slam, menu stagger) settles within the 600 ms budget (SANITY under load)`, ent.ms <= 600, `${ent.ms} ms`);
rows.forEach((r) => { check(`transition ${r.edge} (${r.used}) within ${r.budget} ms`, r.ok, r.ms + ' ms'); check(`transition ${r.edge}: at most one flash`, r.flashes <= 1, String(r.flashes)); if (MODE === 'calm' || PRM) check(`transition ${r.edge}: no flash in Calm`, r.flashes === 0, String(r.flashes)); });
if (BLOCK_STORAGE === false && DATE >= dayIso(0)) { /* storage is exercised by the reload check above */ }
check('the SQL engine and its worker are not requested by the shell (lazy: only when a query runs; the cases run and the launch-day run are exempt, they run a query; so is any run that plays a pool day, and since B4 every pool day is real)', CASES || (DATE >= dayIso(0) && DATE <= dayIso(LASTDAY)) || engineReq.length === 0, engineReq.slice(0, 3).join(' '));
check('the authored pool still ends on day 15 (LASTDAY === 15; losing or adding a day fails here until this pin is changed on purpose)', LASTDAY === 15, 'LASTDAY ' + LASTDAY);
check('no console errors',consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' || '));
check('no CSP violations', cspv.length === 0, cspv.slice(0, 4).join(' || '));
check('no request to a foreign origin', foreign.length === 0, foreign.slice(0, 4).join(' '));
if (fatal) check('run completed', false, String(fatal.message || fatal));
const failed = checks.filter((c) => !c.ok);
const summary = { splashMs, tag: TAG, size: `${W}x${H}`, mode: MODE, flags: { prm: PRM, blockMotion: BLOCK_MOTION, stub: STUB, blockFonts: BLOCK_FONTS, blockStorage: BLOCK_STORAGE, throttle: THROTTLE, hangMotion: HANG_MOTION, breakBoot: BREAK_BOOT }, layout: LAYOUT, states: reached.length, transitions: rows.length, checks: checks.length, failed: failed.length, expectedBlockedErrors: expected.length };
console.log(JSON.stringify(summary));
rows.forEach((r) => console.log(`  ${r.edge.padEnd(14)} ${r.used.padEnd(8)} ${String(r.ms).padStart(4)} ms (budget ${r.budget}) in->settled ${r.inputToSettled} ms flashes ${r.flashes} frame med/worst ${r.medFrame}/${r.worstFrame}${r.skipped ? ' SKIPPED' : ''}${r.fallback ? ' fallback:' + r.fallback : ''}`));
failed.forEach((c) => console.log('  FAIL: ' + c.name + ' :: ' + c.detail));
if (shotDir) writeFileSync(join(shotDir, 'result.json'), JSON.stringify({ summary, rows, checks, consoleErrors, expected, csp: cspv, foreign }, null, 1));
try { await cdp('Browser.close'); } catch (e) { /* closing */ }
ws.close(); chrome.kill(); if (server) server.close();
process.exit(failed.length ? 1 : 0);
