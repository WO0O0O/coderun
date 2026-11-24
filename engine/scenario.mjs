// Scenario model: simulate a daily experiment from a design (engine/traps.mjs), then turn it into the record the UI shows.
// Everything on screen is derived from the simulated daily counts, so no number is hidden or false (PRD 5.1).
// Offline only (uses Math.log, Math.cos via the PRNG and erfc). The browser reads finished numbers (D7).
import { K } from './score.mjs';
import { twoProp, splitP } from './stats.mjs';
import { INJECTORS, TRUTH } from './traps.mjs';

export const GEN_VERSION = 'g2';
const r2 = (x) => Math.round(x * 100) / 100;
const sig3 = (x) => Number(x.toPrecision(3));

// Fictional contexts only (PRD 6, C11): no real company, product or person. M2 ships this small bank; M4 grows it to 40 or more.
export const CONTEXTS = [
  { text: 'Checkout page: moved the coupon box below the order summary', metric: 'purchase conversion', pA: [0.04, 0.12] },
  { text: 'Sign-up form: cut the fields from six to four', metric: 'sign-up completion', pA: [0.08, 0.25] },
  { text: 'Pricing page: put the annual plan first', metric: 'trial start rate', pA: [0.03, 0.08] },
  { text: 'Product page: larger photos above the fold', metric: 'add-to-basket rate', pA: [0.05, 0.14] },
  { text: 'Onboarding: replaced the video tour with a checklist', metric: 'activation within 7 days', pA: [0.2, 0.4] },
  { text: 'Weekly email: shorter subject line', metric: 'click rate', pA: [0.02, 0.06] },
  { text: 'Search box: show recent searches on focus', metric: 'search-to-click rate', pA: [0.15, 0.35] },
  { text: 'Landing page: one button instead of two', metric: 'lead form start rate', pA: [0.05, 0.15] },
  { text: 'Cart: free-shipping progress bar', metric: 'checkout start rate', pA: [0.08, 0.2] },
  { text: 'Settings: moved the upgrade link into the sidebar', metric: 'upgrade click rate', pA: [0.01, 0.04] },
  { text: 'Mobile menu: bottom tab bar instead of a hamburger', metric: 'second-page view rate', pA: [0.2, 0.45] },
  { text: 'Receipt page: referral prompt after purchase', metric: 'referral share rate', pA: [0.02, 0.07] },
];
const VALUES = [20000, 30000, 40000, 50000, 60000, 80000]; // dollars per year per 1 percent relative lift (extendCost = 0.4 x this, whole dollars)

