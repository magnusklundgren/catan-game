import { describe, expect, it } from 'vitest';
import {
  act, cabinSpots, COST, fogSpots, hand, newGame, rates, Reject, roadLength, roadSpots, viewOf, visiblePoints, waitingFor,
  type Action, type Game, type Hand,
} from '../src/shared/game.ts';
import { seeded } from '../src/shared/random.ts';
import { playOut } from './play.ts';

/** A random source that makes the next dice show what we want. */
const dice = (a: number, b: number) => {
  const next = [(a - 0.5) / 6, (b - 0.5) / 6];
  return () => next.shift() ?? 0;
};
const any = seeded(1);
function table(players = 4, seed = 3): Game {
  const g = newGame({ players }, seeded(seed));
  return Object.assign(g, { phase: 'main', turn: 9, active: 0, first: 0 });
}
function give(g: Game, seat: number, what: Partial<Hand>) {
  for (const [r, n] of Object.entries(what) as Array<[keyof Hand, number]>) {
    g.seats[seat].hand[r] += n;
    g.bank[r] -= n;
  }
}
const code = (run: () => void): string | null => {
  try {
    run();
    return null;
  } catch (e) {
    if (e instanceof Reject) return e.message;
    throw e;
  }
};
const tryAct = (g: Game, seat: number, a: Action, random = any) => code(() => act(g, seat, a, random));
/** A run of connected edges, and the corners along it. */
function trail(g: Game, length: number, start = 20) {
  const [corners, edges]: [number[], number[]] = [[start], []];
  const go = (): boolean => {
    if (edges.length === length) return true;
    const here = corners.at(-1)!;
    for (const e of g.board.corners[here].edges) {
      const [a, b] = g.board.edges[e].corners;
      const to = a === here ? b : a;
      if (corners.includes(to)) continue;
      corners.push(to);
      edges.push(e);
      if (go()) return true;
      corners.pop();
      edges.pop();
    }
    return false;
  };
  expect(go()).toBe(true);
  return { corners, edges };
}

describe('setup', () => {
  it('goes around the table and back, and the second cabin brings goods', () => {
    const g = newGame({ players: 4 }, seeded(5));
    const order: number[] = [];
    while (g.phase.startsWith('setup')) {
      const s = g.active;
      if (g.phase === 'setup-cabin') order.push(s);
      act(g, s, g.phase === 'setup-cabin'
        ? { type: 'cabin', corner: cabinSpots(g, s, true)[0] }
        : { type: 'road', edge: roadSpots(g, s, g.setupCorner)[0] }, any);
    }
    const f = g.first;
    expect(order).toEqual([f, (f + 1) % 4, (f + 2) % 4, (f + 3) % 4, (f + 3) % 4, (f + 2) % 4, (f + 1) % 4, f]);
    expect([g.phase, g.active, g.turn]).toEqual(['roll', f, 1]);
    expect(Object.keys(g.roads)).toHaveLength(8);
    expect(g.log.filter((e) => e.type === 'start-goods')).toHaveLength(4);
  });
  it('keeps cabins two steps apart', () => {
    const g = newGame({ players: 3 }, seeded(5));
    act(g, g.active, { type: 'cabin', corner: 10 }, any);
    for (const n of g.board.corners[10].neighbours) expect(cabinSpots(g, 0, true)).not.toContain(n);
  });
});

