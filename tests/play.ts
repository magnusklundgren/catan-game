import { act, total, viewOf, waitingFor, newGame, type Game } from '../src/shared/game.ts';
import { RESOURCES } from '../src/shared/board.ts';
import { botAction, botReply, type Level } from '../src/shared/bot.ts';
import { seeded } from '../src/shared/random.ts';

/** Everything that must be true at any moment of any game. */
export function audit(g: Game) {
  const stock = g.players > 4 ? 24 : 19;
  for (const r of RESOURCES) {
    const sum = g.bank[r] + g.seats.reduce((n, s) => n + s.hand[r], 0);
    if (sum !== stock) throw new Error(`${r}: ${sum} cards instead of ${stock}`);
    if (g.bank[r] < 0 || g.seats.some((s) => s.hand[r] < 0)) throw new Error(`${r} went below zero`);
  }
}

/** Plays a whole game between bots, with every rule checked along the way. */
export function playOut(levels: Level[], seed: number, limit = 6000) {
  const random = seeded(seed);
  const g = newGame({ players: levels.length }, random);
  let steps = 0;
  while (g.phase !== 'over' && steps++ < limit) {
    let moved = false;
    if (g.phase === 'main' && g.offers.length) {
      for (let s = 0; s < g.players; s++) {
        const reply = s === g.active ? null : botReply(viewOf(g, s), levels[s], random);
        if (reply) act(g, s, reply, random);
      }
    }
    for (const s of waitingFor(g).slice(0, 1)) {
      act(g, s, botAction(viewOf(g, s), levels[s], random), random);
      moved = true;
    }
    if (!moved) throw new Error(`Nobody to move in ${g.phase}`);
    audit(g);
  }
  return { game: g, steps, stuck: g.phase !== 'over', cards: g.seats.map((s) => total(s.hand)) };
}
