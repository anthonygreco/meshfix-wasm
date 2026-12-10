# Changelog

## 0.8.1

This is a repair release for 0.7.0 and 0.8.0. If you are on either, upgrade.

It is the third release since December 3, and all three are one change and its two corrections:

- **0.7.0** (December 3) changed how files are read and how topology is counted, so that a repaired file loads back as repaired. It had three faults no release check caught.
- **0.8.0** (December 3) fixed the first: 0.7.0 had stopped turning flipped triangles around.
- **0.8.1** fixes the other two, which 0.8.0 still had: repair became much slower on files that need many fixes, and the fill read memory out of bounds on some heavily damaged files.

Each correction also added the release check that would have caught its fault: 0.8.0 measures the exported file instead of trusting the engine's own analysis, and 0.8.1 adds repair time and a memory-assertion build run over a set of deliberately damaged files.

Repair is fast again, and a memory bug in the fill is fixed. No API change. On every file where 0.8.0 worked correctly the repaired file is byte for byte the one 0.8.0 produced.

On justfixstl.com 8.8% of Auto Repairs failed on 0.7.0 and 5.6% on 0.8.0, against 0.4% on 0.6.1; nearly all of them ran into the site's 300-second limit.

- **The index of edges by position is kept up to date instead of reloaded.** 0.7.0 added it so the fill and `removeDegenerates()` could ask how many triangles the exported file has on an edge, and reloaded all of it (every vertex sorted, every edge scanned) after each collapsed triangle and each fill triangle that needed a copied corner. Repair time grew with mesh size × number of fixes: a 371,148-triangle file with 3,007 collapses took 6.7 s on 0.6.1 and over 300 s on 0.7.0 and 0.8.0. Each fix now updates only the entries it touched. That file takes 5.6 s.
- **Rebuilds are cheaper.** The rebuild by position after fill, `removeDegenerates()` and `fixNormals()` no longer throws and catches a C++ exception for every triangle `add_face()` refuses (it asks first), and it, duplicate removal and the position ids use hash tables in place of ordered trees.
- **Out-of-bounds read in `fillHoles()` fixed (in 0.7.0 and 0.8.0).** Two places. The fill removed lone "flap" triangles with `delete_face()`; when a flap's corner also carried a fan of triangles PMP's rotation cannot reach, the corner was marked deleted while those triangles still used it, and the rebuild that followed read a vertex that was gone. And a boundary loop passing through a corner copy made earlier in the same pass was split on position ids read from beyond the end of their array. Flaps are now left out of the rebuild instead of deleted in place, and the ids are loaded before a loop is split. None of the 898 corpus files triggers either. On a set of 1,620 deliberately damaged files (triangles deleted, flipped, duplicated, coordinates snapped to a grid), a native build with assertions stopped on 164 with 0.8.0 and on none now; 0.8.0's repaired STL had corners at positions the upload does not contain on 158 of those.

Measured on the exported files (`research/2026-12-09-repair-speed/`, `research/2026-12-03-orientation/`), 0.8.0 and 0.8.1 run side by side. 898-file corpus: the repaired STL, OBJ and PLY are byte-identical to 0.8.0's on every file, so every exported-file metric is unchanged; repair time in total 1,385 s → 758 s, mean 1.54 s → 0.84 s, slowest file 312 s → 72 s, and no file flagged slower. The 6.8M-triangle model: identical export, 98 s → 73 s. Damaged set: identical export on 1,459 of 1,620; the 160 that differ are all files on which 0.8.0 read out of bounds (one more did not finish on 0.8.0), and they differ in both directions, since 0.8.0's result there depended on leftover memory.

The typical file is still about as fast as on 0.8.0 (median 0.32 s → 0.26 s), and slower than on 0.6.1: keeping every triangle at load and rebuilding by position after three steps is work 0.6.1 did not do.

Repair time is now part of the release gate, with the assertion build over the corpus and the damaged set (`RELEASING.md`, `CLAUDE.md`).

