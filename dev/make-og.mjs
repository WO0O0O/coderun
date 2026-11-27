// Dev script (not shipped): renders og-image.png (1200x630) from an SVG with the site's own fonts, using local headless Chrome. No external service.
// Usage: node dev/make-og.mjs    (writes og-image.png at the repo root; commit the PNG)
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, copyFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const font = (f) => pathToFileURL(join(root, 'fonts', f)).href;
const rows = [[0, 'ada', 30], [1, 'ben', 25], [2, 'cy', 30], [3, 'dee', 40]];
const cells = rows.map(([i, n, v]) => `<g transform="translate(700 ${300 + i * 56})"><rect width="420" height="46" fill="#161616" stroke="#fff" stroke-opacity=".25"/><text x="16" y="32" class="m">${n}</text><text x="404" y="32" text-anchor="end" class="m">${v}</text>${i === 1 ? '<rect width="420" height="46" fill="none" stroke="#8B5CFF" stroke-width="4"/>' : ''}</g>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#0A0A0A"/>
<polygon points="0,0 80,0 40,630 0,630" fill="#8B5CFF"/>
<polygon points="1010,0 1200,0 1200,630 930,630" fill="#8B5CFF" opacity=".16"/>
<text x="120" y="250" class="a" font-size="190" fill="#fff">QUIPU</text>
<rect x="120" y="280" width="460" height="10" fill="#8B5CFF"/>
<text x="120" y="360" class="b" font-size="46" font-weight="700" fill="#fff">The daily SQL game</text>
<text x="120" y="418" class="b" font-size="34" fill="#cfcfcf">Five cases a day.</text>
<text x="120" y="462" class="b" font-size="34" fill="#cfcfcf">Steal the right rows.</text>
<text x="120" y="560" class="b" font-size="28" fill="#8B5CFF" font-weight="700">For data analysts, scientists and engineers</text>
<text x="700" y="278" class="b" font-size="22" fill="#cfcfcf" letter-spacing="2">SELECT guest, days * fee AS total</text>
${cells}
<text x="1120" y="590" text-anchor="end" class="b" font-size="26" font-weight="700" fill="#fff">quipu.wo0.dev</text>
</svg>`;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:A;src:url(${font('Anton-400-latin.woff2')})}
@font-face{font-family:B;font-weight:400;src:url(${font('BarlowSemiCondensed-400-latin.woff2')})}
@font-face{font-family:B;font-weight:700;src:url(${font('BarlowSemiCondensed-700-latin.woff2')})}
html,body{margin:0;background:#0A0A0A}svg{display:block}.a{font-family:A}.b{font-family:B}.m{font-family:ui-monospace,Menlo,monospace;font-size:24px;fill:#fff}
</style>${svg}`;
const tmp = mkdtempSync(join(tmpdir(), 'quipu-og-'));
try {
  writeFileSync(join(tmp, 'og.svg'), svg);
  writeFileSync(join(tmp, 'og.html'), html);
  const png = join(tmp, 'og.png');
  const r = spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1', '--window-size=1200,630', '--virtual-time-budget=3000', '--screenshot=' + png, pathToFileURL(join(tmp, 'og.html')).href], { encoding: 'utf8' });
  if (r.status !== 0 || !statSync(png).size) throw new Error('chrome failed: ' + (r.stderr || '').slice(0, 300));
  copyFileSync(png, join(root, 'og-image.png'));
  const b = readFileSync(join(root, 'og-image.png'));
  console.log('og-image.png', b.readUInt32BE(16) + 'x' + b.readUInt32BE(20), b.length + ' bytes');
} finally { rmSync(tmp, { recursive: true, force: true }); }
