// Builds the CREATE and INSERT text for a puzzle's tables. Identifiers and column types are checked against a fixed pattern and values are
// quoted here, so puzzle data can never inject SQL. Pure, runs in the page and in Node.
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TYPES = ['INTEGER', 'TEXT', 'REAL'];

function lit(v) {
  if (v === null) return 'NULL';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'string' && !v.includes('\0')) return "'" + v.replace(/'/g, "''") + "'";
  throw new Error('invalid value in a table row');
}

export function schemaSql(tables) {
  if (!Array.isArray(tables)) throw new Error('tables must be an array');
  return tables.map((t) => {
    if (!t || !IDENT.test(t.name)) throw new Error('invalid identifier (table name)');
    if (!Array.isArray(t.columns) || !t.columns.length) throw new Error('invalid identifier (no columns)');
    for (const c of t.columns) {
      if (!c || !IDENT.test(c.name)) throw new Error('invalid identifier (column name)');
      if (!TYPES.includes(c.type)) throw new Error('invalid column type');
    }
    if (!Array.isArray(t.rows) || t.rows.some((r) => !Array.isArray(r) || r.length !== t.columns.length)) throw new Error('invalid row length');
    const create = 'CREATE TABLE ' + t.name + ' (' + t.columns.map((c) => c.name + ' ' + c.type).join(', ') + ');';
    return t.rows.length ? create + '\nINSERT INTO ' + t.name + ' VALUES ' + t.rows.map((r) => '(' + r.map(lit).join(', ') + ')').join(', ') + ';' : create;
  }).join('\n');
}
