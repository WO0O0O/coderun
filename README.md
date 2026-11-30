# QUIPU

Steal the right rows. Two cases a day. A daily SQL puzzle game that runs in the browser.

Each day has two cases: an easier one (slot 1) and a harder one (slot 2), and the formats alternate from day to day. Days -2 to 4 were played with five cases and stay five-case in the archive (S17 in the project's `spec/decisions-log.md`). The run size is per day: the case count of the day record.

The two formats:

- **WRITE:** write a query. Run it as often as you like, then submit once. The result must match the expected one.
- **READ:** read a query and type the number it returns. One answer.

Every case is right (CRACKED) or wrong (BUSTED). The day score is the number right out of the day's cases (two; five on the old days). A case you do not know can be skipped (after an in-page "Skip this case?" Yes or No); a skip counts as BUSTED and shows the model answer. Progress, streak and results live in the browser (`localStorage`, key `quipu.v1`). No account, no server, no runtime dependencies.

The SQL engine is sql.js (SQLite compiled to WebAssembly), run in a Web Worker. It loads only when the first query runs. Case data is made up.

The language is a label on each case ("QUIPU SQL #3"), not part of the brand: other languages can follow.

## Run it locally

Needs Node 20 or newer. There is no install step.

```
node dev/serve.mjs 8080          # static server with the vercel.json headers; open http://127.0.0.1:8080/
```

Day preview (dev server only, not shipped): add `?day=N` (N from -2 to 30) or `?date=YYYY-MM-DD` to the address, for example `http://127.0.0.1:8080/?day=3`. It sets the page's clock to that day. Preview play writes to the same `localStorage` as normal play on that origin, so clear it or use another port for a clean slate.

## Tests and checks

```
node --test                                  # all unit and wiring tests
node dev/engine-check.mjs                    # the engine and every case, checked on the real build
node dev/clickthrough.mjs --dist --cases     # headless Chrome plays the real cases on the built dist/ (1470x956 by default)
node dev/clickthrough.mjs --dist --history   # same, with earlier plays seeded
node dev/clickthrough.mjs --dist --cases --w=390 --h=844   # a phone-sized window
node dev/layout-matrix.mjs --dist --fails    # every viewport and motion mode
```

The click-through needs Google Chrome (set `CHROME` to its path if it is not in the default place) and builds its own dist. It audits layout too: no overlap, clipping or off-screen text, and no page scroll on the case screen at laptop sizes.

## Build

```
node tools/make-dist.mjs [outDir]    # default: dist/
```

`dist/` is exactly what the host serves: an allowlist of files, so a new file in the repo is never published by accident. The build fails while any placeholder (launch day or puzzle) is left. It uses Node built-ins only.

## Deploy (Vercel)

Static site, no env vars, no secrets. `vercel.json` sets the build command (`node tools/make-dist.mjs`), the output directory (`dist`) and the security headers (CSP, cache, wasm content type).

1. Push `main` to the Git remote.
2. In Vercel, import the repo: Framework Preset **Other**, root directory the repo root, do not override build or output.
3. Deploy, then open the `*.vercel.app` address and check the page loads, a Run returns rows, and the console shows no Content Security Policy errors.
4. Add the domain in the project's Domains settings and a CNAME record at the DNS host. Analytics is optional (Vercel, Analytics, Enable).

Step by step, with checks and rollback, in `DEPLOY.md` next to this repo's folder (kept outside the repo).

## Content window

The pool in `data/puzzles.json` holds 18 days (-2 to 4 with five cases each, 5 to 15 with two). **It ends on day 15, 2026-12-11.** From 2026-12-12 Play shows "No puzzle today" and the archive still opens all 18 days. `RESERVE` in `dev/cases-source.mjs` is empty (the five old reserve cases are on days 10 to 12); the reserve guard stays: an authored but unscheduled case lists its concept tags in `tools/reserve-concepts.json` so a lesson cannot spoil them. New case batches must be added before then; a push redeploys by itself. Cases are authored in `dev/cases-source.mjs` and written with `node dev/make-cases.mjs`, which checks every query on two SQLite builds before it writes anything.

## Layout

```
index.html, css/, js/     the page (ES modules, no bundler)
engine/                   scoring, share line, result comparison, schema (pure, shared with tests)
worker/, vendor/          the SQL engine worker and sql.js (wasm build)
data/puzzles.json         the case pool
dev/                      dev server, click-through, layout matrix, case authoring (not shipped)
tools/make-dist.mjs       the deploy build
test/                     node --test files
```

## Secrets

No keys, tokens or credentials are committed. Environment files (`.env*`) are ignored.

## Licence

Not chosen yet.
