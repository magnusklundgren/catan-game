// The map: tiles, the edges paths are built on, and the corners homes are built on.
// Everything refers to everything else by index, so a board is plain JSON.
import { shuffled, type Random } from './random.ts';

export const RESOURCES = ['timber', 'barley', 'wool', 'clay', 'stone'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Terrain = Resource | 'sand';

export interface Tile {
  x: number; z: number;
  terrain: Terrain;
  /** The dice total that makes this tile produce. Null on sand. */
  number: number | null;
  corners: number[];
  edges: number[];
  neighbours: number[];
}
export interface Corner { x: number; z: number; tiles: number[]; edges: number[]; neighbours: number[] }
export interface Edge { x: number; z: number; corners: [number, number]; tiles: number[] }
/** Trade `ratio` of one kind for one of anything. Null takes any resource. */
export interface Harbour { edge: number; resource: Resource | null; ratio: 2 | 3 }
export interface Board { tiles: Tile[]; corners: Corner[]; edges: Edge[]; harbours: Harbour[] }

export interface Layout {
  rows: number[];
  terrain: Record<Terrain, number>;
  numbers: number[];
  harbours: Array<Resource | null>;
}

export const LAYOUTS: Record<'small' | 'large', Layout> = {
  small: {
    rows: [3, 4, 5, 4, 3],
    terrain: { timber: 4, barley: 4, wool: 4, clay: 3, stone: 3, sand: 1 },
    numbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    harbours: [...RESOURCES, null, null, null, null],
  },
  large: {
    rows: [3, 4, 5, 6, 5, 4, 3],
    terrain: { timber: 6, barley: 6, wool: 6, clay: 5, stone: 5, sand: 2 },
    numbers: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
    harbours: [...RESOURCES, 'wool', null, null, null, null, null],
  },
};

export const layoutFor = (players: number): Layout => (players > 4 ? LAYOUTS.large : LAYOUTS.small);

const SQRT3 = Math.sqrt(3);
export const isHot = (n: number | null): boolean => n === 6 || n === 8;

/** Tiles are pointy-top with corner radius 1, centred on the origin. */
function skeleton(rows: readonly number[]): Omit<Board, 'harbours'> {
  const tiles: Tile[] = [];
  const corners: Corner[] = [];
  const edges: Edge[] = [];
  const cornerAt = new Map<string, number>();
  const edgeAt = new Map<string, number>();

  rows.forEach((count, row) => {
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * SQRT3;
      const z = (row - (rows.length - 1) / 2) * 1.5;
      const t = tiles.length;
      const tile: Tile = { x, z, terrain: 'sand', number: null, corners: [], edges: [], neighbours: [] };
      for (let k = 0; k < 6; k++) {
        const angle = ((k * 60 - 90) * Math.PI) / 180;
        const cx = x + Math.cos(angle);
        const cz = z + Math.sin(angle);
        const key = `${Math.round(cx * 100)},${Math.round(cz * 100)}`.replace(/-0(?=,|$)/g, '0');
        let c = cornerAt.get(key);
        if (c === undefined) {
          c = corners.push({ x: cx, z: cz, tiles: [], edges: [], neighbours: [] }) - 1;
          cornerAt.set(key, c);
        }
        corners[c].tiles.push(t);
        tile.corners.push(c);
      }
      for (let k = 0; k < 6; k++) {
        const a = tile.corners[k];
        const b = tile.corners[(k + 1) % 6];
        const pair: [number, number] = a < b ? [a, b] : [b, a];
        let e = edgeAt.get(pair.join());
        if (e === undefined) {
          e = edges.push({
            x: (corners[a].x + corners[b].x) / 2, z: (corners[a].z + corners[b].z) / 2, corners: pair, tiles: [],
          }) - 1;
          edgeAt.set(pair.join(), e);
          corners[a].edges.push(e);
          corners[b].edges.push(e);
          corners[a].neighbours.push(b);
          corners[b].neighbours.push(a);
        }
        for (const other of edges[e].tiles) {
          tile.neighbours.push(other);
          tiles[other].neighbours.push(t);
        }
        edges[e].tiles.push(t);
        tile.edges.push(e);
      }
      tiles.push(tile);
    }
  });
  return { tiles, corners, edges };
}

/** The shore as one closed walk of edges. */
export function coastline(board: Pick<Board, 'corners' | 'edges'>): number[] {
  const isCoast = (e: number) => board.edges[e].tiles.length === 1;
  const start = board.edges.findIndex((_, e) => isCoast(e));
  const walk = [start];
  let corner = board.edges[start].corners[1];
  for (;;) {
    const here = walk[walk.length - 1];
    const next = board.corners[corner].edges.find((e) => e !== here && isCoast(e))!;
    if (next === start) return walk;
    walk.push(next);
    const [a, b] = board.edges[next].corners;
    corner = a === corner ? b : a;
  }
}

export function makeBoard(layout: Layout, random: Random): Board {
  const { tiles, corners, edges } = skeleton(layout.rows);
  const terrain = shuffled(
    Object.entries(layout.terrain).flatMap(([kind, n]) => Array<Terrain>(n).fill(kind as Terrain)), random,
  );
  tiles.forEach((tile, i) => (tile.terrain = terrain[i]));

  // Place 6s and 8s first, never side by side. A bad start is simply dealt again.
  const land = tiles.map((_, i) => i).filter((i) => tiles[i].terrain !== 'sand');
  const hot = layout.numbers.filter(isHot);
  const calm = layout.numbers.filter((n) => !isHot(n));
  let spots: number[];
  do {
    spots = [];
    for (const i of shuffled(land, random)) {
      if (spots.length < hot.length && !tiles[i].neighbours.some((n) => spots.includes(n))) spots.push(i);
    }
  } while (spots.length < hot.length);
  shuffled(hot, random).forEach((n, k) => (tiles[spots[k]].number = n));
  const rest = shuffled(calm, random);
  for (const i of land) if (tiles[i].number === null) tiles[i].number = rest.pop()!;

  const coast = coastline({ corners, edges });
  const offset = Math.floor(random() * coast.length);
  const harbours = shuffled(layout.harbours, random).map((resource, k): Harbour => ({
    edge: coast[(offset + Math.floor((k * coast.length) / layout.harbours.length)) % coast.length],
    resource,
    ratio: resource ? 2 : 3,
  }));
  return { tiles, corners, edges, harbours };
}
