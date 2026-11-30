// Scorer for a daily run. Each case is right ('hit') or wrong ('miss'); the day score is the number of right cases.
// No hints, no attempts, no per-attempt points. There is no global run size: a day holds as many cases as its record says
// (five on days -2 to 4, two from day 5, S17), so the total is always the length of the results list.
export const RESULTS = ['hit', 'miss'];

// Throws unless results is a non-empty list of values, each 'hit' or 'miss'.
export function dayScore(results) {
  if (!Array.isArray(results) || results.length < 1 || !results.every((r) => RESULTS.includes(r))) throw new Error('results must be a non-empty list of hit or miss values');
  return results.filter((r) => r === 'hit').length;
}
