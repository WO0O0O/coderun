// The motion choreographer, the one-input-at-a-time phase, adaptive quality (Lite) and the splash frame-diff metric. Pure checks, fast.
// The browser proof is dev/splash-probe.mjs (run by `node dev/perf.mjs --gate`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChoreographer, createMotion, LITE, MOTION } from '../js/motion.js';
import { createPhase } from '../js/play.js';
import { weakSignals, judgeFrames, resolveMode, sampleFrames, SAMPLE } from '../js/quality.js';
import { createStore } from '../js/store.js';
import { visualCheck } from '../dev/splash-probe.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, '..', f), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 0));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// an animation whose finished promise settles only when finish() or cancel() is called (a real animation that has not ended yet)
function slowAnim(log, name) {
  let done; const finished = new Promise((r) => { done = r; });
  return { name, finished, finish() { log.push('finish:' + name); done(); }, cancel() { log.push('cancel:' + name); done(); } };
}

// ---------- choreographer ----------
test('choreographer: two sequences never overlap, and they run in the order they were queued', async () => {
  const c = createChoreographer();
  const log = [];
  const seq = (name, ms) => c.enqueue(name, async () => { log.push('start:' + name); await sleep(ms); log.push('end:' + name); });
  const all = await Promise.all([seq('a', 20), seq('b', 5), seq('c', 1)]);
  assert.deepEqual(log, ['start:a', 'end:a', 'start:b', 'end:b', 'start:c', 'end:c']);
  assert.deepEqual(all.map((r) => r.status), ['done', 'done', 'done']);
  assert.equal(c.busy, false);
});

test('choreographer: settling finishes every tracked animation first (end state) and then cancels it (no fill left behind), cleanups run last in reverse', async () => {
  const c = createChoreographer();
  const log = [];
  const a = slowAnim(log, 'a'), b = slowAnim(log, 'b');
  const r = await c.enqueue('s', async (h) => {
    h.track(a); h.track(b);
    h.onSettle(() => log.push('cleanup1')); h.onSettle(() => log.push('cleanup2'));
    a.finish(); b.finish(); log.length = 0; // the body ends them itself; only the settle order is checked below
    await Promise.all([a.finished, b.finished]);
  });
  assert.equal(r.status, 'done');
  assert.deepEqual(log, ['finish:a', 'finish:b', 'cancel:a', 'cancel:b', 'cleanup2', 'cleanup1']);
});

test('choreographer: skip() jumps the running sequence to its end state at once; the body ends, the status says skipped, the next one starts', async () => {
  const c = createChoreographer();
  const log = [];
  const a = slowAnim(log, 'a');
  const first = c.enqueue('first', async (h) => { h.track(a); await a.finished; log.push('body-ended'); });
  const second = c.enqueue('second', async () => { log.push('second-started'); });
  await tick();
  assert.equal(c.active, 'first');
  assert.deepEqual(c.queued, ['second']);
  assert.equal(c.skip(), true);
  const r = await first;
  assert.equal(r.status, 'skipped');
  assert.ok(log.indexOf('finish:a') >= 0 && log.indexOf('finish:a') < log.indexOf('cancel:a'), 'finished before cancelled: ' + log.join(','));
  await second;
  assert.ok(log.indexOf('cancel:a') < log.indexOf('second-started'), 'the next sequence starts only after the first settled');
  assert.equal(c.skip(), false, 'nothing to skip when idle');
});

test('choreographer: a sequence that never settles is ended by its timeout, its animations are finished and cancelled, and the queue goes on', async () => {
  const c = createChoreographer({ timeoutMs: 30 });
  const log = [];
  const a = slowAnim(log, 'hung');
  const t0 = Date.now();
  const r1 = c.enqueue('hang', async (h) => { h.track(a); await new Promise(() => {}); });
  const r2 = c.enqueue('after', async () => { log.push('after-ran'); });
  const res = await r1;
  assert.equal(res.status, 'timeout');
  assert.ok(Date.now() - t0 >= 25 && Date.now() - t0 < 500, 'ended near the timeout, not stuck: ' + (Date.now() - t0));
  assert.deepEqual(log.slice(0, 2), ['finish:hung', 'cancel:hung']);
  assert.equal((await r2).status, 'done');
  assert.ok(log.includes('after-ran'));
});

