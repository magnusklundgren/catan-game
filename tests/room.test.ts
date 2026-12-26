import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALONE_MS, freshRoom, Room, type RoomState } from '../src/server/room.ts';
import { cabinSpots, hand, roadSpots, waitingFor } from '../src/shared/game.ts';
import type { Command } from '../src/shared/protocol.ts';
import { seeded } from '../src/shared/random.ts';

const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((x) => x.repeat(24));
beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

let saved: RoomState;
const open = (state = freshRoom('abcdefgh')) => new Room(state, { save: (s) => (saved = s), random: seeded(4), think: () => 10 });
const ok = (r: Room, who: string, c: Command) => expect(r.command(who, c)).toBeNull();
/** Three people at a table, in the main part of the first player's turn. */
function playing(settings = {}) {
  const r = open();
  for (const [t, name] of [[A, 'Anna'], [B, 'Bo'], [C, 'Carl']]) {
    r.connect(t);
    ok(r, t, { type: 'join', name });
  }
  ok(r, A, { type: 'settings', settings });
  ok(r, A, { type: 'start' });
  return r;
}
const tokenOf = (seat: number) => [A, B, C][seat];
function settle(r: Room) {
  for (;;) {
    const g = r.snapshot().game!;
    if (!g.phase.startsWith('setup')) return g;
    const s = g.active;
    ok(r, tokenOf(s), { type: 'act', action: g.phase === 'setup-cabin'
      ? { type: 'cabin', corner: cabinSpots(g, s, true)[0] } : { type: 'road', edge: roadSpots(g, s, g.setupCorner)[0] } });
  }
}
/** Puts the room in an exact situation, by way of a restart. */
function stage(r: Room, edit: (s: RoomState) => void, tokens = [A, B, C]) {
  const s = r.snapshot();
  edit(s);
  r.close();
  const next = open(s);
  for (const t of tokens) next.connect(t);
  return next;
}

describe('lobby', () => {
  it('seats people, keeps names apart, and lets only the host decide', () => {
    const r = open();
    ok(r, A, { type: 'join', name: '  Anna  ' });
    expect(r.command(B, { type: 'join', name: 'anna' })).toBe('name-taken');
    expect(r.command(B, { type: 'join', name: '   ' })).toBe('bad-name');
    ok(r, B, { type: 'join', name: 'Bo' });
    expect(r.command(B, { type: 'add-bot', level: 'hard' })).toBe('host-only');
    expect(r.command(A, { type: 'start' })).toBe('too-few');
    ok(r, A, { type: 'add-bot', level: 'hard' });
    expect(r.command(B, { type: 'colour', colour: r.view(A).seats[0].colour })).toBe('colour-taken');
    ok(r, B, { type: 'colour', colour: 5 });
    ok(r, A, { type: 'start' });
    expect(r.view(B).game!.me).toBe(1);
  });
  it('refuses nonsense and leaves the room as it was', () => {
    const r = open();
    ok(r, A, { type: 'join', name: 'Anna' });
    const before = r.snapshot();
    for (const c of [{ type: 'x' }, { type: 'colour', colour: 'red' }, { type: 'settings', settings: { pace: 'constructor' } },
      { type: 'settings' }, { type: 'bot-level', seat: 9, level: 'hard' }, { type: 'act', action: null }, { type: 'remove-seat', seat: '0' }]) {
      expect(r.command(A, c as never)).toMatch(/bad-request|not-now/);
    }
    expect(r.snapshot()).toEqual(before);
  });
});

