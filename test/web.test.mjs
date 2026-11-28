// Tests for the shell's pure modules (router, model, store, scorer, share line). The browser click-through is dev/clickthrough.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouter, kindFor, SCREENS, KINDS } from '../js/router.js';
import { buildResult, streakInfo, dayNumberOf, puzzleFor, validDay, validCase, archiveDays, puzzleNumber, calendarDays, calendarState, lastDayOf, BACKLOG_DAYS, LAUNCH_DAY, langLabel } from '../js/model.js';
import { createStore, parseState, KEY } from '../js/store.js';
import { RUN_SIZE, dayScore } from '../engine/score.mjs';
import { shareLine } from '../engine/share.mjs';
import { MOTION, BUDGET } from '../js/motion.js';
import { buildScene, fillHome } from '../js/screens.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, '..', f), 'utf8');
const pool = JSON.parse(read('data/puzzles.json'));
const mkEls = () => Object.fromEntries(SCREENS.map((id) => [id, { hidden: true }]));
const visible = (els) => SCREENS.filter((id) => !els[id].hidden);

test('router: the screen list has no catch screen and keeps the rest of the shell', () => {
  assert.deepEqual(SCREENS, ['home', 'dash', 'call', 'reveal', 'share', 'arch', 'how', 'set', 'err']);
});

test('router: every (from, to) pair has a known transition kind', () => {
  for (const f of SCREENS) for (const t of SCREENS) assert.ok(KINDS.includes(kindFor(f, t)), `${f}>${t}`);
});

