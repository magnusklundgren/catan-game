import type { ReactNode } from 'react';
import { hand, type Entry, type Hand, type View } from '../shared/game.ts';
import type { SeatInfo } from '../shared/protocol.ts';
import { Goods, GoodsIcon } from './bits.tsx';
import { useWords } from './words.ts';

export const Who = ({ seat }: { seat: SeatInfo }) => <b className="who-name"><i className={`dot c${seat.colour}`} />{seat.name}</b>;
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
/** Two dice as you would see them on a table, and what they add up to. */
export const DiceFaces = ({ dice, size = 18 }: { dice: [number, number]; size?: number }) => (
  <span className="dice" role="img" aria-label={`${dice[0]} + ${dice[1]} = ${dice[0] + dice[1]}`}>
    {dice.map((d, i) => (
      <svg key={i} width={size} height={size} viewBox="0 0 24 24" className={i ? 'blue' : undefined}>
        <rect x="1" y="1" width="22" height="22" rx="5.5" />
        {PIPS[d].map((p) => <circle key={p} cx={6.4 + (p % 3) * 5.6} cy={6.4 + Math.floor(p / 3) * 5.6} r="2.3" />)}
      </svg>
    ))}
    <b>{dice[0] + dice[1]}</b>
  </span>
);

/** One line of history in words and pictures. Null if it isn't worth a line. */
export function useLine(seats: SeatInfo[]) {
  const w = useWords();
  const t = w.log;
  return (e: Entry): ReactNode => {
    const who = <Who seat={seats[e.seat]} />;
    const other = e.other !== undefined && <Who seat={seats[e.other]} />;
    switch (e.type) {
      case 'cabin': case 'town': case 'road': case 'buy': case 'fog': case 'longest': case 'watch': case 'win':
        return <>{who} {t[e.type]}</>;
      case 'longest-lost': return t.longestLost;
      case 'roll': case 'start-goods': {
        const by = new Map<number, Hand>();
        for (const g of e.gains ?? []) {
          const h = by.get(g.seat) ?? hand();
          h[g.resource] += g.count;
          by.set(g.seat, h);
        }
        if (e.type === 'start-goods') return <>{who} {t.start} {[...by.values()].map((h, i) => <Goods key={i} hand={h} size={17} />)}</>;
        return <>{who} {t.roll} <DiceFaces dice={e.dice!} />
          {e.gains && <span className="gains">{by.size ? [...by].map(([s, h]) => <span key={s}><i className={`dot c${seats[s].colour}`} /><Goods hand={h} size={17} /></span>) : t.nothing}</span>}</>;
      }
      case 'steal': return <>{who} {t.stole} {other}{e.secret && <> <GoodsIcon kind={e.secret} size={17} /></>}</>;
      case 'discard': return <>{who} {t.discard} <Goods hand={e.give!} size={17} /></>;
      case 'trade': return <>{who} {t.trade} <Goods hand={e.give!} size={17} /> {t.with} {other} {t.forGoods} <Goods hand={e.want!} size={17} /></>;
      case 'bank': return <>{who} {t.bank} <Goods hand={e.give!} size={17} /> {t.forGoods} <Goods hand={e.want!} size={17} /></>;
      case 'play': return <>{who} {t.played} <b>{w.cards[e.card!]}</b>
        {e.card === 'levy' && <> {t.levyGot} <Goods hand={hand({ [e.resource!]: e.count })} size={17} />{!e.count && ' 0'}</>}
        {e.card === 'harvest' && <> <Goods hand={e.give!} size={17} /></>}</>;
      case 'short': return <>{t.short} <GoodsIcon kind={e.resource!} size={17} /></>;
      default: return null;
    }
  };
}

export function History({ game, seats, last }: { game: View; seats: SeatInfo[]; last?: number }) {
  const line = useLine(seats);
  const rows = game.log.toReversed().map((e) => [e.n, line(e)] as const).filter(([, text]) => text);
  return <ol className="history">{rows.slice(0, last).map(([n, text]) => <li key={n}>{text}</li>)}</ol>;
}
