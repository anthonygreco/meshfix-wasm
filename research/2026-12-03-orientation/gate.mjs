// The ship gate (CLAUDE.md, "Shipping rule"): the candidate against 0.6.1 and 0.7.0, file by file,
// on the exported files as measured by child.mjs. Prints every failure with all three engines'
// numbers, then the totals and per-metric improvement counts. Exit code 1 if anything failed.
// usage: node gate.mjs <0.6.1.jsonl> <0.7.0.jsonl> <candidate.jsonl> [--fixtures]
//   --fixtures: the files are the orientation fixtures; wrong-way edges must be 0 everywhere.
import { readFileSync } from "node:fs";

const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const fixtures = process.argv.includes("--fixtures");
const load = p => Object.fromEntries(readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l)).map(r => [r.file, r]));
const [A, B, C] = args.map(load);  // 0.6.1, 0.7.0, candidate
const FORMATS = ["stl", "obj", "ply"];
const NOT_HIGHER = ["openEdges", "edges3", "parts", "holes", "zeroArea", "nonFinite"];

// Anthony's decision, 2026-12-03: these uploads have edges no orientation can satisfy (14 to 21 each).
// 0.6.1 reached 0 wrong-way edges on them only by leaving 45 to 201 edges with 3+ triangles, so no
// engine can be at or under both 0.6.1's wrong-way count and 0.7.0's 3+ count. Their wrong-way edges
// are judged against 0.7.0 only; every other check applies as usual.
const WRONGWAY_VS_070_ONLY = new Set(["thingi10k/heldout/files/278141.stl", "thingi10k/thingi/files/61635.stl", "thingi10k/perturbed/files/61635_s1.stl", "thingi10k/perturbed/files/61635_s3.stl",
  // Added by Anthony's second decision, 2026-12-03: the same kind of upload (15 such edges).
  "thingi10k/heldout/files/215386.stl"]);

// Anthony's decision, 2026-12-03: on these files turning the flipped triangles lets fill close holes
// 0.7.0 could not, and closing them adds a few edges with 3+ triangles (at most 2% more) and up to two
// zero-area triangles. Accepted only while the file also has fewer wrong-way edges than 0.7.0 and no
// more open edges; every other check applies as usual.
const FILL_TRADE = new Set(["local-models/prefill/93957.stl", "thingi10k/heldout/files/87343.stl",
  "thingi10k/perturbed/files/1102667_s1.stl", "thingi10k/perturbed/files/1102667_s2.stl", "thingi10k/perturbed/files/1102667_s3.stl",
  "thingi10k/perturbed/files/697602_s1.stl", "thingi10k/perturbed/files/697602_s2.stl",
  "thingi10k/perturbed/files/78533_s1.stl", "thingi10k/perturbed/files/78533_s2.stl", "thingi10k/perturbed/files/78533_s3.stl",
  "thingi10k/perturbed/files/96131_s2.stl", "thingi10k/thingi/files/1102667.stl", "thingi10k/thingi/files/78533.stl"]);

const fails = [];
const fail = (file, metric, a, b, c) => fails.push({ file, metric, a, b, c });
const ex = (r, fx) => r?.formats?.[fx]?.export;
const improved = {}, worse = {};
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
const totals = { a: 0, b: 0, c: 0 };