test('router: the slow shatter transition is gone (Slice Gate S5): the result screen uses the fast wipe, no kind and no budget is above 600 ms', () => {
  assert.ok(!KINDS.includes('shatter'));
  assert.equal(kindFor('call', 'reveal'), 'wipe');
  assert.equal(kindFor('dash', 'reveal'), 'wipe');
  assert.ok(!('shatter' in BUDGET));
  assert.ok(Math.max(...Object.values(BUDGET)) <= 600);
  assert.ok(!/shatter/i.test(read('js/motion.js') + read('js/router.js')), 'no shatter code is left');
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

test('the result splash is short: in, hold and out add up to at most 700 ms, and it has its own markup', () => {
  assert.ok(MOTION.splashIn + MOTION.splashHold + MOTION.splashOut <= 700, 'splash total');
  assert.ok(MOTION.splashIn >= 100);
  const html = read('index.html');
  for (const id of ['splash', 'spSlab', 'spWord', 'spBurst']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(read('js/motion.js'), /splash\(/);
  assert.ok(/prefers-reduced-motion|mode === 'calm'/.test(read('js/motion.js')), 'a calm path exists');
});

test('pool: 10 day records (S9: 5 cases x 10 days), day -2 to 7, unique ids, ten real days (-2 to 7) of RUN_SIZE cases, no placeholders', () => {
  assert.equal(RUN_SIZE, 5);
  assert.equal(pool.length, 10);
  assert.ok(pool.every(validDay));
  assert.equal(new Set(pool.map((d) => d.id)).size, 10);
  assert.deepEqual(pool.map((d) => d.day), [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(pool.every((d) => d.lang === 'sql'));
  const real = pool.filter((d) => d.placeholder !== true);
  assert.deepEqual(real.map((d) => d.day), [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7]);
  for (const d of real) {
    assert.equal(d.cases.length, RUN_SIZE);
    assert.ok(d.cases.every(validCase));
    const lv = d.cases.map((c) => c.level);
    assert.deepEqual(lv, [...lv].sort((a, b) => a - b));
    assert.ok(lv[RUN_SIZE - 1] > lv[0]);
    assert.deepEqual([...new Set(d.cases.map((c) => c.kind))].sort(), ['read', 'write']);
    assert.ok(d.cases.every((c) => !('hint' in c)), 'no hint');
  }
  assert.equal(new Set(real.flatMap((d) => d.cases.map((c) => c.id))).size, 10 * RUN_SIZE);
  assert.ok(pool.filter((d) => d.placeholder === true).every((d) => !('cases' in d)));
});

test('validDay and validCase: a bad record is refused, never repaired', () => {
  const day = pool.find((d) => d.day === 0);
  assert.ok(validDay(day) && validDay(pool[0]));
  const bad = [null, {}, { ...day, day: 1.5 }, { ...day, lang: '' }, { ...day, id: 5 }, { ...day, cases: day.cases.slice(0, 4) }, { ...day, cases: [...day.cases, day.cases[0]] },
    { ...day, cases: [...day.cases].reverse() }, // levels would fall
    { ...day, cases: day.cases.map((c) => ({ ...c, level: 3 })) }, // no rise
    { ...day, cases: day.cases.map((c, i) => (i === 2 ? { ...c, kind: 'quiz' } : c)) },
    { ...day, cases: day.cases.map((c, i) => (i === 0 ? { ...c, tables: [] } : c)) },
    { ...day, cases: day.cases.map((c, i) => (i === 0 ? { ...c, tables: [{ name: 'bad;name', columns: [{ name: 'a', type: 'TEXT' }], rows: [] }] } : c)) },
    { ...day, placeholder: 'yes' }, { v: 1, id: 'run-0001', lang: 'sql', day: -2, placeholder: true, cases: [] }];
  for (const b of bad) assert.equal(validDay(b), false, JSON.stringify(b).slice(0, 90));
  const c = day.cases[0], r = day.cases.find((x) => x.kind === 'read');
  for (const b of [{ ...c, check: undefined }, { ...c, check: { ...c.check, kind: 'answer' } }, { ...c, check: { ...c.check, expected: { columns: ['a'], rows: [[1, 2]] } } }, { ...c, reveal: undefined }, { ...c, reference: '' },
    { ...r, query: '' }, { ...r, check: { ...r.check, type: 'essay' } }, { ...r, check: { ...r.check, answer: 'four' } }, { ...r, check: { ...r.check, result: undefined } }, { ...c, level: 0 }, { ...c, level: 8 }]) assert.equal(validCase(b), false);
});

test('scorer: day score is the number of right cases out of RUN_SIZE (no per-attempt points)', () => {
  assert.equal(dayScore(['hit', 'miss', 'hit', 'hit', 'miss']), 3);
  assert.throws(() => dayScore(['hit']), /results/i);
});

test('buildResult: a played day gives score, total and the results', () => {
  const r = buildResult({ results: ['hit', 'miss', 'hit', 'hit', 'hit'], score: 4, runs: 9 });
  assert.deepEqual(r, { score: 4, total: RUN_SIZE, results: ['hit', 'miss', 'hit', 'hit', 'hit'] });
});

test('share line: under 100 characters, no query text, one tile per case, names the language and number', () => {
  const l = shareLine(8, ['hit', 'hit', 'miss', 'hit', 'hit']);
  const rows = l.split('\n');
  assert.equal(rows[0], 'QUIPU SQL #8  4/5');
  assert.equal(rows[1], '■■□■■');
  assert.match(rows[2], /^https:\/\/quipu\.wo0\.dev$/);
  assert.ok(l.length < 100);
  assert.equal(shareLine(3, ['miss', 'miss', 'miss', 'miss', 'miss'], 'PY').split('\n')[0], 'QUIPU PY #3  0/5', 'the language is a label');
  assert.equal(shareLine(3, ['hit', 'hit', 'hit', 'hit', 'hit']).split('\n')[0], 'QUIPU SQL #3  5/5');
  assert.throws(() => shareLine(3, ['hit']), /results/i);
});

const play = (o = {}) => ({ results: ['hit', 'hit', 'miss', 'hit', 'miss'], score: 3, runs: 7, puzzle: 7, arch: false, ts: 1, ...o });

test('language hooks: a py day validates, the label comes from lang, and a py store keeps the sql days', () => {
  const py = { ...pool[0], id: 'run-py-0001', lang: 'py' };
  assert.ok(validDay(py));
  assert.equal(langLabel('sql'), 'SQL');
  assert.equal(langLabel('py'), 'PY');
  const mem = {};
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const sql = createStore(io);
  assert.equal(sql.recordPlay(2, play()), true);
  const pyStore = createStore(io, 'py');
  assert.deepEqual(pyStore.days(), {}, 'a new language starts empty');
  assert.equal(pyStore.notice, null, 'a missing language is not corruption');
  assert.equal(pyStore.recordPlay(2, play({ results: ['hit', 'hit', 'hit', 'hit', 'hit'], score: 5 })), true);
  const back = JSON.parse(mem[KEY]);
  assert.equal(back.langs.sql.days[2].score, 3, 'sql day kept');
  assert.equal(back.langs.py.days[2].score, 5, 'py day stored under its own language');
  assert.equal(createStore(io).played(2).score, 3);
  assert.equal(createStore(io, 'py').played(2).score, 5);
  assert.equal(parseState(JSON.stringify({ v: 1, langs: { 'PY!': { days: {} } } })).corrupt, true, 'a bad language key is dropped as corrupt');
});

test('store: other languages and unknown top-level keys survive a save verbatim, even if they are invalid for the SQL shape', () => {
  const py = { days: { 3: { weird: true, tries: 'not-an-array' } }, meta: { x: 1 } };
  const mem = { [KEY]: JSON.stringify({ v: 1, future: { a: [1, 2] }, langs: { py, sql: { days: {} } }, seenStrip: true, prefs: { motion: 'calm', sound: 'off' } }) };
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const st = createStore(io);
  assert.equal(st.notice, null, 'the python entry is not judged by the SQL rules');
  assert.equal(st.recordPlay(2, play()), true);
  const back = JSON.parse(mem[KEY]);
  assert.deepEqual(back.langs.py, py, 'python data kept verbatim');
  assert.deepEqual(back.future, { a: [1, 2] }, 'unknown top-level key kept');
  assert.equal(back.langs.sql.days[2].score, 3);
  assert.equal(back.seenStrip, true);
});

test('store: the language name is checked (lower case letters, 2 to 8)', () => {
  for (const bad of ['', 'S', 'PY!', 'sql ', '__proto__', 'abcdefghi', 5, null]) {
    assert.throws(() => createStore(() => ({ getItem: () => null, setItem() {} }), bad), /language/i, String(bad));
    assert.throws(() => parseState(null, bad), /language/i, String(bad));
  }
  assert.doesNotThrow(() => createStore(() => ({ getItem: () => null, setItem() {} }), 'py'));
});

test('store: a run in progress is kept per day (so a reload cannot give a case back), validated, and cleared when the day is recorded', () => {
  const mem = {};
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const a = createStore(io);
  assert.equal(a.open(3), null);
  assert.equal(a.setOpen(3, ['hit', 'miss']), true);
  assert.deepEqual(createStore(io).open(3), ['hit', 'miss']);
  assert.equal(a.setOpen(3, ['hit', 'zap']), false, 'invalid progress refused');
  assert.equal(a.setOpen(3, ['hit', 'hit', 'hit', 'hit', 'hit']), false, 'a finished run is not progress');
  assert.equal(a.setOpen(2.5, ['hit']), false);
  assert.equal(a.recordPlay(3, play()), true);
  assert.equal(createStore(io).open(3), null, 'cleared when the day is recorded');
  const left = JSON.parse(mem[KEY]).langs.sql.open;
  assert.equal(left === undefined || Object.keys(left).length === 0, true, 'no leftovers');
  const bad = JSON.stringify({ v: 1, langs: { sql: { days: {}, open: { 4: ['hit', 'zap'] } } } });
  const r = parseState(bad);
  assert.equal(r.corrupt, true);
  assert.equal(r.state.langs.sql.open && r.state.langs.sql.open[4], undefined);
});

test('store: switching days never resets a run in progress (one answer per case, whatever the order of days)', () => {
  const mem = {};
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const a = createStore(io);
  a.setOpen(5, ['hit', 'miss']); // day A, two cases answered
  a.setOpen(2, ['miss']); // the player opens archive day B and answers one
  assert.deepEqual(a.open(5), ['hit', 'miss'], 'A is still two cases in, answered cases stay locked');
  assert.deepEqual(a.open(2), ['miss']);
  a.setOpen(5, ['hit', 'miss', 'hit']); // back to A
  assert.deepEqual(a.open(2), ['miss'], 'B is untouched by progress on A');
  const b = createStore(io); // the same after a reload
  assert.deepEqual(b.open(5), ['hit', 'miss', 'hit']);
  assert.deepEqual(b.open(2), ['miss']);
  assert.equal(b.recordPlay(2, play()), true);
  assert.deepEqual(createStore(io).open(5), ['hit', 'miss', 'hit'], 'finishing B leaves A alone');
  assert.equal(createStore(io).open(2), null);
  assert.equal(parseState(mem[KEY]).corrupt, false);
});

test('store: a returned open run is a copy', () => {
  const a = createStore(() => ({ getItem: () => null, setItem() {} }));
  a.setOpen(1, ['hit']);
  a.open(1).push('miss');
  assert.deepEqual(a.open(1), ['hit']);
});

test('store: the saved open runs are validated field by field, hostile values included; a bad run is dropped, a good one beside it kept', () => {
  const mk = (open) => JSON.stringify({ v: 1, langs: { sql: { days: {}, open } } });
  const bads = [
    { 3: ['hit', 'zap'] }, { 3: 'hit' }, { 3: null }, { 3: { 0: 'hit' } }, { 3: ['hit', 'hit', 'hit', 'hit', 'hit'] }, { 3: ['hit', 'hit', 'hit', 'hit', 'hit', 'hit'] },
    { x: ['hit'] }, { '2.5': ['hit'] }, { '03': ['hit'] }, { '-0': ['hit'] }, { '5000': ['hit'] }, { '-5000': ['hit'] }, { '': ['hit'] },
    { constructor: ['hit'] }, JSON.parse('{"__proto__": ["hit"]}'), ['hit'], 'hit', 7, null, true,
    { day: 3, results: ['hit', 'zap'] }, { day: 'x', results: ['hit'] }, { day: 3 },
  ];
  for (const bad of bads) {
    const r = parseState(mk(bad));
    assert.equal(r.corrupt, true, 'reported: ' + JSON.stringify(bad));
    const op = r.state.langs.sql.open;
    assert.deepEqual(op === undefined ? [] : Object.keys(op), [], 'nothing kept: ' + JSON.stringify(bad));
    assert.equal({}.hit, undefined, 'no prototype pollution');
  }
  const mix = parseState(mk({ 3: ['hit', 'zap'], 4: ['miss', 'hit'], x: ['hit'] }));
  assert.equal(mix.corrupt, true);
  assert.deepEqual(mix.state.langs.sql.open, { 4: ['miss', 'hit'] }, 'the good run beside the bad ones is kept');
  const ok = parseState(mk({ 3: [], 4: ['miss'], '-1': ['hit', 'hit', 'miss', 'hit'] }));
  assert.equal(ok.corrupt, false);
  assert.deepEqual(ok.state.langs.sql.open, { 3: [], 4: ['miss'], '-1': ['hit', 'hit', 'miss', 'hit'] });
  assert.equal(parseState(mk({})).corrupt, false, 'an empty map is valid');
  const many = {}; for (let i = 0; i < 500; i++) many[i] = ['hit'];
  assert.equal(Object.keys(parseState(mk(many)).state.langs.sql.open || {}).length <= 400, true, 'capped like the days');
});

test('store: an open run for a day that is already played is dropped on load (the played day wins)', () => {
  const raw = JSON.stringify({ v: 1, langs: { sql: { days: { 3: play() }, open: { 3: ['hit'], 4: ['miss'] } } } });
  const r = parseState(raw);
  assert.deepEqual(r.state.langs.sql.open, { 4: ['miss'] });
});

test('store: the single-slot open run of the earlier format ({ day, results }) is read into the per-day shape, and saved in the new one', () => {
  const mem = { [KEY]: JSON.stringify({ v: 1, langs: { sql: { days: {}, open: { day: 7, results: ['hit', 'miss'] } } } }) };
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const a = createStore(io);
  assert.equal(a.notice, null, 'the old shape is not corruption');
  assert.deepEqual(a.open(7), ['hit', 'miss']);
  a.setOpen(8, ['miss']);
  assert.deepEqual(JSON.parse(mem[KEY]).langs.sql.open, { 7: ['hit', 'miss'], 8: ['miss'] });
});

test('store: other languages and unknown keys are kept verbatim when open runs are saved', () => {
  const other = { days: { 1: { anything: true } }, open: { day: 1, results: ['x'] }, extra: [1, 2] };
  const mem = { [KEY]: JSON.stringify({ v: 1, langs: { sql: { days: {} }, py: other }, future: { a: 1 }, prefs: { motion: 'auto', sound: 'off' } }) };
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const a = createStore(io);
  a.setOpen(2, ['hit']);
  a.setOpen(3, ['miss']);
  const o = JSON.parse(mem[KEY]);
  assert.deepEqual(o.langs.py, other);
  assert.deepEqual(o.future, { a: 1 });
  assert.deepEqual(o.langs.sql.open, { 2: ['hit'], 3: ['miss'] });
});

test('streak: counts consecutive own days, archive plays do not count, a missed day resets', () => {
  const e = (arch = false) => ({ arch });
  assert.deepEqual(streakInfo({}, 5), { current: 0, best: 0 });
  assert.deepEqual(streakInfo({ 3: e(), 4: e(), 5: e() }, 5), { current: 3, best: 3 });
  assert.deepEqual(streakInfo({ 3: e(), 4: e() }, 5), { current: 2, best: 2 }); // alive until midnight
  assert.deepEqual(streakInfo({ 1: e(), 2: e(), 4: e() }, 6), { current: 0, best: 2 });
  assert.deepEqual(streakInfo({ 4: e(true), 5: e() }, 5), { current: 1, best: 1 });
});

test('streak: a day counts when the run was played, whatever the score (0 of 5 still extends it)', () => {
  const e = (score) => ({ arch: false, score, results: ['miss', 'miss', 'miss', 'miss', 'miss'] });
  assert.deepEqual(streakInfo({ 3: e(0), 4: e(5), 5: e(1) }, 5), { current: 3, best: 3 });
});

test('day selection: date to day number, day record by day (no wrap), archive days cover the backlog', () => {
  const [ly, lm, ld] = LAUNCH_DAY.split('-').map(Number); // every date here derives from the one launch constant
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld, 0, 5)), 0);
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld + 2, 23, 55)), 2);
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld - 1, 12)), -1);
  assert.equal(BACKLOG_DAYS, 2);
  assert.equal(lastDayOf(pool), 7);
  for (let n = -2; n <= 7; n++) assert.equal(puzzleFor(pool, n).day, n);
  assert.equal(puzzleFor(pool, 8), null, 'no wrapped repeat after day 7');
  assert.equal(puzzleFor(pool, -3), null);
  assert.equal(puzzleFor([], 0), null);
  assert.deepEqual(archiveDays(0, 7), [-2, -1, 0]);
  assert.equal(archiveDays(2, 7).length, 5);
  assert.equal(archiveDays(7, 7).length, 10);
  assert.deepEqual(archiveDays(45, 7), archiveDays(7, 7), 'capped at the last published day');
  assert.deepEqual(archiveDays(-1, 7), [-2, -1]);
  assert.deepEqual(archiveDays(-3, 7), []);
});

