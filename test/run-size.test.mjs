// S17 (Daniel, 2026-11-30): two cases a day, one easier and one harder. The run size is PER DAY, equal to the day record's case count; no global size.
// Days -2 to 4 were played by real players with five cases, so they stay five-case and their stored results stay valid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as score from '../engine/score.mjs';
import { dayScore } from '../engine/score.mjs';
import { shareLine } from '../engine/share.mjs';
import { newRun, answerCase, isDone, skipCase, entryFrom } from '../js/play.js';
import { validDay, buildResult, puzzleFor } from '../js/model.js';
import { createStore, parseState, KEY } from '../js/store.js';
import { fillHome, fillDash, fillCall, fillArch } from '../js/screens.js';
import { checkLessons, TAGLINE } from '../tools/site-content.mjs';
import { renderSite } from '../tools/site-pages.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const pool = JSON.parse(read('data/puzzles.json'));

// ---------- scoring, share line, play: size comes from the run, not from a constant ----------
test('there is no global run size: the scorer, the share line and the play logic take the size from the results or the day', () => {
  assert.equal('RUN_SIZE' in score, false, 'engine/score.mjs exports no RUN_SIZE');
  for (const f of [...readdirSync(join(root, 'js')).filter((x) => x.endsWith('.js')).map((x) => 'js/' + x), 'engine/score.mjs', 'engine/share.mjs']) assert.ok(!/RUN_SIZE/.test(read(f)), f + ' still names RUN_SIZE');
});

test('dayScore: any non-empty list of hit or miss scores (2 or 5 alike); empty, mixed junk and non-lists are refused', () => {
  assert.equal(dayScore(['hit', 'miss']), 1);
  assert.equal(dayScore(['hit', 'hit']), 2);
  assert.equal(dayScore(['miss', 'hit', 'hit', 'miss', 'hit']), 3);
  for (const bad of [[], ['hit', 'near'], 'hit', null, undefined, {}]) assert.throws(() => dayScore(bad), /results/i);
});

test('share line for a two-case day: QUIPU SQL #9, 1/2 and two tiles', () => {
  assert.equal(shareLine(9, ['hit', 'miss']), 'QUIPU SQL #9  1/2\n■□\nhttps://quipu.wo0.dev');
  assert.equal(shareLine(8, ['hit', 'hit']).split('\n')[0], 'QUIPU SQL #8  2/2');
  assert.equal(shareLine(7, ['hit', 'hit', 'miss', 'hit', 'hit']).split('\n')[0], 'QUIPU SQL #7  4/5', 'five-case days still read n/5');
});

test('newRun takes the size; the run ends after exactly that many cases; skip works with 2', () => {
  assert.throws(() => newRun([]), /size/i, 'a run needs its size');
  for (const bad of [0, -1, 1.5, '2', null]) assert.throws(() => newRun([], bad), /size/i);
  assert.throws(() => newRun(['hit', 'miss', 'hit'], 2), /results/i, 'more results than the size');
  let r = newRun([], 2);
  assert.equal(r.size, 2);
  assert.equal(isDone(r), false);
  r = answerCase(r, 'hit');
  assert.equal(isDone(r), false);
  r = skipCase(r);
  assert.equal(isDone(r), true);
  assert.deepEqual(r.results, ['hit', 'miss']);
  assert.equal(answerCase(r, 'hit').results.length, 2, 'finished: ignored');
  const e = entryFrom(r, 9, false, 5);
  assert.equal(e.score, 1);
  assert.deepEqual(e.results, ['hit', 'miss']);
  assert.throws(() => entryFrom(newRun(['hit'], 2), 9, false, 5), /not finished/i);
  assert.equal(isDone(newRun(['hit', 'miss', 'hit', 'hit', 'hit'], 5)), true, 'a five-case day is unchanged');
});

