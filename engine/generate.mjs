// Seeded scenario generator (PRD 6, 6.1). Rejection sampling: a design is kept only if
//   (1) it simulates (no degenerate draw) and the displayed p and the displayed interval agree on every row (G-j),
//   (2) trap exclusivity holds (signatures equal the label, engine/signatures.mjs),
//   (3) the solver's best call equals the target and the margin is at least BARS.marginMin,
//   (4) the record validates.
// Same seed gives the same record. Usage:
//   node engine/generate.mjs ship    write data/scenarios.json (the shipped pool: 37 scenarios, day -6 to day 30)
//   node engine/generate.mjs gate    write engine/reports/gate-report.txt (2,000-scenario scratch pool and the shipped 37)
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRng, hashSeed } from './prng.mjs';
import { BARS } from './bars.mjs';
import { simulate, reasonLines, validateRecord } from './scenario.mjs';
import { exclusivityViolations, agreementIssues, peekNotPowered } from './signatures.mjs';
import { solve } from './solve.mjs';
import { CONTEXT_VARIANTS } from './contexts.mjs';
import { measure } from './gates.mjs';

// PRD 5.2 mix per 20 days (draft 3, G-f): [archetype, target best call, count].
export const MIX = [
  ['Clean', 'ship', 3], ['Clean', 'kill', 3],
  ['Peeking', 'wait', 2], ['Peeking', 'ship', 2],
  ['Underpowered', 'wait', 2], ['Underpowered', 'ship', 1], ['Underpowered', 'kill', 1],
  ['SRM', 'wait', 2], ['SRM', 'kill', 1],
  ['Novelty', 'kill', 2], ['Novelty', 'ship', 1],
];
// Bulk shape: day -6 to day 30 = 37 scenarios (Daniel, 2026-11-24). Fixed in the changelog row before the run.
// Clean SHIP and Clean KILL are 5 of 37 each (13.5 percent), so no constant answer reaches 15.0 percent of days (G-f); 6 would be 16.2.
export const BULK_MIX = [
  ['Clean', 'ship', 5], ['Clean', 'kill', 5],
  ['Peeking', 'wait', 4], ['Peeking', 'ship', 3],
  ['Underpowered', 'wait', 4], ['Underpowered', 'ship', 2], ['Underpowered', 'kill', 1],
  ['SRM', 'wait', 3], ['SRM', 'kill', 2],
  ['Novelty', 'kill', 5], ['Novelty', 'ship', 3],
];
export const POOL_SEED = 20261123;
export const BULK_SEED = 20261124;
const MAX_TRIES = 400000;

// Generate one scenario for (archetype, target) from a seed. Deterministic. Returns { sc, tries, rej } where rej counts the
// first reason each rejected candidate failed (powered = Peeking candidates that failed only the powered clause, a subset of signature).
export function generateOne(arch, target, seed) {
  const R = makeRng(seed);
  const rej = { sim: 0, agree: 0, signature: 0, powered: 0, solver: 0, margin: 0, validate: 0 };
  for (let tries = 1; tries <= MAX_TRIES; tries++) {
    const sc = simulate(arch, target, R);
    if (!sc) { rej.sim++; continue; }
    sc.seed = seed;
    if (agreementIssues(sc).length) { rej.agree++; continue; }
    if (exclusivityViolations(sc).length) {
      rej.signature++;
      if (arch === 'Peeking' && peekNotPowered(sc)) rej.powered++;
      continue;
    }
    const sol = solve(sc);
    if (sol.best !== target) { rej.solver++; continue; }
    if (sol.margin < BARS.marginMin) { rej.margin++; continue; }
    sc.best = sol.best;
    sc.points = { ship: sol.points.ship, wait: sol.points.wait, kill: sol.points.kill };
    sc.reason = reasonLines(sc, sol);
    if (validateRecord(sc).length) { rej.validate++; continue; }
    return { sc, tries, rej };
  }
  throw new Error(`no ${arch}/${target} scenario in ${MAX_TRIES} tries (seed ${seed})`);
}

