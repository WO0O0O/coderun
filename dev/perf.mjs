// Transition profiler (dev only, no dependencies). Plays the guest flow through real input in Chrome over the DevTools protocol, with a
// Chrome trace running, and reports for every screen transition: frame cadence (rAF deltas, long animation frames, Chrome's own presented/dropped
// frame verdicts from the PipelineReporter trace events), main-thread self time split (script, style, layout, paint, composite), the largest
// paint areas, layer count, and whether the animations were composited.
// Usage: node dev/perf.mjs [--w=1470] [--h=956] [--throttle=1] [--headed] [--dist] [--gate] [--json=FILE] [--url=http://...] [--repeat=1]
// --gate also runs the result-splash gate (dev/splash-probe.mjs --suite: desktop 1x and 4x, phone 4x, Lite at 6x; skip with --no-splash).
// --gate: exit 1 if, at throttle 1, any transition has a long frame over 50 ms or misses its time budget (450 ms; entrance 600 ms).
// The first (entrance) transition is read from the page clock only; the trace starts after it.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './serve.mjs';
import { buildDist } from '../tools/make-dist.mjs';
import { dayIso } from './launch-days.mjs';
import { DAYS } from './cases-source.mjs';

const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a === undefined ? d : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true; };
const W = Number(arg('w', 1470)), H = Number(arg('h', 956)), THROTTLE = Number(arg('throttle', 1)), HEADED = !!arg('headed', false), GATE = !!arg('gate', false), REPEAT = Number(arg('repeat', 1));
const DATE = dayIso(2);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIST_DIR = arg('dist', false) ? mkdtempSync(join(tmpdir(), 'quipu-dist-perf-')) : '';
if (DIST_DIR) buildDist(join(import.meta.dirname, '..'), DIST_DIR, { allowPlaceholder: true });
const server = arg('url', '') ? null : await startServer(0, '127.0.0.1', DIST_DIR || undefined);
const BASE = arg('url', '') || 'http://127.0.0.1:' + server.address().port + '/';

const profile = mkdtempSync(join(tmpdir(), 'quipu-perf-chrome-'));
const flags = ['--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
if (!HEADED) flags.unshift('--headless=new', '--use-angle=metal'); else flags.push('--window-size=' + W + ',' + (H + 120));
const chrome = spawn(CHROME, [...flags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => { let b = ''; const t = setTimeout(() => rej(new Error('chrome did not start')), 15000); chrome.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/[^\s]+/); if (m) { clearTimeout(t); res(m[0]); } }); });
const ws = new WebSocket(wsUrl);
await new Promise((r) => { ws.onopen = r; });
let nid = 0; const pending = new Map(); const listeners = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(p.method + ': ' + d.error.message)) : p.res(d.result); } else if (d.method) listeners.forEach((l) => l(d)); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++nid; pending.set(id, { res, rej, method }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const cdp = (m, p) => send(m, p, sessionId);
const bcdp = (m, p) => send(m, p);

const ev = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
const center = (sel) => ev('(() => { const e = [...document.querySelectorAll(' + JSON.stringify(sel) + ')].find((x) => x.offsetParent !== null && !x.disabled); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()');
const mouse = async (x, y) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
const click = async (sel) => { const c = await center(sel); if (!c) throw new Error('no clickable ' + sel); await mouse(c.x, c.y); };
const key = async (k) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 0, text: k === 'Enter' ? '\r' : undefined }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Enter' ? 13 : 0 }); };
const tlen = () => ev('window.__tl.length');
async function step(label, act) { const n = await tlen(); await sleep(THROTTLE > 1 ? 700 : 100); await act(); let t0 = Date.now(), again = false; while (Date.now() - t0 < 8000) { if ((await tlen()) > n) { await sleep(450); return; } if (!again && Date.now() - t0 > 2500) { again = true; await act(); } await sleep(15); } throw new Error('no transition for ' + label + ' (screen ' + (await ev("document.getElementById('app').dataset.screen")) + ', seen ' + (await ev("window.__tl.map((x) => x.from + '>' + x.to).join(' ')")) + ')'); }

