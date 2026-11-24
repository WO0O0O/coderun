# Vendored: sql.js

Self-hosted copy of sql.js. Never loaded from a CDN.

| Item | Value |
|---|---|
| Package | `sql.js` |
| Version | 1.17.0 (npm `time.modified` 2026-11-19) |
| Source | `npm pack sql.js@1.17.0` on 2026-11-24, files from `package/dist/` and `package/LICENSE` |
| Licence | MIT (`LICENSE` in this folder) |
| SQLite inside | string `3.54.1` found in `sql-wasm.js` (read as the SQLite version) |
| Status | Spike only (step M1a). Not in the deploy allowlist yet; `tools/make-dist.mjs` does not ship it. |

| File | sha256 | bytes |
|---|---|---|
| `LICENSE` | `60a3f6e4d7b29b4321359e683b36cf198d24f58e24582070f56e6fa89d5ee2be` | 2199 |
| `sql-asm.js` | `324cef184b1de000194bcc8ef31b0d8d1e12f14c6c07a462db21f8eae1840e79` | 1439089 |
| `sql-wasm.js` | `d6a9cc234ef1104c49d5c3756bc5c85e312213e9d072fdcdb4523089a51d0fcd` | 63692 |
| `sql-wasm.wasm` | `6918fd54c1192011b85af0365a819411285bb5579b9ae6a7308778a1750a2765` | 688280 |

To update: re-run `npm pack` at the new version, copy the same four files, recompute the hashes, edit this table. `test/vendor.test.mjs` fails if a file differs from its recorded hash.
