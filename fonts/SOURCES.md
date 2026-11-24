# Font sources (all SIL Open Font License 1.1)

Downloaded 2026-11-24. Files are the Latin subset WOFF2 files that Google Fonts serves (host `fonts.gstatic.com`, found through the `fonts.googleapis.com/css2` stylesheet, `latin` block). We did not subset or modify them. The licence text of each family is next to the files (`OFL-<Family>.txt`, from `raw.githubusercontent.com/google/fonts/main/ofl/<family>/OFL.txt`). The page loads these files from its own origin only; nothing is requested from Google at runtime.

| File | Family | Weight | Bytes | sha256 | Source URL |
|---|---|---|---|---|---|
| `Anton-400-latin.woff2` | Anton | 400 | 12004 | `23aab0b2692a0c89eb7997d3c7cf5bda41276d6cd4ab6cc0edc3edfcece32b09` | https://fonts.gstatic.com/s/anton/v27/1Ptgg87LROyAm3Kz-C8CSKlv.woff2 |
| `ArchivoBlack-400-latin.woff2` | Archivo Black | 400 | 9792 | `4eca2abdbbc1998c3a286e2e83a2256be5263ccb801aa93b00c64fea891efd3a` | https://fonts.gstatic.com/s/archivoblack/v23/HTxqL289NzCGg4MzN6KJ7eW6CYyF_jzx13E.woff2 |
| `BebasNeue-400-latin.woff2` | Bebas Neue | 400 | 8596 | `441b026df205d28954f61b6989c7bbd228c0adff42f746a266c6a5d89134bc34` | https://fonts.gstatic.com/s/bebasneue/v16/JTUSjIg69CK48gW7PXoo9WlhyyTh89Y.woff2 |
| `BarlowSemiCondensed-400-latin.woff2` | Barlow Semi Condensed | 400 | 15680 | `e7deb8e131397f0c2479b0f87f352d614c02df9376e47abf4e2087f98071cc1f` | https://fonts.gstatic.com/s/barlowsemicondensed/v16/wlpvgxjLBV1hqnzfr-F8sEYMB0Yybp0mudRXeIqqKkkogw.woff2 |
| `BarlowSemiCondensed-700-latin.woff2` | Barlow Semi Condensed | 700 | 15784 | `bc8aadf92982fed8deaee6118c0c301fe3c0cf2890d168c6881de95bf80abcf7` | https://fonts.gstatic.com/s/barlowsemicondensed/v16/wlpigxjLBV1hqnzfr-F8sEYMB0Yybp0mudRfw6-_B2slqZ6GfQ.woff2 |

| Licence file | Bytes | sha256 |
|---|---|---|
| `OFL-Anton.txt` | 4484 | `ee67e6ee22790b7929f1a3769ca2801d565c64b5a9096942c1adf5596de9c9e4` |
| `OFL-ArchivoBlack.txt` | 4492 | `3173acd82f8c6159b5b1037b539fcbd4edff68e65c2ea8b9412b5a5ca97b08ff` |
| `OFL-BebasNeue.txt` | 4336 | `72082f6cb4d04be2ecf7cc7d9e1e7d73787f0af8a5a278a47cade70c16b78341` |
| `OFL-BarlowSemiCondensed.txt` | 4377 | `186d750eb496a4c17a76385f82be6aea2ac1cf2de074a811d63786cf374ea73f` |

Sizes: three display faces 30,392 bytes (budget in the PRD, display font at most 40 KB: met); body face (two weights) 31,464 bytes; all five 61,856 bytes (uncompressed WOFF2 is already compressed). Barlow Semi Condensed ships at 400 and 700 only; other weights fall back to these two (500 reads as 400, 600 as 700).

Not recorded: the commit sha of the `google/fonts` repository at download time (the file URLs carry Google's own version path, `v27` and so on, and the sha256 above identifies the bytes).
