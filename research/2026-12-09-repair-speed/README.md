# Repair speed and the out-of-bounds read (0.8.1), 2026-12-09

## What this is

The measurements behind 0.8.1. Auto Repair on justfixstl.com got much slower with 0.7.0 and 0.8.0: 8.8% and 5.6% of repairs failed, against 0.4% on 0.6.1, nearly all at the site's 300-second limit. This folder holds the scripts that reproduce the slowdown, show that the fix leaves the repaired files unchanged, and found a memory bug on the way. The gate itself (exported-file metrics and repair time) is in `../2026-12-03-orientation/`.

Cause of the slowdown: after each single fix (a collapsed triangle, a fill triangle that needed a copied corner) the engine reloaded its whole index of edges by position, so repair time grew with mesh size × number of fixes. Introduced in 0.7.0; 0.8.0 kept it and ran the two affected steps twice.

## Steps to rerun

1. Get the engines to compare, each as a folder with `meshfix-core.js`, `meshfix-core.wasm` and a `package.json` holding `{"type":"commonjs"}`: the live one from npm (`npm pack meshfix-wasm@<version>`, unpack, use `package/dist`), the candidate from `dist/` after `npm run build`. They are kept in `../2026-12-03-orientation/engines/` (not in git).
2. Make the damaged set: `node make-damaged.mjs damaged-sources.txt ../data/damaged/files` (1,620 files, about 1.2 GB, not in git; `damaged.txt` lists them).
3. Exports and times, corpus: `node hrun.mjs <engine> <list> <out.jsonl> 5 400` for both engines, where the list is `../2026-12-03-orientation/all.txt` plus `fixtures.txt`. Then `node hcmp.mjs <live.jsonl> <candidate.jsonl>`.
4. The same on the damaged set: `node hrun.mjs <engine> damaged.txt <out.jsonl> 5 400` for both engines.
5. Build the native assertion harnesses: `bash native-build.sh <work dir> <bindings.cpp> <name>` for the live source (`git show v<version>:cpp/bindings.cpp`) and the candidate.
6. Assertion sweep: `xargs -d '\n' -P 4 -n 1 bash nsweep.sh <work dir>/w-<name> < <list of absolute paths>` over the corpus and the damaged set. The candidate must print `OK` for every file.
7. Check the damaged set: `node dcheck.mjs <live.jsonl> <candidate.jsonl> <live sweep output>`. Every file whose export differs must be one where the live engine's assertion build stops.
8. Index self-check: build the candidate with `-DMF_VERIFY` (`bash native-build.sh <work dir> ../../cpp/bindings.cpp verify -DMF_VERIFY`) and run it over both sets. It compares the incrementally kept index with a fresh reload after every update and prints `MISMATCH` if they differ. It must print none.
9. The gate with repair time, both engines started together so they see the same load: `../2026-12-03-orientation/run.mjs` for each on `all.txt` and `fixtures.txt`, then `node ../2026-12-03-orientation/gate.mjs <before.jsonl> <live.jsonl> <candidate.jsonl> --retime <live engine> <candidate engine>`.
10. AddressSanitizer sweep of the corpus: `../2026-12-02-stl-round-trip/native/build.sh` (absolute work dir) and `sweep.sh`. The two loba-smoothed files need about 20 minutes each, more than `sweep.sh`'s limit; run them by hand.
11. The 6.8M-triangle model: `node hrun.mjs <engine> ../2026-12-02-stl-round-trip/big.txt <out.jsonl> 1 5400` for both engines.

## Scripts