describe('dice', () => {
  const ready = () => {
    const g = table();
    const t = g.board.tiles.findIndex((x) => x.number === 8);
    const tile = g.board.tiles[t];
    g.phase = 'roll';
    return { g, t, tile, r: tile.terrain as keyof Hand };
  };
  it('gives one to a cabin, two to a town, and nothing under the fog', () => {
    const { g, t, tile, r } = ready();
    g.homes = { [tile.corners[0]]: { seat: 1, town: false }, [tile.corners[2]]: { seat: 2, town: true } };
    act(g, 0, { type: 'roll' }, dice(5, 3));
    expect(g.log.at(-1)!.gains!.filter((x) => x.tile === t).map((x) => [x.seat, x.count])).toEqual([[1, 1], [2, 2]]);
    expect(g.seats[2].hand[r]).toBeGreaterThanOrEqual(2);
    const before = g.seats[2].hand[r];
    Object.assign(g, { phase: 'roll', fog: t });
    act(g, 0, { type: 'roll' }, dice(4, 4));
    expect(g.log.at(-1)!.gains!.some((x) => x.tile === t)).toBe(false);
    expect(g.seats[2].hand[r]).toBe(before + g.log.at(-1)!.gains!.filter((x) => x.seat === 2 && x.resource === r).reduce((n, x) => n + x.count, 0));
  });
  it('gives nobody anything when the bank is short for several players, but the rest to a single one', () => {
    for (const [homes, expected] of [[2, 0], [1, 1]] as const) {
      const { g, tile, r } = ready();
      g.homes = { [tile.corners[0]]: { seat: 1, town: true } };
      if (homes === 2) g.homes[tile.corners[2]] = { seat: 2, town: true };
      give(g, 3, { [r]: 18 });
      act(g, 0, { type: 'roll' }, dice(5, 3));
      expect(g.seats[1].hand[r]).toBe(expected);
      expect(g.bank[r]).toBe(1 - expected);
    }
  });
  it('makes everyone over seven cards give up half on a 7, in any order, before the fog moves', () => {
    const { g } = ready();
    give(g, 1, { timber: 9 });
    give(g, 2, { wool: 7 });
    give(g, 3, { clay: 8 });
    act(g, 0, { type: 'roll' }, dice(3, 4));
    expect([g.phase, g.owed]).toEqual(['discard', [0, 4, 0, 4]]);
    expect(waitingFor(g)).toEqual([1, 3]);
    expect(tryAct(g, 0, { type: 'fog', tile: 1 })).toBe('not-your-turn');
    expect(tryAct(g, 3, { type: 'discard', give: hand({ clay: 3 }) })).toBe('discard-count');
    act(g, 3, { type: 'discard', give: hand({ clay: 4 }) }, any);
    act(g, 1, { type: 'discard', give: hand({ timber: 4 }) }, any);
    expect(g.phase).toBe('fog');
  });
});

describe('fog', () => {
  it('leaves players with two visible points alone, and only them', () => {
    const g = table();
    const [a, b] = [g.board.tiles[0], g.board.tiles[18]];
    g.homes = { [a.corners[0]]: { seat: 1, town: true }, [b.corners[3]]: { seat: 2, town: true }, [b.corners[5]]: { seat: 2, town: false } };
    g.phase = 'fog';
    if (g.fog === 0 || g.fog === 18) g.fog = 9;
    expect(fogSpots(g)).not.toContain(0);
    expect(fogSpots(g)).toContain(18);
    expect(tryAct(g, 0, { type: 'fog', tile: 0 })).toBe('bad-spot');
    g.friendly = false;
    expect(fogSpots(g)).toContain(0);
  });
  it('goes to the sand when every tile is shielded', () => {
    const g = table();
    // Everyone has two cabins, and between them they touch every tile.
    g.homes = {};
    g.board.tiles.forEach((t) => (g.homes[t.corners[0]] = { seat: 1, town: false }));
    g.players = 4;
    const sand = g.board.tiles.findIndex((t) => t.terrain === 'sand');
    Object.assign(g, { fog: sand, phase: 'fog' });
    const many = Object.keys(g.homes);
    // Spread them over seats that each have at most two.
    many.forEach((c, i) => (g.homes[Number(c)].seat = 100 + (i >> 1)));
    expect(fogSpots(g)).toEqual([sand]);
  });
  it('steals one card and tells only the two involved which', () => {
    const g = table();
    const tile = g.fog === 4 ? 5 : 4;
    g.homes = { [g.board.tiles[tile].corners[0]]: { seat: 2, town: true }, [g.board.tiles[tile].corners[2]]: { seat: 2, town: true } };
    give(g, 2, { stone: 2 });
    g.phase = 'fog';
    act(g, 0, { type: 'fog', tile }, any);
    expect(g.seats[0].hand.stone).toBe(1);
    expect(viewOf(g, 2).log.at(-1)!.secret).toBe('stone');
    expect(viewOf(g, 0).log.at(-1)!.secret).toBe('stone');
    for (const outsider of [1, null]) expect(JSON.stringify(viewOf(g, outsider).log.at(-1))).not.toContain('stone');
  });
});

