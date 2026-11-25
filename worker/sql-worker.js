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
function statementColumns(db, sql) {
  const cols = [];
  for (const st of db.iterateStatements(sql)) { cols.push(st.getColumnNames()); st.free(); }
  return cols;
}

// First keyword of the player's text, after leading whitespace and comments. PRAGMA could LOWER the process-global heap limit (PRAGMA hard_heap_limit = 1
// then wedges every later run in this worker); ATTACH and DETACH open other databases. Players never need them. Only the first keyword is checked, so a
// SELECT that has the word in a string or as a column name still runs. An unterminated block comment is left to SQLite.
const LEADING_NOISE = /^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)/;
const BLOCKED_FIRST = /^(pragma|attach|detach)\b/i;
function firstKeywordBlocked(sql) {
  let rest = sql, m;
  while ((m = LEADING_NOISE.exec(rest))) rest = rest.slice(m[0].length);
  return BLOCKED_FIRST.test(rest);
}

function runOne(schema, sql) {
  if (typeof schema !== 'string' || schema.length > MAX_SCHEMA_CHARS) throw new UserError('Bad puzzle data.');
  if (typeof sql !== 'string' || !sql.trim()) throw new UserError('Write a query first.');
  if (sql.length > MAX_SQL_CHARS) throw new UserError('That query is too long (limit ' + MAX_SQL_CHARS + ' characters).');
  if (firstKeywordBlocked(sql)) throw new UserError("PRAGMA, ATTACH and DETACH are not available here. Use a SELECT to look at the data.");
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
    if (db) { try { db.close(); } catch (e) { /* the page ends this worker on any fault */ } }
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
      self.postMessage({ id, ok: true, ...runOne(data.schema, data.sql) });
    } else {
      throw new UserError('Unknown command.');
    }
  } catch (e) {
    const message = String(e && e.message ? e.message : e).slice(0, 300);
    const fatal = !(e instanceof UserError) && FATAL.test(message);
    self.postMessage({ id, ok: false, kind: cmd === 'init' ? 'load' : fatal ? 'fatal' : 'sql', message });
  }
};
