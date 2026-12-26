import { createHash, randomInt, randomUUID } from 'node:crypto';
import { botAction, botReply, forcedAction, LEVELS, type Level } from '../shared/bot.ts';
import { act, must, newGame, Reject, viewOf, waitingFor, type Action, type Game } from '../shared/game.ts';
import {
  MAX_NAME, MAX_SEATS, MIN_SEATS, PACE, TARGETS, type Command, type RoomView, type Settings,
} from '../shared/protocol.ts';
import type { Random } from '../shared/random.ts';

/** Dice nobody can predict. */
export const secureRandom: Random = () => randomInt(2 ** 32) / 2 ** 32;
const hash = (token: string) => createHash('sha256').update(token).digest('base64url');

const MAX_MEMBERS = 30;
const LOG_SENT = 60;
/** How long everyone must be gone before the game pauses itself. */
export const ALONE_MS = 8_000;
/** People get this long to answer a bot's offer. */
const OFFER_MS = 14_000;
const GRACE_MS = 15_000;

interface Member { id: string; name: string; token: string }
interface SavedSeat {
  name: string;
  colour: number;
  bot: Level | null;
  holder: string | null;
  owner: string | null;
}
export interface RoomState {
  version: 1;
  code: string;
  stage: 'lobby' | 'playing';
  host: string | null;
  members: Member[];
  seats: SavedSeat[];
  settings: Settings;
  game: Game | null;
  pause: { by: string | null; since: number; ready: number[] } | null;
  /** `key` says what the clock is for. `turnLeft` is kept while others pay after a 7. */
  clock: { key: string; endsAt: number | null; leftMs: number; totalMs: number; turnLeft: number | null } | null;
}

const BOT_NAMES = ['Alma', 'Bjørn', 'Freja', 'Gorm', 'Liv', 'Odd', 'Runa', 'Sten', 'Tove', 'Ulf'];

export function freshRoom(code: string): RoomState {
  return {
    version: 1, code, stage: 'lobby', host: null, members: [], seats: [],
    settings: { pace: 'off', friendly: true, target: 10 }, game: null, pause: null, clock: null,
  };
}

export interface RoomOptions {
  save: (state: RoomState) => void;
  random?: Random;
  log?: (message: string, error?: unknown) => void;
  /** Milliseconds a bot thinks. Tests make this short. */
  think?: () => number;
}

/**
 * One table with its people, seats, pause and clock. It knows nothing about
 * sockets. Every change is made on a copy and saved before anyone sees it, so a
 * rejected move or a bug leaves the game as it was, and a restart loses nothing.
 */
export class Room {
  private state: RoomState;
  private readonly options: RoomOptions;
  private readonly random: Random;
  private readonly online = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private clockTimer: ReturnType<typeof setTimeout> | undefined;
  private botTimer: ReturnType<typeof setTimeout> | undefined;
  private aloneTimer: ReturnType<typeof setTimeout> | undefined;
  private offerSeen = { id: 0, at: 0 };

  constructor(state: RoomState, options: RoomOptions) {
    this.state = structuredClone(state);
    this.options = options;
    this.random = options.random ?? secureRandom;
    // After a restart, people need a moment to reconnect before time runs out.
    const { clock } = this.state;
    if (clock?.endsAt) clock.endsAt = Math.max(clock.endsAt, Date.now() + GRACE_MS);
    this.schedule();
    this.watchPresence();
  }

  get code(): string { return this.state.code; }
  get idle(): boolean { return this.online.size === 0 && !this.aloneTimer; }
  snapshot(): RoomState { return structuredClone(this.state); }
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  close() {
    for (const t of [this.clockTimer, this.botTimer, this.aloneTimer]) clearTimeout(t);
    this.listeners.clear();
  }

  /* -------------------------------------------------------------- presence */

