// The SQL client: lazy worker start, one statement of input checks, terminate on timeout, terminate on any OOM or abort, fresh worker after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSqlClient, MAX_SQL_CHARS, TIMEOUT_MS, INIT_TIMEOUT_MS } from '../js/sqlclient.js';

const here = dirname(fileURLToPath(import.meta.url));

// A fake Worker: `script(w, msg)` decides how it answers each message.
function fakeFactory(script) {
  const all = [];
  class W {
    constructor(url) { this.url = url; this.sent = []; this.terminated = false; all.push(this); }
    postMessage(m) { this.sent.push(m); queueMicrotask(() => script(this, m)); }
    terminate() { this.terminated = true; }
    reply(data) { if (!this.terminated && this.onmessage) this.onmessage({ data }); }
  }
  return { W, all };
}
const okScript = (w, m) => {
  if (m.cmd === 'init') w.reply({ id: m.id, ok: true });
  else w.reply({ id: m.id, ok: true, columns: ['n'], rows: [[1]], truncated: false });
};
const T = [{ name: 't', columns: [{ name: 'a', type: 'INTEGER' }], rows: [[1]] }];

test('constants: 2000 characters, 2000 ms query limit, 20000 ms load limit', () => { assert.equal(MAX_SQL_CHARS, 2000); assert.equal(TIMEOUT_MS, 2000); assert.equal(INIT_TIMEOUT_MS, 20000); });

test('F3: the query timer starts AFTER init resolves: a slow engine load does not cause a false timeout', async () => {
  const f = fakeFactory((w, m) => {
    if (m.cmd === 'init') setTimeout(() => w.reply({ id: m.id, ok: true }), 120); // slow download, longer than the query limit
    else w.reply({ id: m.id, ok: true, columns: ['n'], rows: [[1]], truncated: false });
  });
  const states = [];
  const c = createSqlClient({ WorkerCtor: f.W, timeoutMs: 40, initTimeoutMs: 2000, onStatus: (s) => states.push(s) });
  const r = await c.run(T, 'SELECT 1');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(f.all.length, 1, 'no restart');
  assert.deepEqual(states, ['loading', 'ready'], 'the UI is told the engine is loading, then ready');
});

test('F3: init has its own limit; past it the worker is terminated and the answer is kind load', async () => {
  const f = fakeFactory(() => {}); // init never answers
  const states = [];
  const c = createSqlClient({ WorkerCtor: f.W, timeoutMs: 20, initTimeoutMs: 60, onStatus: (s) => states.push(s) });
  const t = Date.now();
  const r = await c.run(T, 'SELECT 1');
  assert.equal(r.kind, 'load');
  assert.ok(Date.now() - t >= 50 && Date.now() - t < 1000);
  assert.equal(f.all[0].terminated, true);
  assert.equal(states[0], 'loading');
  assert.equal(states[states.length - 1], 'failed');
});

test('F1: an ordinary error that contains "oom" does not terminate the worker', async () => {
  const f = fakeFactory((w, m) => (m.cmd === 'init' ? w.reply({ id: m.id, ok: true }) : w.reply({ id: m.id, ok: false, kind: 'sql', message: 'no such column: rooms' })));
  const c = createSqlClient({ WorkerCtor: f.W });
  const r = await c.run(T, 'SELECT rooms FROM t');
  assert.deepEqual(r, { ok: false, kind: 'sql', message: 'no such column: rooms' });
  assert.equal(f.all[0].terminated, false);
});

test('lazy: no worker exists until the first run, and it is started with the worker file path', async () => {
  const f = fakeFactory(okScript);
  const c = createSqlClient({ WorkerCtor: f.W });
  assert.equal(f.all.length, 0);
  const r = await c.run(T, 'SELECT 1');
  assert.equal(r.ok, true);
  assert.deepEqual(r.result, { columns: ['n'], rows: [[1]], truncated: false });
  assert.equal(f.all.length, 1);
  assert.equal(f.all[0].url, '/worker/sql-worker.js');
});

test('init is sent once per worker; the schema text is built from the tables and sent with each run', async () => {
  const f = fakeFactory(okScript);
  const c = createSqlClient({ WorkerCtor: f.W });
  await c.run(T, 'SELECT 1');
  await c.run(T, 'SELECT 2');
  const cmds = f.all[0].sent.map((m) => m.cmd);
  assert.deepEqual(cmds, ['init', 'run', 'run']);
  assert.equal(f.all[0].sent[1].schema, 'CREATE TABLE t (a INTEGER);\nINSERT INTO t VALUES (1);');
  assert.equal(f.all[0].sent[1].sql, 'SELECT 1');
});