test('choreographer: a body that throws ends as error, cleans up, and does not block the queue; an animation tracked after the end is cancelled at once', async () => {
  const c = createChoreographer();
  const log = [];
  let handle;
  const r1 = await c.enqueue('boom', async (h) => { handle = h; h.onSettle(() => log.push('cleanup')); throw new Error('x'); });
  assert.equal(r1.status, 'error');
  assert.deepEqual(log, ['cleanup']);
  const late = slowAnim(log, 'late');
  handle.track(late);
  assert.ok(log.includes('cancel:late'), 'a late animation is cancelled, never left running');
  assert.equal((await c.enqueue('next', async () => {})).status, 'done');
});

// ---------- one input at a time ----------
test('phase: only one of submit, run or skip can hold the input; a second is refused (idempotent), and leave() frees it', () => {
  const p = createPhase();
  assert.equal(p.idle, true);
  assert.equal(p.enter('submit'), true);
  assert.equal(p.enter('submit'), false, 'a double submit is refused');
  assert.equal(p.enter('skip'), false);
  p.set('splash');
  assert.equal(p.now, 'splash');
  assert.equal(p.enter('run'), false, 'the splash holds the input too');
  p.leave();
  assert.equal(p.enter('skip'), true);
  assert.equal(createPhase().enter('idle'), false);
});

test('app: submit and skip take the phase before anything else, and give it back in a finally; the next case is built at the splash peak, not after it', () => {
  const app = read('js/app.js');
  assert.match(app, /!phase\.enter\(kind\)/, 'runCase enters the phase');
  assert.match(app, /!phase\.enter\('skip'\)/, 'skipNow enters the phase');
  assert.equal((app.match(/phase\.leave\(\)/g) || []).length, 2, 'both release in a finally');
  assert.match(app, /splash\(sp\.tone, sp\.word, \{ onPeak: build \}\)/, 'the next case is built by the splash peak hook');
  assert.match(app, /lockInputs\(true\);\s*\n\s*\};/, 'the inputs stay locked after the next case is built (fillCall unlocks them)');
});

// ---------- the splash through the choreographer (fake document) ----------
function splashDoc() {
  const made = [], anims = [];
  const mk = (id) => {
    const el = {
      id, style: {}, dataset: {}, hidden: true, children: [], offsetParent: {}, classList: { contains: () => false, add() {}, remove() {} }, textContent: '', innerHTML: '', clientWidth: 1000,
      appendChild(c) { el.children.push(c); return c; }, querySelector: () => null, querySelectorAll: () => [],
      animate(kf, o) { const a = { el, kf, o, cancelled: false, finishedCalled: false, finished: Promise.resolve(), cancel() { a.cancelled = true; }, finish() { a.finishedCalled = true; }, pause() {}, play() {} }; anims.push(a); return a; },
    };
    return el;
  };
  const byId = { '#splash': mk('splash'), '#spSlab': mk('slab'), '#spBurst': mk('burst'), '#spWord': mk('word'), '#stage': mk('stage'), '#ov': mk('ov'), '#wipe': mk('wipe'), '#flash': mk('flash'), '#app': mk('app') };
  const doc = { querySelector: (q) => byId[q] || null, querySelectorAll: () => [], createElement: () => { const d = mk('frag'); made.push(d); return d; } };
  return { doc, made, anims, byId };
}
function withAnimate(fn) {
  const had = globalThis.Element;
  globalThis.Element = function Element() {};
  globalThis.Element.prototype.animate = () => {};
  return Promise.resolve(fn()).finally(() => { if (had === undefined) delete globalThis.Element; else globalThis.Element = had; });
}

