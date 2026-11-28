// Fixes from the Droideka review of the splash, Lite and parallax work (research/reviews/droideka-review-splash-lite.md). Written RED FIRST.
// Namespace imports on purpose: a missing export fails its own test, not the whole file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as motion from '../js/motion.js';
import * as quality from '../js/quality.js';
import * as play from '../js/play.js';
import { createRouter, SCREENS } from '../js/router.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, '..', f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function slowAnim(log, name) {
  let done; const finished = new Promise((r) => { done = r; });
  return { name, finished, finish() { log.push('finish:' + name); done(); }, cancel() { log.push('cancel:' + name); done(); } };
}

// ---------- Finding 2: a stale body after a timeout ----------
test('choreographer: a body that outlives its timeout stops at its next await, so a late run() or swap() never reaches the next sequence', async () => {
  const c = motion.createChoreographer({ timeoutMs: 30 });
  const log = [], swaps = [];
  let cur = null; // like motion.js: one shared handle, the newest sequence
  const run = (name) => { const a = slowAnim(log, name); if (cur) cur.track(a); return a; };
  const swap = (who) => swaps.push(who);
  let release; const gate = new Promise((r) => { release = r; });
  let staleHandle;
  const stale = c.enqueue('stale', async (h) => { staleHandle = h; cur = h; await h.alive(gate); run('late-run'); swap('late-swap'); });
  const next = c.enqueue('next', async (h) => { cur = h; run('next-anim'); await sleep(60); log.push('next-end'); }, { timeoutMs: 500 });
  setTimeout(release, 50); // the hung thing finishes AFTER the stale sequence timed out and the next one has started
  const [rs, rn] = await Promise.all([stale, next]);
  assert.equal(rs.status, 'timeout');
  assert.equal(rn.status, 'done');
  assert.equal(staleHandle.ended, true, 'the handle says the sequence is over');
  assert.ok(!log.includes('cancel:late-run') && !log.includes('finish:late-run'), 'no late animation was ever started: ' + log.join(','));
  assert.deepEqual(swaps, [], 'no late swap');
  assert.ok(log.includes('finish:next-anim') && log.includes('cancel:next-anim') && log.indexOf('next-end') < log.indexOf('finish:next-anim'), 'the next sequence settled only its own animation, at its own end');
});

test('choreographer: alive() passes the value through while the sequence runs, and a late track() or onSettle() on an ended handle is dropped', async () => {
  const c = motion.createChoreographer();
  const log = [];
  let h0;
  const r = await c.enqueue('s', async (h) => { h0 = h; assert.equal(h.ended, false); assert.equal(await h.alive(Promise.resolve(7)), 7); });
  assert.equal(r.status, 'done');
  assert.equal(h0.ended, true);
  h0.onSettle(() => log.push('late-cleanup'));
  const a = slowAnim(log, 'late'); h0.track(a);
  const r2 = await c.enqueue('s2', async () => {});
  assert.equal(r2.status, 'done');
  assert.ok(!log.includes('late-cleanup'), 'a cleanup added after the end would run in no sequence; it is dropped');
  assert.ok(log.includes('cancel:late'));
});

// ---------- Finding 1: the wipe and the flash are hidden before any frame, even when cancel restores the base style ----------
function restoringEl(id, log) {
  const el = { id, style: {}, dataset: { shear: '20' }, hidden: false, children: [], offsetParent: {}, classList: { contains: () => false, add() {}, remove() {} }, textContent: '', clientWidth: 1000,
    appendChild(c) { return c; }, querySelector: () => null, querySelectorAll: () => [], contains: () => true, getBoundingClientRect: () => ({ left: 100, top: 100, width: 200, height: 60 }),
    animate() {
      let done; const finished = new Promise((r) => { done = r; setTimeout(r, 3); });
      const a = { finished, finish() { done(); }, cancel() { el.style.baseRestored = true; log.push('cancel:' + id); done(); }, pause() {}, play() {} };
      return a;
    } };
  return el;
}
for (const [mode, kind, btn] of [['full', 'wipe', false], ['full', 'lock', true], ['lite', 'wipe', false]]) {
  test('transition ' + mode + '/' + kind + ': an animation that DOES restore its base style on cancel never leaves the wipe or flash visible at a frame boundary', async () => {
    const had = globalThis.Element; globalThis.Element = function Element() {}; globalThis.Element.prototype.animate = () => {};
    try {
      const log = [];
      const byId = Object.fromEntries(['#stage', '#ov', '#wipe', '#flash', '#app', '#splash', '#spSlab', '#spBurst', '#spWord'].map((q) => [q, restoringEl(q.slice(1), log)]));
      byId['#wipe'].hidden = true; byId['#flash'].hidden = true;
      const doc = { querySelector: (q) => byId[q] || null, querySelectorAll: () => [], createElement: () => restoringEl('frag', log) };
      const m = motion.createMotion(doc);
      m.setMode(mode);
      const els = Object.fromEntries(SCREENS.map((id) => [id, restoringEl('s-' + id, log)]));
      const router = createRouter({ els, motion: m });
      let stop = false; const bad = [];
      const frame = () => { if (stop) return; for (const k of ['#wipe', '#flash']) if (byId[k].style.baseRestored && !byId[k].hidden) bad.push(k); setTimeout(frame, 0); };
      frame();
      const b = btn ? restoringEl('btn', log) : null;
      const d = await router.go('call', { kind, btn: b });
      await sleep(30);
      stop = true;
      assert.equal(d.fallback, null);
      assert.ok(log.some((x) => x === 'cancel:wipe'), 'the wipe animation was cancelled (base style restored)');
      assert.deepEqual(bad, [], 'a slab was visible at a frame boundary after cancel');
      assert.equal(byId['#wipe'].hidden, true); assert.equal(byId['#flash'].hidden, true);
    } finally { if (had === undefined) delete globalThis.Element; else globalThis.Element = had; }
  });
}

