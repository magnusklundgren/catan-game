// Lets the bot levels play each other. Usage: node scripts/duel.ts [games] [seed]
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Level } from '../src/shared/bot.ts';
import { playOut } from '../tests/play.ts';

const games = Number(process.argv[2] ?? 400);
const start = Number(process.argv[3] ?? 1);
const tables: Level[][] = [
  ['easy', 'medium', 'medium', 'easy'], ['medium', 'hard', 'hard', 'medium'], ['easy', 'hard', 'hard', 'easy'],
  ['easy', 'medium', 'hard', 'easy', 'medium', 'hard'],
];
if (process.send) {
  const levels = tables[start];
  const wins: Record<string, number> = {};
  const turns: number[] = [];
  let stuck = 0;
  for (let i = 0; i < games; i++) {
    // Move everyone one seat along each game, so no level has a better chair.
    const order = levels.map((_, s) => levels[(s + i) % levels.length]);
    const { game, stuck: s } = playOut(order, Number(process.argv[4]) * 100000 + i);
    if (s) stuck++;
    else wins[order[game.winner!]] = (wins[order[game.winner!]] ?? 0) + 1;
    turns.push(game.turn);
  }
  turns.sort((a, b) => a - b);
  process.send({ levels, wins, stuck, median: turns[turns.length >> 1], longest: turns.at(-1) });
} else {
  await Promise.all(tables.map((_, t) => new Promise<void>((done) => {
    const child = fork(fileURLToPath(import.meta.url), [String(games), String(t), String(start)]);
    child.on('message', (m) => console.log(JSON.stringify(m)));
    child.on('exit', () => done());
  })));
}
