// Spoiler-free share line. Names no query text and no result row. Pure arithmetic, safe in the browser.
// tries: one of 'miss' (columns differ), 'near' (columns match, rows or content differ), 'hit' (correct), per attempt used.
const TILE = { miss: '□', near: '▣', hit: '■' };
export function shareLine(dayNo, attempts, tries, solved, url = 'https://rowheist.wo0.dev') {
  return [`ROW HEIST SQL #${dayNo}  ${solved ? attempts : 'X'}/5`, tries.map((t) => TILE[t] || TILE.miss).join(''), url].join('\n');
}
