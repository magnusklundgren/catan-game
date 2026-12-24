import { describe, expect, it } from 'vitest';
import { coastline, isHot, LAYOUTS, makeBoard } from '../src/shared/board.ts';
import { seeded } from '../src/shared/random.ts';

const sizes = { small: [19, 54, 72, 30], large: [30, 80, 109, 38] } as const;

describe.each(['small', 'large'] as const)('%s board', (size) => {
  const layout = LAYOUTS[size];
  const boards = Array.from({ length: 300 }, (_, seed) => makeBoard(layout, seeded(seed)));

  it('has the right number of tiles, corners, edges and shore edges', () => {
    const b = boards[0];
    expect([b.tiles.length, b.corners.length, b.edges.length, coastline(b).length]).toEqual(sizes[size]);
  });

  it('links corners, edges and tiles both ways', () => {
    const b = boards[0];
    b.edges.forEach((edge, e) => {
      for (const c of edge.corners) expect(b.corners[c].edges).toContain(e);
      for (const t of edge.tiles) expect(b.tiles[t].edges).toContain(e);
    });
    b.tiles.forEach((tile, t) => {
      for (const n of tile.neighbours) expect(b.tiles[n].neighbours).toContain(t);
      expect(new Set(tile.neighbours).size).toBe(tile.neighbours.length);
    });
  });

  it('uses every terrain and number exactly as dealt', () => {
    for (const b of boards) {
      const numbers = b.tiles.flatMap((t) => t.number ?? []).sort((x, y) => x - y);
      expect(numbers).toEqual(layout.numbers);
      for (const t of b.tiles) expect(t.number === null).toBe(t.terrain === 'sand');
      for (const [kind, n] of Object.entries(layout.terrain)) {
        expect(b.tiles.filter((t) => t.terrain === kind)).toHaveLength(n);
      }
    }
  });

  it('never puts a 6 or 8 next to another 6 or 8', () => {
    for (const b of boards) {
      for (const t of b.tiles) if (isHot(t.number)) expect(t.neighbours.some((n) => isHot(b.tiles[n].number))).toBe(false);
    }
  });

  it('puts harbours on the shore without sharing a corner', () => {
    for (const b of boards) {
      const used = b.harbours.flatMap((h) => b.edges[h.edge].corners);
      expect(new Set(used).size).toBe(used.length);
      for (const h of b.harbours) expect(b.edges[h.edge].tiles).toHaveLength(1);
    }
  });
});
