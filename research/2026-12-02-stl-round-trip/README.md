# STL round trip (0.7.0)

On justfixstl.com, a repaired STL that was uploaded again showed the same defects. This folder holds the harness that measured it, and the proof that 0.7.0 fixes it without making any export worse.

## Steps to rerun

1. Fetch the corpus: `bash research/2026-09-23-repair-batch/native/fetch-meshes.sh` (Thingi10K files, checked against `research/data/checksums.md5`). The 81 local models are in `research/data/local-models/` and `research/2026-09-23-repair-batch/out/`.
2. Get the 0.6.1 engine: `mkdir -p engines/0.6.1 && cd engines/0.6.1 && npm pack meshfix-wasm@0.6.1 && tar xzf meshfix-wasm-0.6.1.tgz`. Its files land in `engines/0.6.1/package/dist`. `engines/` is git-ignored.
3. Get the candidate engine: `npm run build`, then copy `dist/meshfix-core.js` and `dist/meshfix-core.wasm` into `engines/<name>/`.
4. Run both: `node run.mjs <engine dir> all.txt results/<name>-all.jsonl 12 1800`. For the 6.8M-triangle model: `node run.mjs <engine dir> big.txt results/<name>-big.jsonl 1 5400`.
5. Check:
   - `node check.mjs results/<name>-all.jsonl` gives the round-trip failures and what changes when the repair runs a second time.
   - `node check.mjs <0.6.1 results> <new results>` adds a per-file comparison and the first-load differences.
   - `node exported-vs-input.mjs <results>...` judges the downloaded STL against the upload, the way a slicer reads it.
6. Memory check: `bash native/build.sh <work dir>` builds the repair path natively with AddressSanitizer and UndefinedBehaviorSanitizer. Then run `H=<work dir>/h-full xargs -d '\n' -P 12 -n 1 bash native/sweep.sh < <list of absolute paths>`. Every line should be `OK`.

## What each script does

- `child.mjs`: runs one file through the site's repair path (weld 1e-6, split, fill 100, removeDegenerates 1e-10, fixNormals). It then exports STL, OBJ and PLY, reloads each and repairs it again, and prints one JSON line.
- `run.mjs`: runs `child.mjs` over a list in parallel, one process per file, with a timeout.
- `stl-stats.mjs`: an STL's topology by exact position: triangles, collapsed triangles, open edges (1 triangle) and non-manifold edges (more than 2).
- `check.mjs`: round-trip check (analysis after repair compared with analysis of the reloaded export), repair-twice check, and the per-file comparison against a baseline.
- `exported-vs-input.mjs`: counts exports with more open or non-manifold edges than the upload, and open uploads that come out closed.
- `categorize.mjs`: per-file deltas between two runs, used to explain changes.
- `steps.mjs`: analysis and exported topology after each repair step, for one file.
- `ddmin-roundtrip.mjs`: shrinks a failing STL to the few triangles that still fail. The two fixtures in `__tests__/fixtures/round-trip-*.stl` came from it.
- `native/`: the AddressSanitizer harness (`build.sh`, `main-full.cpp`, `sweep.sh`).
- Lists: `all.txt` (898 files: 81 local and 817 Thingi10K), `local.txt`, `thingi.txt`, `focus.txt`, `big.txt` (the 6.8M-triangle model).

## Results

`results/` keeps the 0.6.1 baseline and the final 0.7.0 run (`0.6.1-all`, `0.6.1-big`, `0.7.0-all`, `0.7.0-big`), gzipped (`gunzip -k` before use).

| | 0.6.1 | 0.7.0 |
|---|---|---|
| Round trip: analysis of the reloaded export differs from analysis after repair | 421 of 898 (25 of the 81 local) | 0 of 898 |
| Same, in OBJ and PLY | failures in all three | 0 |
| Export has more open edges than the upload (STL inputs) | 22 | 0 |
| Export has more non-manifold edges than the upload | 295 | 86 |
| Open uploads that come out closed | 351 of 403 | 359 of 403 |
| Crashes, timeouts, connectivity rebuilds | 0 | 0 |
| 6.8M-triangle model | closed in, closed out | closed in, closed out; split no longer drops 1.29M triangles; round trip equal |
| AddressSanitizer sweep, 898 files | not run (two memory bugs, fixed in 0.7.0) | 898 clean (4 large files need a 90-minute timeout under ASan) |

The 86 exports with more non-manifold edges than the upload come from patches. A hole at a pinch point, or a hole next to a non-manifold edge, is closed even when that puts a third triangle on an edge. A closed file slices; an open one may not. None of the 86 has more open edges than its upload.

**Repairing the downloaded file again** changes the analysis on 65 files. It never adds an open edge to the export. On 18 files it closes more open edges. On 3 it lowers the non-manifold count. On 2 it only changes the triangle count by a few. The rest change only the zero-area triangle count.

**Files where 0.6.1's export was fully clean and 0.7.0's is not: 52.** Every one is closed in 0.7.0. 0.6.1 got there by dropping triangles at load. On a 4-triangle edge it dropped two, saw a hole, and filled it with different triangles, which happened to leave a clean edge. Some of the files lost most of their triangles (51472.stl: 6,222 → 2,000). 0.7.0 keeps the upload's own triangles, so the export keeps the upload's non-manifold edges. Only 2 of the 52 have more than the upload, feb-test2 (1 → 2) and 1038441 (31 → 34), and both had holes that are now closed. Going the other way, 193 files are fully clean in 0.7.0 and were not in 0.6.1.

## Every first-load difference, explained

The analysis of a freshly loaded file differs from 0.6.1 on 357 files:

- **353 keep the triangles 0.6.1 dropped.** 0.6.1's STL reader dropped every triangle `add_face()` refused. 0.7.0's face count equals the file's triangles minus the triangles with two corners at one position, and holes and non-manifold edges change to match.
- **3 have the same triangles, counted by position.** shower-piece.stl and prefill-shower-piece.stl: a hole loop that passes one position twice is two holes. feb-desk-clamp.repaired.stl: a vertex that is non-manifold in memory is not non-manifold by position, or the reverse.
- **1 is the Star Destroyer OBJ** (305,324 → 215,826 faces). OBJ now merges points by position as STL does, so 89,498 triangles with two corners at one position have no area and are skipped.
