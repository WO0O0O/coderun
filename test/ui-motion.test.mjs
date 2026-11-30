// Slice Gate round 3 (home city scene, motion module, briefing screen). Pure checks: the browser proof is dev/clickthrough.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMotion, MOTION, BUDGET, ENTRANCE_PLAN } from '../js/motion.js';
import { fillHome, fillDash } from '../js/screens.js';
import { flavourFor, tablesIn, puzzleFor } from '../js/model.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, '..', f), 'utf8');
const pool = JSON.parse(read('data/puzzles.json'));

// ---------- motion: entrance plan, ambient loops, calm ----------
test('home entrance plan: skyline, title slam and menu stagger all end inside the 600 ms home budget with 80 ms to spare', () => {
  assert.ok(Array.isArray(ENTRANCE_PLAN) && ENTRANCE_PLAN.length >= 5, 'the plan names every moving part');
  for (const part of ['sky', 'far', 'mid', 'near', 'title', 'menu', 'echo']) assert.ok(ENTRANCE_PLAN.some((p) => p.name === part), part);
  for (const p of ENTRANCE_PLAN) assert.ok(p.delay >= 0 && p.dur > 0, p.name);
  const end = Math.max(...ENTRANCE_PLAN.map((p) => p.delay + (p.step || 0) * 3 + p.dur)); // the menu has four items: three steps
  assert.ok(end <= BUDGET.entrance - 80, 'entrance plan ends at ' + end + ' ms; budget ' + BUDGET.entrance);
  assert.ok(end >= 300, 'a real sequence, not a blink: ' + end);
  const menu = ENTRANCE_PLAN.find((p) => p.name === 'menu'), title = ENTRANCE_PLAN.find((p) => p.name === 'title');
  assert.ok(menu.step > 0, 'menu items stagger');
  assert.ok(menu.delay >= title.delay, 'the menu follows the title');
});

// a document where every query finds the same fake elements; each fake records its animate() calls
function fakeMotionDoc() {
  const calls = [];
  const mk = () => {
    const el = {
      style: {}, dataset: {}, hidden: false, offsetParent: {}, classList: { contains: () => false, add() {}, remove() {} },
      animate(kf, o) { const a = { kf, o, cancelled: false, paused: false, finished: Promise.resolve(), cancel() { a.cancelled = true; }, finish() {}, pause() { a.paused = true; }, play() { a.paused = false; } }; calls.push(a); return a; },
      querySelector() { return el; }, querySelectorAll() { return [el]; }, contains: () => true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 40 }),
    };
    return el;
  };
  const els = [mk(), mk(), mk(), mk(), mk(), mk()];
  const doc = { querySelector: () => els[0], querySelectorAll: () => els };
  return { doc, calls, els };
}
function withAnimate(fn) {
  const had = globalThis.Element;
  globalThis.Element = function Element() {};
  globalThis.Element.prototype.animate = () => {};
  try { return fn(); } finally { if (had === undefined) delete globalThis.Element; else globalThis.Element = had; }
}
const infinite = (calls) => calls.filter((c) => c.o && c.o.iterations === Infinity);
const SAFE = new Set(['offset', 'easing', 'composite', 'transform', 'opacity', 'translate', 'scale', 'rotate']);

test('motion module: Full runs ambient loops on home (skyline drift, searchlights, halftone, selected item) and the briefing call to action; other screens have none', () => {
  withAnimate(() => {
    const { doc, calls } = fakeMotionDoc();
    const m = createMotion(doc);
    assert.equal(typeof m.ambient, 'function');
    m.setMode('full');
    m.ambient('home');
    const home = infinite(calls);
    assert.ok(home.length >= 6, 'drift x3, beams x2, halftone, glint: ' + home.length);
    m.ambient('dash');
    const dash = infinite(calls).slice(home.length);
    assert.ok(dash.length >= 1, 'the call to action pulses: ' + dash.length);
    const before = infinite(calls).length;
    m.ambient('call');
    assert.equal(infinite(calls).length, before, 'no loop on the case screen');
    for (const c of infinite(calls)) for (const f of c.kf) for (const k of Object.keys(f)) assert.ok(SAFE.has(k), 'GPU-friendly properties only, found ' + k);
  });
});

