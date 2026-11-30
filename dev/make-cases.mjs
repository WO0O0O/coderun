// Writes the real days (days -2 to 4 with five cases, days 5 to 15 with two, S17) into data/puzzles.json from dev/cases-source.mjs. Every query is run on TWO SQLite
// builds (sql.js and node:sqlite). The file is written only if the engines agree with each other AND with the hand-derived values in the source,
// alternatives pass, mutants fail, and READ answers follow their rule. Placeholder days are created for the other days of day -2 to 7 (10 days, S9: 5 cases x 10 days).
// Usage: node dev/make-cases.mjs   (dev only, not shipped). All data is made up.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schemaSql } from '../engine/schema.mjs';
import { compareResults } from '../engine/resultset.mjs';
import { DAYS, RESERVE, readAnswer } from './cases-source.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vdir = join(root, 'vendor', 'sql.js');
const file = join(vdir, 'sql-wasm.js');
const mod = { exports: {} };
new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(mod, mod.exports, createRequire(file), vdir, file);
const SQL = await mod.exports({ locateFile: (f) => join(vdir, f) });
const run1 = (tables, sql) => { const db = new SQL.Database(); db.run(schemaSql(tables)); const st = db.prepare(sql); const columns = st.getColumnNames(); const rows = []; while (st.step()) rows.push(st.get()); st.free(); db.close(); return { columns, rows }; };
const run2 = (tables, sql) => { const db = new DatabaseSync(':memory:'); db.exec(schemaSql(tables)); const st = db.prepare(sql); const cols = st.columns().map((c) => c.name); const rows = st.all().map((o) => cols.map((c) => o[c])); db.close(); return { columns: cols, rows }; };
function both(tables, sql, opts) {
  const a = run1(tables, sql), b = run2(tables, sql);
  if (compareResults(a, b, opts).verdict !== 'hit') throw new Error('the two engines disagree on: ' + sql);
  return a;
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

function build(c) {
  const base = { v: 1, id: c.id, kind: c.kind, level: c.level, concepts: c.concepts, title: c.title, question: c.question, tables: c.tables };
  if (c.kind === 'write') {
    const opts = { ordered: false, needAlias: c.needAlias || [] };
    const got = both(c.tables, c.reference, opts);
    must(compareResults(c.expected, got, opts).verdict === 'hit', c.id + ': the reference does not equal the hand-derived expected result');
    for (const a of c.alternatives || []) must(compareResults(c.expected, both(c.tables, a, opts), opts).verdict === 'hit', c.id + ': alternative fails: ' + a);
    for (const m of c.mutants) must(compareResults(c.expected, run1(c.tables, m), opts).verdict !== 'hit', c.id + ': mutant passes: ' + m);
    return { ...base, check: { kind: 'resultset', ordered: false, needAlias: c.needAlias || [], allowEmpty: false, expected: got }, reference: c.reference, reveal: { idea: c.idea } };
  }
  const res = both(c.tables, c.query, { ordered: true });
  must(compareResults(c.result, res, { ordered: true }).verdict === 'hit', c.id + ': the shown query does not equal the hand-derived result');
  const ans = readAnswer(c, res);
  must(ans === c.answer, c.id + ': answer ' + ans + ' is not the hand-derived ' + c.answer);
  must(c.trap !== c.answer, c.id + ': the trap answer equals the answer');
  return { ...base, query: c.query, check: { kind: 'answer', type: 'number', answer: ans, result: res }, reveal: { idea: c.idea } };
}

const f = join(root, 'data', 'puzzles.json');
const real = new Map(DAYS.map((d) => [d.day, { v: 1, id: 'run-' + String(d.day + 3).padStart(4, '0'), lang: 'sql', day: d.day, ...(d.flavour ? { flavour: d.flavour } : {}), cases: d.cases.map(build) }]));
const out = [];
const LAST = Math.max(...DAYS.map((d) => d.day));
for (let day = -2; day <= LAST; day++) out.push(real.get(day) || { v: 1, id: 'run-' + String(day + 3).padStart(4, '0'), lang: 'sql', day, placeholder: true });
writeFileSync(f, JSON.stringify(out, null, 1) + '\n');
// The reserve is checked by the same gates (both engines, mutants, answer rules) but not shipped. Only ids and concept tags go to the lesson guard.
RESERVE.forEach(build);
writeFileSync(join(root, 'tools', 'reserve-concepts.json'), JSON.stringify(RESERVE.map((c) => ({ id: c.id, concepts: c.concepts })).sort((a, b) => a.id.localeCompare(b.id)), null, 1) + '\n');
console.log('wrote', out.length, 'day records; real days:', [...real.keys()].join(', '), '| cases:', [...real.values()].flatMap((d) => d.cases.map((c) => c.id + ':' + c.kind + ':L' + c.level)).join(' '));
