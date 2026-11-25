// Tests for the shell's pure modules (router, model, store, scorer, share line). The browser click-through is dev/clickthrough.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouter, kindFor, SCREENS, KINDS } from '../js/router.js';
import { buildResult, streakInfo, dayNumberOf, puzzleFor, validPuzzle, archiveDays, puzzleNumber, calendarDays, calendarState, lastDayOf, BACKLOG_DAYS, LAUNCH_DAY } from '../js/model.js';
import { createStore, parseState, KEY } from '../js/store.js';
import { langLabel } from '../js/model.js';
import { attemptScore, ATTEMPT_POINTS, MAX_ATTEMPTS, HINT_COST } from '../engine/score.mjs';
import { shareLine } from '../engine/share.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const puzzles = JSON.parse(readFileSync(join(here, '..', 'data', 'puzzles.json'), 'utf8'));
const mkEls = () => Object.fromEntries(SCREENS.map((id) => [id, { hidden: true }]));
const visible = (els) => SCREENS.filter((id) => !els[id].hidden);

test('router: the screen list has no catch screen and keeps the rest of the shell', () => {
  assert.deepEqual(SCREENS, ['home', 'dash', 'call', 'reveal', 'share', 'arch', 'how', 'set', 'err']);
});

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

test('pool: 37 valid records, day -6 to 30, unique ids, two real cases (days 0 and 1), the other 35 flagged as placeholders, both kinds present', () => {
  assert.equal(puzzles.length, 37);
  assert.ok(puzzles.every(validPuzzle));
  assert.equal(new Set(puzzles.map((p) => p.id)).size, 37);
  assert.ok(puzzles.every((p) => p.lang === 'sql' && (p.placeholder === true || p.day === 0 || p.day === 1)));
  assert.deepEqual([...new Set(puzzles.map((p) => p.kind))].sort(), ['read', 'write']);
});

test('validPuzzle: a bad record is refused, never repaired', () => {
  const ok = puzzles[0];
  assert.ok(validPuzzle(ok));
  for (const bad of [null, {}, { ...ok, day: 1.5 }, { ...ok, kind: 'quiz' }, { ...ok, lang: '' }, { ...ok, id: 5 }, { ...ok, question: '' }, { ...ok, level: 0 }, { ...ok, level: 8 }]) assert.equal(validPuzzle(bad), false);
});

test('scorer (D7 rule, constants are placeholders): attempts 100/80/60/40/20, hint minus 10, unsolved 0, hint and unsolved 0', () => {
  assert.deepEqual(ATTEMPT_POINTS, [100, 80, 60, 40, 20]);
  assert.equal(MAX_ATTEMPTS, 5);
  assert.equal(HINT_COST, 10);
  assert.deepEqual([1, 2, 3, 4, 5].map((a) => attemptScore(a, true, false)), [100, 80, 60, 40, 20]);
  assert.deepEqual([1, 2, 3, 4, 5].map((a) => attemptScore(a, true, true)), [90, 70, 50, 30, 10]);
  assert.equal(attemptScore(5, false, false), 0);
  assert.equal(attemptScore(5, false, true), 0);
  for (const bad of [0, 6, 1.5, -1, NaN]) assert.throws(() => attemptScore(bad, true, false));
});

test('buildResult: a placeholder play gives score, attempts and tiles from the engine scorer', () => {
  const r = buildResult({ attempts: 2, solved: true, hint: false, tries: ['miss', 'hit'] });
  assert.equal(r.score, 80);
  assert.equal(r.attempts, 2);
  assert.deepEqual(r.tries, ['miss', 'hit']);
});

test('share line: under 100 characters, no query text, one tile per attempt, names the language and number', () => {
  const l = shareLine(12, 3, ['miss', 'near', 'hit'], true);
  const rows = l.split('\n');
  assert.equal(rows[0], 'ROW HEIST SQL #12  3/5');
  assert.equal(rows[1], '□▣■');
  assert.match(rows[2], /^https:\/\/rowheist\.wo0\.dev$/);
  assert.ok(l.length < 100);
  assert.equal(shareLine(3, 2, ['miss', 'hit'], true, 'PY').split('\n')[0], 'ROW HEIST PY #3  2/5', 'the language is a label');
  assert.equal(shareLine(7, 5, ['miss', 'miss', 'miss', 'miss', 'miss'], false).split('\n')[0], 'ROW HEIST SQL #7  X/5');
});

