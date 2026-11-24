// M1a spike worker (dev only, never shipped). Loads sql.js (wasm or asm.js build) inside a dedicated worker and runs queries.
// Messages in: { id, cmd: 'init', build } | { id, cmd: 'run', sql } | { id, cmd: 'safety' }.  Messages out: { id, ok, ... }.
let SQL = null, db = null;
const SCHEMA = "CREATE TABLE books (id INTEGER, genre TEXT, price REAL); INSERT INTO books VALUES (1,'fantasy',9.5),(2,'fantasy',7),(3,'crime',12),(4,'crime',8),(5,'poetry',5);";
const heap = () => (self.performance && self.performance.memory ? self.performance.memory.usedJSHeapSize : null);
const violations = [];
self.addEventListener('securitypolicyviolation', (e) => violations.push(e.violatedDirective + ' ' + e.blockedURI));

function fresh() { db = new SQL.Database(); db.run(SCHEMA); }

function runOne(sql) {
  const t = performance.now();
  const st = db.prepare(sql);
  const cols = st.getColumnNames();
  const rows = [];
  while (rows.length < 500 && st.step()) rows.push(st.get());
  st.free();
  return { cols, rows, ms: +(performance.now() - t).toFixed(2) };
}

self.onmessage = async (ev) => {
  const { id, cmd } = ev.data;
  try {
    if (cmd === 'init') {
      const t0 = performance.now();
      const base = ev.data.base || '/vendor/';
      importScripts(base + (ev.data.build === 'wasm' ? 'sql-wasm.js' : 'sql-asm.js'));
      const tScript = performance.now();
      SQL = await self.initSqlJs({ locateFile: (f) => base + f });
      const tInit = performance.now();
      fresh();
      self.postMessage({ id, ok: true, scriptMs: +(tScript - t0).toFixed(1), engineMs: +(tInit - tScript).toFixed(1), totalMs: +(performance.now() - t0).toFixed(1), heap: heap(), violations });
    } else if (cmd === 'run') {
      fresh();
      self.postMessage({ id, ok: true, ...runOne(ev.data.sql), heap: heap() });
    } else if (cmd === 'safety') {
      // read-only layers from the engine plan: one statement, a statement with no result columns is not a query, PRAGMA query_only blocks writes
      const out = {};
      const attempt = (name, fn) => { try { out[name] = fn(); } catch (e) { out[name] = 'ERROR: ' + String(e.message || e).slice(0, 80); } };
      fresh();
      attempt('two statements counted', () => { let n = 0; for (const s of db.iterateStatements('SELECT 1; SELECT 2')) { n++; s.free(); } return n; });
      attempt('string with -- is one statement', () => { let n = 0; for (const s of db.iterateStatements("SELECT '--' AS x")) { n++; s.free(); } return n; });
      attempt('INSERT has zero result columns', () => { const s = db.prepare("INSERT INTO books VALUES (9,'x',1)"); const c = s.getColumnNames().length; s.free(); return c; });
      attempt('WITH..DELETE has zero result columns', () => { const s = db.prepare('WITH t AS (SELECT 1) DELETE FROM books'); const c = s.getColumnNames().length; s.free(); return c; });
      attempt('SELECT has result columns', () => { const s = db.prepare('SELECT id FROM books'); const c = s.getColumnNames().length; s.free(); return c; });
      db.run('PRAGMA query_only = 1');
      attempt('query_only blocks INSERT', () => { db.run("INSERT INTO books VALUES (9,'x',1)"); return 'NOT BLOCKED'; });
      attempt('query_only blocks WITH..DELETE', () => { db.run('WITH t AS (SELECT 1) DELETE FROM books'); return 'NOT BLOCKED'; });
      attempt('query_only blocks DROP', () => { db.run('DROP TABLE books'); return 'NOT BLOCKED'; });
      attempt('query_only allows SELECT', () => runOne('SELECT COUNT(*) FROM books').rows[0][0]);
      attempt('ATTACH under query_only', () => { db.run("ATTACH DATABASE ':memory:' AS x"); return 'ALLOWED (no file access in this build)'; });
      attempt('load_extension', () => { db.exec("SELECT load_extension('x')"); return 'ALLOWED'; });
      self.postMessage({ id, ok: true, out });
    }
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e && e.message ? e.message : e).slice(0, 300), violations });
  }
};
