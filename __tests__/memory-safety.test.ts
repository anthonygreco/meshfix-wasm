/**
 * Regression: 0.7.0 and 0.8.0 read memory out of bounds in fillHoles() on some
 * heavily damaged files, in two places.
 *
 * flap-hidden-fan.stl: the fill removed a lone "flap" triangle with
 * delete_face(). One corner of the flap also carried a fan of triangles PMP's
 * rotation cannot reach from it, so delete_face() marked the corner deleted
 * while those triangles still used it, and the rebuild by position that
 * followed read a vertex that was gone. 0.8.0 exports this fixture with five
 * corners at positions the upload does not contain (around 2e-43).
 *
 * fill-copy-loop.stl: a boundary loop passed through a corner copy an earlier
 * fill in the same pass had made, which the position-id array did not cover
 * yet, so splitPinchedLoop() read past the end of the array.
 *
 * Repair never moves a point, so every corner of the exported file must be at
 * a position the upload has. That is what is checked here, with the triangle
 * count of the repaired file. The read itself is
 * caught by the native assertion build, which the release gate runs over the
 * corpus and the damaged set (research/2026-12-09-repair-speed/).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getModule } from './helpers/setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let module: any;
beforeAll(async () => { module = await getModule(); });

// Every corner of a binary STL, as "x,y,z".
function corners(bytes: Uint8Array): string[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getUint32(80, true);
  const out: string[] = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const o = 84 + 50 * i + 12 + 12 * k;
    out.push(`${dv.getFloat32(o, true)},${dv.getFloat32(o + 4, true)},${dv.getFloat32(o + 8, true)}`);
  }
  return out;
}

// The site's Auto Repair path, then the exported STL.
function repairAndExport(input: Uint8Array): Uint8Array {
  const a = new module.MeshAnalyzer();
  module.FS.writeFile('/tmp/ms-in.stl', input);
  expect(a.loadFromFile('/tmp/ms-in.stl')).toBe(true);
  a.weldVertices(1e-6);
  a.splitVertices();
  a.fillHoles(100);
  a.removeDegenerates(1e-10);
  a.fixNormals();
  expect(a.connectivityRebuilds()).toBe(0);
  expect(a.exportMesh('/tmp/ms-out.stl')).toBe(true);
  const out = module.FS.readFile('/tmp/ms-out.stl');
  a.delete();
  return out;
}

describe('repair keeps every exported corner at a position of the upload', () => {
  // Triangles in the repaired file. 0.8.0 gives 227 on fill-copy-loop: it
  // split the loop on ids read from beyond the array.
  for (const [name, triangles] of [['flap-hidden-fan', 53], ['fill-copy-loop', 225]] as const) {
    it(name, () => {
      const input = readFileSync(path.join(__dirname, `fixtures/${name}.stl`));
      const known = new Set(corners(input));
      const first = repairAndExport(input);
      const foreign = corners(first).filter(c => !known.has(c));
      expect(foreign).toEqual([]);
      expect(corners(first).length / 3).toBe(triangles);
      // The same upload repairs to the same bytes whatever ran before it.
      const second = repairAndExport(input);
      expect(Buffer.from(second).equals(Buffer.from(first))).toBe(true);
    });
  }
});
