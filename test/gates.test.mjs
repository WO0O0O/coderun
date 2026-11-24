// GATE measurement on the generated scratch pool and on the shipped 37-record pool. Bars: engine/bars.mjs, committed first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BARS } from '../engine/bars.mjs';
import { scratchPool, bulkPool, gateReportText } from '../engine/generate.mjs';
import { measure } from '../engine/gates.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const shippedFile = () => JSON.parse(readFileSync(join(here, '..', 'data', 'scenarios.json'), 'utf8'));

test('scratch pool passes every PRD 13 GATE (G-a to G-j, SRM, Peeking, Novelty, exclusivity)', { timeout: 600000 }, () => {
  const pool = scratchPool();
  assert.ok(pool.length >= BARS.poolMin);
  const g = measure(pool, { guesser: true, calib: true });
  console.log(g.summary);
  for (const [name, r] of Object.entries(g.gates)) assert.ok(r.pass, `GATE ${name} failed: ${r.detail}`);
});

test('37-record bulk shape passes the mix, score and exclusivity GATEs (G-k)', { timeout: 600000 }, () => {
  const pool = bulkPool();
  assert.equal(pool.length, BARS.bulkSize);
  const g = measure(pool, { label: 'bulk 37' });
  console.log(g.summary);
  for (const [name, r] of Object.entries(g.gates)) assert.ok(r.pass, `GATE ${name} failed on the bulk shape: ${r.detail}`);
});

test('the SHIPPED FILE (parsed from data/scenarios.json) passes every GATE that applies to 37 records; G-h and G-i print as SANITY, never as a gate (M4)', { timeout: 600000 }, () => {
  const recs = shippedFile();
  assert.equal(recs.length, BARS.bulkSize);
  const g = measure(recs, { label: 'shipped 37 (data file)', guesserSanity: true, calibSanity: true });
  for (const [name, r] of Object.entries(g.gates)) assert.ok(r.pass, `GATE ${name} failed on the shipped file: ${r.detail}`);
  assert.ok(!Object.keys(g.gates).some((k) => /^G-[hi]/.test(k)), 'G-h and G-i are SANITY at n 37');
  for (const id of ['G-h1', 'G-h2', 'G-h3', 'G-h4', 'G-i']) assert.match(g.summary, new RegExp('SANITY ' + id), id);
  assert.match(g.summary, /not a GATE at n 37/);
});

test('G-j holds by construction: the gate line says so and cites the generator rejection count (Droideka M2b finding 1)', { timeout: 600000 }, () => {
  const g = measure(bulkPool(), { label: 'bulk 37' });
  const key = Object.keys(g.gates).find((k) => k.startsWith('G-j'));
  assert.ok(key);
  assert.match(g.gates[key].detail, /by construction/);
  assert.match(g.gates[key].detail, /rejected \d+ of \d+ candidates/);
  assert.ok(!/G-h to G-j are not conditions the generator rejects on/.test(g.summary), 'the wrong note is gone');
  assert.match(g.summary, /G-j[^\n]*generator rejects/);
});

test('the committed gate report equals the regenerated text (reproducible, M4)', { timeout: 600000 }, () => {
  const file = readFileSync(join(here, '..', 'engine', 'reports', 'gate-report.txt'), 'utf8');
  assert.equal(file, gateReportText());
  assert.match(file, /shipped 37/);
});
