// The two real cases checked against TWO different SQLite builds: sql.js (engine 1, what players run) and node:sqlite (engine 2).
// A gate for these two records only (the full pipeline with a JS oracle comes in the content step). Skipped result: none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schemaSql } from '../engine/schema.mjs';
import { compareResults } from '../engine/resultset.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vdir = join(root, 'vendor', 'sql.js');
const pool = JSON.parse(readFileSync(join(root, 'data', 'puzzles.json'), 'utf8'));
const WRITE = pool.find((p) => p.day === 0), READ = pool.find((p) => p.day === 1);
const file = join(vdir, 'sql-wasm.js');
const mod = { exports: {} };
new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(mod, mod.exports, createRequire(file), vdir, file);
const SQL = await mod.exports({ locateFile: (f) => join(vdir, f) });

function engine1(tables, sql) {
  const db = new SQL.Database();
  db.run(schemaSql(tables));
  const st = db.prepare(sql);
  const columns = st.getColumnNames(); const rows = [];
  while (st.step()) rows.push(st.get());
  st.free(); db.close();
  return { columns, rows };
}
function engine2(tables, sql) {
  const db = new DatabaseSync(':memory:');
  db.exec(schemaSql(tables));
  const st = db.prepare(sql);
  const cols = st.columns().map((c) => c.name);
  const rows = st.all().map((o) => cols.map((c) => o[c]));
  db.close();
  return { columns: cols, rows };
}

test('WRITE case: the reference query on both engines equals the stored expected result', () => {
  const a = engine1(WRITE.tables, WRITE.reference), b = engine2(WRITE.tables, WRITE.reference);
  assert.equal(compareResults(WRITE.check.expected, a, { needAlias: WRITE.check.needAlias }).verdict, 'hit', 'engine 1');
  assert.equal(compareResults(WRITE.check.expected, b, { needAlias: WRITE.check.needAlias }).verdict, 'hit', 'engine 2');
});

test('WRITE case: a plausible wrong query fails (the data discriminates), and SELECT * fails', () => {
  const wrong = engine1(WRITE.tables, 'SELECT plan, COUNT(*) AS n FROM subscriptions GROUP BY plan');
  assert.notEqual(compareResults(WRITE.check.expected, wrong, { needAlias: WRITE.check.needAlias }).verdict, 'hit');
  assert.notEqual(compareResults(WRITE.check.expected, engine1(WRITE.tables, 'SELECT * FROM subscriptions'), {}).verdict, 'hit');
});

test('READ case: the shown query on both engines gives the stored result, and the stored answer is the n of the pro row', () => {
  const a = engine1(READ.tables, READ.query), b = engine2(READ.tables, READ.query);
  assert.equal(compareResults(READ.check.result, a, {}).verdict, 'hit', 'engine 1');
  assert.equal(compareResults(READ.check.result, b, {}).verdict, 'hit', 'engine 2');
  const pro = READ.check.result.rows.find((r) => r[0] === 'pro');
  assert.equal(pro[1], READ.check.answer);
});

test('READ case: the answer is not the naive one (the fan-out trap works): counting users gives a different number', () => {
  const users = engine1(READ.tables, "SELECT COUNT(*) FROM users WHERE plan = 'pro'").rows[0][0];
  assert.notEqual(users, READ.check.answer);
});
