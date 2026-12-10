// Site Auto Repair, timed per step, then the exported STL, OBJ and PLY: SHA-1 of the bytes (h), a hash of
// the triangles that ignores their order (g), and the measurements of meshstats.mjs (m). h.res and h.an
// are hashes of the repair report and of the analysis after repair.
// usage: CORE=<dir with meshfix-core.js/.wasm> node hchild.mjs <file>
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { parseMesh, measure } from "../2026-12-03-orientation/meshstats.mjs";
const require = createRequire(import.meta.url);
const CORE = path.resolve(process.env.CORE);
const create = require(path.join(CORE, "meshfix-core.js"));
const file = process.argv[2];
const m = await create({ locateFile: p => p.endsWith(".wasm") ? path.join(CORE, "meshfix-core.wasm") : p, printErr: () => {} });
const ext = file.split(".").pop().toLowerCase();
const out = { t: {} };
const emit = () => process.stdout.write(JSON.stringify(out) + "\n");
const time = (name, fn) => { out.step = name; emit(); const s = performance.now(); const r = fn(); out.t[name] = Math.round(performance.now() - s); return r; };
const a = new m.MeshAnalyzer();
m.FS.writeFile("/tmp/in." + ext, readFileSync(file));
const ok = time("load", () => a.loadFromFile("/tmp/in." + ext));
m.FS.unlink("/tmp/in." + ext);
if (!ok) { out.loadOk = false; out.step = "done"; emit(); process.exit(0); }
out.faces = a.getFaceCount();
const res = {};
res.weld = time("weld", () => a.weldVertices(1e-6));
res.split = time("split", () => a.splitVertices());
res.fill = time("fill", () => a.fillHoles(100));
res.degen = time("degen", () => a.removeDegenerates(1e-10));
res.normals = time("normals", () => a.fixNormals());
out.repair = out.t.weld + out.t.split + out.t.fill + out.t.degen + out.t.normals;
const sha = b => createHash("sha1").update(b).digest("hex");
out.h = { res: sha(JSON.stringify(res, (k, v) => typeof v === "bigint" ? Number(v) : v)), an: sha(JSON.stringify(a.getAnalysis(), (k, v) => typeof v === "bigint" ? Number(v) : v)) };
// The same triangles in any order, each starting from any corner, hash the same.
const geo = tris => { const n = tris.length / 9, recs = new Array(n), b = Buffer.from(tris.buffer, tris.byteOffset, tris.byteLength);
  for (let i = 0; i < n; i++) { const c = [0, 1, 2].map(k => b.subarray(i * 36 + k * 12, i * 36 + k * 12 + 12).toString("hex")); let j = 0; if (c[1] < c[j]) j = 1; if (c[2] < c[j]) j = 2; recs[i] = c[j] + c[(j + 1) % 3] + c[(j + 2) % 3]; }
  recs.sort(); const h = createHash("sha1"); for (const r of recs) h.update(r); return h.digest("hex"); };
out.g = {}; out.m = {};
for (const fx of ["stl", "obj", "ply"]) { const p = "/tmp/out." + fx; if (!a.exportMesh(p)) { out.h[fx] = "FAIL"; continue; } const bytes = m.FS.readFile(p); out.h[fx] = sha(bytes); const tris = parseMesh(bytes, fx); out.g[fx] = geo(tris); out.m[fx] = measure(tris).stats; try { m.FS.unlink(p); } catch {} }
out.step = "done"; emit();
