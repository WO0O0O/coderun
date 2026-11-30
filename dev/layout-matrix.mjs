// Runs dev/contrast.mjs (token pairs), then dev/clickthrough.mjs for every viewport x mode (1920x1080, 1470x956, 820x1180, 390x844; Full and Calm; laptop widths first, 390 phone is secondary),
// the two boot-failure runs (motion hung, boot throws) at 1470x956, and the date runs of M4 (launch day, last day 15 at two widths, after day 15 at two widths),
// and prints one line per run with the layout finding counts (overlap, clip, outside) and the result-column balance (SANITY).
// Runs from 2026-11-24 on play with a seeded history (--history): two backlog days played from the archive, days 0 and 1 played on their day.
// Usage: node dev/layout-matrix.mjs [--shots=DIR] [--only=1920x1080] [--fails] [--throttle=4] [--dist]
// Exit code 0 only if every run passed. A transition-timing failure is a SANITY failure under machine load: rerun and report both.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dayIso } from './launch-days.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a === undefined ? d : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true; };
const shots = arg('shots', ''), only = arg('only', ''), fails = !!arg('fails', false), throttle = arg('throttle', '');
const SIZES = [[1920, 1080], [1470, 956], [820, 1180], [390, 844]];
const runs = [];
for (const [w, h] of SIZES) for (const mode of ['full', 'calm']) runs.push({ w, h, mode, extra: ['--history'] });
// the two real cases (READ then WRITE) through real input, laptop widths first, phone second, Full and Calm at 1470
runs.push({ w: 1470, h: 956, mode: 'full', extra: ['--cases'] }, { w: 1470, h: 956, mode: 'calm', extra: ['--cases'] }, { w: 1280, h: 800, mode: 'full', extra: ['--cases'] }, { w: 390, h: 844, mode: 'full', extra: ['--cases'] });
runs.push({ w: 1470, h: 956, mode: 'full', extra: ['--hang-motion'] }, { w: 1470, h: 956, mode: 'full', extra: ['--break-boot'] });
// M4 date runs: launch day (3 archive cells, no history because days 0 and 1 would be played already), day 15 (last authored day, the tallest calendar), the day after it
runs.push({ w: 1470, h: 956, mode: 'full', extra: ['--date=' + dayIso(0)] });
runs.push({ w: 1470, h: 956, mode: 'full', extra: ['--history', '--date=' + dayIso(15)] }, { w: 390, h: 844, mode: 'full', extra: ['--history', '--date=' + dayIso(15)] }); // day 15 = last authored day, the tallest calendar
runs.push({ w: 1470, h: 956, mode: 'full', extra: ['--date=' + dayIso(16)] }); // the day after the last day
runs.push({ w: 390, h: 844, mode: 'full', extra: ['--date=' + dayIso(16)] });

let bad = 0;
const tot = { overlap: 0, clip: 0, outside: 0, failed: 0 };
if (!only) {
  const c = spawnSync(process.execPath, [join(here, 'contrast.mjs')], { encoding: 'utf8' });
  const lines = (c.stdout || '').trim().split('\n');
  console.log(`contrast (token pairs, not rendered): ${lines[lines.length - 1]}${c.status ? '  FAIL' : ''}  (${lines.filter((l) => l.startsWith('PASS')).length} of ${lines.length - 1} pairs pass)`);
  if (c.status) bad++;
}
for (const r of runs) {
  if (only && !`${r.w}x${r.h}`.includes(only)) continue;
  const args = [join(here, 'clickthrough.mjs'), `--w=${r.w}`, `--h=${r.h}`, `--mode=${r.mode}`, ...r.extra];
  if (shots) args.push(`--shots=${shots}`);
  if (throttle) args.push(`--throttle=${throttle}`);
  if (arg('dist', false)) args.push('--dist'); // serve the built deploy set (tools/make-dist.mjs), not the repo root
  const p = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 300000 });
  const lines = (p.stdout || '').split('\n');
  const js = lines.find((l) => l.startsWith('{'));
  let s = null;
  try { s = JSON.parse(js); } catch (e) { /* reported below */ }
  if (!s) { bad++; console.log(`${r.w}x${r.h} ${r.mode} ${r.extra.join(' ')}: NO SUMMARY (exit ${p.status}) ${String(p.stderr).slice(0, 300)}`); continue; }
  tot.overlap += s.layout.overlap; tot.clip += s.layout.clip; tot.outside += s.layout.outside; tot.failed += s.failed;
  if (s.failed) bad++;
  console.log(`${(r.w + 'x' + r.h).padEnd(10)} ${r.mode.padEnd(5)} ${r.extra.join(' ').padEnd(28)} checks ${String(s.checks).padStart(3)} failed ${String(s.failed).padStart(2)}  overlap ${String(s.layout.overlap).padStart(2)} (guide ${String(s.layout.viaGuide).padStart(2)}) clip ${String(s.layout.clip).padStart(2)} outside ${String(s.layout.outside).padStart(2)}  transitions ${s.transitions}  columns ${s.layout.balance === null ? '-' : s.layout.balance}`);
  if (fails) lines.filter((l) => l.includes('FAIL:')).forEach((l) => console.log('   ' + l.trim().slice(0, 400)));
}
console.log(`TOTAL runs with failures ${bad}; failed checks ${tot.failed}; overlap ${tot.overlap} clip ${tot.clip} outside ${tot.outside}`);
process.exit(bad ? 1 : 0);
