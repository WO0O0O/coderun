// The 12 statement-scanner probes from Droideka's guard review (research/reviews/droideka-review-guard-b4.md, 2026-11-25), as a test.
// Own file, so its own process (a probe that got through would lower the process-global heap limit). A fresh worker per probe, the real worker
// source and the real vendored sql.js, then a plain SELECT on the same worker to prove nothing was left wedged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vdir = join(root, 'vendor', 'sql.js');
const workerSrc = readFileSync(join(root, 'worker', 'sql-worker.js'), 'utf8');
const SCHEMA = 'CREATE TABLE t (id INTEGER);\nINSERT INTO t VALUES (1);';
const file = join(vdir, 'sql-wasm.js');
const mod = { exports: {} };
new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(mod, mod.exports, createRequire(file), vdir, file);

async function freshWorker() {
  const sent = [];
  const self = { postMessage: (m) => sent.push(m), initSqlJs: () => mod.exports({ locateFile: (f) => join(vdir, f) }) };
  new Function('self', 'importScripts', workerSrc)(self, () => {});
  await self.onmessage({ data: { id: 1, cmd: 'init' } });
  let id = 1;
  return async (sql) => { await self.onmessage({ data: { id: ++id, cmd: 'run', schema: SCHEMA, sql } }); return sent[sent.length - 1]; };
}

const REFUSED = /PRAGMA, ATTACH, DETACH and EXPLAIN are not available/;
const ONE_AT_A_TIME = /Run one statement at a time\./;
const PROBES = [
  ['SELECT 1;/*x', (r) => assert.equal(r.ok, true, JSON.stringify(r))],
  ['select 1 --', (r) => assert.equal(r.ok, true, JSON.stringify(r))],
  ["SELECT '''';PRAGMA hard_heap_limit=1", (r) => { assert.equal(r.ok, false); assert.match(r.message, REFUSED); }],
  ['SELECT [a;b] FROM (SELECT 1 AS "a;b")', (r) => assert.equal(r.ok, true, JSON.stringify(r))],
  ["SELECT x'41';PRAGMA hard_heap_limit=1", (r) => { assert.equal(r.ok, false); assert.match(r.message, REFUSED); }],
  [' PRAGMA hard_heap_limit=1', (r) => { assert.equal(r.ok, false); assert.match(r.message, REFUSED); }],
  ['SELECT 1;\0PRAGMA hard_heap_limit=1', (r) => { assert.equal(r.ok, false); assert.match(r.message, ONE_AT_A_TIME); }],
  ['SELECT * FROM pragma_hard_heap_limit', (r) => assert.equal(r.ok, true, 'read-only table-valued form: ' + JSON.stringify(r))],
  ['SELECT * FROM pragma_hard_heap_limit(1)', (r) => { assert.equal(r.ok, false); assert.equal(r.kind, 'sql'); assert.match(r.message, /too many arguments/); }],
  ['EXPLAIN PRAGMA hard_heap_limit=1', (r) => { assert.equal(r.ok, false); assert.match(r.message, REFUSED); }],
  ['/*c*/PRAGMA hard_heap_limit=1', (r) => { assert.equal(r.ok, false); assert.match(r.message, REFUSED); }],
  ['SELECT 1; PRAGMA hard_heap_limit = 1', (r) => { assert.equal(r.ok, false); assert.match(r.message, REFUSED); }],
];

test('scanner: there are 12 probes', () => assert.equal(PROBES.length, 12));

for (const [sql, check] of PROBES) {
  test('scanner probe ' + JSON.stringify(sql), async () => {
    const run = await freshWorker();
    const r = await run(sql);
    check(r);
    assert.ok(!r.restart, 'the probe did not lower the heap limit: ' + JSON.stringify(r));
    const next = await run('SELECT id FROM t');
    assert.equal(next.ok, true, 'the next run on the same worker still works: ' + JSON.stringify(next));
    assert.deepEqual(next.rows, [[1]]);
    assert.ok(!next.restart);
  });
}
