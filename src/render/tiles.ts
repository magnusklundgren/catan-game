import * as THREE from 'three';
import type { Terrain } from '../shared/board.ts';
import { seeded, type Random } from '../shared/random.ts';
import { ball, Builder, hexagon, roundedBox, roundedPolygon, slab, softened, turned } from './builder.ts';
import { C } from './palette.ts';

/** Height of a tile's surface above the sand the paths lie on. */
export const TOP = 0.075;
/** Corner radius of the raised surface. The gap to the next tile is where paths go. */
export const PLATEAU = 0.885;
/** Kept free in the middle for the number. */
const CLEAR = 0.36;

const inHex = (x: number, z: number, r: number) =>
  Math.abs(x) <= r * 0.866 && Math.abs(x) * 0.5 + Math.abs(z) * 0.866 <= r * 0.866;

/** Spots spread evenly at random, clear of the middle and the rim. */
function scatter(random: Random, count: number, gap: number, rim = 0.76, clear = CLEAR): Array<[number, number]> {
  const spots: Array<[number, number]> = [];
  for (let tries = 0; tries < 3000 && spots.length < count; tries++) {
    const x = (random() * 2 - 1) * rim;
    const z = (random() * 2 - 1) * rim;
    if (!inHex(x, z, rim) || Math.hypot(x, z) < clear) continue;
    if (spots.every(([a, b]) => Math.hypot(a - x, b - z) >= gap)) spots.push([x, z]);
  }
  return spots;
}

const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)];
const between = (random: Random, a: number, b: number) => a + random() * (b - a);

const SURFACE = slab(roundedPolygon(hexagon(PLATEAU), 0.13), TOP + 0.02, 0.022, 4);
const ground = (b: Builder, colour: string) => b.add(SURFACE, colour, { at: [0, -0.02, 0], shade: 0.18 });

/** Things near the middle stay low, so the number shows from any side. */
const reach = (x: number, z: number) => 0.17 + Math.max(0, Math.hypot(x, z) - 0.38) * 0.75;

/* ------------------------------------------------------------------ timber */

const pineTier = turned([[0.0, -0.01], [0.94, 0], [1, 0.05], [0.93, 0.13], [0.1, 0.96], [0, 1]], 11);
const trunk = new THREE.CylinderGeometry(0.8, 1, 1, 8).translate(0, 0.5, 0);
const crown = ball(1, 1);

function pine(b: Builder, x: number, z: number, h: number, colour: string, turn: number) {
  b.add(trunk, C.trunk, { at: [x, TOP, z], scale: [0.016, h * 0.25, 0.016] });
  const tiers = h > 0.3 ? 3 : 2;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    b.add(pineTier, colour, {
      at: [x, TOP + h * (0.14 + t * 0.7), z], turn: [0, turn + i, 0],
      scale: [h * (0.3 - t * 0.17), h * (0.46 - t * 0.12), h * (0.3 - t * 0.17)], shade: 0.3, sway: 0.0035 * (i + 1),
    });
  }
}

function birch(b: Builder, x: number, z: number, h: number) {
  b.add(trunk, C.bark, { at: [x, TOP, z], scale: [0.013, h * 0.5, 0.013] });
  b.add(crown, C.birch, { at: [x, TOP + h * 0.68, z], scale: [h * 0.24, h * 0.34, h * 0.24], shade: 0.28, sway: 0.006 });
}

function timber(b: Builder, random: Random) {
  ground(b, C.forest);
  for (const [x, z] of scatter(random, 22, 0.165)) {
    const h = Math.min(between(random, 0.24, 0.42), reach(x, z));
    if (random() < 0.16) birch(b, x, z, h * 0.85);
    else pine(b, x, z, h, new THREE.Color(C.pine).lerp(new THREE.Color(C.pineLight), random()).getStyle(), random() * 6);
  }
}

/* ------------------------------------------------------------------ barley */

const ear = turned([[0.3, 0], [0.5, 0.25], [1, 0.55], [0.7, 0.84], [0, 1]], 6);

