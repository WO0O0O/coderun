// Play logic for a daily run of cases (pure: no DOM, no engine). Each case is right or wrong; day score = number right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newRun, answerCase, noteRun, canRun, isDone, entryFrom, judgeSubmit, checkRead, splashFor, RUN_CAP } from '../js/play.js';
import { RUN_SIZE, dayScore } from '../engine/score.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pool = JSON.parse(readFileSync(join(here, '..', 'data', 'puzzles.json'), 'utf8'));
const day1 = pool.find((d) => d.day === 1);
const day0 = pool.find((d) => d.day === 0);
const READ = day1.cases[0], WRITE = day0.cases[0];

test('constants: a run is 5 cases (one constant), 60 free runs per case', () => { assert.equal(RUN_SIZE, 5); assert.equal(RUN_CAP, 60); });

test('dayScore: the number of hits out of RUN_SIZE; anything but a full list of hit or miss is refused', () => {
  assert.equal(dayScore(['hit', 'hit', 'miss', 'hit', 'miss']), 3);
  assert.equal(dayScore(['miss', 'miss', 'miss', 'miss', 'miss']), 0);
  assert.equal(dayScore(['hit', 'hit', 'hit', 'hit', 'hit']), 5);
  for (const bad of [[], ['hit'], ['hit', 'hit', 'hit', 'hit', 'near'], ['hit', 'hit', 'hit', 'hit', 'hit', 'hit'], 'hit', null]) assert.throws(() => dayScore(bad), /results/i);
});

test('newRun and answerCase: results accumulate, the run ends after RUN_SIZE, nothing changes after the end, input is never mutated', () => {
  let r = newRun();
  assert.deepEqual(r, { results: [], caseRuns: 0, runs: 0 });
  const r1 = answerCase(r, 'hit');
  assert.deepEqual(r.results, []);
  assert.deepEqual(r1.results, ['hit']);
  r = r1;
  for (const v of ['miss', 'hit', 'miss']) r = answerCase(r, v);
  assert.equal(isDone(r), false);
  r = answerCase(r, 'hit');
  assert.equal(isDone(r), true);
  assert.deepEqual(r.results, ['hit', 'miss', 'hit', 'miss', 'hit']);
  assert.equal(answerCase(r, 'miss').results.length, RUN_SIZE, 'finished: ignored');
  assert.throws(() => answerCase(newRun(), 'near'), /verdict/i);
  assert.deepEqual(newRun(['hit', 'miss']).results, ['hit', 'miss'], 'resume from stored progress');
  assert.throws(() => newRun(['hit', 'zap']), /results/i);
});

test('free runs: counted per case, reset by the next case, capped at RUN_CAP', () => {
  let r = newRun();
  for (let i = 0; i < RUN_CAP; i++) { assert.equal(canRun(r), true); r = noteRun(r); }
  assert.equal(canRun(r), false);
  assert.equal(r.caseRuns, RUN_CAP);
  r = answerCase(r, 'miss');
  assert.equal(r.caseRuns, 0);
  assert.equal(canRun(r), true);
  assert.equal(r.runs, RUN_CAP, 'the total is kept');
});

test('entryFrom: a finished run becomes a valid store entry; an unfinished run is refused', () => {
  let r = newRun();
  for (const v of ['hit', 'hit', 'miss', 'hit', 'miss']) r = noteRun(answerCase(r, v));
  assert.deepEqual(entryFrom(r, 8, false, 123), { results: ['hit', 'hit', 'miss', 'hit', 'miss'], score: 3, runs: 5, puzzle: 8, arch: false, ts: 123 });
  assert.throws(() => entryFrom(newRun(['hit']), 8, false, 1), /finished/i);
});

test('judgeSubmit (WRITE): hit only when the result equals the expected one; the same query result is hit, anything else is miss', () => {
  const ex = WRITE.check.expected;
  assert.equal(judgeSubmit(WRITE, { columns: ex.columns, rows: ex.rows, truncated: false }), 'hit');
  assert.equal(judgeSubmit(WRITE, { columns: ex.columns, rows: [...ex.rows].reverse(), truncated: false }), 'hit', 'row order ignored');
  assert.equal(judgeSubmit(WRITE, { columns: ex.columns, rows: ex.rows.slice(1), truncated: false }), 'miss');
  assert.equal(judgeSubmit(WRITE, { columns: ex.columns.concat('x'), rows: ex.rows.map((r) => r.concat(1)), truncated: false }), 'miss');
  assert.equal(judgeSubmit(WRITE, { columns: ex.columns, rows: ex.rows, truncated: true }), 'miss');
});

test('checkRead: only a clean number counts; text, empty, NaN, Infinity and "4abc" are input errors, not answers', () => {
  const a = READ.check.answer;
  assert.deepEqual(checkRead(READ, String(a)), { ok: true, verdict: 'hit' });
  assert.deepEqual(checkRead(READ, ' ' + a + ' '), { ok: true, verdict: 'hit' });
  assert.deepEqual(checkRead(READ, a + '.0'), { ok: true, verdict: 'hit' });
  assert.deepEqual(checkRead(READ, String(a + 1)), { ok: true, verdict: 'miss' });
  for (const bad of ['', '  ', 'four', '4abc', 'NaN', 'Infinity', '1e999', '--4', null, undefined, 5]) assert.equal(checkRead(READ, bad).ok, false, String(bad));
  assert.match(checkRead(READ, 'four').message, /number/i);
});

test('splashFor: two own words, nothing else', () => {
  assert.deepEqual(splashFor('hit'), { word: 'CRACKED', tone: 'hit' });
  assert.deepEqual(splashFor('miss'), { word: 'BUSTED', tone: 'miss' });
  assert.throws(() => splashFor('near'), /verdict/i);
});

// ---- Skip (decision S14): a skipped case is a BUSTED case, nothing new in the data ----
import * as playAll from '../js/play.js';
import { shareLine } from '../engine/share.mjs';

test('skipCase: counts as a miss (BUSTED), resets the per-case run count, keeps the run total, never mutates, ends the run like any answer', () => {
  assert.equal(typeof playAll.skipCase, 'function', 'skipCase is exported');
  let r = noteRun(noteRun(newRun(['hit'])));
  const s = playAll.skipCase(r);
  assert.deepEqual(r.results, ['hit'], 'input untouched');
  assert.deepEqual(s.results, ['hit', 'miss']);
  assert.equal(s.caseRuns, 0);
  assert.equal(s.runs, 2);
  assert.equal(splashFor(s.results[1]).word, 'BUSTED', 'the splash for a skip is the BUSTED one');
  let q = newRun();
  for (let i = 0; i < RUN_SIZE; i++) q = playAll.skipCase(q);
  assert.equal(isDone(q), true);
  assert.deepEqual(q.results, ['miss', 'miss', 'miss', 'miss', 'miss']);
  assert.equal(playAll.skipCase(q).results.length, RUN_SIZE, 'a finished run ignores a further skip');
  assert.equal(entryFrom(q, 8, false, 1).score, 0);
});

test('skip in the share line: no new tile type; a skipped case shows the busted tile', () => {
  const r = playAll.skipCase(newRun(['hit', 'hit']));
  const all = [...r.results, 'hit', 'hit'];
  assert.equal(shareLine(9, all).split('\n')[1], '■■□■■');
  assert.ok(all.every((x) => x === 'hit' || x === 'miss'), 'results keep only hit and miss');
});
