import '@fontsource-variable/outfit';
import * as THREE from 'three';
import { layoutFor, makeBoard, RESOURCES, type Board, type Terrain } from '../shared/board.ts';
import { seeded, shuffled } from '../shared/random.ts';
import { boardModel, edgeTurn } from '../render/boardModel.ts';
import { Builder, hexagon, roundedPolygon, slab } from '../render/builder.ts';
import { Dice } from '../render/dice.ts';
import { MATTE } from '../render/material.ts';
import { C, PLAYER_COLOURS } from '../render/palette.ts';
import { cabin, fogBank, FONT, goods, harbourModel, numberToken, road, town } from '../render/pieces.ts';
import { sea, SEA_LEVEL } from '../render/sea.ts';
import { Stage } from '../render/stage.ts';
import { tileGeometry, TOP } from '../render/tiles.ts';
import './viewer.css';

type Lang = 'en' | 'da';
const TABS = ['four', 'six', 'tiles', 'pieces', 'extras'] as const;
type Tab = (typeof TABS)[number];
const words = {
  en: {
    four: '4 players', six: '6 players', tiles: 'Land', pieces: 'Pieces', extras: 'Goods',
    fresh: 'New island', roll: 'Roll dice', above: 'From above', angled: 'Angled', build: 'Build again',
    about: {
      four: 'A game in progress. Drag to turn, scroll to zoom.', six: 'The larger island for five or six.',
      tiles: 'Six kinds of land. Every tile is grown from a seed, so no two are alike.',
      pieces: 'Road, cabin and town in six colours, each with its own roof mark.',
      extras: 'Harbours, the fog that blocks a tile, numbers, and the goods you trade.',
    },
  },
  da: {
    four: '4 spillere', six: '6 spillere', tiles: 'Land', pieces: 'Brikker', extras: 'Varer',
    fresh: 'Ny ø', roll: 'Slå terninger', above: 'Oppefra', angled: 'På skrå', build: 'Byg igen',
    about: {
      four: 'Et spil i gang. Træk for at dreje, rul for at zoome.', six: 'Den større ø til fem eller seks.',
      tiles: 'Seks slags land. Hvert felt gror ud fra et tal, så ikke to er ens.',
      pieces: 'Vej, hytte og by i seks farver, hver med sit eget tagmærke.',
      extras: 'Havne, tågen der blokerer et felt, tal og de varer, I handler med.',
    },
  },
} as const;

const query = new URLSearchParams(location.search);
let lang: Lang = (query.get('lang') ?? navigator.language).startsWith('da') ? 'da' : 'en';
let tab: Tab = TABS.find((t) => t === query.get('tab')) ?? 'four';
let seed = Number(query.get('seed') ?? 7);
let above = query.has('above');
let dice: Dice | null = null;
/** Pieces dropping into place: each starts at its own moment. */
let drops: Array<{ piece: THREE.Object3D; at: number; y: number; landed: boolean }> = [];

await document.fonts.load(`700 100px ${FONT}`, '0123456789:');
const stage = new Stage(document.getElementById('stage')!);
stage.onTick = (now) => {
  dice?.tick(now);
  drops = drops.filter((d) => !d.landed);
  for (const d of drops) {
    const t = THREE.MathUtils.clamp((now - d.at) / 0.55, 0, 1);
    d.piece.visible = t > 0;
    const fall = Math.min(1, t / 0.55);
    d.piece.position.y = d.y + (1 - fall * fall) * 1.1;
    // A short squash on landing gives it weight.
    const s = t < 0.55 ? 0 : Math.sin(((t - 0.55) / 0.45) * Math.PI) * (1 - t) * 0.42;
    const size = (d.piece.userData.size as number) ?? 1;
    d.piece.scale.set(size * (1 + s * 0.6), size * (1 - s), size * (1 + s * 0.6));
    d.landed = t === 1;
  }
  return drops.length > 0 || !!dice?.rolling;
};

