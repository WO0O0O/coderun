# ROW HEIST (repo codename: coderun)

Steal the right rows. Five cases a day. A daily data puzzle game. It starts with SQL; Python follows once the SQL version is finished. The brand names no language: the language is a label on each case ("ROW HEIST SQL #12").

Address (planned, not deployed): rowheist.wo0.dev. Remote: `git@github.com:WO0O0O/coderun.git` (private).

## Status

Shell only (step M0). The Ship or Wait game logic is removed. What runs: home, today's case card, a placeholder puzzle screen, the result and share screens, archive, how to play, settings, privacy and 404. The puzzle screen has no editor yet: one button records a placeholder solve so the other screens can be tried. The pool in `data/puzzles.json` is 37 placeholder records.

Not built yet: the SQL engine (sql.js, needs CSP `'wasm-unsafe-eval'`), the WRITE and READ puzzle formats, real content, the answer check, the crowd comparison, the icon set for the new subject. The launch date is a marked placeholder (`LAUNCH_DAY` in `js/model.js`); the game launches when it is finished.

## What is kept from Ship or Wait

The look and feel (theme tokens, fonts under OFL, layouts, slanted-slab style), router and screen transitions, motion rules with Calm mode, guest play in `localStorage` (key `rowheist.v1`), streak, archive, share line, the static site with `vercel.json` headers (CSP self-only), Vercel Web Analytics tag, and the dev tools in `dev/`.

## Run locally

Requires Node 20 or newer. No install step.

```
node --test                                 # all tests
node dev/serve.mjs 8080                     # static server with the vercel.json headers; http://127.0.0.1:8080/
node dev/clickthrough.mjs --dist            # headless Chrome click-through on the built dist/ (1470x956 by default)
node dev/layout-matrix.mjs --dist --fails   # every viewport x motion mode, plus boot-failure and date runs
node tools/make-dist.mjs                    # build dist/ from the allowlist
```

## Secrets

No keys, tokens or credentials are committed. Environment files (`.env*`) are ignored.

## Licence

Not chosen yet.
