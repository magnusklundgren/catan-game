import * as THREE from 'three';
import type { Resource } from '../shared/board.ts';
import type { Entry, View } from '../shared/game.ts';
import { boardModel, edgeTurn } from '../render/boardModel.ts';
import { roundedBox, roundedPolygon, hexagon, slab, turned } from '../render/builder.ts';
import { Dice } from '../render/dice.ts';
import { matte } from '../render/material.ts';
import { PLAYER_COLOURS } from '../render/palette.ts';
import { cabin, fogBank, FONT, goods, road, town } from '../render/pieces.ts';
import { sea } from '../render/sea.ts';
import { Stage } from '../render/stage.ts';
import { TOP } from '../render/tiles.ts';

export type Spot = 'corner' | 'edge' | 'tile';
export interface Choice {
  kind: Spot;
  ids: number[];
  /** Shown where the pointer is. */
  piece: 'road' | 'cabin' | 'town' | 'fog';
  colour: number;
  pick: (id: number) => void;
  /** On a touch screen the first tap only shows the piece. */
  onPreview?: (id: number | null) => void;
}

const HOME_SIZE = 1.28;
const HOME_TURN = 0.5;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number) => 1 - (1 - t) ** 3;

interface Motion { until: number; from: number; step: (t: number) => void; done?: () => void }

