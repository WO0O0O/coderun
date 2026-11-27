// Home scene redesign (quipu cords, depth, calling card, glitch, halftone burst): pure checks. The browser proof is dev/perf.mjs --gate and dev/clickthrough.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMotion, BUDGET, ENTRANCE_PLAN } from '../js/motion.js';
import { buildScene } from '../js/screens.js';
import { createWarm, scheduleIdle } from '../js/warm.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, '..', f), 'utf8');

// a document whose every query finds fake elements; records animate() calls, listeners and timers
function fake() {
  const calls = [], listeners = [];
  const mk = () => {
    const el = {
      style: { setProperty() {} }, dataset: {}, hidden: false, offsetParent: {}, clientWidth: 1470, clientHeight: 956, className: '',
      classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
      animate(kf, o) { const a = { kf, o, cancelled: false, paused: false, finished: Promise.resolve(), cancel() { a.cancelled = true; }, finish() {}, pause() { a.paused = true; }, play() { a.paused = false; } }; calls.push(a); return a; },
      querySelector() { return el; }, querySelectorAll() { return [el, el, el]; }, contains: () => true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1470, height: 956 }),
      appendChild(c) { return c; }, remove() {}, cloneNode() { return mk(); },
    };
    return el;
  };
  const els = [mk(), mk(), mk(), mk(), mk(), mk()];
  const doc = {
    hidden: false, querySelector: () => els[0], querySelectorAll: () => els,
    addEventListener(t, f) { listeners.push([t, f]); }, removeEventListener(t, f) { const i = listeners.findIndex((x) => x[0] === t && x[1] === f); if (i >= 0) listeners.splice(i, 1); },
    createElement: () => mk(),
  };
  return { doc, calls, listeners };
}
function withTimers(fn) {
  const real = { st: globalThis.setTimeout, ct: globalThis.clearTimeout, mm: globalThis.matchMedia };
  const live = new Set();
  let made = 0;
  globalThis.setTimeout = (f, ms) => { if (ms >= 1500) { made++; const h = { f, ms }; live.add(h); return h; } return real.st(f, ms); };
  globalThis.clearTimeout = (h) => { if (h && typeof h === 'object' && h.f) live.delete(h); else real.ct(h); };
  globalThis.matchMedia = (q) => ({ matches: /fine|hover/.test(q) });
  const hadEl = typeof globalThis.Element !== 'undefined';
  if (!hadEl) globalThis.Element = class { animate() {} };
  try { return fn({ live, made: () => made }); } finally { if (!hadEl) delete globalThis.Element; globalThis.setTimeout = real.st; globalThis.clearTimeout = real.ct; if (real.mm) globalThis.matchMedia = real.mm; else delete globalThis.matchMedia; }
}

test('entrance plan: cords drop first, knots light in a wave, then the title slams; all inside the 600 ms budget with 80 ms spare', () => {
  const P = (n) => ENTRANCE_PLAN.find((p) => p.name === n);
  for (const n of ['cords', 'knots']) assert.ok(P(n), 'plan names ' + n);
  assert.ok(P('cords').delay <= 100 && P('cords').dur >= 240, 'cords drop early and long enough to bounce');
  assert.ok(P('knots').delay > P('cords').delay && P('knots').delay < P('title').delay, 'knots light after the drop starts, before the title');
  assert.ok(P('title').delay >= P('knots').delay, 'the title slams after the knots start');
  const end = Math.max(...ENTRANCE_PLAN.map((p) => p.delay + (p.step || 0) * 3 + p.dur));
  assert.ok(end <= BUDGET.entrance - 80, 'plan ends at ' + end);
});