test('language hooks: a py record validates, the label comes from lang, and a py store keeps the sql days', () => {
  const py = { ...puzzles[0], id: 'py-0001', lang: 'py' };
  assert.ok(validPuzzle(py));
  assert.equal(langLabel('sql'), 'SQL');
  assert.equal(langLabel('py'), 'PY');
  assert.equal(shareLine(3, 2, ['miss', 'hit'], true, langLabel('py')).split('\n')[0], 'ROW HEIST PY #3  2/5');
  const mem = {};
  const io = () => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } });
  const sql = createStore(io);
  assert.equal(sql.recordPlay(2, play()), true);
  const pyStore = createStore(io, 'py');
  assert.deepEqual(pyStore.days(), {}, 'a new language starts empty');
  assert.equal(pyStore.notice, null, 'a missing language is not corruption');
  assert.equal(pyStore.recordPlay(2, play({ score: 80, attempts: 2, tries: ['miss', 'hit'], runs: 2 })), true);
  const back = JSON.parse(mem[KEY]);
  assert.equal(back.langs.sql.days[2].score, 100, 'sql day kept');
  assert.equal(back.langs.py.days[2].score, 80, 'py day stored under its own language');
  assert.equal(createStore(io).played(2).score, 100);
  assert.equal(createStore(io, 'py').played(2).score, 80);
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
  assert.equal(back.langs.sql.days[2].score, 100);
  assert.equal(back.seenStrip, true);
});

test('store: the language name is checked (lower case letters, 2 to 8)', () => {
  for (const bad of ['', 'S', 'PY!', 'sql ', '__proto__', 'abcdefghi', 5, null]) {
    assert.throws(() => createStore(() => ({ getItem: () => null, setItem() {} }), bad), /language/i, String(bad));
    assert.throws(() => parseState(null, bad), /language/i, String(bad));
  }
  assert.doesNotThrow(() => createStore(() => ({ getItem: () => null, setItem() {} }), 'py'));
});

test('streak: counts consecutive own days, archive plays do not count, a missed day resets', () => {
  const e = (arch = false) => ({ arch });
  assert.deepEqual(streakInfo({}, 5), { current: 0, best: 0 });
  assert.deepEqual(streakInfo({ 3: e(), 4: e(), 5: e() }, 5), { current: 3, best: 3 });
  assert.deepEqual(streakInfo({ 3: e(), 4: e() }, 5), { current: 2, best: 2 }); // alive until midnight
  assert.deepEqual(streakInfo({ 1: e(), 2: e(), 4: e() }, 6), { current: 0, best: 2 });
  assert.deepEqual(streakInfo({ 4: e(true), 5: e() }, 5), { current: 1, best: 1 });
});

test('streak: a day played but not solved does not extend the streak (D22 default: solved only)', () => {
  const s = (solved, arch = false) => ({ arch, solved });
  assert.deepEqual(streakInfo({ 3: s(true), 4: s(false), 5: s(true) }, 5), { current: 1, best: 1 });
});

test('day selection: date to day number, puzzle by day (no wrap), archive days cover the backlog', () => {
  const [ly, lm, ld] = LAUNCH_DAY.split('-').map(Number); // every date here derives from the one launch constant
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld, 0, 5)), 0);
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld + 2, 23, 55)), 2);
  assert.equal(dayNumberOf(new Date(ly, lm - 1, ld - 1, 12)), -1);
  assert.equal(BACKLOG_DAYS, 6);
  assert.equal(lastDayOf(puzzles), 30);
  for (let n = -6; n <= 30; n++) assert.equal(puzzleFor(puzzles, n).day, n);
  assert.equal(puzzleFor(puzzles, 31), null, 'no wrapped repeat after day 30');
  assert.equal(puzzleFor(puzzles, -7), null);
  assert.equal(puzzleFor([], 0), null);
  assert.deepEqual(archiveDays(0, 30), [-6, -5, -4, -3, -2, -1, 0]);
  assert.equal(archiveDays(2, 30).length, 9);
  assert.equal(archiveDays(30, 30).length, 37);
  assert.deepEqual(archiveDays(45, 30), archiveDays(30, 30), 'capped at the last published day');
  assert.deepEqual(archiveDays(-3, 30), [-6, -5, -4, -3]);
  assert.deepEqual(archiveDays(-7, 30), []);
});

