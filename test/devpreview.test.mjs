// Dev-only day preview (dev/serve.mjs). The repo-root server accepts ?day=N or ?date=YYYY-MM-DD and injects a tiny same-origin script that sets
// globalThis.__rowheistNow before the app loads. The dist server (what the host serves) must ignore it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../dev/serve.mjs';
import { buildDist } from '../tools/make-dist.mjs';
import { dateOfDay } from '../js/model.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const servers = [];
after(() => { for (const s of servers) s.close(); });
const base = (s) => 'http://127.0.0.1:' + s.address().port;
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

test('dev server: ?day=2 injects the preview script before the app module, and the script sets the clock to day 2 (local noon)', async () => {
  const s = await startServer(0); servers.push(s);
  const html = await (await fetch(base(s) + '/?day=2')).text();
  const tag = html.match(/<script src="(\/__dev-preview\.js\?[^"]*)"><\/script>/);
  assert.ok(tag, 'preview script tag present');
  assert.ok(html.indexOf(tag[0]) < html.indexOf('js/app.js'), 'injected before the app module');
  const r = await fetch(base(s) + tag[1].replace(/&amp;/g, '&'));
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /javascript/);
  assert.match(r.headers.get('content-security-policy') || '', /script-src 'self'/, 'served under the real CSP');
  const js = await r.text();
  const d = dateOfDay(2);
  assert.ok(js.includes('__rowheistNow'));
  assert.ok(js.includes(`${d.getFullYear()}, ${d.getMonth()}, ${d.getDate()}`), js);
});

test('dev server: ?date=YYYY-MM-DD works, and bad values inject nothing', async () => {
  const s = await startServer(0); servers.push(s);
  const d3 = iso(dateOfDay(3));
  const js = await (await fetch(base(s) + '/__dev-preview.js?date=' + d3)).text();
  assert.ok(js.includes('__rowheistNow'));
  for (const q of ['?day=abc', '?day=9999', '?date=2026-13-45', '?date=<x>', '']) {
    const html = await (await fetch(base(s) + '/' + q)).text();
    assert.ok(!html.includes('__dev-preview'), 'no injection for ' + q);
  }
  assert.equal((await fetch(base(s) + '/__dev-preview.js?day=abc')).status, 404);
});

test('dist server: ?day is ignored, no preview script is injected or served', async () => {
  const out = mkdtempSync(join(tmpdir(), 'rowheist-prev-'));
  try {
    buildDist(root, out, { allowPlaceholder: true });
    const s = await startServer(0, '127.0.0.1', out); servers.push(s);
    const html = await (await fetch(base(s) + '/?day=2')).text();
    assert.ok(!html.includes('__dev-preview'));
    assert.equal((await fetch(base(s) + '/__dev-preview.js?day=2')).status, 404);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
