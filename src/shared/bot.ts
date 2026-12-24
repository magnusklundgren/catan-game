// Computer players. They get a View, exactly what a person in that seat would see,
// so they can't cheat even by accident.
import { RESOURCES, type Resource } from './board.ts';
import {
  cabinSpots, COST, covers, fogSpots, hand, homesOf, LONGEST_FROM, neighboursOf, openCorner, piecesLeft, rates, roadLength,
  roadSpots, roadsOf, SAFE_HAND, total, townSpots, victims, WATCH_FROM, type Action, type Hand, type Offer, type View,
} from './game.ts';
import type { Random } from './random.ts';

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard'];

const chance = (n: number | null) => (n ? 6 - Math.abs(7 - n) : 0);
const add = (a: Hand, b: Hand, k = 1): Hand => hand(Object.fromEntries(RESOURCES.map((r) => [r, a[r] + b[r] * k])));
const one = (r: Resource, n = 1): Hand => hand({ [r]: n });
function best<T>(items: readonly T[], score: (item: T) => number): T | undefined {
  let top: T | undefined;
  let high = -Infinity;
  for (const item of items) {
    const s = score(item);
    if (s > high) [top, high] = [item, s];
  }
  return top;
}

/** Expected goods per 36 rolls. */
function income(v: View, seat: number): Hand {
  const h = hand();
  for (const [c, home] of homesOf(v, seat)) {
    for (const t of v.board.corners[c].tiles) {
      const tile = v.board.tiles[t];
      if (tile.terrain !== 'sand') h[tile.terrain] += chance(tile.number) * (home.town ? 2 : 1);
    }
  }
  return h;
}

/** Rolls until `cost` can be paid, counting what comes in and what the bank will swap. */
function rollsUntil(have: Hand, cost: Hand, per36: Hand, rate: Hand): number {
  for (let t = 0; t < 90; t += t < 12 ? 1 : 3) {
    let missing = 0;
    let spare = 0;
    for (const r of RESOURCES) {
      const left = have[r] + (per36[r] * t) / 36 - cost[r];
      if (left < 0) missing -= left;
      else spare += t === 0 ? Math.floor(left / rate[r]) : left / rate[r];
    }
    if (missing <= spare + 0.001) return t;
  }
  return 90;
}

const WORTH: Hand = hand({ timber: 1, clay: 1.05, barley: 1.1, stone: 1.1, wool: 0.85 });

/** How good a corner is to live on, given what already comes in. */
function cornerWorth(v: View, corner: number, mine: Hand, skilled: boolean): number {
  let score = 0;
  const seen = new Set<Resource>();
  for (const t of v.board.corners[corner].tiles) {
    const { terrain, number } = v.board.tiles[t];
    if (terrain === 'sand') continue;
    score += chance(number) * WORTH[terrain];
    if (!skilled) continue;
    // Something new is worth more than more of the same.
    if (!mine[terrain] && !seen.has(terrain)) score += 1.6 + chance(number) * 0.25;
    seen.add(terrain);
  }
  if (skilled) {
    const harbour = v.board.harbours.find((h) => v.board.edges[h.edge].corners.includes(corner));
    if (harbour) score += harbour.resource ? 0.4 + (mine[harbour.resource] + (seen.has(harbour.resource) ? 3 : 0)) * 0.16 : 1.1;
  }
  return score;
}

/** New roads needed to reach every corner, and the first of them. */
function reach(v: View, seat: number): Map<number, { roads: number; first: number | null }> {
  const found = new Map<number, { roads: number; first: number | null }>();
  const free = (c: number) => (v.homes[c]?.seat ?? seat) === seat;
  let ring: number[] = [];
  const start = [...homesOf(v, seat).map(([c]) => c), ...roadsOf(v, seat).flatMap((e) => v.board.edges[e].corners)];
  for (const c of start) {
    if (!found.has(c)) {
      found.set(c, { roads: 0, first: null });
      ring.push(c);
    }
  }
  for (let d = 1; d <= 4; d++) {
    const next: number[] = [];
    for (const c of ring) {
      if (!free(c)) continue;
      for (const e of v.board.corners[c].edges) {
        if (v.roads[e] !== undefined) continue;
        const [a, b] = v.board.edges[e].corners;
        const to = a === c ? b : a;
        if (found.has(to)) continue;
        found.set(to, { roads: d, first: found.get(c)!.first ?? e });
        next.push(to);
      }
    }
    ring = next;
  }
  return found;
}

