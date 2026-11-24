// Spoiler-free share line. Names no query text and no result row. Pure arithmetic, safe in the browser.
// lang: the language label (SQL now, PY later); the brand itself names no language.
// tries: one of 'miss' (columns differ), 'near' (columns match, rows or content differ), 'hit' (correct), per attempt used.
const TILE = { miss: '□', near: '▣', hit: '■' };
export function shareLine(dayNo, attempts, tries, solved, lang = 'SQL', url = 'https://rowheist.wo0.dev') {
  return [`ROW HEIST ${lang} #${dayNo}  ${solved ? attempts : 'X'}/5`, tries.map((t) => TILE[t] || TILE.miss).join(''), url].join('\n');
}