  connect(token: string) {
    const key = hash(token);
    this.online.set(key, (this.online.get(key) ?? 0) + 1);
    this.watchPresence();
    this.notify();
  }
  disconnect(token: string) {
    const key = hash(token);
    const left = (this.online.get(key) ?? 1) - 1;
    if (left > 0) this.online.set(key, left);
    else this.online.delete(key);
    this.watchPresence();
    this.notify();
  }
  private isOnline(member: string | null): boolean {
    const m = this.state.members.find((x) => x.id === member);
    return !!m && this.online.has(m.token);
  }
  /** Bots don't play on alone: with nobody at the table, the game pauses itself. */
  private watchPresence() {
    const held = this.state.seats.filter((s) => s.holder);
    // If only bots are seated, someone watching is company enough.
    const someone = held.length ? held.some((s) => this.isOnline(s.holder)) : this.online.size > 0;
    if (someone || !this.live(this.state)) {
      clearTimeout(this.aloneTimer);
      this.aloneTimer = undefined;
    } else this.aloneTimer ??= setTimeout(() => {
      this.aloneTimer = undefined;
      if (this.live(this.state)) this.change((s) => this.pause(s, null));
    }, ALONE_MS);
  }

  /* -------------------------------------------------------------- commands */

  /** Returns null, or a code saying why it was refused. */
  command(token: string, c: Command): string | null {
    return this.change((s) => {
      const me = s.members.find((m) => m.token === hash(token));
      if (c.type === 'join') return this.join(s, me, hash(token), c.name);
      must(me, 'join-first');
      const seat = s.seats.findIndex((x) => x.holder === me.id);
      const host = () => must(s.host === me.id, 'host-only');
      const lobby = () => must(s.stage === 'lobby', 'not-now');
      const seatAt = (i: unknown) => {
        must(Number.isInteger(i) && s.seats[i as number], 'bad-request');
        return s.seats[i as number];
      };
      const level = (l: unknown) => must(LEVELS.includes(l as Level), 'bad-request');

      switch (c.type) {
        case 'sit':
          lobby();
          must(seat < 0, 'not-now');
          must(s.seats.length < MAX_SEATS, 'full');
          this.seat(s, me);
          break;
        case 'stand':
          lobby();
          s.seats = s.seats.filter((x) => x.holder !== me.id);
          break;
        case 'colour':
          must(seat >= 0 && Number.isInteger(c.colour) && c.colour >= 0 && c.colour < 6, 'bad-request');
          lobby();
          must(s.seats.every((x, i) => i === seat || x.colour !== c.colour), 'colour-taken');
          s.seats[seat].colour = c.colour;
          break;
        case 'add-bot': {
          host();
          lobby();
          level(c.level);
          must(s.seats.length < MAX_SEATS, 'full');
          const free = BOT_NAMES.filter((n) => s.seats.every((x) => x.name !== n));
          s.seats.push({ name: free[Math.floor(this.random() * free.length)], colour: this.freeColour(s), bot: c.level, holder: null, owner: null });
          break;
        }
        case 'bot-level':
          host();
          level(c.level);
          must(seatAt(c.seat).bot, 'bad-request');
          s.seats[c.seat].bot = c.level;
          break;
        case 'remove-seat':
          host();
          lobby();
          seatAt(c.seat);
          s.seats.splice(c.seat, 1);
          break;
        case 'settings': {
          host();
          must(c.settings && typeof c.settings === 'object', 'bad-request');
          const { pace, friendly, target } = c.settings;
          if (pace !== undefined) {
            must(Object.hasOwn(PACE, pace), 'bad-request');
            s.settings.pace = pace;
            if (s.clock) s.clock = null;
          }
          if (friendly !== undefined || target !== undefined) lobby();
          if (friendly !== undefined) {
            must(typeof friendly === 'boolean', 'bad-request');
            s.settings.friendly = friendly;
          }
          if (target !== undefined) {
            must(TARGETS.includes(target as never), 'bad-request');
            s.settings.target = target;
          }
          break;
        }
        case 'start':
          host();
          lobby();
          must(s.seats.length >= MIN_SEATS, 'too-few');
          s.game = newGame({ players: s.seats.length, target: s.settings.target, friendly: s.settings.friendly }, this.random);
          s.stage = 'playing';
          s.pause = null;
          s.clock = null;
          break;
        case 'act':
          must(s.game && s.stage === 'playing', 'not-now');
          must(seat >= 0, 'no-seat');
          must(!s.pause, 'paused');
          must(c.action && typeof c.action === 'object', 'bad-request');
          act(s.game, seat, c.action, this.random);
          break;
        case 'pause':
          must(this.live(s), 'not-now');
          must(seat >= 0, 'no-seat');
          this.pause(s, me.name);
          break;
        case 'ready': {
          must(s.pause, 'not-now');
          must(seat >= 0, 'no-seat');
          if (!s.pause.ready.includes(seat)) s.pause.ready.push(seat);
          this.recheck(s);
          break;
        }
        case 'resume':
          host();
          must(s.pause, 'not-now');
          this.resume(s);
          break;
        case 'give-bot':
          host();
          must(s.stage === 'playing', 'not-now');
          level(c.level);
          Object.assign(seatAt(c.seat), { bot: c.level, holder: null });
          this.recheck(s);
          break;
        case 'give-seat': {
          host();
          must(s.stage === 'playing', 'not-now');
          const to = s.members.find((m) => m.id === c.member);
          must(to && !s.seats.some((x) => x.holder === to.id), 'bad-request');
          const target = seatAt(c.seat);
          Object.assign(target, { bot: null, holder: to.id, owner: target.owner ?? to.id });
          if (s.pause) s.pause.ready = s.pause.ready.filter((i) => i !== c.seat);
          break;
        }
        case 'reclaim': {
          const mine = s.seats.findIndex((x) => x.owner === me.id && x.holder !== me.id);
          must(mine >= 0 && seat < 0, 'bad-request');
          Object.assign(s.seats[mine], { bot: null, holder: me.id });
          if (s.pause) s.pause.ready = s.pause.ready.filter((i) => i !== mine);
          break;
        }
        case 'become-host':
          must(!this.isOnline(s.host), 'host-here');
          s.host = me.id;
          break;
        case 'lobby': {
          host();
          must(s.stage === 'playing', 'not-now');
          Object.assign(s, { stage: 'lobby', game: null, pause: null, clock: null });
          // Everyone gets their own seat back for the next game.
          const taken = new Set<string>();
          for (const x of s.seats) {
            // A bot keeps its seat, and also takes any second seat a person was given along the way.
            if (!x.owner || taken.has(x.owner)) Object.assign(x, { bot: x.bot ?? 'medium', holder: null, owner: null });
            else {
              Object.assign(x, { bot: null, holder: x.owner });
              taken.add(x.owner);
            }
          }
          break;
        }
        default:
          throw new Reject('bad-request');
      }
    });
  }

