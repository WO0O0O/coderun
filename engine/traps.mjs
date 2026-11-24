// Trap injectors: one per archetype. Each draws a DESIGN (what the experiment looked like), not the answer.
// The answer comes later from the solver; the generator keeps a design only if the solver's best call equals the target
// and every exclusivity rule holds. Ranges are the author's guesses (INFERENCE), TUNED-TO-BARS (changelog row 2026-11-24
// "ENGINE FIX PASS", candidate count in the gate report); they are not calibrated to real experiments.
//
// Droideka M2 fix pass:
//  - finding 1: every archetype draws its plan length from the same set, and Peeking and Underpowered draw the look day from
//    the same law, so "day N of M" alone does not name the trap (measured by G-h in gates.mjs). Setup (win rate, rollout cost)
//    is one shared law for all archetypes.
//  - finding 2: the true effect is drawn from the solver's own prior (spike and slab: exactly 0 with probability 1 - winRate,
//    else Normal(0, tau)) for every archetype, so early significance is sometimes false and the hindsight line is truthful.
//
// design fields:
//   plannedDays, daysRun, extendDays   test length; extendDays = P - D when the test is cut short, else the offered extension
//   sWindow, windowDays                target standard error (percent) of the lift over windowDays days (sets the traffic)
//   lift(d)                            true relative lift in percent on day d (1-based), including any artefact
//   shareB                             share of visitors assigned to the variant (0.5 unless split mismatch)
//   cShip, winRate                     rollout cost in units (percent) and the historic win rate
//   trueLift                           the real effect drawn from the prior; the number shown in the hindsight line
import { K } from './score.mjs';

const round = (x, k) => Math.round(x * 10 ** k) / 10 ** k;

export const ARCHETYPES = ['Clean', 'Peeking', 'Underpowered', 'SRM', 'Novelty'];
export const TRUTH = { Clean: [], Peeking: ['peeking'], Underpowered: ['under'], SRM: ['srm'], Novelty: ['novelty'] };

export const PLANS = [14, 21, 28];
const planLen = (R) => PLANS[R.int(0, PLANS.length - 1)];
// Look day for a test that is stopped early: one law for Peeking and Underpowered.
const lookDay = (P, R) => R.int(4, Math.min(12, Math.floor(0.55 * P)));
// Setup shared by every archetype.
const setup = (R) => ({ cShip: R.uniform(0.3, 3), winRate: round(R.uniform(0.2, 0.7), 2) });
// The real effect, from the stated prior (engine/MODEL.md section 2): 0 with probability 1 - winRate, else Normal(0, tau).
const drawEffect = (winRate, R) => (R.next() < winRate ? K.tau * R.normal() : 0);

export const INJECTORS = {
  // Full planned test, healthy split, steady chart. Win, flat or loss.
  Clean(target, R) {
    const P = planLen(R);
    const s = setup(R);
    const e = drawEffect(s.winRate, R);
    return {
      plannedDays: P, daysRun: P, extendDays: 7 * R.int(1, 4),
      sWindow: R.uniform(1.2, 2.2), windowDays: P,
      lift: () => e, shareB: 0.5, ...s, trueLift: e,
    };
  },
  // Stopped early with p below 0.05 already; interval still wide. The effect may be real or a lucky early look.
  Peeking(target, R) {
    const P = planLen(R);
    const D = lookDay(P, R);
    const s = setup(R);
    const e = drawEffect(s.winRate, R);
    return {
      plannedDays: P, daysRun: D, extendDays: P - D,
      sWindow: R.uniform(3, 8), windowDays: D,
      lift: () => e, shareB: 0.5, ...s, trueLift: e,
    };
  },
  // Stopped early, very wide interval, never significant on any day.
  Underpowered(target, R) {
    const P = planLen(R);
    const D = lookDay(P, R);
    const s = setup(R);
    const e = drawEffect(s.winRate, R);
    return {
      plannedDays: P, daysRun: D, extendDays: P - D,
      sWindow: R.uniform(4.5, 9), windowDays: D,
      lift: () => e, shareB: 0.5, ...s, trueLift: e,
    };
  },
  // Split 52 or 53 / 47 or 48 on a large sample; the displayed lift is the real effect plus an artefact of broken assignment.
  SRM(target, R) {
    const P = planLen(R);
    const s = setup(R);
    const e = drawEffect(s.winRate, R);
    const artefact = R.uniform(2, 6);
    return {
      plannedDays: P, daysRun: P, extendDays: 7 * R.int(1, 4),
      sWindow: R.uniform(1, 2), windowDays: P,
      lift: () => e + artefact, shareB: R.next() < 0.5 ? R.uniform(0.469, 0.484) : R.uniform(0.516, 0.531),
      ...s, trueLift: e,
    };
  },
  // Pooled lift good, daily chart decays, last 7 days near the settled effect (the real effect). Full test.
  Novelty(target, R) {
    const P = planLen(R);
    const s = setup(R);
    const e = drawEffect(s.winRate, R);
    const settle = R.int(Math.ceil(0.4 * P), P - 7); // from this day on the chart is flat at e
    const l0 = e + R.uniform(10, 28); // day-1 lift: the settled effect plus a novelty bump (candidate 2; candidate 1 was 6 to 20)
    return {
      plannedDays: P, daysRun: P, extendDays: 7 * R.int(1, 4),
      sWindow: R.uniform(1.0, 1.8), windowDays: 7, // candidate 2; candidate 1 was 1.8 to 2.6
      lift: (d) => (d >= settle ? e : l0 + ((e - l0) * (d - 1)) / (settle - 1)),
      shareB: 0.5, ...s, trueLift: e,
    };
  },
};
