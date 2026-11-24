// Reference solver and scorer input (PRD 5.3, 6.1). Expected value of SHIP, KILL, WAIT from the DISPLAYED numbers only,
// under a spike-and-slab prior. The written model is engine/MODEL.md. Units: lift-equivalent percent (1 = a 1 percent
// relative lift of the primary metric); dollars on screen are units x valuePerPct.
// This file is the shipped solver. The independent second solver is engine/solve2.mjs (written from MODEL.md only).
import { K, callPoints } from './score.mjs';
import { twoProp, splitP } from './stats.mjs';

export { K, callPoints };

// Rules for which evidence the model may use (MODEL.md section 3). Fixed constants, not tuned per scenario.
export const RULES = { srmP: 0.001, noveltySigP: 0.05, noveltyFrac: 1 / 3, noveltyWindowDays: 7 };

const SQ2PI = Math.sqrt(2 * Math.PI);
const phi = (z) => Math.exp(-0.5 * z * z) / SQ2PI;
const npdf = (x, m, v) => phi((x - m) / Math.sqrt(v)) / Math.sqrt(v);

// Spike-and-slab posterior: null with prob 1-P, else effect ~ N(ma, va). x === null means no usable data (prior only).
export function posterior(x, s, pAlt) {
  const { tau } = K;
  if (x === null) return { P: pAlt, ma: 0, va: tau * tau, mean: 0 };
  const va = 1 / (1 / (tau * tau) + 1 / (s * s));
  const ma = va * (x / (s * s));
  const l0 = npdf(x, 0, s * s);
  const l1 = npdf(x, 0, s * s + tau * tau);
  const P = (pAlt * l1) / (pAlt * l1 + (1 - pAlt) * l0);
  return { P, ma, va, mean: P * ma };
}

// extraVar: variance of the estimate from the extra data alone (percent^2). weeks: delay. cShip: rollout cost in units.
// corrupt: the current data is untrusted (split mismatch): SHIP and the start of WAIT use the prior only.
export function evs({ x, s, extraVar, weeks, corrupt, cShip, pAlt = K.pAlt, fWait = K.fWait }) {
  const cur = corrupt ? posterior(null, 0, pAlt) : posterior(x, s, pAlt);
  const ship = cur.mean - cShip;
  const kill = 0;
  let acc = 0;
  let wsum = 0;
  const lo = -60;
  const hi = 60;
  const n = 4000;
  const h = (hi - lo) / n;
  for (let i = 0; i <= n; i++) {
    const y = lo + i * h;
    const dens = (1 - cur.P) * npdf(y, 0, extraVar) + cur.P * npdf(y, cur.ma, cur.va + extraVar);
    let post;
    if (corrupt) post = posterior(y, Math.sqrt(extraVar), pAlt);
    else {
      const pc = 1 / (1 / (s * s) + 1 / extraVar);
      post = posterior(pc * (x / (s * s) + y / extraVar), Math.sqrt(pc), pAlt);
    }
    acc += dens * Math.max(post.mean - cShip, 0) * h;
    wsum += dens * h;
  }
  const wait = (acc / wsum) * (1 - weeks / K.horizonWeeks) - fWait;
  return { ship, kill, wait };
}

// Evidence rules applied to a scenario record (MODEL.md section 3). Uses only fields the player sees.
export function evidence(sc) {
  const [A, B] = sc.arms;
  const r = twoProp(A.n, A.conv, B.n, B.conv);
  const sp = splitP(A.n, B.n).p;
  const cShip = sc.rolloutCost / sc.valuePerPct;
  const fWait = sc.extendCost / sc.valuePerPct;
  const weeks = sc.extendDays / 7;
  let x = r.lift;
  let s = r.se;
  let windowDays = sc.daysRun;
  let corrupt = false;
  if (sp < RULES.srmP) corrupt = true;
  else if (r.p < RULES.noveltySigP && r.lift > 0 && sc.last7.lift < r.lift * RULES.noveltyFrac) {
    x = sc.last7.lift;
    s = sc.last7.se;
    windowDays = Math.min(RULES.noveltyWindowDays, sc.daysRun);
  }
  const extraVar = (s * s * windowDays) / sc.extendDays;
  return { x, s, extraVar, weeks, corrupt, cShip, pAlt: sc.winRate, fWait, splitP: sp, pooled: r };
}

