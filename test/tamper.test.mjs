// S17 review fix A: a stored day whose result count does not match the day's case count is ignored by every reader (streak, share calendar, archive).
// B: the OG card script carries the current HOME tagline (drift test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validDays, streakInfo } from '../js/model.js';
import { TAGLINE } from '../tools/site-content.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const ent = (results, arch = false) => ({ results, score: results.filter((x) => x === 'hit').length, runs: 1, puzzle: 4, arch, ts: 10 });
const sizeOf = (n) => (n <= 4 ? 5 : n <= 9 ? 2 : null);

test('validDays drops a 5-case day cut to 2 results and a 2-case day padded to 5; keeps honest days and unknown-size days', () => {
  const days = { 3: ent(['hit', 'hit']), 4: ent(['hit', 'hit', 'hit', 'hit', 'miss']), 6: ent(['hit', 'hit', 'hit', 'hit', 'hit']), 7: ent(['hit', 'miss']), 20: ent(['hit']) };
  const v = validDays(days, sizeOf);
  assert.deepEqual(Object.keys(v).sort(), ['20', '4', '7']);
  assert.equal(Object.keys(days).length, 5, 'stored data is not mutated');
});

test('a tampered day does not extend the streak', () => {
  const days = { 3: ent(['hit', 'hit']), 4: ent(['hit', 'hit', 'hit', 'hit', 'hit']), 5: ent(['hit', 'miss']) };
  assert.equal(streakInfo(validDays(days, sizeOf), 5).current, 2);
  assert.equal(streakInfo(days, 5).current, 3);
});

test('app.js reads store.days() only through validDays', () => {
  const src = read('js/app.js');
  const raw = src.split('\n').filter((l) => /store\.days\(\)/.test(l) && !/(validDays\(store\.days\(\)|daysOk)/.test(l));
  assert.deepEqual(raw, []);
  assert.match(src, /validDays/);
});

test('og script carries the current HOME tagline, not an old one', () => {
  const og = read('dev/make-og.mjs');
  for (const part of TAGLINE.split('. ').map((s) => s.replace(/\.$/, ''))) assert.ok(og.includes(part + '.'), 'make-og.mjs lacks: ' + part);
  assert.ok(!/Five cases a day/.test(og));
});
