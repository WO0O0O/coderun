// Scorer for one puzzle, pure arithmetic (runs in the browser and in the tests).
// Rule: by attempts, 100 / 80 / 60 / 40 / 20, a hint costs 10, unsolved scores 0.
// A puzzle where the hint was used and not solved scores 0.
// PLACEHOLDER constants: they are tuned when the scoring is reviewed, and any change is written down first. TUNED-TO-BARS applies once bars exist.
export const ATTEMPT_POINTS = [100, 80, 60, 40, 20];
export const MAX_ATTEMPTS = ATTEMPT_POINTS.length;
export const HINT_COST = 10;

// attempts: runs that reached the checker (1 to MAX_ATTEMPTS). solved: did the last one match. hint: was the hint opened.
export function attemptScore(attempts, solved, hint) {
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > MAX_ATTEMPTS) throw new Error('invalid attempts: ' + attempts);
  if (!solved) return 0;
  return Math.max(0, ATTEMPT_POINTS[attempts - 1] - (hint ? HINT_COST : 0));
}
