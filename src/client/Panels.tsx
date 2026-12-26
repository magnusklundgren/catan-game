import { useState } from 'react';
import { RESOURCES } from '../shared/board.ts';
import { COST, covers, hand, rates, total, type Action, type Card, type Hand, type View } from '../shared/game.ts';
import type { RoomView } from '../shared/protocol.ts';
import { CARD_ICON, Goods, GoodsIcon, Icon, Mark, Sheet, Stepper } from './bits.tsx';
import { useWords, type Words } from './words.ts';

type Act = (a: Action) => Promise<string | null>;

function Composer({ game, start, action, cap }: { game: View; start?: { give: Hand; get: Hand }; action: (give: Hand, get: Hand) => React.ReactNode; cap?: string }) {
  const w = useWords();
  const [give, setGive] = useState(start?.give ?? hand());
  const [get, setGet] = useState(start?.get ?? hand());
  const have = game.mine!.hand;
  const rate = rates(game, game.me!);
  return (
    <>
      <div className="sides">
        <div><h3>{w.t.give}{cap && <small>{cap}</small>}</h3><Stepper value={give} onChange={setGive} max={(r) => (get[r] ? 0 : have[r])} idle={(r) => (cap ? `${rate[r]}:1` : null)} /></div>
        <div><h3>{w.t.get}</h3><Stepper value={get} onChange={setGet} max={(r) => (give[r] ? 0 : 9)} /></div>
      </div>
      <div className="row wrap end">{action(give, get)}</div>
    </>
  );
}

/** Can the bank do this in one or more swaps? Returns the swaps. */
function bankSwaps(game: View, give: Hand, get: Hand): Action[] | null {
  const rate = rates(game, game.me!);
  const paid = RESOURCES.flatMap((r) => (give[r] % rate[r] ? [null] : Array<typeof r>(give[r] / rate[r]).fill(r)));
  const wanted = RESOURCES.flatMap((r) => Array<typeof r>(get[r]).fill(r));
  if (!paid.length || paid.includes(null) || paid.length !== wanted.length || !covers(game.bank, get)) return null;
  return paid.map((r, i) => ({ type: 'bank', give: r!, get: wanted[i] }));
}

export function TradePanel({ game, act, busy, onClose }: { game: View; act: Act; busy: boolean; onClose: () => void }) {
  const w = useWords();
  return (
    <div className="panel trade">
      <header><h2>{w.trade}</h2><button className="plain" aria-label={w.close} onClick={onClose}><Icon name="close" /></button></header>
      <Composer game={game} cap={w.t.bankHint} action={(give, get) => {
        const swaps = bankSwaps(game, give, get);
        return <>
          <button className="quiet" disabled={busy || !swaps} onClick={() => void (async () => {
            for (const s of swaps!) if (await act(s)) return;
            onClose();
          })()}>{w.t.bank}</button>
          <button className="primary" disabled={busy || !total(give) || !total(get)} onClick={() => void act({ type: 'offer', give, want: get })}>{w.t.ask}</button>
        </>;
      }} />
    </div>
  );
}