test('streak calendar covers the backlog and labels unplayed backlog days as open, not missed', () => {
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

const play = (o = {}) => ({ solved: true, attempts: 1, score: 100, hint: false, tries: ['hit'], runs: 1, puzzle: 7, arch: false, ts: 1, ...o });

test('store: the key is rowheist.v1 and the shape is v1 with langs.sql.days', () => {
  assert.equal(KEY, 'rowheist.v1');
  const s = parseState(null).state;
  assert.deepEqual(Object.keys(s).sort(), ['langs', 'prefs', 'seenStrip', 'v']);
  assert.deepEqual(s.langs, { sql: { days: {} } });
});

test('store: corrupt localStorage loads without throwing and is reported, never repaired', () => {
  for (const raw of ['{', 'null', '[]', '{"v":2,"langs":{}}', '{"v":1}', '{"v":1,"langs":[]}', '"x"', '{"v":1,"langs":{"sql":{"days":{"a":1,"2":{"solved":true}}}}}']) {
    const r = parseState(raw);
    assert.equal(r.corrupt, true, raw);
    assert.deepEqual(r.state.langs.sql.days, {});
  }
  assert.equal(parseState(null).corrupt, false);
});

test('store: one bad day is dropped, good days kept, prefs kept', () => {
  const raw = JSON.stringify({ v: 1, langs: { sql: { days: { 4: play(), 5: play({ score: 99 }), 6: play({ tries: ['hit', 'zap'] }), 7: play({ attempts: 6 }), 8: play({ solved: false, score: 0, tries: ['miss', 'miss', 'miss', 'miss', 'miss'], attempts: 5, runs: 5 }) } } }, prefs: { motion: 'calm', sound: 'on' } });
  const r = parseState(raw);
  assert.deepEqual(Object.keys(r.state.langs.sql.days), ['4', '8']);
  assert.equal(r.corrupt, true);
  assert.equal(r.state.prefs.motion, 'calm');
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
  assert.equal(createStore(() => ({ getItem: (k) => mem[k] ?? null, setItem() {} })).played(2).score, 100);
  assert.ok(mem[KEY]);
  assert.equal(d.recordPlay(3, play({ score: 5 })), false, 'invalid entry refused');
});

test('puzzle number is offset: day -6 is #1, launch day 0 is #7, day 30 is #37, one number per day', () => {
  assert.equal(puzzleNumber(-6), 1);
  assert.equal(puzzleNumber(-1), 6);
  assert.equal(puzzleNumber(0), 7);
  assert.equal(puzzleNumber(2), 9);
  assert.equal(puzzleNumber(30), 37);
  assert.deepEqual(Array.from({ length: 37 }, (_, i) => puzzleNumber(i - 6)), Array.from({ length: 37 }, (_, i) => i + 1));
});

test('vercel.json: security headers (CSP self-only, HSTS with subdomains, nosniff, no framing)', () => {
  const cfg = JSON.parse(readFileSync(join(here, '..', 'vercel.json'), 'utf8'));
  const h = Object.fromEntries(cfg.headers[0].headers.map((x) => [x.key, x.value]));
  assert.match(h['Strict-Transport-Security'], /max-age=\d{8,}; includeSubDomains/);
  assert.match(h['Content-Security-Policy'], /default-src 'self'/);
  assert.match(h['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.ok(!/'unsafe-inline'|'unsafe-eval'/.test(h['Content-Security-Policy']), "only 'wasm-unsafe-eval' is allowed, never 'unsafe-eval'");
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
});

test('brand-level copy is language-neutral: SQL appears only as a language label (title, meta, home line, privacy intro, 404)', () => {
  const html = readFileSync(join(here, '..', 'index.html'), 'utf8');
  const metas = [...html.matchAll(/<title>([^<]*)<|<meta [^>]*content="([^"]*)"/g)].map((m) => m[1] || m[2]).join(' | ');
  assert.ok(!/SQL/i.test(metas), 'title or meta names a language: ' + metas);
  assert.ok(/Steal the right rows\. One case a day\./.test(metas), 'tagline');
  const homeSub = readFileSync(join(here, '..', 'js', 'screens.js'), 'utf8').match(/#homeSub'\)\.textContent = ([^\n]*)/)[1];
  assert.ok(!/SQL/i.test(homeSub), homeSub);
  const privacy = readFileSync(join(here, '..', 'privacy.html'), 'utf8');
  assert.ok(!/SQL/i.test(privacy.split('<h2>')[0]), 'privacy intro names a language');
  assert.ok(!/SQL/i.test(readFileSync(join(here, '..', '404.html'), 'utf8')));
  const pkg = readFileSync(join(here, '..', 'package.json'), 'utf8');
  assert.ok(!/SQL/.test(pkg));
});

test('the shell holds no A/B-test game logic or wording (M0 strip proof)', () => {
  const files = ['index.html', 'privacy.html', '404.html', 'js/app.js', 'js/model.js', 'js/screens.js', 'js/store.js', 'js/router.js', 'js/motion.js', 'engine/score.mjs', 'engine/share.mjs', 'css/screens.css', 'css/theme.css', 'css/page.css', 'data/puzzles.json', 'package.json'];
  const bad = /coderun|Ship or Wait|shiporwait|scenario|A\/B|\b(SHIP|KILL)\b|peeking|underpowered|p-value|sow\.v1|sow:|__sowNow/i;
  for (const f of files) assert.ok(!bad.test(readFileSync(join(here, '..', f), 'utf8')), f + ' still holds ' + (readFileSync(join(here, '..', f), 'utf8').match(bad) || [''])[0]);
});

test('result grids and error text are written with textContent only: renderGrid, fillCall puzzle parts and the run code never use innerHTML for engine or puzzle data', () => {
  const sc = readFileSync(join(here, '..', 'js', 'screens.js'), 'utf8');
  const grid = sc.slice(sc.indexOf('export function renderGrid'), sc.indexOf('export function fillCall'));
  assert.ok(grid.length > 200 && !/innerHTML|insertAdjacentHTML|outerHTML/.test(grid), 'renderGrid');
  const call = sc.slice(sc.indexOf('export function fillCall'), sc.indexOf('export function fillReveal'));
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(call), 'fillCall');
  const app = readFileSync(join(here, '..', 'js', 'app.js'), 'utf8');
  const run = app.slice(app.indexOf('// ---- real play'), app.indexOf('function viewResult'));
  assert.ok(run.length > 500 && !/innerHTML|insertAdjacentHTML/.test(run), 'run code');
});

test('store: stored score, attempts and tries are coerced to the engine values; markup or wrong types are dropped before any screen sees them', () => {
  const good = play();
  const tampered = {
    4: good,
    5: { ...good, score: '<img src=x onerror=alert(1)>' },
    6: { ...good, attempts: '1<b>x</b>' },
    7: { ...good, score: 100.5 },
    8: { ...good, attempts: 1.5 },
    9: { ...good, score: 1e9 },
    10: { ...good, tries: ['<i>'] },
    11: { ...good, solved: 'yes' },
  };
  const r = parseState(JSON.stringify({ v: 1, langs: { sql: { days: tampered } } }));
  assert.deepEqual(Object.keys(r.state.langs.sql.days), ['4']);
  assert.equal(r.corrupt, true);
  const e = r.state.langs.sql.days[4];
  assert.ok(Number.isInteger(e.score) && Number.isInteger(e.attempts) && e.attempts >= 1 && e.attempts <= 5 && e.score >= 0 && e.score <= 100);
});

test('editor keyboard: the Esc-then-Tab flag is cleared when the editor loses focus, and finishing a play moves focus to the result button', () => {
  const app = readFileSync(join(here, '..', 'js', 'app.js'), 'utf8');
  assert.match(app, /\$\('#pzEditor'\)\.addEventListener\('blur', \(\) => \{ escArmed = false; \}\)/);
  const lock = app.slice(app.indexOf('function lockPlay'), app.indexOf('function afterVerdict'));
  assert.match(lock, /\$\('#pzDone'\)\.focus\(/);
});
