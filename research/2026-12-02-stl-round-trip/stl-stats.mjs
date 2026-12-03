// Topology of an STL file by position, the way a slicer sees it: corners with identical
// float coordinates are the same point. Counts undirected edges by how many triangles use them.
//   triangles      triangles in the file
//   collapsed      triangles with two corners at the same position (no edges counted for them)
//   openEdges      edges used by exactly 1 triangle
//   nmEdges        edges used by more than 2 triangles
export function stlStats(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const tris = parseStl(u8);
  const ids = new Map();
  const id = (x, y, z) => {
    const k = x + "," + y + "," + z;
    let v = ids.get(k);
    if (v === undefined) { v = ids.size; ids.set(k, v); }
    return v;
  };
  const edges = new Map();
  let collapsed = 0;
  for (const t of tris) {
    const a = id(t[0], t[1], t[2]), b = id(t[3], t[4], t[5]), c = id(t[6], t[7], t[8]);
    if (a === b || b === c || a === c) { collapsed++; continue; }
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = p < q ? p * 16777216 + q : q * 16777216 + p;  // exact below 2^53: up to 16.7M points
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  let openEdges = 0, nmEdges = 0;
  for (const n of edges.values()) { if (n === 1) openEdges++; else if (n > 2) nmEdges++; }
  return { triangles: tris.length, collapsed, openEdges, nmEdges };
}

function parseStl(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const head = new TextDecoder().decode(u8.subarray(0, 5)).toLowerCase();
  const n = u8.byteLength >= 84 ? dv.getUint32(80, true) : -1;
  const binary = head !== "solid" || u8.byteLength === 84 + 50 * n;
  const out = [];
  if (binary) {
    for (let i = 0, o = 84; i < n; i++, o += 50) {
      const t = new Array(9);
      for (let j = 0; j < 9; j++) t[j] = dv.getFloat32(o + 12 + 4 * j, true);
      if (t.every(Number.isFinite)) out.push(t);
    }
    return out;
  }
  const f32 = new Float32Array(1);
  const r = x => { f32[0] = x; return f32[0]; };
  const lines = new TextDecoder().decode(u8).split(/\r?\n/);
  let cur = [];
  for (const line of lines) {
    const s = line.trim();
    if (/^vertex\s/i.test(s)) {
      const p = s.split(/\s+/).slice(1, 4).map(Number).map(r);
      cur.push(...p);
      if (cur.length === 9) { if (cur.every(Number.isFinite)) out.push(cur); cur = []; }
    } else if (/^outer/i.test(s)) cur = [];
  }
  return out;
}
