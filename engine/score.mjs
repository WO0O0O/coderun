// Scorer for a daily run. Each case is right ('hit') or wrong ('miss'); the day score is the number of right cases out of RUN_SIZE.
// No hints, no attempts, no per-attempt points. RUN_SIZE is the one constant that sets how many cases make a day (5; 7 is no longer planned).
export const RUN_SIZE = 5;
export const RESULTS = ['hit', 'miss'];

// Throws unless results is a full list of RUN_SIZE values, each 'hit' or 'miss'.
export function dayScore(results) {
  if (!Array.isArray(results) || results.length !== RUN_SIZE || !results.every((r) => RESULTS.includes(r))) throw new Error('results must be a list of ' + RUN_SIZE + ' values, each hit or miss');
  return results.filter((r) => r === 'hit').length;
}
