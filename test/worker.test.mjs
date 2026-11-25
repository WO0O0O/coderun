// The engine worker run for real in Node: the real worker source, the real vendored sql.js wasm, a fake `self`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FATAL, isFatalMessage } from '../js/sqlclient.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vdir = join(root, 'vendor', 'sql.js');
const workerSrc = readFileSync(join(root, 'worker', 'sql-worker.js'), 'utf8');
const SCHEMA = "CREATE TABLE books (id INTEGER, genre TEXT, price REAL, rooms INTEGER);\nINSERT INTO books VALUES (1, 'fantasy', 9.5, 1), (2, 'crime', 7, 2);";

function loadSqlJs() {
  const file = join(vdir, 'sql-wasm.js');
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(mod, mod.exports, createRequire(file), vdir, file);
  return mod.exports;
}
const initSqlJs = loadSqlJs();

function makeWorker() {
  const sent = [];
  const self = { postMessage: (m) => sent.push(m), initSqlJs: () => initSqlJs({ locateFile: (f) => join(vdir, f) }) };
  new Function('self', 'importScripts', workerSrc)(self, () => {});
  let id = 0;
  return { sent, async send(msg) { const n = sent.length; await self.onmessage({ data: msg && typeof msg === 'object' ? { id: ++id, ...msg } : msg }); return sent[n]; }, self };
}
const ready = async () => { const w = makeWorker(); const r = await w.send({ cmd: 'init' }); assert.equal(r.ok, true); return w; };
const run = (w, sql) => w.send({ cmd: 'run', schema: SCHEMA, sql });

test('fatal detection is anchored: words that merely contain "oom" or "abort" are ordinary SQL errors', () => {
  for (const m of ['no such column: rooms', 'no such table: zoom', 'no such column: aborted_at', 'near "boom": syntax error']) assert.equal(isFatalMessage(m), false, m);
  for (const m of ['Aborted(OOM). Build with -sASSERTIONS for more info.', 'Aborted()', 'out of memory', 'memory access out of bounds']) assert.equal(isFatalMessage(m), true, m);
  assert.ok(workerSrc.includes(FATAL.source), 'the worker uses the same pattern as the client');
});

test('worker: "no such column: rooms" is kind sql, not fatal', async () => {
  const w = await ready();
  const r = await run(w, 'SELECT roomz FROM books');
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'sql');
  const r2 = await run(w, 'SELECT nosuch_rooms FROM books');
  assert.equal(r2.kind, 'sql');
  assert.match(r2.message, /no such column/);
});

test('worker: a trailing semicolon, a trailing comment and empty statements are one query', async () => {
  const w = await ready();
  for (const sql of ['SELECT 1;', 'SELECT 1; -- done', 'SELECT 1;;', 'SELECT 1; /* end */ ;', 'SELECT 1 ;\n']) {
    const r = await run(w, sql);
    assert.equal(r.ok, true, JSON.stringify(sql) + ' ' + JSON.stringify(r));
    assert.deepEqual(r.rows, [[1]]);
  }
});

test('worker: two real statements are refused with a plain message', async () => {
  const w = await ready();
  for (const sql of ['SELECT 1; SELECT 2', 'SELECT 1; SELECT 2;', 'SELECT 1;; SELECT 2']) {
    const r = await run(w, sql);
    assert.equal(r.ok, false, sql);
    assert.match(r.message, /one statement/i);
  }
});

test('worker: writes that DO return columns are stopped by query_only (the layer, not the zero-column check)', async () => {
  const w = await ready();
  for (const sql of ['DELETE FROM books RETURNING *', "INSERT INTO books VALUES (9, 'x', 1, 1) RETURNING id", 'UPDATE books SET price = 1 RETURNING price']) {
    const r = await run(w, sql);
    assert.equal(r.ok, false, sql);
    assert.match(r.message, /readonly/i, sql + ' -> ' + r.message);
  }
});

test('worker: statements with no result columns name the zero-column layer', async () => {
  const w = await ready();
  for (const sql of ['DROP TABLE books', "INSERT INTO books VALUES (9, 'x', 1, 1)", 'WITH t AS (SELECT 1) DELETE FROM books']) { // PRAGMA, ATTACH and DETACH are refused earlier (see the PRAGMA test below)
    const r = await run(w, sql);
    assert.equal(r.ok, false, sql);
    assert.match(r.message, /only queries that return rows/i, sql + ' -> ' + r.message);
  }
});

