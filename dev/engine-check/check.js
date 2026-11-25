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
  await run('DROP TABLE (zero-column layer)', 'DROP TABLE books', 'error: only queries that return rows', isErr('sql', /only queries that return rows/i));
  await run('DELETE ... RETURNING (query_only layer)', 'DELETE FROM books RETURNING *', 'error: readonly', isErr('sql', /readonly/i));
  await run('INSERT ... RETURNING (query_only layer)', "INSERT INTO books VALUES (9, 'x', 1) RETURNING id", 'error: readonly', isErr('sql', /readonly/i));
  await run('UPDATE ... RETURNING (query_only layer)', 'UPDATE books SET price = 1 RETURNING price', 'error: readonly', isErr('sql', /readonly/i));
  await run('trailing semicolon', 'SELECT 1;', 'ok', (r) => r.ok && r.result.rows[0][0] === 1);
  await run('trailing semicolon and comment', 'SELECT 1; -- done', 'ok', (r) => r.ok && r.result.rows[0][0] === 1);
  await run('empty statements after the query (SELECT 1;;)', 'SELECT 1;;', 'ok (documented: empty statements do not count)', (r) => r.ok && r.result.rows[0][0] === 1);
  await run('ordinary error containing "oom" is not fatal', 'SELECT rooms FROM books', 'sql: no such column, worker kept', isErr('sql', /no such column: rooms/i));
  await run('triple cross join', 'SELECT COUNT(*) FROM books a, books b, books c', 'ok, 125', (r) => r.ok && r.result.rows[0][0] === 125);
  await run('big ORDER BY over a cross join', 'SELECT a.id FROM books a, books b, books c, books d, books e, books f, books g, books h ORDER BY a.price DESC, b.price, c.price, d.price', 'ok (500 rows, truncated) or timeout within 2 s, never a hang', (r) => (r.ok && r.result.rows.length === 500) || (!r.ok && (r.kind === 'timeout' || r.kind === 'fatal')));
  await run('after the heavy query the engine still works', 'SELECT 1', 'ok', (r) => r.ok);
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
  {
    const name = 'unbounded sort (timeout)';
    const t = performance.now();
    await run(name, 'WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT x FROM r ORDER BY x DESC', 'timeout or fatal within about 2 s, worker replaced', (x) => !x.ok && (x.kind === 'timeout' || x.kind === 'fatal') && performance.now() - t < 3500);
    await run(name + ': next run works on a fresh worker', 'SELECT 1', 'ok', (x) => x.ok && x.result.rows[0][0] === 1);
  }
  // Memory guard (hard heap limit 64 MB in the worker). Measured without it: zeroblob(1e9) grew the wasm allocator to 1.0 GB and returned ok.
  for (const [name, sql] of [['zeroblob(1e9)', 'SELECT zeroblob(1000000000)'], ['hex(zeroblob(6e7))', 'SELECT hex(zeroblob(60000000))'], ['randomblob(9e8)', 'SELECT randomblob(900000000)']]) {
    const t = performance.now();
    await run(name, sql, 'fatal at once (heap limit), worker replaced', (x) => !x.ok && x.kind === 'fatal' && performance.now() - t < 1000);
    await run(name + ': next run works on a fresh worker', 'SELECT 1', 'ok', (x) => x.ok && x.result.rows[0][0] === 1);
  }
  // Player PRAGMA / ATTACH / DETACH are refused as a user error (kind sql), and the worker is not wedged afterwards.
  for (const [name, sql] of [['PRAGMA hard_heap_limit=1', 'PRAGMA hard_heap_limit = 1'], ['comment then pragma', '/* x */ pragma hard_heap_limit = 1'], ['ATTACH', "ATTACH DATABASE ':memory:' AS x"], ['DETACH', 'DETACH DATABASE x']]) {
    await run(name, sql, 'refused as an ordinary error (kind sql)', isErr('sql'));
    await run(name + ': next run works', 'SELECT 1', 'ok', (x) => x.ok && x.result.rows[0][0] === 1);
  }
  // Droideka FAIL (B2): a PRAGMA behind a first statement, or behind EXPLAIN, used to lower the limit at prepare time. Both are refused, and the next run returns a row.
  for (const [name, sql] of [['SELECT 1; PRAGMA hard_heap_limit=1', 'SELECT 1; PRAGMA hard_heap_limit = 1'], ['EXPLAIN PRAGMA hard_heap_limit=1', 'EXPLAIN PRAGMA hard_heap_limit = 1']]) {
    await run(name, sql, 'refused as an ordinary error (kind sql)', isErr('sql'));
    await run(name + ': next SELECT returns a row', 'SELECT 1', 'ok', (x) => x.ok && x.result.rows[0][0] === 1);
  }
  await run('trailing semicolon still runs', 'SELECT 1;', 'ok', (x) => x.ok && x.result.rows[0][0] === 1);
  await run('semicolon inside a string still runs', "SELECT ';' AS s", 'ok', (x) => x.ok && x.result.rows[0][0] === ';');
  await run("SELECT 'pragma' still runs", "SELECT 'pragma' AS p", 'ok', (x) => x.ok && x.result.rows[0][0] === 'pragma');
  await run('1 MB blob still runs', 'SELECT length(zeroblob(1000000))', 'ok, 1000000', (x) => x.ok && x.result.rows[0][0] === 1000000);
} catch (e) { REC('harness', 'no exception', String(e && e.message ? e.message : e), false, 0); }
c.dispose();
R.done = true;
