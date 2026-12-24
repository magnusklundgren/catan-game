import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { RESOURCES, type Resource } from '../shared/board.ts';
import { LEVELS } from '../shared/bot.ts';
import {
  cabinSpots, COST, covers, fogSpots, hand, homesOf, piecesLeft, roadSpots, total, townSpots, victims, waitingFor,
  type Action, type Building, type Card, type View,
} from '../shared/game.ts';
import type { Command, RoomView } from '../shared/protocol.ts';
import { GoodsIcon, Icon, Mark, Price, Sheet, Stepper } from './bits.tsx';
import type { Connection } from './connection.ts';
import { DiceFaces, History } from './History.tsx';
import { Invite, PacePicker } from './Lobby.tsx';
import { CardSheet, DrewSheet, Help, MyCards, OfferPanel, TradePanel } from './Panels.tsx';
import { Result } from './Result.tsx';
import { Scene, type Choice } from './scene.ts';
import { isMuted, play, setMuted } from './sound.ts';
import { useWords } from './words.ts';

type Mode = 'road' | 'cabin' | 'town' | null;
type Panel = 'trade' | 'help' | 'menu' | 'history' | 'result' | { seat: number } | { card: Card } | { drew: Card } | null;

const seatElement = (seat: number) => document.querySelector(`[data-seat="${seat}"]`)?.getBoundingClientRect() ?? null;
const handElement = () => document.querySelector('.goods-row')?.getBoundingClientRect() ?? null;

/** Plays changes in order: the dice land before anyone sees what they gave. */
function usePlayback(room: RoomView, scene: Scene | null) {
  const [game, setGame] = useState(room.game);
  const [rolling, setRolling] = useState(false);
  const queue = useRef<View[]>([]);
  const shown = useRef<View | null>(null);
  const busy = useRef(false);
  const colours = useMemo(() => room.seats.map((s) => s.colour), [room.seats.map((s) => s.colour).join()]);

  const pump = useCallback(async () => {
    if (busy.current || !scene) return;
    busy.current = true;
    while (queue.current.length) {
      // Far behind, for example after being in another tab: go straight to now.
      if (queue.current.length > 4 || document.hidden) queue.current.splice(0, queue.current.length - 1);
      const next = queue.current.shift()!;
      const before = shown.current;
      const same = before?.look === next.look;
      const news = same ? next.log.filter((e) => e.n > before!.entries) : [];
      const roll = news.findLast((e) => e.type === 'roll');
      if (roll) {
        play('dice');
        setRolling(true);
        await scene.roll(roll.dice!);
        setRolling(false);
      }
      shown.current = next;
      scene.show(next, colours);
      setGame(next);
      if (!same) continue;
      const types = new Set(news.map((e) => e.type));
      const me = next.me;
      if (roll?.gains?.length) {
        scene.harvest(roll.dice![0] + roll.dice![1], roll.gains, (s) => (s === me ? handElement() : seatElement(s)));
        if (roll.gains.some((g) => g.seat === me)) play('goods');
      }
      if (types.has('win')) play('win');
      else if (types.has('longest') || types.has('watch')) play('award');
      else if (types.has('fog')) play('fog');
      else if (types.has('cabin') || types.has('town') || types.has('road')) play('place');
      else if (types.has('trade') || types.has('bank')) play('trade');
      else if (types.has('buy') || types.has('play')) play('card');
      const mineNow = me !== null && waitingFor(next).includes(me);
      const mineBefore = me !== null && waitingFor(before!).includes(me);
      if (mineNow && !mineBefore) play('turn');
      const offers = new Set(before!.offers.map((o) => o.id));
      if (next.offers.some((o) => o.from !== me && !offers.has(o.id) && (o.to === null ? true : o.to === me))) play('offer');
    }
    busy.current = false;
  }, [scene, colours]);

  useEffect(() => {
    if (!room.game) return;
    queue.current.push(room.game);
    void pump();
  }, [room.game, pump]);
  return { game, rolling };
}

