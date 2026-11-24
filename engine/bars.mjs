// Bars for the Ship or Wait engine (PRD 13, spec/stage3-plan.md M2). COMMITTED BEFORE the generator exists, so
// `git log` shows the bars and the tolerance came first. Nothing here is tuned to a result.
// GATE bars fail a test; SANITY bars are reported only. Tags follow PRD 13 and spec/feel-table.md.
export const BARS = {
  // Scratch pool for gate measurement: at least this many scenarios, drawn to the PRD 5.2 mix.
  poolMin: 2000,
  // G-a: share of each best verdict over the pool, percent, inclusive.
  mixMin: 25,
  mixMax: 40,
  // G-b: best call beats the second best by at least this many lift-equivalent percent.
  marginMin: 0.2,
  // G-c: every blind call strategy x every blind catch strategy averages at most this in total (of 100).
  blindTotalMax: 50,
  // G-d: every blind catch strategy alone averages at most this of 30.
  blindCatchMax: 12,
  // G-e: the exact pick set is the unique 30; no other two-pick set scores above this.
  pairHedgeMax: 15,
  // G-f (Droideka M1 finding 1): no constant strategy scores a perfect 100 on more than this percent of days.
  constShareMax: 15.0,
  // SRM rule: split chi-square p below srmP iff the archetype is Split mismatch; above srmOkP otherwise.
  srmP: 0.001,
  srmOkP: 0.01,
  // Peeking: p below peekP at the look; adequately powered at the planned end when lift / planned-end SE >= poweredZ.
  peekP: 0.05,
  poweredZ: 2.8,
  // Novelty: last-7-day lift is under this fraction of the pooled lift.
  noveltyFrac: 1 / 3,
  // Share line: fewer characters than this.
  shareLineMax: 100,
  // B1 second solver (PRD 13.1): tolerance FIXED HERE before the first agreement run.
  // Best call must be identical; each call's points within callPointsTol points of the shipped value.
  b1: { callPointsTol: 1 },
  // Droideka M2 fix pass (changelog row 2026-11-24 "ENGINE FIX PASS", written before the rerun).
  // G-h trap-spotting guesser, held-out accuracy in percent of the best single-feature classifier (cycle-parity split, both ways):
  guesser: {
    scheduleArchMax: 55, // h1: schedule features (plan length, look day, fraction, extension, the pair) vs archetype
    stoppedEarlyMax: 60, // h2: Peeking vs Underpowered only
    fullLengthMax: 55, // h3: Clean vs SRM vs Novelty only
    setupArchMax: 40, // h4: winRate, rollout cost, valuePerPct vs archetype
  },
  // G-i truth matches the stated prior: mean (trueLift - posterior mean) overall and per archetype; null share gap in points.
  calib: { meanGapMax: 0.3, meanGapPerArchMax: 0.8, spikeGapMax: 5, spikeGapPerArchMax: 8 },
  // G-k bulk shape: day -6 to day 30 is 37 scenarios (Daniel, 2026-11-24). Same GATE bars as the scratch pool apply.
  bulkSize: 37,
  // SANITY (reported only): S-a share at 100 under the assumed population 2 to 20 percent; S-b largest tie 25 percent or less;
  // S-c at least 6 distinct scores per puzzle; S-d best single setup/schedule feature predicts the best call at most 60 percent.
  sanity: { topShareMin: 2, topShareMax: 20, tieMax: 25, distinctMin: 6, callGuessMax: 60 },
};