test('motion module: Calm starts no ambient loop at all, and switching to Calm cancels the running ones', () => {
  withAnimate(() => {
    const { doc, calls } = fakeMotionDoc();
    const m = createMotion(doc);
    m.setMode('calm');
    m.ambient('home'); m.ambient('dash');
    assert.equal(infinite(calls).length, 0, 'Calm: no infinite animation');
    m.setMode('full');
    m.ambient('home');
    const live = infinite(calls);
    assert.ok(live.length > 0);
    m.setMode('calm');
    assert.ok(live.every((c) => c.cancelled), 'every loop is cancelled when Calm is chosen');
  });
});

test('motion module: the selected-item loop follows selection after settle (hover, focus, arrows all call focusItem), and stops in Calm and on leaving home', () => {
  withAnimate(() => {
    const { doc, calls, els } = fakeMotionDoc();
    const m = createMotion(doc);
    m.setMode('full');
    m.focusItem(els[1]);
    assert.equal(infinite(calls).length, 0, 'before home has settled nothing starts');
    m.ambient('home');
    const base = infinite(calls).length;
    const first = infinite(calls).slice(-2);
    m.focusItem(els[2]);
    const moved = infinite(calls).slice(base);
    assert.equal(moved.length, 2, 'glint and jitter restart on the new item');
    assert.ok(first.every((c) => c.cancelled), 'the old item loops are cancelled');
    assert.ok(moved.every((c) => !c.cancelled));
    m.setMode('calm');
    m.focusItem(els[3]);
    assert.equal(infinite(calls).length, base + 2, 'Calm: a selection change starts nothing');
    assert.ok(moved.every((c) => c.cancelled), 'Calm cancels the item loops');
    m.setMode('full');
    const n = infinite(calls).length;
    m.stopAmbient();
    m.focusItem(els[1]);
    assert.equal(infinite(calls).length, n, 'after the loops are stopped for a transition, a hover starts nothing');
    m.ambient('dash');
    const d = infinite(calls).length;
    m.focusItem(els[1]);
    assert.equal(infinite(calls).length, d, 'on another screen a selection change starts nothing');
  });
  const app = read('js/app.js');
  assert.match(app, /addEventListener\('mouseenter', \(\) => menuCur\(b\)\)/, 'hover selects');
  assert.match(app, /addEventListener\('focus', \(\) => menuCur\(b\)\)/, 'focus (and so arrow keys) selects');
  assert.match(app, /S\.motion\.focusItem\(b\)/, 'selection calls the motion module');
});

test('motion module: a hover during a transition out of home starts no loop', () => {
  withAnimate(() => {
    const { doc, calls, els } = fakeMotionDoc();
    const m = createMotion(doc);
    m.setMode('full');
    m.ambient('home');
    const n = infinite(calls).length;
    m.run('fade', els[0], els[1], {}).catch(() => {}); // loops stop synchronously; the fake DOM cannot finish the fade
    m.focusItem(els[2]);
    assert.equal(infinite(calls).length, n, 'no new loop while leaving home');
  });
});

test('motion module: a transition stops the loops, shake is a short finite animation, Calm shake does nothing, and a missing Element.animate is harmless', () => {
  withAnimate(() => {
    const { doc, calls, els } = fakeMotionDoc();
    const m = createMotion(doc);
    m.setMode('full');
    m.ambient('home');
    const live = infinite(calls);
    m.stopAmbient();
    assert.ok(live.every((c) => c.cancelled), 'stopAmbient cancels them');
    const n = calls.length;
    m.shake(els[0]);
    assert.equal(calls.length, n + 1);
    const sh = calls[calls.length - 1];
    assert.ok(Number.isFinite(sh.o.duration) && sh.o.duration <= 200 && sh.o.iterations !== Infinity, 'select shake is short and finite');
    for (const f of sh.kf) for (const k of Object.keys(f)) assert.ok(SAFE.has(k), k);
    m.setMode('calm');
    const n2 = calls.length;
    m.shake(els[0]);
    assert.equal(calls.length, n2, 'no shake in Calm');
  });
  const { doc, calls } = fakeMotionDoc();
  const m = createMotion(doc); // no Element.animate in this scope
  m.setMode('full');
  m.ambient('home'); m.shake({});
  assert.equal(calls.length, 0);
});

test('every infinite loop lives in motion.js: the style sheets hold no infinite animation except the old .breathe pill, which Calm and reduced motion switch off', () => {
  for (const f of ['css/theme.css', 'css/screens.css', 'css/editor.css']) {
    for (const line of read(f).split('\n')) if (/infinite/.test(line)) assert.match(line, /\.breathe\{animation:br /, f + ': ' + line.slice(0, 80));
  }
  assert.match(read('css/theme.css'), /\.app\[data-motion=calm\] \.breathe\{animation:none\}/);
  assert.match(read('css/theme.css'), /prefers-reduced-motion:reduce\)\{[^}]*\.breathe\{animation:none\}/);
  assert.match(read('js/motion.js'), /iterations: Infinity/);
});

