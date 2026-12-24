// The rules of Sheepville. No network, clock or graphics: an action goes in, the state
// changes or `Reject` is thrown. The state is plain JSON, so it can be saved as it is.
import { layoutFor, makeBoard, RESOURCES, type Board, type Resource } from './board.ts';
import { shuffled, type Random } from './random.ts';

export type Hand = Record<Resource, number>;
export type Building = 'road' | 'cabin' | 'town' | 'card';
/** lookout: move the fog. builders: two free roads. harvest: any two goods. levy: all of one kind. landmark: a point. */
export const CARDS = ['lookout', 'builders', 'harvest', 'levy', 'landmark'] as const;
export type Card = (typeof CARDS)[number];

export const hand = (part: Partial<Hand> = {}): Hand => ({ timber: 0, barley: 0, wool: 0, clay: 0, stone: 0, ...part });
export const COST: Record<Building, Hand> = {
  road: hand({ timber: 1, clay: 1 }),
  cabin: hand({ timber: 1, clay: 1, wool: 1, barley: 1 }),
  town: hand({ stone: 3, barley: 2 }),
  card: hand({ stone: 1, wool: 1, barley: 1 }),
};
export const PIECES = { road: 15, cabin: 5, town: 4 } as const;
export const LONGEST_FROM = 5;
export const WATCH_FROM = 3;
/** With more cards than this, a 7 costs you half of them. */
export const SAFE_HAND = 7;
/** The friendly fog leaves anyone with this many visible points, or fewer, alone. */
export const FRIENDLY_UP_TO = 2;

export interface Home { seat: number; town: boolean }
export interface Offer {
  id: number;
  from: number;
  /** Null is an offer to everyone. A counter-offer goes to the player whose turn it is. */
  to: number | null;
  give: Hand;
  want: Hand;
  replies: Record<number, 'yes' | 'no'>;
}
export type Phase =
  | 'setup-cabin' | 'setup-road' | 'roll' | 'discard' | 'fog' | 'steal' | 'free-roads' | 'main' | 'extra' | 'over';

/** One line of history. `secret` is only shown to the seats in `eyes`. */
export interface Entry {
  n: number;
  type: string;
  seat: number;
  other?: number;
  dice?: [number, number];
  gains?: Array<{ seat: number; tile: number; resource: Resource; count: number }>;
  give?: Hand;
  want?: Hand;
  resource?: Resource;
  card?: Card;
  at?: number;
  count?: number;
  secret?: Resource;
  eyes?: number[];
}

export interface Seat {
  hand: Hand;
  /** Cards in hand, with the turn they were bought on. */
  cards: Array<{ card: Card; turn: number }>;
  lookouts: number;
}
/** Everything everyone may see. */
export interface Table {
  board: Board;
  /** Decides how the tiles look. Has nothing to do with the dice. */
  look: number;
  players: number;
  homes: Record<number, Home>;
  roads: Record<number, number>;
  fog: number;
  phase: Phase;
  /** Whose turn it is. In `extra` the turn is over and `extra[0]` may build. */
  active: number;
  turn: number;
  first: number;
  bank: Hand;
  dice: [number, number] | null;
  playedCard: boolean;
  freeRoads: number;
  /** Where to go on after the fog or free roads. */
  after: 'roll' | 'main';
  /** Cards each seat must still give up after a 7. */
  owed: number[];
  extra: number[];
  offers: Offer[];
  offersMade: number;
  nextOffer: number;
  setupCorner: number | null;
  longest: { seat: number; length: number } | null;
  watch: number | null;
  winner: number | null;
  target: number;
  friendly: boolean;
  log: Entry[];
  entries: number;
  rolls: number[];
}
export interface Game extends Table {
  seats: Seat[];
  deck: Card[];
}
export interface SeatView { cards: number; resources: number; lookouts: number; points: number; road: number }
/** The game as one seat sees it, or a spectator when `me` is null. */
export interface View extends Table {
  me: number | null;
  mine: Seat | null;
  /** With hidden landmarks. */
  myPoints: number;
  others: SeatView[];
  deckLeft: number;
  /** Filled in when the game is over. */
  revealed: Card[][] | null;
}

