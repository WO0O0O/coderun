// U2: contrast of every text and background token pair used in css/. Reads the tokens from css/theme.css (so a changed token is checked).
// WCAG relative luminance. Thresholds: 4.5 for text under 24 px, 3 for display text of 24 px or more. Exit 1 on any failure.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'css', 'theme.css'), 'utf8');
const tok = (n) => { const m = css.match(new RegExp('--' + n + ':\\s*([^;]+);')); if (!m) throw new Error('token --' + n + ' not found'); return m[1].trim(); };
const parse = (v) => {
  if (v.startsWith('#')) { const h = v.slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  const m = v.match(/rgba?\(([^)]+)\)/); const p = m[1].split(',').map(Number); return p.length === 4 ? p : [...p, 1];
};
const mix = (fg, bg) => { const f = parse(fg), b = parse(bg); const a = f[3] === undefined ? 1 : f[3]; return [0, 1, 2].map((i) => Math.round(f[i] * a + b[i] * (1 - a))); };
const lum = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const black = parse(tok('black')), white = parse(tok('white')), hue = parse(tok('hue'));
const over = (t, bg) => mix(tok(t), '#' + bg.map((x) => x.toString(16).padStart(2, '0')).join(''));
// [description, text colour, background colour, needs: 'text' (4.5) or 'display' (3)]
const pairs = [
  ['white text on black slab and page', white, black, 'text'],
  ['black text on white slab', black, white, 'text'],
  ['black text on hue slab (buttons, selected rows, banners)', black, hue, 'text'],
  ['hue text on black (counts, recap numbers, streak)', hue, black, 'text'],
  ['white at 70 percent on black (dim text, hints)', over('w70', black), black, 'text'],
  ['black at 60 percent on white (footnotes, notes)', over('k60', white), white, 'text'],
  ['hue number on white (reason numbers, display 34 px)', hue, white, 'display'],
  ['white display text on hue (large only)', white, hue, 'display'],
];
// The faint backdrop (backdrop.svg) sits behind the inner screens. Worst case for text that is not on a slab: the brightest element of the picture, white at the highest
// opacity found in the file, over black. Body text (white at 70 percent, hue) must still pass 4.5 there.
const bd = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'backdrop.svg'), 'utf8');
// Brightest pixel of the picture: every element that carries an opacity, with its own colour (the first hex fill or stroke on it, else the dot colour), over black.
const els = [...bd.matchAll(/<(?:g|rect|path|circle|polygon)\b[^>]*?(?<![-\w])opacity="([\d.]+)"[^>]*>/g)].map((m) => ({ op: Number(m[1]), col: (m[0].match(/(?:fill|stroke)="(#[0-9A-Fa-f]{6})"/) || [0, '#8B5CFF'])[1] }));
const maxOp = Math.max(...els.map((e) => e.op));
const worst = els.map((e) => parse(e.col).slice(0, 3).map((c, i) => Math.round(c * e.op + black[i] * (1 - e.op)))).sort((a, b) => lum(b) - lum(a))[0];
const hex = (c) => '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
pairs.push(['white at 70 percent on the brightest backdrop pixel (' + hex(worst) + ', highest opacity ' + maxOp + ')', mix(tok('w70'), hex(worst)), worst, 'text']);
pairs.push(['white text on the brightest backdrop pixel', white, worst, 'text']);
pairs.push(['hue text on the brightest backdrop pixel', hue, worst, 'text']);
let bad = 0;
for (const [d, fg, bg, need] of pairs) {
  const r = ratio(fg, bg), min = need === 'text' ? 4.5 : 3;
  const ok = r >= min;
  if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + r.toFixed(2).padStart(6) + ' (need ' + min + ') ' + d);
}
console.log(bad ? bad + ' pair(s) failed' : 'all pairs pass');
process.exit(bad ? 1 : 0);