// A pool of cycles x (mix size) scenarios drawn to a mix. Not shipped: the scratch pool for GATE measurement and B1.
// pool.tries[k] = { tries, kept }, pool.rej[k] = rejection counts by reason, k = "Archetype/target".
export function generatePool({ cycles = 100, seed = POOL_SEED, mix = MIX } = {}) {
  const pool = [];
  const tries = {};
  const rej = {};
  for (let c = 0; c < cycles; c++) {
    mix.forEach(([arch, target, w], ci) => {
      for (let j = 0; j < w; j++) {
        const g = generateOne(arch, target, hashSeed(seed, ci, c, j));
        pool.push(g.sc);
        const k = `${arch}/${target}`;
        tries[k] = tries[k] || { tries: 0, kept: 0 };
        tries[k].tries += g.tries;
        tries[k].kept += 1;
        rej[k] = rej[k] || {};
        for (const [r, n] of Object.entries(g.rej)) rej[k][r] = (rej[k][r] || 0) + n;
      }
    });
  }
  pool.tries = tries;
  pool.rej = rej;
  return pool;
}

let cached = null;
export function scratchPool() {
  if (!cached) cached = generatePool();
  return cached;
}
let cachedBulk = null;
export function bulkPool() {
  if (!cachedBulk) cachedBulk = generatePool({ cycles: 1, seed: BULK_SEED, mix: BULK_MIX });
  return cachedBulk;
}

// ---- The shipped pool (M4): the measured 37-record bulk shape, put in day order with context wordings. Nothing is picked or reseeded. ----
// Day order rules, fixed in the changelog row of the M4 plan before any output: no two adjacent days share an archetype; no three adjacent days
// share a best call; day 0 (launch, puzzle #7) is a Peeking scenario whose best call is WAIT; every 7 consecutive days show at least 4 archetypes.
// `list` is in day order. Returns the problems found (empty = the order is accepted).
export function orderIssues(list) {
  const bad = [];
  for (let i = 0; i + 1 < list.length; i++) if (list[i].archetype === list[i + 1].archetype) bad.push(`days ${list[i].day} and ${list[i + 1].day} share the archetype ${list[i].archetype}`);
  for (let i = 0; i + 2 < list.length; i++) if (list[i].best === list[i + 1].best && list[i].best === list[i + 2].best) bad.push(`days ${list[i].day} to ${list[i + 2].day} share the best call ${list[i].best}`);
  const d0 = list.find((sc) => sc.day === 0);
  if (!d0 || d0.archetype !== 'Peeking' || d0.best !== 'wait') bad.push('day 0 must be a Peeking scenario with best call WAIT');
  for (let i = 0; i + 7 <= list.length; i++) {
    const k = new Set(list.slice(i, i + 7).map((sc) => sc.archetype)).size;
    if (k < 4) bad.push(`the 7 days from day ${list[i].day} show only ${k} archetypes`);
  }
  return bad;
}
const BACKLOG = 6; // days before launch
// Seeded depth-first search (a random shuffle meets all four rules about once in 10 million tries): positions are filled in day order from
// candidates in a seeded random order, a placement is kept only if the rules still hold up to that day, and orderIssues re-checks the result.
function orderPool(pool) {
  const R = makeRng(hashSeed(BULK_SEED, 7, 1));
  const n = pool.length;
  const seq = new Array(n).fill(null);
  const used = new Array(n).fill(false);
  let nodes = 0;
  const okAt = (i) => {
    const a = seq[i];
    if (i > 0 && seq[i - 1].archetype === a.archetype) return false;
    if (i > 1 && seq[i - 1].best === a.best && seq[i - 2].best === a.best) return false;
    if (i >= 6 && new Set(seq.slice(i - 6, i + 1).map((s) => s.archetype)).size < 4) return false;
    return true;
  };
  const dfs = (i) => {
    if (i === n) return true;
    if (++nodes > 5000000) throw new Error('day order search gave up');
    const cand = [];
    for (let k = 0; k < n; k++) if (!used[k]) cand.push(k);
    for (let m = cand.length - 1; m > 0; m--) { const j = Math.floor(R.next() * (m + 1)); [cand[m], cand[j]] = [cand[j], cand[m]]; }
    for (const k of cand) {
      if (i - BACKLOG === 0 && !(pool[k].archetype === 'Peeking' && pool[k].best === 'wait')) continue;
      seq[i] = pool[k]; used[k] = true;
      if (okAt(i) && dfs(i + 1)) return true;
      used[k] = false;
    }
    seq[i] = null;
    return false;
  };
  if (!dfs(0)) throw new Error('no day order satisfies the rules');
  const placed = seq.map((sc, i) => ({ ...sc, day: i - BACKLOG }));
  const bad = orderIssues(placed);
  if (bad.length) throw new Error('day order check failed: ' + bad[0]);
  return placed;
}
// A wording per scenario from the day order, no random draw: the k-th scenario of a family takes variant (k + offset) mod 5, so a family that
// occurs at most 5 times never repeats a text.
function assignContexts(placed) {
  const seen = {};
  return placed.map((sc) => {
    const list = CONTEXT_VARIANTS[sc.context];
    if (!list) throw new Error('unknown context family: ' + sc.context);
    const k = seen[sc.context] || 0;
    seen[sc.context] = k + 1;
    if (k >= list.length) throw new Error('context family used more than ' + list.length + ' times: ' + sc.context);
    return { ...sc, context: list[(k + (hashSeed(BULK_SEED, 11, Object.keys(CONTEXT_VARIANTS).indexOf(sc.context)) % list.length)) % list.length] };
  });
}
let cachedShipped = null;
export function shippedPool() {
  if (!cachedShipped) {
    const b = bulkPool();
    cachedShipped = assignContexts(orderPool(b));
    cachedShipped.tries = b.tries;
    cachedShipped.rej = b.rej;
  }
  return cachedShipped;
}

