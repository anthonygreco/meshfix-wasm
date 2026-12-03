// One model through the site's auto-repair path, then export -> reload -> repair again.
// Prints one JSON line. usage: CORE=<dir with meshfix-core.js/.wasm> node child.mjs <file>
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { stlStats } from "./stl-stats.mjs";

const require = createRequire(import.meta.url);
const CORE = path.resolve(process.env.CORE);
const createMeshFixCore = require(path.join(CORE, "meshfix-core.js"));
const file = process.argv[2];
const m = await createMeshFixCore({ locateFile: p => p.endsWith(".wasm") ? path.join(CORE, "meshfix-core.wasm") : p });
const plain = x => JSON.parse(JSON.stringify(x, (k, v) => typeof v === "bigint" ? Number(v) : v));

const load = (bytes, ext) => {
  const a = new m.MeshAnalyzer();
  const p = "/tmp/in." + ext;
  m.FS.writeFile(p, bytes);
  const ok = a.loadFromFile(p);
  m.FS.unlink(p);
  return { a, ok, err: a.getLastError() };
};
// The site's auto-repair path (justfixstl worker.js).
const repair = a => plain({
  weld: a.weldVertices(1e-6),
  split: a.splitVertices(),
  fill: a.fillHoles(100),
  degen: a.removeDegenerates(1e-10),
  normals: a.fixNormals(),
});
const exportBytes = (a, ext) => {
  const p = "/tmp/out." + ext;
  if (!a.exportMesh(p)) throw new Error("export failed: " + a.getLastError());
  const b = m.FS.readFile(p);
  m.FS.unlink(p);
  return b;
};
const holes = a => { try { return JSON.parse(a.describeHoles()); } catch { return null; } };

const input = readFileSync(file);
const ext = file.split(".").pop().toLowerCase();
const out = { file };
out.inputStl = ext === "stl" ? stlStats(input) : null;
const first = load(input, ext);
out.loadOk = first.ok;
out.loadErr = first.err;
if (!first.ok) { process.stdout.write(JSON.stringify(out) + "\n"); process.exit(0); }
const a = first.a;
out.before = plain(a.getAnalysis());
out.repair = repair(a);
out.after = plain(a.getAnalysis());
out.afterHoles = holes(a);
out.audit = { rebuilds: a.connectivityRebuilds(), dropped: a.facesDroppedByAudit() };
out.formats = {};
for (const fx of ["stl", "obj", "ply"]) {
  const r = {};
  const bytes = exportBytes(a, fx);
  if (fx === "stl") r.exportStl = stlStats(bytes);
  const re = load(bytes, fx);
  r.loadOk = re.ok;
  r.loadErr = re.err;
  if (re.ok) {
    r.reload = plain(re.a.getAnalysis());
    r.repair2 = repair(re.a);
    r.after2 = plain(re.a.getAnalysis());
    if (fx === "stl") r.export2Stl = stlStats(exportBytes(re.a, "stl"));
    re.a.delete();
  }
  out.formats[fx] = r;
}
process.stdout.write(JSON.stringify(out) + "\n");
