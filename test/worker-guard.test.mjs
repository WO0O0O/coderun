// Own file, so its own process: lowering the heap limit is process-global in the wasm and must not leak into the other worker tests.
// The real worker source and the real vendored sql.js, as in worker.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vdir = join(root, 'vendor', 'sql.js');
const workerSrc = readFileSync(join(root, 'worker', 'sql-worker.js'), 'utf8');
const SCHEMA = 'CREATE TABLE books (id INTEGER);\nINSERT INTO books VALUES (1);';
const file = join(vdir, 'sql-wasm.js');
const mod = { exports: {} };
new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(mod, mod.exports, createRequire(file), vdir, file);

test('worker: a limit lowered by any route is reported (restart: true) with this run\'s outcome', async () => {
  const sent = [];
  const self = { postMessage: (m) => sent.push(m), initSqlJs: () => mod.exports({ locateFile: (f) => join(vdir, f) }) };
  new Function('self', 'importScripts', workerSrc)(self, () => {});
  await self.onmessage({ data: { id: 1, cmd: 'init' } });
  // Stand-in for a bypass nobody thought of: the schema is trusted page data, so it can lower the limit after our own 64 MB is set.
  await self.onmessage({ data: { id: 2, cmd: 'run', schema: SCHEMA + '\nPRAGMA hard_heap_limit = 1000000;', sql: 'SELECT id FROM books' } });
  const r = sent[1];
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.rows, [[1]], 'this run\'s outcome is still delivered');
  assert.equal(r.restart, true);
});
