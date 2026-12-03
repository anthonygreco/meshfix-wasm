// Judges the downloaded STL against the uploaded STL, by what a slicer sees (positional
// open and non-manifold edges): how many repairs export a file worse than their input,
// and how many open inputs come out closed. usage: node exported-vs-input.mjs <results.jsonl>...
import { readFileSync } from "node:fs";
for (const p of process.argv.slice(2)) {
  const R = readFileSync(p, "utf8").trim().split("\n").map(l => JSON.parse(l)).filter(r => r.after && r.inputStl);
  let worse = 0, openUp = 0, nmUp = 0, openIn = 0, closed = 0, nmIn = 0, nmFree = 0; const list = [];
  for (const r of R) {
    const i = r.inputStl, e = r.formats.stl.exportStl;
    if (e.openEdges > i.openEdges) openUp++;
    if (e.nmEdges > i.nmEdges) nmUp++;
    if (e.openEdges > i.openEdges || e.nmEdges > i.nmEdges) { worse++; list.push(`${r.file} open ${i.openEdges}→${e.openEdges} nm ${i.nmEdges}→${e.nmEdges}`); }
    if (i.openEdges > 0) { openIn++; if (e.openEdges === 0) closed++; }
    if (i.nmEdges > 0) { nmIn++; if (e.nmEdges === 0) nmFree++; }
  }
  console.log(`${p}: ${R.length} STL inputs | export worse than input: ${worse} (open edges up ${openUp}, nm edges up ${nmUp}) | open inputs closed ${closed}/${openIn} | nm inputs made clean ${nmFree}/${nmIn}`);
  if (process.env.LIST) console.log(list.join("\n"));
}
