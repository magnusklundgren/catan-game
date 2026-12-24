import * as THREE from 'three';
import { Builder, turned } from './builder.ts';
import { MATTE } from './material.ts';
import { C } from './palette.ts';
import { die, DIE_FACES, DIE_SIZE } from './pieces.ts';
import { SEA_LEVEL } from './sea.ts';

const DURATION = 1.25;
const REST = 0.062 + DIE_SIZE / 2;

/** Two dice on a floating raft. The result is given: the tumble only leads up to it. */
export class Dice {
  readonly group = new THREE.Group();
  private readonly dice = [die('#fffaf0', C.ink), die('#2f6fb3', '#ffffff')];
  private started = -1;
  private readonly ends = [new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly spins = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)];
  private done: (() => void) | null = null;

  constructor() {
    const raft = new THREE.Mesh(new Builder()
      .add(turned([[0, 0], [0.64, 0], [0.66, 0.02], [0.66, 0.095], [0.645, 0.11], [0.6, 0.11], [0.59, 0.062], [0, 0.062]], 64), C.cream)
      .add(turned([[0, 0.0625], [0.585, 0.0625]].reverse() as Array<[number, number]>, 64), '#dcebe6').build(), MATTE);
    raft.castShadow = raft.receiveShadow = true;
    this.group.add(raft, ...this.dice);
    this.group.position.y = SEA_LEVEL;
    this.show(3, 4);
  }

  private aim(i: number, value: number, twist: number) {
    this.ends[i].setFromUnitVectors(DIE_FACES[value], new THREE.Vector3(0, 1, 0));
    this.ends[i].premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist));
  }

  show(a: number, b: number) {
    this.aim(0, a, 0.35);
    this.aim(1, b, -0.5);
    this.started = -1;
    this.pose(1);
  }

  roll(a: number, b: number, now: number): Promise<void> {
    this.done?.();
    this.aim(0, a, Math.random() * 6.28);
    this.aim(1, b, Math.random() * 6.28);
    this.spins.forEach((s) => s.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.5, Math.random() - 0.5).normalize());
    this.started = now;
    return new Promise((resolve) => (this.done = resolve));
  }

  get rolling(): boolean {
    return this.started >= 0;
  }

  tick(now: number) {
    this.group.position.y = SEA_LEVEL + Math.sin(now * 0.9) * 0.008;
    if (this.started < 0) return;
    const t = Math.min(1, (now - this.started) / DURATION);
    this.pose(t);
    if (t === 1) {
      this.started = -1;
      this.done?.();
      this.done = null;
    }
  }

  private pose(t: number) {
    this.dice.forEach((mesh, i) => {
      const side = i ? 1 : -1;
      // The second die is a little behind, so they don't land as one.
      const u = Math.min(1, Math.max(0, (t - i * 0.07) / (1 - i * 0.07 - (1 - i) * 0.07)));
      const slide = 1 - (1 - u) ** 2.4;
      mesh.position.set(
        THREE.MathUtils.lerp(side * 0.75, side * 0.235, slide), REST + bounce(u), THREE.MathUtils.lerp(1.5, side * 0.07, slide));
      const left = (1 - Math.min(1, u / 0.93)) ** 1.8;
      mesh.quaternion.setFromAxisAngle(this.spins[i], left * 17).multiply(this.ends[i]);
    });
  }
}

/** Thrown in, then three hops, each lower than the last. */
function bounce(t: number): number {
  const hops: Array<[number, number, number]> = [[-0.36, 0.36, 1.05], [0.36, 0.66, 0.42], [0.66, 0.85, 0.14], [0.85, 0.95, 0.03]];
  for (const [a, b, h] of hops) if (t < b) return h * (1 - ((2 * (t - a)) / (b - a) - 1) ** 2);
  return 0;
}
