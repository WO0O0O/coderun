// M1a spike page script (dev only). ?build=wasm|asm. Result is left in window.__spike for the runner to read.
const q = new URLSearchParams(location.search);
const build = q.get('build') === 'asm' ? 'asm' : 'wasm';
const R = { build, tests: {}, csp: [] };
document.addEventListener('securitypolicyviolation', (e) => R.csp.push(e.violatedDirective + ' ' + e.blockedURI));
window.__spike = R;

let worker = null, nid = 0;
const pend = new Map();
function start() {
  worker = new Worker('/spike/worker.js');
  worker.onmessage = (e) => { const p = pend.get(e.data.id); if (p) { pend.delete(e.data.id); p(e.data); } };
  worker.onerror = (e) => { for (const p of pend.values()) p({ ok: false, error: 'worker error: ' + (e.message || 'crash') }); pend.clear(); };
}
const call = (msg) => new Promise((res) => { const id = ++nid; pend.set(id, res); worker.postMessage({ id, ...msg }); });
// Run a query with a time limit. On timeout the worker is terminated and a new one is needed (that is the plan under test).
async function limited(sql, ms) {
  const t = performance.now();
  const r = await Promise.race([call({ cmd: 'run', sql }), new Promise((res) => setTimeout(() => res({ timeout: true }), ms))]);
  if (r.timeout) {
    const tTerm = performance.now();
    worker.terminate();
    pend.clear();
    return { outcome: 'timeout, terminated', waitedMs: Math.round(tTerm - t) };
  }
  return { outcome: r.ok ? 'finished: ' + r.rows.length + ' rows' : 'error: ' + r.error, ms: Math.round(performance.now() - t) };
}

async function main() {
  start();
  const init = await call({ cmd: 'init', build });
  R.readyAtMs = Math.round(performance.now()); // since navigation start
  R.init = init;
  if (!init.ok) { R.initError = init.error; R.done = true; return; }
  const one = await call({ cmd: 'run', sql: 'SELECT genre, COUNT(*) AS n FROM books GROUP BY genre ORDER BY genre' });
  R.tests.groupBy = { ms: one.ms, rows: JSON.stringify(one.rows) };
  R.tests.safety = (await call({ cmd: 'safety' })).out;
  const cases = [
    ['infinite recursive CTE', 'WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT x FROM r'],
    ['sort of unbounded recursive CTE (memory growth)', 'WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT x FROM r ORDER BY x DESC'],
    ['zeroblob(1e9)', 'SELECT zeroblob(1000000000)'],
    ['cross join of books x5', 'SELECT COUNT(*) FROM books a, books b, books c, books d, books e, books f, books g, books h, books i, books j'],
  ];
  for (const [name, sql] of cases) {
    if (!worker) start();
    if (!(await call({ cmd: 'init', build })).ok) { R.tests[name] = 'could not re-init'; continue; }
    const t = performance.now();
    R.tests[name] = await limited(sql, 2000);
    if (R.tests[name].outcome.startsWith('timeout')) {
      // recovery: a new worker, engine loaded again, a normal query works
      const t1 = performance.now();
      start();
      const re = await call({ cmd: 'init', build });
      const ok = re.ok ? await call({ cmd: 'run', sql: 'SELECT 1' }) : null;
      R.tests[name].recoveryMs = Math.round(performance.now() - t1);
      R.tests[name].recovered = !!(ok && ok.ok);
    }
    R.tests[name].totalMs = Math.round(performance.now() - t);
  }
  R.pageHeapMB = performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
  R.done = true;
}
main().catch((e) => { R.fatal = String(e && e.message ? e.message : e); R.done = true; });
