import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import sirv from 'sirv';
import { WebSocketServer, type WebSocket } from 'ws';
import type { FromClient, FromServer } from '../shared/protocol.ts';
import { freshRoom, Room, type RoomOptions, type RoomState } from './room.ts';

export interface ServerOptions {
  dataDir: string;
  distDir?: string;
  dev?: boolean;
  room?: Partial<RoomOptions>;
  log?: (message: string, error?: unknown) => void;
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE = /^[a-z0-9]{8}$/;
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
/** Enough for clicking fast, not for flooding. */
const BURST = 40;
const PER_SECOND = 15;
const ROOMS_PER_HOUR = 30;
const MAX_SOCKETS = 200;
/** Someone did something this recently, so an update should wait. */
const PLAYING_MS = 15 * 60_000;
/** The page may only load and talk to its own server, and no other site may put it in a frame. */
const POLICY = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/** Rooms live in one JSON file each and are read back when someone opens the link. */
class Rooms {
  private readonly open = new Map<string, Room>();
  private readonly dir: string;
  private readonly options: Omit<RoomOptions, 'save'>;
  constructor(dir: string, options: Omit<RoomOptions, 'save'>) {
    this.dir = dir;
    this.options = options;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  private file(code: string) { return path.join(this.dir, `${code}.json`); }
  private save(state: RoomState) {
    // Write, then rename, so a crash halfway never leaves half a file.
    const file = this.file(state.code);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  }
  private wake(state: RoomState): Room {
    const room = new Room(state, { ...this.options, save: (s) => this.save(s) });
    this.open.set(state.code, room);
    return room;
  }
  create(): Room {
    let code = newCode();
    while (fs.existsSync(this.file(code))) code = newCode();
    const state = freshRoom(code);
    this.save(state);
    return this.wake(state);
  }
  get(code: string): Room | null {
    if (!CODE.test(code)) return null;
    const room = this.open.get(code);
    if (room) return room;
    try {
      const state = JSON.parse(fs.readFileSync(this.file(code), 'utf8')) as RoomState;
      return state.version === 1 ? this.wake(state) : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.options.log?.(`Could not read room ${code}.`, error);
      return null;
    }
  }
  /** Rooms nobody is in are dropped from memory. The file stays. */
  sweep() {
    for (const [code, room] of this.open) {
      if (!room.idle) continue;
      room.close();
      this.open.delete(code);
    }
  }
  close() {
    for (const room of this.open.values()) room.close();
    this.open.clear();
  }
}

export async function createServer(options: ServerOptions) {
  const log = options.log ?? ((m, e) => console.error(m, e ?? ''));
  const rooms = new Rooms(path.join(options.dataDir, 'rooms'), { log, ...options.room });
  let created: number[] = [];
  let lastMove = -Infinity;

  let site: (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void;
  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (!options.dev) res.setHeader('Content-Security-Policy', POLICY);
    const url = (req.url ?? '/').split('?')[0];
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (url === '/healthz') return json(200, { ok: true });
    if (url === '/busy') return json(200, { busy: sockets.clients.size > 0 && Date.now() - lastMove < PLAYING_MS });
    if (url === '/api/rooms') {
      if (req.method !== 'POST') return json(405, { error: 'method' });
      // A form on another site can't send this header.
      if (req.headers['x-sheepville'] !== '1') return json(403, { error: 'forbidden' });
      created = created.filter((t) => t > Date.now() - 3_600_000);
      if (created.length >= ROOMS_PER_HOUR) return json(429, { error: 'too-many' });
      created.push(Date.now());
      try {
        return json(200, { code: rooms.create().code });
      } catch (error) {
        // A full disk must not take down the games already being played.
        log('Could not save a new room.', error);
        return json(500, { error: 'bug' });
      }
    }
    site(req, res, () => {
      res.writeHead(404);
      res.end('Not found');
    });
  });

  let closeSite = async () => {};
  if (options.dev) {
    const vite = await (await import('vite')).createServer({ server: { middlewareMode: true, hmr: { server }, allowedHosts: true } });
    site = vite.middlewares;
    closeSite = () => vite.close();
  } else {
    const dist = options.distDir ?? path.resolve('dist');
    site = sirv(dist, {
      single: true, etag: true,
      setHeaders: (res, file) => res.setHeader('Cache-Control', file.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'),
    });
  }

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: { threshold: 1024 } });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws') {
      if (!options.dev) socket.destroy();
      return;
    }
    if (sockets.clients.size >= MAX_SOCKETS) return socket.destroy();
    // Only our own page may connect, not a script on some other site.
    const { origin, host } = req.headers;
    const forwarded = req.headers['x-forwarded-host'];
    if (origin && (!URL.canParse(origin) || ![host, forwarded].includes(new URL(origin).host))) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws));
  });

  const alive = new WeakSet<WebSocket>();
  sockets.on('connection', (ws: WebSocket) => {
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', () => ws.terminate());
    let room: Room | null = null;
    let token = '';
    let stop = () => {};
    let look: number | null = null;
    let allowance = BURST;
    let last = Date.now();
    let pending = false;
    const send = (message: FromServer) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    };
    const show = () => {
      // Several changes in one go become one message.
      if (pending) return;
      pending = true;
      queueMicrotask(() => {
        pending = false;
        if (!room) return;
        const view = room.view(token);
        const next = view.game?.look ?? null;
        if (view.game && next === look) delete (view.game as Partial<typeof view.game>).board;
        look = next;
        send({ t: 'room', room: view });
      });
    };
    ws.on('message', (data) => {
      const now = Date.now();
      allowance = Math.min(BURST, allowance + ((now - last) / 1000) * PER_SECOND);
      last = now;
      if (--allowance < 0) return ws.close(1008, 'slow down');
      let message: FromClient;
      try {
        message = JSON.parse(String(data)) as FromClient;
      } catch {
        return ws.close(1003);
      }
      if (message?.t === 'hello' && !room) {
        if (typeof message.token !== 'string' || !/^[\w-]{20,64}$/.test(message.token) || typeof message.code !== 'string') return ws.close(1008);
        room = rooms.get(message.code);
        if (!room) return send({ t: 'gone' });
        token = message.token;
        stop = room.onChange(show);
        room.connect(token);
        show();
      } else if (message?.t === 'do' && room && message.command && typeof message.command === 'object') {
        lastMove = Date.now();
        send({ t: 'done', id: Number(message.id), error: room.command(token, message.command) });
      }
    });
    ws.on('close', () => {
      stop();
      room?.disconnect(token);
      room = null;
    });
  });

  const beat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
    rooms.sweep();
  }, 20_000);

  return {
    server,
    listen: (port: number, host?: string) => new Promise<number>((resolve) => {
      server.listen(port, host, () => resolve((server.address() as { port: number }).port));
    }),
    /** For hosting without any network: whatever stands in front connects through this file. */
    listenOnFile: (file: string) => new Promise<void>((resolve) => {
      // Left behind if the last run was killed.
      fs.rmSync(file, { force: true });
      server.listen(file, () => {
        fs.chmodSync(file, 0o666);
        resolve();
      });
    }),
    close: async () => {
      clearInterval(beat);
      for (const ws of sockets.clients) ws.terminate();
      rooms.close();
      await closeSite();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