export type Action =
  | { type: 'cabin'; corner: number }
  | { type: 'town'; corner: number }
  | { type: 'road'; edge: number }
  | { type: 'roll' }
  | { type: 'discard'; give: Hand }
  | { type: 'fog'; tile: number }
  | { type: 'steal'; from: number }
  | { type: 'buy' }
  | { type: 'play'; card: 'lookout' | 'builders' }
  | { type: 'play'; card: 'harvest'; take: Hand }
  | { type: 'play'; card: 'levy'; resource: Resource }
  | { type: 'bank'; give: Resource; get: Resource }
  | { type: 'offer'; give: Hand; want: Hand }
  | { type: 'reply'; offer: number; answer: 'yes' | 'no' }
  | { type: 'counter'; give: Hand; want: Hand }
  | { type: 'deal'; offer: number; with: number }
  | { type: 'withdraw'; offer: number }
  | { type: 'end' };

export class Reject extends Error {}
function must(ok: unknown, code: string): asserts ok {
  if (!ok) throw new Reject(code);
}

/* ------------------------------------------------------------------- hands */

export const total = (h: Hand): number => RESOURCES.reduce((n, r) => n + h[r], 0);
export const covers = (h: Hand, cost: Hand): boolean => RESOURCES.every((r) => h[r] >= cost[r]);
function move(from: Hand, to: Hand, what: Hand) {
  for (const r of RESOURCES) {
    from[r] -= what[r];
    to[r] += what[r];
  }
}
/** A hand sent by a browser: whole numbers, nothing negative, nothing extra. */
function checked(value: unknown): Hand {
  const h = hand();
  must(value && typeof value === 'object', 'bad-request');
  for (const r of RESOURCES) {
    const n = (value as Record<string, unknown>)[r] ?? 0;
    must(Number.isInteger(n) && (n as number) >= 0 && (n as number) < 200, 'bad-request');
    h[r] = n as number;
  }
  return h;
}
const isResource = (r: unknown): r is Resource => RESOURCES.includes(r as Resource);

/* ------------------------------------------------- questions about the table */

type Map = Pick<Table, 'board' | 'homes' | 'roads'>;

export const homesOf = (t: Map, seat: number): Array<[number, Home]> =>
  Object.entries(t.homes).filter(([, h]) => h.seat === seat).map(([c, h]) => [Number(c), h]);
export const roadsOf = (t: Map, seat: number): number[] =>
  Object.keys(t.roads).map(Number).filter((e) => t.roads[e] === seat);

export function visiblePoints(t: Table, seat: number): number {
  let n = 0;
  for (const [, h] of homesOf(t, seat)) n += h.town ? 2 : 1;
  if (t.longest?.seat === seat) n += 2;
  if (t.watch === seat) n += 2;
  return n;
}
export const points = (g: Game, seat: number): number =>
  visiblePoints(g, seat) + g.seats[seat].cards.filter((c) => c.card === 'landmark').length;

/** No home here, and none next door. */
export const openCorner = (t: Map, corner: number): boolean =>
  !t.homes[corner] && t.board.corners[corner].neighbours.every((n) => !t.homes[n]);

export function cabinSpots(t: Map, seat: number, setup = false): number[] {
  return t.board.corners.flatMap((c, i) =>
    openCorner(t, i) && (setup || c.edges.some((e) => t.roads[e] === seat)) ? [i] : []);
}
export const townSpots = (t: Map, seat: number): number[] =>
  homesOf(t, seat).filter(([, h]) => !h.town).map(([c]) => c);

/** Can this seat go on building from this corner? Someone else's home is in the way. */
const passable = (t: Map, seat: number, corner: number) => (t.homes[corner]?.seat ?? seat) === seat;

export function roadSpots(t: Map, seat: number, from: number | null = null): number[] {
  if (from !== null) return t.board.corners[from].edges.filter((e) => t.roads[e] === undefined);
  return t.board.edges.flatMap((edge, e) => {
    if (t.roads[e] !== undefined) return [];
    const joined = edge.corners.some((c) =>
      t.homes[c]?.seat === seat || (passable(t, seat, c) && t.board.corners[c].edges.some((o) => t.roads[o] === seat)));
    return joined ? [e] : [];
  });
}

