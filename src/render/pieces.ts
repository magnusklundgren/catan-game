import * as THREE from 'three';
import type { Harbour, Resource } from '../shared/board.ts';
import { seeded } from '../shared/random.ts';
import { ball, Builder, gable, hexagon, roundedBox, roundedPolygon, slab, softened, turned } from './builder.ts';
import { ICONS } from './icons.ts';
import { GLOW, MATTE } from './material.ts';
import { C, RESOURCE_COLOUR, type PlayerColour } from './palette.ts';
import { hull } from './tiles.ts';

function solid(g: THREE.BufferGeometry, material: THREE.Material = MATTE): THREE.Mesh {
  const m = new THREE.Mesh(g, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/* ------------------------------------------------------------- player marks */

function markShape(mark: PlayerColour['mark'], r: number): THREE.Shape | THREE.Shape[] {
  const s = new THREE.Shape();
  const poly = (pts: Array<[number, number]>) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * r, y * r)));
  switch (mark) {
    case 'plus': return poly([[-0.32, -1], [0.32, -1], [0.32, -0.32], [1, -0.32], [1, 0.32], [0.32, 0.32], [0.32, 1], [-0.32, 1], [-0.32, 0.32], [-1, 0.32], [-1, -0.32], [-0.32, -0.32]]);
    case 'triangle': return poly([[-1, -0.75], [1, -0.75], [0, 1]]);
    case 'double': return [-0.62, 0.62].map((y) => poly([[-1.1, y - 0.3], [1.1, y - 0.3], [1.1, y + 0.3], [-1.1, y + 0.3]]));
    case 'bar': return poly([[-1.3, -0.36], [1.3, -0.36], [1.3, 0.36], [-1.3, 0.36]]);
    case 'ring':
      s.absarc(0, 0, r, 0, Math.PI * 2);
      s.holes.push(new THREE.Path().absarc(0, 0, r * 0.52, 0, Math.PI * 2, true) as THREE.Path);
      return s;
    case 'circle': s.absarc(0, 0, r * 0.92, 0, Math.PI * 2); return s;
  }
}
const markColour = (c: PlayerColour) => (c.id === 'white' ? C.ink : C.white);
const dark = (hex: string, by: number) =>
  hex === WHITE ? '#5c6c80' : new THREE.Color(hex).multiplyScalar(by).getStyle();
const WHITE = '#f7f7f5';

/* ------------------------------------------------------------ path and homes */

// Eight-sided and flat on top, turned so that its flat sides meet the next stone.
const cobble = turned([[1.05, 0], [1.03, 0.6], [0.84, 1], [0, 1.03]], 8).rotateY(Math.PI / 8);

/**
 * A cobbled road along x: uneven stones in the player's colour, set in gravel.
 * It runs nearly corner to corner, so roads join up where they meet.
 */
export function road(colour: PlayerColour): THREE.Object3D {
  const random = seeded(11);
  const b = new Builder();
  const length = 0.9;
  const near = (v: number) => v + (random() - 0.5) * 0.012;
  // The gravel bed has a worn, wavering edge.
  const edge: Array<[number, number]> = [];
  const steps = 9;
  for (let i = 0; i <= steps; i++) edge.push([(i / steps - 0.5) * length, near(-0.071)]);
  for (let i = steps; i >= 0; i--) edge.push([(i / steps - 0.5) * length, near(0.071)]);
  b.add(slab(roundedPolygon(edge, 0.03), 0.018, 0.006, 1, 2), colour.id === 'white' ? '#8a8780' : new THREE.Color('#a8936f').lerp(new THREE.Color(colour.hex), 0.35));

  const base = new THREE.Color(colour.hex);
  const [light, deep] = [new THREE.Color('#ffffff'), new THREE.Color(colour.id === 'white' ? '#8d97a3' : '#1d2230')];
  // Three courses along the road, shifted so the joints never line up.
  const [stones, width] = [11, 0.136];
  for (let course = 0; course < 3; course++) {
    const joints = [-length / 2 + 0.004];
    for (let i = 1; i < stones; i++) {
      joints.push(((i + (course % 2 ? 0.25 : -0.25)) / stones - 0.5) * length + (random() - 0.5) * 0.02);
    }
    joints.push(length / 2 - 0.004);
    for (let i = 0; i < stones; i++) {
      const [from, to] = [joints[i], joints[i + 1]];
      const t = random() - 0.5;
      b.add(cobble, base.clone().lerp(t < 0 ? light : deep, Math.abs(t) * 0.3), {
        at: [(from + to) / 2, 0.012, (course - 1) * (width / 3) + (random() - 0.5) * 0.004],
        turn: [0, (random() - 0.5) * 0.16, 0],
        scale: [(to - from) / 2 - 0.0015, 0.015 + random() * 0.004, width / 6 - 0.001], shade: 0.22,
      });
    }
  }
  for (let i = 0; i < 9; i++) {
    const r = 0.007 + random() * 0.006;
    b.add(cobble, i % 2 ? '#c9b893' : '#93825f', { at: [(random() - 0.5) * length * 0.94, 0.002, (i % 2 ? 1 : -1) * (0.078 + random() * 0.008)], scale: [r, r, r] });
  }
  return solid(b.build());
}

