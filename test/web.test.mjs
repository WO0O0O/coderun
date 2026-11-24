// Tests for the guest game's pure modules (router, model, store, comparison). The browser click-through is dev/clickthrough.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouter, kindFor, SCREENS, KINDS } from '../js/router.js';
import { buildResult, streakInfo, dayNumberOf, scenarioFor, validScenario, archiveDays, puzzleNumber, calendarDays, calendarState, lastDayOf, BACKLOG_DAYS, LAUNCH_DAY } from '../js/model.js';
import { buildComparison, POPULATION } from '../js/compare.js';
import { createStore, parseState, KEY } from '../js/store.js';
import { totalScore, allPicks } from '../engine/score.mjs';
import { shareLine } from '../engine/share.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const scenarios = JSON.parse(readFileSync(join(here, '..', 'data', 'scenarios.json'), 'utf8'));
const mkEls = () => Object.fromEntries(SCREENS.map((id) => [id, { hidden: true }]));
const visible = (els) => SCREENS.filter((id) => !els[id].hidden);

test('router: every (from, to) pair has a known transition kind', () => {
  for (const f of SCREENS) for (const t of SCREENS) assert.ok(KINDS.includes(kindFor(f, t)), `${f}>${t}`);
});

test('router: every pair works with motion disabled (instant swap, one screen visible)', async () => {
  for (const f of SCREENS) for (const t of SCREENS) {
    const els = mkEls();
    const r = createRouter({ els, motion: null });
    await r.go(f);
    const d = await r.go(t);
    assert.deepEqual(visible(els), [t]);
    assert.equal(d.used, 'instant');
  }
});

test('router: a motion layer that throws, hangs or is disabled falls back to an instant swap', async () => {
  const base = { enabled: () => true, keyFor: (k) => k, skip() {}, cleanup() {} };
  const cases = {
    throws: { ...base, run: async () => { throw new Error('boom'); } },
    hangs: { ...base, run: () => new Promise(() => {}) },
    disabled: { ...base, enabled: () => false, run: async () => { throw new Error('should not run'); } },
  };
  for (const [name, motion] of Object.entries(cases)) {
    const els = mkEls();
    const r = createRouter({ els, motion, guardMs: 40 });
    await r.go('home');
    const d = await r.go('dash');
    assert.deepEqual(visible(els), ['dash'], name);
    assert.equal(d.used, 'instant', name);
    if (name !== 'disabled') assert.ok(d.fallback, name);
  }
});

test('router: a motion layer that works is used for every pair, and cleanup runs', async () => {
  let cleaned = 0;
  const motion = { enabled: () => true, keyFor: (k) => k, skip() {}, cleanup: () => { cleaned++; }, run: async (kind, sf, st, ctx) => { assert.ok(KINDS.includes(kind)); ctx.swap(); } };
  const els = mkEls();
  const r = createRouter({ els, motion });
  await r.go('home');
  for (const t of SCREENS) { const d = await r.go(t); assert.equal(d.used, kindFor(d.from, t)); assert.deepEqual(visible(els), [t]); }
  assert.ok(cleaned > SCREENS.length);
});

test('router: a second go during a transition skips, and a click inside 300 ms after a skip is ignored', async () => {
  let t = 1000;
  let skips = 0;
  let release;
  const motion = { enabled: () => true, keyFor: (k) => k, skip: () => { skips++; release(); }, cleanup() {}, run: () => new Promise((res) => { release = res; }) };
  const els = mkEls();
  const r = createRouter({ els, motion, now: () => t });
  const p = r.go('home');
  const second = await r.go('dash');
  assert.equal(second.ignored, true);
  assert.equal(skips, 1);
  await p;
  t += 100;
  assert.equal((await r.go('dash', { fromClick: true })).ignored, true);
  t += 400;
  assert.ok(!(await r.go('dash', { fromClick: true })).ignored);
});

test('scoring shown equals the engine for 37 scenarios x 3 calls x 11 pick sets', () => {
  assert.equal(scenarios.length, 37);
  let n = 0;
  for (const sc of scenarios) {
    assert.ok(validScenario(sc), 'scenario ' + sc.day);
    for (const call of ['ship', 'wait', 'kill']) for (const picks of allPicks()) {
      const e = totalScore(sc.points, call, sc.traps, picks);
      const r = buildResult(sc, call, picks);
      assert.equal(r.total, e.total); assert.equal(r.callPts, e.call); assert.equal(r.catchPts, e.catch);
      assert.ok(r.total >= 0 && r.total <= 100);
      n++;
    }
  }
  assert.equal(n, 37 * 33);
});