interface Goal { cost: Hand; score: number; step: Action; kind: 'town' | 'cabin' | 'road' | 'card' | 'longest' }

/** Everything worth working towards, best first. */
function goals(v: View, level: Level, have: Hand, random: Random): Goal[] {
  const seat = v.me!;
  const skilled = level === 'hard';
  const per36 = income(v, seat);
  const rate = rates(v, seat);
  const left = piecesLeft(v, seat);
  const toGo = Math.max(1, v.target - v.myPoints);
  const list: Goal[] = [];
  const push = (kind: Goal['kind'], cost: Hand, gain: number, step: Action) => {
    const rounds = rollsUntil(have, cost, per36, rate) / v.players;
    const fuzz = skilled ? 1 : 0.75 + random() * 0.5;
    // How impatient to be was found by letting bots play each other (scripts/duel.ts).
    list.push({ kind, cost, step, score: (gain / (rounds + (skilled ? 0.4 : 1))) * fuzz });
  };
  // Income matters early, points matter at the end.
  const growth = 0.085 * Math.min(1, (toGo + 1) / 8);

  if (left.town) {
    const corner = best(townSpots(v, seat), (c) => cornerWorth(v, c, per36, false));
    if (corner !== undefined) push('town', COST.town, 1 + cornerWorth(v, corner, per36, false) * growth, { type: 'town', corner });
  }
  if (left.cabin) {
    const near = reach(v, seat);
    const options = [...near].filter(([c, r]) => openCorner(v, c) && r.roads <= Math.min(left.road, level === 'easy' ? 1 : 3));
    const scored = options.map(([corner, r]) => {
      let worth = 1 + cornerWorth(v, corner, per36, level !== 'easy') * growth;
      // Someone else's road next to it means it may be gone before we get there.
      if (skilled && r.roads) worth *= 0.82 ** v.board.corners[corner].edges.filter((e) => (v.roads[e] ?? seat) !== seat).length;
      const cost = add(COST.cabin, COST.road, r.roads);
      return { corner, r, worth, cost, quick: worth / (r.roads + 1.5) };
    }).sort((a, b) => b.quick - a.quick).slice(0, 6);
    for (const o of scored) {
      push(o.r.roads ? 'road' : 'cabin', o.cost, o.worth, o.r.first === null ? { type: 'cabin', corner: o.corner } : { type: 'road', edge: o.r.first });
    }
  }
  if (v.deckLeft) {
    const unplayed = v.mine!.cards.filter((c) => c.card === 'lookout').length;
    const mine = v.mine!.lookouts + unplayed;
    const rival = Math.max(WATCH_FROM - 1, ...v.others.map((o, s) => (s === seat ? 0 : o.lookouts)));
    const race = v.watch === seat ? 0.12 : mine >= rival - 1 ? 0.5 : 0.2;
    push('card', COST.card, skilled ? 0.55 + race : 0.5, { type: 'buy' });
  }
  if (level !== 'easy' && v.longest?.seat !== seat && left.road) {
    const now = roadLength(v, seat);
    const need = Math.max(LONGEST_FROM, (v.longest?.length ?? 0) + 1) - now;
    if (need > 0 && need <= Math.min(left.road, skilled ? 3 : 2)) {
      const longer = (e: number) => roadLength({ ...v, roads: { ...v.roads, [e]: seat } }, seat);
      const edge = best(roadSpots(v, seat), longer);
      if (edge !== undefined && longer(edge) > now) push('longest', add(hand(), COST.road, need), skilled ? 1.4 : 1.6, { type: 'road', edge });
    }
  }
  return list.sort((a, b) => b.score - a.score);
}

