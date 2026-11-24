// Writes the two real cases (day 0 WRITE, day 1 READ) into data/puzzles.json. Expected results are COMPUTED here by running the reference on
// two SQLite builds (sql.js and node:sqlite) and are written only if they agree; nobody types an expected result by hand.
// Usage: node dev/make-cases.mjs   (dev only, not shipped). All data is made up.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schemaSql } from '../engine/schema.mjs';
import { compareResults } from '../engine/resultset.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vdir = join(root, 'vendor', 'sql.js');
const file = join(vdir, 'sql-wasm.js');
const mod = { exports: {} };
new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(mod, mod.exports, createRequire(file), vdir, file);
const SQL = await mod.exports({ locateFile: (f) => join(vdir, f) });
const run1 = (tables, sql) => { const db = new SQL.Database(); db.run(schemaSql(tables)); const st = db.prepare(sql); const columns = st.getColumnNames(); const rows = []; while (st.step()) rows.push(st.get()); st.free(); db.close(); return { columns, rows }; };
const run2 = (tables, sql) => { const db = new DatabaseSync(':memory:'); db.exec(schemaSql(tables)); const st = db.prepare(sql); const cols = st.columns().map((c) => c.name); const rows = st.all().map((o) => cols.map((c) => o[c])); db.close(); return { columns: cols, rows }; };
function both(tables, sql) {
  const a = run1(tables, sql), b = run2(tables, sql);
  if (compareResults(a, b).verdict !== 'hit') throw new Error('the two engines disagree on: ' + sql);
  return a;
}

const subs = { name: 'subscriptions', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'customer', type: 'TEXT' }, { name: 'plan', type: 'TEXT' }, { name: 'status', type: 'TEXT' }, { name: 'mrr', type: 'INTEGER' }],
  rows: [[1, 'acme', 'pro', 'active', 49], [2, 'bluth', 'pro', 'active', 49], [3, 'cyber', 'free', 'active', 0], [4, 'dunder', 'pro', 'churned', 49], [5, 'evil', 'team', 'active', 99],
    [6, 'fizz', 'free', 'churned', 0], [7, 'globex', 'team', 'active', 99], [8, 'hooli', 'free', 'active', 0], [9, 'initech', 'pro', 'active', 49], [10, 'umbrella', 'team', 'churned', 99]] };
const writeRef = "SELECT plan, COUNT(*) AS n FROM subscriptions WHERE status = 'active' GROUP BY plan";
const writeRec = {
  v: 1, id: 'sql-0007', lang: 'sql', kind: 'write', day: 0, level: 2, concepts: ['where', 'group-by', 'count'],
  title: 'The vault count',
  question: 'How many active subscriptions does each plan have? Show the plan and the count, with the count named n.',
  tables: [subs],
  check: { kind: 'resultset', ordered: false, needAlias: ['n'], allowEmpty: false, expected: both([subs], writeRef) },
  reference: writeRef,
  reveal: { idea: 'WHERE removes the rows you do not want before GROUP BY makes the groups, so COUNT(*) only counts what is left.', whyNot: [{ query: 'SELECT plan, COUNT(*) AS n FROM subscriptions GROUP BY plan', why: 'It counts churned subscriptions too.' }], dialectNote: '' },
  hint: 'Filter first, then group.',
};

const users = { name: 'users', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'name', type: 'TEXT' }, { name: 'plan', type: 'TEXT' }], rows: [[1, 'ada', 'pro'], [2, 'ben', 'pro'], [3, 'cy', 'free'], [4, 'dee', 'free']] };
const invoices = { name: 'invoices', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'user_id', type: 'INTEGER' }, { name: 'amount', type: 'INTEGER' }], rows: [[1, 1, 49], [2, 1, 49], [3, 1, 49], [4, 2, 49], [5, 3, 0]] };
const readQuery = 'SELECT u.plan, COUNT(*) AS n\nFROM users u\nLEFT JOIN invoices i ON i.user_id = u.id\nGROUP BY u.plan';
const readResult = both([users, invoices], readQuery);
const proRow = readResult.rows.find((r) => r[0] === 'pro');
const readRec = {
  v: 1, id: 'sql-0008', lang: 'sql', kind: 'read', day: 1, level: 3, concepts: ['left-join', 'fan-out', 'count'],
  title: 'The double count',
  question: 'What number does the pro row show in column n?',
  query: readQuery,
  tables: [users, invoices],
  check: { kind: 'answer', type: 'number', answer: proRow[1], result: readResult },
  reveal: { idea: 'A LEFT JOIN repeats a user once for every invoice, so COUNT(*) counts invoice rows (and one row for a user with none), not users.', whyNot: [] },
  hint: 'Count the rows after the join, not the users.',
};

const f = join(root, 'data', 'puzzles.json');
const pool = JSON.parse(readFileSync(f, 'utf8'));
const out = pool.map((p) => (p.day === 0 ? writeRec : p.day === 1 ? readRec : p));
writeFileSync(f, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', out.length, 'records; real cases:', writeRec.id, readRec.id, '| WRITE expected', JSON.stringify(writeRec.check.expected.rows), '| READ answer', readRec.check.answer, JSON.stringify(readResult.rows));