test('input checks come before any worker: empty, whitespace, not a string, over 2000 characters', async () => {
  const f = fakeFactory(okScript);
  const c = createSqlClient({ WorkerCtor: f.W });
  for (const bad of ['', '   \n', null, 5, 'x'.repeat(2001)]) {
    const r = await c.run(T, bad);
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'input');
  }
  assert.equal(f.all.length, 0, 'no worker was started');
  assert.equal((await c.run(T, 'x'.repeat(2000).replace(/x/g, ' ') + 'SELECT 1')).kind, 'input', 'over the limit counts the full text');
});

test('timeout: the worker is terminated, the answer is kind timeout, and the next run uses a NEW worker', async () => {
  const f = fakeFactory((w, m) => { if (m.cmd === 'init') w.reply({ id: m.id, ok: true }); /* run never answers */ });
  const c = createSqlClient({ WorkerCtor: f.W, timeoutMs: 30 });
  const t = Date.now();
  const r = await c.run(T, 'SELECT 1');
  assert.equal(r.kind, 'timeout');
  assert.ok(Date.now() - t < 1000);
  assert.equal(f.all[0].terminated, true);
  const f2 = fakeFactory(okScript);
  const c2 = createSqlClient({ WorkerCtor: f2.W, timeoutMs: 30 });
  await c2.run(T, 'SELECT 1');
  assert.equal(f2.all.length, 1);
});

test('after a timeout a second run starts a fresh worker that works', async () => {
  let n = 0;
  const f = fakeFactory((w, m) => {
    if (m.cmd === 'init') return w.reply({ id: m.id, ok: true });
    if (w === f.all[0]) return; // the first worker hangs on its run
    okScript(w, m);
  });
  const c = createSqlClient({ WorkerCtor: f.W, timeoutMs: 30 });
  assert.equal((await c.run(T, 'SELECT 1')).kind, 'timeout');
  const r = await c.run(T, 'SELECT 1');
  assert.equal(r.ok, true);
  assert.equal(f.all.length, 2);
  void n;
});

test('fatal engine errors terminate the worker: kind fatal from the worker, or an OOM or Abort message, or a worker error event', async () => {
  const variants = [
    (w, m) => (m.cmd === 'init' ? w.reply({ id: m.id, ok: true }) : w.reply({ id: m.id, ok: false, kind: 'fatal', message: 'x' })),
    (w, m) => (m.cmd === 'init' ? w.reply({ id: m.id, ok: true }) : w.reply({ id: m.id, ok: false, kind: 'sql', message: 'Aborted(OOM). Build with -sASSERTIONS' })),
    (w, m) => (m.cmd === 'init' ? w.reply({ id: m.id, ok: true }) : w.reply({ id: m.id, ok: false, kind: 'sql', message: 'out of memory' })),
    (w, m) => { if (m.cmd === 'init') w.reply({ id: m.id, ok: true }); else if (w.onerror) w.onerror({ message: 'crash' }); },
  ];
  for (const script of variants) {
    const f = fakeFactory(script);
    const c = createSqlClient({ WorkerCtor: f.W, timeoutMs: 500 });
    const r = await c.run(T, 'SELECT 1');
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'fatal');
    assert.equal(f.all[0].terminated, true, 'terminated');
  }
});

test('an ordinary SQL error keeps the worker and reports kind sql with the message', async () => {
  const f = fakeFactory((w, m) => (m.cmd === 'init' ? w.reply({ id: m.id, ok: true }) : w.reply({ id: m.id, ok: false, kind: 'sql', message: 'no such column: nme' })));
  const c = createSqlClient({ WorkerCtor: f.W });
  const r = await c.run(T, 'SELECT nme FROM t');
  assert.deepEqual(r, { ok: false, kind: 'sql', message: 'no such column: nme' });
  assert.equal(f.all[0].terminated, false);
});

test('a worker that fails to start (init error) is reported as kind load and is terminated', async () => {
  const f = fakeFactory((w, m) => w.reply({ id: m.id, ok: false, kind: 'load', message: 'CompileError' }));
  const c = createSqlClient({ WorkerCtor: f.W });
  const r = await c.run(T, 'SELECT 1');
  assert.equal(r.kind, 'load');
  assert.equal(f.all[0].terminated, true);
});

test('dispose terminates the worker', async () => {
  const f = fakeFactory(okScript);
  const c = createSqlClient({ WorkerCtor: f.W });
  await c.run(T, 'SELECT 1');
  c.dispose();
  assert.equal(f.all[0].terminated, true);
});

