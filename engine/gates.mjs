// GATE and SANITY measurement on a generated pool (PRD 13). Bars: engine/bars.mjs. Exact over the pool, no sampling.
// Replaces the hand-sampler of spec/pool-check.mjs for the real GATE. The simulated player population is an ASSUMPTION
// (identical to spec/feel-table.md and PRD 5.5), not data.
// measure(pool, opts): opts.label names the pool in the report; opts.guesser adds G-h and S-d (needs cycles of 20, scratch pool only);
// opts.calib adds G-i (needs a large pool).
import { BARS } from './bars.mjs';
import { K, TRAPS, catchScore, allPicks } from './score.mjs';
import { solve, evidence, posterior } from './solve.mjs';
import { splitP, twoProp } from './stats.mjs';
import { signatureSet, exclusivityViolations, agreementIssues } from './signatures.mjs';

const CALLS = ['ship', 'kill', 'wait'];
const SINGLES5 = [['clean'], ...TRAPS.map((t) => [t])];
const PAIRS = allPicks().filter((p) => p.length === 2);
const key = (a) => [...a].sort().join('+');
const exactPick = (truth) => (truth.length ? truth : ['clean']);

const POP = [
  { n: 'Random guessers', w: 0.2, call: { uniform: true }, catch: { picks: SINGLES5.map((p) => [p, 0.2]) } },
  { n: 'Always WAIT', w: 0.15, call: { fixed: 'wait' }, catch: { picks: [[['peeking', 'under'], 1]] } },
  { n: 'Always SHIP', w: 0.15, call: { fixed: 'ship' }, catch: { picks: [[['clean'], 1]] } },
  { n: 'Always KILL', w: 0.1, call: { fixed: 'kill' }, catch: { picks: SINGLES5.map((p) => [p, 0.2]) } },
  { n: 'Casual, some hints', w: 0.15, call: { best: 0.5 }, catch: { exact: 0.3 } },
  { n: 'Careful readers', w: 0.25, call: { best: 0.8 }, catch: { exact: 0.55 } },
];
function callProbs(b, best) {
  if (b.uniform) return [1 / 3, 1 / 3, 1 / 3];
  if (b.fixed) return CALLS.map((c) => (c === b.fixed ? 1 : 0));
  return CALLS.map((c) => (c === best ? b.best : (1 - b.best) / 2));
}
function catchDist(b, truth) {
  const d = new Map();
  const add = (s, p) => d.set(s, (d.get(s) || 0) + p);
  if (b.picks) b.picks.forEach(([pk, pr]) => add(catchScore(truth, pk), pr));
  else {
    const ex = exactPick(truth);
    add(catchScore(truth, ex), b.exact);
    const others = SINGLES5.filter((p) => key(p) !== key(ex));
    others.forEach((p) => add(catchScore(truth, p), (1 - b.exact) / others.length));
  }
  return d;
}
function totalDist(sc) {
  const out = new Map();
  for (const t of POP) {
    const cp = callProbs(t.call, sc.best);
    const cd = catchDist(t.catch, sc.traps);
    cp.forEach((pc, i) => cd.forEach((pk, sk) => {
      const s = sc.points[CALLS[i]] + sk;
      out.set(s, (out.get(s) || 0) + t.w * pc * pk);
    }));
  }
  return out;
}