function useCountdown(room: RoomView, drift: number): number | null {
  const [, tick] = useState(0);
  const { clock } = room;
  useEffect(() => {
    if (!clock?.endsAt) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [clock?.endsAt]);
  if (!clock) return null;
  return Math.max(0, clock.endsAt ? clock.endsAt - Date.now() - drift : clock.leftMs);
}

function useAgo(since: number, drift: number): string {
  const w = useWords();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, []);
  const minutes = Math.floor((Date.now() + drift - since) / 60_000);
  if (minutes < 1) return w.justNow;
  return w.since(minutes < 60 ? w.minutes(minutes) : minutes < 2880 ? w.hours(Math.floor(minutes / 60)) : w.days(Math.floor(minutes / 1440)));
}

const NARROW = '(max-width: 820px)';
/** No room beside the island, so your cards go above your goods. */
const SNUG = '(max-width: 1280px) and (min-height: 561px)';
const useMedia = (query: string) => useSyncExternalStore(useCallback((changed: () => void) => {
  const m = matchMedia(query);
  m.addEventListener('change', changed);
  return () => m.removeEventListener('change', changed);
}, [query]), () => matchMedia(query).matches);

/* ------------------------------------------------------------------- people */

function Players({ room, game, open }: { room: RoomView; game: View; open: (seat: number) => void }) {
  const w = useWords();
  const waiting = waitingFor(game);
  return (
    <ul className={`players n${room.seats.length}`}>
      {room.seats.map((s, i) => {
        const o = game.others[i];
        const mine = game.me === i;
        return (
          <li key={i} data-seat={i} className={`${waiting.includes(i) ? 'now ' : ''}${s.online ? '' : 'away '}${mine ? 'mine' : ''}`}>
            <button onClick={() => open(i)}>
              <Mark colour={s.colour} size={26} />
              <span className="name">{s.name}{s.bot && s.owner && <small>{w.bot}</small>}{s.holder && s.owner && s.holder !== s.owner && <small>{s.holder}</small>}{!s.online && <small>{w.away}</small>}</span>
              <span className="points" title={w.points}>{mine ? game.myPoints : o.points}</span>
              <span className="facts">
                <span title={w.cardsInHand} className={o.resources > 7 ? 'many' : undefined}><Icon name="hand" size={15} />{o.resources}</span>
                <span title={w.hiddenCards}><Icon name="card" size={14} />{o.cards}</span>
                <span title={game.watch === i ? w.watch : w.lookouts} className={game.watch === i ? 'award' : undefined}><Icon name="lookout" size={16} />{o.lookouts}</span>
                <span title={game.longest?.seat === i ? w.longest : w.roadLength} className={game.longest?.seat === i ? 'award' : undefined}><Icon name="road" size={14} />{o.road}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** What can be done about a seat: hand it to a bot or a spectator, or take it back. */
function SeatChoices({ room, seat, send }: { room: RoomView; seat: number; send: (c: Command) => void }) {
  const w = useWords();
  const s = room.seats[seat];
  const { me } = room;
  const spectators = room.members.filter((m) => m.seat === null && m.online && m.id !== me?.id);
  return (
    <div className="row wrap">
      {me?.reclaim === seat && <button className="primary" onClick={() => send({ type: 'reclaim' })}>{w.reclaim}</button>}
      {me?.host && (s.bot
        ? <span className="choice">{LEVELS.map((l) => <button key={l} aria-pressed={l === s.bot} onClick={() => send({ type: 'bot-level', seat, level: l })}>{w.levels[l]}</button>)}</span>
        : me.seat !== seat && <button className="quiet" onClick={() => send({ type: 'give-bot', seat, level: 'medium' })}>{w.letBot}</button>)}
      {me?.host && me.seat !== seat && spectators.map((m) => <button key={m.id} className="quiet" onClick={() => send({ type: 'give-seat', seat, member: m.id })}>{w.giveTo(m.name)}</button>)}
      {me?.host && me.seat === null && <button className="quiet" onClick={() => send({ type: 'give-seat', seat, member: me.id })}>{w.giveTo(me.name)}</button>}
    </div>
  );
}

function PauseScreen({ room, game, drift, send }: { room: RoomView; game: View; drift: number; send: (c: Command) => void }) {
  const w = useWords();
  const pause = room.pause!;
  const ago = useAgo(pause.since, drift);
  const { me } = room;
  const host = room.members.find((m) => m.host);
  const waiting = waitingFor(game);
  const iAmReady = me?.seat !== null && me?.seat !== undefined && pause.ready.includes(me.seat);
  return (
    <Sheet title={w.paused} wide>
      <p className="lead">{pause.by ? w.pausedBy(pause.by) : w.pausedAlone}, {ago}</p>
      <div className="columns">
        <section>
          <ul className="readiness">
            {room.seats.map((s, i) => {
              const ready = !!s.bot || pause.ready.includes(i);
              return (
                <li key={i} className={ready ? 'ready' : undefined}>
                  <Mark colour={s.colour} /><span className="name">{s.name}{s.bot && <small>{w.bot}{s.owner && ` ${w.playsFor(s.owner)}`}</small>}</span>
                  <span className="state">{ready ? <><Icon name="check" size={16} />{w.isReady}</> : s.online ? w.notReady : w.away}</span>
                  {!ready && !s.online && <SeatChoices room={room} seat={i} send={send} />}
                </li>
              );
            })}
          </ul>
        </section>
        <section className="recap">
          <h3>{w.recap}</h3>
          <p><b>{waiting.length ? w.s.turnOf(room.seats[game.active].name) : ''}</b> {game.dice && <DiceFaces dice={game.dice} />}</p>
          <History game={game} seats={room.seats} last={6} />
        </section>
      </div>
      <footer>
        {me?.reclaim != null && <button className="primary big" onClick={() => send({ type: 'reclaim' })}>{w.reclaim}</button>}
        {me?.seat != null && !iAmReady && <button className="primary big" onClick={() => send({ type: 'ready' })}>{w.ready}</button>}
        {iAmReady && <p className="note">{w.waitingReady}</p>}
        {me?.host && <button className="quiet" onClick={() => send({ type: 'resume' })}>{w.resume}</button>}
        {!me?.host && !host?.online && <button className="quiet" onClick={() => send({ type: 'become-host' })}>{w.becomeHost}</button>}
      </footer>
      <p className="note">{w.saved}</p>
    </Sheet>
  );
}

/* -------------------------------------------------------------------- table */

export function TableScreen({ room, connection, toggle }: { room: RoomView; connection: Connection; toggle: () => void }) {
  const w = useWords();
  const { drift } = connection;
  const stageHost = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<{ text: string; good?: boolean } | null>(null);
  const [above, setAbove] = useState(false);
  const [muted, mute] = useState(isMuted);
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const { game, rolling } = usePlayback(room, scene);
  const paused = !!room.pause;

  useEffect(() => {
    let made: Scene | null = null;
    let off = false;
    void Scene.ready().then(() => {
      if (off || !stageHost.current) return;
      made = new Scene(stageHost.current);
      setScene(made);
      Object.assign(window, { sheepville: { scene: made } });
    });
    return () => {
      off = true;
      made?.destroy();
    };
  }, []);

  /* The camera keeps the island in the space the interface leaves free. */
  useLayoutEffect(() => {
    if (!scene || !game) return;
    let kept = '';
    const fit = () => {
      const beside = side.current && !matchMedia(NARROW).matches ? side.current.offsetWidth + 12 : 0;
      const over = beside ? 0 : side.current?.offsetHeight ?? 0;
      const inset = { top: Math.round((top.current?.offsetHeight ?? 0) + over + 4), right: beside, bottom: Math.round((tray.current?.offsetHeight ?? 0) + 64), left: 0 };
      const key = JSON.stringify([inset, innerWidth, innerHeight, above]);
      if (key === kept) return;
      const first = !kept;
      kept = key;
      scene.setAbove(above);
      scene.frame(inset, !first);
    };
    fit();
    const watch = new ResizeObserver(fit);
    for (const e of [top.current, side.current, tray.current, stageHost.current]) if (e) watch.observe(e);
    return () => watch.disconnect();
  }, [scene, !!game, above, game?.look]);
  useEffect(() => {
    if (scene) scene.stage.resting = paused;
    if (scene && game) play(paused ? 'pause' : 'resume');
  }, [scene, paused]);

  const say = useCallback((text: string, good = false) => setNotice({ text, good }), []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.good ? 3800 : 2800);
    return () => clearTimeout(t);
  }, [notice]);
  const send = useCallback(async (c: Command) => {
    const error = await connection.send(c);
    if (error) say(w.errors[error] ?? w.errors.other);
    return error;
  }, [connection.send, w, say]);
  const act = useCallback(async (action: Action) => {
    setPending(true);
    const error = await send({ type: 'act', action });
    setPending(false);
    return error;
  }, [send]);

  const me = game?.me ?? null;
  const myTurn = !!game && me !== null && waitingFor(game).includes(me);
  const live = !!game && !paused && !rolling && !pending;
  const phase = game?.phase;
  const building = myTurn && (phase === 'main' || phase === 'extra');

  // Leave build mode when it no longer makes sense.
  useEffect(() => { if (!building) setMode(null); }, [building]);
  const offered = !!game?.offers.length;
  useEffect(() => { if (phase !== 'main' || offered) setPanel((p) => (p === 'trade' ? null : p)); }, [phase, offered]);
  useEffect(() => { if (phase === 'over') setPanel('result'); }, [phase]);

  // Tell you what you drew.
  const cardsBefore = useRef<{ look: number; n: number } | null>(null);
  useEffect(() => {
    if (!game?.mine) return void (cardsBefore.current = null);
    const n = game.mine.cards.length;
    const before = cardsBefore.current;
    if (before && before.look === game.look && n > before.n && game.phase !== 'over') {
      setMode(null);
      setPanel({ drew: game.mine.cards[n - 1].card });
    }
    cardsBefore.current = { look: game.look, n };
  }, [game]);

  useEffect(() => {
    document.title = myTurn && !paused ? `● ${w.s.yourTurn} | Sheepville` : paused ? `${w.paused} | Sheepville` : 'Sheepville';
    return () => void (document.title = 'Sheepville');
  }, [myTurn, paused, w]);

  /* What can be pointed at right now. */
  const choice = useMemo((): Omit<Choice, 'onPreview'> | null => {
    if (!game || me === null || !myTurn || paused || rolling || pending) return null;
    const colour = room.seats[me].colour;
    const corner = (piece: 'cabin' | 'town', ids: number[]): Omit<Choice, 'onPreview'> => ({
      kind: 'corner', piece, ids, colour, pick: (id) => void act({ type: piece, corner: id }).then(() => setMode(null)),
    });
    const edge = (ids: number[]): Omit<Choice, 'onPreview'> => ({
      kind: 'edge', piece: 'road', ids, colour, pick: (id) => void act({ type: 'road', edge: id }).then(() => setMode(null)),
    });
    switch (game.phase) {
      case 'setup-cabin': return corner('cabin', cabinSpots(game, me, true));
      case 'setup-road': return edge(roadSpots(game, me, game.setupCorner));
      case 'free-roads': return edge(roadSpots(game, me));
      case 'fog': return { kind: 'tile', piece: 'fog', colour, ids: fogSpots(game), pick: (tile) => void act({ type: 'fog', tile }) };
      case 'main': case 'extra':
        if (mode === 'road') return edge(roadSpots(game, me));
        if (mode === 'cabin') return corner('cabin', cabinSpots(game, me));
        if (mode === 'town') return corner('town', townSpots(game, me));
        return null;
      default: return null;
    }
  }, [game, me, myTurn, paused, rolling, pending, mode, act]);
  useEffect(() => {
    scene?.offer(choice && { ...choice, onPreview: (id) => setPreview(id !== null && matchMedia('(pointer: coarse)').matches) });
    setPreview(false);
  }, [scene, choice]);

  const left = game && me !== null ? piecesLeft(game, me) : null;
  const can = (b: Building): boolean => {
    if (!game?.mine || me === null || !left || !building || !live || !covers(game.mine.hand, COST[b])) return false;
    if (b === 'card') return game.deckLeft > 0;
    return left[b] > 0;
  };
  const build = (b: Building) => {
    if (!game || me === null || !can(b)) return;
    if (b === 'card') return void act({ type: 'buy' });
    const spots = { road: () => roadSpots(game, me), cabin: () => cabinSpots(game, me), town: () => townSpots(game, me) }[b]();
    if (!spots.length) return say(w.s.nowhere);
    setPanel(null);
    setMode(mode === b ? null : b);
  };
  const toggleTrade = () => {
    setMode(null);
    setPanel(panel === 'trade' ? null : 'trade');
  };
  const canRoll = myTurn && phase === 'roll' && live;
  const canEnd = building && live;
  const canTrade = myTurn && phase === 'main' && live;
  const canPause = phase !== 'over' && me !== null;

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement).closest?.('input, [role=dialog]')) return;
    const run = ({
      r: () => canRoll && act({ type: 'roll' }), e: () => canEnd && act({ type: 'end' }), t: () => canTrade && !offered && toggleTrade(),
      p: () => canPause && !paused && send({ type: 'pause' }), v: () => setAbove(!above), escape: () => (mode ? setMode(null) : setPanel(null)),
      1: () => build('road'), 2: () => build('cabin'), 3: () => build('town'), 4: () => build('card'),
    } as Record<string, () => unknown>)[e.key.toLowerCase()];
    if (!run) return;
    e.preventDefault();
    run();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  const time = useCountdown(room, drift);
  const narrow = useMedia(NARROW);
  const snug = useMedia(SNUG);

  const status = (): { title: string; text: string } => {
    if (!game) return { title: '', text: '' };
    const who = (i: number) => room.seats[i].name;
    const s = w.s;
    if (phase === 'over') return { title: s.over, text: '' };
    if (!myTurn) {
      const first = waitingFor(game)[0];
      const title = me === null ? s.watching : s.turnOf(who(game.active));
      const names = waitingFor(game).map(who).join(', ');
      return { title, text: phase === 'discard' ? s.discardOf(names) : phase === 'extra' ? s.extraOf(names) : first !== game.active || me === null ? s.turnOf(names) : '' };
    }
    if (preview) return { title: s.yourTurn, text: s.tapAgain };
    const text = {
      'setup-cabin': homesOf(game, me!).length ? s.cabinSecond : s.cabinFirst, 'setup-road': s.road, roll: s.roll, discard: s.discard(game.owed[me!]),
      fog: s.fog, steal: s.steal, 'free-roads': s.free(game.freeRoads), main: s.main, extra: s.extra, over: '',
    }[game.phase];
    return { title: s.yourTurn, text: mode ? { road: s.pickRoad, cabin: s.pickCabin, town: s.pickTown }[mode] : text };
  };
  const { title, text } = status();
  const mine = game?.mine;
  const rolled = game?.log.findLast((e) => e.type === 'roll');
  const myCards = mine && game && phase !== 'over' && <MyCards game={game} open={(card) => setPanel({ card })} />;
  const from = game && phase === 'steal' && myTurn ? victims(game, game.fog, (s) => game.others[s].resources) : [];

  // Beside the board on a computer, so the island never has to move for it. Above your goods on a phone.
  const dealing = !game || paused ? null : game.offers.length > 0 ? <OfferPanel game={game} room={room} act={act} busy={!live} />
    : panel === 'trade' && myTurn && phase === 'main' && mine ? <TradePanel game={game} act={act} busy={!live} onClose={() => setPanel(null)} /> : null;

  return (
    <div className={`table${paused ? ' paused' : ''}`}>
      <div className="stage" ref={stageHost} />
      {game && (
        <>
          <div className="topbar" ref={top}>
            <button className="chip strong" disabled={!canPause || paused} onClick={() => void send({ type: 'pause' })}><Icon name="pause" size={18} />{w.pause}</button>
            <span className="spacer" />
            {game.dice && !rolling && <span className="chip dice-chip">{!narrow && rolled && w.rolled(room.seats[rolled.seat].name)}<DiceFaces dice={game.dice} size={narrow ? 20 : 28} /></span>}
            <button className="chip" aria-label={above ? w.angled : w.view} title={above ? w.angled : w.view} onClick={() => setAbove(!above)}><Icon name="view" /></button>
            <button className="chip" aria-label={w.sound} aria-pressed={!muted} title={w.sound} onClick={() => { setMuted(!muted); mute(!muted); }}><Icon name={muted ? 'mute' : 'sound'} /></button>
            <button className="chip" aria-label={w.help} title={w.help} onClick={() => setPanel('help')}><Icon name="help" /></button>
            <button className="chip" aria-label={w.menu} title={w.menu} onClick={() => setPanel('menu')}><Icon name="menu" /></button>
          </div>

          {!snug && myCards}

          <aside className="side" ref={side}>
            <Players room={room} game={game} open={(seat) => setPanel({ seat })} />
            {!narrow && dealing}
            <History game={game} seats={room.seats} last={40} />
          </aside>

          <section className="bottom">
            {notice && <p className={`toast${notice.good ? ' good' : ''}`} role="status">{notice.text}</p>}
            {narrow && dealing}
            <div className={`status${myTurn ? ' mine' : ''}`} role="status">
              {!(narrow && mode) && <b>{title}</b>}{text && <span>{text}</span>}
              {mode && <button className="quiet small" onClick={() => setMode(null)}>{w.cancel}</button>}
              {time !== null && phase !== 'over' && <span className={`clock${time < 10_000 ? ' low' : ''}`}>{Math.floor(time / 60_000)}:{String(Math.floor(time / 1000) % 60).padStart(2, '0')}</span>}
            </div>
            {room.me?.reclaim != null && <button className="primary big" onClick={() => void send({ type: 'reclaim' })}>{w.reclaim}</button>}
            {phase === 'over' && panel !== 'result' && <button className="primary big" onClick={() => setPanel('result')}>{w.showResult}</button>}
            {mine && phase !== 'over' && (
              <div className="tray" ref={tray}>
                {snug && myCards}
                <section className="box have">
                  <h3>{w.hand}</h3>
                  <div className="goods-row">
                    {RESOURCES.map((r: Resource) => (
                      <div key={r} className={`good${mine.hand[r] ? '' : ' none'}`}><GoodsIcon kind={r} size={34} /><b key={mine.hand[r]}>{mine.hand[r]}</b><small>{w.goods[r]}</small></div>
                    ))}
                  </div>
                </section>
                <section className="box shop">
                  <h3>{w.shop}</h3>
                  <div className="actions">
                    {(['road', 'cabin', 'town', 'card'] as const).map((b) => (
                      <button key={b} className="build" disabled={!can(b)} aria-pressed={mode === b} onClick={() => build(b)}>
                        <span><Icon name={b} size={22} /><i>{b === 'card' ? game.deckLeft : left![b]}</i></span>
                        <b>{w.build[b]}</b>{(b === 'card' ? game.deckLeft : left![b]) ? <Price cost={COST[b]} have={mine.hand} /> : <small>{w.noneLeft}</small>}
                      </button>
                    ))}
                    {phase === 'roll' && myTurn
                      ? <button className="build go roll" disabled={!canRoll} onClick={() => void act({ type: 'roll' })}><span><Icon name="dice" size={26} /></span><b>{w.roll}</b></button>
                      : <>
                        <button className="build trade-button" disabled={!canTrade || offered || !total(mine.hand)} aria-pressed={panel === 'trade'} onClick={toggleTrade}><span><Icon name="trade" size={22} /></span><b>{w.trade}</b></button>
                        <button className="build go end" disabled={!canEnd} onClick={() => void act({ type: 'end' })}><span><Icon name="end" size={22} /></span><b>{phase === 'extra' ? w.done : w.end}</b></button>
                      </>}
                  </div>
                </section>
              </div>
            )}
          </section>

          {!paused && game.owed[me ?? -1] > 0 && phase === 'discard' && mine && !rolling && <Discard key={game.turn} game={game} act={act} />}
          {!paused && from.length > 0 && live && (
            <Sheet title={w.stealTitle}><div className="row wrap">{from.map((s) => (
              <button key={s} className="quiet person" onClick={() => void act({ type: 'steal', from: s })}><Mark colour={room.seats[s].colour} />{room.seats[s].name}<small><Icon name="hand" size={15} />{game.others[s].resources}</small></button>
            ))}</div></Sheet>
          )}
          {typeof panel === 'object' && panel && 'card' in panel && mine?.cards.some((c) => c.card === panel.card) && !paused && <CardSheet card={panel.card} game={game} act={act} live={live} onClose={() => setPanel(null)} />}
          {typeof panel === 'object' && panel && 'drew' in panel && !paused && <DrewSheet card={panel.drew} onClose={() => setPanel(null)} />}
          {panel === 'help' && <Help game={game} onClose={() => setPanel(null)} />}
          {panel === 'history' && <Sheet title={w.history} onClose={() => setPanel(null)}><History game={game} seats={room.seats} /></Sheet>}
          {panel === 'menu' && (
            <Sheet title={w.menu} onClose={() => setPanel(null)}>
              <Invite />
              <PacePicker pace={room.settings.pace} send={send} disabled={!room.me?.host} />
              <div className="row wrap">
                <button className="quiet" onClick={() => setPanel('history')}><Icon name="history" />{w.history}</button>
                <button className="quiet" onClick={toggle}>{w.language}</button>
                {!room.me?.host && !room.members.find((m) => m.host)?.online && <button className="quiet" onClick={() => void send({ type: 'become-host' })}>{w.becomeHost}</button>}
              </div>
            </Sheet>
          )}
          {typeof panel === 'object' && panel && 'seat' in panel && (
            <Sheet title={<><Mark colour={room.seats[panel.seat].colour} /> {room.seats[panel.seat].name}</>} onClose={() => setPanel(null)}>
              <ul className="facts-list">
                <li>{w.points}<b>{panel.seat === me ? game.myPoints : game.others[panel.seat].points}</b></li>
                <li>{w.cardsInHand}<b>{game.others[panel.seat].resources}</b></li>
                <li>{w.hiddenCards}<b>{game.others[panel.seat].cards}</b></li>
                <li>{w.lookouts}<b>{game.others[panel.seat].lookouts}</b></li>
                <li>{w.roadLength}<b>{game.others[panel.seat].road}</b></li>
              </ul>
              <SeatChoices room={room} seat={panel.seat} send={(c) => void send(c).then(() => setPanel(null))} />
            </Sheet>
          )}
          {paused && <PauseScreen room={room} game={game} drift={drift} send={(c) => void send(c)} />}
          {phase === 'over' && panel === 'result' && <Result room={room} game={game} onClose={() => setPanel(null)} again={() => void send({ type: 'lobby' })} />}
        </>
      )}
    </div>
  );
}

function Discard({ game, act }: { game: View; act: (a: Action) => Promise<string | null> }) {
  const w = useWords();
  const [give, setGive] = useState(hand);
  const owed = game.owed[game.me!];
  const have = game.mine!.hand;
  return (
    <Sheet title={w.discardTitle(owed)}>
      <p className="note">{w.discardText}</p>
      <Stepper value={give} onChange={setGive} max={(r) => Math.min(have[r], give[r] + owed - total(give))} note={(r) => `${have[r] - give[r]} ${w.left}`} />
      <button className="primary big" disabled={total(give) !== owed} onClick={() => void act({ type: 'discard', give })}>{w.give} {total(give)} / {owed}</button>
    </Sheet>
  );
}