/** An invented mid-game position that follows the building rules. */
function settle(board: Board, players: number): THREE.Group {
  const random = seeded(seed * 31 + 5);
  const group = new THREE.Group();
  const homes = new Map<number, number>();
  const paths = new Map<number, number>();
  const free = (c: number) => !homes.has(c) && board.corners[c].neighbours.every((n) => !homes.has(n));
  const worth = (c: number) => board.corners[c].tiles.reduce((sum, t) => sum + (board.tiles[t].number ? 6 - Math.abs(7 - board.tiles[t].number!) : 0), 0);
  const starts = Array.from({ length: players }, (_, p) => p);
  for (const p of [...starts, ...starts.toReversed()]) {
    const best = board.corners.map((_, c) => c).filter(free).sort((a, b) => worth(b) - worth(a) + (random() - 0.5) * 0.1)[0];
    homes.set(best, p);
    let at = best;
    for (let step = 0; step < 3 + Math.floor(random() * 2); step++) {
      const open = shuffled(board.corners[at].edges, random).find((e) => {
        const [a, b] = board.edges[e].corners;
        const next = a === at ? b : a;
        return !paths.has(e) && (homes.get(next) ?? p) === p;
      });
      if (open === undefined) break;
      paths.set(open, p);
      const [a, b] = board.edges[open].corners;
      at = a === at ? b : a;
      if (step > 0 && free(at) && random() < 0.6) homes.set(at, p);
    }
  }
  const models = PLAYER_COLOURS.map((c) => ({ road: road(c), cabin: cabin(c), town: town(c) }));
  const order: THREE.Object3D[] = [];
  for (const [e, p] of paths) {
    const m = models[p].road.clone();
    const edge = board.edges[e];
    m.position.set(edge.x, 0, edge.z);
    m.rotation.y = edgeTurn(board, edge);
    order.push(m);
  }
  const grown = new Set<number>();
  for (const [c, p] of homes) {
    const big = !grown.has(p) || random() < 0.25;
    grown.add(p);
    const m = models[p][big ? 'town' : 'cabin'].clone();
    m.position.set(board.corners[c].x, 0, board.corners[c].z);
    m.rotation.y = 0.5 + Math.floor(random() * 3) * 0.35;
    m.userData.size = 1.14;
    order.push(m);
  }
  const fog = fogBank();
  const blocked = board.tiles.find((t) => t.terrain === 'sand')!;
  fog.position.set(blocked.x, TOP, blocked.z);
  order.push(fog);
  group.add(...order);
  drops = order.map((piece, i) => ({ piece, at: stage.time.value + 0.25 + i * 0.03, y: piece.position.y, landed: false }));
  for (const o of order) o.visible = false;
  return group;
}

function plinth(b: Builder, x: number, z: number, r = 1.045) {
  b.add(slab(roundedPolygon(hexagon(r + 0.08), 0.2), 0.12, 0.05, 4), C.sandWet, { at: [x, -0.165, z] });
  b.add(slab(roundedPolygon(hexagon(r), 0.12), 0.12, 0.035, 4), C.sand, { at: [x, -0.12, z] });
}
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, turn = 0): T => {
  o.position.set(x, y, z);
  o.rotation.y = turn;
  return o;
};
/** Little islands to show things on. */
function islands(spots: Array<[number, number, number?]>) {
  const b = new Builder();
  for (const [x, z, r] of spots) plinth(b, x, z, r);
  const m = new THREE.Mesh(b.build(), MATTE);
  m.receiveShadow = true;
  stage.content.add(m, sea({ tiles: spots.map(([x, z]) => ({ x, z })) as Board['tiles'] }, stage.time));
}