test('result tags: caught, not present and missed are named truthfully', () => {
  const sc = scenarios.find((s) => s.day === 0); // Peeking, WAIT (launch day)
  assert.deepEqual(sc.traps, ['peeking']);
  const r = buildResult(sc, 'wait', ['under']);
  assert.deepEqual(r.tags.map((t) => t.id + ':' + t.state), ['under:absent', 'peeking:missed']);
  const ok = buildResult(sc, 'wait', ['peeking']);
  assert.deepEqual(ok.tags.map((t) => t.state), ['right']);
  const clean = scenarios.find((s) => s.archetype === 'Clean');
  assert.deepEqual(buildResult(clean, 'ship', ['clean']).tags.map((t) => t.state), ['right']);
  assert.deepEqual(buildResult(sc, 'wait', ['clean']).tags.map((t) => t.state), ['wrong', 'missed']);
});

test('share line: engine line is under 100 characters with no verdict word before the URL, for every outcome', () => {
  for (const sc of scenarios) for (const call of ['ship', 'wait', 'kill']) for (const picks of allPicks()) {
    const r = buildResult(sc, call, picks);
    const line = shareLine(puzzleNumber(sc.day), r.callPts, r.catchPts);
    assert.ok(line.length < 100, line.length + '');
    assert.ok(!/ship|wait|kill|peeking|under|srm|novelty/i.test(line.replace(/Ship or Wait/i, '').replace(/https?:\S+/, '')));
  }
});

test('comparison model: exact, honest, ties reported as ties, weights fixed and sum to 100', () => {
  assert.equal(POPULATION.reduce((a, t) => a + t.w, 0).toFixed(6), '1.000000');
  assert.deepEqual(POPULATION.map((t) => t.w), [0.2, 0.15, 0.15, 0.1, 0.15, 0.25]);
  for (const sc of scenarios) for (const total of [0, 14, 35, 70, 100]) {
    const c = buildComparison(sc, total);
    assert.ok(Math.abs(c.below + c.tie + c.above - 1) < 1e-9);
    assert.ok(/^(Top \d+%|Bottom \d+%|Middle of the pack)$/.test(c.head));
    if (/^Top/.test(c.head)) assert.ok(c.topN <= 50);
    if (/^Bottom/.test(c.head)) assert.ok(c.botN <= 50 && c.topN > 50);
    assert.equal(c.buckets.reduce((a, b) => a + b.share, 0).toFixed(6), '1.000000');
  }
  // a perfect score is never reported as the top 1 percent: it is the same share as the model gives it
  const top = buildComparison(scenarios.find((s) => s.day === 0), 100);
  assert.ok(top.topN >= 5, 'perfect score reads ' + top.head);
});

test('streak: counts consecutive own days, archive plays do not count, a missed day resets', () => {
  const e = (arch = false) => ({ arch });
  assert.deepEqual(streakInfo({}, 5), { current: 0, best: 0 });
  assert.deepEqual(streakInfo({ 3: e(), 4: e(), 5: e() }, 5), { current: 3, best: 3 });
  assert.deepEqual(streakInfo({ 3: e(), 4: e() }, 5), { current: 2, best: 2 }); // alive until midnight
  assert.deepEqual(streakInfo({ 1: e(), 2: e(), 4: e() }, 6), { current: 0, best: 2 });
  assert.deepEqual(streakInfo({ 4: e(true), 5: e() }, 5), { current: 1, best: 1 });
});

test('day selection: date to day number, scenario by day (no wrap), archive days cover the backlog (M4)', () => {
  const [ly, lm, ld] = LAUNCH_DAY.split('-').map(Number); // every date here derives from the one launch constant
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld, 0, 5)), 0);
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld + 2, 23, 55)), 2);
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld - 1, 12)), -1);
  assert.equal(BACKLOG_DAYS, 6);
  assert.equal(lastDayOf(scenarios), 30);
  for (let n = -6; n <= 30; n++) assert.equal(scenarioFor(scenarios, n).day, n);
  assert.equal(scenarioFor(scenarios, 31), null, 'no wrapped repeat after day 30');
  assert.equal(scenarioFor(scenarios, -7), null);
  assert.equal(scenarioFor([], 0), null);
  assert.deepEqual(archiveDays(0, 30), [-6, -5, -4, -3, -2, -1, 0]);
  assert.equal(archiveDays(2, 30).length, 9);
  assert.equal(archiveDays(30, 30).length, 37);
  assert.deepEqual(archiveDays(45, 30), archiveDays(30, 30), 'capped at the last published day');
  assert.deepEqual(archiveDays(-3, 30), [-6, -5, -4, -3]);
  assert.deepEqual(archiveDays(-7, 30), []);
});