// ---------- the day record ----------
test('validDay: a day holds its own number of cases (2 from day 5, 5 before); one case, a falling pair or no cases is refused', () => {
  const d5 = puzzleFor(pool, 5), d2 = puzzleFor(pool, 2);
  assert.ok(d5 && d5.cases.length === 2, 'day 5 is a two-case day');
  assert.ok(validDay(d5) && validDay(d2));
  assert.equal(validDay({ ...d5, cases: [d5.cases[0]] }), false, 'one case');
  assert.equal(validDay({ ...d5, cases: [] }), false, 'no cases');
  assert.equal(validDay({ ...d5, cases: [d5.cases[1], d5.cases[0]] }), false, 'levels fall');
  assert.equal(validDay({ ...d5, cases: [d5.cases[0], d5.cases[0]] }), false, 'the run must end harder than it starts');
});

test('buildResult: the total is the number of results (2 or 5)', () => {
  assert.deepEqual(buildResult({ results: ['hit', 'miss'], score: 1, runs: 3 }), { score: 1, total: 2, results: ['hit', 'miss'] });
  assert.equal(buildResult({ results: ['hit', 'hit', 'hit', 'hit', 'hit'], score: 5, runs: 3 }).total, 5);
});

// ---------- the store: old five-case days and new two-case days both load; a hostile count is still refused ----------
const ent = (results) => ({ results, score: results.filter((x) => x === 'hit').length, runs: 2, puzzle: 4, arch: false, ts: 10 });
const raw = (days, open) => JSON.stringify({ v: 1, langs: { sql: { days, ...(open ? { open } : {}) } } });
const FIVE = ['hit', 'miss', 'hit', 'hit', 'miss'], TWO = ['hit', 'miss'];

test('store: an old 5-case entry and a new 2-case entry both validate and nothing is reported corrupt', () => {
  const r = parseState(raw({ 2: ent(FIVE), 6: ent(TWO) }));
  assert.equal(r.corrupt, false);
  assert.deepEqual(r.state.langs.sql.days[2].results, FIVE);
  assert.deepEqual(r.state.langs.sql.days[6].results, TWO);
  assert.equal(r.state.langs.sql.days[6].score, 1);
});

test('store: a hostile entry with the wrong result count is still rejected (0, 1, 3, 4, 6, 50 results), and a lying score too', () => {
  for (const n of [0, 1, 3, 4, 6, 50]) {
    const r = parseState(raw({ 6: ent(Array.from({ length: n }, () => 'hit')) }));
    assert.equal(r.corrupt, true, n + ' results: reported');
    assert.deepEqual(r.state.langs.sql.days, {}, n + ' results: dropped, not repaired');
  }
  assert.deepEqual(parseState(raw({ 6: { ...ent(TWO), score: 2 } })).state.langs.sql.days, {}, 'score must equal the hits');
});

test('store: with the day record known, the count must be that day\'s own: a 5-result entry on a 2-case day (and the reverse) is rejected', () => {
  const size = (n) => (n < 5 ? 5 : n <= 9 ? 2 : null);
  const r = parseState(raw({ 2: ent(FIVE), 3: ent(TWO), 6: ent(TWO), 7: ent(FIVE) }), 'sql', size);
  assert.deepEqual(Object.keys(r.state.langs.sql.days), ['2', '6']);
  assert.equal(r.corrupt, true);
  const mem = {};
  const st = createStore(() => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }), 'sql', size);
  assert.equal(st.recordPlay(6, ent(FIVE)), false, 'five results on a two-case day');
  assert.equal(st.recordPlay(2, ent(TWO)), false, 'two results on a five-case day');
  assert.equal(st.recordPlay(6, ent(TWO)), true);
  assert.equal(st.recordPlay(2, ent(FIVE)), true);
  assert.deepEqual(JSON.parse(mem[KEY]).langs.sql.days[6].results, TWO);
});

test('store: an open run is shorter than its day (1 of 2, 4 of 5); a full list is not "in progress"', () => {
  const size = (n) => (n < 5 ? 5 : 2);
  const mem = {};
  const st = createStore(() => ({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }), 'sql', size);
  assert.equal(st.setOpen(6, ['hit']), true);
  assert.equal(st.setOpen(6, TWO), false, 'two of two is a finished run');
  assert.equal(st.setOpen(2, ['hit', 'hit', 'miss', 'hit']), true);
  assert.equal(st.setOpen(2, FIVE), false);
  assert.deepEqual(st.open(6), ['hit']);
  const back = parseState(raw({}, { 6: ['hit', 'miss', 'hit'], 2: ['hit'] }), 'sql', size);
  assert.deepEqual(back.state.langs.sql.open, { 2: ['hit'] }, 'a 3-result open run on a 2-case day is dropped');
  assert.equal(back.corrupt, true);
});