function roofMarks(b: Builder, colour: PlayerColour, w: number, wall: number, roof: number, r: number, at: [number, number, number]) {
  const slope = Math.atan2(roof, w / 2);
  const g = new THREE.ExtrudeGeometry(markShape(colour.mark, r), { depth: 0.006, bevelEnabled: false, curveSegments: 16 });
  for (const side of [-1, 1]) {
    const m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, -side),
      new THREE.Vector3(-side * Math.cos(slope), Math.sin(slope), 0),
      new THREE.Vector3(side * Math.sin(slope), Math.cos(slope), 0),
    ).setPosition(at[0] + side * (w / 4 + 0.008 + Math.sin(slope) * 0.022), at[1] + wall + roof / 2 + Math.cos(slope) * 0.022, at[2]);
    b.add(g.clone().applyMatrix4(m), markColour(colour));
  }
}

function house(b: Builder, glow: Builder, colour: PlayerColour, w: number, wall: number, roof: number, d: number, at: [number, number, number], roofTone: string = colour.hex, mark = true) {
  const [x, y, z] = at;
  b.add(gable(w, wall, roof, d), C.cream, { at, shade: 0.1 });
  // Roof: two thick panels that overhang the walls a little.
  const slope = Math.atan2(roof, w / 2);
  const run = Math.hypot(roof, w / 2) + 0.03;
  const thick = 0.022;
  for (const side of [-1, 1]) {
    const cx = side * (w / 4 + 0.008);
    const cy = wall + roof / 2 - 0.0;
    b.add(roundedBox(run, thick, d + 0.036, 0.006), roofTone, { at: [x + cx, y + cy, z], turn: [0, 0, -side * slope] });
  }
  b.add(roundedBox(0.026, 0.016, d + 0.042, 0.006), dark(colour.hex, 0.8), { at: [x, y + wall + roof + 0.012, z] });
  if (mark) roofMarks(b, colour, w, wall, roof, Math.min(0.05, d * 0.23), at);
  // Door on one gable, lit window on the other.
  b.add(roundedBox(0.044, 0.07, 0.01, 0.003), dark(colour.hex, 0.85), { at: [x, y, z + d / 2 + 0.002] });
  glow.add(roundedBox(0.042, 0.042, 0.008, 0.002), '#fff', { at: [x, y + wall * 0.62, z - d / 2 - 0.001] });
  for (const side of [-1, 1]) {
    for (const dz of [-0.24, 0.24]) glow.add(roundedBox(0.008, 0.036, 0.036, 0.002), '#fff', { at: [x + side * (w / 2 + 0.001), y + wall * 0.4, z + dz * d] });
  }
}

export function cabin(colour: PlayerColour): THREE.Object3D {
  const [b, glow] = [new Builder(), new Builder()];
  b.add(roundedBox(0.25, 0.024, 0.27, 0.008), '#b9b3a6');
  house(b, glow, colour, 0.19, 0.1, 0.105, 0.21, [0, 0.022, 0]);
  b.add(roundedBox(0.034, 0.09, 0.034, 0.005), C.cream, { at: [0.052, 0.17, -0.055] });
  b.add(roundedBox(0.042, 0.014, 0.042, 0.004), dark(colour.hex, 0.7), { at: [0.052, 0.256, -0.055] });
  return new THREE.Group().add(solid(b.build()), solid(glow.build(), GLOW));
}