function barley(b: Builder, random: Random) {
  ground(b, C.field);
  const angle = pick(random, [0, 1, 2]) * (Math.PI / 3) + Math.PI / 6;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const pitch = 0.142;
  for (let row = -5; row <= 5; row++) {
    const across = row * pitch;
    // Walk along the row and keep the stretches that are on the tile and off the middle.
    let from: number | null = null;
    for (let i = -80; i <= 80; i++) {
      const along = i / 100;
      const x = along * cos - across * sin;
      const z = along * sin + across * cos;
      const inside = i < 80 && inHex(x, z, 0.77) && Math.hypot(x, z) > CLEAR + 0.02;
      if (inside && from === null) from = along;
      if (!inside && from !== null) {
        const length = along - from;
        if (length > 0.08) {
          const mid = from + length / 2;
          const tone = row % 2 ? C.barley : C.barleyLight;
          b.add(roundedBox(length, 0.03, 0.088, 0.012), C.soil, {
            at: [mid * cos - across * sin, TOP - 0.005, mid * sin + across * cos], turn: [0, -angle, 0], shade: 0.32,
          });
          const n = Math.max(1, Math.round(length / 0.05));
          for (let k = 0; k < n; k++) {
            const a = from + ((k + 0.5) / n) * length;
            const off = across + (k % 2 ? 0.013 : -0.013);
            b.add(ear, tone, {
              at: [a * cos - off * sin, TOP + 0.012, a * sin + off * cos], turn: [0, random() * 6, 0],
              scale: [0.031, between(random, 0.135, 0.165), 0.031], shade: 0.3, sway: 0.008,
            });
          }
        }
        from = null;
      }
    }
  }
}

/* -------------------------------------------------------------------- wool */

const fleece = ball(1, 2);

export function sheep(b: Builder, x: number, z: number, turn: number, size = 1, y = TOP) {
  const at = (dx: number, dy: number, dz: number): [number, number, number] => [
    x + (dx * Math.cos(turn) + dz * Math.sin(turn)) * size, y + dy * size, z + (-dx * Math.sin(turn) + dz * Math.cos(turn)) * size,
  ];
  for (const [dx, dz] of [[-0.036, -0.022], [-0.036, 0.022], [0.036, -0.022], [0.036, 0.022]]) {
    b.add(trunk, C.face, { at: at(dx, 0, dz), scale: [0.0085 * size, 0.05 * size, 0.0085 * size] });
  }
  b.add(fleece, C.wool, { at: at(0, 0.082, 0), turn: [0, turn, 0], scale: [0.078 * size, 0.054 * size, 0.053 * size], shade: 0.16 });
  b.add(fleece, C.wool, { at: at(0.06, 0.12, 0), turn: [0, turn, 0], scale: 0.029 * size });
  b.add(fleece, C.face, { at: at(0.085, 0.108, 0), turn: [0, turn, -0.5], scale: [0.031 * size, 0.022 * size, 0.021 * size] });
  for (const side of [-1, 1]) {
    b.add(fleece, C.face, { at: at(0.066, 0.116, side * 0.029), turn: [side * 0.5, turn, 0], scale: [0.007 * size, 0.007 * size, 0.017 * size] });
  }
}

function wool(b: Builder, random: Random) {
  ground(b, C.heath);
  // Low rises, just enough to break up the flat green.
  for (const [x, z] of scatter(random, 4, 0.5, 0.56, 0.42)) {
    b.add(fleece, C.heathLight, { at: [x, TOP - 0.01, z], scale: [between(random, 0.17, 0.22), 0.035, between(random, 0.15, 0.19)] });
  }
  const spots = scatter(random, 15, 0.19, 0.73, 0.4);
  spots.forEach(([x, z], i) => {
    if (i < 4) return sheep(b, x, z, random() * 6.28, between(random, 1.12, 1.3), TOP + 0.012);
    for (let k = 0; k < 4; k++) {
      const r = between(random, 0.022, 0.036);
      b.add(crown, k % 3 ? C.heather : C.heatherLight, {
        at: [x + between(random, -0.038, 0.038), TOP + r * 0.5, z + between(random, -0.038, 0.038)], scale: [r, r * 0.95, r], shade: 0.32,
      });
    }
  });
}

/* -------------------------------------------------------------------- clay */

const dome = turned([[0, 0], [1, 0], [1, 0.35], [0.9, 0.62], [0.66, 0.86], [0.34, 0.98], [0, 1]], 24);
const brickShape = roundedBox(0.064, 0.026, 0.034, 0.004);

/** Bricks stacked to dry, each layer half a brick shorter than the one below. */
function brickStack(b: Builder, random: Random, x: number, z: number, turn: number, layers: number) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  for (let layer = 0; layer < layers; layer++) {
    const n = layers - layer;
    for (let i = 0; i < n; i++) {
      for (const across of [-0.019, 0.019]) {
        const along = (i - (n - 1) / 2) * 0.069;
        b.add(brickShape, pick(random, C.brick), {
          at: [x + along * cos + across * sin, TOP + 0.024 + layer * 0.028, z - along * sin + across * cos], turn: [0, turn, 0], shade: 0.12,
        });
      }
    }
  }
}

