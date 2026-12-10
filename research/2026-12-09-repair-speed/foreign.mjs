// Repairs one binary STL on the site path and counts exported corners at positions the upload does not have
// ("foreign"; repair never moves a point, so there should be none). usage: node foreign.mjs <engine dir> <stl>
import { createRequire } from "node:module"; import { readFileSync } from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto";
const require = createRequire(import.meta.url); const CORE = path.resolve(process.argv[2]);
const m = await require(path.join(CORE, "meshfix-core.js"))({ locateFile: p => path.join(CORE, p), printErr: () => {} });
const inp = readFileSync(process.argv[3]);
const pts = b => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); const n = dv.getUint32(80, true); const s = []; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const o = 84 + 50 * i + 12 + 12 * k; s.push([dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)].join(",")); } return s; };
const inSet = new Set(pts(inp));
for (let round = 0; round < 1; round++) {
  const a = new m.MeshAnalyzer(); m.FS.writeFile("/tmp/i.stl", inp); a.loadFromFile("/tmp/i.stl");
  let err = "";
  try { a.weldVertices(1e-6); a.splitVertices(); a.fillHoles(100); a.removeDegenerates(1e-10); a.fixNormals(); } catch (e) { err = String(e).slice(0, 80); }
  a.exportMesh("/tmp/o.stl"); const out = m.FS.readFile("/tmp/o.stl"); const op = pts(out);
  const foreign = op.filter(p => !inSet.has(p));
  console.log(`round ${round}: in ${inSet.size} pts, out tris ${op.length / 3}, foreign ${foreign.length} ${foreign.slice(0, 2).join(" | ")} sha ${createHash("sha1").update(out).digest("hex").slice(0, 10)} rebuilds ${a.connectivityRebuilds()} ${err}`);
  a.delete();
}