export function OfferPanel({ game, room, act, busy }: { game: View; room: RoomView; act: Act; busy: boolean }) {
  const w = useWords();
  const [countering, setCountering] = useState(0);
  const { me } = game;
  const main = game.offers.find((o) => o.to === null);
  if (!main) return null;
  const name = (s: number) => room.seats[s].name;
  const mine = main.from === me;
  const counters = game.offers.filter((o) => o.to !== null);
  const answered = me !== null && (main.replies[me] || counters.some((o) => o.from === me));
  const colour = (s: number) => <Mark colour={room.seats[s].colour} size={22} />;

  if (!mine && me !== null && countering === main.id && !answered) {
    return (
      <div className="panel trade">
        <header><h2>{w.t.counter}</h2><button className="plain" aria-label={w.close} onClick={() => setCountering(0)}><Icon name="close" /></button></header>
        <Composer game={game} start={{ give: covers(game.mine!.hand, main.want) ? main.want : hand(), get: main.give }} action={(give, get) => (
          <button className="primary" disabled={busy || !total(give) || !total(get)} onClick={() => void act({ type: 'counter', give, want: get }).then(() => setCountering(0))}>{w.t.sendCounter}</button>
        )} />
      </div>
    );
  }
  return (
    <div className="panel offer">
      <header>
        <h2>{mine ? w.t.yours : <>{colour(main.from)} {w.t.offers(name(main.from))}</>}</h2>
        {mine && <button className="quiet small" disabled={busy} onClick={() => void act({ type: 'withdraw', offer: main.id })}>{w.t.withdraw}</button>}
      </header>
      <p className="swap">
        <span>{mine ? w.t.give : me === null ? w.t.theyGive : w.t.get}<Goods hand={main.give} size={30} /></span><Icon name="trade" size={24} />
        <span>{mine ? w.t.get : me === null ? w.t.theyGet : w.t.give}<Goods hand={main.want} size={30} /></span>
      </p>
      <ul className="replies">
        {room.seats.map((_, s) => {
          if (s === main.from) return null;
          const counter = counters.find((o) => o.from === s);
          const reply = main.replies[s];
          return (
            <li key={s} className={counter ? 'counter' : reply}>
              {colour(s)}<span>{name(s)}</span>
              {counter ? <>
                <span className="swap small"><Goods hand={counter.give} size={20} /> {w.t.for} <Goods hand={counter.want} size={20} /></span>
                {mine && <button className="primary small" disabled={busy || !covers(game.mine!.hand, counter.want)} onClick={() => void act({ type: 'deal', offer: counter.id, with: s })}>{w.t.accept}</button>}
              </> : mine && reply === 'yes'
                ? <button className="primary small" disabled={busy || !covers(game.mine!.hand, main.give)} onClick={() => void act({ type: 'deal', offer: main.id, with: s })}>{w.t.tradeWith(name(s))}</button>
                : <em>{reply === 'yes' ? w.t.yes : reply === 'no' ? w.t.no : w.t.thinking}</em>}
            </li>
          );
        })}
      </ul>
      {!mine && me !== null && (answered ? <p className="note">{w.t.answered}</p> : (
        <div className="row wrap end">
          <button className="quiet" disabled={busy} onClick={() => void act({ type: 'reply', offer: main.id, answer: 'no' })}>{w.t.decline}</button>
          <button className="quiet" disabled={busy || !total(game.mine!.hand)} onClick={() => setCountering(main.id)}>{w.t.counter}</button>
          <button className="primary" disabled={busy || !covers(game.mine!.hand, main.want)} onClick={() => void act({ type: 'reply', offer: main.id, answer: 'yes' })}>{w.t.accept}</button>
        </div>
      ))}
    </div>
  );
}

/** What can be done with a kind of card right now. */
function cardState(game: View, card: Card, w: Words): { ready: boolean; text: string } {
  if (card === 'landmark') return { ready: false, text: w.onePoint };
  if (!game.mine!.cards.some((c) => c.card === card && c.turn < game.turn)) return { ready: false, text: w.nextTurn };
  if (game.active !== game.me || (game.phase !== 'main' && game.phase !== 'roll')) return { ready: false, text: w.onTurn };
  return game.playedCard ? { ready: false, text: w.oneCard } : { ready: true, text: w.playable };
}

