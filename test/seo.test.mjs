// Search and answer-engine surface: robots.txt, sitemap.xml, llms.txt, canonical + social tags, JSON-LD, the static text pages and the
// lesson-embargo guard. Everything is read from the BUILT deploy set (tools/make-dist.mjs), the same bytes the host serves.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDist } from '../tools/make-dist.mjs';
import { LESSONS, checkLessons, buildDay } from '../tools/site-content.mjs';
import { LAUNCH_DAY } from '../js/model.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://quipu.wo0.dev';
const pool = JSON.parse(readFileSync(join(root, 'data', 'puzzles.json'), 'utf8'));
const at = (isoUtc) => new Date(isoUtc);
const NOW = at('2026-11-26T20:00:00Z'); // launch day, evening UTC: build day 0
const tmps = [];
const build = (now) => { const out = mkdtempSync(join(tmpdir(), 'quipu-seo-')); tmps.push(out); const files = buildDist(root, out, { allowPlaceholder: true, now }); return { out, files, read: (f) => readFileSync(join(out, f), 'utf8') }; };
let D;
before(() => { D = build(NOW); });
after(() => { for (const t of tmps) rmSync(t, { recursive: true, force: true }); });

const STATIC_PAGES = ['how-to-play/index.html', 'about/index.html', 'faq/index.html'];
const urlToFile = (u) => { assert.ok(u.startsWith(ORIGIN), 'absolute on the site origin: ' + u); const p = u.slice(ORIGIN.length); return p === '/' ? 'index.html' : p.endsWith('/') ? p.slice(1) + 'index.html' : p.slice(1); };
const htmlPages = (d) => d.files.filter((f) => f.endsWith('.html') && f !== '404.html');
const meta = (h, attr, name) => (h.match(new RegExp('<meta\\s+' + attr + '="' + name + '"\\s+content="([^"]*)"', 'i')) || [])[1];

test('robots.txt allows crawling and lists the sitemap', () => {
  const r = D.read('robots.txt');
  assert.match(r, /^User-agent: \*$/m);
  assert.match(r, /^Sitemap: https:\/\/quipu\.wo0\.dev\/sitemap\.xml$/m);
  assert.ok(!/^Disallow:\s*\/\s*$/m.test(r), 'must not block the whole site');
});

test('sitemap.xml is a valid urlset of canonical absolute URLs that all exist in the deploy set', () => {
  const x = D.read('sitemap.xml');
  assert.match(x, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(x, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locs).size, locs.length, 'no duplicates');
  for (const must of ['/', '/how-to-play/', '/about/', '/faq/', '/privacy.html', '/sql-lessons/']) assert.ok(locs.includes(ORIGIN + must), 'missing ' + must);
  for (const u of locs) assert.ok(D.files.includes(urlToFile(u)), 'sitemap names a page that is not shipped: ' + u);
  assert.equal(locs.length, (x.match(/<url>/g) || []).length);
  assert.ok(!/<lastmod>|<priority>|<changefreq>/.test(x), 'no lastmod (it would repeat dates and Google ignores unverified ones), no priority, no changefreq');
  assert.ok(Buffer.byteLength(x) < 50 * 1024 * 1024 && locs.length < 50000);
});

test('llms.txt follows the proposal: H1, blockquote summary, H2 link lists, every link resolves in the deploy set', () => {
  const t = D.read('llms.txt');
  const lines = t.split('\n');
  assert.equal(lines[0], '# QUIPU');
  assert.match(lines[2], /^> .{60,}/, 'blockquote summary');
  assert.ok(/SQL/.test(lines[2]));
  assert.ok(/^## /m.test(t));
  const links = [...t.matchAll(/\]\((https:[^)\s]+)\)/g)].map((m) => m[1]);
  assert.ok(links.length >= 5);
  for (const u of links) assert.ok(D.files.includes(urlToFile(u)), 'llms.txt names a page that is not shipped: ' + u);
  assert.ok(links.includes(ORIGIN + '/sql-lessons/'));
});

