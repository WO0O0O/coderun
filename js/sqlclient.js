// SQL client: runs a player's query in a Web Worker that loads the engine only when the first query is run (lazy).
// Input is checked first. Loading the engine has its own limit (INIT_TIMEOUT_MS) and the 2 s query limit starts only AFTER the engine is ready,
// so a slow download is never mistaken for a slow query. A query over TIMEOUT_MS, or any engine abort or out-of-memory, terminates the worker;
// the next run starts a fresh one (that is also the memory reset: the engine's memory never shrinks). Never throws; always resolves to
// { ok: true, result } or { ok: false, kind, message } with kind: input | sql | timeout | fatal | load.
// onStatus('loading' | 'ready' | 'failed') lets the page show a "loading engine" state.
import { schemaSql } from '../engine/schema.mjs';

export const MAX_SQL_CHARS = 2000;
export const TIMEOUT_MS = 2000;
export const INIT_TIMEOUT_MS = 20000;
// Anchored: an ordinary SQL error that merely contains "oom" or "abort" (no such column: rooms) is NOT fatal. The worker uses the same pattern.
export const FATAL = /^Aborted\(|out of memory|memory access out of bounds/i;
export const isFatalMessage = (m) => FATAL.test(String(m));
const MSG = { timeout: 'That took too long (over 2 seconds). Check for a missing join condition.', fatal: 'The engine stopped. It will restart on the next run.', load: 'The SQL engine did not load. Reload to try again.' };

export function createSqlClient({ WorkerCtor = globalThis.Worker, url = '/worker/sql-worker.js', timeoutMs = TIMEOUT_MS, initTimeoutMs = INIT_TIMEOUT_MS, onStatus = () => {} } = {}) {
  let w = null;
  let ready = null;
  let nid = 0;
  const pend = new Map();
  let tail = Promise.resolve();
  const status = (s) => { try { onStatus(s); } catch (e) { /* a page callback must not break the client */ } };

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
    me.onmessage = (e) => { if (w !== me) return; const d = e && e.data; const p = d && pend.get(d.id); if (p) { pend.delete(d.id); p(d); } };
    me.onerror = () => { if (w === me) kill('fatal'); };
  }
  const call = (msg) => new Promise((res) => { const id = ++nid; pend.set(id, res); w.postMessage({ id, ...msg }); });
  // Resolves with the reply, or { ok: false, kind: 'timeout' } if the worker is still silent after ms (the worker is then terminated).
  async function limited(me, promise, ms, kind) {
    let timer;
    const t = new Promise((res) => { timer = setTimeout(() => { if (w === me) kill(kind); res({ ok: false, kind, message: MSG[kind] || kind }); }, ms); });
    try { return await Promise.race([promise, t]); } finally { clearTimeout(timer); }
  }

  async function doRun(tables, sql) {
    if (typeof sql !== 'string' || !sql.trim()) return { ok: false, kind: 'input', message: 'Write a query first.' };
    if (sql.length > MAX_SQL_CHARS) return { ok: false, kind: 'input', message: 'That query is too long (limit ' + MAX_SQL_CHARS + ' characters).' };
    let schema;
    try { schema = schemaSql(tables); } catch (e) { return { ok: false, kind: 'input', message: String(e.message || e) }; }
    if (!w) start();
    const me = w;
    if (!ready) {
      status('loading');
      ready = call({ cmd: 'init' });
      const init = await limited(me, ready, initTimeoutMs, 'load');
      if (!init.ok) { if (w === me) kill('load'); status('failed'); return { ok: false, kind: 'load', message: MSG.load }; }
      status('ready');
    } else {
      const init = await ready;
      if (!init.ok) return { ok: false, kind: 'load', message: MSG.load };
    }
    if (w !== me) return { ok: false, kind: 'fatal', message: MSG.fatal };
    const r = await limited(me, call({ cmd: 'run', schema, sql }), timeoutMs, 'timeout');
    if (r.restart && w === me) kill('fatal'); // the worker's own limit read found the heap limit lowered: deliver this outcome, then replace the worker
    if (r.ok) return { ok: true, result: { columns: r.columns, rows: r.rows, truncated: !!r.truncated } };
    if (r.kind === 'timeout') return { ok: false, kind: 'timeout', message: MSG.timeout };
    if (r.kind === 'fatal' || isFatalMessage(r.message)) { if (w === me) kill('fatal'); return { ok: false, kind: 'fatal', message: MSG.fatal }; }
    return { ok: false, kind: 'sql', message: r.message };
  }

  return {
    run(tables, sql) { const p = tail.then(() => doRun(tables, sql)); tail = p.catch(() => {}); return p; },
    dispose() { kill('fatal'); },
  };
}