/** A town: a bell tower, a hall and houses packed around a paved square. */
export function town(colour: PlayerColour): THREE.Object3D {
  const [b, glow] = [new Builder(), new Builder()];
  const trim = dark(colour.hex, 0.72);
  b.add(slab(roundedPolygon(hexagon(0.262), 0.07), 0.036, 0.008, 2), '#d8d1c3');
  const y = 0.034;
  // The hall carries the mark. The houses are a shade darker, so each roof stands out.
  const shade = colour.id === 'white' ? '#cdd3da' : colour.id === 'black' ? '#4d566b' : dark(colour.hex, 0.74);
  const put = (w: number, wall: number, roof: number, d: number, x: number, z: number, turn: number, hall = false) => {
    const [part, lit] = [new Builder(), new Builder()];
    house(part, lit, colour, w, wall, roof, d, [0, 0, 0], hall ? colour.hex : shade, hall);
    b.absorb(part, [x, y, z], turn);
    glow.absorb(lit, [x, y, z], turn);
  };
  put(0.155, 0.15, 0.09, 0.2, 0.1, 0.012, 0, true);
  put(0.1, 0.075, 0.055, 0.11, -0.115, 0.09, Math.PI / 2);

  const [tx, tz, side, tall] = [-0.082, -0.078, 0.118, 0.33];
  b.add(roundedBox(side, tall, side, 0.006), C.cream, { at: [tx, y, tz], shade: 0.1 });
  for (const h of [0.185, tall - 0.012]) b.add(roundedBox(side + 0.018, 0.02, side + 0.018, 0.004), h > 0.2 ? trim : colour.hex, { at: [tx, y + h, tz] });
  const spire = softened(new THREE.ConeGeometry(0.106, 0.165, 4, 1).rotateY(Math.PI / 4).translate(0, 0.0825, 0), 20);
  b.add(spire, colour.hex, { at: [tx, y + tall + 0.007, tz] });
  b.add(ball(0.0125, 1), trim, { at: [tx, y + tall + 0.174, tz] });
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const flat = (thin: number, wide: number): [number, number] => (dx ? [thin, wide] : [wide, thin]);
    const [w, d] = flat(0.006, 0.042);
    glow.add(roundedBox(w, 0.064, d, 0.002), '#fff', { at: [tx + dx * side * 0.5, y + 0.23, tz + dz * side * 0.5] });
  }
  return new THREE.Group().add(solid(b.build()), solid(glow.build(), GLOW));
}

/* --------------------------------------------------------------------- fog */

/**
 * The blocker. Small clouds that hang low over a tile and leave the number
 * showing, so everyone can see what is being held back.
 */
