// The dev click-through and layout matrix must follow the authored pool, not a hard-coded day count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dev = join(dirname(fileURLToPath(import.meta.url)), '..', 'dev');
const ct = readFileSync(join(dev, 'clickthrough.mjs'), 'utf8');
const lm = readFileSync(join(dev, 'layout-matrix.mjs'), 'utf8');

test('clickthrough pins the last authored day at 15 with a check, and derives the played day from the authored days', () => {
  assert.match(ct, /check\([^\n]*LASTDAY === 15/, 'a check pins LASTDAY === 15, so losing a day fails');
  assert.doesNotMatch(ct, /\[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15\]/, 'DAYN is not a hard-coded list');
  assert.match(ct, /DAYN = DAYS\.map\(/, 'DAYN comes from the authored days');
});

test('layout matrix uses day 15 as the tallest calendar and runs the date after the last day', () => {
  assert.match(lm, /dayIso\(15\)/, 'last authored day 15');
  assert.doesNotMatch(lm, /dayIso\(9\)/, 'no day 9 calendar run');
  assert.match(lm, /dayIso\(16\)/, 'the day after the last day');
});
