// Checks one results file on its own (round trip, repair twice), or a candidate against a
// baseline (nothing worse, first-load diffs). usage:
//   node check.mjs <results.jsonl>                 round-trip + twice-repair failures
//   node check.mjs <baseline.jsonl> <new.jsonl>    the above for new, plus per-file comparison
import { readFileSync } from "node:fs";

const load = p => Object.fromEntries(readFileSync(p, "utf8").trim().split("\n").map(l => JSON.parse(l)).map(r => [r.file, r]));
const RT = ["holeCount", "nonManifoldEdgeCount", "nonManifoldVertexCount", "degenerateTriangleCount",
  "duplicateFaceCount", "flippedNormalCount", "isWatertight", "faceCount"];
const diff = (a, b, keys = RT) => keys.filter(k => a?.[k] !== b?.[k]).map(k => `${k} ${a?.[k]}→${b?.[k]}`);

// cmp.mjs's "worse than input" (research/2026-09-23-repair-batch/cmp.mjs)
const K = ["nonManifoldVertexCount", "nonManifoldEdgeCount", "degenerateTriangleCount", "duplicateFaceCount", "holeCount", "flippedNormalCount", "isolatedVertexCount"];
const defects = a => K.reduce((s, k) => s + (a[k] || 0), 0) + (a.isWatertight ? 0 : 1) + (a.connectedComponents > 1 ? a.connectedComponents : 0);
const worse = r => r.after && ((r.before.isWatertight && !r.after.isWatertight) || r.after.connectedComponents > r.before.connectedComponents || defects(r.after) > defects(r.before));

function roundTrip(R) {
  const fails = {}, twice = {}, broken = [];
  for (const [f, r] of Object.entries(R)) {
    if (r.crashed || !r.loadOk) { broken.push(`${f}: ${r.crashed ? "crashed " + (r.err || "").split("\n").slice(-3).join(" ") : "load failed " + r.loadErr}`); continue; }
    for (const [fx, v] of Object.entries(r.formats)) {
      const d = v.loadOk ? diff(r.after, v.reload) : ["reload failed: " + v.loadErr];
      if (d.length) (fails[f] ??= []).push(`${fx}: ${d.join(", ")}`);
      if (v.loadOk) {
        const d2 = diff(v.reload, v.after2);
        if (v.export2Stl && (v.export2Stl.nmEdges !== v.exportStl.nmEdges || v.export2Stl.openEdges !== v.exportStl.openEdges || v.export2Stl.triangles !== v.exportStl.triangles))
          d2.push(`export stl open/nm/tris ${v.exportStl.openEdges}/${v.exportStl.nmEdges}/${v.exportStl.triangles}→${v.export2Stl.openEdges}/${v.export2Stl.nmEdges}/${v.export2Stl.triangles}`);
        if (d2.length) (twice[f] ??= []).push(`${fx}: ${d2.join(", ")}`);
      }
    }
  }
  return { fails, twice, broken };
}

function report(name, R) {
  const { fails, twice, broken } = roundTrip(R);
  const n = Object.keys(R).length;
  console.log(`== ${name}: ${n} files`);
  console.log(`crashed/unloadable: ${broken.length}`); broken.forEach(s => console.log("  " + s));
  console.log(`round-trip failures: ${Object.keys(fails).length}/${n}`);
  for (const [f, l] of Object.entries(fails)) console.log(`  ${f}\n    ${l.join("\n    ")}`);
  console.log(`repair-twice changes: ${Object.keys(twice).length}/${n}`);
  for (const [f, l] of Object.entries(twice)) console.log(`  ${f}\n    ${l.join("\n    ")}`);
  console.log(`worse than input (cmp.mjs rule): ${Object.values(R).filter(worse).length}`);
  console.log(`connectivity rebuilds: ${Object.values(R).filter(r => r.audit?.rebuilds).map(r => r.file).join(", ") || "none"}`);
}

const [p1, p2] = process.argv.slice(2);
const A = load(p1);
if (!p2) { report(p1, A); process.exit(0); }
const B = load(p2);
report(p1, A);
report(p2, B);

console.log(`\n== per-file comparison, ${p1} → ${p2}`);
const relVol = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
const keptHoles = h => JSON.stringify((h || []).map(x => [x.edges, x.diameter.toFixed(4), x.looksDeliberate]).sort());
let worseCount = 0;
for (const f of Object.keys(A)) {
  const a = A[f], b = B[f];
  if (!b) { console.log(`MISSING ${f}`); continue; }
  if (!a.after || !b.after) { if (!!a.after !== !!b.after) console.log(`LOAD/CRASH ${f}: ${!!a.after}→${!!b.after}`); continue; }
  const bad = [], changed = [];
  const ea = a.formats.stl.exportStl, eb = b.formats.stl.exportStl;
  if (eb.openEdges > ea.openEdges) bad.push(`export openEdges ${ea.openEdges}→${eb.openEdges}`);
  else if (eb.openEdges < ea.openEdges) changed.push(`export openEdges ${ea.openEdges}→${eb.openEdges}`);
  if (eb.nmEdges > ea.nmEdges) bad.push(`export nmEdges ${ea.nmEdges}→${eb.nmEdges}`);
  else if (eb.nmEdges < ea.nmEdges) changed.push(`export nmEdges ${ea.nmEdges}→${eb.nmEdges}`);
  for (const k of ["holesFilled", "holesSkippedAsFeature"]) if (a.repair.fill[k] !== b.repair.fill[k]) bad.push(`${k} ${a.repair.fill[k]}→${b.repair.fill[k]}`);
  if (a.after.connectedComponents !== b.after.connectedComponents) bad.push(`components ${a.after.connectedComponents}→${b.after.connectedComponents}`);
  if (!relVol(a.after.volume, b.after.volume)) bad.push(`volume ${a.after.volume}→${b.after.volume}`);
  if (keptHoles(a.afterHoles) !== keptHoles(b.afterHoles)) bad.push(`openings left ${keptHoles(a.afterHoles)}→${keptHoles(b.afterHoles)}`);
  if (worse(b) && !worse(a)) bad.push("now worse than input");
  const fl = diff(a.before, b.before, [...RT, "connectedComponents", "isolatedVertexCount", "boundaryEdges"]);
  if (fl.length) changed.push(`first load: ${fl.join(", ")} | input stl ${JSON.stringify(b.inputStl)}`);
  const af = diff(a.after, b.after, [...RT, "connectedComponents"]);
  if (af.length) changed.push(`after repair: ${af.join(", ")}`);
  if (bad.length) { worseCount++; console.log(`WORSE ${f}\n    ${[...bad, ...changed].join("\n    ")}`); }
  else if (changed.length) console.log(`changed ${f}\n    ${changed.join("\n    ")}`);
}
console.log(`\nfiles with a check that got worse: ${worseCount}`);
