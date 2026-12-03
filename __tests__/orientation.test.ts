/**
 * Flipped triangles are turned around by repair (0.7.0 regression: they were kept
 * as cut-off one-triangle parts that fixNormals oriented on their own, so every
 * flipped triangle stayed the wrong way while flippedNormalCount read 0).
 *
 * Fixtures (research/2026-12-03-orientation/fixtures.mjs): a closed UV sphere,
 * 24 by 16, radius 10, 720 triangles, with triangles stored the wrong way round,
 * and with triangles removed. The exported file is checked by position, the way a
 * slicer reads it: a "wrong-way edge" has two triangles running along it in the
 * same direction.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getModule } from './helpers/setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => readFileSync(path.join(__dirname, `fixtures/orientation-sphere-${name}.stl`));
let module: any;
beforeAll(async () => { module = await getModule(); });

// Triangles of a binary STL as position ids, plus the file's signed volume.
function read(bytes: Uint8Array, ids = new Map<string, number>()) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getUint32(80, true);
  const tris: number[][] = [];
  let volume = 0;
  for (let i = 0; i < n; i++) {
    const p: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const o = 84 + 50 * i + 12 + 12 * k;
      p.push([dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)]);
    }
    const [a, b, c] = p;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    tris.push(p.map(q => {
      const key = q.join(',');
      if (!ids.has(key)) ids.set(key, ids.size);
      return ids.get(key)!;
    }));
  }
  return { tris, volume, ids };
}
function edges(tris: number[][]) {
  const count = new Map<string, number>(), dir = new Map<string, number>();
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const p = t[k], q = t[(k + 1) % 3];
    const key = p < q ? `${p},${q}` : `${q},${p}`;
    count.set(key, (count.get(key) ?? 0) + 1);
    dir.set(key, (dir.get(key) ?? 0) + (p < q ? 1 : -1));
  }
  let open = 0, three = 0, wrongWay = 0;
  for (const [k, c] of count) {
    if (c === 1) open++;
    else if (c >= 3) three++;
    else if (Math.abs(dir.get(k)!) === 2) wrongWay++;
  }
  return { open, three, wrongWay };
}
const turn = (t: number[]) => { const m = t.indexOf(Math.min(...t)); return [t[m], t[(m + 1) % 3], t[(m + 2) % 3]].join(','); };

function load(bytes: Uint8Array) {
  const a = new module.MeshAnalyzer();
  module.FS.writeFile('/tmp/o.stl', bytes);
  expect(a.loadFromFile('/tmp/o.stl')).toBe(true);
  return a;
}
function exportStl(a: any) {
  expect(a.exportMesh('/tmp/o-out.stl')).toBe(true);
  return module.FS.readFile('/tmp/o-out.stl') as Uint8Array;
}
const sitePath = (a: any) => { a.weldVertices(1e-6); a.splitVertices(); a.fillHoles(100); a.removeDegenerates(1e-10); a.fixNormals(); };
// The site offers "fill kept openings" only after a repair has run: auto repair, then fill-features.
const featurePath = (a: any) => { sitePath(a); a.fillHoles(100, true); a.removeDegenerates(1e-10); a.fixNormals(); };

const closedVolume = () => read(fixture('closed')).volume;

const cases: [string, number][] = [
  ['flip1', 1], ['flip3', 3], ['flip-first', 1], ['flip-region', 36], ['flip11-holes5', 11], ['flip-next-to-hole', -1],
];

describe.each(cases)('Orientation: %s', (name, flipped) => {
  if (flipped > 0) {
    it(`analysis on load reports ${flipped} flipped triangle(s)`, () => {
      const a = load(fixture(name));
      expect(a.getAnalysis().flippedNormalCount).toBe(flipped);
      a.delete();
    });
  }

  for (const [label, run] of [['site repair path', sitePath], ['fillFeatures path', featurePath], ['C++ repair()', (a: any) => a.repair(1e-6, 1e-10, 100)]] as const) {
    it(`${label}: the exported STL is the closed sphere, every triangle facing out`, () => {
      const a = load(fixture(name));
      run(a);
      const x = a.getAnalysis();
      expect(x.flippedNormalCount).toBe(0);
      expect(x.nonManifoldVertexCount).toBe(0);
      const out = read(exportStl(a));
      a.delete();
      expect(edges(out.tris)).toEqual({ open: 0, three: 0, wrongWay: 0 });
      expect(out.tris.length).toBe(720);
      expect(out.volume).toBeCloseTo(closedVolume(), 2);
    });
  }

  it('load and export with no repair keeps every triangle facing as uploaded', () => {
    const input = fixture(name);
    const ids = new Map<string, number>();
    const before = read(input, ids);
    const a = load(input);
    const after = read(exportStl(a), ids);
    a.delete();
    expect(after.tris.map(turn).sort()).toEqual(before.tris.map(turn).sort());
  });

  it('repairing the repaired file again changes nothing', () => {
    const a = load(fixture(name));
    sitePath(a);
    const once = exportStl(a);
    a.delete();
    const b = load(once);
    sitePath(b);
    const r = b.fixNormals();
    const ids = new Map<string, number>();
    expect(read(exportStl(b), ids).tris.map(turn).sort()).toEqual(read(once, ids).tris.map(turn).sort());
    expect(r.facesReoriented).toBe(0);
    b.delete();
  });
});

describe('Orientation: control', () => {
  it('the clean closed sphere loads with nothing flipped and repair turns nothing', () => {
    const a = load(fixture('closed'));
    expect(a.getAnalysis().flippedNormalCount).toBe(0);
    const r = a.repair(1e-6, 1e-10, 100);
    expect(r.fixNormals.facesReoriented).toBe(0);
    expect(r.fixNormals.componentsFlipped).toBe(0);
    a.delete();
  });

  it('a sphere stored entirely inside-out is turned outward as a whole', () => {
    const src = fixture('closed');
    const inv = new Uint8Array(src);
    const dv = new DataView(inv.buffer);
    const n = dv.getUint32(80, true);
    for (let i = 0; i < n; i++) {
      const o = 84 + 50 * i + 24;
      const b = inv.slice(o, o + 12);
      inv.copyWithin(o, o + 12, o + 24);
      inv.set(b, o + 12);
    }
    const a = load(inv);
    expect(read(inv).volume).toBeLessThan(0);
    sitePath(a);
    const out = read(exportStl(a));
    a.delete();
    expect(edges(out.tris).wrongWay).toBe(0);
    expect(out.volume).toBeCloseTo(closedVolume(), 2);
  });
});
