// Reads an STL, OBJ or PLY file the way a slicer does: corners with the same coordinates are one
// point. Measures the file itself, never an engine's analysis of it.
//
//   triangles   triangles in the file
//   nonFinite   triangles with a NaN or infinite coordinate (left out of everything below)
//   zeroArea    triangles with area < 1e-10 (two corners at one position included)
//   openEdges   edges with one triangle
//   edges3      edges with three or more triangles
//   wrongWay    edges with two triangles that run along the edge in the same direction, so the
//               two triangles disagree on which way they face
//   holes       loops of open edges (open edges joined at their end points)
//   parts       pieces of triangles that share an edge
//   volume      signed volume (positive when the surface faces outward)
//
// Each triangle is also kept as an oriented key over shared position ids, so two files read with
// the same `ids` map can be compared triangle by triangle (see orientationDiff()).

export function parseMesh(bytes, ext) {
  const buf = Buffer.from(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes);
  if (ext === "stl") return parseStl(buf);
  if (ext === "obj") return parseObj(buf);
  if (ext === "ply") return parsePly(buf);
  throw new Error("unknown format " + ext);
}

// Every format comes back as a flat list of triangles: [x0,y0,z0, x1,y1,z1, x2,y2,z2] per triangle,
// as float32 values. Polygons are fanned from their first corner.
function parseStl(buf) {
  const ascii = buf.length >= 5 && buf.toString("ascii", 0, 5).toLowerCase() === "solid" && !binaryStlLooksRight(buf);
  if (!ascii) {
    const n = buf.readUInt32LE(80);
    const out = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      for (let k = 0; k < 9; k++) out[i * 9 + k] = buf.readFloatLE(o + k * 4);
    }
    return out;
  }
  const pts = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  const s = buf.toString("latin1");
  let m;
  while ((m = re.exec(s))) pts.push(Math.fround(+m[1]), Math.fround(+m[2]), Math.fround(+m[3]));
  return Float32Array.from(pts.slice(0, pts.length - (pts.length % 9)));
}
function binaryStlLooksRight(buf) {
  if (buf.length < 84) return false;
  return 84 + buf.readUInt32LE(80) * 50 === buf.length;
}

function parseObj(buf) {
  const v = [];
  const tris = [];
  for (const line of buf.toString("latin1").split("\n")) {
    if (line.startsWith("v ") || line.startsWith("v\t")) {
      const p = line.trim().split(/\s+/);
      v.push([Math.fround(+p[1]), Math.fround(+p[2]), Math.fround(+p[3])]);
    } else if (line.startsWith("f ") || line.startsWith("f\t")) {
      const idx = line.trim().split(/\s+/).slice(1).map(t => { const i = parseInt(t, 10); return i > 0 ? i - 1 : v.length + i; });
      for (let k = 1; k + 1 < idx.length; k++) tris.push(...v[idx[0]], ...v[idx[k]], ...v[idx[k + 1]]);
    }
  }
  return Float32Array.from(tris);
}

function parsePly(buf) {
  const headEnd = buf.indexOf("end_header");
  const header = buf.toString("latin1", 0, headEnd).split(/\r?\n/);
  let body = buf.indexOf("\n", headEnd) + 1;
  const format = header.find(l => l.startsWith("format")).split(/\s+/)[1];
  const elements = [];
  for (const l of header) {
    const p = l.trim().split(/\s+/);
    if (p[0] === "element") elements.push({ name: p[1], count: +p[2], props: [] });
    else if (p[0] === "property") elements.at(-1).props.push(p[1] === "list" ? { list: true, countType: p[2], type: p[3], name: p[4] } : { type: p[1], name: p[2] });
  }
  const size = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
  const le = format === "binary_little_endian";
  const read = (t, o) => {
    switch (t) {
      case "char": case "int8": return buf.readInt8(o);
      case "uchar": case "uint8": return buf.readUInt8(o);
      case "short": case "int16": return le ? buf.readInt16LE(o) : buf.readInt16BE(o);
      case "ushort": case "uint16": return le ? buf.readUInt16LE(o) : buf.readUInt16BE(o);
      case "int": case "int32": return le ? buf.readInt32LE(o) : buf.readInt32BE(o);
      case "uint": case "uint32": return le ? buf.readUInt32LE(o) : buf.readUInt32BE(o);
      case "float": case "float32": return le ? buf.readFloatLE(o) : buf.readFloatBE(o);
      default: return le ? buf.readDoubleLE(o) : buf.readDoubleBE(o);
    }
  };
  const v = [];
  const tris = [];
  let tokens = null, ti = 0;
  if (format === "ascii") { tokens = buf.toString("latin1", body).trim().split(/\s+/); }
  for (const el of elements) {
    for (let i = 0; i < el.count; i++) {
      const rec = {};
      for (const p of el.props) {
        if (p.list) {
          let n;
          if (tokens) n = +tokens[ti++]; else { n = read(p.countType, body); body += size[p.countType]; }
          const items = [];
          for (let k = 0; k < n; k++) { if (tokens) items.push(+tokens[ti++]); else { items.push(read(p.type, body)); body += size[p.type]; } }
          rec[p.name] = items;
        } else {
          if (tokens) rec[p.name] = +tokens[ti++]; else { rec[p.name] = read(p.type, body); body += size[p.type]; }
        }
      }
      if (el.name === "vertex") v.push([Math.fround(rec.x), Math.fround(rec.y), Math.fround(rec.z)]);
      else if (el.name === "face") {
        const idx = rec.vertex_indices ?? rec.vertex_index;
        for (let k = 1; k + 1 < idx.length; k++) tris.push(...v[idx[0]], ...v[idx[k]], ...v[idx[k + 1]]);
      }
    }
  }
  return Float32Array.from(tris);
}