describe('longest road', () => {
  const lay = (g: Game, seat: number, edges: number[]) => edges.forEach((e) => (g.roads[e] = seat));
  it('is broken by someone else building a cabin in the middle of it', () => {
    const g = table();
    // Inland, so that there is a side road to come in from.
    const { corners, edges } = [...g.board.corners.keys()].map((c) => trail(g, 6, c))
      .find((t) => g.board.corners[t.corners[3]].edges.length === 3)!;
    lay(g, 1, edges);
    g.homes = {};
    g.longest = { seat: 1, length: 6 };
    expect(roadLength(g, 1)).toBe(6);
    // Seat 0 comes in from the side at the third corner.
    const side = g.board.corners[corners[3]].edges.find((e) => !edges.includes(e))!;
    g.roads[side] = 0;
    give(g, 0, COST.cabin);
    act(g, 0, { type: 'cabin', corner: corners[3] }, any);
    expect(roadLength(g, 1)).toBe(3);
    expect(g.longest).toBeNull();
    expect(visiblePoints(g, 1)).toBe(0);
  });
  it('stays with the holder on a tie', () => {
    const g = table();
    const one = trail(g, 6);
    lay(g, 1, one.edges);
    g.longest = { seat: 1, length: 6 };
    const far = g.board.corners.findIndex((_, c) => {
      const copy = { ...g, roads: { ...g.roads } };
      return !one.corners.includes(c) && g.board.corners[c].neighbours.every((n) => !one.corners.includes(n)) && copy !== null;
    });
    g.homes = { [far]: { seat: 0, town: false } };
    let built = 0;
    while (roadLength(g, 0) < 6 && built++ < 15) {
      const next = roadSpots(g, 0).sort((a, b) => roadLength({ ...g, roads: { ...g.roads, [b]: 0 } }, 0) - roadLength({ ...g, roads: { ...g.roads, [a]: 0 } }, 0))[0];
      give(g, 0, COST.road);
      act(g, 0, { type: 'road', edge: next }, any);
    }
    expect(roadLength(g, 0)).toBe(6);
    expect(g.longest!.seat).toBe(1);
  });
  it('counts a loop once around', () => {
    const g = table();
    lay(g, 0, g.board.tiles[9].edges);
    expect(roadLength(g, 0)).toBe(6);
  });
});

describe('trading', () => {
  const start = () => {
    const g = table();
    give(g, 0, { timber: 2 });
    give(g, 1, { clay: 1 });
    give(g, 2, { clay: 2, wool: 1 });
    act(g, 0, { type: 'offer', give: hand({ timber: 1 }), want: hand({ clay: 1 }) }, any);
    return g;
  };
  it('lets the active player choose between those who said yes', () => {
    const g = start();
    const { id } = g.offers[0];
    act(g, 1, { type: 'reply', offer: id, answer: 'yes' }, any);
    act(g, 2, { type: 'reply', offer: id, answer: 'yes' }, any);
    expect(tryAct(g, 3, { type: 'reply', offer: id, answer: 'yes' })).toBe('cannot-afford');
    expect(tryAct(g, 0, { type: 'deal', offer: id, with: 3 })).toBe('trade-gone');
    act(g, 0, { type: 'deal', offer: id, with: 2 }, any);
    expect([g.seats[0].hand.clay, g.seats[2].hand.timber, g.seats[1].hand.clay, g.offers.length]).toEqual([1, 1, 1, 0]);
  });
  it('takes a counter-offer the right way round', () => {
    const g = start();
    act(g, 2, { type: 'counter', give: hand({ clay: 1 }), want: hand({ timber: 2 }) }, any);
    const counter = g.offers.find((o) => o.from === 2)!;
    expect(tryAct(g, 1, { type: 'deal', offer: counter.id, with: 2 })).toBe('not-your-turn');
    act(g, 0, { type: 'deal', offer: counter.id, with: 2 }, any);
    expect([g.seats[0].hand, g.seats[2].hand]).toEqual([hand({ clay: 1 }), hand({ timber: 2, clay: 1, wool: 1 })]);
  });
  it('rejects gifts, swaps of the same thing, and nonsense from a browser', () => {
    const g = table();
    give(g, 0, { timber: 5 });
    expect(tryAct(g, 0, { type: 'offer', give: hand({ timber: 1 }), want: hand() })).toBe('offer-both');
    expect(tryAct(g, 0, { type: 'offer', give: hand({ timber: 2 }), want: hand({ timber: 1 }) })).toBe('offer-same');
    for (const bad of [{ timber: -3 }, { timber: 0.5 }, { timber: 'x' }, null, 7]) {
      expect(tryAct(g, 0, { type: 'offer', give: bad as never, want: hand({ clay: 1 }) })).toBe('bad-request');
    }
    expect(tryAct(g, 0, { type: '__proto__' } as never)).toBe('bad-request');
  });
  it('uses harbours with the bank', () => {
    const g = table();
    const h = g.board.harbours.find((x) => x.resource === 'wool')!;
    expect(rates(g, 0).wool).toBe(4);
    g.homes = { [g.board.edges[h.edge].corners[0]]: { seat: 0, town: false } };
    expect([rates(g, 0).wool, rates(g, 1).wool]).toEqual([2, 4]);
    give(g, 0, { wool: 2 });
    act(g, 0, { type: 'bank', give: 'wool', get: 'stone' }, any);
    expect(g.seats[0].hand).toEqual(hand({ stone: 1 }));
  });
});

