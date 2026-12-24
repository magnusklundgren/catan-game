// What travels between browser and server.
import type { Level } from './bot.ts';
import type { Action, View } from './game.ts';

/** Seconds for a whole turn. Building between turns and paying after a 7 get a share of it. */
export const PACE = { off: 0, relaxed: 180, normal: 90, fast: 45 } as const;
export type Pace = keyof typeof PACE;
export interface Settings { pace: Pace; friendly: boolean; target: number }
export const TARGETS = [8, 10, 12] as const;
export const MIN_SEATS = 3;
export const MAX_SEATS = 6;
export const MAX_NAME = 18;

export type Command =
  | { type: 'join'; name: string }
  | { type: 'sit' } | { type: 'stand' }
  | { type: 'colour'; colour: number }
  | { type: 'add-bot'; level: Level }
  | { type: 'bot-level'; seat: number; level: Level }
  | { type: 'remove-seat'; seat: number }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'start' }
  | { type: 'act'; action: Action }
  | { type: 'pause' } | { type: 'ready' } | { type: 'resume' }
  | { type: 'give-bot'; seat: number; level: Level }
  | { type: 'give-seat'; seat: number; member: string }
  | { type: 'reclaim' }
  | { type: 'become-host' }
  | { type: 'lobby' };

export interface SeatInfo {
  name: string;
  colour: number;
  /** Set while a computer plays. */
  bot: Level | null;
  /** The person playing now, and the person it belongs to if that is someone else. */
  holder: string | null;
  owner: string | null;
  online: boolean;
}
export interface RoomView {
  code: string;
  now: number;
  stage: 'lobby' | 'playing';
  me: { id: string; name: string; host: boolean; seat: number | null; reclaim: number | null } | null;
  members: Array<{ id: string; name: string; online: boolean; host: boolean; seat: number | null }>;
  seats: SeatInfo[];
  settings: Settings;
  /** `by` is null when the game paused itself because everyone had left. */
  pause: { by: string | null; since: number; ready: number[] } | null;
  clock: { endsAt: number | null; leftMs: number; totalMs: number } | null;
  game: View | null;
}
export type FromClient =
  | { t: 'hello'; code: string; token: string }
  | { t: 'do'; id: number; command: Command };
export type FromServer =
  /** The board is left out when this connection already has it. */
  | { t: 'room'; room: RoomView }
  | { t: 'done'; id: number; error: string | null }
  | { t: 'gone' };