// ---- G-h: trap-spotting guesser. Held-out accuracy (percent) of a majority-class classifier on one feature. ----
const num = (get) => ({ get, cont: true });
const cat = (get) => ({ get, cont: false });
const SCHEDULE = {
  'plannedDays': cat((sc) => sc.plannedDays),
  'daysRun': cat((sc) => sc.daysRun),
  'daysRun/plannedDays (tenths)': cat((sc) => Math.round((10 * sc.daysRun) / sc.plannedDays)),
  'extendDays': cat((sc) => sc.extendDays),
  'pair (daysRun, plannedDays)': cat((sc) => sc.daysRun + '/' + sc.plannedDays),
};
const SETUP = {
  'winRate': num((sc) => sc.winRate),
  'rollout cost (units)': num((sc) => sc.rolloutCost / sc.valuePerPct),
  'valuePerPct': cat((sc) => sc.valuePerPct),
};
// Evidence features: legitimate clues (the readout is the puzzle). Reported only.
const EVIDENCE = {
  'p below 0.05 (readout)': cat((sc) => sc.readout.p < BARS.peekP),
  'split off by 2 points or more': cat((sc) => Math.abs(sc.split.a - 50) >= 2),
  'visitors (6 bins)': num((sc) => sc.arms[0].n + sc.arms[1].n),
  'lift (6 bins)': num((sc) => sc.readout.lift),
};
const ARCHS = ['Clean', 'Peeking', 'Underpowered', 'SRM', 'Novelty'];

function heldOut(items, feat, labelOf, per) {
  const accs = [];
  for (const f of [0, 1]) {
    const tr = items.filter((x) => x.cyc % 2 === f);
    const te = items.filter((x) => x.cyc % 2 !== f);
    if (!tr.length || !te.length) continue;
    let k = (sc) => String(feat.get(sc));
    if (feat.cont) {
      const vs = tr.map((x) => feat.get(x.sc)).sort((a, b) => a - b);
      const cuts = [1, 2, 3, 4, 5].map((i) => vs[Math.floor((i * vs.length) / 6)]);
      k = (sc) => String(cuts.filter((c) => feat.get(sc) >= c).length);
    }
    const tally = new Map();
    const global = new Map();
    for (const x of tr) {
      const kk = k(x.sc);
      const l = labelOf(x.sc);
      if (!tally.has(kk)) tally.set(kk, new Map());
      tally.get(kk).set(l, (tally.get(kk).get(l) || 0) + 1);
      global.set(l, (global.get(l) || 0) + 1);
    }
    const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
    const fallback = top(global);
    let hit = 0;
    for (const x of te) {
      const m = tally.get(k(x.sc));
      const ok = (m ? top(m) : fallback) === labelOf(x.sc);
      if (ok) hit++;
      if (per) { const c = per.get(labelOf(x.sc)) || [0, 0]; c[0] += ok ? 1 : 0; c[1]++; per.set(labelOf(x.sc), c); }
    }
    accs.push((100 * hit) / te.length);
  }
  return accs.reduce((a, b) => a + b, 0) / accs.length;
}