test('menu hover and select: a skewed highlight bar snaps in on the current item, with no transition in Calm or reduced motion', () => {
  const css = read('css/screens.css') + read('css/theme.css');
  assert.match(css, /\.mi::after\{[^}]*transform:[^}]*skewX[^}]*scaleX\(0\)/, 'the bar starts collapsed');
  assert.match(css, /\.mi\.cur::after\{[^}]*scaleX\(1\)/, 'and snaps out on the current item');
  assert.match(css, /\.app\[data-motion=calm\] \.mi::after\{[^}]*transition:none/, 'Calm: instant');
  assert.match(css, /prefers-reduced-motion:reduce\)\{[^}]*\.mi::after\{[^}]*transition:none/, 'reduced motion: instant');
  const html = read('index.html');
  assert.equal((html.match(/class="gl" aria-hidden="true"/g) || []).length, 4, 'a glint layer in each of the four menu items');
  assert.match(read('js/app.js'), /S\.motion\.shake\(/, 'select shakes the item');
  assert.match(read('js/app.js'), /S\.motion\.ambient\(/, 'loops start when a screen settles');
});

test('motion: skyline layers animate as their own elements (HTML-level svg), not as polygons inside one svg', () => {
  const html = read('index.html');
  assert.match(html, /<div class="scene" id="scene"/, 'the scene is a div holding layer svgs');
  assert.ok(!/<svg class="scene"/.test(html));
  const css = read('css/screens.css');
  assert.match(css, /\.lyr\{[^}]*position:absolute/);
});

// ---------- copy: five cases a day ----------
test('home title box says two cases a day (S17, proposed tagline pending Daniel), not one case a day; meta, og and twitter match', () => {
  const doc = (() => { const els = { '#homeSub': {}, '#playNo': {}, '#homeNote': { hidden: true, textContent: '' } }; return { els, querySelector: (s) => els[s] }; })();
  fillHome(doc, { today: 3, last: 30, played: null, started: false, persistent: true });
  assert.ok(!/one case/i.test(doc.els['#homeSub'].textContent), doc.els['#homeSub'].textContent);
  assert.match(doc.els['#homeSub'].textContent, /Two cases a day/);
  fillHome(doc, { today: 99, last: 30, played: null, started: false, persistent: true });
  assert.ok(!/one case/i.test(doc.els['#homeSub'].textContent), 'the out-of-puzzles line too: ' + doc.els['#homeSub'].textContent);
  const html = read('index.html');
  // The tagline stays the first sentences of every description; the rest now names SQL and the audience (SEO brief).
  for (const re of [/<meta name="description" content="Steal the right rows\. Two cases a day\. [^"]*SQL[^"]*">/, /<meta property="og:description" content="Steal the right rows\. Two cases a day\. [^"]*SQL[^"]*">/, /<meta name="twitter:description" content="Steal the right rows\. Two cases a day\. [^"]*SQL[^"]*">/]) assert.match(html, re);
  assert.ok(!/One case a day/.test(html) && !/One case a day/.test(read('README.md')), 'no stale tagline');
});

// ---------- briefing: model helpers ----------
test('briefing helpers: tablesIn counts distinct tables in the day, flavourFor is generic, short, language-neutral and never an answer', () => {
  const real = pool.filter((d) => d.placeholder !== true);
  for (const d of real) {
    const names = new Set(d.cases.flatMap((c) => c.tables.map((t) => t.name)));
    assert.equal(tablesIn(d), names.size);
    assert.ok(names.size >= 1);
  }
  assert.equal(tablesIn({ v: 1, id: 'run-0001', lang: 'sql', day: -2, placeholder: true }), 0); // the pool has no placeholder left after B4: a fixture stands in
  const seen = new Set();
  for (let n = -6; n <= 40; n++) {
    const f = flavourFor({ v: 1, id: 'run-0001', lang: 'sql', day: -2 }, n); // a day with no flavour line of its own gets a generic one
    assert.ok(typeof f === 'string' && f.length >= 20 && f.length <= 90, f);
    assert.ok(!/SQL|python/i.test(f), 'language-neutral: ' + f);
    seen.add(f);
  }
  assert.ok(seen.size >= 5, 'a handful of lines rotate by day');
  assert.equal(flavourFor({ flavour: 'Tonight the books are open.' }, 3), 'Tonight the books are open.', 'a day record may carry its own line');
  assert.notEqual(flavourFor({ flavour: 'x'.repeat(200) }, 3), 'x'.repeat(200), 'an over-long line is not used');
});

