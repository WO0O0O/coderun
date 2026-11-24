# ROW HEIST (working name)

A daily programming puzzle game. It starts with SQL only; Python comes later, once the SQL version is finished. Each day brings one small puzzle with the same flow as Ship or Wait: home, today's puzzle, answer, reveal, share and streak, archive.

## Status

Pre-build. This repo is a copy of the Ship or Wait site (run 04 app at commit f4772de, imported without history). It still contains Ship or Wait's A/B-test game: `engine/`, `data/scenarios.json`, the call and catch screens and the readout chart. These get removed and replaced with the SQL puzzle once the puzzle format is decided. Nothing is deployed.

Remote: `git@github.com:WO0O0O/ROW HEIST.git` (private).

## What is kept from Ship or Wait

- The look and feel: theme tokens, fonts (OFL, sources in `fonts/SOURCES.md`), icons, layouts and the slanted-slab style.
- The router, screen transitions and motion rules, Calm mode and reduced motion.
- Guest play stored in the browser (localStorage), streak, archive, share line and the honest "you vs other players" comparison.
- The static site with no runtime dependencies, `vercel.json` security headers (CSP self-only) and the dev tools (`dev/serve.mjs`, click-through, layout matrix, contrast check).

## What gets replaced

- `engine/`, `data/scenarios.json`, the call and catch screens, the readout chart, scoring constants and all A/B-test wording.

## Open design decisions

1. Puzzle format: write a query, predict a query's output, or pick the right query.
2. Answer checking: SQLite in the browser (sql.js or SQLite WASM, self-hosted; needs CSP `'wasm-unsafe-eval'`), or a format that needs no SQL engine.
3. Scoring, difficulty curve, puzzle generator and a second, independent answer checker.

## Run locally

Requires Node 20 or newer. No install step.

```
node --test                             # all tests (still the Ship or Wait tests until the strip)
node dev/serve.mjs 8080                 # static server with the vercel.json headers; open http://127.0.0.1:8080/
node dev/layout-matrix.mjs --fails      # click-through at 4 widths x Full and Calm
```

## Secrets

No keys, tokens or credentials are committed. Environment files (`.env*`) are ignored.

## Licence

Not chosen yet.