export function fogBank(): THREE.Group {
  const group = new THREE.Group();
  const random = seeded(4);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#8a86b5', emissiveIntensity: 0.14 });
  const low = new THREE.Color(C.fog[0]);
  const high = new THREE.Color(C.fog[1]);
  const count = 7;
  for (let i = 0; i < count; i++) {
    const b = new Builder();
    const lean = random() < 0.5 ? -1 : 1;
    // Along the cloud, across it, and the size of each puff.
    const puffs = [[0.02, 0, 0.128], [-0.125, 0.012, 0.094], [0.135, -0.01, 0.086], [-0.215, 0, 0.056], [0.215, 0.008, 0.052], [0.05, 0.062, 0.084]];
    for (const [along, across, r] of puffs) {
      const g = ball(r * (0.92 + random() * 0.16), r > 0.09 ? 3 : 2);
      const at = g.attributes.position;
      const n = g.attributes.normal;
      for (let k = 0; k < at.count; k++) {
        // Flat underneath, like a cloud drawn in one line.
        if (at.getY(k) < 0) {
          at.setY(k, at.getY(k) * 0.16);
          n.setXYZ(k, n.getX(k) * 0.5, -1, n.getZ(k) * 0.5);
        }
      }
      b.add(g, '#ffffff', { at: [along * lean, 0, across] });
    }
    const g = b.build();
    const [y, c] = [g.attributes.position, g.attributes.color];
    const tone = new THREE.Color();
    for (let k = 0; k < y.count; k++) {
      tone.copy(low).lerp(high, THREE.MathUtils.smoothstep(y.getY(k), -0.03, 0.1));
      c.setXYZ(k, tone.r, tone.g, tone.b);
    }
    const a = (i / count) * Math.PI * 2;
    const cloud = solid(g, material);
    cloud.scale.set(1.2, 1.25, 1.3);
    const height = 0.115 + (i % 2) * 0.055;
    const radius = 0.59 + (i % 2) * 0.04;
    cloud.position.set(Math.sin(a) * radius, height, Math.cos(a) * radius);
    cloud.rotation.y = a;
    cloud.userData.height = height;
    group.add(cloud);
  }
  group.userData.tick = (t: number) => {
    group.children.forEach((cloud, i) => {
      const a = (i / count) * Math.PI * 2 + t * 0.05 + Math.sin(t * 0.4 + i * 2.1) * 0.05;
      const radius = 0.59 + (i % 2) * 0.04;
      cloud.position.set(Math.sin(a) * radius, cloud.userData.height + Math.sin(t * 0.8 + i * 1.9) * 0.012, Math.cos(a) * radius);
      cloud.rotation.y = a;
    });
  };
  return group;
}

/* --------------------------------------------------------- numbers and signs */

const RES = 256;
function painted(draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = RES;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export const FONT = '"Outfit Variable", system-ui, sans-serif';
export const chances = (n: number) => 6 - Math.abs(7 - n);

const faces = new Map<string, THREE.Material>();
function face(key: string, draw: (c: CanvasRenderingContext2D) => void): THREE.Material {
  let m = faces.get(key);
  if (!m) faces.set(key, (m = new THREE.MeshStandardMaterial({ map: painted(draw), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 })));
  return m;
}

function disc(r: number, h: number, colour: string, edge: string): Builder {
  return new Builder()
    .add(turned([[0, 0], [r - 0.006, 0], [r, 0.006], [r, h - 0.014], [r - 0.014, h], [0, h]], 48), colour)
    .add(turned([[r + 0.0005, h * 0.22], [r + 0.0015, h * 0.24], [r + 0.0015, h * 0.5], [r + 0.0005, h * 0.52]], 48), edge);
}

/** A number, with one dot for each of the 36 dice results that give it. */
export function numberToken(n: number): THREE.Group {
  const hot = n === 6 || n === 8;
  const group = new THREE.Group().add(solid(disc(0.25, 0.05, C.cream, hot ? C.hot : C.sandDark).build()));
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.235, 40).rotateX(-Math.PI / 2), face(`n${n}`, (c) => {
    c.fillStyle = hot ? C.hot : C.ink;
    c.textAlign = 'center';
    c.font = `700 ${n > 9 ? 138 : 152}px ${FONT}`;
    c.textBaseline = 'alphabetic';
    c.fillText(String(n), 128, 160);
    const dots = chances(n);
    for (let i = 0; i < dots; i++) {
      c.beginPath();
      c.arc(128 + (i - (dots - 1) / 2) * 23, 196, 8.2, 0, 7);
      c.fill();
    }
  }));
  top.position.y = 0.0508;
  top.receiveShadow = true;
  group.add(top);
  group.userData.upright = true;
  return group;
}

function sign(harbour: Pick<Harbour, 'resource' | 'ratio'>): THREE.Group {
  const { resource, ratio } = harbour;
  const colour = resource ? RESOURCE_COLOUR[resource] : C.cream;
  const group = new THREE.Group().add(solid(disc(0.25, 0.034, colour, resource ? C.cream : C.ink).build()));
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.24, 40).rotateX(-Math.PI / 2), face(`s${resource}`, (c) => {
    c.fillStyle = resource ? '#ffffff' : C.ink;
    c.textAlign = 'center';
    if (resource) {
      c.save();
      c.translate(60, 20);
      c.scale(5.7, 5.7);
      c.fill(new Path2D(ICONS[resource]));
      c.restore();
    }
    c.font = `700 ${resource ? 66 : 112}px ${FONT}`;
    c.fillText(`${ratio}:1`, 128, resource ? 218 : 168);
  }));
  top.position.y = 0.0348;
  group.add(top);
  return group;
}

