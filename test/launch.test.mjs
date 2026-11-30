// PLACEHOLDER launch date until the end of the build (Daniel: no target date). The launch date is ONE constant (LAUNCH_DAY in js/model.js). Changing it there must move day 0 everywhere, so the checks here
// derive every expectation from the constant and never repeat its value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAUNCH_DAY, dayNumberOf, dateOfDay, puzzleFor, lastDayOf } from '../js/model.js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [y, m, d] = String(LAUNCH_DAY).split('-').map(Number);
const at = (n, h = 12, min = 0) => new Date(y, m - 1, d + n, h, min);

test('LAUNCH_DAY is an ISO date string that names a real calendar day', () => {
  assert.match(LAUNCH_DAY, /^\d{4}-\d{2}-\d{2}$/);
  const t = at(0);
  assert.equal(t.getFullYear(), y);
  assert.equal(t.getMonth(), m - 1);
  assert.equal(t.getDate(), d, 'month and day exist (no roll-over such as 2026-02-30)');
});

test('day number is 0 on LAUNCH_DAY, rolls at local midnight, counts both ways', () => {
  assert.equal(dayNumberOf(at(0, 0, 5)), 0);
  assert.equal(dayNumberOf(at(0, 23, 55)), 0);
  assert.equal(dayNumberOf(at(1, 0, 5)), 1);
  assert.equal(dayNumberOf(at(-1, 23, 55)), -1);
  assert.equal(dayNumberOf(at(-6)), -6);
  assert.equal(dayNumberOf(at(30)), 30);
  assert.equal(dayNumberOf(at(31)), 31);
  assert.equal(dayNumberOf(at(400)), 400, 'holds across month, year and DST boundaries');
});

test('dateOfDay is the inverse of dayNumberOf and day 0 is LAUNCH_DAY', () => {
  const z = dateOfDay(0);
  assert.deepEqual([z.getFullYear(), z.getMonth() + 1, z.getDate()], [y, m, d]);
  for (let n = -6; n <= 40; n++) assert.equal(dayNumberOf(dateOfDay(n)), n, 'day ' + n);
});

test('the shipped pool is addressed by day number only, so it moves with LAUNCH_DAY', () => {
  const pool = JSON.parse(readFileSync(join(here, '..', 'data', 'puzzles.json'), 'utf8'));
  assert.equal(lastDayOf(pool), 15);
  assert.equal(dayNumberOf(at(0)), puzzleFor(pool, 0).day);
  assert.ok(!JSON.stringify(pool).includes(LAUNCH_DAY), 'no calendar date inside the data');
});

// ---------- release: the real launch date ----------
// Daniel, 2026-11-26: launch as soon as the game is finished, so day 0 is 2026-11-26. This is the one place the date is pinned in a test.
import { LAUNCH_DAY_IS_PLACEHOLDER, archiveDays } from '../js/model.js';
import { fillErr, fillHome } from '../js/screens.js';
const iso = (n) => { const t = dateOfDay(n); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };

test('release: launch day is 2026-11-26 and not a placeholder; back days are 11-24 and 11-25; the pool ends 2026-12-11 (day 15; S17: two cases a day from day 5)', () => {
  assert.equal(LAUNCH_DAY, '2026-11-26');
  assert.equal(LAUNCH_DAY_IS_PLACEHOLDER, false);
  assert.deepEqual([iso(-2), iso(-1), iso(0), iso(9), iso(15), iso(16)], ['2026-11-24', '2026-11-25', '2026-11-26', '2026-12-05', '2026-12-11', '2026-12-12']);
});

test('release: a day later or any day after the pool ends, nothing breaks: day 16+ has no puzzle, a graceful screen, and the archive still lists all 18', () => {
  const pool = JSON.parse(readFileSync(join(here, '..', 'data', 'puzzles.json'), 'utf8'));
  for (const n of [1, 2, 7, 9, 10, 15]) assert.ok(puzzleFor(pool, n), 'day ' + n + ' has a puzzle (a deploy one day late makes day 0 an archive day, not a hole)');
  for (const n of [16, 17, 30, 400]) {
    assert.equal(puzzleFor(pool, n), null, 'day ' + n + ': no wrapped repeat');
    assert.equal(archiveDays(n, lastDayOf(pool)).length, 18, 'day ' + n + ': archive lists all 18');
  }
  const els = {};
  const doc = { querySelector: (s) => (els[s] = els[s] || { dataset: {}, hidden: false, textContent: '' }) };
  fillErr(doc, 'later');
  assert.equal(els['#errTitle'].textContent, 'No puzzle today');
  assert.match(els['#errText'].textContent, /next batch is not out yet/);
  assert.match(els['#errText'].textContent, /archive/);
  assert.equal(els['#errBtn'].dataset.act, 'home');
  assert.ok(els['#errBtnT'].textContent.length > 0);
  fillHome(doc, { today: 8, last: 7, played: null, started: false, persistent: true });
  assert.equal(els['#playNo'].textContent, 'none today');
  assert.ok(els['#homeSub'].textContent.length > 0);
});
