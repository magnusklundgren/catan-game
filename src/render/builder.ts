import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Place {
  at?: [number, number, number];
  turn?: [number, number, number];
  scale?: number | [number, number, number];
  /** Darkens towards the bottom, which grounds a shape without costing anything to draw. */
  shade?: number;
  /** How far the top bends in the wind. */
  sway?: number;
}

/**
 * Collects simple shapes into one geometry with colours per vertex. A whole tile
 * is then one draw call, however many trees stand on it.
 */
export class Builder {
  private position: number[] = [];
  private normal: number[] = [];
  private colour: number[] = [];
  private sway: number[] = [];

  add(shape: THREE.BufferGeometry, colour: THREE.ColorRepresentation, place: Place = {}): this {
    const { at = [0, 0, 0], turn = [0, 0, 0], scale = 1, shade = 0, sway = 0 } = place;
    const g = shape.index ? shape.toNonIndexed() : shape.clone();
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const p = g.attributes.position;
    const height: number[] = [];
    for (let i = 0; i < p.count; i++) height.push((p.getY(i) - min.y) / (max.y - min.y || 1));
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
      new THREE.Vector3(s[0], s[1], s[2]),
    ));
    const n = g.attributes.normal;
    const c = new THREE.Color(colour);
    for (let i = 0; i < p.count; i++) {
      this.position.push(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      const k = 1 - shade * (1 - height[i]);
      this.colour.push(c.r * k, c.g * k, c.b * k);
      this.sway.push(sway * height[i]);
    }
    return this;
  }

  /** Takes in everything from another builder, moved and turned as one. */
  absorb(other: Builder, at: [number, number, number], turn = 0): this {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let i = 0; i < other.position.length; i += 3) {
      const [x, y, z] = other.position.slice(i, i + 3);
      const [nx, ny, nz] = other.normal.slice(i, i + 3);
      this.position.push(x * c + z * s + at[0], y + at[1], -x * s + z * c + at[2]);
      this.normal.push(nx * c + nz * s, ny, -nx * s + nz * c);
    }
    for (const v of other.colour) this.colour.push(v);
    for (const v of other.sway) this.sway.push(v);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 1));
    return mergeVertices(g, 1e-4);
  }
}

/* ------------------------------------------------------------ basic shapes */

/** A polygon with rounded corners, in the x/z plane once extruded with `slab`. */
export function roundedPolygon(points: Array<[number, number]>, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const n = points.length;
  points.forEach((p, i) => {
    const a = points[(i + n - 1) % n];
    const b = points[(i + 1) % n];
    const towards = (q: [number, number]): [number, number] => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const r = Math.min(radius, d / 2);
      return [p[0] + ((q[0] - p[0]) / d) * r, p[1] + ((q[1] - p[1]) / d) * r];
    };
    const [sx, sy] = towards(a);
    const [ex, ey] = towards(b);
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
    shape.quadraticCurveTo(p[0], p[1], ex, ey);
  });
  shape.closePath();
  return shape;
}

export const hexagon = (r: number): Array<[number, number]> =>
  Array.from({ length: 6 }, (_, k) => {
    const a = ((k * 60 - 90) * Math.PI) / 180;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });

/** Extrudes an outline upwards, bottom at y = 0 and top at y = height, with a soft edge. */
export function slab(shape: THREE.Shape, height: number, bevel = 0.02, segments = 3, curve = 5): THREE.BufferGeometry {
  const b = Math.min(bevel, height / 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(height - 2 * b, 0.0001), bevelEnabled: true, bevelSize: b, bevelThickness: b,
    bevelOffset: -b, bevelSegments: segments, curveSegments: curve,
  });
  g.translate(0, 0, b);
  g.rotateX(-Math.PI / 2);
  return softened(g);
}

/** Smooth across gentle bends, crisp across sharp ones. */
export function softened(g: THREE.BufferGeometry, maxDegrees = 40): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const p = flat.attributes.position;
  const faces: THREE.Vector3[] = [];
  const at = new Map<string, number[]>();
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let f = 0; f < p.count / 3; f++) {
    a.fromBufferAttribute(p, f * 3);
    b.fromBufferAttribute(p, f * 3 + 1);
    c.fromBufferAttribute(p, f * 3 + 2);
    faces.push(b.clone().sub(a).cross(c.clone().sub(a)));
    for (let k = 0; k < 3; k++) {
      const id = key(f * 3 + k);
      const list = at.get(id);
      if (list) list.push(f);
      else at.set(id, [f]);
    }
  }
  const units = faces.map((f) => f.clone().normalize());
  const limit = Math.cos((maxDegrees * Math.PI) / 180);
  const normals = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const own = Math.floor(i / 3);
    const sum = new THREE.Vector3();
    for (const f of at.get(key(i))!) if (units[f].dot(units[own]) > limit) sum.add(faces[f]);
    sum.normalize().toArray(normals, i * 3);
  }
  flat.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return flat;
}

/** A solid turned on a lathe. Points are [radius, height] from bottom to top. */
export function turned(profile: Array<[number, number]>, segments = 24): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
  return softened(g, 45);
}

export function roundedBox(w: number, h: number, d: number, bevel = 0.012): THREE.BufferGeometry {
  const [x, z] = [w / 2, d / 2];
  return slab(roundedPolygon([[-x, -z], [x, -z], [x, z], [-x, z]], bevel * 1.5), h, bevel, 2, 2);
}

/** A house-shaped block, ridge along z, standing on y = 0. */
export function gable(w: number, wall: number, roof: number, d: number, bevel = 0.01): THREE.BufferGeometry {
  const shape = new THREE.Shape([
    new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, wall),
    new THREE.Vector2(0, wall + roof), new THREE.Vector2(-w / 2, wall),
  ]);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2,
  });
  g.translate(0, 0, -(d - 2 * bevel) / 2);
  return softened(g, 30);
}

export const ball = (r: number, detail = 2): THREE.BufferGeometry => {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.setAttribute('normal', new THREE.BufferAttribute(
    new Float32Array(g.attributes.position.array).map((v) => v / r), 3));
  return g;
};