// ---- trace and layer collectors ----
const events = []; let traceDone;
listeners.push((d) => {
  if (d.sessionId) return;
  if (d.method === 'Tracing.dataCollected') events.push(...d.params.value);
  if (d.method === 'Tracing.tracingComplete') traceDone();
});
const layerSnaps = [];
listeners.push((d) => {
  if (d.sessionId !== sessionId || d.method !== 'LayerTree.layerTreeDidChange' || !d.params.layers) return;
  layerSnaps.push({ t: Date.now(), n: d.params.layers.length, px: d.params.layers.reduce((s, l) => s + l.width * l.height, 0) });
});
await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('DOM.enable'); await cdp('LayerTree.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
if (THROTTLE > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
const [dy, dm, dd] = DATE.split('-').map(Number);
const PROBE = `(() => {
  window.__quipuNow = ${new Date(dy, dm - 1, dd, 12).getTime()};
  window.__tl = []; window.__frames = []; window.__loaf = []; window.__res = []; let k = 0;
  performance.mark('in:0'); window.__lastIn = performance.now();
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => { window.__lastIn = performance.now(); performance.mark('in:' + (++k)); }, true));
  document.addEventListener('quipu:transition', (e) => { const m = performance.mark('out:' + window.__tl.length); window.__tl.push(Object.assign({}, e.detail, { t: m.startTime, inT: window.__lastIn, id: window.__tl.length })); }, false);
  let last = 0; const loop = (t) => { if (last) window.__frames.push([t, t - last]); last = t; if (window.__frames.length < 60000) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__loaf.push({ s: e.startTime, d: e.duration, b: e.blockingDuration, sc: (e.scripts || []).map((x) => x.sourceFunctionName + '@' + (x.sourceURL || '').split('/').pop() + ':' + Math.round(x.duration)).slice(0, 3) }))).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) { /* older Chrome */ }
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__res.push({ n: e.name.split('/').pop(), s: e.startTime, e: e.responseEnd }))).observe({ type: 'resource', buffered: true }); } catch (e) { /* none */ }
})();`;
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });

const info = await bcdp('SystemInfo.getInfo').catch(() => null);
const gpu = info && info.gpu && info.gpu.devices && info.gpu.devices[0] ? info.gpu.devices[0].deviceString : 'unknown';
const feat = info && info.gpu && info.gpu.featureStatus ? { compositing: info.gpu.featureStatus.gpu_compositing, raster: info.gpu.featureStatus.gpu_rasterization } : {};

await cdp('Page.navigate', { url: BASE });
const tw = Date.now(); while (Date.now() - tw < 10000 && !(await ev('window.__tl && window.__tl.length > 0').catch(() => false))) await sleep(25);
await sleep(1200);

// Ambient idle probe (home, settled): rAF deltas over 3 s with no input, then 2 s with the mouse moving (pointer parallax). Gate: median <= 17.5 ms, no frame over 50 ms.
const medianOf = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
async function probe(ms, move) {
  const n0 = await ev('window.__frames.length');
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (move) { const k = (Date.now() - t0) / 400; await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(W / 2 + Math.sin(k) * W * 0.4), y: Math.round(H / 2 + Math.cos(k * 1.3) * H * 0.3) }); }
    await sleep(move ? 16 : 100);
  }
  const d = (await ev('window.__frames.slice(' + n0 + ')')).map((f) => f[1]);
  return { frames: d.length, med: +medianOf(d).toFixed(1), worst: +Math.max(0, ...d).toFixed(1), over50: d.filter((x) => x > 50).length };
}
const idle = await probe(3000, false), idleMove = await probe(2000, true);
console.log('ambient idle 3 s: ' + JSON.stringify(idle) + ' | mouse moving 2 s: ' + JSON.stringify(idleMove));
const idleBad = [idle, idleMove].some((r) => r.med > 17.5 || r.over50 > 0);
await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

const CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink', 'blink.user_timing', 'cc', 'benchmark', 'viz', 'gpu', 'latencyInfo'].join(',');
await bcdp('Tracing.start', { categories: CATS, transferMode: 'ReportEvents' });
await sleep(300);
const pick = DAYS.find((d) => d.day === 2);
const script = pick.cases.map((c) => ({ kind: c.kind, text: c.kind === 'write' ? c.reference : String(c.answer) }));
async function playCases() {
  for (let i = 0; i < script.length; i++) {
    await ev("new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if ((document.getElementById('app').dataset.screen === 'call' && !document.getElementById('pzSubmit').disabled) || Date.now() - t0 > 6000) { clearInterval(iv); res(); } }, 30); })");
    await sleep(500);
    const id = script[i].kind === 'write' ? 'pzEditor' : 'pzAnswer';
    await ev("(() => { const e = document.getElementById('" + id + "'); e.focus(); e.value = ''; })()");
    await cdp('Input.insertText', { text: script[i].text });
    if (i < script.length - 1) { await click('#pzSubmit'); await sleep(1100); } else await step('call>reveal', () => click('#pzSubmit'));
  }
}
for (let rep = 0; rep < REPEAT; rep++) {
  await step('home>dash', () => key('Enter'));
  await step('dash>call', () => click('[data-go="call"]'));
  await playCases();
  await sleep(900); // the reveal score count-up and the 300 ms input ignore window
  await step('reveal>share',() => click('[data-go="share"]'));
  await step('share>arch', () => click('[data-go="arch"]'));
  await click('.day.un'); await sleep(200);
  await step('arch>dash', () => click('[data-play]'));
  await step('dash>home', () => click('#homeBtn'));
  await step('home>arch', () => click('[data-go="arch"]'));
  await step('arch>home', () => click('#homeBtn'));
  await step('home>how', () => click('[data-go="how"]'));
  await step('how>home', () => click('[data-go="home"]'));
  if (rep < REPEAT - 1) await sleep(300);
}
const done = new Promise((r) => { traceDone = r; });
await bcdp('Tracing.end'); await done;

