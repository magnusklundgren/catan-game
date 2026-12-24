import { useRef, useState, type FormEvent } from 'react';
import { LEVELS } from '../shared/bot.ts';
import { MAX_NAME, MAX_SEATS, MIN_SEATS, PACE, TARGETS, type Command, type Pace, type RoomView } from '../shared/protocol.ts';
import { Icon, Mark } from './bits.tsx';
import { useWords } from './words.ts';

interface Props { room: RoomView; send: (c: Command) => Promise<string | null>; toggle: () => void }

function Name({ room, send }: Props) {
  const w = useWords();
  const [name, setName] = useState(localStorage.getItem('sheepville-name') ?? '');
  const [error, setError] = useState<string | null>(null);
  const join = async (e: FormEvent) => {
    e.preventDefault();
    const problem = await send({ type: 'join', name });
    setError(problem);
    if (!problem) localStorage.setItem('sheepville-name', name.trim());
  };
  return (
    <main className="card">
      <h1>Sheepville</h1>
      {room.members.length > 0 && <p className="who">{room.members.map((m) => m.name).join(', ')}</p>}
      <form onSubmit={(e) => void join(e)}>
        <label htmlFor="name">{w.joinAs}</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} autoFocus autoComplete="nickname" />
        {room.stage === 'playing' && <p className="note">{w.watchNote}</p>}
        <button className="primary big" disabled={!name.trim()}>{w.join}</button>
      </form>
      {error && <p className="error" role="alert">{w.errors[error] ?? w.errors.other}</p>}
    </main>
  );
}

export function Invite() {
  const w = useWords();
  const [copied, setCopied] = useState(false);
  const link = location.origin + location.pathname;
  const field = useRef<HTMLInputElement>(null);
  const copy = async () => {
    // Browsers only offer the clipboard on https and localhost, so fall back to the old way at home.
    if (navigator.clipboard) await navigator.clipboard.writeText(link).catch(() => {});
    else {
      field.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <div className="invite">
      <input ref={field} readOnly value={link} aria-label={w.invite} onFocus={(e) => e.target.select()} />
      <button className="quiet" onClick={() => void copy()}>
        {copied ? w.copied : w.copy}
      </button>
    </div>
  );
}

export function PacePicker({ pace, send, disabled }: { pace: Pace; send: Props['send']; disabled: boolean }) {
  const w = useWords();
  return (
    <div className="setting">
      <span>{w.pace}<small>{w.paceNote[pace]}</small></span>
      <div className="choice">{(Object.keys(PACE) as Pace[]).map((p) => (
        <button key={p} aria-pressed={p === pace} disabled={disabled} onClick={() => void send({ type: 'settings', settings: { pace: p } })}>{w.paces[p]}</button>
      ))}</div>
    </div>
  );
}

export function Lobby({ room, send, toggle }: Props) {
  const w = useWords();
  const [error, setError] = useState<string | null>(null);
  if (!room.me) return <div className="front"><button className="corner chip" onClick={toggle}>{w.language}</button><Name room={room} send={send} toggle={toggle} /></div>;
  const { me, seats, settings } = room;
  const run = async (c: Command) => setError(await send(c));
  const host = room.members.find((m) => m.host);
  const watching = room.members.filter((m) => m.seat === null);
  return (
    <div className="front">
      <button className="corner chip" onClick={toggle}>{w.language}</button>
      <main className="card lobby">
        <h1>Sheepville</h1>
        <div className="halves">
        <div>
        <section><h2>{w.invite}</h2><Invite /></section>
        <section>
          <h2>{w.seats} <small>{seats.length} / {MAX_SEATS}</small></h2>
          <ul className="seats">
            {seats.map((s, i) => (
              <li key={i} className={s.online ? undefined : 'away'}>
                <Mark colour={s.colour} size={30} />
                <span className="name">{s.name}{me.seat === i && <small>{w.you}</small>}{host?.seat === i && <small>{w.host}</small>}{!s.online && <small>{w.away}</small>}</span>
                {s.bot && (me.host
                  ? <span className="choice small">{LEVELS.map((l) => <button key={l} aria-pressed={l === s.bot} onClick={() => void run({ type: 'bot-level', seat: i, level: l })}>{w.levels[l]}</button>)}</span>
                  : <small>{w.bot}, {w.levels[s.bot].toLowerCase()}</small>)}
                {me.host && me.seat !== i && <button className="plain" aria-label={`${w.remove} ${s.name}`} onClick={() => void run({ type: 'remove-seat', seat: i })}><Icon name="close" size={16} /></button>}
              </li>
            ))}
          </ul>
          <div className="row">
            {me.host && seats.length < MAX_SEATS && <button className="quiet" onClick={() => void run({ type: 'add-bot', level: 'medium' })}>{w.addBot}</button>}
            {me.seat === null ? seats.length < MAX_SEATS && <button className="quiet" onClick={() => void run({ type: 'sit' })}>{w.sit}</button>
              : <button className="quiet" onClick={() => void run({ type: 'stand' })}>{w.stand}</button>}
          </div>
          {watching.length > 0 && <p className="note">{w.watching}: {watching.map((m) => m.name).join(', ')}</p>}
        </section>
        </div>
        <div>
        {me.seat !== null && (
          <section>
            <h2>{w.colour}</h2>
            <div className="colours">{[0, 1, 2, 3, 4, 5].map((c) => {
              const taken = seats.some((s, i) => i !== me.seat && s.colour === c);
              return <button key={c} aria-label={`${w.colour} ${c + 1}`} aria-pressed={seats[me.seat!].colour === c} disabled={taken} onClick={() => void run({ type: 'colour', colour: c })}><Mark colour={c} size={34} /></button>;
            })}</div>
          </section>
        )}
        <section>
          <h2>{w.settings}</h2>
          <PacePicker pace={settings.pace} send={send} disabled={!me.host} />
          <div className="setting"><span>{w.target}</span><div className="choice">{TARGETS.map((t) => <button key={t} aria-pressed={t === settings.target} disabled={!me.host} onClick={() => void run({ type: 'settings', settings: { target: t } })}>{t}</button>)}</div></div>
          <label className="setting"><span>{w.friendly}<small>{w.friendlyNote}</small></span><input type="checkbox" role="switch" checked={settings.friendly} disabled={!me.host} onChange={(e) => void run({ type: 'settings', settings: { friendly: e.target.checked } })} /></label>
        </section>
        </div>
        </div>
        <footer>
          {error && <p className="error" role="alert">{w.errors[error] ?? w.errors.other}</p>}
          {me.host ? <>
            {seats.length < MIN_SEATS && <p className="note">{w.needMore}</p>}
            <button className="primary big" disabled={seats.length < MIN_SEATS} onClick={() => void run({ type: 'start' })}>{w.start}</button>
          </> : host?.online ? <p className="note">{w.waitHost(host.name)}</p>
            : <button className="quiet" onClick={() => void run({ type: 'become-host' })}>{w.becomeHost}</button>}
        </footer>
      </main>
    </div>
  );
}