// Solve one scenario: EVs, best call, margin over the second best, call points per verdict.
export function solve(sc) {
  const ev = evidence(sc);
  const e = evs(ev);
  const vals = [e.ship, e.kill, e.wait]; // order of callPoints
  const names = ['ship', 'kill', 'wait'];
  const bestVal = Math.max(...vals);
  const sorted = [...vals].sort((a, b) => b - a);
  const pts = callPoints(vals);
  return {
    ev: { ship: e.ship, kill: e.kill, wait: e.wait },
    best: names[vals.indexOf(bestVal)],
    margin: sorted[0] - sorted[1],
    points: { ship: pts[0], kill: pts[1], wait: pts[2] },
    evidence: ev,
  };
}

// The worked cases of spec/feel-table.md (same numbers; drift test compares the printed table).
export const CASES = [
  { id: 'Clean win', note: 'full test, clear lift', x: 7, s: 1.8, extraVar: 3.24, weeks: 2, cShip: 0.5 },
  { id: 'Clean flat', note: 'full test, nothing there', x: 0.3, s: 1.8, extraVar: 3.24, weeks: 2, cShip: 0.5 },
  { id: 'Clean loss', note: 'full test, variant hurts', x: -6, s: 2, extraVar: 4, weeks: 2, cShip: 0.5 },
  { id: 'Peeked', note: 'day 4 of 14, p<0.05 early, costly rollout', x: 9, s: 5, extraVar: 10, weeks: 1.4, cShip: 2 },
  { id: 'Underpowered', note: 'day 7, far too little data, promising idea', x: 12, s: 8, extraVar: 12, weeks: 3, cShip: 1.5, pAlt: 0.6 },
  { id: 'SRM', note: 'split 52.4/47.6, data invalid', x: 5, s: 1.5, corrupt: true, extraVar: 1.5, weeks: 3, cShip: 1, pAlt: 0.7 },
  { id: 'Novelty', note: 'pooled +4, last week +0.8', x: 0.8, s: 2.2, extraVar: 4.84, weeks: 2, cShip: 1 },
  { id: 'Close call win', note: 'full test, modest lift', x: 3.5, s: 1.5, extraVar: 2.25, weeks: 2, cShip: 0.5 },
];

// Print the feel-table call-points table exactly as spec/feel-table.mjs prints it (drift test compares the text).
export function feelTableText() {
  const rows = CASES.map((c) => {
    const e = evs(c);
    const vals = [e.ship, e.kill, e.wait];
    const best = Math.max(...vals);
    const sc = callPoints(vals);
    const sorted = [...vals].sort((a, b) => b - a);
    return { ...c, e, sc, margin: sorted[0] - sorted[1], bestName: ['SHIP', 'KILL', 'WAIT'][vals.indexOf(best)] };
  });
  const out = ['| Case | Readout | EV ship | EV kill | EV wait | Best | Margin | SHIP pts | KILL pts | WAIT pts |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    out.push(`| ${r.id} | ${r.note} | ${r.e.ship.toFixed(2)} | ${r.e.kill.toFixed(2)} | ${r.e.wait.toFixed(2)} | ${r.bestName} | ${r.margin.toFixed(2)} | ${r.sc[0]} | ${r.sc[1]} | ${r.sc[2]} |`);
  }
  ['SHIP', 'KILL', 'WAIT'].forEach((nm, i) => {
    out.push(`always ${nm}: call-point mean ${(rows.reduce((a, r) => a + r.sc[i], 0) / rows.length).toFixed(0)} of ${K.callBest}`);
  });
  return out.join('\n');
}
