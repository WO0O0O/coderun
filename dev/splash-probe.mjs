// Result-splash probe (dev only, no dependencies). Plays case 1 to 5 of a day in real Chrome over CDP, with real mouse and key input:
//   case 1 WRITE submit, case 2 READ submit, case 3 Skip (Yes), case 4 READ submit, case 5 WRITE submit (then the result wipe).
// For each case it records the window from the input to the next case (or the result screen) plus 250 ms: rAF frame deltas, long animation frames
// with script attribution, layout shifts, main-thread style/layout/script time (Performance.getMetrics), and a per-frame sample of the splash
// (hidden flag, computed opacity of the layer and of the slab). With --shots it also runs a Page.startScreencast pass and checks the pixels.
// Usage: node dev/splash-probe.mjs [--w=1470] [--h=956] [--mobile] [--throttle=4] [--motion=full|lite|calm] [--runs=1] [--shots=DIR] [--gate] [--json=FILE] [--dist]
// --gate: exit 1 when any case breaks the splash limits (see GATE below). Timing is measured WITHOUT the screencast (it costs frame time).
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir, loadavg } from 'node:os';
import { join } from 'node:path';
import { startServer } from './serve.mjs';
import { buildDist } from '../tools/make-dist.mjs';
import { dayIso } from './launch-days.mjs';
import { DAYS } from './cases-source.mjs';
import { launch, sleep, pngDecode, signature, sigDist, sheet } from './cdp-lib.mjs';

const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a === undefined ? d : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true; };
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
// GATE: what a clean splash looks like. The splash is 680 ms (MOTION.splashIn + splashHold + splashOut); slack covers the page clock and one frame.
// Visual (screencast) limits: the frame-to-frame change of a coarse luminance grid never jumps more than stepMax while the splash plays (a splash that
// vanishes and comes back, or the old screen flashing back, is a jump of 13 or more; the fades step by 4 at most), and after the splash peaks the picture
// never returns to the pre-submit picture (distance from it stays above oldMin).
export const GATE = { loafMax: 50, frameMax1x: 34, cls: 0.001, totalMax: 780, holdMinOpacity: 0.9, stepMax: 7, oldMin: 3 };

// Pure: lum and d0 are per screencast frame (mean luminance, distance from the first frame). last: the case ends in the result wipe, which is a legitimate jump.
export function visualCheck(lum, d0, last) {
  let end = last ? lum.findIndex((l, k) => k > 0 && l > 2.5 * lum[0]) : -1;
  let win = d0.slice(0, end);
  if (last) { const pk = win.reduce((m, v, k) => (v > win[m] ? k : m), 0); let lo = pk; win.forEach((v, k) => { if (k > pk && v <= win[lo]) lo = k; }); win = win.slice(0, lo + 1); } // stop where the fade-out ends: the wipe that follows is a legitimate jump
  const steps = win.slice(1).map((v, k) => Math.abs(v - win[k]));
  const peakAt = win.reduce((m, v, k) => (v > win[m] ? k : m), 0);
  const maxStep = +Math.max(0, ...steps).toFixed(1), minAfterPeak = last ? null : +Math.min(...win.slice(peakAt)).toFixed(1);
  const mx = Math.max(0, ...win); let hi = -1, lo = -1, vanished = false; win.forEach((v, k) => { if (v >= 0.8 * mx) { if (lo > hi && hi >= 0) vanished = true; hi = k; } else if (hi >= 0 && v < 0.5 * mx) lo = k; }); // high, then low, then high again: the splash went away and came back
  return { maxStep, minAfterPeak, vanished, frames: win.length };
}

