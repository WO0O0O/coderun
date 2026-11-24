// Result-set comparator: the rules for "is the player's query result the expected result". Pure functions, no DOM, runs in the page and in Node.
// Rules: column count must match (names ignored unless a puzzle lists needAlias, then case-insensitive); rows compared as a multiset unless
// ordered; duplicates counted; three cell classes (number, text, NULL), 2 equals 2.0, text '2' never equals number 2, NULL equals NULL only,
// text is exact; numbers within 1e-9 (relative or absolute); blobs and anything else never match. Verdict carries no row counts.
export const ROW_CAP = 500;
export const FLOAT_TOL = 1e-9;

export function cellClass(v) {
  if (v === null) return 'null';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'text';
  if (v && typeof v === 'object' && !Array.isArray(v) && v.blob === true) return 'blob';
  return 'other';
}

export function cellEq(a, b) {
  const ca = cellClass(a);
  if (ca !== cellClass(b)) return false;
  if (ca === 'null') return true;
  if (ca === 'number') {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    const d = Math.abs(a - b);
    return d <= FLOAT_TOL || d <= FLOAT_TOL * Math.max(Math.abs(a), Math.abs(b));
  }
  if (ca === 'text') return a === b;
  return false; // blobs and anything else never match
}

const rowEq = (r, s) => r.length === s.length && r.every((c, i) => cellEq(c, s[i]));

// Canonical order for the unordered compare: by class, then by value, numbers rounded to 9 decimals for the SORT KEY ONLY.
const RANK = { null: 0, number: 1, text: 2, blob: 3, other: 4 };
function keyCmp(r, s) {
  for (let i = 0; i < Math.min(r.length, s.length); i++) {
    const a = r[i], b = s[i], ca = cellClass(a), cb = cellClass(b);
    if (ca !== cb) return RANK[ca] - RANK[cb];
    if (ca === 'number') { const x = Math.round(a * 1e9) / 1e9, y = Math.round(b * 1e9) / 1e9; if (x !== y) return x < y ? -1 : 1; }
    else if (ca === 'text' && a !== b) return a < b ? -1 : 1;
  }
  return 0;
}

function sameRowsAnyOrder(ex, ac) {
  const a = [...ex].sort(keyCmp), b = [...ac].sort(keyCmp);
  if (a.every((r, i) => rowEq(r, b[i]))) return true;
  // rows that tie on the rounded key may sit in either order: match them one to one with the tolerance instead
  const left = [...ac];
  for (const r of ex) {
    const j = left.findIndex((s) => rowEq(r, s));
    if (j < 0) return false;
    left.splice(j, 1);
  }
  return true;
}

function valid(r) {
  return !!r && typeof r === 'object' && Array.isArray(r.columns) && Array.isArray(r.rows) &&
    r.rows.every((row) => Array.isArray(row) && row.length === r.columns.length);
}

// expected, actual: { columns: [...], rows: [[...]], truncated? }. opts: { ordered, needAlias: [names] }.
export function compareResults(expected, actual, opts = {}) {
  if (!valid(expected)) throw new Error('expected result is not a { columns, rows } object');
  if (!valid(actual)) throw new Error('actual result is not a { columns, rows } object');
  const rowsSame = !actual.truncated && expected.rows.length === actual.rows.length;
  const names = actual.columns.map((c) => String(c).toLowerCase());
  const aliasOk = (opts.needAlias || []).every((n) => names.includes(String(n).toLowerCase()));
  if (expected.columns.length !== actual.columns.length || !aliasOk) {
    return { verdict: 'miss', columns: 'differs', rows: rowsSame ? 'same' : 'differs', content: 'differs' };
  }
  if (!rowsSame) return { verdict: 'near', columns: 'ok', rows: 'differs', content: 'differs' };
  const match = opts.ordered ? expected.rows.every((r, i) => rowEq(r, actual.rows[i])) : sameRowsAnyOrder(expected.rows, actual.rows);
  return { verdict: match ? 'hit' : 'near', columns: 'ok', rows: 'same', content: match ? 'match' : 'differs' };
}