// Position ids shared across files: pass the same map to compare two files triangle by triangle.
export function newIds() { return new Map(); }

export function measure(tris, ids = newIds()) {
  const n = tris.length / 9;
  const idOf = (x, y, z) => {
    const key = x + "," + y + "," + z;  // -0 and 0 print the same, as the engine compares them
    let id = ids.get(key);
    if (id === undefined) { id = ids.size; ids.set(key, id); }
    return id;
  };
  let nonFinite = 0, zeroArea = 0, volume = 0;
  const T = new Int32Array(n * 3).fill(-1);
  const valid = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    let finite = true;
    for (let k = 0; k < 9; k++) if (!Number.isFinite(tris[o + k])) finite = false;
    if (!finite) { nonFinite++; continue; }
    const a = idOf(tris[o], tris[o + 1], tris[o + 2]), b = idOf(tris[o + 3], tris[o + 4], tris[o + 5]), c = idOf(tris[o + 6], tris[o + 7], tris[o + 8]);
    T[i * 3] = a; T[i * 3 + 1] = b; T[i * 3 + 2] = c;
    const ux = tris[o + 3] - tris[o], uy = tris[o + 4] - tris[o + 1], uz = tris[o + 5] - tris[o + 2];
    const vx = tris[o + 6] - tris[o], vy = tris[o + 7] - tris[o + 1], vz = tris[o + 8] - tris[o + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (0.5 * Math.hypot(cx, cy, cz) < 1e-10) zeroArea++;
    volume += (tris[o] * (tris[o + 4] * tris[o + 8] - tris[o + 5] * tris[o + 7])
             - tris[o + 1] * (tris[o + 3] * tris[o + 8] - tris[o + 5] * tris[o + 6])
             + tris[o + 2] * (tris[o + 3] * tris[o + 7] - tris[o + 4] * tris[o + 6])) / 6;
    if (a !== b && b !== c && a !== c) valid[i] = 1;
  }
  // Undirected edges: triangle count, and the sum of directions (+1 low→high, -1 high→low).
  const P = ids.size + 1;
  const edgeCount = new Map(), edgeDir = new Map(), edgeFirst = new Map();
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let i = 0; i < n; i++) {
    if (!valid[i]) continue;
    for (let k = 0; k < 3; k++) {
      const p = T[i * 3 + k], q = T[i * 3 + (k + 1) % 3];
      const key = p < q ? p * P + q : q * P + p;
      edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
      edgeDir.set(key, (edgeDir.get(key) || 0) + (p < q ? 1 : -1));
      const f = edgeFirst.get(key);
      if (f === undefined) edgeFirst.set(key, i); else { const ra = find(f), rb = find(i); if (ra !== rb) parent[ra] = rb; }
    }
  }
  let openEdges = 0, edges3 = 0, wrongWay = 0;
  const loopParent = new Map();
  const lfind = x => { let r = x; while (loopParent.get(r) !== r) r = loopParent.get(r); loopParent.set(x, r); return r; };
  for (const [key, c] of edgeCount) {
    if (c === 1) {
      openEdges++;
      const p = Math.floor(key / P), q = key % P;
      if (!loopParent.has(p)) loopParent.set(p, p);
      if (!loopParent.has(q)) loopParent.set(q, q);
      const ra = lfind(p), rb = lfind(q);
      if (ra !== rb) loopParent.set(ra, rb);
    } else if (c >= 3) edges3++;
    else if (Math.abs(edgeDir.get(key)) === 2) wrongWay++;
  }
  let holes = 0;
  for (const [k] of loopParent) if (lfind(k) === k) holes++;
  let parts = 0;
  for (let i = 0; i < n; i++) if (valid[i] && find(i) === i) parts++;
  return { stats: { triangles: n, nonFinite, zeroArea, openEdges, edges3, wrongWay, holes, parts, volume }, T, valid };
}

// Oriented key of a triangle: rotated so its smallest id comes first.
const okey = (a, b, c) => (a <= b && a <= c) ? a + "," + b + "," + c : (b <= a && b <= c) ? b + "," + c + "," + a : c + "," + a + "," + b;

// Triangles of `b` compared with those of `a` (both measured with the same ids):
// same = present in `a` facing the same way, reversed = present in `a` only facing the other way,
// other = not in `a` at all; missing = triangles of `a` with no counterpart in `b`.
export function orientationDiff(a, b) {
  const have = new Map();
  for (let i = 0; i < a.T.length / 3; i++) {
    if (!a.valid[i]) continue;
    const k = okey(a.T[i * 3], a.T[i * 3 + 1], a.T[i * 3 + 2]);
    have.set(k, (have.get(k) || 0) + 1);
  }
  let same = 0, reversed = 0, other = 0;
  for (let i = 0; i < b.T.length / 3; i++) {
    if (!b.valid[i]) continue;
    const x = b.T[i * 3], y = b.T[i * 3 + 1], z = b.T[i * 3 + 2];
    const k = okey(x, y, z), r = okey(x, z, y);
    if (have.get(k) > 0) { same++; have.set(k, have.get(k) - 1); }
    else if (have.get(r) > 0) { reversed++; have.set(r, have.get(r) - 1); }
    else other++;
  }
  let missing = 0;
  for (const [, c] of have) missing += c;
  return { same, reversed, other, missing };
}