test('streak calendar covers the backlog and labels unplayed backlog days as open (the archive word), not missed (M4)', () => {
  assert.deepEqual(calendarDays(0), [-6, -5, -4, -3, -2, -1, 0]);
  assert.deepEqual(calendarDays(2), [-4, -3, -2, -1, 0, 1, 2]);
  assert.deepEqual(calendarDays(10), [4, 5, 6, 7, 8, 9, 10]);
  assert.equal(calendarState(-3, 2, null), 'open');
  assert.equal(calendarState(-3, 2, { arch: true }), 'played');
  assert.equal(calendarState(1, 2, null), 'missed');
  assert.equal(calendarState(1, 2, { arch: false }), 'played');
  assert.equal(calendarState(2, 2, null), 'today');
  assert.equal(calendarState(2, 2, { arch: false }), 'today, played');
});

test('store: corrupt localStorage loads without throwing and is reported, never repaired', () => {
  for (const raw of ['{', 'null', '[]', '{"v":2,"days":{}}', '{"v":1}', '{"v":1,"days":[]}', '"x"', '{"v":1,"days":{"a":1,"2":{"verdict":"ship"}}}']) {
    const r = parseState(raw);
    assert.equal(r.corrupt, true, raw);
    assert.deepEqual(r.state.days, {});
  }
  assert.equal(parseState(null).corrupt, false);
});

test('store: one bad day is dropped, good days kept', () => {
  const good = { verdict: 'wait', score: 100, callPts: 70, catchPts: 30, picks: ['peeking'], puzzle: 0, arch: false, ts: 1 };
  const raw = JSON.stringify({ v: 1, days: { 4: good, 5: { ...good, score: 99 }, 6: { ...good, picks: ['clean', 'srm'] } }, prefs: { motion: 'calm', sound: 'on' } });
  const r = parseState(raw);
  assert.deepEqual(Object.keys(r.state.days), ['4']);
  assert.equal(r.corrupt, true);
  assert.equal(r.state.prefs.motion, 'calm');
});

test('store: storage that throws on access, read or write keeps the game working from memory', () => {
  const entry = { verdict: 'ship', score: 70, callPts: 70, catchPts: 0, picks: ['clean'], puzzle: 1, arch: false, ts: 1 };
  const a = createStore(() => { throw new DOMException('blocked', 'SecurityError'); });
  assert.equal(a.persistent, false);
  assert.equal(a.recordPlay(2, entry), false);
  assert.ok(a.played(2), 'kept in memory');
  const b = createStore(() => ({ getItem() { throw new Error('read'); }, setItem() {} }));
  assert.equal(b.persistent, false);
  const c = createStore(() => ({ getItem: () => null, setItem() { throw new Error('quota'); } }));
  assert.equal(c.recordPlay(2, entry), false);
  assert.equal(c.persistent, false);
  assert.ok(c.played(2));
  const mem = {};
  const d = createStore(() => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }));
  assert.equal(d.recordPlay(2, entry), true);
  assert.equal(createStore(() => ({ getItem: (k) => mem[k] ?? null, setItem() {} })).played(2).score, 70);
  assert.ok(mem[KEY]);
  assert.equal(d.recordPlay(3, { ...entry, score: 5 }), false, 'invalid entry refused');
});

test('puzzle number is offset: day -6 is #1, launch day 0 is #7, day 30 is #37, one number per day (M4)', () => {
  assert.equal(puzzleNumber(-6), 1);
  assert.equal(puzzleNumber(-1), 6);
  assert.equal(puzzleNumber(0), 7);
  assert.equal(puzzleNumber(2), 9);
  assert.equal(puzzleNumber(30), 37);
  assert.equal(new Set(Array.from({ length: 37 }, (_, i) => puzzleNumber(i - 6))).size, 37);
  assert.deepEqual(Array.from({ length: 37 }, (_, i) => puzzleNumber(i - 6)), Array.from({ length: 37 }, (_, i) => i + 1));
});

test('vercel.json: security headers (CSP self-only, HSTS with subdomains, nosniff, no framing)', () => {
  const cfg = JSON.parse(readFileSync(join(here, '..', 'vercel.json'), 'utf8'));
  const h = Object.fromEntries(cfg.headers[0].headers.map((x) => [x.key, x.value]));
  assert.match(h['Strict-Transport-Security'], /max-age=\d{8,}; includeSubDomains/);
  assert.match(h['Content-Security-Policy'], /default-src 'self'/);
  assert.match(h['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(h['Content-Security-Policy']));
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
});