// ---- analyse ----
const tl = await ev('window.__tl'), frames = await ev('window.__frames'), loaf = await ev('window.__loaf'), res = await ev('window.__res');
const marks = new Map(); let pid = 0, mainTid = 0;
for (const e of events) if (typeof e.name === 'string' && /^(out|in):\d+$/.test(e.name) && String(e.cat).includes('user_timing')) { marks.set(e.name, e.ts); if (e.name.startsWith('out:')) { pid = e.pid; mainTid = e.tid; } }
const first = tl.find((r) => marks.has('out:' + r.id));
const off = marks.get('out:' + first.id) - first.t * 1000; // trace microseconds = page ms * 1000 + off
const cls = (n) => /^(FunctionCall|EvaluateScript|v8\.run|V8\.|EventDispatch|TimerFire|FireAnimationFrame|HitTest|RunMicrotasks|v8\.callFunction|ProfileCall|FireIdleCallback|ParseHTML|XHRReadyStateChange|MinorGC|MajorGC)/.test(n) ? 'script'
  : /^(UpdateLayoutTree|RecalculateStyles|ScheduleStyleRecalculation|InvalidateLayout)$/.test(n) ? 'style'
  : /^(Layout|IntersectionObserverController::computeIntersections|UpdateLayer)$/.test(n) ? 'layout'
  : /^(PrePaint|Paint|Layerize|PaintImage|Decode Image|Rasterize|RasterTask|ImageDecodeTask)$/.test(n) ? 'paint'
  : /^(Commit|CompositeLayers|UpdateLayerTree|ApplyViewportChanges|ActivateLayerTree|BeginMainThreadFrame|Animation::Update|HandleInputEvent)$/.test(n) ? 'composite' : 'other';
