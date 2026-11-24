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

const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a === undefined ? d : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true; };
const W = Number(arg('w', 1470)), H = Number(arg('h', 956));
const MODE = arg('mode', 'full'), PRM = !!arg('prm', false), BLOCK_MOTION = !!arg('block-motion', false), STUB = arg('stub-animate', ''), BLOCK_FONTS = !!arg('block-fonts', false);
const HANG_MOTION = !!arg('hang-motion', false), BREAK_BOOT = !!arg('break-boot', false);
const HISTORY = !!arg('history', false); // seed localStorage with earlier plays (3 backlog days played from the archive, days 0 and 1 played on their own day)
const BLOCK_STORAGE = !!arg('block-storage', false), BLOCK_DATA = !!arg('block-data', false), DATE = arg('date', dayIso(2)), SHOTS = arg('shots', ''), THROTTLE = Number(arg('throttle', 1));
const TAG = arg('tag', `${W}x${H}-${MODE}${DATE !== dayIso(2) ? '-' + DATE : ''}${HISTORY ? '-hist' : ''}${BLOCK_MOTION ? '-nomotion' : ''}${STUB ? '-stub' + STUB : ''}${BLOCK_FONTS ? '-nofonts' : ''}${BLOCK_STORAGE ? '-nostorage' : ''}${HANG_MOTION ? '-hangmotion' : ''}${BREAK_BOOT ? '-breakboot' : ''}`);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --dist: serve the built deploy set (tools/make-dist.mjs) instead of the repo root, so the run sees only what the host serves.
const DIST_DIR = arg('dist', false) ? mkdtempSync(join(tmpdir(), 'sow-dist-run-')) : '';
if (DIST_DIR) buildDist(join(import.meta.dirname, '..'), DIST_DIR);
const server = arg('url', '') ? null : await startServer(0, '127.0.0.1', DIST_DIR || undefined);
const BASE = arg('url', '') || 'http://127.0.0.1:' + server.address().port + '/';
const origin = new URL(BASE).origin;