test('streak calendar covers the backlog and labels unplayed backlog days as open, not missed', () => {
  assert.deepEqual(calendarDays(0), [-2, -1, 0]);
  assert.deepEqual(calendarDays(2), [-2, -1, 0, 1, 2]);
  assert.deepEqual(calendarDays(10), [4, 5, 6, 7, 8, 9, 10]);
  assert.equal(calendarState(-2, 2, null), 'open');
  assert.equal(calendarState(-2, 2, { arch: true }), 'played');
  assert.equal(calendarState(1, 2, null), 'missed');
  assert.equal(calendarState(1, 2, { arch: false }), 'played');
  assert.equal(calendarState(2, 2, null), 'today');
  assert.equal(calendarState(2, 2, { arch: false }), 'today, played');
});

test('store: the key is quipu.v1 and the shape is v1 with langs.sql.days', () => {
  assert.equal(KEY, 'quipu.v1');
  const s = parseState(null).state;
  assert.deepEqual(Object.keys(s).sort(), ['langs', 'prefs', 'seenStrip', 'v']);
  assert.deepEqual(s.langs, { sql: { days: {} } });
});

test('store: a preview save under the old rowheist.v1 key is copied to quipu.v1 once and the old key is deleted', () => {
  const mem = { 'rowheist.v1': JSON.stringify({ v: 1, langs: { sql: { days: { 4: play() } } }, seenStrip: true, prefs: { motion: 'calm', sound: 'on' } }) };
  const ls = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };
  const s = createStore(() => ls);
  assert.equal(s.played(4).score, 3, 'old save is read');
  assert.equal(s.state.prefs.motion, 'calm');
  assert.ok(mem['quipu.v1'], 'copied to the new key');
  assert.equal('rowheist.v1' in mem, false, 'old key deleted after the copy');
  assert.equal(createStore(() => ls).played(4).score, 3, 'second load reads the new key');
});