function clay(b: Builder, random: Random) {
  ground(b, C.clay);
  const first = Math.floor(random() * 6);
  for (let k = 0; k < 6; k++) {
    const [a, c] = [((k * 60 - 90) * Math.PI) / 180, ((k * 60 - 30) * Math.PI) / 180];
    const point = (angle: number, r: number): [number, number] => [Math.cos(angle) * r, Math.sin(angle) * r];
    const quad: Array<[number, number]> = [point(a + 0.095, 0.4), point(a + 0.05, 0.78), point(c - 0.05, 0.78), point(c - 0.095, 0.4)];
    const middle = (a + c) / 2;
    const mid = point(middle, 0.52);
    const shrink = (by: number) => quad.map(([x, z]): [number, number] => [mid[0] + (x - mid[0]) * by, mid[1] + (z - mid[1]) * by]);
    // Extrusion flips z, so mirror the outline to land where it was drawn.
    const flip = (points: Array<[number, number]>) => points.map(([x, z]): [number, number] => [x, -z]).reverse();
    const role = (k - first + 6) % 6;
    const along = -middle - Math.PI / 2;
    if (role === 0 || role === 3) {
      // A drying yard.
      b.add(slab(roundedPolygon(flip(quad), 0.05), 0.026, 0.01, 2), C.yard, { at: [0, TOP - 0.004, 0] });
      const spot = point(middle, 0.565);
      if (role === 0) {
        const place = (s: number): [number, number] => [spot[0] + Math.cos(along) * s, spot[1] - Math.sin(along) * s];
        const [kx, kz] = place(0.095);
        b.add(dome, C.kiln, { at: [kx, TOP + 0.02, kz], scale: [0.094, 0.13, 0.094], shade: 0.25 });
        b.add(turned([[0, 0], [0.03, 0], [0.026, 0.085], [0.032, 0.09], [0.032, 0.1], [0, 0.1]], 16), C.kiln, { at: [kx, TOP + 0.13, kz] });
        const inward = point(middle + Math.PI, 0.088);
        b.add(ball(1, 2), '#4a2118', { at: [kx + inward[0], TOP + 0.03, kz + inward[1]], turn: [0, along, 0], scale: [0.034, 0.046, 0.016] });
        brickStack(b, random, ...place(-0.12), along, 2);
      } else {
        for (const s of [-0.12, 0.12]) brickStack(b, random, spot[0] + Math.cos(along) * s, spot[1] - Math.sin(along) * s, along, 3);
      }
      continue;
    }
    // A pit: a pale rim around dark clay, cut in steps.
    const tone = pick(random, C.pit);
    b.add(slab(roundedPolygon(flip(quad), 0.05), 0.036, 0.012, 3), C.clayRim, { at: [0, TOP - 0.004, 0] });
    b.add(slab(roundedPolygon(flip(shrink(0.84)), 0.04), 0.006, 0.002, 1), tone, { at: [0, TOP + 0.0295, 0] });
    [0.44, 0.515, 0.59].forEach((r) => {
      const [x, z] = point(middle, r);
      b.add(roundedBox(r * 0.7, 0.016, 0.032, 0.006), C.brick[1], { at: [x, TOP + 0.03, z], turn: [0, along, 0] });
    });
  }
}

/* ------------------------------------------------------------------- stone */

const column = slab(roundedPolygon(hexagon(1), 0.12), 1, 0.045, 1);

function stone(b: Builder, random: Random) {
  ground(b, C.rock);
  const r = 0.079;
  const facing = random() * 6.28;
  for (let row = -7; row <= 7; row++) {
    for (let i = -7; i <= 7; i++) {
      const x = (i + (row % 2 ? 0.5 : 0)) * r * 1.732;
      const z = row * r * 1.5;
      const middle = Math.hypot(x, z);
      if (!inHex(x, z, 0.76) || middle < CLEAR + 0.035) continue;
      const ridge = 0.5 + 0.5 * Math.cos(Math.atan2(z, x) - facing);
      const second = Math.max(0, Math.cos(Math.atan2(z, x) - facing - 2.4)) ** 3;
      const h = Math.min(reach(x, z) * 1.05, 0.035 + (0.34 * ridge ** 2.2 + 0.17 * second) * between(random, 0.68, 1.1));
      if (h < 0.05 && random() < 0.45) continue;
      const tone = Math.min(3, Math.floor(h * 8 + random() * 1.1));
      b.add(column, C.basalt[tone], { at: [x, TOP - 0.006, z], scale: [r * 0.965, h, r * 0.965], shade: 0.34 });
      if (h < 0.17 && random() < 0.3) {
        b.add(column, C.moss, { at: [x, TOP - 0.006 + h - 0.004, z], scale: [r * 0.86, 0.011, r * 0.86] });
      }
    }
  }
}

