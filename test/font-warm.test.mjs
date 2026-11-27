// Motion perf guard (source level): every web font face a later screen uses is requested right after the first screen is ready, so no
// font fetch or swap relayout lands inside the first transition (root cause found with dev/perf.mjs, research/motion-performance.md).
// The real frame check is `node dev/perf.mjs --gate` (needs Chrome); this test only guards the warm-up from being deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/theme.css', import.meta.url), 'utf8');

test('app.js warms every font family declared in theme.css after the screen is ready', () => {
  const families = [...new Set([...css.matchAll(/@font-face\{font-family:'([^']+)'/g)].map((m) => m[1]))];
  assert.ok(families.length >= 4, 'theme.css declares the faces: ' + families.join(','));
  const at = app.indexOf("dataset.ready = '1'");
  assert.ok(at > 0 && app.indexOf('fonts.load', at) > at, 'a document.fonts.load warm-up follows the ready flag');
  for (const f of families) assert.ok(app.includes("'" + f + "'"), 'warm-up names ' + f);
});
