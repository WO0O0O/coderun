// Stage 4 deploy-set checks. The deploy set is what tools/make-dist.mjs puts in dist/ (an allowlist), which is what vercel.json tells
// the host to serve. These tests build it and read the files, so they test the shipped bytes, not the repo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDist } from '../tools/make-dist.mjs';
import { LAUNCH_DAY } from '../js/model.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const realRoot = root;
let out, files;
const read = (f) => readFileSync(join(out, f), 'utf8');
const textFiles = () => files.filter((f) => ['.html', '.css', '.js', '.mjs', '.json', '.svg'].includes(extname(f)));
before(() => { out = mkdtempSync(join(tmpdir(), 'quipu-dist-')); files = buildDist(root, out, { allowPlaceholder: true }); });
after(() => { if (out) rmSync(out, { recursive: true, force: true }); });

// Fixture roots, so these tests do not depend on the real repo state (they must stay green on launch day).
function fixture(tmp, name, { placeholderFlag, puzzles }) {
  const r = join(tmp, name);
  for (const d of ['js', 'data', 'worker', 'vendor/sql.js']) mkdirSync(join(r, d), { recursive: true });
  for (const f of ['worker/sql-worker.js', 'vendor/sql.js/sql-wasm.js', 'vendor/sql.js/sql-wasm.wasm', 'vendor/sql.js/LICENSE']) writeFileSync(join(r, f), 'x'); // stand-ins: the must-have list needs these names
  writeFileSync(join(r, 'index.html'), '<!doctype html><title>x</title>');
  writeFileSync(join(r, 'js', 'app.js'), 'export const x = 1;\n');
  writeFileSync(join(r, 'js', 'model.js'), 'export const LAUNCH_DAY = \'2030-01-01\';\nexport const LAUNCH_DAY_IS_PLACEHOLDER = ' + placeholderFlag + ';\n');
  writeFileSync(join(r, 'data', 'puzzles.json'), typeof puzzles === 'string' ? puzzles : JSON.stringify(puzzles));
  return r;
}
const rec = (extra = {}) => ({ id: 'sql-0001', lang: 'sql', day: 0, ...extra });

