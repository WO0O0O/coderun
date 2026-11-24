// Play logic, pure (no DOM, no engine): attempts, the verdict lines shown to the player, READ answer parsing, the stored entry.
// Verdict lines never carry a row count or an expected value (no probing of the answer size).
import { MAX_ATTEMPTS, attemptScore } from '../engine/score.mjs';
import { compareResults } from '../engine/resultset.mjs';

export const MAX_ERROR_RUNS = 30; // runs that ended in an error (free) per puzzle in one visit; stops a stuck loop
const VERDICTS = ['miss', 'near', 'hit'];

export const newPlay = () => ({ tries: [], hint: false, runs: 0, errorRuns: 0, solved: false, lost: false });

export function applyVerdict(s, verdict) {
  if (!VERDICTS.includes(verdict)) throw new Error('unknown verdict: ' + verdict);
  if (s.solved || s.lost) return s;
  const tries = [...s.tries, verdict];
  const solved = verdict === 'hit';
  return { ...s, tries, runs: s.runs + 1, solved, lost: !solved && tries.length >= MAX_ATTEMPTS };
}

export const tilesOf = (tries) => tries.slice();

// A finished play as the store entry. Throws if the play is not finished.
export function entryFrom(s, puzzleNo, arch, ts) {
  if (!s.solved && !s.lost) throw new Error('play is not finished');
  const attempts = s.tries.length;
  return { solved: s.solved, attempts, score: attemptScore(attempts, s.solved, s.hint), hint: s.hint, tries: s.tries.slice(), runs: Math.max(s.runs, attempts), puzzle: puzzleNo, arch, ts };
}

// WRITE: compare the engine's result with the stored expected result.
export function judgeWrite(pz, result) {
  const c = pz.check;
  return compareResults(c.expected, result, { ordered: c.ordered === true, needAlias: c.needAlias || [] });
}

// READ (number): the typed text must be a clean finite number; anything else is an input error, not an attempt.
export function checkRead(pz, text) {
  if (typeof text !== 'string') return { ok: false, message: 'Type a number.' };
  const t = text.trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, message: 'Type a number, for example 12.' };
  const n = Number(t);
  if (!Number.isFinite(n)) return { ok: false, message: 'Type a number, for example 12.' };
  return { ok: true, verdict: Math.abs(n - pz.check.answer) < 1e-9 ? 'hit' : 'miss' };
}

export function verdictLines(v) {
  return [
    v.columns === 'ok' ? 'Columns: right count' : 'Columns: the number of columns is different',
    v.rows === 'same' ? 'Rows: the number of rows is right' : 'Rows: the number of rows is different',
    v.content === 'match' ? 'Content: matches' : 'Content: does not match',
  ];
}