// ---------- briefing: fillDash with a small fake DOM ----------
function fakeDom() {
  const ids = {};
  const node = (tag) => {
    const n = {
      tag, className: '', children: [], dataset: {}, attrs: {}, hidden: false, _t: '', _h: '', style: { setProperty() {} },
      appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() {},
      get textContent() { return this._t + this.children.map((c) => c.textContent).join(''); },
      set textContent(v) { this._t = String(v); this.children = []; },
      get innerHTML() { return this._h; }, set innerHTML(v) { this._h = String(v); this.children = []; },
      find(re) { const out = []; const walk = (x) => { if (re.test(x.className)) out.push(x); x.children.forEach(walk); }; walk(this); return out; },
    };
    return n;
  };
  return { ids, createElement: node, querySelector: (s) => (ids[s] = ids[s] || node('div')), querySelectorAll: () => [] };
}
const view = (dayN, over = {}) => { const day = puzzleFor(pool, dayN); return { day, dayN, entry: null, arch: false, streak: 3, done: 0, run: { results: [] }, ...over }; };

test('briefing: five skewed case cards with kind badge, level meter and a classified stamp; targets panel carries language, tables, run, date, streak and a flavour line', () => {
  const doc = fakeDom();
  fillDash(doc, view(1));
  const cards = doc.ids['#ctxDl'].children;
  assert.equal(cards.length, 5);
  const day = puzzleFor(pool, 1);
  cards.forEach((c, i) => {
    assert.match(c.className, /\bslab\b/);
    assert.match(c.className, /\bcard\b/);
    assert.ok(c.textContent.includes('Case ' + (i + 1)), c.textContent);
    const cs = day.cases[i];
    const badge = c.find(/\bbadge\b/)[0];
    assert.equal(badge.textContent, cs.kind === 'write' ? 'Write' : 'Read');
    assert.ok(c.textContent.includes('Level ' + cs.level), 'level text: ' + c.textContent);
    const meter = c.find(/\bmeter\b/)[0];
    assert.equal(meter.children.length, 5, 'five segments');
    assert.equal(meter.children.filter((s) => /\bon\b/.test(s.className)).length, Math.min(5, cs.level));
    assert.equal(c.find(/\bstamp\b/)[0].textContent, i === 0 ? 'Next' : 'Classified');
  });
  assert.equal(doc.ids['#tgtLang'].textContent, 'SQL');
  assert.equal(doc.ids['#tgtTables'].textContent, String(tablesIn(day)));
  assert.equal(doc.ids['#dashNo'].textContent, '#4');
  assert.match(doc.ids['#dashDate'].textContent, /27 Nov 2026/); // puzzle #4 is day 1 = LAUNCH_DAY 2026-11-26 + 1 (was 25 Nov under the earlier placeholder launch day 2026-11-24)
  assert.equal(doc.ids['#dashStreak'].textContent, '3');
  assert.equal(doc.ids['#tgtFlavour'].textContent, flavourFor(day, 1));
  assert.match(doc.ids['#dashActions'].innerHTML, /class="slab h btn cta"[^>]*data-go="call"|data-go="call"[^>]*class="slab h btn cta"/);
  assert.match(doc.ids['#dashActions'].innerHTML, /Start the run/);
});

test('briefing: progress shows on the cards (cracked, busted, next, classified) and the call to action says how many are done', () => {
  const doc = fakeDom();
  fillDash(doc, view(1, { done: 2, run: { results: ['hit', 'miss'] } }));
  const stamps = doc.ids['#ctxDl'].children.map((c) => c.find(/\bstamp\b/)[0].textContent);
  assert.deepEqual(stamps, ['Cracked', 'Busted', 'Next', 'Classified', 'Classified']);
  assert.deepEqual(doc.ids['#ctxDl'].children.map((c) => (/\bhit\b/.test(c.className) ? 'hit' : /\bmiss\b/.test(c.className) ? 'miss' : /\bcur\b/.test(c.className) ? 'cur' : '')), ['hit', 'miss', 'cur', '', '']);
  assert.match(doc.ids['#dashActions'].innerHTML, /Continue the run \(2 of 5 done\)/);
  const played = fakeDom();
  fillDash(played, view(1, { entry: { score: 4, results: ['hit', 'hit', 'miss', 'hit', 'hit'] } }));
  assert.deepEqual(played.ids['#ctxDl'].children.map((c) => c.find(/\bstamp\b/)[0].textContent), ['Cracked', 'Cracked', 'Busted', 'Cracked', 'Cracked']);
  assert.match(played.ids['#dashActions'].innerHTML, /data-view="1"/);
});

