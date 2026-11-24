// Scorer (PRD 5.3): total 100 = call points (best 70, others at most 35) + catch points (30). Pure arithmetic only:
// no transcendental functions, so this file can run in the browser and give identical results everywhere.
// Constants are PROPOSED (spec/feel-table.md, D12). callBest, otherCap, catchMax, catchMiss are TUNED-TO-BARS.
export const K = {
  pAlt: 0.4, // default prior probability of a real effect (a scenario supplies its own winRate)
  tau: 4, // sd of the real effect when there is one (percent)
  horizonWeeks: 26, // each week of delay forfeits 1/26 of the benefit
  fWait: 0.4, // fixed cost of extending a test, lift-equivalent percent (the displayed extendCost is fWait x valuePerPct)
  shapeK: 2, // non-best call: otherCap * ((EV - worst EV) / (best EV - worst EV)) ^ shapeK
  callBest: 70,
  otherCap: 35,
  catchMax: 30,
  catchMiss: 15,
};
export const TRAPS = ['peeking', 'under', 'srm', 'novelty']; // plus the exclusive option 'clean'

// Call points for the three verdicts from their expected values, in the order [ship, kill, wait].
export function callPoints(vals) {
  const best = Math.max(...vals);
  const worst = Math.min(...vals);
  return vals.map((v) => (v === best ? K.callBest : Math.round(K.otherCap * ((v - worst) / (best - worst)) ** K.shapeK)));
}

// Catch points. truth: trap ids present (empty array = clean). picks: 1 or 2 ids from TRAPS, or ['clean'] alone.
// Empty truth: only ['clean'] scores (catchMax). Non-empty truth: clean scores 0, otherwise
// max(0, catchMax * hits / |truth| - catchMiss * misses). Invalid pick sets (none, over 2, duplicates, clean mixed) throw.
export function catchScore(truth, picks) {
  const ok = picks.length >= 1 && picks.length <= 2 && new Set(picks).size === picks.length && picks.every((p) => p === 'clean' || TRAPS.includes(p));
  if (!ok || (picks.includes('clean') && picks.length > 1)) throw new Error('invalid pick set: ' + JSON.stringify(picks));
  if (truth.length === 0) return picks[0] === 'clean' ? K.catchMax : 0;
  if (picks[0] === 'clean') return 0;
  const hits = picks.filter((p) => truth.includes(p)).length;
  const misses = picks.length - hits;
  return Math.max(0, (K.catchMax * hits) / truth.length - K.catchMiss * misses);
}

// Every legal pick set: clean, 4 singles, 6 pairs (11 in all).
export function allPicks() {
  const o = [['clean'], ...TRAPS.map((t) => [t])];
  for (let i = 0; i < TRAPS.length; i++) for (let j = i + 1; j < TRAPS.length; j++) o.push([TRAPS[i], TRAPS[j]]);
  return o;
}

// Total for one play. call: 'ship' | 'wait' | 'kill'. points: scenario.points. picks as in catchScore.
export function totalScore(points, call, truth, picks) {
  if (!(call in points)) throw new Error('invalid call: ' + call);
  const callPts = points[call];
  const catchPts = catchScore(truth, picks);
  return { call: callPts, catch: catchPts, total: callPts + catchPts };
}