test('splash (Full): the DOM is built once and reused; one animation per part on one timeline (no chained fade); all cancelled and the layer hidden when done', () => withAnimate(async () => {
  const { doc, made, anims, byId } = splashDoc();
  const m = createMotion(doc);
  m.setMode('full');
  let peaks = 0;
  const r1 = await m.splash('hit', 'CRACKED', { onPeak: () => peaks++ });
  assert.equal(r1.status, 'done');
  assert.equal(made.length, 10, 'ten fragments, built once');
  assert.equal(peaks, 1, 'onPeak runs exactly once');
  const layer = anims.filter((a) => a.el === byId['#splash']);
  assert.equal(layer.length, 1, 'the layer has ONE animation (fade in, hold and fade out are keyframes of the same timeline)');
  assert.equal(layer[0].kf.length, 4);
  assert.deepEqual(layer[0].kf.map((k) => k.opacity), [0, 1, 1, 0]);
  assert.equal(anims.filter((a) => a.el === byId['#spSlab']).length, 1, 'one slab animation');
  assert.ok(anims.every((a) => a.cancelled && a.finishedCalled), 'every animation finished then cancelled: no fill left to stack up on the next splash');
  assert.equal(byId['#splash'].hidden, true);
  assert.equal(byId['#splash'].style.opacity, '');
  const n = anims.length;
  await m.splash('miss', 'BUSTED');
  assert.equal(made.length, 10, 'the second splash reuses the fragments');
  assert.equal(anims.length - n, n, 'the second splash starts the same number of animations');
}));

test('splash: Lite is shorter, has four fragments and no burst; Calm is one fade of the layer; neither leaves anything running', () => withAnimate(async () => {
  const lite = splashDoc();
  const m = createMotion(lite.doc);
  m.setMode('lite');
  await m.splash('hit', 'CRACKED');
  const total = LITE.splashIn + LITE.splashHold + LITE.splashOut;
  assert.ok(total <= 520 && total < MOTION.splashIn + MOTION.splashHold + MOTION.splashOut, 'Lite splash is shorter: ' + total);
  assert.equal(lite.anims.filter((a) => a.el === lite.byId['#spBurst']).length, 0, 'no burst in Lite');
  assert.equal(lite.anims.filter((a) => a.el.id === 'frag').length, LITE.frags);
  assert.ok(lite.anims.every((a) => a.cancelled));
  const calm = splashDoc();
  const mc = createMotion(calm.doc);
  mc.setMode('calm');
  await mc.splash('miss', 'BUSTED');
  assert.equal(calm.anims.length, 1, 'Calm: one fade of the layer');
  assert.equal(calm.made.length, 0, 'Calm builds no fragments');
  assert.ok(calm.anims.every((a) => a.cancelled) && calm.byId['#splash'].hidden === true);
}));

test('splash then transition: a screen transition requested during a splash waits for it to settle (no overlap) and onPeak still runs once when the splash is skipped', () => withAnimate(async () => {
  const { doc, anims, byId } = splashDoc();
  const m = createMotion(doc);
  m.setMode('full');
  const order = [];
  let peaks = 0;
  const sp = m.splash('hit', 'CRACKED', { onPeak: () => peaks++ }).then((r) => { order.push('splash:' + r.status); });
  m.skip(); // the player pressed a key: the splash is skipped at once
  const ctx = { swap: () => order.push('swap'), from: 'call', to: 'reveal' };
  const run = m.run('wipe', byId['#app'], byId['#app'], ctx).then(() => order.push('transition'));
  await Promise.all([sp, run]);
  assert.equal(peaks, 1, 'the next case is still built when the splash is skipped');
  assert.deepEqual(order.filter((x) => x !== 'swap'), ['splash:skipped', 'transition']);
  assert.ok(order.indexOf('splash:skipped') < order.indexOf('swap'), 'the swap comes after the splash settled');
  assert.ok(anims.length > 0);
}));

// ---------- adaptive quality ----------
test('quality: few cores or little memory is a hard weak signal (start in Lite); a small touch screen alone is only a soft one', () => {
  assert.deepEqual(weakSignals({ cores: 4, memory: 8, coarse: false, small: false }), { hard: true, soft: false });
  assert.deepEqual(weakSignals({ cores: 8, memory: 4 }), { hard: true, soft: false });
  assert.deepEqual(weakSignals({ cores: 8, memory: 8, coarse: true, small: true }), { hard: false, soft: true });
  assert.deepEqual(weakSignals({ cores: 10, memory: 16, coarse: false, small: false }), { hard: false, soft: false });
  assert.deepEqual(weakSignals({}), { hard: false, soft: false }, 'unknown signals never mean weak');
  assert.equal(weakSignals({ cores: 0 }).hard, false);
});

