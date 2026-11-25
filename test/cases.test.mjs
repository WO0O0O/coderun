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

test('the source holds days -2 to 7, five cases each, levels rising, a mix of READ and WRITE', () => {
  assert.deepEqual(DAYS.map((d) => d.day).sort((a, b) => a - b), [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7]);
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
  assert.equal(n, 25, 'twenty-five WRITE cases in all');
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
  assert.equal(n, 25, 'twenty-five READ cases in all');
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

// Authoring plan (spec/authoring-plan.md) rules for batch B1 (authoring days A2 and A3 = pool days 2 and 3).
const PLAN = { 2: { levels: [1, 2, 3, 4, 5], kinds: 'wrwrw' }, 3: { levels: [1, 2, 3, 3, 4], kinds: 'rwrwr' },
  4: { levels: [1, 2, 3, 4, 5], kinds: 'wrwrw' }, 5: { levels: [1, 2, 3, 3, 4], kinds: 'rwrwr' },
  6: { levels: [1, 2, 3, 4, 5], kinds: 'wrwrw' }, 7: { levels: [2, 3, 3, 4, 5], kinds: 'rwrwr' },
  '-2': { levels: [1, 1, 2, 3, 4], kinds: 'wrwrw' }, '-1': { levels: [1, 1, 2, 3, 4], kinds: 'rwrwr' } }; // days 4 and 5 = B2, 6 and 7 = B3, -2 and -1 = B4 (gentle back days)
test('batches B1 to B4: pool days -2 to 7 follow the plan curve and the READ/WRITE mix, carry their flavour line, and are language-neutral', () => {
  for (const [dn, p] of Object.entries(PLAN)) {
    const d = DAYS.find((x) => x.day === Number(dn));
    assert.ok(d, 'day ' + dn + ' is authored');
    assert.deepEqual(d.cases.map((c) => c.level), p.levels, 'day ' + dn + ' curve');
    assert.equal(d.cases.map((c) => c.kind[0]).join(''), p.kinds, 'day ' + dn + ' mix');
    assert.ok(typeof d.flavour === 'string' && d.flavour.length >= 20 && d.flavour.length <= 90, 'day ' + dn + ' flavour length');
    assert.equal(pool.find((x) => x.day === d.day).flavour, d.flavour, 'flavour is shipped');
    for (const c of d.cases) {
      for (const s of [c.title, c.question, d.flavour]) assert.ok(!/sql/i.test(s), 'language-neutral: ' + s);
      for (const t of c.tables) assert.ok(t.rows.length < 30, c.id + ' table ' + t.name + ' is small');
      const nums = JSON.stringify([c.expected, c.result, c.tables]).match(/-?\d+\.\d+/g) || [];
      assert.ok(nums.every((x) => x.split('.')[1].length <= 4), c.id + ' at most 4 decimals');
      assert.ok(c.mutants === undefined || c.mutants.length >= 2);
    }
  }
  assert.equal(new Set(DAYS.flatMap((d) => d.cases.map((c) => c.id))).size, 10 * RUN_SIZE, 'unique case ids');
});

test('after B4 no puzzle placeholder is left: make-dist names only the LAUNCH_DAY placeholder', async () => {
  const { placeholderProblems } = await import('../tools/make-dist.mjs');
  assert.deepEqual(placeholderProblems(root), ['LAUNCH_DAY is a placeholder (js/model.js)']);
  assert.ok(pool.every((d) => d.placeholder !== true), 'no placeholder day in the pool');
});

// Batch B4 content rules: the back days are a new player's first archive entries; integer division and NULL-drops-the-row were already used.
test('batch B4: RANK vs DENSE_RANK is covered; integer division and NULL are not repeated; the slice case leads with the grand total', () => {
  const b4 = DAYS.filter((d) => d.day < 0).flatMap((d) => d.cases);
  assert.equal(b4.length, 10);
  assert.ok(b4.some((c) => c.concepts.includes('rank') && c.concepts.includes('dense-rank')), 'RANK vs DENSE_RANK case');
  for (const c of b4) {
    assert.ok(!c.concepts.includes('integer-division') && !c.concepts.includes('null'), c.id + ' repeats a used lesson');
    assert.ok(!JSON.stringify(c.tables).includes('null'), c.id + ' has no NULL data');
  }
  const slice = DAYS.flatMap((d) => d.cases).find((c) => c.id === 'sql-0013-3');
  assert.ok(!slice.concepts.includes('integer-division'), 'integer division is taught once (The buy rate)');
  assert.ok(/^Divide by the grand total/.test(slice.idea), 'the slice idea leads with the grand total');
});
