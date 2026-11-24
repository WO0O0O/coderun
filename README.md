# Ship or Wait

A daily game for people who read A/B test results. Each day you get one realistic experiment readout and make one call: SHIP the change, WAIT for more data, or KILL it. Then you name the catch (peeking, an underpowered test, a split mismatch, a novelty effect, or "nothing, it is clean"). You are scored on the quality of the decision given the evidence shown, not on how the test turned out.

Free to play. Login is optional and only adds score history and streak sync across devices.

## Status

Pre-launch. The guest game slice is built (home, dashboard, call, catch, result, share and streak, archive, how to play, settings) on 37 generated scenarios (day -6 to day 30: six backlog days before launch, then one per day for a month; puzzle number = day + 7). Nothing is deployed. No login code yet. Private repository for now.

## Layout

Site root is the repo root: `index.html`, `css/`, `js/` (ES modules; `motion.js` is optional), `icons.svg`, `fonts/` (OFL, sources in `fonts/SOURCES.md`), `data/scenarios.json`, `engine/` (solver, generator, scorer; the page imports `score.mjs` and `share.mjs`), `test/`, `dev/` (local tools), `vercel.json` (headers).

## Run locally

Requires Node 20 or newer. No install step.

```
node --test                             # all tests (engine and site)
node dev/serve.mjs 8080                 # static server that sends the vercel.json headers; open http://127.0.0.1:8080/
node dev/clickthrough.mjs --shots=DIR   # headless Chrome click-through (options at the top of the file)
node dev/contrast.mjs                   # contrast check of the colour tokens (token pairs, not rendered text)
node dev/layout-matrix.mjs --fails      # click-through at 4 widths x Full and Calm, plus boot-failure and date runs
node engine/generate.mjs ship           # rewrite data/scenarios.json (the 37 shipped records, same bytes every run on Node v25.9.0)
node engine/generate.mjs gate           # rewrite engine/reports/gate-report.txt (scratch pool GATEs, then the shipped 37)
node engine/verify.mjs                  # check the shipped data: validation, solver, second solver, exclusivity
node dev/build-preview.mjs OUT.html     # single-file preview build
```

## Secrets

No keys, tokens or credentials are committed. Environment files (`.env*`) are ignored. The signed-in feature will use a hosted auth service whose public project settings are supplied at deploy time, never stored here.

## Licence

Not chosen yet.