describe('cards', () => {
  const holding = (card: Game['deck'][number], turn = 1) => {
    const g = table();
    g.seats[0].cards = [{ card, turn }];
    return g;
  };
  it("can't be played on the turn they were bought, and only one a turn", () => {
    const g = holding('levy', 9);
    expect(tryAct(g, 0, { type: 'play', card: 'levy', resource: 'wool' })).toBe('card-too-new');
    g.seats[0].cards = [{ card: 'levy', turn: 1 }, { card: 'lookout', turn: 1 }];
    give(g, 1, { wool: 3 });
    act(g, 0, { type: 'play', card: 'levy', resource: 'wool' }, any);
    expect(g.seats[0].hand.wool).toBe(3);
    expect(tryAct(g, 0, { type: 'play', card: 'lookout' })).toBe('one-card');
  });
  it('lets a lookout move the fog before the roll, and still roll afterwards', () => {
    const g = holding('lookout');
    g.phase = 'roll';
    act(g, 0, { type: 'play', card: 'lookout' }, any);
    act(g, 0, { type: 'fog', tile: fogSpots(g)[0] }, any);
    expect(g.phase).toBe('roll');
  });
  it('gives the watch to the first with three lookouts, and moves it only when beaten', () => {
    const g = holding('lookout');
    g.seats[0].lookouts = 2;
    g.seats[1].lookouts = 2;
    act(g, 0, { type: 'play', card: 'lookout' }, any);
    expect(g.watch).toBe(0);
    for (const [n, holder] of [[3, 0], [4, 1]]) {
      Object.assign(g, { active: 1, phase: 'main', playedCard: false });
      g.seats[1].lookouts = n - 1;
      g.seats[1].cards = [{ card: 'lookout', turn: 1 }];
      act(g, 1, { type: 'play', card: 'lookout' }, any);
      expect(g.watch).toBe(holder);
    }
  });
  it('stops free roads when there is nowhere left to build', () => {
    const g = holding('builders');
    act(g, 0, { type: 'play', card: 'builders' }, any);
    expect([g.phase, g.freeRoads]).toEqual(['main', 0]);
  });
  it('wins at once with a hidden landmark, but only on your own turn', () => {
    const g = table(5);
    Object.assign(g, { target: 3, phase: 'extra', active: 0, extra: [1] });
    g.homes = { 0: { seat: 1, town: false }, 4: { seat: 1, town: false } };
    g.deck.push('landmark');
    give(g, 1, COST.card);
    act(g, 1, { type: 'buy' }, any);
    expect(g.phase).toBe('extra');
    act(g, 1, { type: 'end' }, any);
    expect([g.phase, g.winner]).toEqual(['over', 1]);
  });
});

describe('five and six players', () => {
  it('lets everyone else build after a turn, skipping those who could not afford anything', () => {
    const g = table(6);
    give(g, 2, COST.card);
    give(g, 4, { wool: 1 });
    give(g, 5, { wool: 2 });
    act(g, 0, { type: 'end' }, any);
    expect([g.phase, g.extra]).toEqual(['extra', [2, 5]]);
    expect(tryAct(g, 2, { type: 'bank', give: 'wool', get: 'clay' })).toBe('not-now');
    act(g, 2, { type: 'buy' }, any);
    act(g, 2, { type: 'end' }, any);
    act(g, 5, { type: 'end' }, any);
    expect([g.phase, g.active]).toEqual(['roll', 1]);
  });
});

describe('what others see', () => {
  it('never holds another hand, an unplayed card or the deck', () => {
    const { game } = playOut(['medium', 'medium', 'hard'], 12, 400);
    game.seats[1].cards.push({ card: 'levy', turn: 1 });
    const seen = viewOf(game, 0) as unknown as Record<string, unknown>;
    expect(seen.deck).toBeUndefined();
    expect(seen.seats).toBeUndefined();
    expect(JSON.stringify(seen.others)).not.toMatch(/levy|timber/);
    expect(viewOf(game, null).mine).toBeNull();
  });
});

describe('whole games', () => {
  it.each([3, 4, 5, 6])('%i bots finish 25 games without breaking a rule', (players) => {
    for (let seed = 0; seed < 25; seed++) {
      const levels = Array.from({ length: players }, (_, i) => (['easy', 'medium', 'hard'] as const)[(i + seed) % 3]);
      const { game, stuck } = playOut(levels, seed * 10 + players);
      expect(stuck).toBe(false);
      expect(game.winner).not.toBeNull();
    }
  });
});