// ---- Chrome and a minimal CDP client ----
const profile = mkdtempSync(join(tmpdir(), 'sow-chrome-'));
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
const blockedUrls = [];
const isBlocked = (u) => blockedUrls.some((p) => u && u.includes(p));
listeners.push((d) => {
  if (d.sessionId !== sessionId) return;
  const p = d.params;
  if (d.method === 'Runtime.exceptionThrown') consoleErrors.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 200));
  if (d.method === 'Runtime.consoleAPICalled' && p.type === 'error') { const t = p.args.map((a) => a.value || a.description || '').join(' ').slice(0, 200); (isBlocked(t) ? expected : consoleErrors).push('console.error: ' + t); }
  if (d.method === 'Log.entryAdded' && p.entry.level === 'error') { const t = (p.entry.text + ' ' + (p.entry.url || '')).slice(0, 220); (isBlocked(t) ? expected : consoleErrors).push('log: ' + t); }
  if (d.method === 'Network.requestWillBeSent') { try { const o = new URL(p.request.url).origin; if (o !== origin && !p.request.url.startsWith('data:')) foreign.push(p.request.url); } catch (e) { /* ignore */ } }
  if (d.method === 'Fetch.requestPaused') {
    const u = p.request.url;
    if (HANG_MOTION && u.includes('/js/motion.js')) return; // never answered: the module import hangs
    const block = (BLOCK_MOTION && u.includes('/js/motion.js')) || (BLOCK_FONTS && u.includes('/fonts/')) || (BLOCK_DATA && u.includes('/data/scenarios.json'));
    cdp(block ? 'Fetch.failRequest' : 'Fetch.continueRequest', block ? { requestId: p.requestId, errorReason: 'BlockedByClient' } : { requestId: p.requestId }).catch(() => {});
  }
});
blockedUrls.push('/_vercel/insights/script.js'); // Vercel Web Analytics: same-origin on the host, 404 on the local server; the one path allowed to fail here
if (BLOCK_MOTION) blockedUrls.push('motion.js');
if (BLOCK_FONTS) blockedUrls.push('/fonts/');
if (BLOCK_DATA) blockedUrls.push('scenarios.json');
await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Network.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
if (PRM) await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
if (THROTTLE > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
if (BLOCK_MOTION || BLOCK_FONTS || BLOCK_DATA || HANG_MOTION) await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

const [dy, dm, dd] = DATE.split('-').map(Number);
const probe = `
(() => {
  window.__sowNow = ${new Date(dy, dm - 1, dd, 12).getTime()};
  ${STUB === 'remove' ? 'Element.prototype.animate = undefined;' : ''}
  ${STUB === 'noop' ? 'Element.prototype.animate = function () { return undefined; };' : ''}
  ${BREAK_BOOT ? "const sa = Element.prototype.setAttribute; Element.prototype.setAttribute = function (k, v) { if (this.id === 'motionBtn' && k === 'aria-pressed') throw new Error('injected boot failure'); return sa.call(this, k, v); };" : ''}
  ${BLOCK_STORAGE ? "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });" : ''}
  ${HISTORY && !BLOCK_STORAGE ? `try { if (!localStorage.getItem('sow.v1')) { const e = (verdict, callPts, catchPts, picks, puzzle, arch) => ({ verdict, score: callPts + catchPts, callPts, catchPts, picks, puzzle, arch, ts: 1 });
    localStorage.setItem('sow.v1', JSON.stringify({ v: 1, seenStrip: false, prefs: { motion: 'auto', sound: 'off' }, days: { '-6': e('kill', 35, 30, ['novelty'], 1, true), '-5': e('ship', 70, 0, ['clean'], 2, true), '-3': e('wait', 18, 15, ['peeking', 'under'], 4, true), '0': e('wait', 70, 30, ['peeking'], 7, false), '1': e('ship', 0, 0, ['srm'], 8, false) } })); } } catch (e) { /* storage unavailable */ }` : ''}
  window.__tl = []; window.__frames = []; window.__csp = []; window.__flashes = 0; window.__lastInput = 0; window.__inputs = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI), true);
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, (e) => { window.__lastInput = performance.now(); window.__inputs.push(window.__lastInput); }, true));
  document.addEventListener('sow:transition', (e) => { window.__tl.push(Object.assign({}, e.detail, { t: performance.now(), input: window.__lastInput, flashes: window.__flashes })); window.__flashes = 0; });
  let last = 0; const loop = (t) => { if (last) window.__frames.push([t, t - last]); last = t; if (window.__frames.length < 40000) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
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
const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); };
let shotN = 0;
const shotDir = SHOTS ? join(SHOTS, TAG) : '';
if (shotDir) mkdirSync(shotDir, { recursive: true });
async function state(name, wantShot = true) {
  reached.push(name);
  const m = await ev(`(() => { const de = document.documentElement; let min = 99, who = ''; document.querySelectorAll('.stage *, .bar *').forEach((e) => { if (e.closest('svg') || e.closest('[hidden]') || e.offsetParent === null || !e.childNodes.length) return; if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return; if (getComputedStyle(e).position === 'absolute' && e.className && String(e.className).includes('sr')) return; const s = parseFloat(getComputedStyle(e).fontSize); if (s < min) { min = s; who = e.tagName + '.' + e.className; } }); return { sw: de.scrollWidth, iw: window.innerWidth, body: parseFloat(getComputedStyle(document.body).fontSize), app: parseFloat(getComputedStyle(document.getElementById('app')).fontSize), minFont: min, who, screen: document.getElementById('app').dataset.screen, motion: document.getElementById('app').dataset.motion, h: Math.max(de.scrollHeight, document.body.scrollHeight) }; })()`);
  check(`${name}: no horizontal scroll`, m.sw <= m.iw, `scrollWidth ${m.sw} vs ${m.iw}`);
  check(`${name}: text 16px or more (HTML text; the chart is checked below)`, m.minFont >= 16, `min ${m.minFont}px (${m.who})`);
  // chart text is SVG: its rendered size is the CSS font size (SVG units) times the scale of the SVG on screen
  const ch = await ev(`(() => { let min = 99; document.querySelectorAll('.stage svg.chart text').forEach((t) => { const sv = t.ownerSVGElement; if (!sv || sv.getBoundingClientRect().width < 1) return; const c = t.getScreenCTM(); const s = parseFloat(getComputedStyle(t).fontSize) * (c ? Math.hypot(c.a, c.b) : 1); if (s < min) min = s; }); return min; })()`);
  if (ch < 99) check(`${name}: chart text 12px or more rendered`, ch >= 12, `min ${ch.toFixed(2)}px`);
  const axt = await ev(`(() => { const t = [...document.querySelectorAll('.stage svg.chart')].filter((s) => s.getBoundingClientRect().width > 1); return t.length ? t.map((s) => [...s.querySelectorAll('text')].map((x) => x.textContent)).map((a) => a.includes('Day of test') && a.includes('Lift vs control')) : null; })()`);
  if (axt) check(`${name}: chart has both axis titles (Day of test, Lift vs control)`, axt.every(Boolean), JSON.stringify(axt));
  const au = await ev(AUDIT_SRC);
  if (au.calls.length) LAYOUT.calls = au.calls;
  for (const k of ['overlap', 'clip', 'outside']) {
    LAYOUT[k] += au[k].length;
    if (k === 'overlap') LAYOUT.viaGuide += au[k].filter((s) => s.includes('.guide')).length;
    check(`${name}: layout ${k} (${W}x${H} ${MODE})`, au[k].length === 0, au[k].slice(0, 6).join(' || ') + (au[k].length > 6 ? ` (+${au[k].length - 6} more)` : ''));
  }
  // SANITY (no bar): balance of the two result columns, shorter over taller (1 is equal). The empty left column at 1920 was a Droideka M3b finding.
  const bal = await ev("(() => { const s = document.getElementById('s-reveal'); if (!s || s.hidden) return null; const c = [...s.querySelectorAll('.rv-cols > div')].map((d) => d.getBoundingClientRect().height); return c.length === 2 ? +(Math.min(...c) / Math.max(...c)).toFixed(2) : null; })()");
  if (bal !== null) LAYOUT.balance = bal;
  if (shotDir && wantShot) {
    const shot =await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: Math.min(Math.max(m.h, H), 4000), scale: 1 } });
    writeFileSync(join(shotDir, String(++shotN).padStart(2, '0') + '-' + name + '.png'), Buffer.from(shot.data, 'base64'));
  }
  return m;
}

// transitions, frames and CSP reports are read from the page before a reload and at the end
const allRows = [], allCsp = [];
const BUD = { entrance: 600, shatter: 800 };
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
  const out = { overlap: [], clip: [], outside: [], calls: [] };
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
  // "All three calls": each call is one group box holding its own bar; groups apart, and farther apart than the inside of a group
  const grp = Array.prototype.slice.call(document.querySelectorAll('#allCalls .arow')).filter(shown);
  grp.forEach((g, i) => {
    const r = g.getBoundingClientRect(), m = g.querySelector('.meter'), mr = m && m.getBoundingClientRect();
    if (!m || mr.top < r.top - 1 || mr.bottom > r.bottom + 1) add('overlap', 'All three calls: the bar is not inside its own group ' + nm(g));
    const nx = grp[i + 1];
    if (nx && mr) {
      // inside = from the bottom of the group's first line (its tallest item, the flag may wrap on a phone) to the top of its bar.
      // (First version measured from the name's own bottom, which counts the centring slack of a taller row: changed after matrix run 1, logged.)
      const nr = nx.getBoundingClientRect(), lb = Math.max.apply(null, Array.prototype.slice.call(g.children).filter((c) => c !== m && getComputedStyle(c).display !== 'none').map((c) => c.getBoundingClientRect().bottom));
      const inside = Math.max(0, mr.top - lb), between = nr.top - r.bottom;
      const nmEl = g.querySelector('.nm'); // diagnostic only: the first (stricter) measure, from the name's own bottom, printed next to the one that is checked
      out.calls.push({ group: i + 1, inside: +inside.toFixed(1), insideFromName: nmEl ? +Math.max(0, mr.top - nmEl.getBoundingClientRect().bottom).toFixed(1) : null, between: +between.toFixed(1) });
      if (between < 8 || between < inside * 1.5) add('overlap', 'All three calls: group ' + (i + 1) + ' and ' + (i + 2) + ' are ' + between.toFixed(0) + ' px apart, inside a group ' + inside.toFixed(0) + ' px');
    }
  });
  // chart labels (SVG text is not in the units above). Every chart text is checked against: every other chart text, the end-point dot, the line,
  // the grey band (95 percent interval), the baseline and the axes, and must lie inside the SVG viewBox; the "today" text must lie inside its box.
  // SENSITIVITY, stated plainly: a text box is the 20 percent top and bottom trimmed client box (glyphs, not line slack) grown by CLEAR (3 rendered px),
  // so a label that only comes within 3 px of a line or another label is flagged. The line, band and dot are tested by sampled points (2 px grid) through
  // isPointInStroke and isPointInFill on the real geometry (stroke width included); straight lines (baseline, axes) by their client box grown by half the stroke.
  // Texts closer than 3 px to each other count as touching. Heuristic: a finding can be a false positive, none is silenced.
  const cg = document.querySelector('#app svg.chart');
  if (cg && shown(cg.parentElement)) {
    const CLEAR = 3;
    const ct = Array.prototype.slice.call(cg.querySelectorAll('text')).map((e) => ({ e, r: e.getBoundingClientRect() }));
    const gb = (r) => ({ l: r.left - CLEAR, r: r.right + CLEAR, t: r.top + r.height * 0.2 - CLEAR, b: r.bottom - r.height * 0.2 + CLEAR });
    const over = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
    const name = (a) => 'chart text "' + a.e.textContent + '"';
    ct.forEach((a, i) => {
      ct.slice(i + 1).forEach((b) => { if (over(gb(a.r), gb(b.r))) add('overlap', name(a) + '  X  ' + name(b)); });
      const tb = gb(a.r);
      Array.prototype.slice.call(cg.querySelectorAll('circle, line, polyline, polygon')).forEach((s) => {
        const tag = s.tagName.toLowerCase(), m = s.getScreenCTM(), what = tag === 'circle' ? 'end-point dot' : tag === 'polygon' ? 'grey band' : tag === 'polyline' ? 'line' : (s.getAttribute('class') || 'axis line');
        if (!m) return;
        if (tag === 'line' || tag === 'circle') {
          const lr = s.getBoundingClientRect(), sw = (parseFloat(getComputedStyle(s).strokeWidth) || 1) * m.a / 2;
          if (over(tb, { l: lr.left - sw, r: lr.right + sw, t: lr.top - sw, b: lr.bottom + sw })) add('overlap', name(a) + '  X  chart ' + what);
          return;
        }
        const inv = m.inverse();
        for (let x = tb.l; x <= tb.r; x += 2) for (let y = tb.t; y <= tb.b; y += 2) {
          const p = new DOMPoint(x, y).matrixTransform(inv);
          if (s.isPointInStroke(p) || s.isPointInFill(p)) { add('overlap', name(a) + '  X  chart ' + what); return; }
        }
      });
    });
    const vb = cg.viewBox.baseVal, m0 = cg.getScreenCTM();
    if (m0) ct.forEach((a) => {
      // glyph box (top and bottom 20 percent of the line box trimmed: digits have no descender, so the slack is not ink)
      const top = a.r.top + a.r.height * 0.2, bot = a.r.bottom - a.r.height * 0.2;
      if (a.r.left < m0.e - 0.5 || top < m0.f - 0.5 || a.r.right > m0.e + vb.width * m0.a + 0.5 || bot > m0.f + vb.height * m0.d + 0.5) add('clip', name(a) + '  outside the chart SVG box');
    });
    const td = cg.querySelector('text.td'), tdb = cg.querySelector('rect.tdb');
    if (td && tdb) { const a = td.getBoundingClientRect(), b = tdb.getBoundingClientRect(); if (a.left < b.left || a.right > b.right || a.top < b.top - 0.5 || a.bottom > b.bottom + 0.5) add('clip', name({ e: td }) + '  outside its label box'); }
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
  } else if (DATE > dayIso(30) && !BLOCK_DATA) {
    // after day 30 the pool is used up: Play says so (never a wrapped repeat), the archive still lists and plays all 37
    check('after day 30 the game boots to Home', first === 'home', first);
    await state('home-later');
    let n = await tlen(); await key('Enter'); await waitTl(n); await state('err-later');
    check('after day 30 Play shows the no-puzzle-today screen', (await ev("document.getElementById('errTitle').textContent")) === 'No puzzle today', await ev("document.getElementById('errTitle').textContent"));
    n = await tlen(); await click('#errBtn'); await waitTl(n);
    n = await tlen(); await click('[data-go="arch"]'); await waitTl(n); await state('archive-later');
    const cells = await ev("document.querySelectorAll('[data-day]').length");
    check('after day 30 the archive lists all 37 published days', cells === 37, String(cells));
    check('after day 30 the archive highlights no day and the detail says no puzzle today', await ev("document.querySelectorAll('[data-day][aria-pressed=true]').length === 0 && document.getElementById('dtl').textContent.includes('No puzzle today')"), await ev("document.querySelectorAll('[data-day][aria-pressed=true]').length + ' pressed, ' + document.getElementById('dtl').textContent.slice(0, 60)"));
  } else if (BLOCK_DATA) {
    check('failed data load shows the error screen', first === 'err' && (await ev("document.getElementById('errTitle').textContent")).startsWith('Could not load'), first);
    await state('err-load');
  } else {
    // mode: the player's explicit choice is set through the in-game toggle (U4); with --prm the OS default is Calm
    const cur = await ev("document.getElementById('app').dataset.motion");
    check('Play today has default focus', (await ev('document.activeElement && document.activeElement.id')) === 'menuPlay', '');
    if (PRM) check('reduced motion: Calm is the default', cur === 'calm', cur);
    if (!PRM && cur !== MODE) { const n = await tlen(); await click('#motionBtn'); await sleep(100); check('toggle switches mode at once', (await ev("document.getElementById('app').dataset.motion")) === MODE, ''); void n; }
    await ev("document.getElementById('menuPlay').focus()");
    await state('home');
    // home -> dash by keyboard (default focus, one Enter)
    let n = await tlen(); await key('Enter'); let r = await waitTl(n); await state('dash');
    // dash -> call
    n = await tlen(); await click('[data-go="call"]'); r = await waitTl(n); await state('call');
    await click('[data-call="ship"]'); await sleep(200); await state('call-selected');
    await click('[data-call="wait"]'); await sleep(200);
    check('lock button enabled after a pick', (await ev("!document.getElementById('lockCall').disabled")), '');
    // lock by pressing the same slab again
    n = await tlen(); await click('[data-call="wait"]'); r = await waitTl(n); await state('catch');
    await click('[data-trap="peeking"]'); await sleep(80); await click('[data-trap="under"]'); await sleep(200); await state('catch-two-picked');
    await click('[data-trap="srm"]'); await sleep(150);
    check('third pick replaces the first (max 2)', (await ev("[...document.querySelectorAll('[data-trap][aria-pressed=true]')].map((b) => b.dataset.trap).join()")) === 'under,srm', '');
    await click('[data-trap="clean"]'); await sleep(100);
    check('clean is exclusive', (await ev("[...document.querySelectorAll('[data-trap][aria-pressed=true]')].map((b) => b.dataset.trap).join()")) === 'clean', '');
    await click('[data-trap="peeking"]'); await sleep(100);
    // lock catch -> reveal (E2), then test skip: click during the transition, then a second click inside the 300 ms window must be ignored
    n = await tlen(); await click('#lockCatch');
    if (MODE === 'full' && !BLOCK_MOTION && !STUB) {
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
    check('share text under 100 characters, no verdict word', await ev("(() => { const t = document.getElementById('shareTxt').textContent.replace(/https?:[^ ]*/, ''); return t.length < 100 && !/ship|wait|kill|peeking|under|srm|novelty/i.test(t.replace(/Ship or Wait/i, '')); })()"), await ev("document.getElementById('shareTxt').textContent.replace(/\\n/g, ' | ')"));
    // share -> archive -> play an earlier day -> dash (archive banner)
    n = await tlen(); await click('[data-go="arch"]'); r = await waitTl(n); await state('archive');
    const tiles = await ev("[...document.querySelectorAll('[data-day]')].map((b) => b.dataset.day + ':' + b.className.includes('un')).join()");
    const dayNow = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(LY, LM - 1, LD)) / 86400000);
    check('archive offers every published day from -6 to today (backlog included)', tiles.split(',').length === Math.min(dayNow, 30) + 7 && tiles.startsWith('-6:'), tiles);
    check('archive shows the played days with a score and the others as open', HISTORY ? (await ev("[...document.querySelectorAll('[data-day]')].filter((b) => !b.className.includes('un')).length")) >= 5 : true, '');
    await click('.day.un'); await sleep(200); await state('archive-detail');
    n = await tlen(); await click('[data-play]'); r = await waitTl(n); await state('archive-dash');
    check('archive play shows the streak banner', await ev("[...document.querySelectorAll('[data-banner]')].some((b) => !b.hidden && b.offsetParent !== null)"), '');
    n = await tlen(); await click('[data-go="call"]'); r = await waitTl(n);
    await click('[data-call="kill"]'); await sleep(100); n = await tlen(); await click('#lockCall'); r = await waitTl(n);
    await click('[data-trap="novelty"]'); await sleep(100); n = await tlen(); await click('#lockCatch'); r = await waitTl(n); await sleep(500); await state('archive-reveal');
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

// ---- results ----
await harvest();
const rows = allRows, cspv = allCsp;
rows.forEach((r) => { check(`transition ${r.edge} (${r.used}) within ${r.budget} ms`, r.ok, r.ms + ' ms'); check(`transition ${r.edge}: at most one flash`, r.flashes <= 1, String(r.flashes)); if (MODE === 'calm' || PRM) check(`transition ${r.edge}: no flash in Calm`, r.flashes === 0, String(r.flashes)); });
if (BLOCK_STORAGE === false && DATE >= dayIso(0)) { /* storage is exercised by the reload check above */ }
check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' || '));
check('no CSP violations', cspv.length === 0, cspv.slice(0, 4).join(' || '));
check('no request to a foreign origin', foreign.length === 0, foreign.slice(0, 4).join(' '));
if (fatal) check('run completed', false, String(fatal.message || fatal));
const failed = checks.filter((c) => !c.ok);
const summary = { tag: TAG, size: `${W}x${H}`, mode: MODE, flags: { prm: PRM, blockMotion: BLOCK_MOTION, stub: STUB, blockFonts: BLOCK_FONTS, blockStorage: BLOCK_STORAGE, throttle: THROTTLE, hangMotion: HANG_MOTION, breakBoot: BREAK_BOOT }, layout: LAYOUT, states: reached.length, transitions: rows.length, checks: checks.length, failed: failed.length, expectedBlockedErrors: expected.length };
console.log(JSON.stringify(summary));
rows.forEach((r) => console.log(`  ${r.edge.padEnd(14)} ${r.used.padEnd(8)} ${String(r.ms).padStart(4)} ms (budget ${r.budget}) in->settled ${r.inputToSettled} ms flashes ${r.flashes} frame med/worst ${r.medFrame}/${r.worstFrame}${r.skipped ? ' SKIPPED' : ''}${r.fallback ? ' fallback:' + r.fallback : ''}`));
failed.forEach((c) => console.log('  FAIL: ' + c.name + ' :: ' + c.detail));
if (shotDir) writeFileSync(join(shotDir, 'result.json'), JSON.stringify({ summary, rows, checks, consoleErrors, expected, csp: cspv, foreign }, null, 1));
try { await cdp('Browser.close'); } catch (e) { /* closing */ }
ws.close(); chrome.kill(); if (server) server.close();
process.exit(failed.length ? 1 : 0);