describe('pause', () => {
  it('can be called by anyone, stops everything, and ends when all are ready', () => {
    const r = playing({ pace: 'fast' });
    const left = r.view(A).clock!.endsAt! - Date.now();
    vi.advanceTimersByTime(5000);
    ok(r, C, { type: 'pause' });
    const g = r.snapshot().game!;
    expect(r.command(tokenOf(g.active), { type: 'act', action: { type: 'cabin', corner: 0 } })).toBe('paused');
    vi.advanceTimersByTime(7 * 24 * 3600_000);
    expect(r.snapshot().game).toEqual(g);
    ok(r, A, { type: 'ready' });
    ok(r, B, { type: 'ready' });
    expect(r.view(A).pause!.ready).toEqual([0, 1]);
    ok(r, C, { type: 'ready' });
    expect(r.view(A).pause).toBeNull();
    expect(r.view(A).clock!.endsAt! - Date.now()).toBe(left - 5000);
  });
  it('can be ended by the host alone, but not by others', () => {
    const r = playing();
    ok(r, B, { type: 'pause' });
    expect(r.command(B, { type: 'resume' })).toBe('host-only');
    ok(r, A, { type: 'resume' });
    expect(r.view(A).pause).toBeNull();
  });
  it('survives a restart in the middle of a trade, with the same offers on the table', () => {
    let r = playing();
    settle(r);
    r = stage(r, (s) => {
      const g = s.game!;
      Object.assign(g, { phase: 'main', active: 0 });
      g.seats[0].hand = hand({ timber: 2 });
      g.seats[1].hand = hand({ clay: 2 });
    });
    ok(r, A, { type: 'act', action: { type: 'offer', give: hand({ timber: 1 }), want: hand({ clay: 1 }) } });
    ok(r, B, { type: 'act', action: { type: 'counter', give: hand({ clay: 1 }), want: hand({ timber: 2 }) } });
    ok(r, C, { type: 'pause' });
    const before = r.view(A).game;
    r.close();
    const again = open(JSON.parse(JSON.stringify(saved)));
    for (const t of [A, B, C]) again.connect(t);
    expect(again.view(A).game).toEqual(before);
    for (const t of [A, B, C]) ok(again, t, { type: 'ready' });
    const counter = again.view(A).game!.offers.find((o) => o.from === 1)!;
    ok(again, A, { type: 'act', action: { type: 'deal', offer: counter.id, with: 1 } });
    expect(again.view(A).game!.mine!.hand.clay).toBe(1);
  });
  it('lets bots play on while someone only watches, and stops when they leave', () => {
    const r = open();
    ok(r, A, { type: 'join', name: 'Anna' });
    r.connect(A);
    ok(r, A, { type: 'stand' });
    for (let i = 0; i < 3; i++) ok(r, A, { type: 'add-bot', level: 'easy' });
    ok(r, A, { type: 'start' });
    vi.advanceTimersByTime(ALONE_MS * 2);
    expect(r.snapshot().pause).toBeNull();
    expect(r.snapshot().game!.turn).toBeGreaterThan(0);
    r.disconnect(A);
    vi.advanceTimersByTime(ALONE_MS + 10);
    expect(r.snapshot().pause === null && r.snapshot().game!.phase !== 'over').toBe(false);
  });
  it('happens by itself when everyone has left, but not on a quick reload', () => {
    const r = playing();
    for (const t of [A, B, C]) r.disconnect(t);
    vi.advanceTimersByTime(ALONE_MS - 1000);
    r.connect(A);
    vi.advanceTimersByTime(60_000);
    expect(r.view(A).pause).toBeNull();
    r.disconnect(A);
    vi.advanceTimersByTime(ALONE_MS + 10);
    expect(r.view(A).pause).toMatchObject({ by: null });
  });
});

describe('the clock', () => {
  it('plays the needed moves and ends the turn when time is up', () => {
    const r = playing({ pace: 'fast' });
    const g = settle(r);
    vi.advanceTimersByTime(45_100);
    const after = r.snapshot().game!;
    expect(after.rolls.reduce((a, b) => a + b)).toBe(1);
    expect(after.turn).toBeGreaterThanOrEqual(after.phase === 'discard' ? g.turn : g.turn + 1);
  });
  it('gives people time to pay after a 7, then goes on with the turn', () => {
    let r = playing({ pace: 'normal' });
    settle(r);
    r = stage(r, (s) => {
      Object.assign(s.game!, { phase: 'discard', owed: [0, 4, 0] });
      s.game!.seats[1].hand = hand({ timber: 8 });
      s.clock = { ...s.clock!, endsAt: Date.now() + 50_000 };
    });
    ok(r, A, { type: 'settings', settings: {} });
    expect(r.view(A).clock!.totalMs).toBeCloseTo(31_500, -2);
    vi.advanceTimersByTime(31_700);
    const g = r.snapshot().game!;
    expect(g.seats[1].hand.timber).toBe(4);
    expect(g.phase).toBe('fog');
    expect(r.view(A).clock!.endsAt! - Date.now()).toBeGreaterThan(19_000);
  });
  it('can run a whole game with nobody touching anything', () => {
    const r = playing({ pace: 'fast', target: 8 });
    vi.advanceTimersByTime(45_000 * 30);
    expect(r.snapshot().game!.turn).toBeGreaterThan(15);
  });
});