// ---------- screens: a two-case day ----------
function fakeDom() {
  const ids = {};
  const node = (tag) => ({
    tag, className: '', children: [], dataset: {}, attrs: {}, hidden: false, _t: '', _h: '', style: { setProperty() {} },
    appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() {},
    get textContent() { return this._t + this.children.map((c) => c.textContent).join(''); },
    set textContent(v) { this._t = String(v); this.children = []; },
    get innerHTML() { return this._h; }, set innerHTML(v) { this._h = String(v); this.children = []; },
    find(re) { const out = []; const walk = (x) => { if (re.test(x.className)) out.push(x); x.children.forEach(walk); }; walk(this); return out; },
  });
  return { ids, createElement: node, createTextNode: (t) => ({ textContent: t, children: [] }), querySelector: (s) => (ids[s] = ids[s] || node('div')), querySelectorAll: () => [] };
}
const view = (dayN, over = {}) => ({ day: puzzleFor(pool, dayN), dayN, dayN0: dayN, entry: null, arch: false, streak: 0, done: 0, run: { results: [] }, ...over });

test('briefing for a two-case day: two big cards labelled EASIER and HARDER; a five-case day has no such labels', () => {
  const doc = fakeDom();
  fillDash(doc, view(5));
  const cards = doc.ids['#ctxDl'].children;
  assert.equal(cards.length, 2);
  assert.deepEqual(cards.map((c) => c.find(/\btier\b/)[0].textContent), ['EASIER', 'HARDER']);
  assert.match(doc.ids['#ctxDl'].className, /\btwo\b/, 'the list carries the two-card layout class');
  assert.match(doc.ids['#ctxQ'].textContent, /Two cases/);
  assert.match(doc.ids['#dashActions'].innerHTML, /Start the run/);
  const mid = fakeDom();
  fillDash(mid, view(5, { done: 1, run: { results: ['hit'] } }));
  assert.match(mid.ids['#dashActions'].innerHTML, /Continue the run \(1 of 2 done\)/);
  assert.deepEqual(mid.ids['#ctxDl'].children.map((c) => c.find(/\bstamp\b/)[0].textContent), ['Cracked', 'Next']);
  const played = fakeDom();
  fillDash(played, view(5, { entry: { score: 1, results: ['hit', 'miss'] } }));
  assert.match(played.ids['#dashActions'].innerHTML, /1 of 2 cracked/);
  const old = fakeDom();
  fillDash(old, view(1));
  assert.equal(old.ids['#ctxDl'].children.length, 5);
  assert.equal(old.ids['#ctxDl'].children.filter((c) => c.find(/\btier\b/).length).length, 0, 'no EASIER/HARDER on a five-case day');
  assert.doesNotMatch(old.ids['#ctxDl'].className, /\btwo\b/);
  assert.match(old.ids['#ctxQ'].textContent, /Five cases/);
});

test('case screen for a two-case day: "Case 1 of 2" and two progress pips; a five-case day keeps five', () => {
  const doc = fakeDom();
  fillCall(doc, { ...view(5), idx: 0, results: [] });
  assert.match(doc.ids['#recap'].textContent, /Case 1 of 2/);
  assert.equal(doc.ids['#pips'].children.length, 2);
  const doc2 = fakeDom();
  fillCall(doc2, { ...view(5), idx: 1, results: ['miss'] });
  assert.match(doc2.ids['#recap'].textContent, /Case 2 of 2/);
  assert.deepEqual(doc2.ids['#pips'].children.map((c) => c.className), ['miss', 'cur']);
  const doc5 = fakeDom();
  fillCall(doc5, { ...view(1), idx: 2, results: ['hit', 'hit'] });
  assert.match(doc5.ids['#recap'].textContent, /Case 3 of 5/);
  assert.equal(doc5.ids['#pips'].children.length, 5);
});

