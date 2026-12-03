// Per-file deltas, baseline → candidate, as one table, for working out why a file changed.
// usage: node categorize.mjs <baseline.jsonl> <new.jsonl> [filter]
import { readFileSync } from "node:fs";
const load = p => Object.fromEntries(readFileSync(p, "utf8").trim().split("\n").map(l => JSON.parse(l)).map(r => [r.file, r]));
const [p1, p2, filter] = process.argv.slice(2);
const A = load(p1), B = load(p2);
const rows = [];
for (const f of Object.keys(A)) {
  const a = A[f], b = B[f];
  if (!a?.after || !b?.after) continue;
  const ea = a.formats.stl.exportStl, eb = b.formats.stl.exportStl;
  const vol = a.after.volume ? (b.after.volume - a.after.volume) / Math.abs(a.after.volume) : 0;
  rows.push({
    file: f.replace(/^.*\//, ""),
    kept: b.before.faceCount - a.before.faceCount,         // triangles the old reader dropped
    open: [ea.openEdges, eb.openEdges], nm: [ea.nmEdges, eb.nmEdges],
    filled: [a.repair.fill.holesFilled, b.repair.fill.holesFilled],
    feature: [a.repair.fill.holesSkippedAsFeature, b.repair.fill.holesSkippedAsFeature],
    comp: [a.after.connectedComponents, b.after.connectedComponents],
    vol: +(100 * vol).toFixed(4),
    wt: [a.after.isWatertight, b.after.isWatertight],
    inWt: b.before.isWatertight,
  });
}
const pick = filter ? rows.filter(r => eval(filter)) : rows;
for (const r of pick) console.log(JSON.stringify(r));
console.error(`${pick.length} rows`);