// Simulate one scenario record from an archetype and seed stream. Returns null when the draw is degenerate.
export function simulate(arch, target, R) {
  const d = INJECTORS[arch](target, R);
  const ctx = R.pick(CONTEXTS);
  const pA = R.uniform(ctx.pA[0], ctx.pA[1]);
  const V = R.pick(VALUES);
  // Traffic from the target standard error: n per arm over the window so that the SE of the lift is sWindow percent.
  const liftRep = d.lift(Math.max(1, d.daysRun - 3));
  const pBrep = pA * (1 + liftRep / 100);
  const nWin = (pA * (1 - pA) + pBrep * (1 - pBrep)) / ((d.sWindow * pA) / 100) ** 2;
  const perDay = (2 * nWin) / d.windowDays;
  const days = [];
  let nA = 0, cA = 0, nB = 0, cB = 0;
  const daily = [];
  for (let day = 1; day <= d.daysRun; day++) {
    const total = Math.max(200, Math.round(perDay * (1 + 0.1 * R.normal())));
    const dB = R.binomial(total, d.shareB);
    const dA = total - dB;
    const rB = Math.max(1e-6, pA * (1 + d.lift(day) / 100));
    const kA = R.binomial(dA, pA);
    const kB = R.binomial(dB, Math.min(0.99, rB));
    days.push({ nA: dA, cA: kA, nB: dB, cB: kB });
    nA += dA; cA += kA; nB += dB; cB += kB;
    const st = twoProp(nA, cA, nB, cB);
    if (!st || !(nA > 0) || !(nB > 0)) return null;
    daily.push([r2(st.lift), r2(st.hw), sig3(st.p)]);
  }
  const all = twoProp(nA, cA, nB, cB);
  if (!all) return null;
  const w = Math.min(7, d.daysRun);
  const tail = days.slice(-w).reduce((a, x) => ({ nA: a.nA + x.nA, cA: a.cA + x.cA, nB: a.nB + x.nB, cB: a.cB + x.cB }), { nA: 0, cA: 0, nB: 0, cB: 0 });
  const t7 = twoProp(tail.nA, tail.cA, tail.nB, tail.cB);
  if (!t7) return null;
  const sp = splitP(nA, nB);
  const rolloutCost = Math.max(1000, Math.round((d.cShip * V) / 1000) * 1000);
  const sc = {
    day: 0,
    archetype: arch,
    context: ctx.text,
    metric: ctx.metric,
    valuePerPct: V,
    rolloutCost,
    extendCost: Math.round(K.fWait * V),
    extendDays: d.extendDays,
    winRate: d.winRate,
    arms: [{ n: nA, conv: cA }, { n: nB, conv: cB }],
    plannedDays: d.plannedDays,
    daysRun: d.daysRun,
    daily,
    last7: { lift: r2(t7.lift), se: r2(t7.se) },
    split: { a: Math.round((1000 * nA) / (nA + nB)) / 10, b: Math.round((1000 * nB) / (nA + nB)) / 10, chiP: sig3(sp.p) },
    readout: { rateA: Math.round(all.rA * 10000) / 100, rateB: Math.round(all.rB * 10000) / 100, lift: r2(all.lift), lo: r2(all.lift - all.hw), hi: r2(all.lift + all.hw), p: sig3(all.p) },
    best: '',
    points: { ship: 0, wait: 0, kill: 0 },
    reason: [],
    traps: [...TRUTH[arch]],
    hindsight: { trueLift: r2(d.trueLift) },
    seed: 0,
    genVersion: GEN_VERSION,
  };
  return sc;
}

// Three reason lines, written after the solver has run (answers are spoiler text for after the call is locked).
export function reasonLines(sc, sol) {
  const V = sc.valuePerPct;
  const usd = (u) => {
    const v = Math.round((u * V) / 100) * 100;
    return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US');
  };
  const ro = sc.readout;
  const l1 = `The readout: lift ${ro.lift}% (95% interval ${ro.lo}% to ${ro.hi}%), p ${ro.p}, day ${sc.daysRun} of ${sc.plannedDays}.`;
  const l2 = `Expected value a year: SHIP ${usd(sol.ev.ship)}, WAIT ${usd(sol.ev.wait)}, KILL $0. ${sol.best.toUpperCase()} is best by ${usd(sol.margin)}.`;
  // Line 3 depends on the archetype AND the verdict, and always names the verdict (Droideka M2 finding 5).
  const V3 = sol.best.toUpperCase();
  const early = `only day ${sc.daysRun} of ${sc.plannedDays}`;
  const l3 = {
    'Clean/ship': `No trap: the test ran its planned length with a healthy split, and the interval clears the rollout cost, so ${V3} has the highest expected value.`,
    'Clean/kill': `No trap: the test ran its planned length with a healthy split, and the lift does not clear the rollout cost, so ${V3} has the highest expected value.`,
    'Clean/wait': `No trap: the test ran its planned length with a healthy split, but more data is worth its price here, so ${V3} has the highest expected value.`,
    'Peeking/wait': `Peeking: ${early}, so p below 0.05 now is early evidence; the planned sample would narrow the interval, so ${V3} has the highest expected value.`,
    'Peeking/ship': `Peeking: ${early}, so p below 0.05 is early evidence, but the lift is large against a cheap rollout, so ${V3} still has the highest expected value.`,
    'Peeking/kill': `Peeking: ${early}, so p below 0.05 is early evidence; the win rate is low and the rollout costly, so ${V3} has the highest expected value.`,
    'Underpowered/wait': `Underpowered: ${early}; the interval is wide enough to hold a big win and no effect at all, so ${V3} has the highest expected value.`,
    'Underpowered/ship': `Underpowered: ${early}; the interval is wide, but the idea is likely real and the rollout cheap, so ${V3} has the highest expected value.`,
    'Underpowered/kill': `Underpowered: ${early}; the interval is wide, the idea unlikely and waiting costly, so ${V3} has the highest expected value.`,
    'SRM/wait': `Split mismatch: the split is ${sc.split.a}% / ${sc.split.b}% (p ${sc.split.chiP}); assignment is broken, so the lift cannot be trusted; fix it and rerun, so ${V3} has the highest expected value.`,
    'SRM/kill': `Split mismatch: the split is ${sc.split.a}% / ${sc.split.b}% (p ${sc.split.chiP}); the lift cannot be trusted and a rerun is not worth its cost, so ${V3} has the highest expected value.`,
    'SRM/ship': `Split mismatch: the split is ${sc.split.a}% / ${sc.split.b}% (p ${sc.split.chiP}); the lift cannot be trusted, yet ${V3} has the highest expected value on the prior.`,
    'Novelty/kill': `Novelty: pooled lift ${ro.lift}% but the last 7 days show ${sc.last7.lift}%; the effect fades and the settled lift does not clear the rollout cost, so ${V3} has the highest expected value.`,
    'Novelty/ship': `Novelty: pooled lift ${ro.lift}% but the last 7 days show ${sc.last7.lift}%; the effect fades, yet the settled lift still clears the rollout cost, so ${V3} has the highest expected value.`,
    'Novelty/wait': `Novelty: pooled lift ${ro.lift}% but the last 7 days show ${sc.last7.lift}%; the effect fades and the settled window is still uncertain, so ${V3} has the highest expected value.`,
  }[`${sc.archetype}/${sol.best}`];
  return [l1, l2, l3];
}