test('home, archive: copy says two cases a day; each played day shows its own total (1/2 beside 4/5)', () => {
  const home = fakeDom();
  fillHome(home, { today: 5, last: 9, played: { score: 1, results: ['hit', 'miss'] }, started: false, persistent: true });
  assert.match(home.ids['#homeSub'].textContent, /Two cases a day/);
  assert.equal(home.ids['#playNo'].textContent, 'played 1/2');
  fillHome(home, { today: 20, last: 9, played: null, started: false, persistent: true });
  assert.equal(home.ids['#homeSub'].textContent, 'Steal the right rows. Two cases a day.');
  const arch = fakeDom();
  fillArch(arch, { today: 5, last: 9, days: { 1: { ...ent(['hit', 'hit', 'miss', 'hit', 'hit']) }, 5: { ...ent(TWO) } }, sel: 5 });
  const html = arch.ids['#archGrid'] ? arch.ids['#archGrid'].innerHTML : JSON.stringify(Object.values(arch.ids).map((n) => n.innerHTML));
  assert.match(html, /1\/2/);
  assert.match(html, /4\/5/);
});

// ---------- lessons: the reserve (authored, unscheduled cases) embargoes its concepts ----------
const lesson = (over = {}) => ({ slug: 'x', day: 9, concepts: ['coalesce'], title: 't', summary: 's', body: '<p>b</p>', ...over });
const day = (n, concepts) => ({ day: n, cases: [{ concepts }] });

test('checkLessons: a concept used only by an unscheduled reserve case blocks the lesson until a day uses it', () => {
  assert.deepEqual(checkLessons([lesson()], [day(5, ['coalesce'])], []), []);
  const bad = checkLessons([lesson()], [day(5, ['coalesce'])], [{ id: 'r1', concepts: ['coalesce'] }]);
  assert.match(bad.join(' '), /reserve/);
  assert.deepEqual(checkLessons([lesson()], [day(5, ['coalesce'])], [{ id: 'r1', concepts: ['median'] }]), []);
});

test('the build refuses a lesson whose concept sits in the reserve, and the repo reserve file lists exactly the unshipped cases', () => {
  assert.throws(() => renderSite({ launchIso: '2026-11-26', pool: [day(5, ['coalesce'])], now: new Date('2026-12-20T00:00:00Z'), lessons: [lesson()], reserve: [{ id: 'r1', concepts: ['coalesce'] }] }), /reserve/);
  assert.ok(existsSync(join(root, 'tools', 'reserve-concepts.json')), 'tools/reserve-concepts.json (written by dev/make-cases.mjs)');
  const res = JSON.parse(read('tools/reserve-concepts.json'));
  assert.deepEqual(res.map((r) => r.id).sort(), ['sql-0012-1', 'sql-0012-3', 'sql-0013-2', 'sql-0013-3', 'sql-0014-2']);
  assert.ok(res.every((r) => Array.isArray(r.concepts) && r.concepts.length && Object.keys(r).length === 2), 'ids and concept tags only: no answer text');
});

// ---------- copy ----------
test('copy: the tagline is "Steal the right rows. Two cases a day." everywhere and nothing still says five cases a day', () => {
  assert.equal(TAGLINE, 'Steal the right rows. Two cases a day.');
  for (const f of ['index.html', 'README.md', 'package.json']) assert.ok(read(f).includes('Two cases a day') || read(f).includes('two cases a day'), f);
  for (const f of ['index.html', '404.html', 'privacy.html', 'js/model.js', 'tools/site-content.mjs', 'tools/site-pages.mjs', 'package.json']) {
    const t = read(f);
    for (const re of [/Five cases a day/i, /five cases/i, /\b5 cases\b/i, /run of five/i, /the five QUIPU/i, /how many of the five/i]) {
      assert.ok(!re.test(t), f + ' still says: ' + re);
    }
  }
  assert.match(read('index.html'), /meta property="og:description" content="Steal the right rows\. Two cases a day\./);
  assert.match(read('index.html'), /two cases/i, 'how to play says two');
});
