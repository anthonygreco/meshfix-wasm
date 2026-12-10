// One file through one engine. Prints one JSON line. Everything that decides the gate is measured
// on the files the engine writes (meshstats.mjs), not taken from the engine's analysis.
//
//   input        the uploaded file, measured
//   noRepair     load, then export STL with no repair (what scale and decimate download): measured,
//                and each triangle compared with the upload (reversed must be 0)
//   before/after the engine's analysis on load and after the repair
//   repairMs     wall time of each of the five repair calls on the upload, and their total
//   formats.X    for STL, OBJ and PLY: the exported file measured; the engine's analysis of that file
//                reloaded (roundTrip lists the keys that differ from `after`); and the same file
//                repaired again and exported (twice lists what changed)
//
// The repair is the site's auto-repair path: weld 1e-6, splitVertices, fillHoles 100,
// removeDegenerates 1e-10, fixNormals (justfixstl.com MeshRepairTool → MeshFixWorker.repair()).
// usage: CORE=<dir with meshfix-core.js/.wasm> node child.mjs <file>
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseMesh, measure, newIds, orientationDiff } from "./meshstats.mjs";

const require = createRequire(import.meta.url);
const CORE = path.resolve(process.env.CORE);
const createMeshFixCore = require(path.join(CORE, "meshfix-core.js"));
const file = process.argv[2];
const m = await createMeshFixCore({ locateFile: p => p.endsWith(".wasm") ? path.join(CORE, "meshfix-core.wasm") : p });
const plain = x => JSON.parse(JSON.stringify(x, (k, v) => typeof v === "bigint" ? Number(v) : v));

export const RT = ["vertexCount", "faceCount", "boundaryEdges", "holeCount", "nonManifoldEdgeCount", "nonManifoldVertexCount",
  "isWatertight", "connectedComponents", "flippedNormalCount", "degenerateTriangleCount"];

const load = (bytes, ext) => {
  const a = new m.MeshAnalyzer();
  const p = "/tmp/in." + ext;
  m.FS.writeFile(p, bytes);
  const ok = a.loadFromFile(p);
  m.FS.unlink(p);
  return { a, ok, err: a.getLastError() };
};
// `ms`, when given, receives the wall time of each call in milliseconds.
const repair = (a, ms) => {
  const step = (name, fn) => { const s = performance.now(); const r = fn(); if (ms) ms[name] = Math.round(performance.now() - s); return r; };
  return plain({
    weld: step("weld", () => a.weldVertices(1e-6)),
    split: step("split", () => a.splitVertices()),
    fill: step("fill", () => a.fillHoles(100)),
    degen: step("degen", () => a.removeDegenerates(1e-10)),
    normals: step("normals", () => a.fixNormals()),
  });
};
const exportBytes = (a, ext) => {
  const p = "/tmp/out." + ext;
  if (!a.exportMesh(p)) throw new Error("export failed: " + a.getLastError());
  const b = m.FS.readFile(p);
  m.FS.unlink(p);
  return b;
};
const diffKeys = (x, y) => RT.filter(k => x[k] !== y[k]).map(k => `${k} ${x[k]}→${y[k]}`);

const input = readFileSync(file);
const ext = file.split(".").pop().toLowerCase();
const out = { file };
const ids = newIds();
const inM = measure(parseMesh(input, ext), ids);
out.input = inM.stats;

{
  const r = load(input, ext);
  out.loadOk = r.ok;
  out.loadErr = r.err;
  if (!r.ok) { process.stdout.write(JSON.stringify(out) + "\n"); process.exit(0); }
  const ex = measure(parseMesh(exportBytes(r.a, "stl"), "stl"), ids);
  out.noRepair = { ...ex.stats, ...orientationDiff(inM, ex) };
  r.a.delete();
}

const { a } = load(input, ext);
out.before = plain(a.getAnalysis());
out.repairMs = {};
out.repair = repair(a, out.repairMs);
out.repairMs.total = Object.values(out.repairMs).reduce((x, y) => x + y, 0);
out.after = plain(a.getAnalysis());
out.audit = { rebuilds: a.connectivityRebuilds(), dropped: a.facesDroppedByAudit() };
out.formats = {};
for (const fx of ["stl", "obj", "ply"]) {
  const r = {};
  const bytes = exportBytes(a, fx);
  const ex = measure(parseMesh(bytes, fx), ids);
  r.export = ex.stats;
  const re = load(bytes, fx);
  r.reloadOk = re.ok;
  if (re.ok) {
    r.reload = plain(re.a.getAnalysis());
    r.roundTrip = diffKeys(out.after, r.reload);
    r.repair2 = repair(re.a);
    const ex2 = measure(parseMesh(exportBytes(re.a, fx), fx), ids);
    const d = orientationDiff(ex, ex2);
    const changed = Object.keys(ex.stats).filter(k => k === "volume" ? Math.abs(ex.stats[k] - ex2.stats[k]) > 1e-9 * Math.max(1, Math.abs(ex.stats[k])) : ex.stats[k] !== ex2.stats[k]);
    r.twice = { changed, reversed: d.reversed, other: d.other, missing: d.missing };
    re.a.delete();
  }
  out.formats[fx] = r;
}
process.stdout.write(JSON.stringify(out) + "\n");
