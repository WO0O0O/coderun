// The vendored engine files must be exactly the files recorded in vendor/sql.js/VENDOR.md (version, licence, sha256).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'vendor', 'sql.js');
const doc = readFileSync(join(dir, 'VENDOR.md'), 'utf8');
const rows = [...doc.matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \| (\d+) \|$/gm)].map((m) => ({ file: m[1], sha: m[2], bytes: Number(m[3]) }));

test('VENDOR.md names version 1.17.0 and the MIT licence, and the licence file is present', () => {
  assert.match(doc, /\| Version \| 1\.17\.0/);
  assert.match(doc, /\| Licence \| MIT/);
  assert.match(readFileSync(join(dir, 'LICENSE'), 'utf8'), /MIT license/i);
});

test('every recorded vendored file exists and matches its sha256 and size', () => {
  assert.deepEqual(rows.map((r) => r.file).sort(), ['LICENSE', 'sql-asm.js', 'sql-wasm.js', 'sql-wasm.wasm']);
  for (const r of rows) {
    const buf = readFileSync(join(dir, r.file));
    assert.equal(createHash('sha256').update(buf).digest('hex'), r.sha, r.file);
    assert.equal(statSync(join(dir, r.file)).size, r.bytes, r.file);
  }
});