test('store: the new key wins when both keys exist, and the old key is left alone', () => {
  const mem = { 'quipu.v1': JSON.stringify({ v: 1, langs: { sql: { days: { 5: play({ score: 3 }) } } }, seenStrip: false, prefs: { motion: 'auto', sound: 'off' } }), 'rowheist.v1': JSON.stringify({ v: 1, langs: { sql: { days: { 4: play() } } } }) };
  const ls = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };
  const s = createStore(() => ls);
  assert.ok(s.played(5));
  assert.equal(s.played(4), null);
});

test('store: an old key that is corrupt is not copied and storage without removeItem still works', () => {
  const mem = { 'rowheist.v1': '{' };
  const ls = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const s = createStore(() => ls);
  assert.deepEqual(s.days(), {});
  assert.equal('quipu.v1' in mem, false);
  const mem2 = { 'rowheist.v1': JSON.stringify({ v: 1, langs: { sql: { days: { 4: play() } } } }) };
  const s2 = createStore(() => ({ getItem: (k) => mem2[k] ?? null, setItem: (k, v) => { mem2[k] = v; } }));
  assert.ok(s2.played(4));
});

test('store: corrupt localStorage loads without throwing and is reported, never repaired', () => {
  for (const raw of ['{', 'null', '[]', '{"v":2,"langs":{}}', '{"v":1}', '{"v":1,"langs":[]}', '"x"', '{"v":1,"langs":{"sql":{"days":{"a":1,"2":{"results":[]}}}}}']) {
    const r = parseState(raw);
    assert.equal(r.corrupt, true, raw);
    assert.deepEqual(r.state.langs.sql.days, {});
  }
  assert.equal(parseState(null).corrupt, false);
});

