// Engine worker (classic worker). Runs one query per message on a fresh in-memory database and sends back plain values.
// importScripts is used once, on a fixed path: sql.js is a UMD script, so a module worker cannot load it (named exception in the deploy test).
// Messages in: { id, cmd: 'init' } and { id, cmd: 'run', schema, sql }. Messages out: { id, ok: true, ... } or { id, ok: false, kind, message }.
// Layers: fresh database per run and thrown away, data loaded THEN query_only turned on, exactly one statement (a trailing semicolon, comments
// and empty statements after it do not count), a statement with no result columns is not a query, at most ROW_CAP rows are read, and the
// text length is capped here as well as in the page. The page terminates this worker on a timeout or any abort.
const ROW_CAP = 500;
const MAX_SQL_CHARS = 2000;
const MAX_SCHEMA_CHARS = 200000;
const HEAP_LIMIT_BYTES = 64 * 1024 * 1024;
let SQL = null;

class UserError extends Error {}
const plain = (v) => (v instanceof Uint8Array ? { blob: true } : v);
// Same anchored pattern as js/sqlclient.js: "no such column: rooms" is an ordinary error, not a fault.
const FATAL = /^Aborted\(|out of memory|memory access out of bounds/i;

// Columns of every real statement. iterateStatements yields no entry for the empty or comment-only tail after a semicolon.
// Only called AFTER splitStatements has passed the text: PRAGMA acts at prepare time, so nothing may be prepared before the keyword check.
function statementColumns(db, sql) {
  const cols = [];
  for (const st of db.iterateStatements(sql)) { cols.push(st.getColumnNames()); st.free(); }
  return cols;
}

// First keyword of EVERY statement, found by a small scanner that never prepares anything. It skips comments and quoted text ('..', "..", `..`, [..])
// so a semicolon inside a string or comment does not split, and it ignores empty statements. PRAGMA could LOWER the process-global heap limit
// (PRAGMA hard_heap_limit = 1 wedges every later run in this worker); ATTACH and DETACH open other databases; EXPLAIN PRAGMA runs the pragma while
// preparing. Players never need any of them. A SELECT that has the word in a string or as a column name still runs. An unterminated quote or block
// comment runs to the end of the text and is left to SQLite to report.
function statementKeywords(sql) {
  const out = [];
  let i = 0, fresh = true;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && sql[i + 1] === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === ';') { fresh = true; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (fresh) { const m = /^[A-Za-z_]+/.exec(sql.slice(i, i + 20)); out.push(m ? m[0].toLowerCase() : ''); fresh = false; }
    if (c === "'" || c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      i++;
      while (i < n && sql[i] !== close) i++;
      i++;
      continue;
    }
    i++;
  }
  return out;
}
const BLOCKED = new Set(['pragma', 'attach', 'detach', 'explain']);

// Parse-independent guard: SQLite can only lower the heap limit, never raise it, so if the limit read back is below ours, something lowered it
// (a route the scanner missed). Reported on the reply as restart: true; the page delivers this run's outcome, then replaces the worker. If the
// read itself fails (the limit is so low that even this cannot run), that counts as lowered too.
let lowered = false;
function checkLimit(db) {
  try {
    const r = db.exec('PRAGMA hard_heap_limit');
    const v = r[0] && r[0].values[0][0];
    if (typeof v !== 'number' || v < HEAP_LIMIT_BYTES) lowered = true;
  } catch (e) { lowered = true; }
}

function runOne(schema, sql) {
  if (typeof schema !== 'string' || schema.length > MAX_SCHEMA_CHARS) throw new UserError('Bad puzzle data.');
  if (typeof sql !== 'string' || !sql.trim()) throw new UserError('Write a query first.');
  if (sql.length > MAX_SQL_CHARS) throw new UserError('That query is too long (limit ' + MAX_SQL_CHARS + ' characters).');
  const kws = statementKeywords(sql);
  if (kws.some((k) => BLOCKED.has(k))) throw new UserError("PRAGMA, ATTACH, DETACH and EXPLAIN are not available here. Use a SELECT to look at the data.");
  if (kws.length > 1) throw new UserError('Run one statement at a time.');
  let db = null;
  try {
    db = new SQL.Database();
    // Hard heap limit for the whole wasm allocator (sql.js exposes no sqlite3_limit). SQLite can lower it but never raise it, so a player's PRAGMA cannot lift it.
    // Without it SELECT zeroblob(1000000000) grew the heap to 1.0 GB (it never shrinks). Over the limit SQLite says "out of memory", which the page treats as fatal.
    db.run('PRAGMA hard_heap_limit = ' + HEAP_LIMIT_BYTES);
    db.run(schema);
    db.run('PRAGMA query_only = 1');
    const cols = statementColumns(db, sql);
    if (cols.length === 0) throw new UserError('Write a query first.');
    if (cols.length > 1) throw new UserError('Run one statement at a time.');
    if (cols[0].length === 0) throw new UserError('Only queries that return rows run here.');
    const st = db.prepare(sql);
    try {
      const columns = st.getColumnNames();
      const rows = [];
      let truncated = false;
      while (st.step()) {
        if (rows.length >= ROW_CAP) { truncated = true; break; }
        rows.push(st.get().map(plain));
      }
      return { columns, rows, truncated };
    } finally { st.free(); }
  } finally {
    if (db) { checkLimit(db); try { db.close(); } catch (e) { /* the page ends this worker on any fault */ } }
  }
}

self.onmessage = async (ev) => {
  let id, cmd, data;
  try { data = ev && ev.data; ({ id, cmd } = data); } catch (e) { return; } // null or non-object message: nothing to answer
  try {
    if (cmd === 'init') {
      importScripts('/vendor/sql.js/sql-wasm.js');
      SQL = await self.initSqlJs({ locateFile: (f) => '/vendor/sql.js/' + f });
      self.postMessage({ id, ok: true });
    } else if (cmd === 'run') {
      if (!SQL) throw new UserError('The engine is not loaded yet (init first).');
      lowered = false;
      const out = runOne(data.schema, data.sql);
      self.postMessage({ id, ok: true, ...out, ...(lowered ? { restart: true } : {}) });
    } else {
      throw new UserError('Unknown command.');
    }
  } catch (e) {
    const message = String(e && e.message ? e.message : e).slice(0, 300);
    const fatal = !(e instanceof UserError) && FATAL.test(message);
    self.postMessage({ id, ok: false, kind: cmd === 'init' ? 'load' : fatal ? 'fatal' : 'sql', message, ...(lowered ? { restart: true } : {}) });
  }
};
