import { homesOf, type View } from '../shared/game.ts';
import type { RoomView } from '../shared/protocol.ts';
import { Icon, Mark, Sheet } from './bits.tsx';
import { useWords } from './words.ts';

export function Result({ room, game, onClose, again }: { room: RoomView; game: View; onClose: () => void; again: () => void }) {
  const w = useWords();
  const winner = game.winner!;
  const order = room.seats.map((_, i) => i).sort((a, b) => Number(b === winner) - Number(a === winner) || game.others[b].points - game.others[a].points);
  const rolls = game.rolls.slice(2);
  const most = Math.max(1, ...rolls);
  return (
    <Sheet title={game.me === winner ? w.youWin : w.wins(room.seats[winner].name)} onClose={onClose} wide>
      <div className="columns">
        <section>
          <ol className="ranking">
            {order.map((s) => {
              const homes = homesOf(game, s);
              const marks = game.revealed?.[s].filter((c) => c === 'landmark').length ?? 0;
              return (
                <li key={s} className={s === winner ? 'winner' : undefined}>
                  <Mark colour={room.seats[s].colour} size={30} /><span className="name">{room.seats[s].name}</span>
                  <span className="facts">
                    <span title={w.build.cabin}><Icon name="cabin" size={16} />{homes.filter(([, h]) => !h.town).length}</span>
                    <span title={w.build.town}><Icon name="town" size={16} />{homes.filter(([, h]) => h.town).length}</span>
                    {marks > 0 && <span title={w.cards.landmark}><Icon name="landmark" size={16} />{marks}</span>}
                    {game.longest?.seat === s && <span className="award" title={w.longest}><Icon name="road" size={16} /></span>}
                    {game.watch === s && <span className="award" title={w.watch}><Icon name="lookout" size={16} /></span>}
                  </span>
                  <span className="points">{game.others[s].points}</span>
                </li>
              );
            })}
          </ol>
        </section>
        <section>
          <h3>{w.diceStats}</h3>
          <div className="bars">{rolls.map((n, i) => <span key={i}><small>{n}</small><i style={{ height: `calc((100% - 42px) * ${n / most})` }} /><b className={i === 4 || i === 6 ? 'hot' : undefined}>{i + 2}</b></span>)}</div>
        </section>
      </div>
      <footer>
        {room.me?.host && <button className="primary big" onClick={again}>{w.again}</button>}
        <button className="quiet" onClick={onClose}>{w.lookAtBoard}</button>
      </footer>
    </Sheet>
  );
}