describe('seats', () => {
  it('can go to a bot, to a spectator, and back to the owner', () => {
    const r = playing();
    settle(r);
    ok(r, D, { type: 'join', name: 'Dorte' });
    expect(r.view(D).me!.seat).toBeNull();
    expect(r.view(D).game!.mine).toBeNull();
    expect(r.command(D, { type: 'act', action: { type: 'roll' } })).toBe('no-seat');
    expect(r.command(B, { type: 'give-bot', seat: 2, level: 'hard' })).toBe('host-only');
    ok(r, A, { type: 'give-bot', seat: 2, level: 'hard' });
    expect(r.view(C).me).toMatchObject({ seat: null, reclaim: 2 });
    expect(r.view(C).game!.mine).toBeNull();
    const dorte = r.view(A).members.find((m) => m.name === 'Dorte')!;
    ok(r, A, { type: 'give-seat', seat: 2, member: dorte.id });
    expect(r.view(D).game!.mine).not.toBeNull();
    ok(r, C, { type: 'reclaim' });
    expect([r.view(C).me!.seat, r.view(D).me!.seat]).toEqual([2, null]);
  });
  it('ends a pause that was only waiting for someone a bot replaces', () => {
    const r = playing();
    ok(r, A, { type: 'pause' });
    ok(r, A, { type: 'ready' });
    ok(r, B, { type: 'ready' });
    ok(r, A, { type: 'give-bot', seat: 2, level: 'easy' });
    expect(r.view(A).pause).toBeNull();
  });
  it('gives nobody two seats in the next game, even if they played two in this one', () => {
    const r = open();
    for (const [t, name] of [[A, 'Anna'], [B, 'Bo']]) {
      r.connect(t);
      ok(r, t, { type: 'join', name });
    }
    ok(r, A, { type: 'add-bot', level: 'easy' });
    ok(r, A, { type: 'start' });
    ok(r, A, { type: 'give-bot', seat: 1, level: 'easy' });
    ok(r, A, { type: 'give-seat', seat: 2, member: r.view(B).me!.id });
    ok(r, A, { type: 'lobby' });
    expect(r.view(A).seats.map((s) => s.holder)).toEqual(['Anna', 'Bo', null]);
    expect(r.view(A).seats[2].bot).not.toBeNull();
  });
  it('lets someone else take over as host only when the host is gone', () => {
    const r = playing();
    expect(r.command(B, { type: 'become-host' })).toBe('host-here');
    r.disconnect(A);
    ok(r, B, { type: 'become-host' });
    expect(r.view(B).me!.host).toBe(true);
  });
});

describe('bots at the table', () => {
  it('play a whole game with a person who only ends turns, and wait for answers to offers', () => {
    const r = open();
    r.connect(A);
    ok(r, A, { type: 'join', name: 'Anna' });
    for (const level of ['easy', 'medium', 'hard'] as const) ok(r, A, { type: 'add-bot', level });
    ok(r, A, { type: 'settings', settings: { pace: 'fast', target: 8 } });
    ok(r, A, { type: 'start' });
    let longest = 0;
    for (let i = 0; i < 4000 && r.snapshot().game!.phase !== 'over'; i++) {
      const g = r.snapshot().game!;
      const offer = g.offers.find((o) => o.to === null);
      if (offer && offer.from !== 0) longest = Math.max(longest, offer.id);
      vi.advanceTimersByTime(waitingFor(g).includes(0) ? 46_000 : 500);
    }
    const g = r.snapshot().game!;
    expect(g.phase).toBe('over');
    expect(longest).toBeGreaterThan(0);
  });
});

describe('secrets', () => {
  it('keeps hands, tokens and the deck out of every view', () => {
    const r = playing();
    settle(r);
    const seen = JSON.stringify(r.view(B));
    for (const t of [A, B, C, saved.members[0].token, saved.members[1].token]) expect(seen).not.toContain(t);
    expect(seen).not.toContain('"deck"');
    expect(seen).not.toContain('"seats":[{"hand"');
  });
});