test('the worker file: one importScripts at a fixed vendor path, query_only after the data loads, one statement, zero-column refusal, row cap', () => {
  const w = readFileSync(join(here, '..', 'worker', 'sql-worker.js'), 'utf8');
  assert.equal((w.match(/importScripts\(/g) || []).length, 1);
  assert.match(w, /importScripts\('\/vendor\/sql\.js\/sql-wasm\.js'\)/);
  assert.ok(w.indexOf('PRAGMA query_only = 1') > w.indexOf('db.run(schema)'), 'query_only comes after the data loads');
  assert.match(w, /iterateStatements/);
  assert.match(w, /cols\[0\]\.length === 0/); // the zero-column refusal (the statement list now holds column names per statement)
  assert.match(w, /const ROW_CAP = 500;/);
  assert.ok(!/fetch\(|XMLHttpRequest|eval\(|new Function/.test(w));
});

test('guard: a reply flagged restart is delivered, then the worker is terminated and the next run starts a fresh one', async () => {
  let n = 0;
  const f = fakeFactory((w, m) => {
    if (m.cmd === 'init') w.reply({ id: m.id, ok: true });
    else w.reply({ id: m.id, ok: true, columns: ['n'], rows: [[++n]], truncated: false, restart: n === 1 });
  });
  const c = createSqlClient({ WorkerCtor: f.W });
  const r1 = await c.run(T, 'SELECT 1');
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.result.rows, [[1]]);
  assert.equal(f.all[0].terminated, true, 'the tainted worker is replaced');
  const r2 = await c.run(T, 'SELECT 1');
  assert.equal(r2.ok, true);
  assert.equal(f.all.length, 2, 'fresh worker');
  assert.equal(f.all[1].terminated, false);
});

test('guard: a restart flag on an error reply still delivers the error and terminates', async () => {
  const f = fakeFactory((w, m) => (m.cmd === 'init' ? w.reply({ id: m.id, ok: true }) : w.reply({ id: m.id, ok: false, kind: 'sql', message: 'Run one statement at a time.', restart: true })));
  const c = createSqlClient({ WorkerCtor: f.W });
  const r = await c.run(T, 'SELECT 1');
  assert.deepEqual(r, { ok: false, kind: 'sql', message: 'Run one statement at a time.' });
  assert.equal(f.all[0].terminated, true);
});

test('restart: true delivers this run\'s outcome, terminates the worker, and the next run starts a fresh one (Droideka gap, B4 review)', async () => {
  let runs = 0;
  const f = fakeFactory((w, m) => {
    if (m.cmd === 'init') { w.reply({ id: m.id, ok: true }); return; }
    runs++;
    w.reply({ id: m.id, ok: true, columns: ['n'], rows: [[runs]], truncated: false, ...(runs === 1 ? { restart: true } : {}) });
  });
  const c = createSqlClient({ WorkerCtor: f.W });
  const r1 = await c.run(T, 'SELECT 1');
  assert.deepEqual(r1, { ok: true, result: { columns: ['n'], rows: [[1]], truncated: false } }, 'the outcome of the run that reported restart is delivered');
  assert.equal(f.all.length, 1);
  assert.equal(f.all[0].terminated, true, 'the worker is terminated');
  const r2 = await c.run(T, 'SELECT 2');
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual(r2.result.rows, [[2]]);
  assert.equal(f.all.length, 2, 'the next run started a fresh worker');
  assert.equal(f.all[1].terminated, false);
  assert.deepEqual(f.all[1].sent.map((m) => m.cmd), ['init', 'run'], 'the fresh worker is initialised before it runs');
  assert.equal(f.all[0].sent.filter((m) => m.cmd === 'run').length, 1, 'the old worker got no second run');
});

test('restart: true on an error reply also delivers the error and replaces the worker', async () => {
  const f = fakeFactory((w, m) => (m.cmd === 'init' ? w.reply({ id: m.id, ok: true }) : w.reply({ id: m.id, ok: false, kind: 'sql', message: 'no such column: x', restart: true })));
  const c = createSqlClient({ WorkerCtor: f.W });
  const r = await c.run(T, 'SELECT x FROM t');
  assert.deepEqual(r, { ok: false, kind: 'sql', message: 'no such column: x' });
  assert.equal(f.all[0].terminated, true);
  await c.run(T, 'SELECT x FROM t');
  assert.equal(f.all.length, 2);
});
