/**
 * A repaired mesh, exported and loaded again, must show exactly what the repair
 * reported (justfixstl.com: a repaired STL re-uploaded showed the same defects),
 * and repairing it a second time must change nothing.
 *
 * Fixtures:
 * - pinched holes: an octahedron with two faces removed that touch only at the
 *   top vertex, so the two holes share one vertex.
 * - fin: a closed tetrahedron plus a third triangle on one of its edges, so that
 *   edge has three triangles. The reader must keep all of them (it used to drop
 *   the third and report a hole that was not in the file).
 * - round-trip-*.stl: two-triangle cases delta-debugged from local models that
 *   failed the round trip on 0.6.1 (research/2026-12-02-stl-round-trip/).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getModule } from './helpers/setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let module: any;
beforeAll(async () => { module = await getModule(); });

type V = [number, number, number];
function stl(tris: [V, V, V][]): Uint8Array {
  const b = new Uint8Array(84 + 50 * tris.length);
  const dv = new DataView(b.buffer);
  dv.setUint32(80, tris.length, true);
  tris.forEach((t, i) => t.forEach((v, j) => v.forEach((c, k) =>
    dv.setFloat32(84 + 50 * i + 12 + 12 * j + 4 * k, c, true))));
  return b;
}

const O: V[] = [[0, 0, 1], [1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
const octa: [number, number, number][] = [
  [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4],
];
// Faces 0 and 2 touch only at vertex 0.
const pinched = stl(octa.filter((_, i) => i !== 0 && i !== 2).map(f => f.map(i => O[i]) as [V, V, V]));

const T: V[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]];
const fin = stl(([[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2], [0, 1, 4]] as [number, number, number][])
  .map(f => f.map(i => T[i]) as [V, V, V]));

const KEYS = ['vertexCount', 'faceCount', 'boundaryEdges', 'holeCount', 'nonManifoldEdgeCount',
  'nonManifoldVertexCount', 'isWatertight', 'connectedComponents', 'flippedNormalCount',
  'degenerateTriangleCount'];
const pick = (a: any) => Object.fromEntries(KEYS.map(k => {
  expect(a[k], k).toBeDefined();
  return [k, a[k]];
}));

function load(bytes: Uint8Array, name: string) {
  const a = new module.MeshAnalyzer();
  module.FS.writeFile(`/tmp/${name}`, bytes);
  expect(a.loadFromFile(`/tmp/${name}`)).toBe(true);
  return a;
}
function siteRepair(a: any) {
  a.weldVertices(1e-6); a.splitVertices(); a.fillHoles(100); a.removeDegenerates(1e-10); a.fixNormals();
}

const cases: [string, () => Uint8Array][] = [
  ['pinched holes', () => pinched],
  ['fin (edge with three triangles)', () => fin],
  ['car phone holder (0.6.1 failure)', () => readFileSync(path.join(__dirname, 'fixtures/round-trip-car-phone-holder.stl'))],
  ['usb dust cap (0.6.1 failure)', () => readFileSync(path.join(__dirname, 'fixtures/round-trip-usb-dust-cap.stl'))],
];

describe('Reader keeps every triangle', () => {
  it('a fin loads with all 5 triangles and 1 edge shared by three', () => {
    const a = load(fin, 'fin.stl');
    const x = a.getAnalysis();
    expect(x.faceCount).toBe(5);
    expect(x.nonManifoldEdgeCount).toBe(1);
    a.delete();
  });

  it('pinched holes load as 2 holes and nothing non-manifold on edges', () => {
    const a = load(pinched, 'pinched.stl');
    const x = a.getAnalysis();
    expect(x.faceCount).toBe(6);
    expect(x.holeCount).toBe(2);
    expect(x.nonManifoldEdgeCount).toBe(0);
    a.delete();
  });

  it('pinched holes repair to a closed surface', () => {
    const a = load(pinched, 'pinched.stl');
    siteRepair(a);
    const x = a.getAnalysis();
    expect(x.holeCount).toBe(0);
    expect(x.nonManifoldEdgeCount).toBe(0);
    expect(x.isWatertight).toBe(true);
    a.delete();
  });
});

describe.each(cases)('Round trip: %s', (_name, bytes) => {
  for (const ext of ['stl', 'obj', 'ply']) {
    it(`repair, export .${ext}, reload: the analysis is the same`, () => {
      const a = load(bytes(), 'in.stl');
      siteRepair(a);
      const repaired = pick(a.getAnalysis());
      expect(a.exportMesh(`/tmp/out.${ext}`)).toBe(true);
      a.delete();
      const b = new module.MeshAnalyzer();
      expect(b.loadFromFile(`/tmp/out.${ext}`)).toBe(true);
      expect(pick(b.getAnalysis())).toEqual(repaired);
      b.delete();
    });
  }

  it('repairing the exported STL again changes nothing', () => {
    const a = load(bytes(), 'in.stl');
    siteRepair(a);
    const once = pick(a.getAnalysis());
    a.exportMesh('/tmp/once.stl');
    a.delete();
    const b = new module.MeshAnalyzer();
    b.loadFromFile('/tmp/once.stl');
    siteRepair(b);
    expect(pick(b.getAnalysis())).toEqual(once);
    b.delete();
  });
});
