import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createServer } from '../src/server/server.ts';
import type { Command, FromServer, RoomView } from '../src/shared/protocol.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheepville-'));
fs.writeFileSync(path.join(dir, 'index.html'), '<p>Sheepville</p>');
let app: Awaited<ReturnType<typeof createServer>>;
let port: number;
const boot = async () => {
  app = await createServer({ dataDir: dir, distDir: dir, room: { think: () => 5 }, log: () => {} });
  port = await app.listen(0, '127.0.0.1');
};
beforeAll(boot);
afterAll(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true });
});

class Client {
  room: RoomView | null = null;
  gone = false;
  boards = 0;
  private ws: WebSocket;
  private id = 0;
  private waiting = new Map<number, (e: string | null) => void>();
  constructor(code: string, token: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.ws.on('error', () => {});
    this.ws.on('open', () => this.ws.send(JSON.stringify({ t: 'hello', code, token })));
    this.ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as FromServer;
      if (m.t === 'room') {
        this.room = m.room;
        if (m.room.game?.board) this.boards++;
      } else if (m.t === 'done') this.waiting.get(m.id)?.(m.error);
      else this.gone = true;
    });
  }
  do(command: Command) {
    return new Promise<string | null>((resolve) => {
      this.waiting.set(++this.id, resolve);
      this.ws.send(JSON.stringify({ t: 'do', id: this.id, command }));
    });
  }
  close() { this.ws.close(); }
}
const until = async (test: () => unknown) => {
  for (let i = 0; i < 400 && !test(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(test()).toBeTruthy();
};
const create = async () => ((await (await fetch(`http://127.0.0.1:${port}/api/rooms`, { method: 'POST', headers: { 'x-sheepville': '1' } })).json()) as { code: string }).code;

it('opens a room, plays, restarts and carries on in the same seat', async () => {
  const code = await create();
  const token = 'x'.repeat(30);
  let c = new Client(code, token);
  await until(() => c.room);
  expect(await c.do({ type: 'join', name: 'Anna' })).toBeNull();
  for (let i = 0; i < 2; i++) await c.do({ type: 'add-bot', level: 'easy' });
  expect(await c.do({ type: 'start' })).toBeNull();
  await until(() => c.room?.game?.active === 0 && c.room.game.phase === 'setup-cabin');
  expect(c.boards).toBe(1);
  expect(await c.do({ type: 'pause' })).toBeNull();
  const { homes, look } = c.room!.game!;
  await app.close();
  await boot();
  c = new Client(code, token);
  await until(() => c.room);
  expect(c.room!.me!.seat).toBe(0);
  expect(c.room!.game).toMatchObject({ homes, look });
  expect(c.room!.pause).not.toBeNull();
  c.close();
});
it('turns away other sites, unknown rooms and paths out of the data folder', async () => {
  expect((await fetch(`http://127.0.0.1:${port}/api/rooms`, { method: 'POST' })).status).toBe(403);
  for (const code of ['zzzzzzzz', '../../etc']) {
    const c = new Client(code, 'y'.repeat(30));
    await until(() => c.gone);
    c.close();
  }
  for (const origin of ['https://evil.example', 'null', '%%']) {
    const foreign = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin });
    await new Promise((resolve) => foreign.on('error', resolve));
  }
  const page = await fetch(`http://127.0.0.1:${port}/r/abcdefgh`);
  expect(await page.text()).toContain('Sheepville');
  const file = await (await fetch(`http://127.0.0.1:${port}/rooms/`)).text();
  expect(file).not.toContain('token');
});
it('stays up when a new room cannot be saved', async () => {
  const rooms = path.join(dir, 'rooms');
  fs.renameSync(rooms, `${rooms}-away`);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/rooms`, { method: 'POST', headers: { 'x-sheepville': '1' } });
    expect(res.status).toBe(500);
  } finally {
    fs.renameSync(`${rooms}-away`, rooms);
  }
  expect(await create()).toMatch(/^[a-z0-9]{8}$/);
});
it('cuts off someone who floods it', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((r) => ws.on('open', r));
  for (let i = 0; i < 100; i++) ws.send('{"t":"do"}');
  expect(await new Promise((r) => ws.on('close', r))).toBe(1008);
});

it('says it is busy only while someone is playing', async () => {
  const busy = async () => ((await (await fetch(`http://127.0.0.1:${port}/busy`)).json()) as { busy: boolean }).busy;
  const c = new Client(await create(), 'b'.repeat(30));
  await until(() => c.room);
  expect(await c.do({ type: 'join', name: 'Bo' })).toBeNull();
  expect(await busy()).toBe(true);
  c.close();
  for (let i = 0; i < 100 && (await busy()); i++) await new Promise((r) => setTimeout(r, 10));
  expect(await busy()).toBe(false);
});
