import * as THREE from 'three';
import type { Board, Edge } from '../shared/board.ts';
import { Builder, hexagon, roundedPolygon, slab } from './builder.ts';
import { MATTE } from './material.ts';
import { C } from './palette.ts';
import { harbourModel, numberToken } from './pieces.ts';
import { TOP, tileGeometry } from './tiles.ts';

/** Turns a piece built along x so that it lies along an edge. */
export function edgeTurn(board: Board, edge: Edge): number {
  const [a, b] = edge.corners.map((c) => board.corners[c]);
  return -Math.atan2(b.z - a.z, b.x - a.x);
}

/** The island: beach, tiles, numbers and harbours. Pieces are placed on top of it. */
export function boardModel(board: Board, seed: number): THREE.Group {
  const group = new THREE.Group();

  // The beach is made of overlapping hexagons, a wet one under a dry one.
  const beach = new Builder();
  const wet = slab(roundedPolygon(hexagon(1.125), 0.2), 0.12, 0.05, 4);
  const dry = slab(roundedPolygon(hexagon(1.045), 0.12), 0.12, 0.035, 4);
  for (const t of board.tiles) {
    beach.add(wet, C.sandWet, { at: [t.x, -0.165, t.z] });
    beach.add(dry, C.sand, { at: [t.x, -0.12, t.z] });
  }
  const sand = new THREE.Mesh(beach.build(), MATTE);
  sand.receiveShadow = true;
  group.add(sand);

  board.tiles.forEach((tile, i) => {
    const mesh = new THREE.Mesh(tileGeometry(tile.terrain, seed * 101 + i), MATTE);
    mesh.position.set(tile.x, 0, tile.z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.tile = i;
    group.add(mesh);
    if (tile.number) {
      const token = numberToken(tile.number);
      token.position.set(tile.x, TOP, tile.z);
      token.userData.number = tile.number;
      token.userData.tile = i;
      group.add(token);
    }
  });

  for (const h of board.harbours) {
    const edge = board.edges[h.edge];
    const land = board.tiles[edge.tiles[0]];
    const model = harbourModel(h);
    model.position.set(edge.x, 0, edge.z);
    model.rotation.y = Math.atan2(edge.x - land.x, edge.z - land.z);
    group.add(model);
  }
  return group;
}