test('briefing: a placeholder day shows no fake cards, says so, and still offers the run', () => {
  const doc = fakeDom();
  const ph = { v: 1, id: 'run-0001', lang: 'sql', day: -2, placeholder: true }; // no placeholder is left in the pool after B4: a fixture stands in
  fillDash(doc, { day: ph, dayN: ph.day, entry: null, arch: true, streak: 0, done: 0, run: { results: [] } });
  assert.equal(doc.ids['#ctxDl'].children.length, 0);
  assert.match(doc.ids['#ctxQ'].textContent, /Placeholder/);
  assert.equal(doc.ids['#tgtTables'].textContent, '0');
});

test('briefing: engine and puzzle data reach the page through textContent only (cards, panel); innerHTML is left for the fixed call-to-action markup', () => {
  const sc = read('js/screens.js');
  const body = sc.slice(sc.indexOf('export function fillDash'), sc.indexOf('// An icon (fixed markup)'));
  assert.ok(body.length > 500);
  for (const line of body.split('\n')) if (/innerHTML/.test(line)) assert.match(line.trim(), /^(act|host)\.innerHTML = /, line.slice(0, 100));
  assert.ok(!/\.(title|question|query|reference)\b/.test(body.replace(/\/\/.*$/gm, '')), 'the briefing shows no case text beyond kind and level: nothing to leak');
});

test('briefing: laptop layout rules are in the style sheet (two columns, no page scroll set up by a fixed height, phone stacks)', () => {
  const css = read('css/screens.css');
  assert.match(css, /\.dash-body\{[^}]*grid-template-columns:minmax\(0,7fr\) minmax\(0,5fr\)/, 'cases left, targets right');
  const cta = css.match(/\.cta\{[^}]*font-size:clamp\((\d+)px,[^,]+,(\d+)px\)/);
  assert.ok(cta, 'the call to action has a clamp() font size in px');
  assert.ok(Number(cta[1]) >= 30, 'call to action minimum is at least 30 px: ' + cta[1]);
  assert.ok(Number(cta[2]) >= 40 && Number(cta[2]) <= 59, 'call to action maximum is 40 to 59 px: ' + cta[2]);
  assert.match(css, /@media \(max-width:1000px\)\{[^}]*\.dash-body/, 'stacks below 1000 px (already in the shared rule)');
});

test('zoom edge stays inside its 450 ms budget with the dossier cards staggering in during the zoom', () => {
  assert.ok(MOTION.zoomOut + MOTION.zoomIn <= BUDGET.zoom - 60, 'zoom plan ' + (MOTION.zoomOut + MOTION.zoomIn));
  assert.ok(MOTION.cardStep * 4 + MOTION.cardDur + MOTION.zoomOut <= BUDGET.zoom - 60, 'last card lands inside the budget');
  assert.ok(MOTION.stampDelay + MOTION.stampDur <= MOTION.cardStep * 0 + MOTION.cardDur + 20, 'stamp lands with its card');
});

// ---------- full-bleed home scene (round 3 follow-up) ----------
test('home scene is full-bleed: sized by the viewport, not the .wrap (max 1360) or the page padding; the stage no longer clips it sideways', () => {
  const css = read('css/screens.css');
  const rule = css.match(/\.scr>\.scene\{[^}]*\}/);
  assert.ok(rule, 'a .scr>.scene rule exists');
  assert.match(rule[0], /width:100vw/, 'scene is one viewport wide');
  assert.match(rule[0], /left:calc\(50% - 50vw\)/, 'and centred on the viewport');
  const stage = css.match(/\.stage\{[^}]*\}/)[0];
  assert.ok(!/overflow-x:clip/.test(stage), 'the stage must not clip the scene at the .wrap edge (.app clips at the viewport)');
  assert.match(read('css/theme.css'), /\.app\{[^}]*overflow-x:clip/, 'the page still clips sideways at the viewport: no horizontal scroll');
});