function show(glide = false) {
  stage.clear();
  drops = [];
  dice = null;
  const tall = innerWidth < innerHeight;
  const fit = (width: number, height: number) =>
    Math.max(height, (width / Math.max(0.45, innerWidth / innerHeight)) * 1.0) / (2 * Math.tan(Math.PI / 12));

  if (tab === 'four' || tab === 'six') {
    const players = tab === 'four' ? 4 : 6;
    const board = makeBoard(layoutFor(players), seeded(seed));
    dice = new Dice();
    const r = tab === 'four' ? 5.1 : 6.4;
    dice.group.position.set(tall ? 0 : r * 0.94, 0, tall ? r * 1.12 : r * 0.62);
    stage.content.add(sea(board, stage.time), boardModel(board, seed), settle(board, players), dice.group);
    stage.setReach(r + 2.2);
    const size = players === 4 ? 9.9 : 12.6;
    stage.view(0, above ? 0 : 0.72, fit(size * 0.98, size * (above ? 1.2 : 1.0)), new THREE.Vector3(0, 0, tall ? 0.6 : 0.75), glide);
  } else if (tab === 'tiles') {
    const kinds: Terrain[] = [...RESOURCES, 'sand'];
    const spots = kinds.map((_, i): [number, number] => tall ? [((i % 2) - 0.5) * 2.5, (Math.floor(i / 2) - 1) * 2.7] : [((i % 3) - 1) * 2.7, (Math.floor(i / 3) - 0.5) * 2.7]);
    islands(spots);
    kinds.forEach((kind, i) => {
      const m = at(new THREE.Mesh(tileGeometry(kind, seed + i), MATTE), spots[i][0], 0, spots[i][1]);
      m.castShadow = m.receiveShadow = true;
      stage.content.add(m);
    });
    stage.setReach(5.5);
    stage.view(tall ? 0 : 0.25, above ? 0 : 0.82, tall ? fit(6.2, 9.2) : fit(9.2, 5.9), new THREE.Vector3(), glide);
  } else if (tab === 'pieces') {
    const spots = PLAYER_COLOURS.map((_, i): [number, number, number] => tall ? [((i % 2) - 0.5) * 1.9, (Math.floor(i / 2) - 1) * 1.8, 0.74] : [((i % 3) - 1) * 1.95, (Math.floor(i / 3) - 0.5) * 1.75, 0.74]);
    islands(spots);
    PLAYER_COLOURS.forEach((c, i) => {
      const [x, z] = spots[i];
      const pieces = [at(town(c), x - 0.24, 0, z - 0.14, 0.35), at(cabin(c), x + 0.32, 0, z - 0.08, 0.6), at(road(c), x, 0, z + 0.34)];
      pieces.forEach((piece, k) => drops.push({ piece, at: stage.time.value + 0.15 + i * 0.09 + k * 0.07, y: 0, landed: false }));
      pieces.forEach((p) => (p.visible = false));
      stage.content.add(...pieces);
    });
    stage.setReach(4);
    stage.view(tall ? 0 : 0.2, above ? 0 : 0.95, tall ? fit(4.9, 6.4) : fit(6.6, 4.1), new THREE.Vector3(0, 0.12, 0), glide);
  } else {
    const spots: Array<[number, number, number?]> = [[-1.35, -1.1], [1.35, -1.1]];
    islands(spots);
    const land = at(new THREE.Mesh(tileGeometry('clay', seed), MATTE), -1.35, 0, -1.1);
    const under = at(new THREE.Mesh(tileGeometry('wool', seed + 3), MATTE), 1.35, 0, -1.1);
    for (const m of [land, under]) m.castShadow = m.receiveShadow = true;
    const g60 = Math.PI / 6;
    const pier = (harbour: Parameters<typeof harbourModel>[0], x: number, turn: number) =>
      at(harbourModel(harbour), x + Math.sin(turn) * 0.9, 0, -1.1 + Math.cos(turn) * 0.9, turn);
    stage.content.add(land, under, at(numberToken(8), -1.35, TOP, -1.1), at(numberToken(5), 1.35, TOP, -1.1), at(fogBank(), 1.35, TOP, -1.1),
      pier({ resource: 'clay', ratio: 2 }, -1.35, -g60), pier({ resource: 'stone', ratio: 2 }, 1.35, g60));
    dice = new Dice();
    dice.group.position.set(0, 0, 0.55);
    stage.content.add(dice.group);
    const tray = new THREE.Group();
    RESOURCES.forEach((r, i) => {
      const float = new THREE.Mesh(new Builder().add(slab(roundedPolygon(hexagon(0.31), 0.06), 0.09, 0.02, 3), C.cream).build(), MATTE);
      float.receiveShadow = float.castShadow = true;
      const x = (i - 2) * 0.72;
      tray.add(at(float, x, SEA_LEVEL - 0.02, 1.75), at(goods(r), x, SEA_LEVEL + 0.07, 1.75, 0.6));
    });
    stage.content.add(tray);
    stage.setReach(5);
    stage.view(0, above ? 0 : 0.85, tall ? fit(6.3, 5.6) : fit(7, 4.9), new THREE.Vector3(0, 0, 0.05), glide);
  }
  draw();
}

const ui = document.getElementById('ui')!;
function button(label: string, act: () => void, pressed?: boolean) {
  const b = document.createElement('button');
  b.textContent = label;
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  b.onclick = act;
  return b;
}
function bar(tag: string, ...items: HTMLElement[]) {
  const e = document.createElement(tag);
  e.className = 'bar';
  e.append(...items);
  return e;
}

function draw() {
  const w = words[lang];
  document.documentElement.lang = lang;
  const header = document.createElement('header');
  const title = document.createElement('div');
  title.innerHTML = '<h1>Sheepville</h1><p class="about"></p>';
  title.querySelector('p')!.textContent = w.about[tab];
  header.append(title, bar('div', ...(['da', 'en'] as const).map((l) => button(l === 'da' ? 'Dansk' : 'English', () => { lang = l; draw(); }, l === lang))));
  const actions: HTMLElement[] = [];
  if (tab !== 'pieces') actions.push(button(w.fresh, () => { seed = Math.floor(Math.random() * 1e6); show(); }));
  else actions.push(button(w.build, () => show()));
  if (dice) actions.push(button(w.roll, () => { const d = () => 1 + Math.floor(Math.random() * 6); void dice?.roll(d(), d(), stage.time.value); }));
  actions.push(button(above ? w.angled : w.above, () => { above = !above; show(true); }));
  const footer = document.createElement('footer');
  const row = bar('div', ...actions);
  row.classList.add('actions');
  footer.append(row, bar('nav', ...TABS.map((t) => button(w[t], () => { tab = t; above = false; show(); }, t === tab))));
  ui.replaceChildren(header, footer);
}

show();
const shownAt = stage.time.value;
Object.assign(window, { sheepville: { stage, settled: () => !drops.length && stage.time.value - shownAt > 1.2, info: () => ({ ...stage.renderer.info.render, fps: Math.round(stage.fps) }), roll: (a: number, b: number) => dice?.roll(a, b, stage.time.value) } });