  private join(s: RoomState, me: Member | undefined, token: string, raw: unknown) {
    const name = typeof raw === 'string' ? raw.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
    must(/[\p{L}\p{N}]/u.test(name) && [...name].length <= MAX_NAME, 'bad-name');
    const same = (a: string) => a.toLocaleLowerCase('da') === name.toLocaleLowerCase('da');
    must(!s.members.some((m) => m !== me && same(m.name)) && !s.seats.some((x) => x.bot && !x.owner && same(x.name)), 'name-taken');
    if (me) {
      me.name = name;
      for (const x of s.seats) if (x.owner === me.id) x.name = name;
      return;
    }
    must(s.members.length < MAX_MEMBERS, 'full');
    const member = { id: randomUUID(), name, token };
    s.members.push(member);
    s.host ??= member.id;
    if (s.stage === 'lobby' && s.seats.length < MAX_SEATS) this.seat(s, member);
  }
  private seat(s: RoomState, m: Member) {
    s.seats.push({ name: m.name, colour: this.freeColour(s), bot: null, holder: m.id, owner: m.id });
  }
  private freeColour(s: RoomState): number {
    return [0, 1, 2, 3, 4, 5].find((c) => s.seats.every((x) => x.colour !== c))!;
  }

  /* ----------------------------------------------------------------- pause */

