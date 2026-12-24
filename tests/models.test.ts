import { describe, expect, it } from 'vitest';
import type { Terrain } from '../src/shared/board.ts';
import { cabin, die, DIE_FACES, fogBank, goods, road, town } from '../src/render/pieces.ts';
import { PLAYER_COLOURS } from '../src/render/palette.ts';
import { tileGeometry } from '../src/render/tiles.ts';
import * as THREE from 'three';

const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
const total = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((m) => { if (m instanceof THREE.Mesh) n += triangles(m.geometry); });
  return n;
};
const kinds: Terrain[] = ['timber', 'barley', 'wool', 'clay', 'stone', 'sand'];

describe('tiles', () => {
  it.each(kinds)('%s is the same for the same seed, differs otherwise, and stays light and inside its hexagon', (kind) => {
    const [a, b, c] = [tileGeometry(kind, 3), tileGeometry(kind, 3), tileGeometry(kind, 4)];
    expect(a.attributes.position.array).toEqual(b.attributes.position.array);
    expect(a.attributes.position.array).not.toEqual(c.attributes.position.array);
    for (let seed = 0; seed < 12; seed++) {
      const g = tileGeometry(kind, seed);
      expect(triangles(g)).toBeLessThan(26000);
      const p = g.attributes.position;
      let widest = 0;
      let bad = 0;
      for (let i = 0; i < p.count; i++) {
        const [x, z] = [Math.abs(p.getX(i)), Math.abs(p.getZ(i))];
        widest = Math.max(widest, x, x * 0.5 + z * 0.866);
        if (!Number.isFinite(p.getY(i))) bad++;
        // Anything over the middle would hide the number. Sand has none.
        if (kind !== 'sand' && Math.hypot(x, z) < 0.25 && p.getY(i) > 0.09) bad++;
      }
      expect(bad).toBe(0);
      expect(widest).toBeLessThan(0.866);
    }
  });
});

describe('pieces', () => {
  it('are light enough to have many of', () => {
    for (const c of PLAYER_COLOURS) {
      expect(total(road(c))).toBeLessThan(2500);
      expect(total(cabin(c))).toBeLessThan(3500);
      expect(total(town(c))).toBeLessThan(9000);
    }
    expect(total(fogBank())).toBeLessThan(10000);
    for (const r of ['timber', 'barley', 'wool', 'clay', 'stone'] as const) expect(total(goods(r))).toBeLessThan(8000);
  });
  it('has fog that never rises far enough inside the ring to hide the number', () => {
    const fog = fogBank();
    let inner = 9;
    let tallest = 0;
    for (let t = 0; t < 130; t += 5) {
      fog.userData.tick(t);
      fog.updateMatrixWorld(true);
      for (const cloud of fog.children as THREE.Mesh[]) {
        const p = cloud.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(cloud.matrixWorld);
          inner = Math.min(inner, Math.hypot(v.x, v.z));
          tallest = Math.max(tallest, v.y);
        }
      }
    }
    expect(inner).toBeGreaterThan(0.3);
    expect(tallest).toBeLessThan(0.36);
  });
  it('gives every player a different roof mark', () => {
    expect(new Set(PLAYER_COLOURS.map((c) => c.mark)).size).toBe(6);
  });
  it('has dice with opposite faces adding to seven', () => {
    for (let v = 1; v <= 6; v++) expect(DIE_FACES[v].clone().add(DIE_FACES[7 - v]).length()).toBe(0);
    expect(total(die('#fff', '#000'))).toBeLessThan(4000);
  });
});