const stepCost = (step: Action): Hand =>
  step.type === 'road' ? COST.road : step.type === 'cabin' ? COST.cabin : step.type === 'town' ? COST.town : COST.card;

/** What the hand is good for: the best goal's score, plus a little for being close to the next. */
function handWorth(v: View, level: Level, have: Hand): number {
  const list = goals(v, level === 'easy' ? 'medium' : 'hard', have, () => 0.5);
  return (list[0]?.score ?? 0) + (list[1]?.score ?? 0) * 0.25;
}

/** Which card to give up first: whatever the goal needs least. */
function sparest(have: Hand, need: Hand, per36: Hand): Resource {
  return best(RESOURCES.filter((r) => have[r] > 0), (r) => (have[r] - need[r]) * 10 + per36[r] * 0.2)!;
}

function pickSetup(v: View, level: Level, random: Random): Action {
  const seat = v.me!;
  if (v.phase === 'setup-road') {
    const from = v.setupCorner!;
    const edge = best(roadSpots(v, seat, from), (e) => {
      const [a, b] = v.board.edges[e].corners;
      const to = a === from ? b : a;
      // The corner next door is never free, so look one step further.
      const beyond = v.board.corners[to].neighbours.filter((n) => n !== from && openCorner(v, n));
      return Math.max(0, ...beyond.map((n) => cornerWorth(v, n, income(v, seat), level === 'hard'))) + random() * (level === 'easy' ? 8 : 0.1);
    })!;
    return { type: 'road', edge };
  }
  const mine = income(v, seat);
  const noise = { easy: 6, medium: 1.5, hard: 0 }[level];
  return { type: 'cabin', corner: best(cabinSpots(v, seat, true), (c) => cornerWorth(v, c, mine, level !== 'easy') + random() * noise)! };
}

function pickFog(v: View, level: Level, random: Random): Action {
  const seat = v.me!;
  const tile = best(fogSpots(v), (t) => {
    const { corners, number } = v.board.tiles[t];
    let score = random() * (level === 'easy' ? 6 : 0.5);
    for (const c of corners) {
      const home = v.homes[c];
      if (!home) continue;
      const weight = chance(number) * (home.town ? 2 : 1);
      if (home.seat === seat) score -= weight * 2 + 4;
      else if (level === 'easy') score += 1;
      else score += weight * (0.6 + v.others[home.seat].points / v.target) + (v.others[home.seat].resources ? 1 : 0);
    }
    return score;
  })!;
  return { type: 'fog', tile };
}

function pickVictim(v: View, level: Level, random: Random): Action {
  const from = best(victims(v, v.fog, (s) => v.others[s].resources), (s) =>
    level === 'easy' ? random() : v.others[s].points * 2 + Math.min(6, v.others[s].resources) * 0.5)!;
  return { type: 'steal', from };
}

export function pickDiscard(v: View, level: Level, random: Random): Action {
  const have = { ...v.mine!.hand };
  const need = level === 'easy' ? hand() : goals(v, level, have, random)[0]?.cost ?? hand();
  const per36 = income(v, v.me!);
  const give = hand();
  for (let i = 0; i < v.owed[v.me!]; i++) {
    const r = sparest(have, need, per36);
    have[r]--;
    give[r]++;
  }
  return { type: 'discard', give };
}

/** Is this swap good for us, and not better for someone about to win? */
function likes(v: View, level: Level, get: Hand, pay: Hand, partner: number): boolean {
  const have = v.mine!.hand;
  if (!covers(have, pay)) return false;
  if (level === 'easy') return RESOURCES.every((r) => !pay[r] || have[r] - pay[r] >= 1) && total(get) >= total(pay);
  const theirs = v.others[partner].points;
  if (theirs >= v.target - 2) return false;
  if (level === 'hard' && theirs >= v.target - 4 && theirs > v.myPoints) return false;
  return handWorth(v, level, add(add(have, get), pay, -1)) > handWorth(v, level, have) * (level === 'hard' ? 1.06 : 1.02);
}

