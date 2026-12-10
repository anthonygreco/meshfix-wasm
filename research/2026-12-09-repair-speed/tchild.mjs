// Times the site's auto repair (worker "repair" case) step by step. Prints a JSON line after every step
// so a killed run still shows which step it was in. Times are milliseconds; `repair` is the five calls.
// usage: CORE=<dir with meshfix-core.js/.wasm> node tchild.mjs <file>
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
const require = createRequire(import.meta.url);
const CORE = path.resolve(process.env.CORE);
const create = require(path.join(CORE, "meshfix-core.js"));
const file = process.argv[2];
const m = await create({ locateFile: p => p.endsWith(".wasm") ? path.join(CORE, "meshfix-core.wasm") : p });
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
time("weld", () => a.weldVertices(1e-6));
time("split", () => a.splitVertices());
time("fill", () => a.fillHoles(100));
time("degen", () => a.removeDegenerates(1e-10));
time("normals", () => a.fixNormals());
out.repair = out.t.weld + out.t.split + out.t.fill + out.t.degen + out.t.normals;
out.step = "done"; emit();
