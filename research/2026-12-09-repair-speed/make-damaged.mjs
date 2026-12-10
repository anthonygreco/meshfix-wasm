// Makes the damaged set: ten damaged variants of every binary STL in a list that has 500 to 40,000
// triangles (162 of the 519 corpus STLs in damaged-sources.txt, so 1,620 files).
// Deterministic: the same list gives the same bytes.
// usage: node make-damaged.mjs <list, paths relative to research/data> <outdir>
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const [list, out] = process.argv.slice(2);
const DATA = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../data");
const read = buf => { if (!(buf.length >= 84 && buf.length === 84 + 50 * buf.readUInt32LE(80))) return null; const n = buf.readUInt32LE(80); const t = []; for (let i = 0; i < n; i++) { const f = new Float32Array(9); for (let k = 0; k < 9; k++) f[k] = buf.readFloatLE(84 + 50 * i + 12 + 4 * k); t.push(f); } return t; };
const write = (p, tris) => { const o = Buffer.alloc(84 + 50 * tris.length); o.writeUInt32LE(tris.length, 80); tris.forEach((f, i) => { for (let k = 0; k < 9; k++) o.writeFloatLE(f[k], 84 + 50 * i + 12 + 4 * k); }); writeFileSync(p, o); };
const rng = s => () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
const rev = f => new Float32Array([f[0], f[1], f[2], f[6], f[7], f[8], f[3], f[4], f[5]]);
const muts = {
  del: (t, r) => t.filter(() => r() >= 0.05),
  flip: (t, r) => t.map(f => r() < 0.1 ? rev(f) : f),
  dup: (t, r) => t.flatMap(f => r() < 0.2 ? [f, f] : [f]),
  duprev: (t, r) => t.flatMap(f => r() < 0.2 ? [f, rev(f)] : [f]),
  snap: (t, r) => { let lo = Infinity, hi = -Infinity; for (const f of t) for (const x of f) { if (x < lo) lo = x; if (x > hi) hi = x; } const g = (hi - lo) / 200; return t.map(f => f.map(x => Math.round(x / g) * g)); },
  snapfine: (t, r) => { let lo = Infinity, hi = -Infinity; for (const f of t) for (const x of f) { if (x < lo) lo = x; if (x > hi) hi = x; } const g = (hi - lo) / 2000; return t.map(f => f.map(x => Math.round(x / g) * g)); },
  twice: (t, r) => [...t, ...t],
  twicerev: (t, r) => [...t, ...t.map(rev)],
  mix: (t, r) => muts.flip(muts.dup(muts.del(muts.snapfine(t, r), r), r), r),
  mix2: (t, r) => muts.flip(muts.duprev(muts.del(muts.snap(t, r), r), r), r),
};
for (const f of readFileSync(list, "utf8").trim().split("\n")) {
  const t = read(readFileSync(path.isAbsolute(f) ? f : path.join(DATA, f))); if (!t || t.length > 40000 || t.length < 500) continue;
  for (const [name, m] of Object.entries(muts)) write(path.join(out, path.basename(f, ".stl") + "." + name + ".stl"), m(t, rng(12345)));
}
