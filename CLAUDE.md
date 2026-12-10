# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Shipping rule: a measured gain with no regression on any file, on any metric

A change to this engine ships only if it is a measured gain with no regression on any file, on any metric. If any file gets worse on any metric, stop: do not merge or publish, and report that file, the metric and the numbers to Anthony for a decision.

The measurement is taken on the exported file, read by position as a slicer reads it (`research/2026-12-03-orientation/`: open edges, edges with 3 or more triangles, wrong-way edges, triangles, volume, parts, holes, zero-area triangles, non-finite coordinates), in STL, OBJ and PLY, on the full corpus (the 898 files in `all.txt` there) and the fixtures, against the live npm version and the one before it. The engine's own analysis numbers are never enough evidence.

Repair time is one of the metrics. `gate.mjs` there compares the time of the five Auto Repair calls on every file against the live version: a file more than 25% and more than 250 ms slower is timed again alone, best of three, and fails if it is still over both; a file that reaches justfixstl.com's 300-second limit fails outright. The gate prints total and mean repair time for both engines.

Every release also runs the native assertion build (`research/2026-12-09-repair-speed/native-build.sh`, `nsweep.sh`) over the corpus and the damaged set (1,620 damaged variants of small corpus files, `make-damaged.mjs` there). It must stop on no file: an assertion means the engine used a vertex or array slot that does not exist.

Why: 0.7.0 stopped turning flipped triangles around, which 0.6.1 did. Its release gate checked that the engine's analysis didn't get worse, and the analysis never saw the problem: `flippedNormalCount` read 0 before and after repair on both versions while the exported file had wrong-way edges. A justfixstl.com user reported the repaired file "still is unprintable".

Why time and the assertion build: 0.7.0 re-indexed the whole mesh after every single fix, so on justfixstl.com 8.8% of repairs failed on 0.7.0 and 5.6% on 0.8.0 (0.4% on 0.6.1), nearly all at the 300-second limit, and no release check measured time. The same two releases read memory out of bounds on damaged files the corpus does not contain; the damaged set found it. Both fixed in 0.8.1.

## Project Overview

Client-side 3D mesh repair and decimation library. PMP Library (C++) compiled to WebAssembly via Emscripten, with TypeScript API for browser use. Supports STL/OBJ/OFF/PLY import and export, mesh analysis, automated repair pipeline, and QEM mesh decimation.

## Build Commands

```bash
# First-time setup: install Emscripten SDK
bash scripts/install-emsdk.sh

# Build WASM (C++ → dist/meshfix-core.js + .wasm)
bash scripts/build-wasm.sh

# Build TypeScript (src/ → dist/)
npm run build:ts

# Full build (WASM + TypeScript)
npm run build

# Clean rebuild (needed when compile flags change)
rm -rf build && bash scripts/build-wasm.sh

# Serve for testing (tests are browser-based HTML pages)
npm run serve
# Then open http://localhost:8080/tests/index.html

# Release: follow RELEASING.md step by step. Never hand-edit the version, never --ignore-scripts.
# preversion (scripts/release-check.mjs) checks npm login, clean synced master, changelog heading,
# README coverage, clean rebuild + tests and the package file list; postversion pushes commit + tag.
npm login && npm whoami   # first, if whoami fails (401 = expired login)
npm version minor         # or patch / major
# wait for CI green on the release commit, then:
npm publish               # prepublishOnly (scripts/publish-guard.mjs) refuses unless HEAD is the tag, CI passed, not yet published
npm run verify-published  # registry has it as latest, bytes match local dist/, engine smoke test
```

## Testing

Tests run in the browser, not Node.js. Start the dev server with `npm run serve`, then:
- `tests/index.html` — hub page linking to all test pages
- `tests/main-tests.html` — automated main-thread tests (28 tests)
- `tests/worker-tests.html` — automated worker tests (25 tests)
- `tests/demo.html` — interactive demo with 3D viewport

## Architecture

**C++ layer** (`cpp/bindings.cpp`): Single file containing all Embind bindings, mesh I/O, analysis, repair operations, and render data export. Uses PMP Library for half-edge mesh data structure and geometry processing. Custom `read_stl_robust()` wraps `add_face()` in try-catch to skip non-manifold faces instead of aborting.