/** The longest unbroken run of roads, each used once. Someone else's home breaks it. */
export function roadLength(t: Map, seat: number): number {
  const used = new Set<number>();
  const walk = (corner: number): number => {
    let best = 0;
    for (const e of t.board.corners[corner].edges) {
      if (t.roads[e] !== seat || used.has(e)) continue;
      used.add(e);
      const [a, b] = t.board.edges[e].corners;
      const next = a === corner ? b : a;
      best = Math.max(best, 1 + (passable(t, seat, next) ? walk(next) : 0));
      used.delete(e);
    }
    return best;
  };
  const starts = new Set(roadsOf(t, seat).flatMap((e) => t.board.edges[e].corners));
  return Math.max(0, ...[...starts].map(walk));
}

/** How many of each kind the bank wants for one of another. */
export function rates(t: Map & Pick<Table, 'board'>, seat: number): Hand {
  const r = hand({ timber: 4, barley: 4, wool: 4, clay: 4, stone: 4 });
  for (const h of t.board.harbours) {
    if (!t.board.edges[h.edge].corners.some((c) => t.homes[c]?.seat === seat)) continue;
    for (const k of RESOURCES) if (h.resource === null || h.resource === k) r[k] = Math.min(r[k], h.ratio);
  }
  return r;
}

const shielded = (t: Table, seat: number) => t.friendly && visiblePoints(t, seat) <= FRIENDLY_UP_TO;
export const neighboursOf = (t: Map, tile: number): number[] =>
  [...new Set(t.board.tiles[tile].corners.flatMap((c) => t.homes[c]?.seat ?? []))];

export function fogSpots(t: Table): number[] {
  const all = t.board.tiles.map((_, i) => i);
  const allowed = all.filter((i) => i !== t.fog && neighboursOf(t, i).every((s) => s === t.active || !shielded(t, s)));
  // If everyone is shielded everywhere, it goes to the sand, even if it is already there.
  return allowed.length ? allowed : all.filter((i) => t.board.tiles[i].terrain === 'sand');
}
export const victims = (t: Table, tile: number, cardsOf: (seat: number) => number): number[] =>
  neighboursOf(t, tile).filter((s) => s !== t.active && !shielded(t, s) && cardsOf(s) > 0);

/** Who the game is waiting for. */
export function waitingFor(t: Table): number[] {
  if (t.phase === 'over') return [];
  if (t.phase === 'discard') return t.owed.flatMap((n, s) => (n ? [s] : []));
  if (t.phase === 'extra') return t.extra.slice(0, 1);
  return [t.active];
}
const piecesLeft = (t: Map, seat: number) => {
  const homes = homesOf(t, seat);
  const towns = homes.filter(([, h]) => h.town).length;
  return { road: PIECES.road - roadsOf(t, seat).length, cabin: PIECES.cabin - (homes.length - towns), town: PIECES.town - towns };
};
export { piecesLeft };

/* ------------------------------------------------------------------- setup */

export interface Options { players: number; target?: number; friendly?: boolean }

export function newGame({ players, target = 10, friendly = true }: Options, random: Random): Game {
  must(Number.isInteger(players) && players >= 2 && players <= 6, 'bad-request');
  const large = players > 4;
  const board = makeBoard(layoutFor(players), random);
  const stock = large ? 24 : 19;
  const deck: Record<Card, number> = large
    ? { lookout: 20, builders: 3, harvest: 3, levy: 3, landmark: 5 }
    : { lookout: 14, builders: 2, harvest: 2, levy: 2, landmark: 5 };
  const first = Math.floor(random() * players);
  return {
    board, look: Math.floor(random() * 1e6), players, homes: {}, roads: {},
    fog: board.tiles.findIndex((t) => t.terrain === 'sand'),
    phase: 'setup-cabin', active: first, turn: 0, first,
    bank: hand(Object.fromEntries(RESOURCES.map((r) => [r, stock]))),
    dice: null, playedCard: false, freeRoads: 0, after: 'main', owed: Array(players).fill(0), extra: [],
    offers: [], offersMade: 0, nextOffer: 1, setupCorner: null, longest: null, watch: null, winner: null,
    target, friendly, log: [], entries: 0, rolls: Array(13).fill(0),
    seats: Array.from({ length: players }, () => ({ hand: hand(), cards: [], lookouts: 0 })),
    deck: shuffled(CARDS.flatMap((c) => Array<Card>(deck[c]).fill(c)), random),
  };
}