// ---------- Finding 6: parallax budget with the cord skew, real layer sizes from the CSS constants ----------
const css = read('css/screens.css');
const num = (re, name) => { const m = css.match(re); assert.ok(m, 'css constant ' + name); return Number(m[1]); };
const OVER = num(/\.lyr\{[^}]*left:-(\d+(?:\.\d+)?)%;width:114%/, 'lyr left') / 100; // each side, share of the scene width
const RIG = 1 + 2 * num(/\.rig\{[^}]*inset:-(\d+(?:\.\d+)?)% 0/, 'rig inset') / 100; // rig height over scene height
const CGH = num(/\.cg\{height:(\d+(?:\.\d+)?)%/, 'cg height') / 100;
const CGO = num(/\.cg\{[^}]*transform-origin:50% (\d+(?:\.\d+)?)%/, 'cg origin') / 100;
// the independent geometry: how far the bottom corner of a cord layer (the part furthest from the origin) shifts sideways for a skew of a degrees
const skewShift = (a, rigH) => Math.tan((a * Math.PI) / 180) * (1 - CGO) * CGH * rigH;
const SIZES = [[1280, 720], [1470, 956], [1920, 1080], [2560, 1440], [900, 700], [390, 844], [360, 740]];
for (const [W, H] of SIZES) {
  test('parallax budget at ' + W + 'x' + H + ': pointer travel + half the idle drift + the cord skew swing + the margin stays inside the real overscan of every layer', () => {
    assert.equal(typeof motion.parPlan, 'function', 'parPlan exists');
    const sceneW = W, sceneH = H - 59, lyrW = sceneW * (1 + 2 * OVER), rigH = sceneH * RIG;
    for (const n of Object.keys(motion.RIG_AMP)) {
      const p = motion.parPlan(n, sceneW, sceneH, lyrW, rigH);
      const skewDeg = (motion.SKEW[n] || 0) * p.skew;
      const used = p.x + p.drift / 2 + skewShift(skewDeg, rigH) + motion.PAR_MARGIN;
      assert.ok(used <= OVER * sceneW + 1e-6, n + ': ' + used.toFixed(1) + ' px used of ' + (OVER * sceneW).toFixed(1));
      assert.ok(p.drift >= 0 && p.drift <= (motion.DRIFT[n] || 0) && p.skew >= 0 && p.skew <= 1 && p.x >= 0);
    }
  });
}
test('parallax: the cord layers lose travel to the skew swing (the old budget ignored it), the far layers do not; and the skew table is the one the loops use', () => {
  const sceneW = 1470, sceneH = 897, lyrW = sceneW * (1 + 2 * OVER), rigH = sceneH * RIG;
  assert.ok(motion.parLimits('cf', sceneW, sceneH, lyrW, rigH).x < motion.RIG_AMP.cf, 'cf travel is cut by the skew');
  assert.equal(motion.parLimits('back', sceneW, sceneH, lyrW, rigH).x, motion.RIG_AMP.back, 'a far layer keeps its full travel');
  const src = read('js/motion.js');
  assert.match(src, /SKEW\[n\]/, 'the cord swing and sway read SKEW');
  assert.doesNotMatch(src, /\['cb', 0\.9, 5600, 2\.2\]/, 'no second copy of the swing angles');
});
test('idle drift is clamped to the real overscan on touch and phones (no pointer travel there)', () => {
  const sceneW = 360, sceneH = 681, lyrW = sceneW * (1 + 2 * OVER), rigH = sceneH * RIG;
  for (const n of Object.keys(motion.DRIFT)) {
    const p = motion.parPlan(n, sceneW, sceneH, lyrW, rigH);
    assert.ok(p.drift / 2 + skewShift((motion.SKEW[n] || 0) * p.skew, rigH) + motion.PAR_MARGIN <= OVER * sceneW + 1e-6, n);
  }
  assert.ok(motion.parPlan('fg', sceneW, sceneH, lyrW, rigH).drift < motion.DRIFT.fg, 'the foreground drift is cut on a 360 px phone');
  assert.match(read('js/motion.js'), /plan\.drift|planFor\(n\)\.drift/, 'the drift loop uses the clamped value');
});

// ---------- Finding 5: Auto decides from measured frames only ----------
test('quality: hardware hints only tighten the threshold, they never force Lite (no hard signal, Auto starts Full)', () => {
  assert.deepEqual(quality.weakSignals({ cores: 4, memory: 8, coarse: false, small: false }), { soft: true });
  assert.deepEqual(quality.weakSignals({ cores: 8, memory: 4 }), { soft: true });
  assert.deepEqual(quality.weakSignals({ cores: 8, memory: 8, coarse: true, small: true }), { soft: true });
  assert.deepEqual(quality.weakSignals({ cores: 10, memory: 16 }), { soft: false });
  assert.deepEqual(quality.weakSignals({}), { soft: false });
  const app = read('js/app.js');
  assert.doesNotMatch(app, /SIG\.hard|weak: SIG/, 'app.js never starts Lite from hardware');
  assert.equal(quality.resolveMode('auto', { reduced: false }), 'full');
});
test('quality: sampleFrames restarts after a tab switch, so hidden time never counts as long frames', async () => {
  let t = 0, epoch = 0, hid = false; const queue = [];
  const p = quality.sampleFrames((f) => queue.push(f), () => t, 400, { hidden: () => hid, epoch: () => epoch });
  let frames = 0, switched = false;
  while (queue.length && frames < 400) {
    const f = queue.shift(); frames++;
    if (!switched && t >= 160) { switched = true; hid = true; epoch++; t += 3000; hid = false; } // hidden for 3 s, the first tick back is 3 s late
    else t += 16;
    f();
  }
  const d = await p;
  assert.ok(d.every((x) => x < 100), 'no frame from the hidden gap: max ' + Math.max(...d));
  assert.ok(d.length >= 24, 'a full fresh sample after the return: ' + d.length + ' deltas');
  assert.equal(quality.judgeFrames(d).weak, false);
});
test('quality: a tick while the document is hidden is ignored', async () => {
  let t = 0, hid = true; const queue = [];
  const p = quality.sampleFrames((f) => queue.push(f), () => t, 160, { hidden: () => hid, epoch: () => 0 });
  for (let i = 0; i < 5 && queue.length; i++) { t += 500; queue.shift()(); } // five hidden ticks, 500 ms apart
  hid = false;
  while (queue.length) { t += 16; queue.shift()(); }
  const d = await p;
  assert.ok(d.length > 0 && d.every((x) => x === 16), JSON.stringify(d.slice(0, 5)));
});
test('app: the Auto sample counts visibility changes (restart) and decisions-log records the policy change as pending Daniel', () => {
  const app = read('js/app.js');
  assert.match(app, /visEpoch\+\+/);
  assert.match(app, /sampleFrames\([^\n]*epoch/);
  const log = read('../spec/decisions-log.md');
  assert.match(log, /recommended by main, pending Daniel/);
  assert.match(log, /Auto[^\n]*measured frames/i);
});

// ---------- Finding 3: fillCall throws at the peak ----------
test('peak build: a throwing fill surfaces as failed, keeps the inputs locked, builds once; a stale view builds nothing', () => {
  assert.equal(typeof play.createPeakBuild, 'function');
  const log = [];
  const pb = play.createPeakBuild({ fill: () => { log.push('fill'); throw new Error('boom'); }, lock: () => log.push('lock'), skip: () => false });
  pb.build(); pb.build();
  assert.deepEqual(log, ['fill', 'lock']);
  assert.equal(pb.failed, true);
  const ok = play.createPeakBuild({ fill: () => log.push('ok-fill'), lock: () => log.push('ok-lock'), skip: () => false });
  ok.build();
  assert.equal(ok.failed, false);
  const stale = play.createPeakBuild({ fill: () => log.push('x'), lock: () => log.push('y'), skip: () => true });
  stale.build();
  assert.equal(stale.failed, false); assert.ok(!log.includes('x'));
});
test('app: when the next case could not be built the player gets the error screen and the inputs are not unlocked', () => {
  const app = read('js/app.js');
  const i = app.indexOf('async function afterAnswer'), j = app.indexOf('function commit(');
  const body = app.slice(i, j);
  assert.match(body, /createPeakBuild\(/);
  assert.match(body, /if \(pb\.failed\) \{[^}]*fillErr\(doc, 'load'\)[^}]*nav\('err'\)[^}]*return;/, 'error state, then return before lockInputs(false)');
  assert.ok(body.indexOf('pb.failed') < body.indexOf('lockInputs(false)'), 'the failed check comes first');
});