/** The living board: shows a View, moves things when they change, and lets you point at places. */
export class Scene {
  readonly stage: Stage;
  private readonly table = new THREE.Group();
  private readonly pieces = new Map<string, THREE.Object3D>();
  private readonly markers = new THREE.Group();
  private readonly models = new Map<string, THREE.Object3D>();
  private readonly goodsModels = new Map<Resource, THREE.Mesh>();
  private dice = new Dice();
  private fog: THREE.Group | null = null;
  private fogTile = -1;
  private look: number | null = null;
  private view: View | null = null;
  private colours: number[] = [];
  private motions: Motion[] = [];
  private choice: Choice | null = null;
  private ghost: THREE.Object3D | null = null;
  private aimed: number | null = null;
  private down: { x: number; y: number } | null = null;
  private above = false;
  private inset = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly ghostLook = matte({ transparent: true, opacity: 0.62, depthWrite: true });
  private readonly markerLook = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 });
  private readonly markerEdge = new THREE.MeshBasicMaterial({ color: '#17303f', transparent: true, opacity: 0.55 });
  private readonly abort = new AbortController();

  constructor(host: HTMLElement) {
    this.stage = new Stage(host);
    this.stage.content.add(this.table, this.markers);
    this.stage.onTick = (now) => this.tick(now);
    const canvas = this.stage.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void) =>
      canvas.addEventListener(type, run, { signal: this.abort.signal });
    on('pointerdown', (e) => (this.down = { x: e.clientX, y: e.clientY }));
    on('pointermove', (e) => {
      if (e.pointerType !== 'touch' && !e.buttons) this.aim(this.nearest(e.clientX, e.clientY, 34));
    });
    on('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.aim(null);
    });
    on('pointerup', (e) => {
      const { down } = this;
      this.down = null;
      if (!down || !this.choice || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
      const touch = e.pointerType === 'touch';
      const id = this.nearest(e.clientX, e.clientY, touch ? 46 : 34);
      if (id === null) return touch ? this.aim(null) : undefined;
      if (touch && this.aimed !== id) return this.aim(id);
      this.choice.pick(id);
    });
  }

  static ready(): Promise<unknown> {
    return document.fonts.load(`700 100px ${FONT}`, '0123456789:');
  }

  destroy() {
    this.abort.abort();
    this.stage.destroy();
  }

  /* ---------------------------------------------------------------- camera */

  /** Points the camera so that the whole island fits in the space that is free. */
  frame(inset = this.inset, glide = true) {
    this.inset = inset;
    this.stage.setInset(inset);
    if (!this.view) return;
    const large = this.view.players > 4;
    const { clientWidth: w, clientHeight: h } = this.stage.renderer.domElement;
    const tall = h > w;
    const [width, height] = large ? [tall ? 11.8 : 13.4, 13.6] : [tall ? 10.3 : 11.5, 11];
    // On an upright phone the dice go in the corner below the island, so it can fill the width.
    if (tall) this.dice.group.position.set(large ? -4.5 : -4.1, 0, large ? 6.2 : 5.3);
    else this.dice.group.position.set(large ? -5.6 : -4.75, 0, large ? 5.3 : 4.25);
    const tilt = this.above ? 0 : 0.68;
    this.stage.view(0, tilt, this.stage.distanceFor(width, height * Math.cos(tilt) + (this.above ? 0 : 0.3)), new THREE.Vector3(0, 0, 0.1), glide);
  }
  setAbove(above: boolean) { this.above = above; }

  /* ----------------------------------------------------------------- pieces */

  private model(kind: 'road' | 'cabin' | 'town', colour: number): THREE.Object3D {
    const key = `${kind}${colour}`;
    let m = this.models.get(key);
    if (!m) this.models.set(key, (m = { road, cabin, town }[kind](PLAYER_COLOURS[colour])));
    return m;
  }
  private place(o: THREE.Object3D, kind: Spot, id: number) {
    const { board } = this.view!;
    if (kind === 'edge') {
      const e = board.edges[id];
      o.position.set(e.x, 0, e.z);
      o.rotation.y = edgeTurn(board, e);
    } else if (kind === 'corner') {
      const c = board.corners[id];
      o.position.set(c.x, 0, c.z);
      o.rotation.y = HOME_TURN;
      o.scale.setScalar(HOME_SIZE);
    } else o.position.set(board.tiles[id].x, TOP, board.tiles[id].z);
  }

  private rebuild(v: View) {
    this.table.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.table.clear();
    this.pieces.clear();
    this.motions = [];
    this.dice = new Dice();
    const large = v.players > 4;
    if (v.dice) this.dice.show(...v.dice);
    this.fog = fogBank();
    this.table.add(sea(v.board, this.stage.time), boardModel(v.board, v.look), this.dice.group, this.fog);
    this.stage.setReach(large ? 8.6 : 7.3);
    this.look = v.look;
    this.fogTile = v.fog;
    this.place(this.fog, 'tile', v.fog);
  }

  /** Shows a new state. Things that weren't there before drop into place. */
  show(v: View, colours: number[]) {
    const fresh = this.look !== v.look || this.colours.join() !== colours.join();
    this.view = v;
    this.colours = colours;
    // Without animations nothing counts as moving, but the shadows still have to follow.
    this.stage.still = 0;
    if (fresh) {
      this.rebuild(v);
      this.frame(this.inset, false);
    }
    const wanted = new Map<string, { kind: 'road' | 'cabin' | 'town'; spot: Spot; id: number; colour: number }>();
    for (const [e, s] of Object.entries(v.roads)) wanted.set(`r${e}`, { kind: 'road', spot: 'edge', id: Number(e), colour: colours[s] });
    for (const [c, h] of Object.entries(v.homes)) {
      const kind = h.town ? 'town' : 'cabin';
      wanted.set(`${kind}${c}`, { kind, spot: 'corner', id: Number(c), colour: colours[h.seat] });
    }
    for (const [key, o] of this.pieces) {
      if (wanted.has(key)) continue;
      this.table.remove(o);
      this.pieces.delete(key);
    }
    let order = 0;
    for (const [key, w] of wanted) {
      if (this.pieces.has(key)) continue;
      const o = this.model(w.kind, w.colour).clone();
      this.place(o, w.spot, w.id);
      this.pieces.set(key, o);
      this.table.add(o);
      if (!calm()) this.drop(o, fresh ? 0.3 + order++ * 0.02 : 0);
    }
    if (v.fog !== this.fogTile && this.fog) {
      const from = this.fog.position.clone();
      this.place(this.fog, 'tile', v.fog);
      const to = this.fog.position.clone();
      const { fog } = this;
      this.fogTile = v.fog;
      if (!calm()) this.move(1, (t) => {
        fog.position.lerpVectors(from, to, THREE.MathUtils.smootherstep(t, 0, 1));
        fog.position.y = TOP + Math.sin(t * Math.PI) * 0.7;
      });
    }
  }

  private move(seconds: number, step: (t: number) => void, done?: () => void, wait = 0) {
    const from = this.stage.time.value + wait;
    this.motions.push({ from, until: from + seconds, step, done });
    step(0);
  }
  private drop(o: THREE.Object3D, wait: number) {
    const size = o.scale.x;
    this.move(0.55, (t) => {
      o.visible = t > 0 || wait === 0;
      const fall = Math.min(1, t / 0.5);
      o.position.y = (1 - fall * fall) * 1.2;
      const s = t < 0.5 ? 0 : Math.sin(((t - 0.5) / 0.5) * Math.PI) * (1 - t) * 0.42;
      o.scale.set(size * (1 + s * 0.6), size * (1 - s), size * (1 + s * 0.6));
    }, undefined, wait);
  }

  /* ----------------------------------------------------------------- events */

  async roll(dice: [number, number]) {
    if (calm() || document.hidden) return this.dice.show(...dice);
    // If the page is hidden halfway, drawing stops, so don't wait for it for ever.
    await Promise.race([this.dice.roll(...dice, this.stage.time.value), new Promise((r) => setTimeout(r, 1700))]);
  }

  /** The numbers that came up hop, and goods fly to those who earned them. */
  harvest(sum: number, gains: NonNullable<Entry['gains']>, target: (seat: number) => DOMRect | null) {
    if (calm()) return;
    this.table.traverse((o) => {
      if (o.userData.number === sum && o.userData.tile !== this.fogTile) {
        this.move(0.9, (t) => (o.position.y = TOP + Math.abs(Math.sin(t * Math.PI * 2)) * 0.22 * (1 - t)));
      }
    });
    let n = 0;
    for (const gain of gains) {
      const rect = target(gain.seat);
      if (!rect || !this.view) continue;
      for (let i = 0; i < gain.count && n < 24; i++) this.fly(gain.resource, gain.tile, rect, 0.12 + n++ * 0.05);
    }
  }
  private fly(resource: Resource, tile: number, rect: DOMRect, wait: number) {
    let model = this.goodsModels.get(resource);
    if (!model) this.goodsModels.set(resource, (model = goods(resource)));
    const o = model.clone();
    const { x, z } = this.view!.board.tiles[tile];
    const from = new THREE.Vector3(x + (Math.random() - 0.5) * 0.5, TOP + 0.2, z + (Math.random() - 0.5) * 0.5);
    const top = from.clone().add(new THREE.Vector3(0, 1.5, 0));
    this.stage.content.add(o);
    this.move(1.05, (t) => {
      o.visible = t > 0;
      // The camera may be turning, so work out the place on the screen again each time.
      const to = this.behindScreen(rect);
      const e = t * t * (3 - 2 * t);
      o.position.copy(from).multiplyScalar((1 - e) ** 2).addScaledVector(top, 2 * e * (1 - e)).addScaledVector(to, e * e);
      o.rotation.y = t * 5;
      o.scale.setScalar(Math.min(1, t * 6) * (1.35 - 0.95 * e));
    }, () => this.stage.content.remove(o), wait);
  }
  private behindScreen(rect: DOMRect): THREE.Vector3 {
    const canvas = this.stage.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector3(
      ((rect.x + rect.width / 2 - canvas.x) / canvas.width) * 2 - 1,
      -((rect.y + rect.height / 2 - canvas.y) / canvas.height) * 2 + 1, 0.5).unproject(this.stage.camera);
    const eye = this.stage.camera.position;
    return p.sub(eye).normalize().multiplyScalar(eye.distanceTo(this.stage.controls.target) * 0.55).add(eye);
  }

  /* --------------------------------------------------------------- pointing */

  offer(choice: Choice | null) {
    this.choice = choice;
    this.aim(null);
    this.markers.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.markers.clear();
    this.stage.renderer.domElement.style.cursor = '';
    if (!choice || !this.view) return;
    // All markers look the same, so they share their shapes.
    const marker = new THREE.Group();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
      const m = new THREE.Mesh(geometry, material);
      m.position.y = y;
      marker.add(m);
    };
    if (choice.kind === 'corner') {
      const r = choice.piece === 'town' ? 0.3 : 0.125;
      const inner = choice.piece === 'town' ? 0.24 : 0;
      const ring = (a: number, b: number) => turned([[a, 0], [b, 0], [b, 0.012], [a, 0.012]], 32);
      add(ring(inner ? inner - 0.02 : 0, r + 0.024), this.markerEdge, 0.034);
      add(ring(inner, r), this.markerLook, 0.05);
    } else if (choice.kind === 'edge') {
      add(roundedBox(0.6, 0.012, 0.13, 0.004), this.markerEdge, 0.03);
      add(roundedBox(0.56, 0.012, 0.09, 0.004), this.markerLook, 0.046);
    } else {
      const outline = roundedPolygon(hexagon(0.9), 0.13);
      outline.holes.push(new THREE.Path(roundedPolygon(hexagon(0.82), 0.12).getPoints(6)));
      add(slab(outline, 0.012, 0.002, 1), this.markerLook, TOP + 0.01);
    }
    for (const id of choice.ids) {
      const g = marker.clone();
      this.place(g, choice.kind, id);
      if (choice.kind === 'tile') g.position.y = 0;
      if (choice.kind === 'corner') g.scale.setScalar(1);
      g.userData.id = id;
      this.markers.add(g);
    }
  }

  private nearest(x: number, y: number, reach: number): number | null {
    if (!this.choice || !this.view) return null;
    const canvas = this.stage.renderer.domElement.getBoundingClientRect();
    const { board } = this.view;
    const list = { corner: board.corners, edge: board.edges, tile: board.tiles }[this.choice.kind];
    let best: number | null = null;
    // A tile is a big thing to point at.
    let close = this.choice.kind === 'tile' ? 90 : reach;
    for (const id of this.choice.ids) {
      const p = new THREE.Vector3(list[id].x, 0.05, list[id].z).project(this.stage.camera);
      const d = Math.hypot(((p.x + 1) / 2) * canvas.width + canvas.x - x, ((1 - p.y) / 2) * canvas.height + canvas.y - y);
      if (d < close) [best, close] = [id, d];
    }
    return best;
  }

  private aim(id: number | null) {
    if (id === this.aimed && (id === null) === !this.ghost) return;
    this.aimed = id;
    if (this.ghost) this.markers.parent!.remove(this.ghost);
    this.ghost = null;
    const { choice } = this;
    this.stage.renderer.domElement.style.cursor = id === null ? '' : 'pointer';
    choice?.onPreview?.(id);
    if (id === null || !choice) return;
    const ghost = (choice.piece === 'fog' ? this.fog! : this.model(choice.piece, choice.colour)).clone();
    ghost.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = this.ghostLook;
      o.castShadow = false;
    });
    this.place(ghost, choice.kind, id);
    ghost.position.y += 0.04;
    this.ghost = ghost;
    this.stage.content.add(ghost);
  }

  /** Where a place on the board is on the screen. Used by the automatic browser test. */
  where(kind: Spot, id: number): { x: number; y: number } {
    const { board } = this.view!;
    const { x, z } = { corner: board.corners, edge: board.edges, tile: board.tiles }[kind][id];
    const canvas = this.stage.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector3(x, 0.05, z).project(this.stage.camera);
    return { x: ((p.x + 1) / 2) * canvas.width + canvas.x, y: ((1 - p.y) / 2) * canvas.height + canvas.y };
  }

  private tick(now: number): boolean {
    this.dice.tick(now);
    const busy = this.motions.length > 0;
    const finished: Motion[] = [];
    for (const m of this.motions) {
      if (now < m.from) continue;
      const t = Math.min(1, (now - m.from) / (m.until - m.from));
      m.step(t);
      if (t === 1) finished.push(m);
    }
    if (finished.length) {
      this.motions = this.motions.filter((m) => !finished.includes(m));
      for (const m of finished) m.done?.();
    }
    const beat = 0.5 + 0.5 * Math.sin(now * 4);
    this.markerLook.opacity = 0.62 + 0.38 * beat;
    for (const g of this.markers.children) {
      if (this.choice?.kind === 'corner') g.scale.setScalar(ease(0.8) + beat * 0.12);
      g.visible = g.userData.id !== this.aimed;
    }
    return busy || this.dice.rolling;
  }
}