test('worker: heavy but bounded queries return (triple cross join, ORDER BY over a cross join)', async () => {
  const w = await ready();
  const a = await run(w, 'SELECT COUNT(*) FROM books a, books b, books c');
  assert.equal(a.ok, true);
  assert.deepEqual(a.rows, [[8]]);
  const b = await run(w, 'SELECT a.id, b.id, c.id FROM books a, books b, books c ORDER BY a.price DESC, b.price, c.price');
  assert.equal(b.ok, true);
  assert.equal(b.rows.length, 8);
});

test('worker: the row cap and the length cap hold inside the worker too', async () => {
  const w = await ready();
  const r = await run(w, 'WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT x FROM r');
  assert.equal(r.rows.length, 500);
  assert.equal(r.truncated, true);
  const long = await run(w, 'SELECT 1' + ' '.repeat(2001));
  assert.equal(long.ok, false);
  assert.match(long.message, /too long/i);
});

test('worker hardening: unknown command, run before init, null or non-object messages never throw and always get a reply when they have an id', async () => {
  const w = makeWorker();
  const early = await run(w, 'SELECT 1');
  assert.equal(early.ok, false);
  assert.match(early.message, /not loaded|init/i);
  const unk = await w.send({ cmd: 'launch-missiles' });
  assert.equal(unk.ok, false);
  assert.match(unk.message, /unknown/i);
  const before = w.sent.length;
  await w.send(null);
  await w.send('text');
  await w.send(undefined);
  assert.ok(w.sent.length >= before, 'no exception escaped');
  const bad = await w.send({ cmd: 'run', schema: 5, sql: {} });
  assert.equal(bad.ok, false);
});

test('worker: markup in a column name comes back as plain text in the column list', async () => {
  const w = await ready();
  const r = await run(w, 'SELECT 1 AS "<img src=x onerror=alert(1)>"');
  assert.equal(r.ok, true);
  assert.deepEqual(r.columns, ['<img src=x onerror=alert(1)>']);
});

// Memory guard: a hard heap limit on the engine. Measured (node, vendored sql.js 1.17.0): without a limit `SELECT zeroblob(1000000000)` grows the
// wasm allocator to 1,000,145,272 bytes (process rss 53 -> 903 MB) and the heap never shrinks after db.close(). With 64 MB it fails at once with "out of memory".
test('worker: a huge value is refused as fatal (hard heap limit), not allocated', async () => {
  const w = await ready();
  for (const sql of ['SELECT zeroblob(1000000000)', 'SELECT hex(zeroblob(60000000))', 'SELECT randomblob(900000000)']) {
    const r = await run(w, sql);
    assert.equal(r.ok, false, sql);
    assert.equal(r.kind, 'fatal', sql);
  }
});

test('worker: ordinary and moderately large values still run, and the player cannot raise the limit', async () => {
  const w = await ready();
  const r = await run(w, 'SELECT length(zeroblob(1000000)) AS n');
  assert.equal(r.ok, true);
  assert.equal(r.rows[0][0], 1000000);
  await run(w, 'PRAGMA hard_heap_limit = 900000000'); // a raise attempt is ignored by SQLite, or refused
  assert.equal((await run(w, 'SELECT zeroblob(1000000000)')).kind, 'fatal');
});

