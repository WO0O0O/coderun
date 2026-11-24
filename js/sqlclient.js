// SQL client: runs a player's query in a Web Worker that loads the engine only when the first query is run (lazy).
// Input is checked first. A query that takes longer than TIMEOUT_MS, or any engine abort or out-of-memory, terminates the worker; the next
// run starts a fresh one (that is also the memory reset: the engine's memory never shrinks). Never throws; always resolves to
// { ok: true, result } or { ok: false, kind, message } with kind: input | sql | timeout | fatal | load.
import { schemaSql } from '../engine/schema.mjs';

export const MAX_SQL_CHARS = 2000;
export const TIMEOUT_MS = 2000;
const FATAL = /abort|oom|out of memory|memory access out of bounds|unreachable/i;
const MSG = { timeout: 'That took too long (over 2 seconds). Check for a missing join condition.', fatal: 'The engine stopped. It will restart on the next run.', load: 'The SQL engine did not load. Reload to try again.' };

export function createSqlClient({ WorkerCtor = globalThis.Worker, url = '/worker/sql-worker.js', timeoutMs = TIMEOUT_MS } = {}) {
  let w = null;
  let ready = null;
  let nid = 0;
  const pend = new Map();
  let tail = Promise.resolve();

  function kill(kind) {
    const dead = w;
    w = null;
    ready = null;
    try { if (dead) dead.terminate(); } catch (e) { /* already gone */ }
    for (const p of pend.values()) p({ ok: false, kind, message: MSG[kind] || kind });
    pend.clear();
  }
  function start() {
    const me = new WorkerCtor(url);
    w = me;
    me.onmessage = (e) => { if (w !== me) return; const p = pend.get(e.data && e.data.id); if (p) { pend.delete(e.data.id); p(e.data); } };
    me.onerror = () => { if (w === me) kill('fatal'); };
  }
  const call = (msg) => new Promise((res) => { const id = ++nid; pend.set(id, res); w.postMessage({ id, ...msg }); });

  async function doRun(tables, sql) {
    if (typeof sql !== 'string' || !sql.trim()) return { ok: false, kind: 'input', message: 'Write a query first.' };
    if (sql.length > MAX_SQL_CHARS) return { ok: false, kind: 'input', message: 'That query is too long (limit ' + MAX_SQL_CHARS + ' characters).' };
    let schema;
    try { schema = schemaSql(tables); } catch (e) { return { ok: false, kind: 'input', message: String(e.message || e) }; }
    if (!w) start();
    const me = w;
    const timer = setTimeout(() => { if (w === me) kill('timeout'); }, timeoutMs);
    try {
      if (!ready) ready = call({ cmd: 'init' });
      const init = await ready;
      if (!init.ok) { if (w === me) kill('load'); return { ok: false, kind: init.kind === 'timeout' ? 'timeout' : 'load', message: init.message || MSG.load }; }
      const r = await call({ cmd: 'run', schema, sql });
      if (r.ok) return { ok: true, result: { columns: r.columns, rows: r.rows, truncated: !!r.truncated } };
      if (r.kind === 'timeout' || r.kind === 'fatal' && w === null) return { ok: false, kind: r.kind, message: r.message };
      if (r.kind === 'fatal' || FATAL.test(String(r.message))) { if (w === me) kill('fatal'); return { ok: false, kind: 'fatal', message: MSG.fatal }; }
      return { ok: false, kind: 'sql', message: r.message };
    } finally { clearTimeout(timer); }
  }

  return {
    run(tables, sql) { const p = tail.then(() => doRun(tables, sql)); tail = p.catch(() => {}); return p; },
    dispose() { kill('fatal'); },
  };
}