test('store: one bad day is dropped, good days kept, prefs kept', () => {
  const miss5 = ['miss', 'miss', 'miss', 'miss', 'miss'];
  const raw = JSON.stringify({ v: 1, langs: { sql: { days: { 4: play(), 5: play({ score: 4 }), 6: play({ results: ['hit', 'zap', 'hit', 'hit', 'hit'] }), 7: play({ results: ['hit'] }), 8: play({ results: miss5, score: 0 }) } } }, prefs: { motion: 'calm', sound: 'on' } });
  const r = parseState(raw);
  assert.deepEqual(Object.keys(r.state.langs.sql.days), ['4', '8']);
  assert.equal(r.corrupt, true);
  assert.equal(r.state.prefs.motion, 'calm');
});

test('store: stored score, results and runs are coerced: markup, wrong types and out-of-range values are dropped before any screen sees them', () => {
  const good = play();
  const tampered = {
    4: good,
    5: { ...good, score: '<img src=x onerror=alert(1)>' },
    6: { ...good, results: ['<i>', 'hit', 'hit', 'hit', 'hit'] },
    7: { ...good, score: 3.5 },
    8: { ...good, runs: '9<b>' },
    9: { ...good, score: 1e9 },
    10: { ...good, results: 'hit,hit,miss,hit,miss' },
    11: { ...good, runs: -1 },
    12: { ...good, puzzle: 99999 },
  };
  const r = parseState(JSON.stringify({ v: 1, langs: { sql: { days: tampered } } }));
  assert.deepEqual(Object.keys(r.state.langs.sql.days), ['4']);
  assert.equal(r.corrupt, true);
  const e = r.state.langs.sql.days[4];
  assert.ok(Number.isInteger(e.score) && e.score >= 0 && e.score <= RUN_SIZE && e.results.length === RUN_SIZE && Number.isInteger(e.runs));
});

test('store: storage that throws on access, read or write keeps the game working from memory', () => {
  const a = createStore(() => { throw new DOMException('blocked', 'SecurityError'); });
  assert.equal(a.persistent, false);
  assert.equal(a.recordPlay(2, play()), false);
  assert.ok(a.played(2), 'kept in memory');
  const b = createStore(() => ({ getItem() { throw new Error('read'); }, setItem() {} }));
  assert.equal(b.persistent, false);
  const c = createStore(() => ({ getItem: () => null, setItem() { throw new Error('quota'); } }));
  assert.equal(c.recordPlay(2, play()), false);
  assert.equal(c.persistent, false);
  assert.ok(c.played(2));
  const mem = {};
  const d = createStore(() => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }));
  assert.equal(d.recordPlay(2, play()), true);
  assert.equal(createStore(() => ({ getItem: (k) => mem[k] ?? null, setItem() {} })).played(2).score, 3);
  assert.ok(mem[KEY]);
  assert.equal(d.recordPlay(3, play({ score: 5 })), false, 'invalid entry refused');
});