- `tchild.mjs`, `trun.mjs`: time the site's five Auto Repair calls (weld 1e-6, splitVertices, fillHoles 100, removeDegenerates 1e-10, fixNormals) on one file, and over a list with a time limit per file.
- `hchild.mjs`, `hrun.mjs`: the same, plus for the exported STL, OBJ and PLY a SHA-1 of the bytes, a hash of the triangles that ignores their order, and the measurements of `../2026-12-03-orientation/meshstats.mjs`.
- `hcmp.mjs`: compares two `hrun.mjs` result files.
- `make-damaged.mjs`, `damaged-sources.txt`, `damaged.txt`: the damaged set. Of the 519 corpus STLs listed, the 162 binary ones with 500 to 40,000 triangles each get ten damaged variants: 5% of triangles deleted, 10% flipped, 20% duplicated, 20% duplicated reversed, coordinates snapped to a coarse or a fine grid, the whole file twice, the whole file twice with one copy reversed, and two mixes of these. The corpus alone reproduced neither the slow small files nor the memory bug.
- `native-build.sh`, `nsweep.sh`: a native build of the repair path with assertions on (`-O2 -D_GLIBCXX_ASSERTIONS`, PMP's own asserts live) and no sanitizer, and its sweep. An assertion means the engine used a vertex or array slot that does not exist.
- `dcheck.mjs`: step 7.
- `foreign.mjs`: counts corners of a repaired STL that are at positions the upload does not have.
- `ddmin-abort.mjs`: shrinks an STL to a few triangles that still stop an assertion harness. It made the two fixtures `__tests__/fixtures/flap-hidden-fan.stl` (from `849724.mix.stl`) and `fill-copy-loop.stl` (from `779999.mix2.stl`).

## Results (2026-12-10, 0.8.1 against 0.8.0)

Node on the dev machine. Both engines of a comparison ran at the same time.

Corpus, 898 files (gate run, `../2026-12-03-orientation/results/gate-0.8.1-all.txt`):

| | 0.8.0 | 0.8.1 |
|---|---|---|
| Repair time, total | 1,385 s | 758 s |
| Mean | 1.54 s | 0.84 s |
| Median | 0.32 s | 0.26 s |
| 95th percentile | 4.9 s | 3.1 s |
| Slowest file | 312 s | 72 s |
| Files over 30 s | 4 | 2 |
| `thingi10k/thingi/files/1772309.stl` (371,148 triangles) | 312 s | 5.6 s |

- Exported STL, OBJ and PLY byte-identical to 0.8.0: 905 of 905 (898 corpus files and the 7 fixtures 0.8.0 had). Repair report and analysis identical on all.
- Gate: no file worse on any exported-file metric; no file flagged slower. The gate still prints 153 lines "second repair changes the file" on 51 files, the same lines, file for file, as 0.8.0's own gate run (`results/gate-all.txt` there).
- Assertion build: 0 stops on 905 files. Index self-check: 0 mismatches. AddressSanitizer: 907 files clean (the corpus, the 7 fixtures and the 2 new ones).
- 6.8M-triangle model: identical export, 98 s → 73 s.
- 0.6.1 on the same 905 files (2026-12-09, not run side by side with the above): mean 0.65 s, median 0.17 s, slowest 38 s. The typical file is still slower than on 0.6.1: keeping every triangle at load and rebuilding by position after three steps is work 0.6.1 did not do.

Damaged set, 1,620 files:

| | 0.8.0 | 0.8.1 |
|---|---|---|
| Mean repair time | 1.84 s | 0.66 s |
| Median | 0.31 s | 0.29 s |
| Over 10 s | 66 | 4 |
| Over 30 s | 17 | 0 |
| Slowest | 260 s | 13 s |
| Files that stop the assertion build | 164 | 0 |
| Index self-check mismatches | n/a | 0 |

- 0.8.0's 164 stops: 149 in the rebuild after flap removal (`properties.h:95`), 15 in `splitPinchedLoop()` (`stl_vector.h:1142`). 0.7.0 stopped on 116 of the first 1,375 files.
- On 158 of the 164, 0.8.0's repaired STL has corners at positions the upload does not have (`results/foreign-corners-0.8.0.txt`). 0.8.1: none on any of the 164.
- Exports byte-identical to 0.8.0: 1,459. One file (`222687.mix.stl`) did not finish in 400 s on 0.8.0 in the export run. The other 160 are all files where 0.8.0's assertion build stops; no file differs without one.
- Those 160 differ in both directions, because 0.8.0's result on them depended on leftover memory. Open edges: 0.8.1 lower on 32 files, higher on 10. Edges with 3 or more triangles: lower on 54, higher on 44. The largest is `550198.mix.stl` (3,200 → 16,231 such edges): the two engines leave the fill 3 open edges apart, and `removeDegenerates()`'s "never opens the file" guard then undoes the whole step on 0.8.1 and not on 0.8.0.

Found by the index self-check while preparing the release: the first version of the incremental update counted only one of two parallel edges a collapse can leave between the same two vertices (`697602.del.stl` and `697602.dup.stl` in the damaged set). Fixed before any of the results above; `memEdgeFaces()` counts every edge between the two.

## Result files

`results/`, gzipped where large:

- `t-0.6.1`, `t-0.7.0`, `t-0.8.0`: the diagnosis run of 2026-12-09, `trun.mjs` on the corpus (0.7.0 and 0.8.0 hit the 300 s limit on `1772309.stl`).
- `c-0.6.1`, `c-0.8.0`, `c-0.8.1`: `hrun.mjs` on the corpus and fixtures. Times in these were not taken side by side; use them for the hashes.
- `d-0.8.0`, `d-0.8.1`: `hrun.mjs` on the damaged set (hashes). `dt-0.8.0`, `dt-0.8.1`: `trun.mjs` on it, side by side (times).
- `assert-*`, `index-check-0.8.1.txt`, `asan-0.8.1.txt`: one line per file from the assertion sweeps, the index self-check and AddressSanitizer.
- `big-0.8.0.jsonl`, `big-0.8.1.jsonl`: the 6.8M-triangle model.
- `foreign-corners-0.8.0.txt`: `foreign.mjs` on the 164 files.
