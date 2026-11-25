// Spoiler-free share line. Names no query text and no result row. Pure arithmetic, safe in the browser.
// results: one 'hit' or 'miss' per case of the run. lang: the language label (SQL now, PY later); the brand itself names no language.
import { RUN_SIZE, dayScore } from './score.mjs';

const TILE = { miss: '□', hit: '■' };
export function shareLine(dayNo, results, lang = 'SQL', url = 'https://rowheist.wo0.dev') {
  const score = dayScore(results);
  return [`ROW HEIST ${lang} #${dayNo}  ${score}/${RUN_SIZE}`, results.map((r) => TILE[r]).join(''), url].join('\n');
}
