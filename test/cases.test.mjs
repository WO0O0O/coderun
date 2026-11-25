// The ten real cases (days 0 and 1, five each) checked against TWO different SQLite builds: sql.js (engine 1, what players run) and node:sqlite (engine 2).
// The authoring source is dev/cases-source.mjs; the shipped file must equal what the source computes. A gate for these ten cases only
// (the full pipeline with a JS oracle comes in the content step).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schemaSql } from '../engine/schema.mjs';
import { compareResults } from '../engine/resultset.mjs';
import { RUN_SIZE } from '../engine/score.mjs';
import { DAYS, readAnswer } from '../dev/cases-source.mjs';
import { validDay } from '../js/model.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vdir = join(root, 'vendor', 'sql.js');
const pool = JSON.parse(readFileSync(join(root, 'data', 'puzzles.json'), 'utf8'));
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

test('the source holds days 0 and 1, five cases each, levels rising, a mix of READ and WRITE', () => {
  assert.deepEqual(DAYS.map((d) => d.day), [0, 1]);
  for (const d of DAYS) {
    assert.equal(d.cases.length, RUN_SIZE);
    const levels = d.cases.map((c) => c.level);
    assert.deepEqual(levels, [...levels].sort((a, b) => a - b), 'levels never fall');
    assert.ok(levels[RUN_SIZE - 1] > levels[0], 'the run ends harder than it starts');
    assert.ok(d.cases.some((c) => c.kind === 'read') && d.cases.some((c) => c.kind === 'write'));
  }
});

test('every WRITE case: reference and alternatives give the stored expected result on both engines; every mutant and SELECT * fail', () => {
  let n = 0;
  for (const d of DAYS) for (const c of d.cases.filter((x) => x.kind === 'write')) {
    const opts = { ordered: c.ordered === true, needAlias: c.needAlias || [] };
    for (const sql of [c.reference, ...(c.alternatives || [])]) {
      assert.equal(compareResults(c.expected, engine1(c.tables, sql), opts).verdict, 'hit', c.id + ' engine 1: ' + sql);
      assert.equal(compareResults(c.expected, engine2(c.tables, sql), opts).verdict, 'hit', c.id + ' engine 2: ' + sql);
    }
    assert.ok((c.mutants || []).length >= 2, c.id + ' has at least two mutants');
    for (const m of c.mutants) assert.notEqual(compareResults(c.expected, engine1(c.tables, m), opts).verdict, 'hit', c.id + ' mutant passes: ' + m);
    assert.notEqual(compareResults(c.expected, engine1(c.tables, 'SELECT * FROM ' + c.tables[0].name), opts).verdict, 'hit', c.id + ' SELECT *');
    n++;
  }
  assert.equal(n, 5, 'five WRITE cases in all');
});

test('every READ case: the shown query gives the stored result on both engines, the answer follows the stated rule, and the trap answer differs', () => {
  let n = 0;
  for (const d of DAYS) for (const c of d.cases.filter((x) => x.kind === 'read')) {
    const a = engine1(c.tables, c.query), b = engine2(c.tables, c.query);
    assert.equal(compareResults(a, b, { ordered: true }).verdict, 'hit', c.id + ' engines agree');
    assert.equal(compareResults(c.result, a, { ordered: true }).verdict, 'hit', c.id + ' equals the hand-derived result');
    assert.equal(readAnswer(c, a), c.answer, c.id + ' answer follows the rule');
    assert.notEqual(c.trap, c.answer, c.id + ' the tempting wrong answer is not the answer');
    n++;
  }
  assert.equal(n, 5, 'five READ cases in all');
});

test('the shipped file equals the source: ids, questions, tables, expected results and answers', () => {
  for (const d of DAYS) {
    const shipped = pool.find((x) => x.day === d.day);
    assert.ok(validDay(shipped), 'day ' + d.day + ' is valid');
    assert.equal(shipped.cases.length, RUN_SIZE);
    d.cases.forEach((c, i) => {
      const s = shipped.cases[i];
      assert.equal(s.id, c.id); assert.equal(s.kind, c.kind); assert.equal(s.level, c.level); assert.equal(s.question, c.question);
      assert.deepEqual(s.tables, c.tables);
      if (c.kind === 'write') { assert.deepEqual(s.check.expected, c.expected); assert.equal(s.reference, c.reference); assert.deepEqual(s.check.needAlias || [], c.needAlias || []); } else { assert.equal(s.check.answer, c.answer); assert.equal(s.query, c.query); }
      assert.ok(!('mutants' in s) && !('alternatives' in s), 'authoring-only fields are not shipped');
      assert.ok(s.reveal.idea.length > 20);
      assert.ok(!('hint' in s), 'no hint in the new format');
    });
  }
});