const mainEvs = events.filter((e) => e.pid === pid && e.tid === mainTid && e.ph === 'X').sort((a, b) => a.ts - b.ts || b.dur - a.dur);
const selfOf = new Map(); const stack = [];
for (const e of mainEvs) { while (stack.length && stack[stack.length - 1].ts + stack[stack.length - 1].dur <= e.ts) stack.pop(); if (stack.length) { const p = stack[stack.length - 1]; selfOf.set(p, (selfOf.has(p) ? selfOf.get(p) : p.dur) - e.dur); } stack.push(e); }
const self = (e) => Math.max(0, selfOf.has(e) ? selfOf.get(e) : e.dur);
const pipe = events.filter((e) => e.name === 'PipelineReporter' && e.ph === 'e' && e.args && e.args.data && e.args.data.frame_reporter);
const anims = events.filter((e) => e.name === 'Animation' && e.ph === 'b' && e.args && e.args.data);
const rows = [];
for (const r of tl) {
  if (!marks.has('out:' + r.id)) continue; // the entrance happened before the trace started
  const a = r.t - r.ms, b = r.t + 100, ua = a * 1000 + off, ub = b * 1000 + off;
  const fr = frames.filter(([t]) => t >= a && t <= b).map((f) => f[1]);
  const lf = loaf.filter((x) => x.s + x.d >= a && x.s <= b);
  const split = { script: 0, style: 0, layout: 0, paint: 0, composite: 0, other: 0 };
  for (const e of mainEvs) if (e.ts >= ua && e.ts <= ub && !/RunTask/.test(e.name)) split[cls(e.name)] += self(e) / 1000;
  const paints = events.filter((e) => e.name === 'Paint' && e.pid === pid && e.ts >= ua && e.ts <= ub && e.args && e.args.data && e.args.data.clip).map((e) => { const c = e.args.data.clip; return { area: Math.round(Math.abs((c[2] - c[0]) * (c[5] - c[1]))), nodeId: e.args.data.nodeId }; }).sort((x, y) => y.area - x.area);
  const pr = pipe.filter((e) => e.ts >= ua && e.ts <= ub);
  const st = (s) => pr.filter((e) => e.args.data.frame_reporter.state === s).length;
  const an = anims.filter((e) => e.ts >= ua && e.ts <= ub);
  const sorted = fr.slice().sort((x, y) => x - y);
  rows.push({ id: r.id, edge: (r.from || '-') + '>' + r.to, used: r.used, ms: r.ms, budget: r.from === r.to ? 600 : 450, skipped: r.skipped,
    frames: fr.length, med: +(sorted[fr.length >> 1] || 0).toFixed(1), worst: +Math.max(0, ...fr).toFixed(1), over20: fr.filter((x) => x > 20).length, over33: fr.filter((x) => x > 33.5).length, over50: fr.filter((x) => x > 50).length,
    loaf: lf.length, loafMax: +Math.max(0, ...lf.map((x) => x.d)).toFixed(0), loafScripts: lf.flatMap((x) => x.sc).slice(0, 2).join(' | '),
    presented: st('STATE_PRESENTED_ALL') + st('STATE_PRESENTED_PARTIAL'), dropped: st('STATE_DROPPED'),
    main: Object.fromEntries(Object.entries(split).map(([k, v]) => [k, +v.toFixed(1)])),
    paintN: paints.length, paintTop: paints.slice(0, 3), anims: an.length, animsFailed: an.filter((e) => e.args.data.compositeFailed).length });
}
for (const r of rows) for (const p of r.paintTop) { if (!p.nodeId) continue; try { const d = await cdp('DOM.describeNode', { backendNodeId: p.nodeId }); const at = d.node.attributes || []; p.node = d.node.nodeName.toLowerCase() + (at.indexOf('id') >= 0 ? '#' + at[at.indexOf('id') + 1] : '') + (at.indexOf('class') >= 0 ? '.' + at[at.indexOf('class') + 1].split(' ')[0] : ''); } catch (e) { p.node = '(gone)'; } }
const layerMax = layerSnaps.reduce((m, s) => (s.n > m.n ? s : m), { n: 0, px: 0 });
const lateRes = res.filter((x) => /\.(woff2|wasm)$|sql|puzzles/.test(x.n) && tl.some((r) => x.e >= r.t - r.ms && x.s <= r.t)).map((x) => x.n);
const summary = { W, H, THROTTLE, headed: HEADED, gpu: Object.assign({ dev: gpu }, feat), layers: { maxCount: layerMax.n, maxMPixels: +(layerMax.px / 1e6).toFixed(1) }, resourcesDuringTransition: lateRes, entrance: tl[0] ? { ms: tl[0].ms, used: tl[0].used } : null, rows };
if (arg('json', '')) writeFileSync(arg('json', ''), JSON.stringify(summary, null, 1));
console.log('gpu ' + gpu + ' ' + JSON.stringify(feat) + ' | ' + W + 'x' + H + ' throttle ' + THROTTLE + 'x | layers max ' + layerMax.n + ' (' + (layerMax.px / 1e6).toFixed(1) + ' Mpx) | resources during a transition: ' + (lateRes.join(',') || 'none') + ' | entrance ' + JSON.stringify(summary.entrance));
console.log('edge'.padEnd(14) + 'kind'.padEnd(9) + 'ms/bud  fr  med worst >20 >33 >50 loafN/max pres/drop  script style layout paint comp other | paints, top areas (Mpx) | anims(composite failed)');
const p = (v, n) => String(v).padStart(n);
for (const r of rows) console.log(r.edge.padEnd(14) + r.used.padEnd(9) + p(r.ms, 3) + '/' + r.budget + ' ' + p(r.frames, 3) + p(r.med, 6) + p(r.worst, 6) + p(r.over20, 4) + p(r.over33, 4) + p(r.over50, 4) + p(r.loaf, 4) + '/' + p(r.loafMax, 3) + p(r.presented, 5) + '/' + String(r.dropped).padEnd(3) + ['script', 'style', 'layout', 'paint', 'composite', 'other'].map((k) => p(r.main[k], 7)).join('') + ' | ' + r.paintN + 'p ' + r.paintTop.slice(0, 2).map((q) => (q.area / 1e6).toFixed(2) + ' ' + (q.node || '')).join('; ') + ' | ' + r.anims + '(' + r.animsFailed + ')');
const bad = rows.filter((r) => !r.skipped && (r.over50 > 0 || r.loafMax > 50 || r.ms > r.budget));
console.log(bad.length ? 'GATE FAIL: ' + bad.map((r) => r.edge + ' (worst ' + r.worst + ' ms, loaf ' + r.loafMax + ', ' + r.ms + '/' + r.budget + ')').join('; ') : 'GATE PASS: no long frame over 50 ms, every transition inside its budget');
try { await bcdp('Browser.close'); } catch (e) { /* closed */ }
chrome.kill(); if (server) server.close();
if (idleBad) console.log('GATE FAIL: ambient idle ' + JSON.stringify([idle, idleMove]));
let splashFail = false;
if (GATE && THROTTLE === 1 && !arg('no-splash', false)) splashFail = spawnSync(process.execPath, [join(import.meta.dirname, 'splash-probe.mjs'), '--suite'], { stdio: 'inherit' }).status !== 0;
process.exit(GATE && THROTTLE === 1 && (bad.length || idleBad || splashFail) ? 1 : 0);