/* -------------------------------------------------------------------- sand */

function sand(b: Builder, random: Random) {
  ground(b, C.sand);
  // Dunes as one height field: gentle on the windward side, steep on the other.
  const heading = random() * 6.28;
  const phase = random() * 6;
  const size = 64;
  const g = new THREE.PlaneGeometry(1.7, 1.7, size, size).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const lift: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const u = x * Math.cos(heading) + z * Math.sin(heading);
    const v = -x * Math.sin(heading) + z * Math.cos(heading);
    const t = (((u * 1.75 + 0.13 * Math.sin(v * 3.4 + phase) + phase) % 1) + 1) % 1;
    const wave = t < 0.72 ? THREE.MathUtils.smootherstep(t / 0.72, 0, 1) : 1 - THREE.MathUtils.smootherstep((t - 0.72) / 0.28, 0, 1);
    const rim = Math.min(0.78 - Math.abs(x) / 0.866, 0.78 - (Math.abs(x) * 0.5 + Math.abs(z) * 0.866) / 0.866);
    const h = 0.135 * wave * THREE.MathUtils.smoothstep(rim, 0, 0.2) * (0.72 + 0.28 * Math.sin(v * 2.2 + phase));
    lift.push(h);
    p.setY(i, h);
  }
  const index = g.index!.array;
  const keep: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    if ([0, 1, 2].every((k) => lift[index[i + k]] <= 0.0005)) continue;
    keep.push(index[i], index[i + 1], index[i + 2]);
  }
  g.setIndex(keep);
  b.add(softened(g, 60), '#f7e8c4', { at: [0, TOP - 0.0005, 0], shade: 0.24 });
  // A rowing boat the tide left behind.
  const a = heading + 1.1;
  const [bx, bz] = [Math.cos(a) * 0.53, Math.sin(a) * 0.53];
  rowboat(b, [bx, TOP + 0.062, bz], [0.16, -a + 0.6, 0.14], 0.8);
}

export function hull(length: number, width: number, height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const [l, w] = [length / 2, width / 2];
  shape.moveTo(-l, -w * 0.62);
  shape.quadraticCurveTo(-l * 0.2, -w * 1.25, l, 0);
  shape.quadraticCurveTo(-l * 0.2, w * 1.25, -l, w * 0.62);
  shape.closePath();
  const g = slab(shape, height, 0.008, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / height;
    const taper = 0.68 + 0.32 * t;
    const x = p.getX(i);
    p.setXYZ(i, x * (0.86 + 0.14 * t), p.getY(i) + (x > 0 ? (x / l) ** 2 * height * 0.35 * t : 0), p.getZ(i) * taper);
  }
  return softened(g, 35);
}

function rowboat(b: Builder, at: [number, number, number], turn: [number, number, number], s: number) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn));
  const put = (x: number, y: number, z: number): [number, number, number] => {
    const v = new THREE.Vector3(x * s, y * s, z * s).applyMatrix4(m);
    return [at[0] + v.x, at[1] + v.y, at[2] + v.z];
  };
  b.add(hull(0.32, 0.14, 0.062), '#4d8fa8', { at: put(0, 0, 0), turn, scale: s, shade: 0.2 });
  b.add(hull(0.27, 0.1, 0.012), C.woodDark, { at: put(-0.004, 0.056, 0), turn, scale: s });
  for (const x of [-0.07, 0.02]) b.add(roundedBox(0.024, 0.01, 0.12, 0.003), C.cream, { at: put(x, 0.062, 0), turn, scale: s });
}

const DRAW: Record<Terrain, (b: Builder, random: Random) => void> = { timber, barley, wool, clay, stone, sand };

/** One tile, centred on the origin. The seed decides every detail on it. */
export function tileGeometry(terrain: Terrain, seed: number): THREE.BufferGeometry {
  const b = new Builder();
  DRAW[terrain](b, seeded(seed * 7919 + 17));
  return b.build();
}