/* ----------------------------------------------------------------- playing */

const KEEP = 250;
function note(g: Game, entry: Omit<Entry, 'n'>) {
  g.log.push({ n: ++g.entries, ...entry });
  if (g.log.length > KEEP) g.log.splice(0, g.log.length - KEEP);
}
function pay(g: Game, seat: number, cost: Hand) {
  must(covers(g.seats[seat].hand, cost), 'cannot-afford');
  move(g.seats[seat].hand, g.bank, cost);
}

function updateLongest(g: Game) {
  const lengths = g.seats.map((_, s) => roadLength(g, s));
  const best = Math.max(...lengths);
  const before = g.longest?.seat ?? null;
  const leaders = lengths.flatMap((n, s) => (n === best ? [s] : []));
  if (best < LONGEST_FROM) g.longest = null;
  else if (before !== null && lengths[before] === best) g.longest = { seat: before, length: best };
  // Broken and now shared: nobody has it until someone is alone in front.
  else g.longest = leaders.length === 1 ? { seat: leaders[0], length: best } : null;
  const after = g.longest?.seat ?? null;
  if (after !== before) note(g, { type: after === null ? 'longest-lost' : 'longest', seat: after ?? before!, count: best });
}

function checkWin(g: Game) {
  // You can only win on your own turn.
  if (g.phase === 'over' || g.phase === 'extra' || g.phase.startsWith('setup')) return;
  if (points(g, g.active) >= g.target) {
    g.winner = g.active;
    g.phase = 'over';
    g.offers = [];
    note(g, { type: 'win', seat: g.active, count: points(g, g.active) });
  }
}

function produce(g: Game, sum: number): Entry['gains'] {
  const gains: NonNullable<Entry['gains']> = [];
  g.board.tiles.forEach((tile, t) => {
    if (tile.number !== sum || t === g.fog || tile.terrain === 'sand') return;
    for (const c of tile.corners) {
      const h = g.homes[c];
      if (h) gains.push({ seat: h.seat, tile: t, resource: tile.terrain, count: h.town ? 2 : 1 });
    }
  });
  for (const r of RESOURCES) {
    const due = gains.filter((x) => x.resource === r);
    const wanted = due.reduce((n, x) => n + x.count, 0);
    if (wanted <= g.bank[r]) continue;
    // Not enough for everyone means nobody gets any, unless only one player is owed.
    let left = new Set(due.map((x) => x.seat)).size === 1 ? g.bank[r] : 0;
    for (const x of due) {
      x.count = Math.min(x.count, left);
      left -= x.count;
    }
    note(g, { type: 'short', seat: g.active, resource: r });
  }
  const real = gains.filter((x) => x.count > 0);
  for (const x of real) move(g.bank, g.seats[x.seat].hand, hand({ [x.resource]: x.count }));
  return real;
}

function startTurn(g: Game, seat: number) {
  Object.assign(g, { active: seat, turn: g.turn + 1, phase: 'roll', dice: null, playedCard: false, offers: [], offersMade: 0, extra: [] });
  checkWin(g);
}
function startFog(g: Game, after: Table['after']) {
  g.phase = 'fog';
  g.after = after;
}
function afterRoads(g: Game) {
  if (g.freeRoads > 0 && piecesLeft(g, g.active).road > 0 && roadSpots(g, g.active).length) return;
  g.freeRoads = 0;
  g.phase = g.after;
}