  private live(s: RoomState): boolean {
    return s.stage === 'playing' && !s.pause && s.game?.phase !== 'over';
  }
  private pause(s: RoomState, by: string | null) {
    s.pause = { by, since: Date.now(), ready: [] };
    if (s.clock?.endsAt) Object.assign(s.clock, { leftMs: Math.max(0, s.clock.endsAt - Date.now()), endsAt: null });
  }
  private resume(s: RoomState) {
    s.pause = null;
    // Nobody should come back to a clock with two seconds on it.
    if (s.clock) s.clock.endsAt = Date.now() + (s.clock.leftMs = Math.max(s.clock.leftMs, Math.min(s.clock.totalMs, 15_000)));
  }
  /** Goes on once everyone is ready. The last one missing may just have been replaced by a bot. */
  private recheck(s: RoomState) {
    if (s.pause && s.pause.ready.length && s.seats.every((x, i) => x.bot || s.pause!.ready.includes(i))) this.resume(s);
  }

  /* ----------------------------------------------------------------- clock */

  private clockKey(g: Game): string {
    if (g.phase === 'over') return 'over';
    if (g.phase.startsWith('setup')) return `setup ${Object.keys(g.homes).length} ${g.phase}`;
    if (g.phase === 'discard') return `discard ${g.turn}`;
    if (g.phase === 'extra') return `extra ${g.turn} ${g.extra[0]}`;
    return `turn ${g.turn}`;
  }
  private wind(s: RoomState) {
    const full = PACE[s.settings.pace] * 1000;
    const g = s.game;
    if (!full || !g || g.phase === 'over') {
      s.clock = null;
      return;
    }
    const key = this.clockKey(g);
    if (s.clock?.key === key) return;
    const left = s.clock?.endsAt ? s.clock.endsAt - Date.now() : s.clock?.leftMs ?? null;
    const share = key.startsWith('turn') ? 1 : key.startsWith('setup') ? 0.6 : 0.35;
    let totalMs = Math.max(15_000, full * share);
    let turnLeft: number | null = null;
    if (key.startsWith('discard')) turnLeft = left;
    // Back from others paying after a 7: go on with what was left of the turn.
    else if (s.clock?.key.startsWith('discard') && s.clock.turnLeft) totalMs = Math.max(20_000, s.clock.turnLeft);
    s.clock = { key, totalMs, leftMs: totalMs, endsAt: s.pause ? null : Date.now() + totalMs, turnLeft };
  }
  private expire() {
    this.change((s) => {
      const g = s.game;
      if (!g || !this.live(s) || !s.clock) return;
      const { key } = s.clock;
      for (let i = 0; i < 60 && g.phase as string !== 'over' && this.clockKey(g) === key; i++) {
        const seat = waitingFor(g)[0];
        act(g, seat, forcedAction(viewOf(g, seat), this.random), this.random);
      }
      s.clock = this.clockKey(g) === key ? null : s.clock;
    });
  }

  /* ------------------------------------------------------------------ bots */

