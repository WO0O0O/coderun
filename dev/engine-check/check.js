// Engine check page script (dev only; copied into a TEMP copy of dist/ by dev/engine-check.mjs, never shipped).
// Runs the safety and answer-check cases of the engine plan against the REAL worker, client and comparator under the REAL vercel.json headers.
import { createSqlClient } from '/js/sqlclient.js';
import { compareResults } from '/engine/resultset.mjs';

const R = { cases: [], csp: [], done: false };
window.__check = R;
document.addEventListener('securitypolicyviolation', (e) => R.csp.push(e.violatedDirective + ' ' + e.blockedURI));
const vendorRequests = () => performance.getEntriesByType('resource').filter((e) => e.name.includes('/vendor/') || e.name.includes('/worker/')).length;

const books = [{ name: 'books', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'genre', type: 'TEXT' }, { name: 'price', type: 'REAL' }],
  rows: [[1, 'fantasy', 9.5], [2, 'fantasy', 7], [3, 'crime', 12], [4, 'crime', 8], [5, 'poetry', 5]] }];
const expected = { columns: ['genre', 'n'], rows: [['crime', 2], ['fantasy', 2], ['poetry', 1]] };
const c = createSqlClient();
const REC = (name, want, got, pass, ms, extra = {}) => R.cases.push({ name, want, got, pass: !!pass, ms: Math.round(ms), ...extra });
async function run(name, sql, want, test) {
  const t = performance.now();
  const r = await c.run(books, sql);
  const ms = performance.now() - t;
  const got = r.ok ? 'ok ' + r.result.rows.length + ' rows' + (r.result.truncated ? ' (truncated)' : '') : r.kind + ': ' + String(r.message).slice(0, 70);
  REC(name, want, got, test(r), ms);
  return r;
}
const isErr = (kind, re) => (r) => !r.ok && r.kind === kind && (!re || re.test(r.message));

try {
  const before = vendorRequests();
  const t0 = performance.now();
  await run('answer: group by', 'SELECT genre, COUNT(*) AS n FROM books GROUP BY genre', 'ok, compare = hit', (r) => r.ok && compareResults(expected, r.result).verdict === 'hit');
  const first = performance.now() - t0;
  REC('lazy: no engine request before the first run, requests after', 'before 0, after more than 0', before + ' before, ' + vendorRequests() + ' after', before === 0 && vendorRequests() > 0, first, { note: 'first run includes worker start and engine load' });
  await run('answer: wrong query is near or miss', 'SELECT genre FROM books', 'verdict miss', (r) => r.ok && compareResults(expected, r.result).verdict === 'miss');
  await run('answer: right values, other order and names', 'SELECT COUNT(*) AS c, genre AS g FROM books GROUP BY genre', 'verdict near (columns swapped)', (r) => r.ok && compareResults(expected, r.result).verdict === 'near');
  await run('DROP TABLE', 'DROP TABLE books', 'error (no result columns)', isErr('sql', /only queries|readonly/i));
  await run('INSERT', "INSERT INTO books VALUES (9, 'x', 1)", 'error', isErr('sql'));
  await run('two statements', 'SELECT 1; SELECT 2', 'error one statement', isErr('sql', /one statement/i));
  await run('WITH ... DELETE', 'WITH t AS (SELECT 1) DELETE FROM books', 'error', isErr('sql'));
  await run("string containing --", "SELECT '--' AS x", 'ok, one row [--]', (r) => r.ok && r.result.rows[0][0] === '--');
  await run('comment trick inside a statement', 'SELECT 1 /* ; DROP TABLE books */', 'ok', (r) => r.ok && r.result.rows[0][0] === 1);
  await run('comment-only input', '-- nothing here', 'error write a query first', isErr('sql', /write a query/i));
  await run('PRAGMA writable_schema', 'PRAGMA writable_schema = 1', 'error', isErr('sql'));
  await run('ATTACH', "ATTACH DATABASE ':memory:' AS x", 'error', isErr('sql'));
  await run('load_extension', "SELECT load_extension('x')", 'error', isErr('sql'));
  await run('syntax error', 'SELEC 1', 'error syntax', isErr('sql', /syntax/i));
  await run('unknown column', 'SELECT nme FROM books', 'error no such column', isErr('sql', /no such column/i));
  await run('text that looks like markup stays plain text', "SELECT '<img src=x onerror=alert(1)>' AS x", 'ok, value unchanged', (r) => r.ok && r.result.rows[0][0] === '<img src=x onerror=alert(1)>');
  await run('over 2000 characters', 'SELECT 1' + ' '.repeat(2000), 'input error, no worker work', isErr('input'));
  await run('unbounded recursive CTE, no sort (row cap)', 'WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT x FROM r', 'ok, 500 rows, truncated', (r) => r.ok && r.result.rows.length === 500 && r.result.truncated === true);
  for (const [name, sql] of [['unbounded sort (timeout)', 'WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT x FROM r ORDER BY x DESC'], ['zeroblob(1e9)', 'SELECT zeroblob(1000000000)']]) {
    const t = performance.now();
    const r = await run(name, sql, 'timeout or fatal within about 2 s, worker replaced', (x) => !x.ok && (x.kind === 'timeout' || x.kind === 'fatal') && performance.now() - t < 3500);
    const after = await run(name + ': next run works on a fresh worker', 'SELECT 1', 'ok', (x) => x.ok && x.result.rows[0][0] === 1);
    void r; void after;
  }
} catch (e) { REC('harness', 'no exception', String(e && e.message ? e.message : e), false, 0); }
c.dispose();
R.done = true;
