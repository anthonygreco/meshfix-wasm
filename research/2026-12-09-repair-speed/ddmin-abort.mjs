// Delta-debugs a binary STL down to a small triangle subset on which a native assertion harness
// (native-build.sh) still stops on an assertion whose message contains <pattern>.
// usage: node ddmin-abort.mjs <harness> <pattern, e.g. properties.h> <in.stl> <out.stl>
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import os from "node:os"; import path from "node:path";
const [harness, pattern, inp, outp] = process.argv.slice(2);
const u = readFileSync(inp); const n = new DataView(u.buffer, u.byteOffset).getUint32(80, true);
const tris = []; for (let i = 0; i < n; i++) tris.push(u.subarray(84 + 50 * i, 134 + 50 * i));
const stl = ts => { const b = new Uint8Array(84 + 50 * ts.length); new DataView(b.buffer).setUint32(80, ts.length, true); ts.forEach((t, i) => b.set(t, 84 + 50 * i)); return b; };
const tmp = path.join(mkdtempSync(path.join(os.tmpdir(), "ddmin-")), "t.stl");
const fails = ts => {
  writeFileSync(tmp, stl(ts));
  const r = spawnSync(harness, [tmp], { encoding: "utf8", timeout: 120000 });
  return /Assertion/.test(r.stderr || "") && (r.stderr || "").includes(pattern);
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
