// Engine worker (classic worker). Runs one query per message on a fresh in-memory database and sends back plain values.
// importScripts is used once, on a fixed path: sql.js is a UMD script, so a module worker cannot load it (named exception in the deploy test).
// Messages in: { id, cmd: 'init' } and { id, cmd: 'run', schema, sql }. Messages out: { id, ok: true, ... } or { id, ok: false, kind, message }.
// Layers: fresh database per run and thrown away, data loaded THEN query_only turned on, exactly one statement, a statement with no result
// columns is not a query, and at most ROW_CAP rows are read. The page terminates this worker on a timeout or any abort.
const ROW_CAP = 500;
let SQL = null;

class UserError extends Error {}
const plain = (v) => (v instanceof Uint8Array ? { blob: true } : v);

function statementCount(db, sql) {
  const cols = [];
  for (const st of db.iterateStatements(sql)) { cols.push(st.getColumnNames()); st.free(); }
  return cols;
}

function runOne(schema, sql) {
  let db = null;
  try {
    db = new SQL.Database();
    db.run(schema);
    db.run('PRAGMA query_only = 1');
    const cols = statementCount(db, sql);
    if (cols.length === 0) throw new UserError('Write a query first.');
    if (cols.length > 1) throw new UserError('Run one statement at a time.');
    const st = db.prepare(sql);
    try {
      if (st.getColumnNames().length === 0) throw new UserError('Only queries that return rows run here.');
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
  const { id, cmd } = ev.data;
  try {
    if (cmd === 'init') {
      importScripts('/vendor/sql.js/sql-wasm.js');
      SQL = await self.initSqlJs({ locateFile: (f) => '/vendor/sql.js/' + f });
      self.postMessage({ id, ok: true });
    } else if (cmd === 'run') {
      self.postMessage({ id, ok: true, ...runOne(ev.data.schema, ev.data.sql) });
    }
  } catch (e) {
    const message = String(e && e.message ? e.message : e).slice(0, 300);
    const fatal = !(e instanceof UserError) && /abort|oom|out of memory/i.test(message);
    self.postMessage({ id, ok: false, kind: cmd === 'init' ? 'load' : fatal ? 'fatal' : 'sql', message });
  }
};