  /** What a bot should do next, and how soon. */
  private nextBot(): { seat: number; delay: number; run: (g: Game) => Action | null } | null {
    const { game: g, seats } = this.state;
    if (!g || !this.live(this.state)) return null;
    const think = this.options.think ?? (() => 700 + this.random() * 800);
    const offer = g.phase === 'main' ? g.offers.find((o) => o.to === null) : undefined;
    if (offer) {
      const asked = seats.findIndex((x, i) => x.bot && i !== offer.from && !offer.replies[i]);
      if (asked >= 0) return { seat: asked, delay: think(), run: (now) => botReply(viewOf(now, asked), seats[asked].bot!, this.random) };
    }
    const seat = waitingFor(g).find((i) => seats[i].bot);
    if (seat === undefined) return null;
    let delay = think();
    if (offer && offer.from === seat) {
      if (this.offerSeen.id !== offer.id) this.offerSeen = { id: offer.id, at: Date.now() };
      const open = seats.some((x, i) => i !== seat && !x.bot && this.isOnline(x.holder) && !offer.replies[i]);
      if (open) delay = Math.max(delay, this.offerSeen.at + OFFER_MS - Date.now());
    }
    return { seat, delay, run: (now) => botAction(viewOf(now, seat), seats[seat].bot!, this.random) };
  }

  private schedule() {
    clearTimeout(this.clockTimer);
    clearTimeout(this.botTimer);
    const endsAt = this.state.clock?.endsAt;
    if (endsAt && this.live(this.state)) this.clockTimer = setTimeout(() => this.expire(), Math.max(0, endsAt - Date.now()) + 50);
    const next = this.nextBot();
    if (!next) return;
    this.botTimer = setTimeout(() => {
      const failed = this.change((s) => {
        const action = next.run(s.game!);
        if (action) act(s.game!, next.seat, action, this.random);
      });
      if (!failed) return;
      // A bot must never hold up the table, so fall back to the plainest legal move.
      this.options.log?.(`Bot move failed in ${this.code}: ${failed}`);
      this.change((s) => {
        const g = s.game!;
        const offer = g.offers.find((o) => o.to === null);
        if (offer && next.seat !== offer.from) act(g, next.seat, { type: 'reply', offer: offer.id, answer: 'no' }, this.random);
        else act(g, next.seat, forcedAction(viewOf(g, next.seat), this.random), this.random);
      });
    }, next.delay);
  }

  /* --------------------------------------------------------------- changes */

  private change(edit: (draft: RoomState) => void): string | null {
    const draft = structuredClone(this.state);
    try {
      edit(draft);
      this.wind(draft);
    } catch (error) {
      if (error instanceof Reject) return error.message;
      this.options.log?.(`Bug in room ${this.code}: the action was undone.`, error);
      return 'bug';
    }
    this.state = draft;
    try {
      this.options.save(draft);
    } catch (error) {
      this.options.log?.(`Could not save room ${this.code}.`, error);
    }
    this.schedule();
    this.watchPresence();
    this.notify();
    return null;
  }
  private notify() {
    for (const listener of this.listeners) listener();
  }

  view(token: string): RoomView {
    const s = this.state;
    const me = s.members.find((m) => m.token === hash(token));
    const seatOf = (id: string) => {
      const i = s.seats.findIndex((x) => x.holder === id);
      return i < 0 ? null : i;
    };
    const name = (id: string | null) => s.members.find((m) => m.id === id)?.name ?? null;
    const seat = me ? seatOf(me.id) : null;
    const lost = me && seat === null ? s.seats.findIndex((x) => x.owner === me.id) : -1;
    const game = s.game ? viewOf(s.game, seat) : null;
    if (game) game.log = game.log.slice(-LOG_SENT);
    return {
      code: s.code, now: Date.now(), stage: s.stage,
      me: me ? { id: me.id, name: me.name, host: s.host === me.id, seat, reclaim: s.stage === 'playing' && lost >= 0 ? lost : null } : null,
      members: s.members.map((m) => ({ id: m.id, name: m.name, online: this.online.has(m.token), host: s.host === m.id, seat: seatOf(m.id) })),
      seats: s.seats.map((x) => ({
        name: x.name, colour: x.colour, bot: x.bot, holder: name(x.holder), owner: name(x.owner),
        online: !!x.bot || this.isOnline(x.holder),
      })),
      settings: s.settings, pause: s.pause,
      clock: s.clock && { endsAt: s.clock.endsAt, leftMs: s.clock.leftMs, totalMs: s.clock.totalMs },
      game,
    };
  }
}