**TypeScript layer** (`src/`): Two parallel APIs — `MeshFix` (synchronous, main thread) and `MeshFixWorker` (async, Web Worker). Both expose identical operations: analyze, weld, removeDegenerates, fixNormals, fillHoles, splitVertices, repair, exportMesh, toRenderData.

**Key data flow**: JS writes file bytes to Emscripten MEMFS → C++ reads via file path → processes mesh → writes results back to MEMFS → JS reads output. Render data uses a packed binary format: `[uint32 nV][uint32 nIdx][float32 positions][float32 normals][uint32 indices][uint8 faceFlags]`.

**Worker communication**: `worker-bridge.ts` provides promise-based RPC over `postMessage`. `worker.ts` is a classic worker script (no import/export). `worker-client.ts` wraps the bridge in the `MeshFixWorker` class.

**Repair pipeline order**: weld → splitVertices → fillHoles → removeDegenerates → fixNormals. Order matters: removeDegenerates collapses or flips zero-area triangles (never deletes), so it runs after fillHoles to stitch the zero-area triangles a slit seam is sealed with; fixNormals must run last to orient newly-closed components. fixNormals first turns flipped triangles by position (`orientFaces()`, kept only where it lowers a part's wrong-way edges) and, if it turned any, reruns fill and removeDegenerates with their last settings, since a flipped triangle hides the holes and zero-area triangles beside it. Turning before the fill instead was measured worse (open edges up on 11 files).

## Key Files

| File | Purpose |
|------|---------|
| `cpp/bindings.cpp` | All C++ logic: Embind bindings, I/O, analysis, repairs |
| `cpp/CMakeLists.txt` | WASM build config with critical flags |
| `src/index.ts` | MeshFix class (main thread API) + re-exports + resolveDecimateTarget() |
| `src/types.ts` | TypeScript interfaces (MeshStats, MeshAnalysis, RenderData, etc.) |
| `src/worker-client.ts` | MeshFixWorker class (async worker API) |
| `src/worker-bridge.ts` | Promise-based postMessage RPC |
| `src/worker.ts` | Worker script (classic, no import/export) |
| `src/issues.ts` | buildIssues() — shared issue detection logic |

## Design Decisions

- **Single C++ file**: All logic in `cpp/bindings.cpp` — Embind bindings, I/O, analysis, repairs, render data. No separate `.h/.cpp` modules.
- **Flat C++ structs, not vectors**: Embind `register_vector` is clunky. C++ returns flat int fields (`nonManifoldVertexCount`, etc.); TypeScript's `buildIssues()` maps these to `MeshIssue[]`.
- **The readers never drop a triangle**: STL, OBJ and PLY all merge points by exact position (`FaceList::mergeByPosition()` for OBJ/PLY) and go through `buildFaces()`. Closed fans meeting at one vertex get their own vertex copy; a face `add_face()` still refuses gets new copies of the conflicting corners, so it is kept as a separate patch. An STL stores positions only, so those copies merge again when the exported file is reloaded.
- **Topology is judged by position, as a slicer sees it**: `nonManifoldEdgeCount` counts edges (by exact float position) with more than two triangles; a boundary edge is open only if its position pair has fewer than two triangles (`openBoundaryMask()`; this includes a second edge `add_face()` can leave between the same two vertices), and holes, `boundaryEdges`, `isWatertight`, `fillHoles()` and `describeHoles()` use that. After fill, removeDegenerates and fixNormals the mesh is rebuilt by position (`rebuildByPosition()`), so what the analysis reports is what a reload of the exported file reports. Harness: `research/2026-12-02-stl-round-trip/`.
- **The positional edge index is kept up to date, not reloaded**: during fill and removeDegenerates, `posEdgeFaces()` answers from `fillPosEdges_`, which each collapse and each fill triangle with a copied corner updates in place. Reloading it (`loadPositionalEdges()`: sort every vertex, scan every edge) after each fix made repair time grow with mesh size × number of fixes (0.7.0, 0.8.0). Only a copied corner that `nonManifoldVertexMask()` flags, and whose position was not shared before, falls back to the reload. A native build with `-DMF_VERIFY` compares the kept index with a fresh one after every update.
- **`buildFaces()` asks `passes()` before `add_face()`**: a thrown C++ exception is slow in WASM, and a rebuild used to throw one per refused triangle.
- **Fill prefers a clean patch, but always closes**: the triangulation penalizes chords that already exist by position, but that patch is used only when it is no larger in area than the plain one (a larger one slopes across the model); otherwise the hole is closed anyway, even if an edge ends up with three triangles. A triangle `add_face()` refuses gets copies of the conflicting corners. Merging by position after a pass can expose new loops, so `fillHolesEx()` runs up to two more passes. A closed file slices; an open one may not.
- **removeDegenerates() never opens the file**: duplicates are dropped by position only when no edge is left with one triangle; the whole step is redone keeping duplicates, then undone, if the open-edge count rose.
- **`mesh_.position(v)` is a reference into a property array**: copy it before `mesh_.add_vertex()`, which can reallocate (an ASan use-after-free, fixed 2026-12-02). Native ASan harness: `research/2026-12-02-stl-round-trip/`.
- **PMP's `is_manifold(v)` misses hidden bowties**: it circles from `halfedge(v)` and never sees a second fan the rotation cannot reach. `nonManifoldVertexMask()` (global incoming-halfedge count vs. rotation count) is the test used by analysis, `splitVertices()` and the collapse guard. Such vertices are why a boundary loop can pass through one vertex twice and why `pmp::collapse()` beside one leaves stale handles.
- **Every repair op audits the half-edge structure** (`auditConnectivity()`): `pmp::add_face()` accepts a repeated-vertex triangle and `delete_face()` on a non-manifold mesh leaves stale vertex handles, both without throwing; either hangs the next circulator or traps. The audit rebuilds from valid faces if it fails; `connectivityRebuilds()` should stay 0.
- **Never `delete_face()` in place on a possibly non-manifold mesh**: rebuild from the kept faces instead (weld, split, fixNormals, duplicate removal and the fill's flap removal all do; the flap removal did delete in place in 0.7.0 and 0.8.0 and read a deleted vertex, `__tests__/fixtures/flap-hidden-fan.stl`). Degenerate triangles are collapsed, flipped or re-triangulated, not deleted, and never in a way that moves geometry.
- **Wild test corpus**: Thingi10K (Hugging Face, per-file download) plus a native build of the pipeline with PMP asserts live — see `research/2026-09-23-repair-batch/`. The local 60-model corpus never reproduced the production hang; 217 wild files did in minutes.
- **PMP v3.0.0 has no `connected_components()`**: Implemented via BFS with `face_property<int>`.
- **Worker is stateful**: Holds persistent `analyzer` instance with sequential message processing. ArrayBuffers are transferred (zero-copy, detached after send).
- **Test shapes**: Built-in shapes generated in C++ — `icosphere`, `torus`, `tetrahedron`, `bowtie` (two open triangle fans sharing a vertex).

## Critical Build Details

- **PMP Library v3.0.0** as git submodule at `third_party/pmp-library/` — requires C++20
- **Emscripten 5.0.1** pinned in `scripts/install-emsdk.sh` (`./emsdk install 5.0.1`); installed locally at `./emsdk/` (gitignored)
- `-fexceptions` must be on BOTH compile and link flags (PMP's setting doesn't propagate)
- `-sEXPORT_EXCEPTION_HANDLING_HELPERS=1` required for `getExceptionMessage()` in JS
- `-sEXPORTED_RUNTIME_METHODS=['FS','getExceptionMessage']` exposes both FS and exception helpers
- CMake flag is `PMP_BUILD_VIEWERS` (not `PMP_BUILD_VIS`)
- PMP's `--no-heap-copy` flag removed (deprecated in Emscripten 5.x)
- Root `package.json` has `"type": "module"` — browser works fine, Node.js ESM may conflict
- PMP's `fill_hole()` not used (its Delaunay refinement crashes in WASM on complex boundaries); loops are filled with a minimum-weight triangulation (`minWeightTriangulation()`, O(n³), n ≤ 200) after being split into simple sub-loops
- WASM output: ~110KB JS + ~739KB WASM
