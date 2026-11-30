// Builds dist/ = exactly what the host serves (vercel.json: buildCommand, outputDirectory). An ALLOWLIST, so a new file in the repo is
// never published by accident, and nothing depends on how a host treats .vercelignore. Node built-ins only.
// Usage: node tools/make-dist.mjs [outDir] [--allow-placeholder] [--root=DIR]    (default out: dist/ next to this repo's package.json; an outDir is resolved against the working directory, so an absolute path is used as given; --root is for tests)
// The build FAILS while the launch day is a placeholder or any puzzle is a placeholder, so a placeholder cannot reach the host by accident.
// --allow-placeholder (or { allowPlaceholder: true }) is for local dev and tests only; the host build command never passes it.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSite } from './site-pages.mjs';

// [folder, filename pattern]. '' is the repo root (files only, no recursion).
export const ALLOW = [
  ['', /^(index|404|privacy)\.html$|^(favicon|icons|backdrop)\.svg$|^robots\.txt$|^og-image\.png$/],
  ['css', /^[a-z-]+\.css$/],
  ['js', /^[a-z-]+\.js$/],
  ['data', /^puzzles\.json$/],
  ['fonts', /^[A-Za-z0-9-]+\.woff2$|^OFL-[A-Za-z]+\.txt$/],
  ['engine', /^(score|share|resultset|schema)\.mjs$/], // the page runs the scorer, the share line, the comparator and the schema builder itself; generator, gates and checkers stay off the site
  ['worker', /^sql-worker\.js$/], // the engine worker
  ['vendor/sql.js', /^(sql-wasm\.js|sql-wasm\.wasm|LICENSE)$/], // the engine, wasm build only; the asm.js build and VENDOR.md stay in the repo
];

// The puzzle pool must be a non-empty array, always (the dev flag does not waive this).
function readPool(root) {
  let pool;
  try { pool = JSON.parse(readFileSync(join(root, 'data', 'puzzles.json'), 'utf8')); } catch (e) { throw new Error('refusing to build: data/puzzles.json could not be read as JSON'); }
  if (!Array.isArray(pool) || pool.length === 0) throw new Error('refusing to build: data/puzzles.json must be a non-empty array of puzzle records');
  return pool;
}

// Concept tags of the authored-but-unscheduled cases (written by dev/make-cases.mjs; ids and tags only). A missing file means no reserve.
function readReserve(root) {
  const f = join(root, 'tools', 'reserve-concepts.json');
  if (!existsSync(f)) return [];
  try { const r = JSON.parse(readFileSync(f, 'utf8')); if (Array.isArray(r)) return r; } catch (e) { /* fall through */ }
  throw new Error('refusing to build: tools/reserve-concepts.json is not a JSON list');
}

// Why the build would be unsafe to publish, or [] when it is fine.
export function placeholderProblems(root) {
  const out = [];
  const model = readFileSync(join(root, 'js', 'model.js'), 'utf8');
  if (/LAUNCH_DAY_IS_PLACEHOLDER\s*=\s*true/.test(model)) out.push('LAUNCH_DAY is a placeholder (js/model.js)');
  const n = readPool(root).filter((p) => p && p.placeholder === true).length;
  if (n) out.push(n + ' puzzle record(s) are placeholders (data/puzzles.json)');
  return out;
}

export function buildDist(root, out, { allowPlaceholder = false, now = new Date(), lessons } = {}) {
  const bad = placeholderProblems(root);
  if (bad.length && !allowPlaceholder) throw new Error('refusing to build: placeholder content: ' + bad.join('; ') + '. Pass --allow-placeholder for local dev only.');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const files = [];
  for (const [dir, re] of ALLOW) {
    const from = join(root, dir);
    if (!existsSync(from)) continue;
    for (const e of readdirSync(from, { withFileTypes: true })) {
      if (!e.isFile() || !re.test(e.name)) continue;
      const rel = dir ? dir + '/' + e.name : e.name;
      mkdirSync(dirname(join(out, rel)), { recursive: true });
      cpSync(join(from, e.name), join(out, rel));
      files.push(rel);
    }
  }
  // Generated pages: static text pages, lesson pages whose day is over everywhere, sitemap.xml, llms.txt (tools/site-pages.mjs; lesson rule in tools/site-content.mjs).
  const launchIso = (readFileSync(join(root, 'js', 'model.js'), 'utf8').match(/LAUNCH_DAY\s*=\s*'(\d{4}-\d{2}-\d{2})'/) || [])[1];
  if (!launchIso) throw new Error('refusing to build: LAUNCH_DAY not found in js/model.js');
  for (const [rel, text] of renderSite({ launchIso, pool: readPool(root), now, lessons, reserve: readReserve(root) })) {
    mkdirSync(dirname(join(out, rel)), { recursive: true });
    writeFileSync(join(out, rel), text);
    files.push(rel);
  }
  // Fail the build, not the player: every module the page imports must be in the set.
  for (const f of files.filter((x) => /\.(js|mjs)$/.test(x))) {
    const src = readFileSync(join(out, f), 'utf8');
    for (const m of src.matchAll(/(?:from\s*|import\s*\(\s*(?:\/\*[^*]*\*\/\s*)?)'(\.{1,2}\/[^']+)'/g)) {
      const target = join(dirname(f), m[1]).split('\\').join('/');
      if (!files.includes(target)) throw new Error(`${f} imports ${m[1]}, which is not in the deploy set`);
    }
  }
  for (const must of ['index.html', 'data/puzzles.json', 'js/app.js', 'worker/sql-worker.js', 'vendor/sql.js/sql-wasm.wasm', 'vendor/sql.js/sql-wasm.js', 'vendor/sql.js/LICENSE']) if (!files.includes(must)) throw new Error('deploy set lacks ' + must);
  return files.sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const allowPlaceholder = args.includes('--allow-placeholder');
  const rootArg = args.find((a) => a.startsWith('--root='));
  const useRoot = rootArg ? resolve(rootArg.slice(7)) : root;
  const pos = args.filter((a) => !a.startsWith('--'))[0];
  const out = pos ? resolve(process.cwd(), pos) : join(useRoot, 'dist');
  try {
    const files = buildDist(useRoot, out, { allowPlaceholder });
    console.log(`dist: ${files.length} files -> ${out}`);
    for (const f of files) console.log(f);
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
}