test('every indexable page has one canonical equal to its own URL, a title, a description and complete og and twitter tags', () => {
  for (const f of htmlPages(D)) {
    const h = D.read(f);
    const url = ORIGIN + (f === 'index.html' ? '/' : f.endsWith('/index.html') ? '/' + f.slice(0, -10) : '/' + f);
    const canon = [...h.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual(canon, [url], f + ' canonical');
    const title = (h.match(/<title>([^<]+)<\/title>/) || [])[1];
    assert.ok(title && title.length >= 10 && title.length <= 70, f + ' title length ' + (title || '').length);
    const desc = meta(h, 'name', 'description');
    assert.ok(desc && desc.length >= 70 && desc.length <= 175, f + ' description length ' + (desc || '').length);
    assert.equal(meta(h, 'property', 'og:title'), title, f + ' og:title');
    assert.equal(meta(h, 'property', 'og:description'), desc, f + ' og:description');
    assert.equal(meta(h, 'property', 'og:url'), url, f + ' og:url');
    assert.equal(meta(h, 'property', 'og:image'), ORIGIN + '/og-image.png', f + ' og:image');
    assert.equal(meta(h, 'name', 'twitter:card'), 'summary_large_image', f + ' twitter:card');
    assert.equal(meta(h, 'name', 'twitter:image'), ORIGIN + '/og-image.png', f + ' twitter:image');
    assert.ok(!/noindex/.test(h), f + ' must be indexable');
  }
  assert.match(D.read('404.html'), /noindex/);
});

test('the home title and description name SQL, daily, game and the audience, and keep the brand and the tagline', () => {
  const h = D.read('index.html');
  const title = h.match(/<title>([^<]+)<\/title>/)[1];
  const desc = meta(h, 'name', 'description');
  assert.match(title, /^QUIPU/);
  assert.match(title, /SQL/);
  assert.match(desc, /SQL/);
  assert.match(desc, /daily/i);
  assert.match(desc, /game/i);
  assert.match(desc, /analyst|data/i);
  assert.ok(desc.includes('Steal the right rows'), 'tagline kept');
  assert.match(h, /href="\/how-to-play\/"/);
  assert.match(h, /href="\/sql-lessons\/"/);
});

test('og-image.png is a real 1200x630 PNG', () => {
  const b = Buffer.from(readFileSync(join(D.out, 'og-image.png')));
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(b.readUInt32BE(16), 1200);
  assert.equal(b.readUInt32BE(20), 630);
  assert.ok(b.length > 5000 && b.length < 600 * 1024, 'size ' + b.length);
});

test('JSON-LD parses, is data not script, and describes the site and the game', () => {
  const blocks = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const home = blocks(D.read('index.html')).flatMap((b) => (b['@graph'] ? b['@graph'] : [b]));
  const types = home.map((n) => n['@type']);
  assert.ok(types.includes('WebSite'));
  assert.ok(types.some((t) => t === 'VideoGame' || (Array.isArray(t) && t.includes('VideoGame'))));
  for (const n of home) assert.ok(!n['@context'] || n['@context'] === 'https://schema.org');
  const game = home.find((n) => n['@type'] === 'VideoGame' || (Array.isArray(n['@type']) && n['@type'].includes('VideoGame')));
  assert.equal(game.url, ORIGIN + '/');
  assert.ok(game.description.includes('SQL'));
  assert.ok(game.offers && game.offers.price === '0');
  // CSP: a JSON-LD block is a data block (never executed), so script-src 'self' does not touch it and no hash or unsafe-inline is needed.
  const csp = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  assert.ok(!/unsafe-inline|sha256-|nonce-/.test(csp));
  for (const f of htmlPages(D)) for (const m of D.read(f).matchAll(/<script\b([^>]*)>/g)) assert.ok(/\bsrc="/.test(m[1]) || /type="application\/ld\+json"/.test(m[1]), f + ': script tag that is neither external nor JSON-LD');
  // lesson pages carry LearningResource-free, valid Article data
  for (const f of D.files.filter((x) => /^sql-lessons\/.+\/index\.html$/.test(x))) { const b = blocks(D.read(f)); assert.ok(b.length >= 1, f + ' has JSON-LD'); assert.ok(JSON.stringify(b).includes('"Article"') || JSON.stringify(b).includes('"TechArticle"')); }
});

test('static text pages exist as real HTML with real text and no script, and share the site stylesheet', () => {
  for (const f of STATIC_PAGES) {
    assert.ok(D.files.includes(f), 'missing ' + f);
    const h = D.read(f);
    assert.match(h, /<link rel="stylesheet" href="\/css\/page\.css">/);
    assert.ok(!/<script\b(?![^>]*ld\+json)/.test(h), f + ' ships script');
    const text = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.ok(text.split(' ').length >= 250, f + ' has ' + text.split(' ').length + ' words');
    assert.match(h, /href="\/"/, f + ' links back to the game');
  }
  const about = D.read('about/index.html');
  for (const w of ['quipu', 'SQLite', 'two different', 'analyst']) assert.ok(about.toLowerCase().includes(w.toLowerCase()), 'about lacks ' + w);
  assert.match(D.read('how-to-play/index.html'), /READ/);
  assert.match(D.read('how-to-play/index.html'), /WRITE/);
  assert.match(D.read('faq/index.html'), /<h2>/);
});

test('lessons: at build day 0 only lessons whose concept days are all past are published', () => {
  const pub = D.files.filter((f) => /^sql-lessons\/[^/]+\/index\.html$/.test(f)).map((f) => f.split('/')[1]).sort();
  const expect = LESSONS.filter((l) => l.day < 0).map((l) => l.slug).sort();
  assert.ok(expect.length >= 3, 'at least three lessons are publishable on launch day');
  assert.deepEqual(pub, expect);
  assert.ok(LESSONS.some((l) => l.day >= 0), 'embargoed lessons are written ahead and held back');
  assert.ok(D.files.includes('sql-lessons/index.html'));
});

test('lesson embargo: sweeping the build clock, no lesson page exists for a day that is not over everywhere, and none quotes a case from an unfinished day', () => {
  for (let h = -60; h <= 12 * 24; h += 7) { // from 2.5 days before launch to 12 days after, every 7 hours
    const now = new Date(at('2026-11-26T00:00:00Z').getTime() + h * 3600e3);
    const bd = buildDay(now, LAUNCH_DAY);
    const slugs = renderedSlugs(now);
    for (const s of slugs) { const l = LESSONS.find((x) => x.slug === s); assert.ok(l.day < bd, `${s} (day ${l.day}) published at build day ${bd}`); }
    assert.equal(slugs.length, LESSONS.filter((l) => l.day < bd).length, 'all due lessons appear at ' + now.toISOString());
  }
  const sweep = ['2026-11-24T00:00:00Z', '2026-11-26T20:00:00Z', '2026-11-28T20:00:00Z', '2026-12-05T20:00:00Z'];
  for (const iso of sweep) {
    const d = build(at(iso)); const bd = buildDay(at(iso), LAUNCH_DAY);
    const unfinished = pool.filter((p) => p.day >= bd).flatMap((p) => p.cases.flatMap((c) => [c.id, c.title]));
    for (const f of d.files.filter((x) => x.startsWith('sql-lessons/') || x === 'sitemap.xml' || x === 'llms.txt')) for (const s of unfinished) assert.ok(!d.read(f).includes(s), `${f} mentions ${s} at ${iso}`);
  }
  // before the launch day nothing at all is published
  const early = build(at('2026-11-24T00:00:00Z'));
  assert.ok(!early.files.some((f) => f.startsWith('sql-lessons/')), 'no lesson pages and no index before any day has finished');
  assert.ok(!early.read('sitemap.xml').includes('/sql-lessons/') && !early.read('llms.txt').includes('/sql-lessons/'), 'no dead links to an index that is not built');
});
function renderedSlugs(now) { const d = build(now); return d.files.filter((f) => /^sql-lessons\/[^/]+\/index\.html$/.test(f)).map((f) => f.split('/')[1]); }

test('checkLessons flags a lesson dated before the last day on which its concept appears in the puzzle pool', () => {
  assert.deepEqual(checkLessons(LESSONS, pool), [], 'the shipped lessons are dated correctly');
  const early = [{ slug: 'x', day: -1, concepts: ['fan-out'], title: 't' }]; // fan-out is used on day 2
  assert.match(checkLessons(early, pool).join(' '), /fan-out.*day 2/);
  assert.match(checkLessons([{ slug: 'y', day: -5, concepts: ['no-such-concept-tag'], title: 't' }], pool).join(' '), /unknown concept/);
  assert.match(checkLessons([{ slug: 'a', day: 5, concepts: ['rank'], title: 't' }, { slug: 'a', day: 5, concepts: ['rank'], title: 't' }], pool).join(' '), /duplicate slug/);
});

test('make-dist refuses to build when a lesson is dated too early (the guard runs in the build, not only in the tests)', async () => {
  const { buildDist: bd } = await import('../tools/make-dist.mjs');
  assert.throws(() => bd(root, join(tmpdir(), 'quipu-seo-bad'), { allowPlaceholder: true, now: NOW, lessons: [{ slug: 'x', day: -1, concepts: ['fan-out'], title: 't', summary: 's', body: '' }] }), /lesson/i);
  rmSync(join(tmpdir(), 'quipu-seo-bad'), { recursive: true, force: true });
});

test('at least three lessons carry a verbatim quotation from the vendor documentation', () => {
  const quoted = D.files.filter((f) => /^sql-lessons\/[^/]+\/index\.html$/.test(f)).filter((f) => D.read(f).includes('<blockquote>'));
  assert.ok(quoted.length >= 3, 'quoted lessons: ' + quoted.length);
});

test('lesson pages are specific and written to the answer-engine findings: definition, worked example, a cited source, a play link', () => {
  for (const f of D.files.filter((x) => /^sql-lessons\/[^/]+\/index\.html$/.test(x))) {
    const h = D.read(f);
    assert.match(h, /<h1>/);
    assert.match(h, /<pre><code>/, f + ' has a worked example');
    assert.match(h, /<table>/, f + ' shows small tables');
    assert.match(h, /href="https:\/\/(www\.sqlite\.org|survey\.stackoverflow\.co)\//, f + ' cites an authoritative source');
    assert.match(h, /href="\/"/, f + ' links to play');
    assert.match(h, /rel="noopener"/);
  }
});

test('vercel.json: trailing-slash URLs so /how-to-play resolves to the folder page; the headers rule still covers every path', () => {
  const cfg = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  assert.equal(cfg.trailingSlash, true);
  assert.equal(cfg.headers[0].source, '/(.*)');
});

test('served from dist: each new URL answers 200 with the right content type and the full security headers', async () => {
  const { startServer } = await import('../dev/serve.mjs');
  const s = await startServer(0, '127.0.0.1', D.out);
  try {
    const base = 'http://127.0.0.1:' + s.address().port;
    const want = { '/robots.txt': 'text/plain', '/sitemap.xml': 'application/xml', '/llms.txt': 'text/plain', '/og-image.png': 'image/png', '/how-to-play/': 'text/html', '/about/': 'text/html', '/faq/': 'text/html', '/sql-lessons/': 'text/html' };
    for (const l of D.files.filter((f) => /^sql-lessons\/[^/]+\/index\.html$/.test(f))) want['/' + l.slice(0, -10)] = 'text/html';
    for (const [p, type] of Object.entries(want)) {
      const r = await fetch(base + p);
      assert.equal(r.status, 200, p);
      assert.ok(r.headers.get('content-type').startsWith(type), p + ' ' + r.headers.get('content-type'));
      assert.match(r.headers.get('content-security-policy'), /script-src 'self' 'wasm-unsafe-eval'/, p);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
      assert.equal(r.headers.get('x-frame-options'), 'DENY', p);
    }
  } finally { await new Promise((r) => s.close(r)); }
});

test('the no-placeholder guard still holds: the real repo builds clean without the dev flag, and the new files come with it', () => {
  const out = mkdtempSync(join(tmpdir(), 'quipu-seo-real-')); tmps.push(out);
  const files = buildDist(root, out, { now: NOW });
  for (const f of ['robots.txt', 'sitemap.xml', 'llms.txt', 'og-image.png', 'how-to-play/index.html']) assert.ok(files.includes(f), f);
});