test('quality: the measured frame budget decides: median over 20 ms, or more than 10 percent long frames, is weak; too few frames is no verdict', () => {
  const steady = Array(60).fill(16.7);
  assert.equal(judgeFrames(steady).weak, false);
  assert.equal(judgeFrames(Array(60).fill(22)).weak, true, 'median 22 ms');
  const jank = steady.slice(); for (let i = 0; i < 8; i++) jank[i * 7] = 60; // 8 of 60 long frames (13 percent), median still 16.7
  assert.equal(judgeFrames(jank).weak, true, '13 percent long frames');
  const few = steady.slice(); for (let i = 0; i < 3; i++) few[i * 9] = 60; // 5 percent: fine
  assert.equal(judgeFrames(few).weak, false);
  assert.equal(judgeFrames(Array(5).fill(90)).weak, false, 'too few frames');
  assert.equal(judgeFrames(Array(60).fill(19.5)).weak, false);
  assert.equal(judgeFrames(Array(60).fill(19.5), true).weak, true, 'a small touch screen is judged a little stricter (18.5 ms)');
  assert.ok(SAMPLE.medianMax === 20 && SAMPLE.longShare === 0.1);
});

test('quality: resolveMode keeps a chosen mode, and Auto is Calm for reduced motion, Lite for a weak device, Full otherwise', () => {
  assert.equal(resolveMode('lite', { reduced: true }), 'lite');
  assert.equal(resolveMode('full', { reduced: true, weak: true }), 'full');
  assert.equal(resolveMode('calm', {}), 'calm');
  assert.equal(resolveMode('auto', { reduced: true, weak: true }), 'calm');
  assert.equal(resolveMode('auto', { weak: true }), 'lite');
  assert.equal(resolveMode('auto', {}), 'full');
  assert.equal(resolveMode('bogus', {}), 'full');
});

test('quality: sampleFrames collects the deltas for the asked time from an injected clock', async () => {
  let t = 0; const q = [];
  const raf = (f) => { q.push(f); };
  const p = sampleFrames(raf, () => t, 100);
  for (let i = 0; i < 20 && q.length; i++) { t += 20; q.shift()(); }
  const d = await p;
  assert.ok(d.length >= 4 && d.every((x) => x === 20), JSON.stringify(d));
});

test('prefs: Lite is a stored choice that survives a reload; the pref list is auto, full, lite, calm', () => {
  const mem = {};
  const ls = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };
  const s = createStore(() => ls);
  assert.equal(s.state.prefs.motion, 'auto');
  assert.equal(s.setPref('motion', 'lite'), true);
  assert.equal(createStore(() => ls).state.prefs.motion, 'lite');
  assert.equal(s.setPref('motion', 'turbo'), false);
  for (const m of ['full', 'calm', 'auto']) assert.equal(s.setPref('motion', m), true);
  const html = read('index.html');
  for (const m of ['auto', 'full', 'lite', 'calm']) assert.match(html, new RegExp('data-mode="' + m + '"'), m);
});

test('Lite changes no layout: its style rules only hide decorations (display:none on sparks and every other cord); nothing in Lite sets size, position or margin', () => {
  const css = read('css/screens.css');
  const rules = css.split('\n').filter((l) => /data-motion=lite/.test(l));
  assert.ok(rules.length >= 1);
  for (const r of rules) assert.match(r, /\{display:none\}$/, r);
  assert.ok(!/data-motion=lite/.test(read('css/editor.css') + read('css/theme.css') + read('css/page.css')), 'no Lite rule outside the home scene decorations');
});

