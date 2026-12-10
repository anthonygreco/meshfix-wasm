// Checks a damaged-set run against the live engine: every file whose exported STL, OBJ or PLY differs must be
// one on which the live engine's assertion build stops. Prints the counts and repair-time summaries.
// usage: node dcheck.mjs <live hrun.jsonl> <candidate hrun.jsonl> <live nsweep output, paths as in the list>
import { readFileSync } from "node:fs";
const [b, c, sw] = process.argv.slice(2);
const rd = p => new Map(readFileSync(p, "utf8").trim().split("\n").map(l => JSON.parse(l)).map(r => [r.file, r]));
const B = rd(b), C = rd(c); const abort = new Set(readFileSync(sw, "utf8").trim().split("\n").filter(l => l.startsWith("ABORT")).map(l => l.split(" ")[1]));
let same = 0, diffAbort = 0, diffNoAbort = [], abortSame = 0, unfinished = [];
for (const [f, x] of B) { const y = C.get(f); if (x.timeout || y.timeout || x.step !== "done" || y.step !== "done") { unfinished.push(f + (abort.has(f) ? " (0.8.0 aborts)" : "")); continue; }
  const eq = ["stl", "obj", "ply"].every(k => x.h[k] === y.h[k]); if (eq) { same++; if (abort.has(f)) abortSame++; } else if (abort.has(f)) diffAbort++; else diffNoAbort.push(f); }
console.log({ files: B.size, same, differAnd080Aborts: diffAbort, differAnd080DoesNotAbort: diffNoAbort, abortsButSameExport: abortSame, aborts: abort.size, unfinished });
const T = M => { const t = [...M.values()].map(r => r.timeout ? 300000 : r.repair).sort((a, b) => a - b); return { mean: Math.round(t.reduce((a, b) => a + b, 0) / t.length), median: t[t.length >> 1], over10: t.filter(x => x > 10000).length, over30: t.filter(x => x > 30000).length, max: t.at(-1) }; };
console.log("0.8.0", T(B), "cand", T(C));
