// Play logic (pure): attempts, verdict lines (D38: no row counts), READ answer parsing, the stored entry. No DOM, no engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newPlay, applyVerdict, checkRead, verdictLines, entryFrom, judgeWrite, MAX_ERROR_RUNS, tilesOf } from '../js/play.js';
import { MAX_ATTEMPTS } from '../engine/score.mjs';
import { validPuzzle } from '../js/model.js';

const here = dirname(fileURLToPath(import.meta.url));
const pool = JSON.parse(readFileSync(join(here, '..', 'data', 'puzzles.json'), 'utf8'));
const WRITE = pool.find((p) => p.day === 0), READ = pool.find((p) => p.day === 1);

test('the pool holds ONE real WRITE (day 0) and ONE real READ (day 1) case; the rest are flagged placeholders', () => {
  assert.equal(WRITE.kind, 'write'); assert.equal(READ.kind, 'read');
  assert.ok(!WRITE.placeholder && !READ.placeholder);
  assert.equal(pool.filter((p) => p.placeholder === true).length, 35);
  assert.ok(pool.every(validPuzzle));
});

test('validPuzzle: real records need their tables and check; broken ones are refused', () => {
  const bad = [
    { ...WRITE, tables: [] }, { ...WRITE, tables: undefined }, { ...WRITE, check: undefined }, { ...WRITE, check: { ...WRITE.check, kind: 'answer' } },
    { ...WRITE, check: { ...WRITE.check, expected: { columns: ['a'], rows: [[1, 2]] } } }, { ...WRITE, reveal: undefined }, { ...WRITE, tables: [{ name: 'bad;name', columns: [{ name: 'a', type: 'TEXT' }], rows: [] }] },
    { ...READ, query: '' }, { ...READ, check: { ...READ.check, type: 'essay' } }, { ...READ, check: { ...READ.check, answer: 'four' } }, { ...READ, check: { ...READ.check, result: undefined } },
  ];
  for (const b of bad) assert.equal(validPuzzle(b), false, JSON.stringify(b).slice(0, 80));
  assert.ok(validPuzzle(WRITE) && validPuzzle(READ));
});

test('newPlay and applyVerdict: tries accumulate, a hit solves, the fifth miss loses, nothing changes after the end', () => {
  let s = newPlay();
  assert.deepEqual(s, { tries: [], hint: false, runs: 0, errorRuns: 0, solved: false, lost: false });
  s = applyVerdict(s, 'near');
  assert.deepEqual(s.tries, ['near']); assert.equal(s.solved, false); assert.equal(s.runs, 1);
  s = applyVerdict(s, 'hit');
  assert.equal(s.solved, true); assert.equal(s.lost, false);
  assert.equal(applyVerdict(s, 'miss').tries.length, 2, 'finished: ignored');
  let l = newPlay();
  for (let i = 0; i < MAX_ATTEMPTS; i++) l = applyVerdict(l, 'miss');
  assert.equal(l.lost, true); assert.equal(l.solved, false); assert.equal(l.tries.length, 5);
  assert.throws(() => applyVerdict(newPlay(), 'weird'), /verdict/i);
});

test('applyVerdict does not mutate its input', () => {
  const s = newPlay();
  const t = applyVerdict(s, 'miss');
  assert.deepEqual(s.tries, []);
  assert.notEqual(s, t);
});

test('entryFrom: a finished play becomes a valid store entry with the engine score; an unfinished play is refused', () => {
  let s = applyVerdict(applyVerdict(newPlay(), 'near'), 'hit');
  const e = entryFrom(s, 7, false, 123);
  assert.deepEqual(e, { solved: true, attempts: 2, score: 80, hint: false, tries: ['near', 'hit'], runs: 2, puzzle: 7, arch: false, ts: 123 });
  s = { ...s, hint: true };
  assert.equal(entryFrom(s, 7, true, 1).score, 70);
  let l = newPlay();
  for (let i = 0; i < 5; i++) l = applyVerdict(l, 'miss');
  const le = entryFrom(l, 7, false, 1);
  assert.equal(le.solved, false); assert.equal(le.score, 0); assert.equal(le.attempts, 5);
  assert.throws(() => entryFrom(newPlay(), 7, false, 1), /finished/i);
});

test('verdictLines (D38): no row counts and no expected values, ever; plain words per part', () => {
  const lines = verdictLines({ verdict: 'near', columns: 'ok', rows: 'differs', content: 'differs' });
  assert.deepEqual(lines, ['Columns: right count', 'Rows: the number of rows is different', 'Content: does not match']);
  assert.deepEqual(verdictLines({ verdict: 'hit', columns: 'ok', rows: 'same', content: 'match' }), ['Columns: right count', 'Rows: the number of rows is right', 'Content: matches']);
  assert.deepEqual(verdictLines({ verdict: 'miss', columns: 'differs', rows: 'same', content: 'differs' })[0], 'Columns: the number of columns is different');
  for (const l of verdictLines({ verdict: 'near', columns: 'ok', rows: 'differs', content: 'differs' })) assert.ok(!/\d/.test(l), l);
});

test('judgeWrite: the real WRITE puzzle accepts its own expected result and refuses a swap, a subset and an error-shaped input', () => {
  const ex = WRITE.check.expected;
  assert.equal(judgeWrite(WRITE, { columns: ex.columns, rows: ex.rows, truncated: false }).verdict, 'hit');
  assert.equal(judgeWrite(WRITE, { columns: ['x', 'y'], rows: [...ex.rows].reverse(), truncated: false }).verdict, 'miss', 'needAlias n is missing');
  assert.equal(judgeWrite(WRITE, { columns: ['plan', 'n'], rows: ex.rows.slice(1), truncated: false }).verdict, 'near');
  assert.equal(judgeWrite(WRITE, { columns: ['n', 'plan'], rows: ex.rows.map(([a, b]) => [b, a]), truncated: false }).verdict, 'near');
});

test('checkRead: only a clean number counts; text, empty, NaN, Infinity and "4abc" are refused as input errors, not attempts', () => {
  const a = READ.check.answer;
  assert.deepEqual(checkRead(READ, String(a)), { ok: true, verdict: 'hit' });
  assert.deepEqual(checkRead(READ, ' ' + a + ' '), { ok: true, verdict: 'hit' });
  assert.deepEqual(checkRead(READ, a + '.0'), { ok: true, verdict: 'hit' });
  assert.deepEqual(checkRead(READ, String(a + 1)), { ok: true, verdict: 'miss' });
  for (const bad of ['', '  ', 'four', '4abc', 'NaN', 'Infinity', '1e999', '--4', null, undefined, 5]) assert.equal(checkRead(READ, bad).ok, false, String(bad));
  assert.match(checkRead(READ, 'four').message, /number/i);
});

test('limits and tiles', () => {
  assert.equal(MAX_ERROR_RUNS, 30);
  assert.deepEqual(tilesOf(['miss', 'near', 'hit']), ['miss', 'near', 'hit']);
});

test('the cases carry the reveal text a player reads after the puzzle', () => {
  for (const p of [WRITE, READ]) {
    assert.ok(typeof p.reveal.idea === 'string' && p.reveal.idea.length > 20, p.id);
    assert.ok(typeof p.hint === 'string' && p.hint.length > 5, p.id);
  }
  assert.ok(typeof WRITE.reference === 'string' && /select/i.test(WRITE.reference));
});
