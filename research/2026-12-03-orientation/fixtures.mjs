// Writes the orientation fixtures to __tests__/fixtures/orientation-*.stl: a closed UV sphere
// (24 segments around, 16 from pole to pole, radius 10; each pole is a single point, so there is no
// opening) with triangles turned the wrong way, and with triangles removed.
// usage: node fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "../../__tests__/fixtures");

export function sphere(U = 24, V = 16, R = 10) {
  const pts = [[0, 0, R]];
  for (let j = 1; j < V; j++) {
    const th = Math.PI * j / V;
    for (let i = 0; i < U; i++) {
      const ph = 2 * Math.PI * i / U;
      pts.push([R * Math.sin(th) * Math.cos(ph), R * Math.sin(th) * Math.sin(ph), R * Math.cos(th)]);
    }
  }
  pts.push([0, 0, -R]);
  const S = pts.length - 1;
  const ring = (j, i) => 1 + (j - 1) * U + ((i % U) + U) % U;
  const tris = [];
  for (let i = 0; i < U; i++) tris.push([0, ring(1, i), ring(1, i + 1)]);
  for (let j = 1; j < V - 1; j++) {
    for (let i = 0; i < U; i++) {
      tris.push([ring(j, i), ring(j + 1, i), ring(j + 1, i + 1)]);
      tris.push([ring(j, i), ring(j + 1, i + 1), ring(j, i + 1)]);
    }
  }
  for (let i = 0; i < U; i++) tris.push([S, ring(V - 1, i + 1), ring(V - 1, i)]);
  return { pts, tris };
}

export function stl({ pts, tris }) {
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write("meshfix-wasm orientation fixture", 0);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach((t, k) => {
    const [a, b, c] = t.map(i => pts[i]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    const o = 84 + k * 50;
    [...n.map(x => x / l), ...a, ...b, ...c].forEach((x, i) => buf.writeFloatLE(x, o + i * 4));
  });
  return buf;
}

const flip = t => [t[0], t[2], t[1]];

export function fixtures() {
  const base = sphere();
  const n = base.tris.length;
  const with_ = (flipIdx = [], dropIdx = [], first = null) => {
    let tris = base.tris.map((t, i) => flipIdx.includes(i) ? flip(t) : t);
    let order = tris.map((t, i) => i).filter(i => !dropIdx.includes(i));
    if (first !== null) order = [first, ...order.filter(i => i !== first)];
    return { pts: base.pts, tris: order.map(i => tris[i]) };
  };
  // A contiguous region: rings 5 to 7, the first 6 segments around (36 triangles).
  const region = [];
  for (let j = 5; j <= 7; j++) for (let i = 0; i < 6; i++) region.push(24 + (j - 1) * 48 + 2 * i, 24 + (j - 1) * 48 + 2 * i + 1);
  const eleven = [40, 97, 150, 211, 260, 333, 390, 455, 512, 580, 640];
  const five = [70, 180, 300, 420, 610];
  return {
    "orientation-sphere-closed": with_(),
    "orientation-sphere-flip1": with_([300]),
    "orientation-sphere-flip3": with_([100, 300, 500]),
    "orientation-sphere-flip-first": with_([300], [], 300),
    "orientation-sphere-flip-region": with_(region),
    "orientation-sphere-flip11-holes5": with_(eleven, five),
    "orientation-sphere-flip-next-to-hole": with_([301], [300]),
    _count: n,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(outDir, { recursive: true });
  for (const [name, mesh] of Object.entries(fixtures())) {
    if (name.startsWith("_")) continue;
    writeFileSync(path.join(outDir, name + ".stl"), stl(mesh));
    console.log(name, mesh.tris.length);
  }
}