// ---------- the splash frame-diff metric (data taken from the real before and after probes, 1470x956, 1x) ----------
test('visual frame-diff: the old splash (vanished mid-hold, old screen flashed back) is flagged; the new continuous splash is clean', () => {
  // BEFORE: case 2 read, 23 screencast frames: the splash is gone for one frame at 15.9 -> 0.5, then returns
  const oldLum = [20.7, 20.3, 20.7, 21.6, 23.2, 24.7, 25.3, 25.8, 26.2, 26.5, 26.9, 20.3, 22.4, 19, 17.4, 17, 17.1, 17.6, 18.1, 18.7, 19.3, 19.9, 21.1];
  const oldD0 = [0, 0.5, 1.9, 3.8, 6.4, 8.8, 10.3, 11.7, 13.2, 14.5, 15.9, 0.5, 13.7, 9.4, 6.8, 5.2, 4.2, 3.4, 2.7, 2, 1.4, 0.8, 6.9];
  const bad = visualCheck(oldLum, oldD0, false);
  assert.ok(bad.maxStep > 7 && bad.minAfterPeak < 3, JSON.stringify(bad));
  // AFTER: the same case, 43 frames: in, a long hold, out, the next case
  const newLum = [20.7, 20.7, 20.3, 20.7, 21.6, 23.2, 25.3, 25.8, 26.2, 26.5, 26.9, 26.6, 25.7, 25.1, 24.5, 24.1, 23.8, 23.6, 23.3, 23, 22.9, 22.8, 22.6, 22.6, 22.6, 22.4, 22.4, 22.4, 22.4, 22.4, 22.4, 22.4, 22.4, 19.5, 17.6, 17, 17.1, 17.4, 18, 18.5, 19.1, 19.7, 21.1];
  const newD0 = [0, 0, 0.5, 1.9, 3.8, 6.4, 10.3, 11.7, 13.2, 14.5, 15.9, 17.6, 17, 16.6, 16.2, 16, 15.8, 15.7, 15.6, 15.4, 15.3, 15.3, 15.2, 15.2, 15.2, 15.1, 15.1, 15.1, 15.1, 15.1, 15.1, 15.1, 15.1, 11.9, 9.4, 8, 7.2, 6.7, 6.4, 6.2, 6.1, 6.1, 6.9];
  const ok = visualCheck(newLum, newD0, false);
  assert.ok(ok.maxStep <= 7 && ok.minAfterPeak >= 3, JSON.stringify(ok));
  // the last case ends in the result wipe (a very bright frame): the check stops before it
  const lastLum = [25.3, 24.7, 25.4, 28, 28.4, 27, 25, 24, 23.7, 21.2, 19.5, 24.7, 31.9, 107.6, 110.4];
  const lastD0 = [0, 1, 3.9, 10, 15.6, 15.3, 15, 14.9, 14.9, 11.5, 7.3, 1, 8.2, 82, 84.7];
  const last = visualCheck(lastLum, lastD0, true);
  assert.ok(last.maxStep <= 7 && last.minAfterPeak === null, JSON.stringify(last));
});

// ---------- parallax edges ----------
import { parLimits, RIG_AMP, DRIFT, PAR_MARGIN } from '../js/motion.js';
test('parallax: pointer travel plus half the idle drift plus a margin never exceeds the overscan of the layer (7 percent each side, rig 2 percent top and bottom), at every laptop and desktop size', () => {
  for (const [W, H] of [[1280, 720], [1470, 956], [1920, 1080], [2560, 1440], [900, 700]]) {
    const sceneW = W, sceneH = H - 59, lyrW = sceneW * 1.14, rigH = sceneH * 1.04;
    for (const n of Object.keys(RIG_AMP)) {
      const lim = parLimits(n, sceneW, sceneH, lyrW, rigH);
      assert.ok(lim.x + (DRIFT[n] || 0) / 2 + PAR_MARGIN <= (lyrW - sceneW) / 2 + 1e-9, n + ' x at ' + W);
      assert.ok(lim.y + PAR_MARGIN <= (rigH - sceneH) / 2 + 1e-9, n + ' y at ' + W);
      assert.ok(lim.x >= 0 && lim.y >= 0 && lim.x <= RIG_AMP[n]);
    }
  }
  assert.deepEqual(parLimits('fg', 1000, 800, 1000, 800), { x: 0, y: 0 }, 'a layer with no overscan gets no travel at all');
  assert.ok(parLimits('back', 1470, 897, 1470 * 1.14, 897 * 1.04).x === RIG_AMP.back, 'a far layer keeps its full travel');
  const css = read('css/screens.css');
  assert.match(css, /\.lyr\{[^}]*left:-7%;width:114%/);
  assert.match(css, /\.rig\{[^}]*inset:-2% 0/);
});