const PROBE = (now) => `(() => {
  window.__quipuNow = ${now};
  window.__frames = []; window.__loaf = []; window.__cls = []; window.__vis = []; window.__win = false;
  let last = 0; const loop = (t) => { if (last) window.__frames.push([t, t - last]); last = t; if (window.__frames.length < 60000) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  const vis = (t) => { if (window.__win) { const sp = document.getElementById('splash'), sl = document.getElementById('spSlab'); if (sp) window.__vis.push([t, sp.hidden ? 1 : 0, +getComputedStyle(sp).opacity, +getComputedStyle(sl).opacity]); } requestAnimationFrame(vis); }; requestAnimationFrame(vis);
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__loaf.push({ s: e.startTime, d: e.duration, sc: (e.scripts || []).map((x) => (x.sourceFunctionName || x.invoker || '?') + '@' + (x.sourceURL || '').split('/').pop() + ':' + Math.round(x.duration)).slice(0, 3) }))).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) { /* older Chrome */ }
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__cls.push({ s: e.startTime, v: e.value }); })).observe({ type: 'layout-shift', buffered: true }); } catch (e) { /* older Chrome */ }
})();`;

const metricsOf = async (cdp) => Object.fromEntries((await cdp('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

// One browser session. Returns the list of per-case records.
export async function probeSession({ base, w, h, mobile, throttle, motion, shots }) {
  const DATE = dayIso(2), [dy, dm, dd] = DATE.split('-').map(Number);
  const pick = DAYS.find((d) => d.day === 2);
  const script = pick.cases.map((c) => ({ kind: c.kind, text: c.kind === 'write' ? c.reference : String(c.answer) }));
  const plan = ['submit', 'submit', 'skip', 'submit', 'submit'];
  const b = await launch({ w, h, throttle, mobile, probe: PROBE(new Date(dy, dm - 1, dd, 12).getTime()) });
  const { cdp, ev, click, key } = b;
  const out = [];
  try {
    await cdp('Page.navigate', { url: base });
    const t0 = Date.now(); while (Date.now() - t0 < 10000 && !(await ev("!!document.getElementById('app') && document.getElementById('app').dataset.screen === 'home'").catch(() => false))) await sleep(25);
    if (motion) {
      await ev("(() => { const k = 'quipu.v1'; const s = JSON.parse(localStorage.getItem(k) || '{\"v\":1,\"langs\":{\"sql\":{\"days\":{}}},\"seenStrip\":false,\"prefs\":{\"motion\":\"auto\",\"sound\":\"off\"}}'); s.prefs.motion = " + JSON.stringify(motion) + "; localStorage.setItem(k, JSON.stringify(s)); })()");
      await cdp('Page.navigate', { url: base }); await sleep(300);
      const t1 = Date.now(); while (Date.now() - t1 < 10000 && !(await ev("document.getElementById('app').dataset.screen === 'home'").catch(() => false))) await sleep(25);
    }
    await sleep(throttle > 1 ? 2500 : 1500);
    const info = await ev("JSON.stringify({ mode: document.getElementById('app').dataset.motion, hc: navigator.hardwareConcurrency, mem: navigator.deviceMemory || null, coarse: matchMedia('(pointer: coarse)').matches, w: innerWidth })");
    out.info = JSON.parse(info);
    await key('Enter'); await sleep(throttle > 1 ? 1500 : 800);
    const t2 = Date.now(); while (Date.now() - t2 < 8000 && (await ev("document.getElementById('app').dataset.screen")) !== 'dash') await sleep(30);
    await click('[data-go="call"]'); await sleep(throttle > 1 ? 1500 : 800);
    for (let i = 0; i < script.length; i++) {
      await ev("new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if ((document.getElementById('app').dataset.screen === 'call' && !document.getElementById('pzSubmit').disabled) || Date.now() - t0 > 8000) { clearInterval(iv); res(); } }, 30); })");
      await sleep(throttle > 1 ? 900 : 400);
      const kind = script[i].kind, how = plan[i];
      if (how === 'submit') {
        const id = kind === 'write' ? 'pzEditor' : 'pzAnswer';
        await ev("(() => { const e = document.getElementById('" + id + "'); e.focus(); e.value = ''; })()");
        await cdp('Input.insertText', { text: script[i].text });
        if (kind === 'write') { await click('#pzRun'); await sleep(throttle > 1 ? 1500 : 600); } // show the grid first (a player usually runs before submitting)
      } else { await click('#pzSkip'); await sleep(200); }
      const frames0 = (await ev('window.__frames.length'));
      const m0 = await metricsOf(cdp);
      const frameBuf = [];
      let onFrame;
      if (shots) {
        onFrame = (d) => { if (d.sessionId === b.sessionId && d.method === 'Page.screencastFrame') { frameBuf.push(Buffer.from(d.params.data, 'base64')); cdp('Page.screencastFrameAck', { sessionId: d.params.sessionId }).catch(() => {}); } };
        b.listeners.push(onFrame);
        await cdp('Page.startScreencast', { format: 'png', maxWidth: mobile ? 195 : 490, maxHeight: mobile ? 422 : 320, everyNthFrame: 1 });
        await sleep(150);
      }
      await ev('window.__vis.length = 0; window.__win = true; window.__tIn = performance.now(); 0');
      await click(how === 'submit' ? '#pzSubmit' : '#pzSkipYes');
      const tw = Date.now(); let seen = false;
      while (Date.now() - tw < 12000) {
        const s = JSON.parse(await ev("JSON.stringify({ sp: !document.getElementById('splash').hidden, scr: document.getElementById('app').dataset.screen, ready: !document.getElementById('pzSubmit').disabled })"));
        if (s.sp) seen = true;
        if (seen && !s.sp && (s.scr === 'reveal' || s.ready)) break;
        await sleep(20);
      }
      await sleep(i === script.length - 1 ? 650 : 250);
      await ev('window.__win = false; 0');
      if (shots) { await cdp('Page.stopScreencast'); b.listeners.splice(b.listeners.indexOf(onFrame), 1); }
      const m1 = await metricsOf(cdp);
      const tIn = await ev('window.__tIn');
      const fr = (await ev('window.__frames.slice(' + frames0 + ')')).filter(([t]) => t >= tIn).map((f) => f[1]);
      const loaf = (await ev('window.__loaf')).filter((x) => x.s + x.d >= tIn && x.d > 0).filter((x) => x.s >= tIn - 100);
      const clsAll = (await ev('window.__cls')).filter((x) => x.s >= tIn);
      const vis = await ev('window.__vis');
      // splash timeline from the per-frame sample: visible = shown and layer opacity above 5 percent
      const eff = vis.map(([t, hd, o, so]) => ({ t, v: !hd && o > 0.05 && so > 0.02, o, so, hd }));
      const first = eff.find((e) => e.v), lastV = eff.slice().reverse().find((e) => e.v);
      let rises = 0; eff.forEach((e, k) => { if (e.v && (k === 0 || !eff[k - 1].v)) rises++; });
      const hw = out.info && out.info.mode === 'lite' ? [130, 340] : [200, 460]; // inside the hold of the mode (Full 160 to 520 ms, Lite 110 to 370 ms)
      const hold = first ? eff.filter((e) => e.t >= first.t + hw[0] && e.t <= first.t + hw[1]) : [];
      const rec = {
        n: i + 1, kind: how === 'skip' ? 'skip' : kind, startMs: first ? +(first.t - tIn).toFixed(0) : null, totalMs: first ? +(lastV.t - first.t).toFixed(0) : null,
        frames: fr.length, med: +median(fr).toFixed(1), worst: +Math.max(0, ...fr).toFixed(1), over34: fr.filter((x) => x > 34).length, over50: fr.filter((x) => x > 50).length,
        loafN: loaf.length, loafMax: +Math.max(0, ...loaf.map((x) => x.d)).toFixed(0), loafScripts: loaf.flatMap((x) => x.sc).slice(0, 3).join(' | '),
        cls: +clsAll.filter((x) => first && x.s >= first.t - 20 && x.s <= lastV.t + 20).reduce((s, x) => s + x.v, 0).toFixed(4), clsAfter: +clsAll.filter((x) => !first || x.s > lastV.t + 20).reduce((s, x) => s + x.v, 0).toFixed(4), rises, holdMin: hold.length ? +Math.min(...hold.map((e) => Math.min(e.o, e.so))).toFixed(2) : null,
        script: +((m1.ScriptDuration - m0.ScriptDuration) * 1000).toFixed(0), style: +((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000).toFixed(0), layout: +((m1.LayoutDuration - m0.LayoutDuration) * 1000).toFixed(0), task: +((m1.TaskDuration - m0.TaskDuration) * 1000).toFixed(0),
      };
      if (shots && frameBuf.length) {
        const imgs = frameBuf.map(pngDecode), sg = imgs.map((im) => signature(im));
        rec.shots = { n: imgs.length, d0: sg.map((s) => +sigDist(s, sg[0]).toFixed(1)), lum: sg.map((s) => +(s.reduce((a, v) => a + v, 0) / s.length).toFixed(1)) };
        rec.visual = visualCheck(rec.shots.lum, rec.shots.d0, i === script.length - 1);
        if (typeof shots === 'string') {
        mkdirSync(shots, { recursive: true });
        const f = join(shots, 'strip-' + (mobile ? 'phone' : 'desk') + '-x' + throttle + '-case' + (i + 1) + '-' + rec.kind + '.png');
        const keep = imgs.length > 48 ? imgs.filter((_, k) => k % Math.ceil(imgs.length / 48) === 0) : imgs;
        writeFileSync(f, sheet(keep, mobile ? 12 : 6, mobile ? 100 : 230)); rec.shots.sheet = f;
        }
      }
      out.push(rec);
    }
    out.info = JSON.parse(info);
  } finally { await b.close(); }
  return out;
}

export function judge(rows, throttle) {
  const bad = [];
  for (const r of rows) {
    const why = [];
    if (r.startMs === null) why.push('splash never showed');
    if (r.loafMax > GATE.loafMax) why.push('long frame ' + r.loafMax + ' ms (' + r.loafScripts + ')');
    if (throttle === 1 && r.worst > GATE.frameMax1x) why.push('frame ' + r.worst + ' ms');
    if (r.cls > GATE.cls) why.push('layout shift ' + r.cls);
    if (r.totalMs !== null && r.totalMs > GATE.totalMax) why.push('splash ' + r.totalMs + ' ms');
    if (r.rises > 1) why.push('splash reappeared (' + r.rises + ' rises)');
    if (r.holdMin !== null && r.holdMin < GATE.holdMinOpacity) why.push('splash dipped to opacity ' + r.holdMin + ' during the hold');
    if (r.visual) {
      if (r.visual.vanished) why.push('picture: the splash vanished and came back (screencast)');
      if (r.visual.minAfterPeak !== null && r.visual.minAfterPeak < GATE.oldMin) why.push('picture fell back to the old screen (' + r.visual.minAfterPeak + ') after the splash peak');
    }
    if (why.length) bad.push('case ' + r.n + ' ' + r.kind + ': ' + why.join('; '));
  }
  return bad;
}

// A case fails the gate when it fails in a majority of the runs (the machine may be busy: one noisy run does not fail the gate, a real defect fails every run).
export function majority(perRun, runs) {
  const by = new Map();
  perRun.forEach((list) => { const seen = new Set(); list.forEach((m) => { const k = m.slice(0, m.indexOf(':')); if (seen.has(k)) return; seen.add(k); by.set(k, (by.get(k) || []).concat(m)); }); });
  return [...by.values()].filter((v) => v.length >= Math.floor(runs / 2) + 1).map((v) => v[v.length - 1]);
}

const SUITE = [ // the splash gate: desktop 1x and 4x, phone 4x, and Lite at 6x on both
  { name: 'desktop 1x', w: 1470, h: 956, mobile: false, throttle: 1, motion: '' },
  { name: 'desktop 4x', w: 1470, h: 956, mobile: false, throttle: 4, motion: '' },
  { name: 'phone 4x', w: 390, h: 844, mobile: true, throttle: 4, motion: '' },
  { name: 'desktop 6x Lite', w: 1470, h: 956, mobile: false, throttle: 6, motion: 'lite' },
  { name: 'phone 6x Lite', w: 390, h: 844, mobile: true, throttle: 6, motion: 'lite' },
];

if (import.meta.url === 'file://' + process.argv[1] || process.argv[1] && process.argv[1].endsWith('splash-probe.mjs')) {
  const SUITEON = !!arg('suite', false), GATEON = !!arg('gate', false) || SUITEON, RUNS = Number(arg('runs', SUITEON ? 3 : 1));
  const cfgs = SUITEON ? SUITE : [{ name: 'custom', w: Number(arg('w', 1470)), h: Number(arg('h', 956)), mobile: !!arg('mobile', false), throttle: Number(arg('throttle', 1)), motion: arg('motion', '') || '' }];
  const DIST_DIR = arg('dist', false) ? mkdtempSync(join(tmpdir(), 'quipu-dist-splash-')) : '';
  if (DIST_DIR) buildDist(join(import.meta.dirname, '..'), DIST_DIR, { allowPlaceholder: true });
  const server = arg('url', '') ? null : await startServer(0, '127.0.0.1', DIST_DIR || undefined);
  const base = arg('url', '') || 'http://127.0.0.1:' + server.address().port + '/';
  const p = (v, n) => String(v).padStart(n);
  let fails = [];
  const jsonOut = [];
  for (const c of cfgs) {
    console.log('\n== ' + c.name + ' | load average ' + loadavg().map((x) => x.toFixed(2)).join(' ') + ' | ' + c.w + 'x' + c.h + (c.mobile ? ' mobile' : '') + ' throttle ' + c.throttle + 'x motion ' + (c.motion || 'default') + ' runs ' + RUNS);
    const all = [], perRun = [];
    for (let k = 0; k < RUNS; k++) {
      const rows = await probeSession({ base, w: c.w, h: c.h, mobile: c.mobile, throttle: c.throttle, motion: c.motion });
      if (k === 0) console.log('device ' + JSON.stringify(rows.info));
      all.push(rows); perRun.push(judge(rows, c.throttle));
    }
    console.log('run case kind  start total  fr  med worst >34 >50 loafN/max  cls  clsAfter rises holdMin  script style layout task(ms)');
    all.forEach((rows, k) => rows.forEach((r) => console.log(p(k + 1, 3) + p(r.n, 4) + ' ' + r.kind.padEnd(6) + p(r.startMs, 5) + p(r.totalMs, 6) + p(r.frames, 4) + p(r.med, 6) + p(r.worst, 6) + p(r.over34, 4) + p(r.over50, 4) + p(r.loafN, 6) + '/' + String(r.loafMax).padEnd(4) + p(r.cls, 6) + p(r.clsAfter, 9) + p(r.rises, 6) + p(r.holdMin, 8) + p(r.script, 8) + p(r.style, 6) + p(r.layout, 7) + p(r.task, 6) + (r.loafScripts ? '  ' + r.loafScripts : ''))));
    const flat = all.flat();
    console.log('medians over ' + flat.length + ' splashes: worst frame ' + median(flat.map((r) => r.worst)) + ' ms, loaf max ' + median(flat.map((r) => r.loafMax)) + ' ms, splash total ' + median(flat.map((r) => r.totalMs || 0)) + ' ms, start ' + median(flat.map((r) => r.startMs || 0)) + ' ms');
    let bad = majority(perRun, RUNS);
    if (arg('shots', '') || GATEON) {
      const rows = await probeSession({ base, w: c.w, h: c.h, mobile: c.mobile, throttle: c.throttle, motion: c.motion, shots: arg('shots', '') || true });
      for (const r of rows) console.log('shots case ' + r.n + ' ' + r.kind + ': ' + (r.shots ? r.shots.n + ' frames, ' + JSON.stringify(r.visual) + (arg('shots', '') ? ' | ' + r.shots.sheet : '') : 'none'));
      bad = bad.concat(judge(rows, c.throttle).filter((x) => /picture/.test(x)));
    }
    jsonOut.push({ cfg: c, runs: all });
    fails = fails.concat(bad.map((m) => c.name + ' ' + m));
  }
  if (arg('json', '')) writeFileSync(arg('json', ''), JSON.stringify(jsonOut, null, 1));
  console.log(fails.length ? '\nSPLASH GATE FAIL:\n  ' + fails.join('\n  ') : '\nSPLASH GATE PASS');
  if (server) server.close();
  process.exit(GATEON && fails.length ? 1 : 0);
}