New tests: `memory-safety.test.ts` with two fixtures shrunk from the damaged set (`flap-hidden-fan.stl`, 38 triangles; `fill-copy-loop.stl`, 130): every corner of the repaired file is at a position of the upload, and the same upload repairs to the same bytes twice.

## 0.8.0

Repair turns flipped triangles around again. 0.7.0 stopped doing it: its reader gives a triangle stored the wrong way round its own copies of its corners, which cut it off from its neighbours, so `fixNormals()` saw it as a separate one-triangle part, left it as it was, and `flippedNormalCount` read 0 while the exported file still had it facing the wrong way. A justfixstl.com user reported the repaired file "still is unprintable". 0.6.1 did turn them.

- **`fixNormals()` first turns each triangle that disagrees with its neighbours**, judged by position as a slicer reads the file. It walks from triangle to triangle across edges with exactly two triangles (never across an edge with three or more), turns the smaller side of each part so the result does not depend on the order of the file, and rebuilds by position so the turned triangles join their neighbours again. A part is turned only if that leaves it with fewer wrong-way edges (two triangles running along an edge in the same direction); a surface that cannot face one way, like a Möbius strip, stays as uploaded. Then inside-out parts are turned outward as before. This runs in `MeshFix.repair()`, `MeshFixWorker.repair()`, the C++ `repair()` and the fill-features path, all of which end in `fixNormals()`.
- **After turning, fill and `removeDegenerates()` run again** with the settings they were last called with. A flipped triangle hides the holes and zero-area triangles beside it from those steps; without this a second repair of the downloaded file found and fixed them.
- **`flippedNormalCount` counts these triangles**, so the analysis on load reports what repair turns.

Measured on the exported files, read by position (`research/2026-12-03-orientation/`), on the 898-file corpus against 0.6.1 and 0.7.0, in STL, OBJ and PLY. Files whose repaired STL has a wrong-way edge: 0.6.1 0, 0.7.0 69, 0.8.0 5; wrong-way edges in total: 0, 10,063, 74. On the seven new sphere fixtures (one to 36 flipped triangles, with and without holes) every path exports the closed sphere with no wrong-way edge. Against 0.7.0, 12 files end with fewer open edges and 2 more are closed; no file has more open edges, holes, parts or wrong-way edges. The 5 files still with wrong-way edges are uploads that cannot face one way without changing the shape; 0.6.1 reached 0 on them only by leaving 10 to 201 edges with three triangles, and 0.8.0 leaves no more wrong-way edges than 0.7.0 on any of them. Closing the holes that turning uncovers adds a few edges with three triangles (at most 2% more than 0.7.0, on 13 files, each also with fewer wrong-way and open edges) and one or two zero-area triangles on 4 of them; Anthony accepted both trades on 2026-12-03, recorded in the gate script.

Releases now ship only a measured gain with no regression on any file, on any metric, measured on the exported file (`RELEASING.md`, `CLAUDE.md`).