/** Answers the open offer, or null if there is nothing to answer. */
export function botReply(v: View, level: Level, random: Random): Action | null {
  const seat = v.me;
  const offer = v.offers.find((o) => o.to === null);
  if (seat === null || !offer || offer.from === seat || offer.replies[seat]) return null;
  if (likes(v, level, offer.give, offer.want, offer.from)) return { type: 'reply', offer: offer.id, answer: 'yes' };
  // Not at that price, but perhaps for one more.
  if (level !== 'easy' && random() < 0.6 && total(offer.give) <= 2 && covers(v.mine!.hand, offer.want)) {
    const kind = RESOURCES.find((r) => offer.give[r])!;
    const more = add(offer.give, one(kind));
    if (likes(v, level, more, offer.want, offer.from)) return { type: 'counter', give: offer.want, want: more };
  }
  return { type: 'reply', offer: offer.id, answer: 'no' };
}

function playCard(v: View, level: Level, list: Goal[]): Action | null {
  const seat = v.me!;
  if (v.playedCard || level === 'easy' && v.turn % 3) return null;
  const holds = (card: string) => v.mine!.cards.some((c) => c.card === card && c.turn < v.turn);
  const have = v.mine!.hand;
  if (holds('lookout')) {
    const blocked = neighboursOf(v, v.fog).includes(seat);
    const count = v.mine!.lookouts + 1;
    const winsWatch = v.watch !== seat && count >= WATCH_FROM && v.others.every((o, s) => s === seat || o.lookouts < count);
    if (blocked || winsWatch || level !== 'hard' || v.phase === 'main') return { type: 'play', card: 'lookout' };
  }
  if (v.phase !== 'main') return null;
  const goal = list[0];
  if (holds('builders') && piecesLeft(v, seat).road >= 2 && (goal?.kind === 'road' || goal?.kind === 'longest' || level !== 'hard' || v.turn > 40)) {
    return { type: 'play', card: 'builders' };
  }
  if (holds('harvest') && goal) {
    const take = hand();
    let n = 0;
    for (const r of RESOURCES) {
      while (n < 2 && have[r] + take[r] < goal.cost[r] && v.bank[r] > take[r]) {
        take[r]++;
        n++;
      }
    }
    if (n === 2 && covers(add(have, take), stepCost(goal.step))) return { type: 'play', card: 'harvest', take };
  }
  if (holds('levy') && goal) {
    const others = v.others.reduce((n, o, s) => n + (s === seat ? 0 : o.resources), 0);
    const missing = best(RESOURCES.filter((r) => have[r] < goal.cost[r]), (r) => goal.cost[r] - have[r]);
    if (missing && others >= 5 * (v.players - 1) - 3) return { type: 'play', card: 'levy', resource: missing };
  }
  return null;
}

/** One bank swap towards a goal that the bank can complete right now. */
function swapFor(v: View, have: Hand, cost: Hand): Action | null {
  const rate = rates(v, v.me!);
  let missing = 0;
  let swaps = 0;
  for (const r of RESOURCES) {
    missing += Math.max(0, cost[r] - have[r]);
    swaps += Math.floor(Math.max(0, have[r] - cost[r]) / rate[r]);
  }
  if (!missing || swaps < missing) return null;
  const get = RESOURCES.find((r) => have[r] < cost[r] && v.bank[r] > 0);
  const give = best(RESOURCES.filter((r) => have[r] - cost[r] >= rate[r]), (r) => (have[r] - cost[r]) / rate[r]);
  return get && give ? { type: 'bank', give, get } : null;
}