export function measure(pool, opts = {}) {
  const n = pool.length;
  const lines = [];
  const gates = {};
  const gate = (name, pass, detail) => { gates[name] = { pass, detail }; lines.push(`${pass ? 'PASS' : 'FAIL'}  ${name}: ${detail}`); };
  const soft = (name, pass, detail) => lines.push(`SANITY ${name}: ${pass ? 'met' : 'NOT met'} - ${detail}`);
  const label = opts.label || 'scratch pool';
  lines.push(`=== ${label}: ${n} scenarios, node ${process.version}, generator g2 ===`);

  // Re-solve every scenario from its displayed numbers.
  const sols = pool.map((sc) => solve(sc));
  const bestOk = pool.every((sc, i) => sols[i].best === sc.best && CALLS.every((c) => sols[i].points[c] === sc.points[c]));
  const minMargin = Math.min(...sols.map((s) => s.margin));
  const share = CALLS.map((c) => (100 * pool.filter((sc) => sc.best === c).length) / n);
  lines.push('Note: G-solver, G-a, G-b, G-g, G-j, SRM, Peeking, Novelty and clean-signature hold by generator construction (it rejects on the same conditions, G-j through agreementIssues); they re-check the records, they are not independent evidence. For G-j the evidence is the generator rejection count printed in its line. G-c to G-f depend on the mix; G-h and G-i are measurements the generator does not filter on.');
  const rejSum = (r) => Object.values(pool.rej || {}).reduce((a, x) => a + (x[r] || 0), 0);
  const drawn = pool.tries ? Object.values(pool.tries).reduce((a, v) => a + v.tries, 0) : 0;

  lines.push(`Best-verdict share percent: SHIP ${share[0].toFixed(1)}, KILL ${share[1].toFixed(1)}, WAIT ${share[2].toFixed(1)}`);
  gate('G-solver best and points equal the shipped fields on every scenario', bestOk, bestOk ? `${n} of ${n}` : 'mismatch');
  gate(`G-a best verdict share ${BARS.mixMin} to ${BARS.mixMax} percent each`, share.every((s) => s >= BARS.mixMin && s <= BARS.mixMax), share.map((s) => s.toFixed(1)).join(' / ') + ' (SHIP / KILL / WAIT)');
  gate(`G-b margin at least ${BARS.marginMin}`, minMargin >= BARS.marginMin, `smallest ${minMargin.toFixed(3)}`);

  // Blind strategies: call strategies x catch strategies (G-c), catch alone (G-d), constants at 100 (G-f).
  const callMean = CALLS.map((c) => pool.reduce((a, sc) => a + sc.points[c], 0) / n);
  const callBlind = { 'always SHIP': callMean[0], 'always KILL': callMean[1], 'always WAIT': callMean[2], 'random call': (callMean[0] + callMean[1] + callMean[2]) / 3 };
  const CATCH_BLIND = {
    'always clean': [[['clean'], 1]],
    'always peeking+underpowered': [[['peeking', 'under'], 1]],
    'random two of the four traps': PAIRS.map((p) => [p, 1 / PAIRS.length]),
    'random single of the five options': SINGLES5.map((p) => [p, 0.2]),
  };
  const cMean = (strat) => pool.reduce((a, sc) => a + strat.reduce((b, [pk, pr]) => b + pr * catchScore(sc.traps, pk), 0), 0) / n;
  let worstTotal = 0;
  let worstCatch = 0;
  lines.push('Blind catch strategies: catch mean, then total with each blind call strategy');
  for (const [name, strat] of Object.entries(CATCH_BLIND)) {
    const cm = cMean(strat);
    worstCatch = Math.max(worstCatch, cm);
    const totals = Object.values(callBlind).map((c) => c + cm);
    worstTotal = Math.max(worstTotal, ...totals);
    lines.push(`  ${name}: catch ${cm.toFixed(1)}; totals ${totals.map((t) => t.toFixed(1)).join(' / ')} (SHIP / KILL / WAIT / random)`);
  }
  gate(`G-c every blind call x blind catch total at most ${BARS.blindTotalMax}`, worstTotal <= BARS.blindTotalMax, `highest ${worstTotal.toFixed(1)}`);
  gate(`G-d every blind catch strategy alone at most ${BARS.blindCatchMax} of 30`, worstCatch <= BARS.blindCatchMax, `highest ${worstCatch.toFixed(1)}`);

  // G-e: exhaustive over all 11 truth sets.
  const truths = [[], ...allPicks().filter((p) => p[0] !== 'clean')];
  let eOk = true;
  for (const t of truths) {
    const sc = allPicks().map((p) => ({ p, v: catchScore(t, p) }));
    const top = sc.filter((x) => x.v === K.catchMax);
    const wrongTwo = sc.filter((x) => x.p.length === 2 && key(x.p) !== key(t) && x.v > BARS.pairHedgeMax);
    if (!(top.length === 1 && key(top[0].p) === key(exactPick(t))) || wrongTwo.length) eOk = false;
  }
  gate(`G-e exact pick set is the unique ${K.catchMax}, no other two-pick above ${BARS.pairHedgeMax}`, eOk, `${truths.length} truth sets`);

  // G-f: all 33 constant strategies (3 constant calls x 11 constant picks) and the random ones, every one printed.
  const picksAll = allPicks();
  const share100 = (callsDist, picksDist) => {
    let h = 0;
    for (const sc of pool) for (const [c, pc] of callsDist) for (const [pk, pp] of picksDist) if (sc.points[c] + catchScore(sc.traps, pk) === 100) h += pc * pp;
    return (100 * h) / n;
  };
  const consts = [];
  for (const c of CALLS) for (const pk of picksAll) consts.push({ name: `always ${c.toUpperCase()} + ${pk.join('+')}`, s: share100([[c, 1]], [[pk, 1]]) });
  consts.sort((a, b) => b.s - a.s || (a.name < b.name ? -1 : 1));
  const worstConst = consts[0].s;
  const randCalls = CALLS.map((c) => [c, 1 / 3]);
  const randPicks = { 'random single': SINGLES5.map((p) => [p, 0.2]), 'random pair': PAIRS.map((p) => [p, 1 / PAIRS.length]) };
  const rands = [];
  for (const [cn, cd] of [...CALLS.map((c) => [`always ${c.toUpperCase()}`, [[c, 1]]]), ['random call', randCalls]]) for (const [pn, pd] of Object.entries(randPicks)) rands.push({ name: `${cn} + ${pn}`, s: share100(cd, pd) });
  for (const pk of picksAll) rands.push({ name: `random call + ${pk.join('+')}`, s: share100(randCalls, [[pk, 1]]) });
  rands.sort((a, b) => b.s - a.s || (a.name < b.name ? -1 : 1));
  const worstRand = rands[0].s;
  lines.push(`G-f table: share of days at a perfect 100, all ${consts.length} constant strategies (percent), then the highest random ones`);
  lines.push('  ' + consts.map((c) => `${c.name} ${c.s.toFixed(1)}`).join('; '));
  lines.push('  random: ' + rands.slice(0, 6).map((c) => `${c.name} ${c.s.toFixed(1)}`).join('; '));
  gate(`G-f no constant strategy at 100 on more than ${BARS.constShareMax} percent of days`, worstConst <= BARS.constShareMax + 1e-9 && worstRand <= BARS.constShareMax + 1e-9, `highest constant ${worstConst.toFixed(1)} percent (${consts[0].name}); highest random ${worstRand.toFixed(1)} percent (${rands[0].name})`);

  // G-g and the per-trap rules.
  const exViol = pool.map((sc) => exclusivityViolations(sc)).filter((v) => v.length);
  gate('G-g trap exclusivity (signatures equal labels; Underpowered has no interim p below 0.05; Peeking shows p below 0.05 at its look and is powered at the planned end)', exViol.length === 0, `${exViol.length} violations${exViol.length ? ': ' + exViol[0].join('; ') : ''}`);
  const srmBad = pool.filter((sc) => {
    const p = splitP(sc.arms[0].n, sc.arms[1].n).p;
    return sc.archetype === 'SRM' ? !(p < BARS.srmP) : !(p > BARS.srmOkP);
  });
  gate(`SRM split p below ${BARS.srmP} iff archetype is Split mismatch (above ${BARS.srmOkP} otherwise)`, srmBad.length === 0, `${srmBad.length} violations`);
  const peek = pool.filter((sc) => sc.archetype === 'Peeking');
  gate('Peeking has an interim day with p below 0.05 before the planned end', peek.every((sc) => sc.daysRun < sc.plannedDays && sc.daily[sc.daily.length - 1][2] < BARS.peekP), `${peek.length} Peeking scenarios`);
  const nov = pool.filter((sc) => sc.archetype === 'Novelty');
  gate('Novelty last-7 lift under a third of the pooled lift', nov.every((sc) => { const r = twoProp(sc.arms[0].n, sc.arms[0].conv, sc.arms[1].n, sc.arms[1].conv); return sc.last7.lift < r.lift * BARS.noveltyFrac; }), `${nov.length} Novelty scenarios`);
  const cleanSig = pool.filter((sc) => sc.traps.length === 0 && signatureSet(sc).length > 0);
  gate('Clean scenarios show no trap signature', cleanSig.length === 0, `${cleanSig.length} violations`);

  // G-j: displayed pooled p and displayed unpooled interval agree.
  const disagree = pool.filter((sc) => agreementIssues(sc).length);
  const evid = pool.tries ? `the generator rejects on it (engine/generate.mjs), so this holds by construction; evidence: it rejected ${rejSum('agree')} of ${drawn} candidates (${((100 * rejSum('agree')) / drawn).toFixed(2)} percent) for a pooled-p versus interval disagreement` : 'holds by construction (the generator rejects on it); rejection counts are not carried on a parsed file';
  gate('G-j displayed p and displayed interval agree on significance at 0.05 (readout and every daily row)', disagree.length === 0, `${disagree.length} scenarios with a disagreement; ${evid}`);

  // G-i: the hidden truth matches the stated prior (hindsight is not biased towards "early significance is real").
  if (opts.guesserSanity || opts.calibSanity) lines.push(`G-h and G-i below are SANITY, not a GATE at n ${n}: the held-out halves have about ${Math.ceil(n / 2)} scenarios, one scenario moves an accuracy cell by several points, and the archetype groups have 5 to 10 members. The bars are the scratch-pool bars, unchanged. Reported as printed; no reseed.`);
  if (opts.calib || opts.calibSanity) {
    const rows = pool.map((sc) => {
      const ev = evidence(sc);
      const post = ev.corrupt ? posterior(null, 0, ev.pAlt) : posterior(ev.x, ev.s, ev.pAlt);
      return { a: sc.archetype, gap: sc.hindsight.trueLift - post.mean, spike: sc.hindsight.trueLift === 0 ? 1 : 0, expSpike: 1 - post.P };
    });
    const avg = (rs, f) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    const all = { gap: avg(rows, (r) => r.gap), sp: 100 * (avg(rows, (r) => r.spike) - avg(rows, (r) => r.expSpike)) };
    const over = [];
    let ok = Math.abs(all.gap) <= BARS.calib.meanGapMax && Math.abs(all.sp) <= BARS.calib.spikeGapMax;
    const per = [];
    for (const a of ARCHS) {
      const rs = rows.filter((r) => r.a === a);
      if (!rs.length) continue;
      const g = avg(rs, (r) => r.gap);
      const sp = 100 * (avg(rs, (r) => r.spike) - avg(rs, (r) => r.expSpike));
      const nullShare = 100 * avg(rs, (r) => r.spike);
      if (Math.abs(g) > BARS.calib.meanGapPerArchMax || Math.abs(sp) > BARS.calib.spikeGapPerArchMax) { ok = false; over.push(a + ' (n ' + rs.length + ')'); }
      per.push(`${a}: gap ${g.toFixed(2)}, true lift exactly 0 in ${nullShare.toFixed(1)}% (model expects ${(nullShare - sp).toFixed(1)}%)`);
    }
    lines.push('Truth versus the solver posterior (hindsight trueLift minus posterior mean, in percent points): ' + per.join('; '));
    (opts.calibSanity ? soft : gate)('G-i hindsight truth matches the stated prior (mean gap and null share, overall and per archetype)', ok, `overall gap ${all.gap.toFixed(3)} (bar ${BARS.calib.meanGapMax}), null-share gap ${all.sp.toFixed(1)} points (bar ${BARS.calib.spikeGapMax}); per-archetype bars (gap ${BARS.calib.meanGapPerArchMax}, null share ${BARS.calib.spikeGapPerArchMax} points): ${over.length ? 'exceeded by ' + over.join(', ') : 'all within'}`);
  }

  // Per-(archetype, best call) feature table: what each group looks like, including the corners the rejection sampling reaches.
  const groups = new Map();
  for (const sc of pool) {
    const g = `${sc.archetype}/${sc.best}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(sc);
  }
  const mm = (xs, d = 1) => `${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(d)} [${Math.min(...xs).toFixed(d)}-${Math.max(...xs).toFixed(d)}]`;
  lines.push('Feature table per archetype/best call: n; plan 14/21/28 %; look day mean [min-max]; look/plan mean; rollout cost units mean [min-max]; winRate mean [min-max]; visitors median; p<0.05 at readout %; true lift exactly 0 %');
  for (const [g, rs] of [...groups.entries()].sort()) {
    const pl = [14, 21, 28].map((P) => Math.round((100 * rs.filter((s) => s.plannedDays === P).length) / rs.length)).join('/');
    const vis = rs.map((s) => s.arms[0].n + s.arms[1].n).sort((a, b) => a - b);
    lines.push(`  ${g.padEnd(20)} n ${String(rs.length).padStart(4)}; plan ${pl}; look ${mm(rs.map((s) => s.daysRun))}; frac ${(rs.reduce((a, s) => a + s.daysRun / s.plannedDays, 0) / rs.length).toFixed(2)}; cost ${mm(rs.map((s) => s.rolloutCost / s.valuePerPct), 2)}; win ${mm(rs.map((s) => s.winRate), 2)}; visitors ${vis[Math.floor(vis.length / 2)]}; p<.05 ${Math.round((100 * rs.filter((s) => s.readout.p < BARS.peekP).length) / rs.length)}; null ${Math.round((100 * rs.filter((s) => s.hindsight.trueLift === 0).length) / rs.length)}`);
  }

  // G-h and S-d: guesser accuracy by single features (needs the scratch pool's cycles of 20).
  if (opts.guesser || opts.guesserSanity) {
    // scratch pool: cycles of 20 (cycle parity). Shipped 37: the halves are the even and odd positions in day order (cyc = position).
    const G = opts.guesserSanity ? soft : gate;
    const items = pool.map((sc, i) => ({ sc, cyc: opts.guesserSanity ? i : Math.floor(i / 20) }));
    const stopped = items.filter((x) => x.sc.archetype === 'Peeking' || x.sc.archetype === 'Underpowered');
    const full = items.filter((x) => ['Clean', 'SRM', 'Novelty'].includes(x.sc.archetype));
    const arch = (sc) => sc.archetype;
    const bestCall = (sc) => sc.best;
    const majority = (its, f) => { const m = {}; its.forEach((x) => { m[f(x.sc)] = (m[f(x.sc)] || 0) + 1; }); return (100 * Math.max(...Object.values(m))) / its.length; };
    lines.push(`Guesser table (held-out accuracy percent of the best single-feature classifier; cycle-parity split, both directions averaged). Floors: majority class archetype ${majority(items, arch).toFixed(1)}, stopped-early ${majority(stopped, arch).toFixed(1)}, full-length ${majority(full, arch).toFixed(1)}, best call ${majority(items, bestCall).toFixed(1)}`);
    lines.push('  feature | archetype | stopped-early (Peeking vs Underpowered) | full-length (Clean, SRM, Novelty) | best call');
    const rowOf = (name, feat) => {
      const r = { name, arch: heldOut(items, feat, arch), stopped: heldOut(stopped, feat, arch), full: heldOut(full, feat, arch), call: heldOut(items, feat, bestCall) };
      lines.push(`  ${name.padEnd(30)} | ${r.arch.toFixed(1)} | ${r.stopped.toFixed(1)} | ${r.full.toFixed(1)} | ${r.call.toFixed(1)}`);
      return r;
    };
    const sch = Object.entries(SCHEDULE).map(([k, f]) => rowOf(k, f));
    const set = Object.entries(SETUP).map(([k, f]) => rowOf(k, f));
    lines.push('  evidence features (clues the readout is allowed to give; reported, not gated):');
    Object.entries(EVIDENCE).forEach(([k, f]) => rowOf(k, f));
    const mx = (rs, f) => Math.max(...rs.map(f));
    const B = BARS.guesser;
    G(`G-h1 schedule features predict the archetype at most ${B.scheduleArchMax} percent`, mx(sch, (r) => r.arch) <= B.scheduleArchMax, `highest ${mx(sch, (r) => r.arch).toFixed(1)}`);
    G(`G-h2 among stopped-early scenarios schedule features at most ${B.stoppedEarlyMax} percent`, mx(sch, (r) => r.stopped) <= B.stoppedEarlyMax, `highest ${mx(sch, (r) => r.stopped).toFixed(1)}`);
    G(`G-h3 among full-length scenarios schedule features at most ${B.fullLengthMax} percent`, mx(sch, (r) => r.full) <= B.fullLengthMax, `highest ${mx(sch, (r) => r.full).toFixed(1)}`);
    G(`G-h4 setup features predict the archetype at most ${B.setupArchMax} percent`, mx(set, (r) => r.arch) <= B.setupArchMax, `highest ${mx(set, (r) => r.arch).toFixed(1)}`);
    const callBest = mx([...sch, ...set], (r) => r.call);
    lines.push(`SANITY S-d best single setup or schedule feature predicts the best call at ${callBest.toFixed(1)} percent (${callBest <= BARS.sanity.callGuessMax ? 'met' : 'NOT met'}, bar ${BARS.sanity.callGuessMax} or less)`);
    if (opts.guesserSanity) {
      // per-archetype view for n 37: how often the best schedule feature names each archetype right when it is held out (hits of tests)
      const bestFeat = sch.reduce((a, b) => (b.arch > a.arch ? b : a));
      const rec = new Map();
      heldOut(items, SCHEDULE[bestFeat.name], arch, rec);
      lines.push(`G-h per archetype (SANITY): held-out hits of the best schedule feature (${bestFeat.name}): ` + ARCHS.filter((a) => rec.has(a)).map((a) => `${a} ${rec.get(a)[0]} of ${rec.get(a)[1]}`).join('; '));
    }
  }

  // SANITY (reported only).
  const per = pool.map((sc) => { const d = totalDist(sc); const v = [...d.values()]; return { top: d.get(100) || 0, maxTie: Math.max(...v), distinct: v.filter((x) => x > 0).length }; });
  const avg = (f) => per.reduce((a, x) => a + f(x), 0) / n;
  const topPct = 100 * avg((x) => x.top);
  const tie = 100 * avg((x) => x.maxTie);
  const distinct = avg((x) => x.distinct);
  lines.push(`SANITY S-a share scoring 100 under the assumed population: ${topPct.toFixed(1)} percent (${topPct >= BARS.sanity.topShareMin && topPct <= BARS.sanity.topShareMax ? 'met' : 'NOT met'}, bar ${BARS.sanity.topShareMin} to ${BARS.sanity.topShareMax})`);
  lines.push(`SANITY S-b mean largest single-score share per puzzle: ${tie.toFixed(1)} percent (${tie <= BARS.sanity.tieMax ? 'met' : 'NOT met'}, bar ${BARS.sanity.tieMax} or less)`);
  lines.push(`SANITY S-c mean distinct scores per puzzle: ${distinct.toFixed(1)} (${distinct >= BARS.sanity.distinctMin ? 'met' : 'NOT met'}, bar ${BARS.sanity.distinctMin} or more)`);
  const dist = {};
  for (const sc of pool) dist[sc.archetype] = (dist[sc.archetype] || 0) + 1;
  lines.push('Archetype counts: ' + Object.entries(dist).map(([k, v]) => `${k} ${v}`).join(', '));
  if (pool.tries) {
    lines.push('Generator candidates per kept scenario: ' + Object.entries(pool.tries).map(([k, v]) => `${k} ${(v.tries / v.kept).toFixed(1)}`).join(', '));
    lines.push(`Candidates drawn ${drawn}; first-failure counts: agreement (pooled p vs interval) ${rejSum('agree')} (${((100 * rejSum('agree')) / drawn).toFixed(2)} percent of candidates), signature ${rejSum('signature')} (of which Peeking failing only the powered clause ${rejSum('powered')}), solver best differs ${rejSum('solver')}, margin ${rejSum('margin')}, degenerate ${rejSum('sim')}, invalid ${rejSum('validate')}`);
  }

  const allPass = Object.values(gates).every((g) => g.pass);
  lines.push(`GATE result on the ${label}: ${allPass ? 'PASS' : 'FAIL'} (${Object.keys(gates).length} gates)`);
  return { gates, summary: lines.join('\n'), allPass };
}