/* ------------------------------------------------------------------ harbour */

export function sailBoat(colour: string): THREE.Group {
  const b = new Builder();
  b.add(hull(0.36, 0.15, 0.07), C.cream, { at: [0, -0.012, 0], shade: 0.12 });
  b.add(hull(0.31, 0.115, 0.012), C.wood, { at: [-0.004, 0.052, 0] });
  b.add(new THREE.CylinderGeometry(0.006, 0.008, 0.38, 8), C.woodDark, { at: [0.02, 0.24, 0] });
  const sail = (points: Array<[number, number]>, tone: string) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.006, bevelEnabled: false, steps: 1 });
    b.add(g, tone, { at: [0, 0, -0.003] });
  };
  sail([[0.006, 0.1], [-0.165, 0.1], [0.006, 0.41]], C.white);
  sail([[0.034, 0.1], [0.155, 0.085], [0.034, 0.35]], colour);
  const group = new THREE.Group().add(solid(b.build()));
  group.userData.float = true;
  return group;
}

/** Built with the shore along x and the sea towards +z. */
export function harbourModel(harbour: Pick<Harbour, 'resource' | 'ratio'>): THREE.Group {
  const group = new THREE.Group();
  const b = new Builder();
  // Two gangways from the corners that may use the harbour, meeting at the quay.
  for (const side of [-1, 1]) {
    const [from, to] = [new THREE.Vector2(side * 0.46, 0.06), new THREE.Vector2(side * 0.12, 0.5)];
    const run = to.clone().sub(from);
    const turn = -Math.atan2(run.y, run.x);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const p = from.clone().addScaledVector(run, (i + 0.5) / n);
      b.add(roundedBox(run.length() / n - 0.012, 0.018, 0.1, 0.004), i % 2 ? C.wood : '#d3a679', { at: [p.x, -0.012, p.y], turn: [0, turn, 0] });
    }
  }
  b.add(turned([[0, 0], [0.29, 0], [0.297, 0.007], [0.297, 0.028], [0.29, 0.035], [0, 0.035]], 48), C.wood, { at: [0, -0.02, 0.6] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    b.add(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 10), C.woodDark, { at: [Math.cos(a) * 0.277, -0.04, 0.6 + Math.sin(a) * 0.277] });
  }
  group.add(solid(b.build()));
  const s = sign(harbour);
  s.position.set(0, 0.018, 0.6);
  s.userData.upright = true;
  group.add(s);
  const boat = sailBoat(harbour.resource ? RESOURCE_COLOUR[harbour.resource] : '#3d6f8f');
  boat.position.set(0.5, -0.07, 0.68);
  boat.rotation.y = 1.25;
  boat.scale.setScalar(0.95);
  group.add(boat);
  return group;
}

/* --------------------------------------------------------------------- dice */

/** Which way each face points when it is up. Opposite faces add to seven. */
const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  5: [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};
export const DIE_FACES: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0), 6: new THREE.Vector3(0, -1, 0), 2: new THREE.Vector3(0, 0, 1),
  5: new THREE.Vector3(0, 0, -1), 3: new THREE.Vector3(1, 0, 0), 4: new THREE.Vector3(-1, 0, 0),
};
export const DIE_SIZE = 0.3;

export function die(colour: string, pip: string): THREE.Mesh {
  // A cube pushed towards a sphere at its corners: soft, but still flat on each face.
  const g = new THREE.BoxGeometry(1, 1, 1, 14, 14, 14);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const r = 0.17;
  const n = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const core = v.clone().clampScalar(-0.5 + r, 0.5 - r);
    const out = v.clone().sub(core).normalize();
    core.addScaledVector(out, r).toArray(p.array as Float32Array, i * 3);
    out.toArray(n, i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  const b = new Builder().add(g, colour, { scale: DIE_SIZE });
  const spot = new THREE.CircleGeometry(1, 20);
  for (const [value, up] of Object.entries(DIE_FACES)) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
    for (const [x, y] of PIPS[+value]) {
      const at = new THREE.Vector3(x * 0.235, y * 0.235, 0.5015).applyQuaternion(q).multiplyScalar(DIE_SIZE);
      const size = (value === '1' ? 0.115 : 0.082) * DIE_SIZE;
      b.add(spot.clone().applyQuaternion(q), pip, { at: [at.x, at.y, at.z], scale: size });
    }
  }
  return solid(b.build());
}

