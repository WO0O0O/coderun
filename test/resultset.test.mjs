// Result-set comparator and schema builder (engine.md section 4). Pure functions, run in the page and in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareResults, cellClass, cellEq, ROW_CAP, FLOAT_TOL } from '../engine/resultset.mjs';
import { schemaSql } from '../engine/schema.mjs';

const R = (columns, rows, extra = {}) => ({ columns, rows, ...extra });
const E = R(['genre', 'n'], [['crime', 2], ['fantasy', 3]]);

test('constants: row cap 500, float tolerance 1e-9', () => { assert.equal(ROW_CAP, 500); assert.equal(FLOAT_TOL, 1e-9); });

test('identical result is a hit; the verdict carries no row counts (D38: no number leaks)', () => {
  const v = compareResults(E, R(['genre', 'n'], [['crime', 2], ['fantasy', 3]]));
  assert.deepEqual(v, { verdict: 'hit', columns: 'ok', rows: 'same', content: 'match' });
  assert.deepEqual(Object.keys(compareResults(E, R(['a'], []))).sort(), ['columns', 'content', 'rows', 'verdict']);
});

test('row order is ignored unless the puzzle says ordered', () => {
  const rev = R(['genre', 'n'], [['fantasy', 3], ['crime', 2]]);
  assert.equal(compareResults(E, rev).verdict, 'hit');
  const o = compareResults(E, rev, { ordered: true });
  assert.equal(o.verdict, 'near');
  assert.equal(o.content, 'differs');
  assert.equal(compareResults(E, R(['genre', 'n'], [['crime', 2], ['fantasy', 3]]), { ordered: true }).verdict, 'hit');
});

test('column names are ignored by default, compared by position; a puzzle can require an alias (case-insensitive)', () => {
  assert.equal(compareResults(E, R(['x', 'y'], E.rows)).verdict, 'hit');
  const need = { needAlias: ['n'] };
  assert.equal(compareResults(E, R(['x', 'y'], E.rows), need).verdict, 'miss');
  assert.equal(compareResults(E, R(['x', 'N'], E.rows), need).verdict, 'hit');
});

test('column count differs: miss. Same count but different values or order: near', () => {
  assert.deepEqual(compareResults(E, R(['genre'], [['crime'], ['fantasy']])), { verdict: 'miss', columns: 'differs', rows: 'same', content: 'differs' });
  assert.equal(compareResults(E, R(['a', 'b', 'c'], [['crime', 2, 1], ['fantasy', 3, 1]])).verdict, 'miss');
  const swapped = compareResults(E, R(['n', 'genre'], [[2, 'crime'], [3, 'fantasy']]));
  assert.equal(swapped.verdict, 'near');
  assert.equal(swapped.columns, 'ok');
});

test('duplicates are counted: DISTINCT matters', () => {
  const v = compareResults(E, R(['genre', 'n'], [['crime', 2], ['crime', 2], ['fantasy', 3]]));
  assert.equal(v.verdict, 'near');
  assert.equal(v.rows, 'differs');
  assert.equal(compareResults(R(['g'], [['a'], ['a']]), R(['g'], [['a'], ['a']])).verdict, 'hit');
  assert.equal(compareResults(R(['g'], [['a'], ['a']]), R(['g'], [['a'], ['b']])).verdict, 'near');
});

test('types: 2 equals 2.0; text "2" is NOT number 2; NULL equals NULL and nothing else; text is exact', () => {
  assert.equal(cellEq(2, 2.0), true);
  assert.equal(cellEq('2', 2), false);
  assert.equal(cellEq(null, null), true);
  assert.equal(cellEq(null, 0), false);
  assert.equal(cellEq(null, ''), false);
  assert.equal(cellEq('Crime', 'crime'), false);
  assert.equal(cellEq('a ', 'a'), false);
  assert.equal(cellEq(NaN, NaN), false);
  assert.equal(cellEq(Infinity, Infinity), false);
  assert.deepEqual(['number', 'text', 'null', 'blob'].map((c) => c), [cellClass(1), cellClass('x'), cellClass(null), cellClass({ blob: true })]);
  assert.equal(compareResults(R(['a'], [[2]]), R(['a'], [['2']])).verdict, 'near');
});