test('scene markup: depth layers, quipu cords with knots and pulse sprites, no inline style (CSP)', () => {
  const el = { innerHTML: '' };
  buildScene(el);
  const h = el.innerHTML;
  assert.ok(!/\sstyle=/.test(h), 'no style attribute');
  for (const n of ['back', 'far', 'mid', 'near', 'cb', 'cf', 'fg', 'twA', 'twB']) assert.ok(h.includes('data-lyr="' + n + '"'), 'layer ' + n);
  assert.ok((h.match(/data-rig="/g) || []).length >= 7, 'parallax rigs, one per depth');
  assert.ok((h.match(/data-lyr="/g) || []).length <= 12, 'static layer cap');
  assert.ok((h.match(/class="kn/g) || []).length >= 60, 'knots');
  const sprites = (h.match(/class="pls/g) || []).length;
  assert.ok(sprites >= 12 && sprites <= 24, 'pulse sprites (lanes and burst pool): ' + sprites);
  assert.match(h, /class="cd [a-z]+" data-p="[\d.,\s-]+"/, 'cords carry their path');
  assert.ok((h.match(/class="pls l/g) || []).length >= 6 && (h.match(/data-c="/g) || []).length >= 6, 'lane sprites name their cords');
  assert.ok(h.includes('data-slash') && h.includes('data-beam'), 'calling card and searchlights');
});

test('Full mode: ambient home starts loops (drift, sway, twinkle, pulses), a pointer listener on fine pointers, a calling card timer; loop count is capped', () => {
  withTimers(({ live }) => {
    const f = fake();
    const m = createMotion(f.doc);
    m.ambient('home');
    const inf = f.calls.filter((c) => c.o.iterations === Infinity);
    assert.ok(inf.length >= 10 && inf.length <= 36, 'infinite loops: ' + inf.length);
    assert.ok(f.listeners.some((l) => l[0] === 'pointermove'), 'pointer parallax listener');
    assert.ok(live.size >= 1, 'a calling card is scheduled');
    for (const c of f.calls) for (const k of c.kf) for (const key of Object.keys(k)) assert.ok(/^(transform|translate|rotate|scale|opacity|offset|easing)$/.test(key), 'compositor properties only: ' + key);
    m.stopAmbient();
    assert.ok(f.calls.every((c) => c.cancelled), 'stop cancels all');
    assert.ok(!f.listeners.some((l) => l[0] === 'pointermove'), 'listener removed');
    assert.equal(live.size, 0, 'timers cleared');
  });
});

test('touch (no fine pointer): idle drift only, no pointer listener', () => {
  withTimers(() => {
    globalThis.matchMedia = () => ({ matches: false });
    const f = fake();
    const m = createMotion(f.doc);
    m.ambient('home');
    assert.ok(f.calls.length > 5, 'drift still runs');
    assert.ok(!f.listeners.some((l) => l[0] === 'pointermove'), 'no pointer parallax on touch');
    m.stopAmbient();
  });
});

test('Calm and reduced motion: a static composition: no loops, no timers, no listeners', () => {
  withTimers(({ live, made }) => {
    const f = fake();
    const m = createMotion(f.doc);
    m.setMode('calm');
    m.ambient('home');
    m.focusItem({});
    assert.equal(f.calls.length, 0, 'no animation started');
    assert.equal(made(), 0, 'no timer');
    assert.equal(f.listeners.length, 0, 'no listener');
    assert.equal(live.size, 0);
  });
  const css = read('css/screens.css');
  assert.match(css, /\.app\[data-motion=calm\] \.pls\{display:none\}/, 'sprites are not shown in Calm');
});

test('hidden tab: every loop pauses, the calling card timer stops, and both resume when shown', () => {
  withTimers(({ live }) => {
    const f = fake();
    const m = createMotion(f.doc);
    f.doc.querySelector().dataset.screen = 'home';
    m.ambient('home');
    const inf = () => f.calls.filter((c) => c.o.iterations === Infinity && !c.cancelled);
    assert.ok(inf().length > 5);
    f.doc.hidden = true;
    m.hidden(true);
    assert.ok(inf().every((c) => c.paused), 'all paused');
    assert.equal(live.size, 0, 'no timer runs while hidden');
    f.doc.hidden = false;
    m.hidden(false);
    assert.ok(inf().every((c) => !c.paused), 'all resumed');
    assert.ok(live.size >= 1, 'the calling card is scheduled again');
    m.stopAmbient();
  });
});

test('hidden(false) leaves the loops frozen when the ambient screen is not the active screen (a transition in flight, or a screen change)', () => {
  withTimers(({ live }) => {
    const f = fake();
    const m = createMotion(f.doc);
    const appEl = f.doc.querySelector();
    appEl.dataset.screen = 'home';
    m.ambient('home');
    const inf = () => f.calls.filter((c) => c.o.iterations === Infinity && !c.cancelled);
    m.hidden(true);
    appEl.dataset.screen = 'dash';
    f.doc.hidden = false;
    m.hidden(false);
    assert.ok(inf().length > 5 && inf().every((c) => c.paused), 'still frozen: the active screen is dash');
    assert.equal(live.size, 0, 'no timer armed');
    m.stopAmbient();
  });
});

test('warm-up at idle skips when the active screen is not home', () => {
  const app = read('js/app.js');
  const body = app.slice(app.indexOf('function warmDash()'), app.indexOf('function prep('));
  assert.match(body, /dataset\.screen !== 'home'\) return/, 'warmDash returns early off home');
});

test('leaving home (not the active screen): nothing keeps running', () => {
  withTimers(({ live }) => {
    const f = fake();
    const m = createMotion(f.doc);
    m.ambient('home');
    m.ambient('dash');
    assert.ok(f.listeners.every((l) => l[0] !== 'pointermove'));
    assert.equal(live.size, 0);
    m.stopAmbient();
  });
});

test('markup: halftone burst element in each menu item, preloads for the two display faces', () => {
  const html = read('index.html');
  assert.equal((html.match(/class="hb"/g) || []).length, 4, 'a halftone burst in each menu item');
  assert.match(html, /<link rel="preload" href="fonts\/ArchivoBlack-400-latin\.woff2" as="font" type="font\/woff2" crossorigin>/);
  assert.match(html, /<link rel="preload" href="fonts\/BebasNeue-400-latin\.woff2" as="font" type="font\/woff2" crossorigin>/);
  assert.ok(html.indexOf('ArchivoBlack-400') < html.indexOf('rel="stylesheet"'), 'preloads sit in the head before the stylesheets');
});

test('briefing warm-up: built once per state, taken by the router prep, invalidated when the state key changes; idle scheduling has a fallback', () => {
  let built = 0;
  const w = createWarm({ build: () => { built++; } });
  assert.equal(w.take('a'), false, 'nothing warmed yet');
  w.warm('a'); w.warm('a');
  assert.equal(built, 1, 'built once');
  assert.equal(w.take('b'), false, 'another state is not served');
  assert.equal(w.take('a'), true, 'the warmed state is served');
  assert.equal(w.take('a'), false, 'and only once');
  w.warm('a');
  assert.equal(built, 2, 'a consumed warm-up can be rebuilt');
  const ran = [];
  scheduleIdle(() => ran.push('ric'), { requestIdleCallback: (f) => f() });
  scheduleIdle(() => ran.push('timer'), { setTimeout: (f) => f() });
  assert.deepEqual(ran, ['ric', 'timer']);
  const app = read('js/app.js');
  assert.match(app, /createWarm\(/, 'app.js uses it');
  assert.match(app, /mouseenter[\s\S]{0,200}warm|warm[\s\S]{0,200}mouseenter/, 'hover warms');
  assert.match(app, /'focus'[\s\S]{0,200}warm|warm[\s\S]{0,200}'focus'/, 'focus warms');
  assert.match(app, /scheduleIdle\(/, 'idle warm');
});