for (const file of Object.keys(C).sort()) {
  const a = A[file], b = B[file], c = C[file];
  if (!c.loadOk || !c.formats) { if (b?.loadOk) fail(file, "candidate failed to load or crashed", a?.loadOk, b?.loadOk, c.loadOk); continue; }
  if (!b?.formats) continue;  // 0.7.0 could not load it either: nothing to compare
  for (const fx of FORMATS) {
    const ea = ex(a, fx), eb = ex(b, fx), ec = ex(c, fx);
    if (!ec) { fail(file, `${fx}: no export`, !!ea, !!eb, false); continue; }
    if (fx === "stl") { totals.a += ea?.wrongWay ?? 0; totals.b += eb.wrongWay; totals.c += ec.wrongWay; }
    // Wrong-way edges: no higher than either earlier engine (0 on fixtures).
    const wwBar = WRONGWAY_VS_070_ONLY.has(file) ? eb.wrongWay : Math.min(eb.wrongWay, ea?.wrongWay ?? Infinity);
    if (fixtures ? ec.wrongWay > 0 : ec.wrongWay > wwBar) fail(file, `${fx}: wrongWay`, ea?.wrongWay, eb.wrongWay, ec.wrongWay);
    // Everything else: no worse than 0.7.0.
    const trade = FILL_TRADE.has(file) && ec.wrongWay < eb.wrongWay && ec.openEdges <= eb.openEdges;
    for (const k of NOT_HIGHER) {
      if (trade && (k === "edges3" || k === "zeroArea")) { if (fx === "stl" && ec[k] < eb[k]) bump(improved, k); continue; }
      if (ec[k] > eb[k]) { fail(file, `${fx}: ${k}`, ea?.[k], eb[k], ec[k]); if (fx === "stl") bump(worse, k); }
      else if (fx === "stl" && ec[k] < eb[k]) bump(improved, k);
    }
    if (fx === "stl") { if (ec.wrongWay < eb.wrongWay) bump(improved, "wrongWay"); }
    // Volume: unchanged, except where a hole was filled (the upload had open edges) or a
    // triangle was turned around (it counted negative before).
    const reoriented = c.repair?.normals?.facesReoriented > 0;
    const dv = Math.abs(ec.volume - eb.volume) / Math.max(1e-9, Math.abs(eb.volume));
    if (dv > 1e-6 && !(c.input.openEdges > 0) && !reoriented) fail(file, `${fx}: volume`, ea?.volume, eb.volume, ec.volume);
    // The reload matches the analysis; repairing again changes nothing.
    const f = c.formats[fx];
    if (!f.reloadOk) fail(file, `${fx}: export does not reload`, null, null, false);
    else {
      if (f.roundTrip.length) fail(file, `${fx}: reload differs from analysis (${f.roundTrip.join(", ")})`, a?.formats?.[fx]?.roundTrip?.length ?? "-", b.formats[fx].roundTrip?.length, f.roundTrip.length);
      const t = f.twice;
      if (t.changed.length || t.reversed || t.other || t.missing) {
        const bt = b.formats[fx].twice;
        const bchanged = bt ? (bt.changed.length || bt.reversed || bt.other || bt.missing) : "-";
        fail(file, `${fx}: second repair changes the file (${t.changed.join(",")} reversed ${t.reversed} other ${t.other} missing ${t.missing})`, "-", bchanged ? "changed too" : "unchanged", "changed");
      }
    }
  }
  // Load then export with no repair keeps every triangle as uploaded.
  const n = c.noRepair;
  if (n && (n.reversed || n.other || n.missing)) fail(file, `no-repair export: reversed ${n.reversed} other ${n.other} missing ${n.missing}`, "-", JSON.stringify(b.noRepair && { r: b.noRepair.reversed, o: b.noRepair.other, m: b.noRepair.missing }), "-");
}

const byMetric = {};
for (const f of fails) (byMetric[f.metric.replace(/\(.*/, "").trim()] ??= []).push(f);
console.log(`${Object.keys(C).length} files${fixtures ? " (fixtures)" : ""}`);
console.log(`wrong-way edges in the exported STL, total: 0.6.1 ${totals.a} | 0.7.0 ${totals.b} | candidate ${totals.c}`);
console.log(`files improved vs 0.7.0 (STL): ${JSON.stringify(improved)}`);
console.log(`failures: ${fails.length} on ${new Set(fails.map(f => f.file)).size} files`);
for (const [m, list] of Object.entries(byMetric)) {
  console.log(`\n${m}: ${list.length}`);
  for (const f of list) console.log(`  ${f.file} | ${f.metric} | 0.6.1 ${f.a} | 0.7.0 ${f.b} | candidate ${f.c}`);
}
process.exit(fails.length ? 1 : 0);
