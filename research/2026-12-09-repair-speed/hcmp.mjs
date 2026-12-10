// Compares two result files of hrun.mjs: files with identical exported bytes, identical triangles,
// identical repair report and analysis; total repair time; files where the candidate is more than 25%
// and more than 250 ms slower; and, for files whose triangles differ, which measurements differ.
// usage: node hcmp.mjs <base.jsonl> <cand.jsonl> [rows of differences to print=10]
import { readFileSync } from "node:fs";
const rd = p => new Map(readFileSync(p, "utf8").trim().split("\n").map(l => JSON.parse(l)).map(r => [r.file, r]));
const [bp, cp, rows = "10"] = process.argv.slice(2); const B = rd(bp), C = rd(cp);
let n = 0, bytes = 0, geo = 0, res = 0, an = 0, tb = 0, tc = 0, slower = 0; const diff = [], metric = [], notdone = [], slow = [];
for (const [f, b] of B) { const c = C.get(f); if (!c) continue; n++;
  if (b.step !== "done" || c.step !== "done" || b.timeout || c.timeout) { notdone.push(`${f.split("/").pop()} base:${b.timeout ? "timeout@" + b.step : b.step} cand:${c.timeout ? "timeout@" + c.step : c.step + " " + (c.repair ?? "")}`); continue; }
  if (b.loadOk === false) continue;
  const sb = ["stl", "obj", "ply"].every(x => b.h[x] === c.h[x]), sg = ["stl", "obj", "ply"].every(x => b.g[x] === c.g[x]);
  if (sb) bytes++; if (sg) geo++; if (b.h.res === c.h.res) res++; if (b.h.an === c.h.an) an++;
  if (!sg) { diff.push(f); const d = []; for (const x of ["stl", "obj", "ply"]) for (const k of Object.keys(b.m[x])) if (b.m[x][k] !== c.m[x][k]) d.push(`${x}.${k} ${b.m[x][k]}→${c.m[x][k]}`); metric.push(`${f.split("/").pop()}: ${d.join(", ") || "same measurements"}`); }
  tb += b.repair; tc += c.repair; if (c.repair > b.repair * 1.25 && c.repair - b.repair > 250) { slower++; slow.push(`${f.split("/").pop()} ${b.repair}→${c.repair}`); } }
console.log(`compared ${n}; not finished: ${notdone.length}`); notdone.forEach(x => console.log("  " + x));
console.log(`both finished: identical bytes ${bytes}, identical triangles ${geo}, identical repair report ${res}, identical analysis ${an}`);
console.log(`total repair s: base ${(tb / 1000).toFixed(0)} cand ${(tc / 1000).toFixed(0)}; cand slower by >25% and >250ms on ${slower}`); slow.slice(0, 10).forEach(x => console.log("  " + x));
metric.slice(0, Number(rows)).forEach(x => console.log("  DIFF " + x));