test('puzzle number is offset: day -2 is #1, launch day 0 is #3, day 7 is #10, one number per day', () => {
  assert.equal(puzzleNumber(-2), 1);
  assert.equal(puzzleNumber(-1), 2);
  assert.equal(puzzleNumber(0), 3);
  assert.equal(puzzleNumber(2), 5);
  assert.equal(puzzleNumber(7), 10);
  assert.deepEqual(Array.from({ length: 10 }, (_, i) => puzzleNumber(i - 2)), Array.from({ length: 10 }, (_, i) => i + 1));
});

test('vercel.json: security headers (CSP self-only, HSTS with subdomains, nosniff, no framing)', () => {
  const cfg = JSON.parse(read('vercel.json'));
  const h = Object.fromEntries(cfg.headers[0].headers.map((x) => [x.key, x.value]));
  assert.match(h['Strict-Transport-Security'], /max-age=\d{8,}; includeSubDomains/);
  assert.match(h['Content-Security-Policy'], /default-src 'self'/);
  assert.match(h['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.ok(!/'unsafe-inline'|'unsafe-eval'/.test(h['Content-Security-Policy']), "only 'wasm-unsafe-eval' is allowed, never 'unsafe-eval'");
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
});

test('brand-level copy is language-neutral: SQL appears only as a language label (title, meta, home line, privacy intro, 404)', () => {
  const html = read('index.html');
  const metas = [...html.matchAll(/<title>([^<]*)<|<meta [^>]*content="([^"]*)"/g)].map((m) => m[1] || m[2]).join(' | ');
  // Changed on purpose (SEO brief, see research/seo-geo-audit.md): the title and descriptions now name SQL, daily, game and the audience, because a search or answer engine cannot match a query it cannot read. The in-game lines below stay language-neutral.
  assert.ok(/SQL/.test(metas) && /daily/i.test(metas), 'title and meta name SQL and daily: ' + metas);
  assert.ok(/Steal the right rows\. Five cases a day\./.test(metas), 'tagline (S12, approved)');
  const homeSub = read('js/screens.js').match(/#homeSub'\)\.textContent = ([^\n]*)/)[1];
  assert.ok(!/SQL/i.test(homeSub), homeSub);
  assert.ok(!/SQL/i.test(read('privacy.html').split('<h2>')[0]), 'privacy intro names a language');
  assert.ok(!/SQL/i.test(read('404.html')));
  assert.ok(!/SQL/.test(read('package.json')));
});

test('the shell holds no A/B-test game logic or wording (M0 strip proof)', () => {
  const files = ['index.html', 'privacy.html', '404.html', 'js/app.js', 'js/model.js', 'js/screens.js', 'js/store.js', 'js/router.js', 'js/motion.js', 'engine/score.mjs', 'engine/share.mjs', 'css/screens.css', 'css/theme.css', 'css/page.css', 'css/editor.css', 'data/puzzles.json', 'package.json'];
  const bad = /coderun|Ship or Wait|shiporwait|scenario|A\/B|\b(SHIP|KILL)\b|peeking|underpowered|p-value|sow\.v1|sow:|__sowNow/i;
  for (const f of files) assert.ok(!bad.test(read(f)), f + ' still holds ' + (read(f).match(bad) || [''])[0]);
});

test('result grids and error text are written with textContent only: renderGrid, fillCall puzzle parts and the run code never use innerHTML for engine or puzzle data', () => {
  const sc = read('js/screens.js');
  const grid = sc.slice(sc.indexOf('export function renderGrid'), sc.indexOf('export function fillCall'));
  assert.ok(grid.length > 200 && !/innerHTML|insertAdjacentHTML|outerHTML/.test(grid), 'renderGrid');
  const call = sc.slice(sc.indexOf('export function fillCall'), sc.indexOf('export function fillReveal'));
  assert.ok(call.length > 300 && !/innerHTML|insertAdjacentHTML/.test(call), 'fillCall');
  const rev = sc.slice(sc.indexOf('export function fillReveal'), sc.indexOf('export function fillShare'));
  assert.ok(rev.length > 300 && !/innerHTML|insertAdjacentHTML/.test(rev), 'fillReveal builds the case list with textContent');
  const app = read('js/app.js');
  const run = app.slice(app.indexOf('// ---- real play'), app.indexOf('function viewResult'));
  assert.ok(run.length > 500 && !/innerHTML|insertAdjacentHTML/.test(run), 'run code');
});

test('keyboard and focus: the Esc-then-Tab flag clears on blur; no focus ring on load until the first key (Slice Gate S2); the next case takes focus', () => {
  const app = read('js/app.js');
  assert.match(app, /\$\('#pzEditor'\)\.addEventListener\('blur', \(\) => \{ escArmed = false; \}\)/);
  assert.match(app, /classList\.add\('noring'\)/, 'the ring is hidden on load');
  assert.match(app, /classList\.remove\('noring'\)/, 'and comes back on the first key');
  assert.match(app, /addEventListener\('keydown'[^;]*noring|function showRing/, 'first key shows the ring');
  assert.match(read('css/theme.css'), /\.noring:focus-visible\s*\{[^}]*outline:\s*none/);
  assert.match(app, /function focusCase[\s\S]*?(pzEditor|pzAnswer)[\s\S]*?\.focus\(/, 'a new case focuses its input');
});

test('home layout (Slice Gate S7): title box top-left, menu bottom-left, the scene fills the sky above the old horizon', () => {
  const css = read('css/screens.css');
  assert.match(css, /\.menu\{[^}]*margin-top:auto/, 'the menu is pushed to the bottom of the home screen');
  assert.match(css, /\.brand\{[^}]*align-self:flex-start/, 'the title box sits top-left');
  assert.match(css, /\.note-line\{[^}]*background:var\(--black\)/, 'the note is a solid panel (readable over the art)');
  assert.match(css, /\.home\{[^}]*padding-top:(\d+)px/);
  assert.ok(Number(css.match(/\.home\{[^}]*padding-top:(\d+)px/)[1]) <= 32, 'title box top within 32 px of the header');
});

// Pure geometry of the home scene: the horizontal extent painted at a given height of the 1600 x 900 view box (union of the polygon cuts).
// cls: only polygons whose attributes match (the towers, not the ground).
function paintedAt(y, x0 = 0, x1 = 1600, cls = null) {
  const el = { innerHTML: '' };
  buildScene(el);
  const iv = [];
  for (const m of el.innerHTML.matchAll(/<polygon([^>]*)points="([^"]+)"/g)) {
    if (cls && !cls.test(m[1])) continue;
    const pts = m[2].trim().split(/\s+/).map((p) => p.split(',').map(Number));
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y && by >= y) || (by <= y && ay >= y)) xs.push(ay === by ? ax : ax + ((y - ay) / (by - ay)) * (bx - ax), ay === by ? bx : ax);
    }
    if (xs.length) iv.push([Math.max(x0, Math.min(...xs)), Math.min(x1, Math.max(...xs))]);
  }
  iv.sort((a, b) => a[0] - b[0]);
  let tot = 0, end = -Infinity;
  for (const [a, b] of iv) { if (b <= a) continue; const s = Math.max(a, end); if (b > s) { tot += b - s; end = b; } }
  return tot / (x1 - x0);
}

test('home scene (Slice Gate round 3): a skyline with sky showing: many small towers in depth layers, vanishing point kept', () => {
  const el = { innerHTML: '' };
  buildScene(el);
  const h = el.innerHTML;
  assert.ok((h.match(/<svg class="lyr/g) || []).length >= 5, 'the scene is split into layers (sky, halftone, ground, three tower layers) so each can move alone');
  const faces = [...h.matchAll(/<polygon class="t (d\d)[^"]*" points="([^"]+)"/g)].map((m) => ({ d: m[1], p: m[2].trim().split(/\s+/).map((q) => q.split(',').map(Number)) }));
  assert.ok(faces.length >= 150, 'many towers, not a few slabs: ' + faces.length);
  assert.ok(new Set(faces.map((f) => f.d)).size >= 5, 'at least 5 depth rows');
  for (const f of faces) {
    const w = f.p[1][0] - f.p[0][0], ht = f.p[0][1] - f.p[3][1];
    assert.ok(w <= 110, 'tower width in view units (7% of the 1600 view): ' + w);
    assert.ok(ht <= 540, 'tower height (60% of the 900 view): ' + ht);
  }
  const top = Math.min(...faces.map((f) => Math.min(...f.p.map((q) => q[1]))));
  assert.ok(top >= 160, 'sky shows: no tower reaches the top fifth of the view (highest top ' + top + ')');
  assert.match(h, /<rect class="sky"/, 'the sky is painted, never black');
  assert.match(h, /<polygon class="gnd"/, 'the ground plane is painted');
  const vp = read('js/screens.js').match(/const VX = (\d+), VY = (\d+)/);
  const vx = Number(vp[1]), vy = Number(vp[2]);
  assert.ok(vy >= 380 && vy <= 560, 'horizon in the middle of the view, not at the top: ' + vy);
  const conv = [...h.matchAll(/<line class="gl" x1="(-?\d+)" y1="(-?\d+)"/g)].filter((m) => Number(m[1]) === vx && Number(m[2]) === vy);
  assert.ok(conv.length >= 10, 'street lines converge on the vanishing point: ' + conv.length);
  const only = /class="t /;
  assert.equal(paintedAt(80, 0, 1600, only), 0, 'top of the view is sky');
  assert.equal(paintedAt(120, 0, 800, only), 0, 'sky above the title box too');
  assert.ok(paintedAt(vy - 40, 0, 1600, only) >= 0.4, 'a dense skyline just above the horizon: ' + paintedAt(vy - 40, 0, 1600, only).toFixed(2));
  assert.ok(paintedAt(vy + 150, 0, 1600, null) >= 0.99, 'ground and near towers fill the lower part (the menu has art under it)');
});

test('home note: a first-time visitor (nothing saved) and a valid saved store show no notice', () => {
  const doc = (() => { const els = { '#homeSub': {}, '#playNo': {}, '#homeNote': { hidden: true, textContent: '' } }; return { els, querySelector: (s) => els[s] }; })();
  const v = { today: 3, last: 30, played: null, started: false };
  const fresh = createStore(() => ({ getItem: () => null, setItem() {} }));
  assert.equal(fresh.notice, null);
  fillHome(doc, { ...v, notice: fresh.notice, persistent: fresh.persistent });
  assert.equal(doc.els['#homeNote'].hidden, true);
  assert.equal(doc.els['#homeNote'].textContent, '');
  fillHome(doc, { ...v, notice: 'corrupt', persistent: true });
  assert.equal(doc.els['#homeNote'].hidden, false, 'real corruption is still reported');
});

test('store: a valid current-format store never raises the corrupt notice, whatever it holds', () => {
  const mem = {};
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const a = createStore(io);
  const combos = [];
  for (let n = 0; n < 12; n++) combos.push(Array.from({ length: RUN_SIZE }, (_, i) => ((n >> i) & 1 ? 'hit' : 'miss')));
  combos.forEach((results, n) => assert.equal(a.recordPlay(n, play({ results, score: dayScore(results), arch: n % 3 === 0, puzzle: n })), true));
  a.setOpen(12, ['hit', 'miss']);
  a.setPref('motion', 'calm');
  a.markStripSeen();
  const b = createStore(io);
  assert.equal(b.notice, null);
  assert.equal(parseState(mem[KEY]).corrupt, false);
  assert.equal(Object.keys(b.days()).length, 12);
  assert.deepEqual(b.open(12), ['hit', 'miss']);
});

// The format before the 5-case run (M1c): attempts, tries, hint, solved. Daniel's browser still held this.
const oldEntry = (o = {}) => ({ solved: true, attempts: 2, score: 80, hint: false, tries: ['miss', 'hit'], runs: 3, puzzle: 1, arch: false, ts: 1, ...o });

test('store: a saved day in the pre-5-case format is dropped without the corrupt notice (pre-launch dev data); current days beside it are kept', () => {
  const raw = JSON.stringify({ v: 1, langs: { sql: { days: { 0: oldEntry(), 1: oldEntry({ solved: false, attempts: 5, score: 0, tries: ['miss', 'miss', 'miss', 'miss', 'miss'] }), 2: play() } } }, prefs: { motion: 'calm', sound: 'off' } });
  const r = parseState(raw);
  assert.equal(r.corrupt, false, 'old format is not corruption');
  assert.deepEqual(Object.keys(r.state.langs.sql.days), ['2']);
  assert.equal(r.state.prefs.motion, 'calm');
  const st = createStore(() => ({ getItem: () => raw, setItem() {} }));
  assert.equal(st.notice, null);
});

test('store: the old-format exemption is narrow: a record that mixes both shapes, or is broken in any other way, is still corrupt', () => {
  const bad = [
    { ...oldEntry(), results: ['x'] },
    oldEntry({ tries: 'miss,hit' }),
    { results: [], score: 0 },
    { attempts: 2 },
    'text',
  ];
  for (const e of bad) assert.equal(parseState(JSON.stringify({ v: 1, langs: { sql: { days: { 0: e } } } })).corrupt, true, JSON.stringify(e));
});


// ---- Skip (decision S14) ----
test('skip: a skipped case is stored as a miss in the open run and in the finished day, per day, and survives a reload (characterisation: the store needs no new type)', () => {
  const mem = {};
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const a = createStore(io);
  assert.equal(a.setOpen(5, ['hit', 'miss']), true); // case 2 skipped
  assert.equal(a.setOpen(2, ['miss']), true); // another day opened, case 1 skipped there
  const b = createStore(io); // reload
  assert.deepEqual(b.open(5), ['hit', 'miss'], 'the skip is still there after a reload');
  assert.deepEqual(b.open(2), ['miss'], 'switching days does not undo it');
  assert.equal(b.recordPlay(5, play({ results: ['hit', 'miss', 'miss', 'hit', 'miss'], score: 2 })), true);
  assert.equal(createStore(io).played(5).score, 2);
  assert.equal(parseState(mem[KEY]).corrupt, false);
});

test('skip: the page has an in-page confirmation (Skip, then Yes or No), wired in app.js, and no browser dialog anywhere in js/', () => {
  const html = read('index.html'), app = read('js/app.js');
  for (const id of ['pzSkip', 'pzSkipAsk', 'pzSkipYes', 'pzSkipNo']) assert.ok(html.includes('id="' + id + '"'), id + ' in index.html');
  assert.ok(/id="pzSkipAsk"[^>]*\bhidden\b/.test(html), 'the confirmation starts hidden');
  assert.ok(/id="pzSkipAsk"[^>]*role="group"/.test(html), 'the confirmation is a labelled group for screen readers');
  assert.ok(/skipCase/.test(app), 'app.js calls skipCase');
  for (const f of ['app.js', 'screens.js', 'motion.js', 'router.js']) assert.ok(!/\b(confirm|alert|prompt)\s*\(/.test(read('js/' + f)), 'no browser dialog in ' + f);
});