/** The cards you own, always in sight. */
export function MyCards({ game, open }: { game: View; open: (card: Card) => void }) {
  const w = useWords();
  const cards = game.mine!.cards;
  if (!cards.length) return null;
  return (
    <section className="my-cards" aria-label={w.yourCards}>
      <h3>{w.yourCards}</h3>
      <div>
        {[...new Set(cards.map((c) => c.card))].map((k) => {
          const n = cards.filter((c) => c.card === k).length;
          const { ready, text } = cardState(game, k, w);
          return (
            <button key={k} className={`own ${k}${ready ? ' ready' : ''}`} onClick={() => open(k)} title={w.cardText[k]}>
              <span className="face"><Icon name={CARD_ICON[k]} size={22} />{n > 1 && <i>{n}</i>}</span>
              <span className="what"><b>{w.cards[k]}</b><small>{text}</small></span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function BigCard({ card }: { card: Card }) {
  const w = useWords();
  return <div className={`big-card ${card}`}><span className="face"><Icon name={CARD_ICON[card]} size={64} /></span><h3>{w.cards[card]}</h3><p>{w.cardText[card]}</p></div>;
}

/** Shown when you buy a card, so you never have to look for what you got. */
export function DrewSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  const w = useWords();
  return (
    <Sheet title={w.drew} onClose={onClose}>
      <BigCard card={card} />
      <p className="note">{card === 'landmark' ? w.drewPoint : w.drewNote}</p>
      <button className="primary big" autoFocus onClick={onClose}>{w.gotIt}</button>
    </Sheet>
  );
}

export function CardSheet({ card, game, act, live, onClose }: { card: Card; game: View; act: Act; live: boolean; onClose: () => void }) {
  const w = useWords();
  const [open, setOpen] = useState(false);
  const [take, setTake] = useState(hand);
  const { ready, text } = cardState(game, card, w);
  const can = ready && live;
  const run = async (a: Action) => {
    if (!(await act(a))) onClose();
  };
  if (open && card === 'harvest') {
    return (
      <Sheet title={w.harvestTitle} onClose={() => setOpen(false)}>
        <Stepper value={take} onChange={setTake} max={(r) => Math.min(game.bank[r], take[r] + 2 - total(take))} />
        <button className="primary big" disabled={!can || total(take) !== Math.min(2, total(game.bank))} onClick={() => void run({ type: 'play', card, take })}>{w.take}</button>
      </Sheet>
    );
  }
  if (open && card === 'levy') {
    return (
      <Sheet title={w.levyTitle} onClose={() => setOpen(false)}>
        <div className="row wrap">{RESOURCES.map((r) => <button key={r} className="quiet person" disabled={!can} onClick={() => void run({ type: 'play', card, resource: r })}><GoodsIcon kind={r} size={30} />{w.goods[r]}</button>)}</div>
      </Sheet>
    );
  }
  return (
    <Sheet title={w.yourCards} onClose={onClose}>
      <BigCard card={card} />
      {ready
        ? <button className="primary big" disabled={!can} onClick={() => (card === 'harvest' || card === 'levy' ? setOpen(true) : card !== 'landmark' && void run({ type: 'play', card }))}>{w.play}</button>
        : <p className="note">{text}</p>}
    </Sheet>
  );
}

export function Help({ game, onClose }: { game: View; onClose: () => void }) {
  const w = useWords();
  const r = w.rules;
  return (
    <Sheet title={r.title} onClose={onClose} wide>
      <p className="lead">{r.goal} ({game.target} {w.points})</p>
      <div className="columns">
        <section>
          <ol className="steps">{r.turn.map((t) => <li key={t}>{t}</li>)}</ol>
          <p>{r.seven}{game.friendly && ` ${w.friendlyNote}`}</p>
          <p>{r.bank}</p>
          {game.players > 4 && <p>{r.six}</p>}
        </section>
        <section>
          <h3>{r.costs}</h3>
          <ul className="facts-list">{(['road', 'cabin', 'town', 'card'] as const).map((b) => <li key={b}>{w.build[b]}<Goods hand={COST[b]} size={20} /></li>)}</ul>
          <h3>{r.points}</h3>
          <ul className="facts-list"><li>{r.cabin1}<b>1</b></li><li>{r.town2}<b>2</b></li><li>{r.long}<b>2</b></li><li>{r.watch}<b>2</b></li><li>{r.landmark}<b>1</b></li></ul>
        </section>
      </div>
      <ul className="deck compact">{(['lookout', 'builders', 'harvest', 'levy'] as const).map((k) => <li key={k} className={k}><Icon name={CARD_ICON[k]} size={26} /><div><h3>{w.cards[k]}</h3><p>{w.cardText[k]}</p></div></li>)}</ul>
      <p className="note keys">{r.keys}</p>
    </Sheet>
  );
}