New tests: `orientation.test.ts` (the sphere fixtures through the site path, the fill-features path and the C++ `repair()`; analysis on load; export with no repair keeps every triangle's direction; repairing twice changes nothing), and a `MeshFixWorker.repair()` case in `worker.test.ts`.
### API additions

- `FixNormalsResult.facesReoriented`: triangles turned to agree with their part.

## 0.7.0

A repaired file now loads back as repaired. On justfixstl.com a repaired STL, uploaded again, showed the same defects: the STL reader dropped every triangle `add_face()` refused and reported the gaps as holes and the edges as non-manifold, and `fillHoles()` put a third triangle on edges at pinch points. Measured on 898 files (81 local models and 817 from Thingi10K, `research/2026-12-02-stl-round-trip/`), repair → export → reload gave a different analysis on 421 files with 0.6.1 (25 of the 81 local), and on 0 now, in STL, OBJ and PLY alike.

- **No triangle is dropped at load.** STL, OBJ and PLY are read the same way: points at one position are one vertex, closed fans meeting at a vertex get their own copy of it, and a triangle `add_face()` refuses is kept with copies of its conflicting corners. OBJ and PLY now merge points by position as STL does. Only triangles with two corners at the same position (no area, no edges) are skipped, as before; the Star Destroyer OBJ has 89,498 of them.
- **Topology is counted as a slicer sees the file.** `nonManifoldEdgeCount` is edges, by position, with more than two triangles (it was faces the reader had skipped). Holes, `boundaryEdges` and `isWatertight` count an edge as open only if it has one triangle by position, and `connectedComponents` counts pieces that share an edge by position as one. The issue message reads "edge(s) shared by more than two triangles".
- **Repair steps leave the mesh as its exported file reloads.** After fill, removeDegenerates and fixNormals the mesh is rebuilt by position, so the analysis after repair is what loading the downloaded file reports.
- **Pinched holes are filled side by side.** A loop that passes the same position twice is split there and each side filled on its own. The fill prefers triangles that add no third triangle to an existing edge, but only when that patch is no larger than the plain one (a larger one slopes across the model: car-phone-holder-test.stl lost 7% of its volume to a 3 mm ramp). Otherwise the hole is still closed, as 0.6.1 closed it: a closed file slices, an open one may not. A patch triangle the mesh refuses gets copies of the conflicting corners, and holes exposed by the rebuild get up to two more passes.
- **`removeDegenerates()` never opens the file.** Duplicates are compared by position and one is dropped only when no edge is left with a single triangle; a collapse that would move a vertex with a copy at its position is refused. If the step still ends with more open edges than it started with, it is redone keeping duplicates, and undone if that is still worse.
- **Two memory bugs fixed, both in 0.6.1 too** (found with a native ASan build): `splitPinchedLoop()` read a hash-map entry it had just erased, so the fill could differ depending on what ran before it (80178.stl: closed, or 4 open edges, after an analysis call); and the fold fix in `removeDegenerates()` passed `position()` of a vertex, a reference into the array `add_vertex()` reallocates.
- **`splitVertices()` and `fixNormals()` no longer drop triangles.** Both rebuilt the mesh with plain `add_face()` and dropped every triangle it refused; on a 6.8M-triangle model split dropped 1.29M and opened 13,000 holes. They now rebuild the way the readers do, keeping every triangle.
- **Large files fit in memory.** The WASM heap may grow to 4 GB (it stopped at 2 GB, and a 6.8M-triangle model crashed in `fillHoles()`), and the canonical rebuild frees the old mesh before building the new one.
- **No phantom hole from a doubled edge.** When `add_face()` leaves two edges between the same two vertices, each with one triangle, that is one closed edge in the file; it was counted as open.
- OBJ export writes coordinates with `%.9g` (exact float), not `%.10f`, which rounded small coordinates.

Against 0.6.1 on the 897 STL inputs, judged on the downloaded file as a slicer reads it: files whose export has more open edges than the upload 22 → 0; more non-manifold edges than the upload 295 → 86 (patches at pinch points and on non-manifold input, which close the surface); open uploads that come out closed 351 → 359 of 403. Repairing the downloaded file a second time never adds an open edge; it changes the analysis on 65 files, 18 of which get more holes closed. A 6.8M-triangle model now goes through the whole repair, closed in and closed out. Every change in first-load analysis is explained in the research README: 353 files gain the triangles 0.6.1 dropped, 3 count holes and pinches by position, 1 is the OBJ above.

New tests: `round-trip.test.ts` (a pinched-hole fixture, a fin, and two two-triangle cases delta-debugged from 0.6.1 round-trip failures, each through STL, OBJ and PLY, plus repairing twice). `decimate-corruption.test.ts`: the reader no longer builds the hidden bowtie that test relied on, so it now checks the two closed fans are kept apart.

Releases now go through `RELEASING.md`: `npm version` runs `scripts/release-check.mjs` (npm login, clean synced master, changelog heading, README coverage, clean rebuild and tests, exact package contents) and `npm publish` runs `scripts/publish-guard.mjs` (HEAD is the pushed tag, CI passed, version not yet on npm); `npm run verify-published` checks what landed.

## 0.6.1

- **`MeshFixWorker.fillHoles(maxEdges, true)` fills designed openings again.** The worker called the raw `fillHoles(int)` binding with two arguments; embind drops the second without complaint, so `fillFeatures` never reached the engine. It now calls `fillHolesEx()`, as `MeshFix` does. Bore plate (`hole-classification.test.ts`): 0 of 2 loops filled before, 2 of 2 now.
- **`MeshFixWorker.describeHoles()` returns `HoleInfo[]`**, as typed, instead of the raw JSON string. Parsed in the worker, as `MeshFix.describeHoles()` does.
- **`dist/meshfix-core.cjs` is no longer shipped.** It was a stale file from an older build, left in `dist/` and packed into 0.6.0; nothing builds it, and requiring it fails with `LinkError: Import #25 module=env function=invoke_viiid` against the shipped `.wasm`. Use `dist/meshfix-core.js` (CommonJS via `dist/package.json`). `package.json` `files` now excludes `dist/*.cjs`.
- Tests through the worker: `__tests__/worker.test.ts` runs the real `MeshFixWorker`, bridge and `dist/worker.js` with only the thread faked (messages go through `structuredClone`), and `tests/worker-tests.html` has the same two checks in a real browser Worker. Both fail on the 0.6.0 worker.

Unchanged, on measurement: `fillHoles()` still skips a loop over `maxEdges` (`holesSkipped`) before the designed-opening test, so an oversize designed loop is reported as an unfilled hole rather than in `holesSkippedAsFeature`. Neither kind is filled, so this is only the label. Classifying oversize loops too was measured over the site's auto-repair path (weld → split → fill at the default 100 edges) on the local corpus (61 files), the wild sample (217) and the held-out set (300): 581 loops over 100 edges in 28 files, 18 of them classified as deliberate, in 12 files; 4 files would change from "unfixed holes" to "open by design". Two of those four are 46025, which the classifier's own measurement puts on a solid (shell thickness 0.33, above the 0.15–0.31 measured for solids missing a face; it matches the round-opening rule, which has no solid check), and 66375, which is already cited in `looksDeliberate()` for round wire ends mistaken for bores. Relabelling would tell the user a damaged model is fine in half the cases it touches, so the order stays. Script and per-file results: `research/2026-09-25-oversize-loops/`.

## 0.6.0

Repair pipeline overhaul, driven by the 2026-09-23 study in `research/2026-09-23-repair-batch/` (GA4, a 217-model Thingiverse sample, and a native build of the pipeline with PMP's asserts live).

- **The 300s repair timeout is fixed.** `fillHoles()` handed `pmp::add_face()` a triangle with a repeated vertex whenever a boundary loop passed through the same vertex twice; PMP accepts that without throwing and links a face whose ring never closes, so the next face circulator — `fixNormals()`, `getAnalysis()`, PMP's own `add_face()` — spun forever. In production this was 285 of 2,936 repairs since Sep 2 (22–27% of repairs on meshes with 7+ issue categories), all desktop, none under 10k faces. Such loops are now split into simple sub-loops before filling, and no triangle with a repeated vertex ever reaches PMP. The vertices behind it — a second fan that PMP's vertex rotation never reaches, so `is_manifold()` calls the vertex manifold — are now found by a global test (`nonManifoldVertexMask()`), reported by the analysis, and split by `splitVertices()`, whose fans are clustered by face adjacency instead of by walking the rotation. Fixture: `__tests__/fixtures/pinched-boundary-loop.stl` (13 faces from Thingiverse 197005).
- **"memory access out of bounds" traps are fixed.** `removeDegenerates()` deleted faces in place with `pmp::delete_face()`, which on a non-manifold mesh leaves halfedges pointing at vertices `garbage_collection()` then removes. It now rebuilds from the surviving faces, the path weld and split already used. Fixtures: `stale-vertex-handles.stl`, `stale-vertex-handles-2.stl` (8 and 9 faces from Thingiverse 815482 and 73177).
- **Every repair operation audits the half-edge structure when it finishes** (`connectivityIsValid()`, now also checking halfedge links, vertex rotations and boundary chains) and rebuilds from the valid faces if it fails, so no later call can hang or trap. `connectivityRebuilds()` and `facesDroppedByAudit()` report whether that ever happened; on 277 test files it never does. The four unguarded traversal loops in the analysis and split have step caps.
- **Weld is a no-op on a closed mesh.** It has no gap to close; merging two interior vertices within epsilon only pinches the surface, which `add_face()` refuses, tearing it open (organizer.stl: one merge, six faces lost, watertight → open).
- **Holes are filled with a minimum-weight triangulation** (Barequet–Sharir, O(n³), loops up to 200 edges) instead of a fan. A fan failed whenever a chord from its apex was already an interior edge and produced a zero-area triangle whenever three boundary vertices were collinear. On the wild sample, open inputs closed by repair went from 25 to 108 of 136, and boundary loops left after repair from 3,019 to 86.
- **Degenerate triangles are collapsed, flipped or re-triangulated, never deleted, and never in a way that moves geometry.** Deleting a zero-area face opened holes (one wild model went 23 → 113). A needle collapses its shortest edge; a cap flips its longest edge or has the face across it re-triangulated through the middle vertex (the T-junction stitch). `removeDegenerates()` now runs after the fill, on closed meshes too. Both halves of a duplicate "pillow" are dropped. Leftover zero-area triangles on the wild sample: 50,777 → 5,779 (they are cosmetic; on 5 of 217 files the count is higher than before because far more loops now get filled and some slit fills cannot be resolved without moving geometry).
- **The hole classifier no longer refuses a solid missing one face.** The "outer edge of an open shell" exemption (loop ≥ 60% of the model diagonal) also matched a box or prism with an end cap dropped by a boolean, and left it open — four of sixty local models regressed this way in 0.5.0. The exemption now also requires the loop's component to lie within 0.10 × diameter of the loop's plane and to enclose a mean thickness under 0.02 × diameter when capped; measured shells sit at 0.01–0.08 and solids at 0.15–0.31. The round-opening rule needs the opening to be at least 2% of the model diagonal, so a finely tessellated pinprick at the tip of a cone is no longer kept open. `HoleInfo` gains `shellDepth` and `shellThickness`.
- **`fixNormals()` no longer turns an internal cavity into a solid.** A closed shell nested inside another (ray-parity test, bounding-box prefiltered) keeps facing inward; dugout-bottom.stl kept its 3,024 mm³ void instead of gaining it as volume. Signed volumes are summed in double about a point on the component, so folded zero-volume sheets are no longer flipped back and forth on rounding noise; the analysis's `flippedNormalCount` uses the same test, so what it reports is what `fixNormals()` fixes.
- **Lone flaps are dropped rather than sealed** into a zero-thickness pillow (`FillHolesResult.flapsRemoved`), and duplicate pillows lose both halves.
- Repair pipeline order is now weld → splitVertices → fillHoles → removeDegenerates → fixNormals, and the watertight guard on `removeDegenerates` in `MeshFix.repair()` / `MeshFixWorker.repair()` is gone (it is safe on a closed mesh now). `RepairResult.removeDegenerates` is never `null`.
- 22 new tests: `repair-integrity.test.ts`, and four in `hole-classification.test.ts`.

Follow-up, 2026-09-24 (the seven files that ended with more zero-area triangles than 0.5.0: fan.stl, connector.stl, test2.stl, Thingiverse 697602, 73177, 41939, 66375, 815482):

- **Zero-area triangles are now measured correctly.** `pmp::face_area()` sums the cross products of the absolute positions in float, so for a small face far from the origin the true area is lost in the rounding of terms the size of |p|²: on Thingiverse 815482 (coordinates ~50, triangles 0.003 wide) it returned exactly 0 for triangles whose area is 3.5e-6, and several times the true area for their neighbours. Every zero-area decision — `degenerateTriangleCount`, the render-data degenerate flag, and what `removeDegenerates()` works on — now uses the edge vectors about the face's first vertex in double. The raw file 73177 reported 2,384 zero-area triangles and has 0; 815482 reported 321 and has 0. Most of what the committed build left on those files, and most of what it "fixed" on them, was this: real triangles being flipped and collapsed because they computed as zero.
- **A slit seam is stitched to zero.** `removeDegenerates()` cycled on a chain of collinear fill triangles — flipping the middle vertex of one across into the next and back, fan.stl went 8 → 9 → 8 leftovers for ever, because a triangle whose three vertices lie on one line comes out with an area of 0 or a few float ulps at random and only the exact zeros were being worked on. A triangle now counts as collinear when its apex sits within four ulps of the coordinates of its longest side; a cap whose neighbour across that side is itself collinear waits, so a chain is eaten from its ends where it borders the real surface, one triangle per pass, and a fix is only made when both triangles it produces have area. Two fill triangles that share their common longest edge (both apexes inside it) are flipped to the strictly shorter chord so they can reach the surface. fan.stl, connector.stl, test2.stl: 0 zero-area triangles (were 9, 22, 6), volumes unchanged to the last digit.
- **A zero-area triangle on a fold is resolved.** Where the edge M–D already exists and one half, (M, B, D) or (A, M, D), is already a face, that face coincides with half of the face across, wound the other way — the seam where two surfaces overlap. The cap, the face across and that layer go and only the missing half is added; the fourth vertex, which had no other face, goes with them. Nothing moves and the signed volume is unchanged. A restore-on-failure guard stays, and re-creates the dropped vertex if `pmp::delete_face()` had marked it deleted, since adding a face on a deleted vertex corrupts the mesh.
- **No repair moves a vertex any more.** A needle used to be collapsed along its shortest edge whatever that edge's length; with the area measured correctly that reached needles with 1–3 unit edges on Thingiverse 41086 and cost 0.3% of its volume, and the committed build had already changed the volume of watertight 51354, 51355, 138194 and 78618 the same way (+0.06%, +0.06%, +0.01%, −0.02%). A collinear triangle is now first handed across its longest edge, which moves nothing, and collapsed only when the edge is under 1e-4 of the model diagonal. Every watertight input in the wild sample now keeps its volume exactly; the price is that a needle neither can resolve is left (138194 keeps 15).
- 3 new tests in `repair-integrity.test.ts`: the interleaved slit seam, the fold, and a 0.003 mm part 64 mm from the origin.

Measured on the 217-model wild sample against the committed build: zero-area triangles left 5,779 → 67 (exact count on the exported meshes: 914 → 67; counted PMP's way the final build leaves 42,856 against 5,878, real triangles the old formula misreads), holes left 86 → 86, open inputs closed 108/136 → 108/136, watertight inputs keeping their volume 76/80 → 80/80. Component counts rise on five files (73177 29 → 31, 135793 2 → 3, 197005 13 → 14, 441709 21 → 22, 85537 155 → 156) because the committed build collapsed away specks of 2–8 real triangles (areas 1e-6 to 1e-4) that computed as zero; they are kept now. Held-out check on 300 Thingi10K models never used before, an ASan/UBSan sweep of them, and 300 randomly damaged wild files: `research/2026-09-23-repair-batch/RESULTS.md`.

Measured on the 217-model wild sample (native build): repairs ending worse than input 41 → 0, hangs 1 → 0, structural corruption 3 → 0 files, watertight inputs kept watertight 80/80 with their volumes unchanged, component count never up. On the 60-model local corpus through the site's exact path against 0.5.0: 21 files better, 32 unchanged, none lost watertightness or gained holes; the only counts that rose are zero-area triangles on connector.stl (16 → 22, now watertight) and organizer.stl (0 → 1, no longer torn open). The full test matrix — vitest, the ASan/UBSan native build over the local corpus, the connectivity audit after every step over every file — is in `research/2026-09-23-repair-batch/native/`.

### API additions

- `connectivityRebuilds(): number`, `facesDroppedByAudit(): number` on `MeshFix`, `MeshFixWorker` and the raw `MeshAnalyzer`
- `FillHolesResult.flapsRemoved`
- `HoleInfo.shellDepth`, `HoleInfo.shellThickness`

### Behaviour changes

- `removeDegenerates()` no longer deletes zero-area faces; `degenerateRemoved` counts triangles collapsed, flipped or re-triangulated away. A face none of those can handle is left as it was.
- `weldVertices()` returns immediately on a mesh with no boundary edges.
- `fillHoles()` fills loops it used to skip (solids missing a face, tiny openings) and refuses to seal a lone flap.
- `fixNormals()` leaves nested inward-facing shells and zero-volume sheets alone.
- `nonManifoldVertexCount` can be higher than before on the same mesh: it now includes vertices PMP's own test could not see.

## 0.5.0

Three defects found from JustFixSTL user reports and GA4 telemetry.

- **Decimation no longer kills the engine.** `pmp::decimate()` can return normally having left faces that reference vertices its own `garbage_collection()` removed. This module ships `-O2` with `NDEBUG`, so PMP's `assert(idx < data_.size())` in `PropertyArray::operator[]` is compiled out, and the next traversal to read a vertex position — `getAnalysis()`, `writeRenderData()`, the exporters — indexes past the end of the property array. When the stale index falls outside linear memory that is a WASM trap, which aborts the *whole module*: every later call on the instance fails and the engine is dead until the page reloads. `decimate()` now validates connectivity before returning and rebuilds the mesh from its valid faces when needed, reporting the count in the new `DecimateResult.facesDropped`. Reproduced from a real file (20,334 triangles, delta-debugged to 13 — `__tests__/fixtures/corrupting-decimate.stl`) and corroborated by GA4, where 276 of 1,740 decimate attempts over 90 days ended in a WASM abort, the failure rate climbing from 2.0% under 1k faces to 30.6% at 100–250k.
- **NaN and infinite coordinates are rejected at import.** `CompareVec3`, the STL weld map's comparator, orders with `<`, and every comparison against NaN is false — so a NaN key compares equivalent to whatever it meets in the tree, violating `std::map`'s ordering requirement and welding unrelated positions together. A sphere carrying NaN on one triangle in 23 collapsed to a single vertex and zero faces, and still reported a successful load. Non-finite values also survived load, repair and export intact, giving the downloaded file an infinite bounding box that slicers reject as larger than the build volume. The STL and PLY readers now drop such triangles at source, PMP-read formats (OBJ, OFF) are swept after load, and the count is available from `nonFiniteFacesRemoved()`. A file with no finite faces now fails to load rather than loading empty.
- **`fillHoles()` no longer seals deliberate geometry.** It filled every boundary loop under `maxEdges`, which is a size test, not an intent test — harmless on a watertight solid, where a designed bore is closed geometry and never a boundary loop, and wrong on an open shell, where a bore, a slot and the part's own outer perimeter all are. Loops that are unmistakably machined openings (large, flat, round), or that span most of the model (an open shell's outer edge), are now left alone and counted in `FillHolesResult.holesSkippedAsFeature`. The thresholds are deliberately lopsided — leaving real damage unfilled is a worse failure than filling a feature, and filling everything is what the old behaviour did — so on the labelled test corpus this fills 7/7 damage cases (0 missed) while preserving 10/13 features, against 0/13 before. `fillHolesEx(maxEdges, fillFeatures)` overrides the decision, and `describeHoles()` returns the per-loop measurements behind it, so a caller can show the user what was kept and offer to fill it anyway.
- **PLY face indices are bounds-checked.** A face naming a vertex index the file does not define read past the end of the vertex vector.
- 19 new tests: `decimate-corruption.test.ts`, `non-finite.test.ts`, `hole-classification.test.ts`.

### API additions

- `DecimateResult.facesDropped`
- `FillHolesResult.holesSkippedAsFeature`
- `fillHoles(maxEdges, fillFeatures)` on `MeshFix` and `MeshFixWorker`
- `describeHoles(): HoleInfo[]`, and the `HoleInfo` type
- `nonFiniteFacesRemoved(): number`

`fillHoles()` changes behaviour by default: a caller relying on every boundary loop being filled should now pass `fillFeatures: true`.

## 0.3.0

- **Decimate**: `decimate(options)` reduces the triangle count of a mesh using PMP Library's QEM (Quadric Error Metric) decimator. Accepts `targetVertices`, `targetFaces` (converted via V = ⌈(F+4)/2⌉), or `targetRatio` (fraction of current vertex count). Optional quality constraints: `hausdorffError` (maximum deviation from original surface in model units — the print-tolerance bound), `normalDeviation` (max face-normal deviation in degrees), and `aspectRatio` (minimum triangle aspect ratio). Quads are auto-triangulated before decimation. Early stop (constraints prevent reaching target) is not an error — `reachedTarget: false` in the result indicates this. Exposed on `MeshFix` (sync), `MeshFixWorker` (async), and the raw `MeshAnalyzer` Embind class.
- **High-poly test shapes**: `loadTestShape("icosphereN")` now accepts levels 0–7 (e.g. `"icosphere6"` = 81,920 faces, `"icosphere7"` = 327,680 faces). Bare `"icosphere"` stays level 3 for back-compat.
- WASM binary grows ~162KB (decimation.cpp + triangulation.cpp linked in).
- 34 new tests: 15 in `decimate.test.ts`, 2 in `decimate-stress.test.ts` (icosphere6 default; icosphere7 gated on `MESHFIX_SLOW=1`), 8 in `decimate-spike.test.ts`, 1 in `shapes.test.ts`.

## 0.2.0

- **PLY import**: `loadFromFile("/tmp/input.ply")` now reads ASCII and binary PLY meshes via happly (header-only, MIT). Vertex colour properties (red/green/blue etc.) are accepted but discarded — geometry only. Use `colorsDropped()` to detect whether a file had colours.
- **PLY export**: `exportMesh("/tmp/out.ply")` produces a binary-LE PLY file with vertex positions and faces.
- **Scale**: `scale(factor: double)` multiplies all vertex positions by a scalar factor in-place. Returns false (and sets `getLastError()`) for non-positive factors or when no mesh is loaded.
- **Format-aware load (bug fix)**: `analyze()` and `analyzeDetailed()` in all APIs now accept an optional `format` parameter (`'stl'|'obj'|'off'|'ply'`, default `'stl'`). This fixes a live bug where OBJ and OFF files were written to `/tmp/input.stl` and therefore parsed as STL (producing empty meshes). All callers should pass the correct format.
- **`colorsDropped()` getter**: exposed on `MeshAnalyzer`, `MeshFix`, and `MeshFixWorker`. Returns `true` when the most recently loaded file had vertex colour data that was discarded.
- **`AnalysisResult.colorsDropped`**: `analyzeDetailed()` and `reanalyze()` now include `colorsDropped?: boolean` in their return value.
- Vendor happly (single header, `third_party/happly/happly.h`); WASM binary grows ~105KB.
- 17 new tests covering PLY round-trip, colour detection, format-aware load regression, and scale semantics.

## 0.1.2

- Pin Emscripten to 5.0.1 in `scripts/install-emsdk.sh` — previously used `latest`, which could silently change the compiled WASM across CI runs
- Bump devDependencies: vitest `^3.1.1` → `^4.1.8`, TypeScript `^5.3.0` → `^6.0.3`
- Update `tsconfig.json` `moduleResolution` from deprecated `node` to `bundler` (TypeScript 6 deprecates `node`/`node10`)
- Bump CI Node.js 20 → 22 LTS
- Update Three.js in demo from `0.170.0` → `0.184.0`

## 0.1.1

- Add wildcard subpath export (`"./dist/*"`) for deep imports

## 0.1.0

Initial release.

- STL, OBJ, and OFF import/export
- Mesh analysis: topology, geometry stats, issue detection
- Auto-repair pipeline: weld, remove degenerates, split vertices, fill holes, fix normals
- Web Worker support (`MeshFixWorker`) for non-blocking processing
- Main-thread API (`MeshFix`) for synchronous use
- Progress callbacks during repair
- Render data export for Three.js integration (positions, normals, indices, per-face issue flags)