function propose(v: View, level: Level, goal: Goal): Action | null {
  if (v.offersMade >= { easy: 0, medium: 1, hard: 2 }[level]) return null;
  if (v.others.every((o, s) => s === v.me || !o.resources)) return null;
  const have = v.mine!.hand;
  const lacking = RESOURCES.filter((r) => have[r] < goal.cost[r]);
  const deficit = lacking.reduce((n, r) => n + goal.cost[r] - have[r], 0);
  if (!lacking.length || deficit > (level === 'hard' ? 2 : 1)) return null;
  const per36 = income(v, v.me!);
  const spare = RESOURCES.filter((r) => have[r] > goal.cost[r]);
  if (!spare.length) return null;
  const give = best(spare, (r) => (have[r] - goal.cost[r]) * 5 + per36[r])!;
  // Ask for what comes in least, and offer two the second time.
  const want = best(lacking, (r) => -per36[r])!;
  const count = v.offersMade > 0 && have[give] - goal.cost[give] >= 2 ? 2 : 1;
  if (v.offersMade > 0 && count === 1) return null;
  return { type: 'offer', give: one(give, count), want: one(want) };
}

function pickDeal(v: View, level: Level): Action | null {
  const seat = v.me!;
  const main = v.offers.find((o) => o.from === seat);
  const yes = main ? Object.entries(main.replies).filter(([, a]) => a === 'yes').map(([s]) => Number(s)) : [];
  const partner = best(yes, (s) => -v.others[s].points);
  if (main && partner !== undefined) return { type: 'deal', offer: main.id, with: partner };
  const counter = v.offers.find((o: Offer) => o.to === seat && likes(v, level, o.give, o.want, o.from));
  return counter ? { type: 'deal', offer: counter.id, with: counter.from } : null;
}

/**
 * The next thing a bot does when the game is waiting for it. With an offer on the
 * table, call this once the others have had time to answer: it deals or withdraws.
 */
export function botAction(v: View, level: Level, random: Random): Action {
  const seat = v.me!;
  switch (v.phase) {
    case 'setup-cabin': case 'setup-road': return pickSetup(v, level, random);
    case 'discard': return pickDiscard(v, level, random);
    case 'fog': return pickFog(v, level, random);
    case 'steal': return pickVictim(v, level, random);
    case 'roll': return playCard(v, level, []) ?? { type: 'roll' };
    case 'free-roads': {
      const wish = goals(v, level, add(v.mine!.hand, COST.road, 2), random).find((g) => g.step.type === 'road');
      return wish?.step ?? { type: 'road', edge: best(roadSpots(v, seat), (e) => roadLength({ ...v, roads: { ...v.roads, [e]: seat } }, seat))! };
    }
    default:
  }
  const trading = v.phase === 'main';
  if (trading && v.offers.length) {
    return pickDeal(v, level) ?? { type: 'withdraw', offer: (v.offers.find((o) => o.from === seat) ?? v.offers[0]).id };
  }
  const have = v.mine!.hand;
  const list = goals(v, level, have, random);
  if (trading) {
    const card = playCard(v, level, list);
    if (card) return card;
  }
  const goal = list[0];
  if (!goal) return { type: 'end' };

  // On the way to a cabin, only lay the road once the whole trip is close to paid for.
  const cost = stepCost(goal.step);
  if (covers(have, cost)) return goal.step;
  if (trading) {
    const swap = swapFor(v, have, goal.cost) ?? swapFor(v, have, cost);
    if (swap) return swap;
    const offer = propose(v, level, goal);
    if (offer) return offer;
  }
  // Something else that doesn't cost us the goal, or anything at all with a hand a 7 would halve.
  const crowded = total(have) > SAFE_HAND;
  for (const g of list.slice(1)) {
    const price = stepCost(g.step);
    if (!covers(have, price)) continue;
    const rest = add(have, price, -1);
    const harmless = RESOURCES.every((r) => rest[r] >= Math.min(have[r], goal.cost[r]));
    if (harmless || crowded || level === 'easy') return g.step;
  }
  if (trading && crowded) {
    const swap = list.slice(1).map((g) => swapFor(v, have, stepCost(g.step))).find((s) => s);
    if (swap) return swap;
  }
  return { type: 'end' };
}

/** What happens to someone who runs out of time: what must be done is done, and nothing is bought. */
export function forcedAction(v: View, random: Random): Action {
  if (v.phase === 'main' || v.phase === 'extra') return { type: 'end' };
  if (v.phase === 'roll') return { type: 'roll' };
  return botAction(v, 'medium', random);
}