test('placeholder guard: make-dist refuses placeholder content unless the dev flag is given (fixture roots)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'quipu-guard-'));
  try {
    const flagged = fixture(tmp, 'flagged', { placeholderFlag: 'true', puzzles: [rec()] });
    const phPuzzle = fixture(tmp, 'phpuzzle', { placeholderFlag: 'false', puzzles: [rec({ placeholder: true })] });
    const clean = fixture(tmp, 'clean', { placeholderFlag: 'false', puzzles: [rec()] });
    assert.throws(() => buildDist(flagged, join(tmp, 'o1')), /placeholder/i);
    assert.throws(() => buildDist(phPuzzle, join(tmp, 'o2')), /placeholder/i);
    assert.ok(buildDist(flagged, join(tmp, 'o3'), { allowPlaceholder: true }).includes('index.html'));
    assert.ok(buildDist(phPuzzle, join(tmp, 'o4'), { allowPlaceholder: true }).includes('index.html'));
    assert.ok(buildDist(clean, join(tmp, 'o5')).includes('data/puzzles.json'), 'clean content builds without the flag');
    const cli = (root, extra) => spawnSync(process.execPath, [join(realRoot, 'tools', 'make-dist.mjs'), join(tmp, 'oc'), '--root=' + root, ...extra], { encoding: 'utf8', cwd: tmp });
    const bad = cli(flagged, []);
    assert.notEqual(bad.status, 0, 'the CLI fails without the flag');
    assert.match(bad.stderr, /placeholder/i);
    assert.equal(cli(flagged, ['--allow-placeholder']).status, 0, 'the CLI builds with the flag');
    assert.equal(cli(clean, []).status, 0, 'the CLI builds clean content');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test('make-dist requires a non-empty puzzles array, even with the dev flag', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'quipu-empty-'));
  try {
    for (const [name, puzzles] of [['empty', []], ['object', '{}'], ['badjson', '{']]) {
      const r = fixture(tmp, name, { placeholderFlag: 'false', puzzles });
      assert.throws(() => buildDist(r, join(tmp, 'o-' + name)), /puzzle/i, name);
      assert.throws(() => buildDist(r, join(tmp, 'o-' + name), { allowPlaceholder: true }), /puzzle/i, name + ' with flag');
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test('make-dist writes to the output path as given: an absolute path is never joined onto the working directory', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'quipu-path-'));
  try {
    const clean = fixture(tmp, 'clean', { placeholderFlag: 'false', puzzles: [rec()] });
    const abs = join(tmp, 'abs-out');
    const work = join(tmp, 'work');
    mkdirSync(work);
    const p = spawnSync(process.execPath, [join(realRoot, 'tools', 'make-dist.mjs'), abs, '--root=' + clean], { encoding: 'utf8', cwd: work });
    assert.equal(p.status, 0, p.stderr);
    assert.ok(existsSync(join(abs, 'index.html')), 'built at the absolute path');
    assert.ok(!existsSync(join(work, abs)), 'nothing was written under cwd + the absolute path');
    const rel = spawnSync(process.execPath, [join(realRoot, 'tools', 'make-dist.mjs'), 'rel-out', '--root=' + clean], { encoding: 'utf8', cwd: work });
    assert.equal(rel.status, 0, rel.stderr);
    assert.ok(existsSync(join(work, 'rel-out', 'index.html')), 'a relative path is relative to the working directory');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test('deploy set: allowlist only, nothing from dev, test, research, spec, mockups, tools or the generator', () => {
  for (const f of ['index.html', '404.html', 'privacy.html', 'favicon.svg', 'icons.svg', 'data/puzzles.json', 'engine/score.mjs', 'engine/share.mjs', 'engine/resultset.mjs', 'engine/schema.mjs', 'js/app.js', 'js/sqlclient.js', 'worker/sql-worker.js', 'vendor/sql.js/sql-wasm.js', 'vendor/sql.js/sql-wasm.wasm', 'vendor/sql.js/LICENSE', 'css/theme.css']) assert.ok(files.includes(f), 'missing ' + f);
  for (const f of ['vendor/sql.js/sql-asm.js', 'vendor/sql.js/VENDOR.md']) assert.ok(!files.includes(f), 'must not ship: ' + f);
  for (const f of files) {
    assert.ok(!/^(dev|test|tools|research|spec|mockups|node_modules|\.git|dist)\//.test(f), 'excluded folder: ' + f);
    assert.ok(!f.split('/').some((p) => p.startsWith('.')), 'dotfile: ' + f);
    if (f.startsWith('engine/')) assert.ok(['score', 'share', 'resultset', 'schema'].some((n) => f === 'engine/' + n + '.mjs'), 'generator file shipped: ' + f);
    assert.ok(!/\.(md|log|map|env)$|package\.json|vercel\.json/.test(f), 'non-site file: ' + f);
    assert.ok(statSync(join(out, f)).isFile());
  }
});

test('every import in the shipped JS resolves inside the deploy set', () => {
  for (const f of files.filter((x) => /\.(js|mjs)$/.test(x))) {
    const src = read(f);
    for (const m of src.matchAll(/(?:from\s*|import\s*\(\s*(?:\/\*[^*]*\*\/\s*)?)'(\.{1,2}\/[^']+)'/g)) {
      const target = join(dirname(f), m[1]).split('\\').join('/');
      assert.ok(files.includes(target), f + ' imports ' + m[1] + ' which is not shipped');
    }
  }
});

test('no inline script or style, no event-handler attributes, no javascript: URLs', () => {
  for (const f of files.filter((x) => x.endsWith('.html'))) {
    const h = read(f);
    // A JSON-LD block (type="application/ld+json") is a data block the browser never executes, so script-src does not apply; it must parse as JSON.
    for (const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/type="application\/ld\+json"/.test(m[1])) { JSON.parse(m[2]); continue; }
      assert.match(m[1], /\bsrc="/, f + ': inline script');
    }
    assert.ok(!/<style\b/i.test(h), f + ': style element');
    assert.ok(!/\sstyle\s*=/i.test(h), f + ': style attribute');
    assert.ok(!/\son[a-z]+\s*=/i.test(h), f + ': event-handler attribute');
    assert.ok(!/javascript:/i.test(h), f + ': javascript: URL');
  }
  for (const f of files.filter((x) => x.endsWith('.svg'))) assert.ok(!/<script|\son[a-z]+\s*=/i.test(read(f)), f + ': script in svg');
});

test('third-party requests: none (no foreign host in any shipped file; the only fetch is the puzzle file)', () => {
  // schema.org is the JSON-LD vocabulary name (never fetched); the other two are outbound citation links in lesson and about pages (anchors, not requests).
  const ok = new Set(['quipu.wo0.dev', 'www.w3.org', 'schema.org', 'www.sqlite.org', 'survey.stackoverflow.co']);
  // vendor/ is third-party code pinned by sha256 (test/vendor.test.mjs); it is exempt from the host, fetch and banned-word scans below, never from the secret scan
  for (const f of textFiles().filter((x) => !x.startsWith('vendor/'))) for (const m of read(f).matchAll(/(?:https?:)?\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    if (/^\/\//.test(m[0]) && /^[a-z]+$/i.test(m[1])) continue;
    if (!ok.has(m[1].toLowerCase())) assert.fail(f + ' names host ' + m[1]);
  }
  const js = files.filter((x) => (x.endsWith('.js') || x.endsWith('.mjs')) && !x.startsWith('vendor/')).map((f) => [f, read(f)]);
  const fetches = js.flatMap(([f, s]) => [...s.matchAll(/\bfetch\s*\(([^)]*)\)/g)].map((m) => f + ': ' + m[1]));
  assert.equal(fetches.length, 1, fetches.join(' | '));
  assert.match(fetches[0], /data\/puzzles\.json/);
  for (const [f, s] of js) for (const bad of ['XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', 'document.cookie', 'eval(', 'new Function', 'importScripts', 'serviceWorker', 'document.write'])
    assert.ok(!s.includes(bad) || (bad === 'importScripts' && f === 'worker/sql-worker.js'), f + ' uses ' + bad); // the one named exception: the engine worker (a classic worker, because sql.js is a UMD script)
});

test('no analytics, tracking or account code ships', () => {
  const bad = /googletagmanager|google-analytics|gtag\(|plausible|posthog|mixpanel|segment\.io|hotjar|_vercel\/speed-insights|supabase|resend|auth0|clerk\.|sentry/i;
  for (const f of textFiles()) assert.ok(!bad.test(read(f)), f + ' mentions an analytics, auth or mail service');
});

test('no secrets, personal data or internal notes in the shipped bytes', () => {
  const secret = /sk_(live|test)_|service_role|eyJ[A-Za-z0-9_-]{20,}|\bre_[A-Za-z0-9]{20,}|api[_-]?key|BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}/i;
  const docref = /\bPRD\b|\bD[0-9]{1,2}\b|\bM[0-9]\b|\bE[12]\b|\bG[0-9]{1,2}\b|spec\/|ui-learnings|feel-table/; // internal doc references in comments; not checked in svg path data
  const internal = /Droideka|Daniel|danwooster|WO0O0O|\/Users\/|milestone|changelog|STATUS\.md|Atlus|Persona ?5/i; // TUNED-TO-BARS stays allowed: it is the honest label on the scoring constants in score.mjs
  for (const f of files) {
    if (/\.(woff2|png)$/.test(f)) continue;
    const s = readFileSync(join(out, f), 'utf8');
    assert.ok(!secret.test(s), f + ': key-like string');
    if (!f.startsWith('fonts/') && !f.startsWith('vendor/')) assert.ok(!internal.test(s), f + ': internal note or personal name: ' + (s.match(internal) || [''])[0]);
    if (!f.startsWith('fonts/') && !f.startsWith('vendor/') && !f.endsWith('.svg')) assert.ok(!docref.test(s), f + ': internal doc reference: ' + (s.match(docref) || [''])[0]);
  }
});

test('LAUNCH_DAY is held in js/model.js only (the page and the data never repeat it)', () => {
  for (const f of files) {
    if (f === 'js/model.js' || /\.(woff2|png)$/.test(f)) continue;
    assert.ok(!readFileSync(join(out, f), 'utf8').includes(LAUNCH_DAY), f + ' repeats the launch date');
  }
});

test('headers in vercel.json: self-only CSP and the hardening set', () => {
  const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  assert.equal(cfg.outputDirectory, 'dist');
  assert.equal(cfg.buildCommand, 'node tools/make-dist.mjs');
  const all = cfg.headers.find((h) => h.source === '/(.*)').headers;
  const H = Object.fromEntries(all.map((h) => [h.key.toLowerCase(), h.value]));
  const csp = Object.fromEntries(H['content-security-policy'].split(';').map((s) => s.trim()).filter(Boolean).map((s) => { const [k, ...v] = s.split(/\s+/); return [k, v]; }));
  for (const [k, v] of Object.entries(csp)) assert.ok(v.every((x) => x === "'self'" || x === "'none'" || (k === 'script-src' && x === "'wasm-unsafe-eval'")), k + ' allows ' + v.join(' '));
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['script-src'], ["'self'", "'wasm-unsafe-eval'"], 'the one approved addition');
  assert.deepEqual(csp['worker-src'], ["'self'"]);
  assert.ok(!/'unsafe-eval'|'unsafe-inline'|blob:|data:|https?:/.test(H['content-security-policy']), 'no unsafe-eval, unsafe-inline, blob, data or remote source');
  assert.deepEqual(csp['style-src'], ["'self'"]);
  for (const k of ['frame-ancestors', 'base-uri', 'object-src']) assert.deepEqual(csp[k], ["'none'"], k);
  assert.equal(H['x-content-type-options'], 'nosniff');
  assert.equal(H['x-frame-options'], 'DENY');
  assert.equal(H['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.match(H['strict-transport-security'], /max-age=(\d+)/);
  assert.ok(Number(H['strict-transport-security'].match(/max-age=(\d+)/)[1]) >= 31536000);
  assert.equal(H['cross-origin-opener-policy'], 'same-origin');
  assert.equal(H['cross-origin-resource-policy'], 'same-origin');
  for (const f of ['camera', 'microphone', 'geolocation', 'payment', 'usb', 'browsing-topics']) assert.ok(H['permissions-policy'].includes(f + '=()'), f);
  assert.ok(H['permissions-policy'].includes('clipboard-write=(self)'), 'the Copy button needs clipboard-write for self');
});

test('privacy page and 404 page: plain facts, no cookie or analytics claim that the code contradicts', () => {
  const p = read('privacy.html');
  for (const w of ['localStorage', 'quipu.v1', 'cookies', 'Vercel Web Analytics', 'no personal data', 'clear']) assert.ok(p.includes(w), 'privacy page lacks "' + w + '"');
  assert.match(read('404.html'), /href="\/?"|href="index\.html"/);
  assert.ok(read('index.html').includes('privacy.html'), 'the game links to the privacy page');
});

test('Vercel Web Analytics: exactly one same-origin script in index.html, no other _vercel path anywhere', () => {
  for (const f of textFiles()) {
    const hits = [...read(f).matchAll(/_vercel[^"'\s)]*/g)].map((m) => m[0]);
    if (f === 'index.html') assert.deepEqual(hits, ['_vercel/insights/script.js'], f);
    else assert.deepEqual(hits, [], f + ' mentions _vercel');
  }
  assert.match(read('index.html'), /<script defer src="\/_vercel\/insights\/script\.js"><\/script>/);
});

test('no dev preview hook ships: no preview script, no reference to it, and no page code reads ?day or ?date', () => {
  assert.ok(!files.some((f) => /dev-preview|serve\.mjs/.test(f)), 'preview file in dist');
  for (const f of textFiles()) {
    const t = read(f);
    assert.ok(!/__dev-preview|dev-preview\.js/.test(t), 'preview reference in ' + f);
    if (/\.(js|mjs|html)$/.test(f)) assert.ok(!/location\.search|URLSearchParams|searchParams/.test(t), 'page code reads the query string: ' + f);
  }
});

// ---------- release: asset headers, served from the built dist under the real vercel.json ----------
test('vercel.json: .wasm is application/wasm, /vendor/ has a short revalidating cache (filenames are not versioned), the CSP rule is untouched', async () => {
  const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  const rule = (src) => cfg.headers.find((h) => h.source === src);
  const val = (r, k) => r && r.headers.find((h) => h.key.toLowerCase() === k.toLowerCase());
  assert.equal(val(rule('/vendor/(.*)\\.wasm'), 'Content-Type').value, 'application/wasm');
  const cache = val(rule('/vendor/(.*)'), 'Cache-Control').value;
  assert.match(cache, /max-age=\d+/);
  assert.ok(!/immutable/.test(cache), 'vendored names carry no version, so never immutable');
  assert.ok(Number(cache.match(/max-age=(\d+)/)[1]) <= 86400, 'at most one day');
  assert.ok(val(rule('/(.*)'), 'Content-Security-Policy'), 'the catch-all CSP rule is still there');
  for (const h of cfg.headers) assert.ok(!h.headers.some((x) => /content-security-policy/i.test(x.key)) || h.source === '/(.*)', 'CSP is set once, on the catch-all rule');
  // Served from dist with the real rules (dev/serve.mjs reads vercel.json): the wasm, a missing path (404 page) and the analytics path all carry the CSP.
  const { startServer } = await import('../dev/serve.mjs');
  const s = await startServer(0, '127.0.0.1', out);
  try {
    const base = 'http://127.0.0.1:' + s.address().port;
    const w = await fetch(base + '/vendor/sql.js/sql-wasm.wasm');
    assert.equal(w.status, 200);
    assert.equal(w.headers.get('content-type'), 'application/wasm');
    assert.equal(w.headers.get('cache-control'), cache);
    assert.match(w.headers.get('content-security-policy'), /script-src 'self' 'wasm-unsafe-eval'/);
    assert.equal(new Uint8Array(await w.arrayBuffer()).slice(0, 4).join(), '0,97,115,109', 'a real wasm module (magic bytes)');
    const nf = await fetch(base + '/no/such/page');
    assert.equal(nf.status, 404);
    assert.match(await nf.text(), /<html/i, 'the 404 page, not a bare body');
    assert.match(nf.headers.get('content-security-policy'), /default-src 'self'/);
    const js = await fetch(base + '/js/app.js');
    assert.equal(js.headers.get('cache-control'), null, 'app code keeps the host default (revalidate), so a deploy is picked up at once');
  } finally { await new Promise((r) => s.close(r)); }
});
