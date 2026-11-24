// M1a memory probe (dev only): the same sql.js wasm build run in Node, to see how much memory the engine itself takes.
// Browser workers expose no performance.memory (see run.mjs output), so this is a stand-in: Node numbers, not browser numbers.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', '..', 'vendor', 'sql.js');
// package.json is type module, so the UMD file cannot be require()d; run it with a module object instead (dev only)
const file = join(dir, 'sql-wasm.js');
const mod = { exports: {} };
new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(mod, mod.exports, createRequire(file), dir, file);
const initSqlJs = mod.exports;
const mb = (n) => (n / 1048576).toFixed(1);
const snap = () => { const m = process.memoryUsage(); return { rss: mb(m.rss), arrayBuffers: mb(m.arrayBuffers) }; };
console.log('node', process.version, '| before init', JSON.stringify(snap()));
const SQL = await initSqlJs({ locateFile: (f) => join(dir, f) });
console.log('after engine init           ', JSON.stringify(snap()));
const db = new SQL.Database();
db.run('CREATE TABLE t (a INTEGER)');
console.log('after empty database        ', JSON.stringify(snap()));
const t = performance.now();
const st = db.prepare('WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r LIMIT 2000000) SELECT x FROM r ORDER BY x DESC');
let n = 0; while (st.step() && n < 500) n++;
st.free();
console.log('after sorting 2,000,000 rows', JSON.stringify(snap()), '| took', Math.round(performance.now() - t), 'ms');
db.close();
console.log('after db.close              ', JSON.stringify(snap()));
