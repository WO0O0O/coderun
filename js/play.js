// Play logic for a daily run, pure (no DOM, no engine). Each case is right or wrong; the day score is the number right.
// A query that errors, or text that is not a number, never uses the one submit or the one answer.
import { RESULTS, dayScore } from '../engine/score.mjs';
import { compareResults } from '../engine/resultset.mjs';

export const RUN_CAP = 60; // free runs per case in one visit; a safety cap, not a game rule

// results: the cases already answered (resume after a reload). size: the case count of the DAY (2 from day 5, 5 before). Throws on anything but hit or miss.
export function newRun(results = [], size) {
  if (!Number.isInteger(size) || size < 1) throw new Error('a run needs its size (the case count of the day)');
  if (!Array.isArray(results) || results.length > size || !results.every((r) => RESULTS.includes(r))) throw new Error('results must be a list of hit or miss, no longer than the run');
  return { results: results.slice(), size, caseRuns: 0, runs: 0 };
}
export const isDone = (run) => run.results.length >= run.size;
export const canRun = (run) => run.caseRuns < RUN_CAP;
export const noteRun = (run) => ({ ...run, caseRuns: run.caseRuns + 1, runs: run.runs + 1 });

export function answerCase(run, verdict) {
  if (!RESULTS.includes(verdict)) throw new Error('unknown verdict: ' + verdict);
  if (isDone(run)) return run;
  return { ...run, results: [...run.results, verdict], caseRuns: 0 };
}

// Skip: the player does not know the answer. It counts as a miss (BUSTED) and uses the case like a wrong answer; nothing new in the data.
export const skipCase = (run) => answerCase(run, 'miss');

// A finished run as the store entry. Throws if the run is not finished.
export function entryFrom(run, puzzleNo, arch, ts) {
  if (!isDone(run)) throw new Error('run is not finished');
  return { results: run.results.slice(), score: dayScore(run.results), runs: run.runs, puzzle: puzzleNo, arch, ts };
}

// WRITE submit: right only when the result equals the expected one under the comparator rules (no partial credit, no row counts shown).
export function judgeSubmit(cs, result) {
  const c = cs.check;
  return compareResults(c.expected, result, { ordered: c.ordered === true, needAlias: c.needAlias || [] }).verdict === 'hit' ? 'hit' : 'miss';
}

// READ answer (number): the typed text must be a clean finite number; anything else is an input error, not an answer.
export function checkRead(cs, text) {
  if (typeof text !== 'string') return { ok: false, message: 'Type a number.' };
  const t = text.trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, message: 'Type a number, for example 12.' };
  const n = Number(t);
  if (!Number.isFinite(n)) return { ok: false, message: 'Type a number, for example 12.' };
  return { ok: true, verdict: Math.abs(n - cs.check.answer) < 1e-9 ? 'hit' : 'miss' };
}

// One input at a time. enter() succeeds only from idle, so a second submit, run or skip (a double click, a key repeat, a race with the worker reply) is
// refused instead of queued. set() moves the held phase on (submit to splash); leave() frees it. Pure, so it is unit-tested.
export function createPhase() {
  let p = 'idle';
  return {
    get now() { return p; },
    get idle() { return p === 'idle'; },
    enter(next) { if (p !== 'idle' || !next || next === 'idle') return false; p = next; return true; },
    set(next) { if (p !== 'idle') p = next; },
    leave() { p = 'idle'; },
  };
}

// The two words of the result splash (own wording).
export function splashFor(verdict) {
  if (verdict === 'hit') return { word: 'CRACKED', tone: 'hit' };
  if (verdict === 'miss') return { word: 'BUSTED', tone: 'miss' };
  throw new Error('unknown verdict: ' + verdict);
}

// The next case is built ONCE, at the splash peak. fill() builds it, lock() keeps the inputs locked afterwards. If fill throws, failed is true and the caller shows the error
// screen instead of unlocking the inputs of a case that is not there. skip() says the view is gone or the run is done: nothing to build.
export function createPeakBuild({ fill, lock, skip = () => false }) {
  let built = false, failed = false;
  return {
    build() {
      if (built) return;
      built = true;
      if (skip()) return;
      try { fill(); } catch (e) { failed = true; }
      lock();
    },
    get built() { return built; },
    get failed() { return failed; },
  };
}
