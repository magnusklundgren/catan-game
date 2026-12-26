import { useEffect, useMemo, useRef, useState } from 'react';
import type { Board } from '../shared/board.ts';
import type { Command, FromServer, RoomView } from '../shared/protocol.ts';

/** A secret this browser keeps. It is what makes your seat yours. */
function myToken(): string {
  let token = localStorage.getItem('sheepville-token');
  if (!token) {
    token = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('sheepville-token', token);
  }
  return token;
}

/** After an update the server may speak differently, so an old page reloads itself. Your seat is kept. */
async function reloadIfOld() {
  const mine = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src;
  const page = await fetch('/', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
  if (mine && page?.includes('<div id="root">') && !page.includes(new URL(mine).pathname)) location.reload();
}

export interface Connection {
  room: RoomView | null;
  online: boolean;
  gone: boolean;
  /** Server clock minus ours, so a wrong clock doesn't spoil the countdown. */
  drift: number;
  /** Resolves to null, or to the reason it was refused. */
  send: (command: Command) => Promise<string | null>;
}

export function useConnection(code: string): Connection {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [online, setOnline] = useState(false);
  const [gone, setGone] = useState(false);
  const [drift, setDrift] = useState(0);
  const socket = useRef<WebSocket | null>(null);
  const waiting = useRef(new Map<number, (error: string | null) => void>());
  const count = useRef(0);

  useEffect(() => {
    let stopped = false;
    let tries = 0;
    let before = false;
    let retry: ReturnType<typeof setTimeout>;
    let board: Board | null = null;
    const open = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      socket.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ t: 'hello', code, token: myToken() }));
        if (before) void reloadIfOld();
        before = true;
      };
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data as string) as FromServer;
        if (message.t === 'done') {
          waiting.current.get(message.id)?.(message.error);
          waiting.current.delete(message.id);
        } else if (message.t === 'gone') {
          stopped = true;
          setGone(true);
          ws.close();
        } else {
          tries = 0;
          const { game } = message.room;
          if (game?.board) board = game.board;
          else if (game && board) game.board = board;
          setDrift(message.room.now - Date.now());
          setOnline(true);
          setRoom(message.room);
        }
      };
      ws.onclose = () => {
        setOnline(false);
        for (const done of waiting.current.values()) done('other');
        waiting.current.clear();
        if (!stopped) retry = setTimeout(open, Math.min(5000, 300 * 2 ** tries++));
      };
    };
    open();
    // A phone that was locked should not wait for the next try.
    const wake = () => {
      if (document.visibilityState === 'visible' && socket.current?.readyState === WebSocket.CLOSED && !stopped) {
        clearTimeout(retry);
        open();
      }
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
      socket.current?.close();
    };
  }, [code]);

  const send = useMemo(() => (command: Command) => new Promise<string | null>((resolve) => {
    const ws = socket.current;
    if (ws?.readyState !== WebSocket.OPEN) return resolve('other');
    const id = ++count.current;
    // A line can go dead without closing. Closing it ourselves starts a new one.
    const late = setTimeout(() => ws.close(), 8000);
    waiting.current.set(id, (error) => {
      clearTimeout(late);
      resolve(error);
    });
    ws.send(JSON.stringify({ t: 'do', id, command }));
  }), []);

  return { room, online, gone, drift, send };
}