const isInt = Number.isInteger;
// Validation of every field on load (PRD 6). Returns a list of problems; empty means valid.
export function validateRecord(sc) {
  const bad = [];
  const need = (c, m) => { if (!c) bad.push(m); };
  need(isInt(sc.day) && sc.day >= -6 && sc.day <= 67, 'day');
  need(['Clean', 'Peeking', 'Underpowered', 'SRM', 'Novelty'].includes(sc.archetype), 'archetype');
  need(typeof sc.context === 'string' && sc.context.length > 0 && typeof sc.metric === 'string', 'context or metric');
  need(isInt(sc.valuePerPct) && sc.valuePerPct > 0, 'valuePerPct');
  need(isInt(sc.rolloutCost) && sc.rolloutCost > 0, 'rolloutCost');
  need(sc.extendCost === Math.round(K.fWait * sc.valuePerPct), 'extendCost must equal fWait x valuePerPct');
  need(isInt(sc.extendDays) && sc.extendDays >= 7, 'extendDays');
  need(sc.winRate > 0 && sc.winRate < 1, 'winRate');
  need(Array.isArray(sc.arms) && sc.arms.length === 2 && sc.arms.every((a) => isInt(a.n) && isInt(a.conv) && a.conv >= 0 && a.conv <= a.n), 'arms');
  need(isInt(sc.plannedDays) && isInt(sc.daysRun) && sc.daysRun >= 3 && sc.daysRun <= sc.plannedDays, 'days');
  need(sc.daysRun < sc.plannedDays ? sc.extendDays === sc.plannedDays - sc.daysRun : true, 'extendDays must equal plannedDays - daysRun when cut short');
  need(Array.isArray(sc.daily) && sc.daily.length === sc.daysRun && sc.daily.every((x) => x.length === 3 && x.every(Number.isFinite)), 'daily');
  need(sc.last7 && Number.isFinite(sc.last7.lift) && sc.last7.se > 0, 'last7');
  need(sc.split && Number.isFinite(sc.split.chiP), 'split');
  need(['ship', 'wait', 'kill'].includes(sc.best), 'best');
  need(sc.points && ['ship', 'wait', 'kill'].every((k) => isInt(sc.points[k]) && sc.points[k] >= 0 && sc.points[k] <= K.callBest), 'points');
  need(sc.points && sc.points[sc.best] === K.callBest, 'best call must hold callBest points');
  need(Array.isArray(sc.reason) && sc.reason.length === 3, 'reason');
  need(Array.isArray(sc.traps) && sc.traps.length <= 2, 'traps');
  need(sc.hindsight && Number.isFinite(sc.hindsight.trueLift), 'hindsight');
  // seed and genVersion are generator-side only (not shipped); when present they must be well formed.
  need(!('seed' in sc) || isInt(sc.seed), 'seed');
  need(!('genVersion' in sc) || typeof sc.genVersion === 'string', 'genVersion');
  return bad;
}
