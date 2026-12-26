import './oldName.ts';
import '@fontsource-variable/outfit';
import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Backdrop } from './Backdrop.tsx';
import { useConnection } from './connection.ts';
import { Lobby } from './Lobby.tsx';
import { TableScreen } from './Table.tsx';
import { firstLang, Language, useWords, type Lang } from './words.ts';
import './app.css';

function Front({ toggle }: { toggle: () => void }) {
  const w = useWords();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const answer = await fetch('/api/rooms', { method: 'POST', headers: { 'x-sheepville': '1' } });
      if (!answer.ok) throw new Error(String(answer.status));
      location.href = `/r/${((await answer.json()) as { code: string }).code}`;
    } catch {
      setError(w.cantCreate);
    } finally {
      // Also after success: Back can bring this page back exactly as it was left.
      setBusy(false);
    }
  };
  const open = (e: FormEvent) => {
    e.preventDefault();
    // Someone may well paste the whole link.
    const found = code.trim().toLowerCase().match(/([a-z0-9]{8})\/?$/);
    if (found) location.href = `/r/${found[1]}`;
    else setError(w.noRoom);
  };
  return (
    <div className="front">
      <button className="corner chip" onClick={toggle}>{w.language}</button>
      <main className="card">
        <h1>Sheepville</h1>
        <p>{w.tagline}</p>
        <button className="primary big" onClick={() => void create()} disabled={busy}>{w.newGame}</button>
        <form onSubmit={open}>
          <label htmlFor="code">{w.haveLink}</label>
          <div className="row"><input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder={w.code} autoComplete="off" autoCapitalize="none" spellCheck={false} /><button className="quiet">{w.open}</button></div>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </main>
    </div>
  );
}

function RoomScreen({ code, toggle }: { code: string; toggle: () => void }) {
  const w = useWords();
  const connection = useConnection(code);
  const { room, online, gone } = connection;
  if (gone) {
    return <div className="front"><Backdrop /><main className="card"><h1>Sheepville</h1><p>{w.noRoom}</p><a className="primary big" href="/">{w.home}</a></main></div>;
  }
  if (!room) return <div className="front"><p className="chip">{w.connecting}</p></div>;
  return (
    <>
      {!online && <p className="lost" role="alert">{w.lost}</p>}
      {!room.me || room.stage === 'lobby'
        ? <><Backdrop /><Lobby room={room} send={connection.send} toggle={toggle} /></>
        : <TableScreen room={room} connection={connection} toggle={toggle} />}
    </>
  );
}

function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const toggle = () => setLang(lang === 'en' ? 'da' : 'en');
  const code = location.pathname.match(/^\/r\/([a-z0-9]+)\/?$/)?.[1];
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('sheepville-lang', lang);
  }, [lang]);
  return (
    <Language.Provider value={lang}>
      {code ? <RoomScreen code={code} toggle={toggle} /> : <><Backdrop /><Front toggle={toggle} /></>}
    </Language.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
