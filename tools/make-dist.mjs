// Builds dist/ = exactly what the host serves (vercel.json: buildCommand, outputDirectory). An ALLOWLIST, so a new file in the repo is
// never published by accident, and nothing depends on how a host treats .vercelignore. Node built-ins only.
// Usage: node tools/make-dist.mjs [outDir]    (default: dist/ next to this repo's package.json)
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// [folder, filename pattern]. '' is the repo root (files only, no recursion).
export const ALLOW = [
  ['', /^(index|404|privacy)\.html$|^(favicon|icons)\.svg$/],
  ['css', /^[a-z-]+\.css$/],
  ['js', /^[a-z-]+\.js$/],
  ['data', /^scenarios\.json$/],
  ['fonts', /^[A-Za-z0-9-]+\.woff2$|^OFL-[A-Za-z]+\.txt$/],
  ['engine', /^(score|share)\.mjs$/], // the page runs the scorer itself (PRD 6.1); the generator, solvers and bars stay off the site
];

export function buildDist(root, out) {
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
  // Fail the build, not the player: every module the page imports must be in the set.
  for (const f of files.filter((x) => /\.(js|mjs)$/.test(x))) {
    const src = readFileSync(join(out, f), 'utf8');
    for (const m of src.matchAll(/(?:from\s*|import\s*\(\s*(?:\/\*[^*]*\*\/\s*)?)'(\.{1,2}\/[^']+)'/g)) {
      const target = join(dirname(f), m[1]).split('\\').join('/');
      if (!files.includes(target)) throw new Error(`${f} imports ${m[1]}, which is not in the deploy set`);
    }
  }
  for (const must of ['index.html', 'data/scenarios.json', 'js/app.js']) if (!files.includes(must)) throw new Error('deploy set lacks ' + must);
  return files.sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const out = process.argv[2] ? join(process.cwd(), process.argv[2]) : join(root, 'dist');
  const files = buildDist(root, out);
  console.log(`dist: ${files.length} files -> ${out}`);
  for (const f of files) console.log(f);
}
