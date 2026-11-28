// The faint backdrop behind the inner screens: one still svg as a CSS background (no DOM, no animation, same in Full, Lite and Calm), body text still AA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const INNER = ['dash', 'call', 'reveal', 'share', 'arch', 'how', 'set', 'err'];

test('backdrop: every inner screen carries the bd class, and home (which has its own scene) does not', () => {
  const html = read('index.html');
  for (const id of INNER) assert.match(html, new RegExp('<section class="scr[^"]*\\bbd\\b[^"]*" id="s-' + id + '"'), 's-' + id);
  assert.doesNotMatch(html, /<section class="scr[^"]*\bbd\b[^"]*" id="s-home"/);
});

test('backdrop: one cached css background of a small same-origin svg; no animation, no will-change, no motion-mode rule, so Full, Lite and Calm look the same', () => {
  const css = read('css/screens.css');
  const rule = css.split('\n').find((l) => /^\.bd::before\{/.test(l));
  assert.ok(rule, 'a .bd rule');
  assert.match(rule, /background:[^;}]*url\(\.\.\/backdrop\.svg\)/);
  assert.doesNotMatch(rule, /animation|transition|will-change|filter|backdrop-filter/);
  assert.ok(!/data-motion[^{]*\.bd|\.bd[^{]*data-motion/.test(css), 'no per-mode rule');
  assert.ok(statSync(join(root, 'backdrop.svg')).size < 4096, 'small file');
});

test('backdrop.svg: static (no script, animation, set, href or style), faint (every opacity at most .1), same-origin only', () => {
  const svg = read('backdrop.svg');
  assert.doesNotMatch(svg, /<script|<animate|<set\b|animateTransform|href=|<style|@import|url\(\s*["']?https?:|onload|<image|<foreignObject/i);
  const ops = [...svg.matchAll(/(?<![-\w])opacity="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.ok(ops.length >= 5 && Math.max(...ops) <= 0.1, 'highest opacity ' + Math.max(...ops));
  assert.match(svg, /halftone|<pattern/i, 'halftone dots');
  assert.ok((svg.match(/<polygon/g) || []).length >= 3, 'diagonal slashes');
  assert.ok((svg.match(/<path d="M[\d-]+,\d+Q/g) || []).length >= 3, 'rope and cords');
});

test('backdrop: it ships (make-dist file list) and body text keeps AA on its brightest pixel (dev/contrast.mjs)', () => {
  assert.match(read('tools/make-dist.mjs'), /backdrop/);
  const r = spawnSync(process.execPath, [join(root, 'dev', 'contrast.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /PASS[^\n]*white at 70 percent on the brightest backdrop pixel/);
  assert.match(r.stdout, /PASS[^\n]*hue text on the brightest backdrop pixel/);
});
