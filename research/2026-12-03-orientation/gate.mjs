// The ship gate (CLAUDE.md, "Shipping rule"): the candidate against the live npm version and the
// one before it, file by file, on the exported files as measured by child.mjs, plus repair time.
// Prints every failure with all three engines' numbers, then the totals and per-metric improvement
// counts. Exit code 1 if anything failed.
// usage: node gate.mjs <before.jsonl> <live.jsonl> <candidate.jsonl> [--fixtures] [--retime <live engine dir> <candidate engine dir>]
//   before, live: results of the version before the live one, and of the live one. For 0.8.0 these
//     were 0.6.1 and 0.7.0, which is why the decisions recorded below name those two.
//   --fixtures: the files are the orientation fixtures; wrong-way edges must be 0 everywhere.
//   --retime: see "Repair time" below. Without it every flagged file fails.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const fixtures = argv.includes("--fixtures");
const ri = argv.indexOf("--retime");
const retime = ri >= 0 ? { live: argv[ri + 1], cand: argv[ri + 2] } : null;
const args = argv.filter((a, i) => !a.startsWith("--") && !(ri >= 0 && (i === ri + 1 || i === ri + 2)));
const load = p => Object.fromEntries(readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l)).map(r => [r.file, r]));
const [A, B, C] = args.map(load);  // before, live, candidate (named 0.6.1 and 0.7.0 in the comments below)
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

// Repair time (added 2026-12-10, after 0.7.0 and 0.8.0 shipped a slowdown nothing measured): the five
// repair calls on the upload, candidate against live, from child.mjs's repairMs. Both result files
// must come from runs on the same machine under the same load. A file is flagged when the candidate
// is more than 25% and more than 250 ms slower. Parallel runs are noisy (on 2026-12-09, 7 of 905
// files were flagged and every one was faster when timed alone), so with --retime each flagged file
// is timed again alone, best of three, on both engines, and fails only if still over both limits.
// A candidate that reaches the site's 300-second limit fails outright.
const SITE_LIMIT_MS = 300000;
const over = (live, cand) => cand > live * 1.25 && cand - live > 250;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, "../data");
const timeAlone = (engine, file) => {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const r = spawnSync(process.execPath, ["--max-old-space-size=4096", path.join(HERE, "../2026-12-09-repair-speed/tchild.mjs"), path.isAbsolute(file) ? file : path.join(DATA, file)],
      { env: { ...process.env, CORE: path.resolve(engine) }, encoding: "utf8", timeout: (SITE_LIMIT_MS + 60000), maxBuffer: 1 << 24 });
    let rec = {}; try { rec = JSON.parse(r.stdout.trim().split("\n").pop()); } catch {}
    if (rec.step !== "done" || rec.repair == null) return Infinity;
    best = Math.min(best, rec.repair);
  }
  return best;
};
const time = { n: 0, a: 0, b: 0, c: 0, na: 0, flagged: [], cleared: [] };
for (const file of Object.keys(C).sort()) {
  const a = A[file], b = B[file], c = C[file];
  const tb = b?.repairMs?.total, tc = c?.repairMs?.total;
  if (tc != null && tc >= SITE_LIMIT_MS) fail(file, "repair time: reaches the site's 300 s limit", a?.repairMs?.total ?? "-", tb ?? "-", tc);
  if (tb == null || tc == null) continue;
  time.n++; time.b += tb; time.c += tc;
  if (a?.repairMs?.total != null) { time.na++; time.a += a.repairMs.total; }
  if (!over(tb, tc)) continue;
  time.flagged.push(file);
  if (!retime) { fail(file, "repair time (ms), parallel run", a?.repairMs?.total ?? "-", tb, tc); continue; }
  const lb = timeAlone(retime.live, file), lc = timeAlone(retime.cand, file);
  if (over(lb, lc)) fail(file, "repair time (ms), alone, best of 3", "-", lb, lc);
  else time.cleared.push(`${file}: parallel ${tb} → ${tc}, alone ${lb} → ${lc}`);
}

const byMetric = {};
for (const f of fails) (byMetric[f.metric.replace(/\(.*/, "").trim()] ??= []).push(f);
console.log(`${Object.keys(C).length} files${fixtures ? " (fixtures)" : ""}`);
console.log(`wrong-way edges in the exported STL, total: before ${totals.a} | live ${totals.b} | candidate ${totals.c}`);
console.log(`files improved vs live (STL): ${JSON.stringify(improved)}`);
if (!time.n) console.log("repair time: NOT CHECKED (a result file has no repairMs; rerun it with the current child.mjs)");
else {
  const s = ms => (ms / 1000).toFixed(1) + " s";
  console.log(`repair time on ${time.n} files, total: ${time.na === time.n ? "before " + s(time.a) + " | " : ""}live ${s(time.b)} | candidate ${s(time.c)}; mean: live ${Math.round(time.b / time.n)} ms | candidate ${Math.round(time.c / time.n)} ms`);
  console.log(`repair time: ${time.flagged.length} flagged in the parallel run${retime ? `, ${time.cleared.length} of them not slower when timed alone` : ""}`);
  for (const l of time.cleared) console.log(`  ${l}`);
}
console.log(`failures: ${fails.length} on ${new Set(fails.map(f => f.file)).size} files`);
for (const [m, list] of Object.entries(byMetric)) {
  console.log(`\n${m}: ${list.length}`);
  for (const f of list) console.log(`  ${f.file} | ${f.metric} | before ${f.a} | live ${f.b} | candidate ${f.c}`);
}
process.exit(fails.length ? 1 : 0);
