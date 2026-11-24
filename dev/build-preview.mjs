// Builds ONE self-contained HTML file from the site: CSS, JS modules, scenario data, icon sprite and the five fonts (as data URIs) are
// inlined, no external host. For previewing in a host that takes a single file; the real site stays the multi-file one.
// Usage: node dev/build-preview.mjs <output.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
if (!out) throw new Error('usage: node dev/build-preview.mjs <output.html>');
const rd = (p) => readFileSync(join(root, p), 'utf8');

// ---- CSS with fonts inlined ----
let css = rd('css/theme.css') + '\n' + rd('css/screens.css');
css = css.replace(/url\(\.\.\/fonts\/([^)]+\.woff2)\)/g, (_, f) => 'url(data:font/woff2;base64,' + readFileSync(join(root, 'fonts', f)).toString('base64') + ')');

// ---- JS: dependency order, each module wrapped so names cannot clash ----
const ORDER = ['engine/score.mjs', 'engine/share.mjs', 'js/router.js', 'js/model.js', 'js/compare.js', 'js/store.js', 'js/chart.js', 'js/motion.js', 'js/screens.js', 'js/app.js'];
const key = (p) => p.replace(/^.*\//, '').replace(/\.(m?js)$/, '');
let js = "'use strict';\nconst __m = {};\n";
for (const p of ORDER) {
  let src = rd(p);
  const names = [];
  src = src.replace(/^import \{([^}]*)\} from '([^']+)';?\s*$/gm, (_, list, from) => 'const {' + list + '} = __m.' + key(from) + ';');
  src = src.replace(/^export (const|let|function|async function) ([A-Za-z0-9_$]+)/gm, (_, kw, n) => { names.push(n); return kw + ' ' + n; });
  src = src.replace(/^export \{([^}]*)\};?\s*$/gm, (_, list) => { list.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => names.push(s)); return ''; });
  if (/^export /m.test(src) || /^import /m.test(src)) throw new Error('unhandled import or export in ' + p);
  if (p === 'js/app.js') {
    src = src.replace(/async function loadScenarios\(\) \{[\s\S]*?\n\}/, 'async function loadScenarios() {\n  return window.__SOW_DATA;\n}');
    src = src.replace(/import\(\/\*MOTION_MODULE\*\/ '\.\/motion\.js'\)/, 'Promise.resolve(__m.motion)');
    if (src.includes('SCENARIO_URL') || src.includes('MOTION_MODULE')) throw new Error('preview patch did not apply');
  }
  src = src.replace(/icons\.svg#/g, '#');
  js += '{\n' + src + '\n__m.' + key(p) + ' = { ' + names.join(', ') + ' };\n}\n';
}

// ---- HTML ----
let html = rd('index.html');
const sprite = rd('icons.svg').replace(/^<svg /, '<svg class="sprite" style="position:absolute;width:0;height:0" ');
html = html.replace(/<link [^>]*>\s*/g, '');
html = html.replace('</head>', () => '<link rel="icon" href="data:,">\n<style>\n' + css + '\n</style>\n</head>');
html = html.replace('<div class="app" id="app"', () => sprite + '\n<div class="app" id="app"');
html = html.replace(/href="icons\.svg#/g, 'href="#');
const data = JSON.stringify(JSON.parse(rd('data/scenarios.json')));
html = html.replace('<script type="module" src="js/app.js"></script>', () => '<script>\nwindow.__SOW_DATA = ' + data + ';\n</script>\n<script>\n' + js + '\n</script>');
if (/(src|href)="(https?:)?\/\//.test(html) || /fonts\.(googleapis|gstatic)/.test(html) || html.includes('src="js/')) throw new Error('external reference left in the preview');
writeFileSync(out, html);
console.log('wrote', out, html.length, 'bytes');
