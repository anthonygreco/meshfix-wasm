// Step-by-step trace of the site's repair path: analysis and exported-STL topology after each step.
// usage: CORE=<engine dir> node steps.mjs <file>
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { stlStats } from "./stl-stats.mjs";
const require = createRequire(import.meta.url);
const CORE = path.resolve(process.env.CORE);
const m = await require(path.join(CORE, "meshfix-core.js"))({ locateFile: p => p.endsWith(".wasm") ? path.join(CORE, "meshfix-core.wasm") : p });
const file = process.argv[2];
const a = new m.MeshAnalyzer();
m.FS.writeFile("/tmp/in.stl", readFileSync(file));
a.loadFromFile("/tmp/in.stl");
const show = (name, r) => {
  a.exportMesh("/tmp/o.stl");
  const s = stlStats(m.FS.readFile("/tmp/o.stl"));
  const x = a.getAnalysis();
  console.log(name.padEnd(10), `f=${x.faceCount} h=${x.holeCount} be=${x.boundaryEdges} nme=${x.nonManifoldEdgeCount} nmv=${x.nonManifoldVertexCount} | file open=${s.openEdges} nm=${s.nmEdges}`, r ? JSON.stringify(r) : "", a.getLastError());
};
show("load");
show("weld", a.weldVertices(1e-6));
show("split", a.splitVertices());
show("fill", a.fillHoles(100));
show("degen", a.removeDegenerates(1e-10));
show("normals", a.fixNormals());
