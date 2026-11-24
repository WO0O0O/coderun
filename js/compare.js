// "You vs other players" (PRD 5.5): an ESTIMATE from one fixed population of simulated player types. Exact arithmetic, no random numbers.
// Weights and per-type rules are identical to POP in spec/pool-check.mjs and are never tuned after a result is seen.
// There are no real players yet; the screen says so. Ties are reported as ties, never folded into "beat".
import { catchScore, TRAPS } from '../engine/score.mjs';

const SINGLES5 = [['clean'], ...TRAPS.map((t) => [t])];
const CALLS = ['ship', 'kill', 'wait'];
const sorted = (a) => [...a].sort().join('+');

export const POPULATION = [
  { id: 'random', n: 'Random guessers', w: 0.2, call: { uniform: true }, catch: { picks: SINGLES5.map((p) => [p, 0.2]) } },
  { id: 'wait', n: 'Always WAIT', w: 0.15, call: { fixed: 'wait' }, catch: { picks: [[['peeking', 'under'], 1]] } },
  { id: 'ship', n: 'Always SHIP', w: 0.15, call: { fixed: 'ship' }, catch: { picks: [[['clean'], 1]] } },
  { id: 'kill', n: 'Always KILL', w: 0.1, call: { fixed: 'kill' }, catch: { picks: SINGLES5.map((p) => [p, 0.2]) } },
  { id: 'casual', n: 'Casual, some hints', w: 0.15, call: { best: 0.5 }, catch: { exact: 0.3 } },
  { id: 'careful', n: 'Careful readers', w: 0.25, call: { best: 0.8 }, catch: { exact: 0.55 } },
];

const callProbs = (b, best) => {
  if (b.uniform) return CALLS.map(() => 1 / 3);
  if (b.fixed) return CALLS.map((c) => (c === b.fixed ? 1 : 0));
  return CALLS.map((c) => (c === best ? b.best : (1 - b.best) / 2));
};
const exactPick = (truth) => (truth.length ? truth : ['clean']);
function catchDist(b, truth) {
  const d = new Map();
  const add = (s, p) => d.set(s, (d.get(s) || 0) + p);
  if (b.picks) b.picks.forEach(([pk, pr]) => add(catchScore(truth, pk), pr));
  else {
    const ex = exactPick(truth);
    add(catchScore(truth, ex), b.exact);
    const others = SINGLES5.filter((p) => sorted(p) !== sorted(ex));
    others.forEach((p) => add(catchScore(truth, p), (1 - b.exact) / others.length));
  }
  return d;
}
// Distribution of the total score (0..100) for one type on one scenario (call points per option, catch points from the truth set).
function typeDist(t, sc) {
  const out = new Map();
  const cp = callProbs(t.call, sc.best);
  const cd = catchDist(t.catch, sc.traps);
  CALLS.forEach((c, i) => cd.forEach((pk, sk) => {
    const s = sc.points[c] + sk;
    out.set(s, (out.get(s) || 0) + cp[i] * pk);
  }));
  return out;
}
const meanOf = (d) => [...d].reduce((a, [s, p]) => a + s * p, 0);

const BUCKETS = [[0, 19], [20, 39], [40, 59], [60, 79], [80, 100]];
// "Top N" and "Bottom N" round UP, so the figure is never better than the model says (never inflated).
const up = (x) => Math.max(1, Math.ceil(x * 100 - 1e-9));
const near = (x) => Math.round(x * 100);

export function buildComparison(sc, total) {
  const dist = new Map();
  const per = POPULATION.map((t) => ({ t, d: typeDist(t, sc) }));
  per.forEach(({ t, d }) => d.forEach((p, s) => dist.set(s, (dist.get(s) || 0) + t.w * p)));
  let below = 0;
  let tie = 0;
  dist.forEach((p, s) => { if (s < total) below += p; else if (s === total) tie += p; });
  const above = Math.max(0, 1 - below - tie);
  const topN = up(above + tie);
  const botN = up(below + tie);
  const head = topN <= 50 ? 'Top ' + topN + '%' : botN <= 50 ? 'Bottom ' + botN + '%' : 'Middle of the pack';
  const sentence = (total === 100 ? 'A perfect score. ' : '') + near(tie) + '% of players scored the same as you, ' + near(above) + '% scored higher, ' + near(below) + '% lower.';
  const buckets = BUCKETS.map(([lo, hi]) => {
    let share = 0;
    dist.forEach((p, s) => { if (s >= lo && s <= hi) share += p; });
    return { lo, hi, share, pct: near(share), mine: total >= lo && total <= hi };
  });
  const lines = ['random', 'wait', 'careful'].map((id) => {
    const e = per.find((x) => x.t.id === id);
    const m = Math.round(meanOf(e.d));
    return { n: e.t.n, mean: m, verb: total > m ? 'beat' : total === m ? 'matched' : 'trailed' };
  });
  return { head, sentence, below, tie, above, buckets, lines, weights: POPULATION.map((t) => ({ n: t.n, pct: near(t.w) })), dist, topN, botN };
}