export function toJson(records) {
  return '[\n' + records.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n';
}
// What ships: the record without the generator-side fields (seed, genVersion), which the page never reads.
export function shipJson(records) {
  return toJson(records.map(({ seed, genVersion, ...rest }) => (void seed, void genVersion, rest)));
}
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

// The gate report: the scratch pool (all GATEs, G-h and G-i as GATEs), then the SHIPPED records parsed back from what shipJson writes (every
// GATE that applies at n 37; G-h and G-i printed as SANITY). The generator rejection counts of the bulk pool are carried onto the shipped records.
export function gateReportText() {
  const g = measure(scratchPool(), { guesser: true, calib: true });
  const shipped = JSON.parse(shipJson(shippedPool()));
  shipped.tries = shippedPool().tries;
  shipped.rej = shippedPool().rej;
  const b = measure(shipped, { label: 'shipped 37 (day -6 to 30, as in data/scenarios.json)', guesserSanity: true, calibSanity: true });
  return g.summary + '\n\n' + b.summary + '\n';
}

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && process.argv[1].endsWith('generate.mjs')) {
  const mode = process.argv[2];
  if (mode === 'ship') {
    const out = shipJson(shippedPool());
    mkdirSync(join(here, '..', 'data'), { recursive: true });
    writeFileSync(join(here, '..', 'data', 'scenarios.json'), out);
    console.log(`wrote data/scenarios.json (${shippedPool().length} scenarios, day -6 to 30) sha256 ${sha256(out)}`);
  } else if (mode === 'gate') {
    const text = gateReportText();
    mkdirSync(join(here, 'reports'), { recursive: true });
    writeFileSync(join(here, 'reports', 'gate-report.txt'), text);
    console.log(text);
  } else {
    console.log('usage: node engine/generate.mjs ship | gate');
    process.exit(2);
  }
}
