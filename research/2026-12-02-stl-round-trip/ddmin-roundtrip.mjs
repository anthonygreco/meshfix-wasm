// Delta-debugs an STL down to a small triangle subset that still fails the round trip
// (analysis after repair != analysis of the reloaded exported STL) on a given engine.
// usage: CORE=<engine dir> node ddmin-roundtrip.mjs <in.stl> <out.stl>
import { createRequire } from "node:module"; import { readFileSync, writeFileSync } from "node:fs"; import path from "node:path";
const require = createRequire(import.meta.url);
const CORE = path.resolve(process.env.CORE);
const m = await require(path.join(CORE, "meshfix-core.js"))({ locateFile: p => path.join(CORE, p) });
const [inp, outp] = process.argv.slice(2);
const u = readFileSync(inp); const dv = new DataView(u.buffer, u.byteOffset); const n = dv.getUint32(80, true);
const tris = []; for (let i = 0; i < n; i++) tris.push(u.subarray(84 + 50 * i, 134 + 50 * i));
const stl = ts => { const b = new Uint8Array(84 + 50 * ts.length); new DataView(b.buffer).setUint32(80, ts.length, true); ts.forEach((t, i) => b.set(t, 84 + 50 * i)); return b; };
const K = ["holeCount", "nonManifoldEdgeCount", "nonManifoldVertexCount", "isWatertight", "faceCount"];
const fails = ts => {
  const a = new m.MeshAnalyzer(); m.FS.writeFile("/tmp/d.stl", stl(ts));
  if (!a.loadFromFile("/tmp/d.stl")) { a.delete(); return false; }
  a.weldVertices(1e-6); a.splitVertices(); a.fillHoles(100); a.removeDegenerates(1e-10); a.fixNormals();
  const x = a.getAnalysis(); a.exportMesh("/tmp/e.stl"); a.delete();
  const b = new m.MeshAnalyzer(); b.loadFromFile("/tmp/e.stl"); const y = b.getAnalysis(); b.delete();
  return K.some(k => x[k] !== y[k]);
};
if (!fails(tris)) { console.log("input does not fail"); process.exit(1); }
let cur = tris, gran = 2;
while (cur.length >= 2) {
  const size = Math.ceil(cur.length / gran); let reduced = false;
  for (let i = 0; i < cur.length; i += size) {
    const comp = cur.slice(0, i).concat(cur.slice(i + size));
    if (comp.length && fails(comp)) { cur = comp; gran = Math.max(gran - 1, 2); reduced = true; break; }
  }
  if (!reduced) { if (gran >= cur.length) break; gran = Math.min(cur.length, gran * 2); }
}
writeFileSync(outp, stl(cur)); console.log(`${n} -> ${cur.length} triangles`);