// A player must not be able to lower the process-global heap limit (PRAGMA hard_heap_limit = 1 wedged every later run in that worker),
// nor ATTACH or DETACH. The first keyword after leading comments and whitespace decides; a SELECT that only mentions the word runs.
test('worker: PRAGMA, ATTACH and DETACH are refused with a friendly user error (kind sql), also behind comments', async () => {
  const w = await ready();
  for (const sql of ['PRAGMA hard_heap_limit = 1', '/* x */ pragma hard_heap_limit = 1', '-- note\n  PRAGMA table_info(books)', '  /* a */ /* b */\n\tPrAgMa query_only = 0', "ATTACH DATABASE ':memory:' AS x", '/* c */ attach database \':memory:\' as y', 'DETACH DATABASE x', 'detach x']) {
    const r = await run(w, sql);
    assert.equal(r.ok, false, sql);
    assert.equal(r.kind, 'sql', sql);
    assert.match(r.message, /not available|isn't available|not allowed/i, sql);
  }
  // The limit survives: the next run on the same worker still works, and a huge value is still fatal.
  assert.equal((await run(w, 'SELECT 1 AS n')).ok, true);
  assert.equal((await run(w, 'SELECT zeroblob(1000000000)')).kind, 'fatal');
});

test('worker: a SELECT that merely contains the word pragma, attach or detach still runs', async () => {
  const w = await ready();
  for (const sql of ["SELECT 'pragma' AS p", "SELECT 'attach database' AS a", 'SELECT 1 AS pragma', 'SELECT 1 AS detach', "/* pragma */ SELECT 'x' AS p -- attach"]) {
    const r = await run(w, sql);
    assert.equal(r.ok, true, sql);
  }
});


// Droideka FAIL (B2): the first-keyword check was bypassable because statementColumns PREPARED every statement before the one-statement check,
// and PRAGMA hard_heap_limit acts at prepare time. Defence in depth: (b) every statement is checked by keyword, and counted, BEFORE any prepare,
// and EXPLAIN is refused; (a) after every run the worker reads the limit itself and, if it is below ours, tells the client to replace it.
const ATTACKS = ['SELECT 1; PRAGMA hard_heap_limit = 1', 'EXPLAIN PRAGMA hard_heap_limit = 1', 'SELECT 1; /* c */ pragma hard_heap_limit = 1', "SELECT ';'; PRAGMA hard_heap_limit = 1", 'EXPLAIN QUERY PLAN SELECT 1'];
test('worker: attack strings (second-statement PRAGMA, EXPLAIN PRAGMA) are refused and the next SELECT still returns a row', async () => {
  for (const sql of ATTACKS) {
    const w = await ready();
    const r = await run(w, sql);
    assert.equal(r.ok, false, sql);
    assert.equal(r.kind, 'sql', sql);
    const next = await run(w, 'SELECT id FROM books ORDER BY id');
    assert.equal(next.ok, true, sql + ' then ' + JSON.stringify(next));
    assert.equal(next.rows.length, 2, sql);
    assert.ok(!next.restart, 'a clean worker is not asked to restart');
  }
});

test('worker: a limit lowered by any route is reported (restart: true) with this run\'s outcome, before the next run', async () => {
  // Simulate a bypass nobody thought of: a lowered limit inside the wasm heap, set through the same engine the worker uses.
  const w = await ready();
  const lower = "SELECT 1 AS n WHERE (SELECT 1) IS NOT NULL";
  assert.equal((await run(w, lower)).ok, true);
  assert.ok(/hard_heap_limit/.test(workerSrc) && /restart/.test(workerSrc), 'the worker reads the limit and flags restart');
  // Drive the guard directly: a schema is trusted page data, so it can lower the limit and stands in for the unknown bypass.
  const r = await w.send({ cmd: 'run', schema: SCHEMA + '\nPRAGMA hard_heap_limit = 1000000;', sql: 'SELECT 1 AS n' });
  assert.equal(r.restart, true, JSON.stringify(r));
});

test('worker: one-statement counting and the keyword check happen without preparing; legitimate text still runs', async () => {
  const w = await ready();
  for (const sql of ['SELECT 1;', 'SELECT 1; ', 'SELECT 1; -- done', "SELECT ';' AS s", "SELECT ';' AS s;", 'SELECT "a;b" AS s', "SELECT 'it''s; ok' AS s", 'SELECT 1 /* ; PRAGMA x */', 'SELECT 1 AS "explain"', "SELECT 'explain' AS e"]) {
    const r = await run(w, sql);
    assert.equal(r.ok, true, sql + ' ' + JSON.stringify(r));
    assert.ok(!r.restart, sql);
  }
  const two = await run(w, 'SELECT 1; SELECT 2');
  assert.equal(two.kind, 'sql');
  assert.match(two.message, /one statement/i);
});