test('floats: equal within relative or absolute 1e-9; canonical sort does not break on near-equal values', () => {
  assert.equal(compareResults(R(['a'], [[0.3]]), R(['a'], [[0.1 + 0.2]])).verdict, 'hit');
  assert.equal(compareResults(R(['a'], [[1]]), R(['a'], [[1.000001]])).verdict, 'near');
  assert.equal(compareResults(R(['a'], [[1e12]]), R(['a'], [[1e12 + 100]])).verdict, 'hit', 'relative 1e-9 of 1e12 is 1000');
  const a = R(['a', 'b'], [[1.0000000000001, 'x'], [1, 'y'], [1.00000000000005, 'z']]);
  const b = R(['a', 'b'], [[1, 'y'], [1.00000000000005, 'z'], [1.0000000000001, 'x']]);
  assert.equal(compareResults(a, b).verdict, 'hit', 'values that differ by 1e-13 and rows in another order');
  const c = R(['a', 'b'], [[1, 'x'], [1.0000000000001, 'x']]);
  const d = R(['a', 'b'], [[1.0000000000001, 'x'], [1, 'x']]);
  assert.equal(compareResults(c, d).verdict, 'hit', 'tied rows in either order');
});

test('empty results: only equal when both are empty; a missing answer is near, not a hit', () => {
  assert.equal(compareResults(R(['a'], []), R(['a'], [])).verdict, 'hit');
  const v = compareResults(E, R(['genre', 'n'], []));
  assert.equal(v.verdict, 'near');
  assert.equal(v.rows, 'differs');
});

test('a truncated actual result (more than the row cap) never matches', () => {
  const rows = Array.from({ length: 3 }, (_, i) => [i]);
  assert.equal(compareResults(R(['a'], rows), R(['a'], rows, { truncated: true })).verdict, 'near');
});

test('blob cells and non-scalar cells never match anything', () => {
  assert.equal(compareResults(R(['a'], [[1]]), R(['a'], [[{ blob: true }]])).verdict, 'near');
  assert.equal(compareResults(R(['a'], [[1]]), R(['a'], [[[1]]])).verdict, 'near');
});

test('bad input is refused, not guessed', () => {
  for (const bad of [null, {}, { columns: 'a', rows: [] }, { columns: ['a'], rows: 'x' }, { columns: ['a'], rows: [[1, 2]] }]) {
    assert.throws(() => compareResults(bad, E), /expected/i);
    assert.throws(() => compareResults(E, bad), /actual/i);
  }
});

test('schemaSql: tables and rows become CREATE and INSERT text; strings and identifiers are safe', () => {
  const sql = schemaSql([{ name: 'books', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'title', type: 'TEXT' }, { name: 'price', type: 'REAL' }], rows: [[1, "It's", 9.5], [2, null, 7]] }]);
  assert.equal(sql, "CREATE TABLE books (id INTEGER, title TEXT, price REAL);\nINSERT INTO books VALUES (1, 'It''s', 9.5), (2, NULL, 7);");
  assert.throws(() => schemaSql([{ name: 'bo;ok', columns: [{ name: 'a', type: 'TEXT' }], rows: [] }]), /identifier/i);
  assert.throws(() => schemaSql([{ name: 'b', columns: [{ name: 'a', type: 'TEXT; DROP' }], rows: [] }]), /type/i);
  assert.throws(() => schemaSql([{ name: 'b', columns: [{ name: 'a', type: 'TEXT' }], rows: [[1, 2]] }]), /row/i);
  assert.throws(() => schemaSql([{ name: 'b', columns: [{ name: 'a', type: 'TEXT' }], rows: [[{ x: 1 }]] }]), /value/i);
  assert.throws(() => schemaSql([{ name: 'b', columns: [{ name: 'a', type: 'REAL' }], rows: [[Infinity]] }]), /value/i);
  assert.equal(schemaSql([{ name: 'e', columns: [{ name: 'a', type: 'INTEGER' }], rows: [] }]), 'CREATE TABLE e (a INTEGER);');
});