function trade(g: Game, a: number, b: number, give: Hand, want: Hand) {
  must(covers(g.seats[a].hand, give) && covers(g.seats[b].hand, want), 'trade-gone');
  move(g.seats[a].hand, g.seats[b].hand, give);
  move(g.seats[b].hand, g.seats[a].hand, want);
  note(g, { type: 'trade', seat: a, other: b, give, want });
}
function checkOffer(give: Hand, want: Hand) {
  must(total(give) > 0 && total(want) > 0, 'offer-both');
  must(RESOURCES.every((r) => !give[r] || !want[r]), 'offer-same');
}

/** Carries out one action by one seat. Throws `Reject` and may leave `g` half changed: work on a copy. */
export function act(g: Game, seat: number, action: Action, random: Random): void {
  must(g.phase !== 'over', 'game-over');
  const me = g.seats[seat];
  must(me, 'bad-request');

  // Two things can be done when it isn't your turn: paying after a 7, and answering an offer.
  if (action.type === 'discard') {
    must(g.phase === 'discard' && g.owed[seat] > 0, 'not-now');
    const give = checked(action.give);
    must(total(give) === g.owed[seat], 'discard-count');
    pay(g, seat, give);
    note(g, { type: 'discard', seat, give, count: g.owed[seat] });
    g.owed[seat] = 0;
    if (g.owed.every((n) => !n)) startFog(g, 'main');
    return;
  }
  if (action.type === 'reply') {
    const offer = g.offers.find((o) => o.id === action.offer);
    must(g.phase === 'main' && offer && offer.to === null && seat !== offer.from, 'trade-gone');
    must(action.answer === 'yes' || action.answer === 'no', 'bad-request');
    must(action.answer === 'no' || covers(me.hand, offer.want), 'cannot-afford');
    offer.replies[seat] = action.answer;
    return;
  }
  if (action.type === 'counter') {
    must(g.phase === 'main' && seat !== g.active, 'not-now');
    const main = g.offers.find((o) => o.to === null);
    must(main, 'trade-gone');
    const [give, want] = [checked(action.give), checked(action.want)];
    checkOffer(give, want);
    must(covers(me.hand, give), 'cannot-afford');
    g.offers = g.offers.filter((o) => o.from !== seat);
    g.offers.push({ id: g.nextOffer++, from: seat, to: g.active, give, want, replies: {} });
    main.replies[seat] = 'no';
    return;
  }
  if (action.type === 'withdraw') {
    const offer = g.offers.find((o) => o.id === action.offer);
    must(offer && (offer.from === seat || offer.to === seat), 'trade-gone');
    g.offers = offer.to === null ? [] : g.offers.filter((o) => o !== offer);
    return;
  }

  must(waitingFor(g).includes(seat), 'not-your-turn');
  const building = g.phase === 'main' || g.phase === 'extra';

  switch (action.type) {
    case 'cabin': {
      const setup = g.phase === 'setup-cabin';
      must(setup || building, 'not-now');
      must(cabinSpots(g, seat, setup).includes(action.corner), 'bad-spot');
      if (!setup) {
        must(piecesLeft(g, seat).cabin > 0, 'no-pieces');
        pay(g, seat, COST.cabin);
      }
      g.homes[action.corner] = { seat, town: false };
      note(g, { type: 'cabin', seat, at: action.corner });
      if (setup) {
        g.setupCorner = action.corner;
        g.phase = 'setup-road';
        // The second cabin brings one of everything around it.
        if (homesOf(g, seat).length === 2) {
          const gains = g.board.corners[action.corner].tiles.flatMap((tile) => {
            const { terrain } = g.board.tiles[tile];
            return terrain === 'sand' ? [] : [{ seat, tile, resource: terrain, count: 1 }];
          });
          for (const x of gains) move(g.bank, me.hand, hand({ [x.resource]: 1 }));
          note(g, { type: 'start-goods', seat, gains });
        }
      } else updateLongest(g);
      break;
    }
    case 'road': {
      const setup = g.phase === 'setup-road';
      const free = g.phase === 'free-roads';
      must(setup || free || building, 'not-now');
      must(roadSpots(g, seat, setup ? g.setupCorner : null).includes(action.edge), 'bad-spot');
      if (!setup) must(piecesLeft(g, seat).road > 0, 'no-pieces');
      if (!setup && !free) pay(g, seat, COST.road);
      g.roads[action.edge] = seat;
      note(g, { type: 'road', seat, at: action.edge });
      if (setup) {
        // Once around the table, then back again.
        const placed = Object.keys(g.homes).length;
        g.setupCorner = null;
        g.phase = 'setup-cabin';
        if (placed === 2 * g.players) startTurn(g, g.first);
        else if (placed < g.players) g.active = (seat + 1) % g.players;
        else if (placed > g.players) g.active = (seat + g.players - 1) % g.players;
        break;
      }
      updateLongest(g);
      if (free) {
        g.freeRoads--;
        afterRoads(g);
      }
      break;
    }
    case 'town':
      must(building, 'not-now');
      must(townSpots(g, seat).includes(action.corner), 'bad-spot');
      must(piecesLeft(g, seat).town > 0, 'no-pieces');
      pay(g, seat, COST.town);
      g.homes[action.corner].town = true;
      note(g, { type: 'town', seat, at: action.corner });
      break;
    case 'buy': {
      must(building, 'not-now');
      must(g.deck.length, 'deck-empty');
      pay(g, seat, COST.card);
      me.cards.push({ card: g.deck.pop()!, turn: g.turn });
      note(g, { type: 'buy', seat });
      break;
    }
    case 'roll': {
      must(g.phase === 'roll', 'not-now');
      const die = () => 1 + Math.floor(random() * 6);
      g.dice = [die(), die()];
      const sum = g.dice[0] + g.dice[1];
      g.rolls[sum]++;
      if (sum === 7) {
        note(g, { type: 'roll', seat, dice: g.dice });
        g.owed = g.seats.map((s) => (total(s.hand) > SAFE_HAND ? Math.floor(total(s.hand) / 2) : 0));
        if (g.owed.some((n) => n)) g.phase = 'discard';
        else startFog(g, 'main');
      } else {
        const gains = produce(g, sum);
        note(g, { type: 'roll', seat, dice: g.dice, gains });
        g.phase = 'main';
      }
      break;
    }
    case 'fog': {
      must(g.phase === 'fog', 'not-now');
      must(fogSpots(g).includes(action.tile), 'bad-spot');
      g.fog = action.tile;
      note(g, { type: 'fog', seat, at: action.tile });
      const from = victims(g, g.fog, (s) => total(g.seats[s].hand));
      if (from.length === 1) steal(g, from[0], random);
      else g.phase = from.length ? 'steal' : g.after;
      break;
    }
    case 'steal':
      must(g.phase === 'steal', 'not-now');
      must(victims(g, g.fog, (s) => total(g.seats[s].hand)).includes(action.from), 'bad-spot');
      steal(g, action.from, random);
      break;
    case 'play': {
      must(g.phase === 'main' || g.phase === 'roll', 'not-now');
      must(!g.playedCard, 'one-card');
      const owned = me.cards.filter((c) => c.card === action.card);
      must(owned.length && (action.card as Card) !== 'landmark', 'no-card');
      const at = me.cards.findIndex((c) => c.card === action.card && c.turn < g.turn);
      must(at >= 0, 'card-too-new');
      const after = g.phase;
      me.cards.splice(at, 1);
      g.playedCard = true;
      g.offers = [];
      switch (action.card) {
        case 'lookout':
          note(g, { type: 'play', seat, card: 'lookout' });
          me.lookouts++;
          if (me.lookouts >= WATCH_FROM && g.watch !== seat && (g.watch === null || me.lookouts > g.seats[g.watch].lookouts)) {
            g.watch = seat;
            note(g, { type: 'watch', seat, count: me.lookouts });
          }
          startFog(g, after);
          break;
        case 'builders':
          note(g, { type: 'play', seat, card: 'builders' });
          Object.assign(g, { phase: 'free-roads', freeRoads: 2, after });
          afterRoads(g);
          break;
        case 'harvest': {
          const take = checked(action.take);
          must(total(take) === Math.min(2, total(g.bank)), 'harvest-two');
          must(covers(g.bank, take), 'bank-empty');
          move(g.bank, me.hand, take);
          note(g, { type: 'play', seat, card: 'harvest', give: take });
          break;
        }
        case 'levy': {
          const { resource } = action;
          must(isResource(resource), 'bad-request');
          let count = 0;
          g.seats.forEach((other, s) => {
            if (s === seat) return;
            count += other.hand[resource];
            move(other.hand, me.hand, hand({ [resource]: other.hand[resource] }));
          });
          note(g, { type: 'play', seat, card: 'levy', resource, count });
          break;
        }
      }
      break;
    }
    case 'bank': {
      must(g.phase === 'main', 'not-now');
      const { give, get } = action;
      must(isResource(give) && isResource(get) && give !== get, 'bad-request');
      const price = hand({ [give]: rates(g, seat)[give] });
      must(g.bank[get] > 0, 'bank-empty');
      pay(g, seat, price);
      move(g.bank, me.hand, hand({ [get]: 1 }));
      note(g, { type: 'bank', seat, give: price, want: hand({ [get]: 1 }) });
      break;
    }
    case 'offer': {
      must(g.phase === 'main', 'not-now');
      const [give, want] = [checked(action.give), checked(action.want)];
      checkOffer(give, want);
      must(covers(me.hand, give), 'cannot-afford');
      g.offersMade++;
      g.offers = [{ id: g.nextOffer++, from: seat, to: null, give, want, replies: {} }];
      break;
    }
    case 'deal': {
      must(g.phase === 'main', 'not-now');
      const offer = g.offers.find((o) => o.id === action.offer);
      must(offer, 'trade-gone');
      if (offer.to === null) {
        must(offer.replies[action.with] === 'yes', 'trade-gone');
        trade(g, seat, action.with, offer.give, offer.want);
      } else trade(g, seat, offer.from, offer.want, offer.give);
      g.offers = [];
      break;
    }
    case 'end':
      if (g.phase === 'extra') {
        g.extra.shift();
        if (!g.extra.length) startTurn(g, (g.active + 1) % g.players);
        break;
      }
      must(g.phase === 'main', 'not-now');
      g.offers = [];
      note(g, { type: 'end', seat });
      if (g.players > 4) {
        // With five or six, everyone else may build before the next turn. Two cards is the cheapest build.
        g.extra = Array.from({ length: g.players - 1 }, (_, i) => (seat + 1 + i) % g.players)
          .filter((s) => total(g.seats[s].hand) >= 2);
        g.phase = 'extra';
      }
      if (!g.extra.length) startTurn(g, (seat + 1) % g.players);
      break;
    default:
      throw new Reject('bad-request');
  }
  checkWin(g);
}

