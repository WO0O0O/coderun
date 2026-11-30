// Layout gate: the longest model-answer text in the pool (longest single line, and longest in all) must stay inside the reveal screen at phone widths.
// Runs the real click-through (dev/clickthrough.mjs, headless Chrome) on the day holding it and reads the clip and outside counts from its summary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAYS } from '../dev/cases-source.mjs';
import { dayIso } from '../dev/launch-days.mjs';
import { CHROME } from '../dev/cdp-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const texts = DAYS.flatMap((d) => d.cases.map((c) => ({ day: d.day, id: c.id, text: c.kind === 'write' ? c.reference : c.query + '\nAnswer: ' + c.answer })));
const line = (t) => Math.max(...t.text.split('\n').map((l) => l.length));
const byLine = texts.reduce((a, b) => (line(b) > line(a) ? b : a));
const byTotal = texts.reduce((a, b) => (b.text.length > a.text.length ? b : a));
const days = [...new Set([byLine.day, byTotal.day])];

test('the longest model answers (by line and by total) are the ones this gate was written for', () => {
  assert.deepEqual([byLine.id, byTotal.id], ['sql-0013-5', 'sql-0016-2']);
});

for (const [w, h] of [[360, 740], [390, 844]]) {
  test('reveal at ' + w + 'x' + h + ': the longest model answers give clip 0 and outside 0', { timeout: 280000 }, () => {
    assert.ok(existsSync(CHROME), 'Chrome is needed for this layout gate');
    for (const day of days) {
      const args = [join(root, 'dev', 'clickthrough.mjs'), '--w=' + w, '--h=' + h, '--mode=full', '--history', '--date=' + dayIso(day)];
      const p = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 120000 });
      const s = JSON.parse((p.stdout || '').split('\n').find((l) => l.startsWith('{')));
      assert.equal(s.layout.clip, 0, 'day ' + day + ' at ' + w + 'x' + h + ': clip ' + s.layout.clip);
      assert.equal(s.layout.outside, 0, 'day ' + day + ' at ' + w + 'x' + h + ': outside ' + s.layout.outside);
    }
  });
}