/* ---------------------------------------------------------------- resources */

/** Small goods that fly from a tile to a hand. */
export function goods(resource: Resource): THREE.Mesh {
  const b = new Builder();
  switch (resource) {
    case 'timber':
      for (const [x, y] of [[-0.066, 0], [0.066, 0], [0, 0.112]]) {
        const log = turned([[0, -0.16], [0.058, -0.16], [0.064, -0.153], [0.064, 0.153], [0.058, 0.16], [0, 0.16]], 20).rotateX(Math.PI / 2);
        b.add(log, '#a06c47', { at: [x, 0.066 + y, 0] });
        for (const s of [-1, 1]) {
          b.add(new THREE.CylinderGeometry(0.053, 0.053, 0.004, 20).rotateX(Math.PI / 2), '#edc998', { at: [x, 0.066 + y, s * 0.161] });
          b.add(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 20).rotateX(Math.PI / 2), '#d6a76f', { at: [x, 0.066 + y, s * 0.1625] });
        }
      }
      break;
    case 'barley':
      for (let i = 0; i < 19; i++) {
        const a = i * 2.4;
        const r = Math.sqrt(i / 19) * 0.085;
        const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
        b.add(new THREE.CylinderGeometry(0.0075, 0.0075, 0.2, 6), C.field, { at: [x * 0.75, 0.1, z * 0.75], turn: [z * 0.9, 0, -x * 0.9] });
        b.add(ear, i % 2 ? C.barley : C.barleyLight, { at: [x * 1.45, 0.185 - r * 0.25, z * 1.45], turn: [z * 4, 0, -x * 4], scale: [0.026, 0.13, 0.026], shade: 0.2 });
      }
      b.add(new THREE.TorusGeometry(0.066, 0.015, 10, 28).rotateX(Math.PI / 2), C.hot, { at: [0, 0.105, 0] });
      break;
    case 'wool': {
      const yarn = ball(0.125, 4);
      b.add(yarn, '#f2ebdd', { at: [0, 0.125, 0] });
      for (let i = 0; i < 9; i++) {
        const t = (i - 4) * 0.027;
        const r = Math.sqrt(0.125 ** 2 - t ** 2);
        const ring = new THREE.TorusGeometry(r, 0.0135, 8, 40).translate(0, 0, t);
        b.add(ring, i % 2 ? '#fffaf0' : '#efe5d2', { at: [0, 0.125, 0], turn: [0.5, 0.6, 0] });
      }
      break;
    }
    case 'clay':
      ([[-0.075, 0, 0], [0.075, 0, 0], [-0.075, 0, 0.082], [0.075, 0, 0.082], [0, 1, 0], [0, 1, 0.082], [0.02, 2, 0.04]] as const).forEach(([x, layer, z], i) =>
        b.add(roundedBox(0.14, 0.066, 0.074, 0.009), C.brick[i % 3], { at: [x, layer * 0.07, z - 0.04], turn: [0, layer === 2 ? 0.35 : 0, 0], shade: 0.1 }));
      break;
    case 'stone': {
      const block = slab(roundedPolygon(hexagon(1), 0.12), 1, 0.06, 3);
      ([[0, 0, 0.3], [0.118, 0.068, 0.2], [-0.118, 0.068, 0.15], [0, 0.136, 0.1]] as const).forEach(([x, z, h], i) =>
        b.add(block, C.basalt[[2, 1, 3, 2][i]], { at: [x, 0, z - 0.04], scale: [0.0665, h, 0.0665], shade: 0.26 }));
      break;
    }
  }
  return solid(b.build());
}
const ear = turned([[0, 0], [0.55, 0.12], [1, 0.42], [0.72, 0.78], [0, 1]], 8);