function steal(g: Game, from: number, random: Random) {
  const goods = RESOURCES.flatMap((r) => Array<Resource>(g.seats[from].hand[r]).fill(r));
  const secret = goods[Math.floor(random() * goods.length)];
  move(g.seats[from].hand, g.seats[g.active].hand, hand({ [secret]: 1 }));
  note(g, { type: 'steal', seat: g.active, other: from, secret, eyes: [g.active, from] });
  g.phase = g.after;
}

/* -------------------------------------------------------------- what is seen */

/** The only way state leaves the server. Hands, unplayed cards and the deck stay behind. */
export function viewOf(g: Game, me: number | null): View {
  const { seats, deck, ...table } = g;
  return {
    ...table,
    log: g.log.map((e) => {
      const { secret, eyes, ...open } = e;
      return me !== null && eyes?.includes(me) ? { ...open, secret } : open;
    }),
    me,
    mine: me === null ? null : seats[me],
    myPoints: me === null ? 0 : points(g, me),
    others: seats.map((s, i) => ({
      cards: s.cards.length, resources: total(s.hand), lookouts: s.lookouts,
      points: g.phase === 'over' ? points(g, i) : visiblePoints(g, i), road: roadLength(g, i),
    })),
    deckLeft: deck.length,
    revealed: g.phase === 'over' ? seats.map((s) => s.cards.map((c) => c.card)) : null,
  };
}
