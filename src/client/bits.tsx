import { useEffect, useId, useRef, type ReactNode } from 'react';
import { RESOURCES, type Resource } from '../shared/board.ts';
import { type Card, type Hand } from '../shared/game.ts';
import { ICONS } from '../render/icons.ts';
import { PLAYER_COLOURS, RESOURCE_COLOUR } from '../render/palette.ts';
import { useWords } from './words.ts';

const MARKS: Record<(typeof PLAYER_COLOURS)[number]['mark'], ReactNode> = {
  circle: <circle cx="12" cy="12" r="5.6" />,
  plus: <path d="M9.9 5.5h4.200v4.400h4.400v4.200h-4.400v4.400H9.900v-4.400H5.500V9.900h4.400z" />,
  triangle: <path d="M12 5.500 18.600 17.500H5.400z" />,
  double: <path d="M6 7h12v3.600H6zM6 13.400h12V17H6z" />,
  bar: <path d="M5 10h14v4H5z" />,
  ring: <path fillRule="evenodd" d="M12 5.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13m0 3.600a2.900 2.900 0 1 1 0 5.800 2.900 2.900 0 0 1 0-5.800" />,
};
export function Mark({ colour, size = 24 }: { colour: number; size?: number }) {
  const c = PLAYER_COLOURS[colour];
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="7" fill={c.hex} stroke={c.id === 'white' ? '#9aa7b3' : 'none'} strokeWidth="1.5" />
      <g fill={c.id === 'white' ? '#2c3444' : '#fff'}>{MARKS[c.mark]}</g>
    </svg>
  );
}

export function GoodsIcon({ kind, size = 22 }: { kind: Resource; size?: number }) {
  const w = useWords();
  return (
    <svg className="goods-icon" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={w.goods[kind]}>
      <rect width="24" height="24" rx="6" fill={RESOURCE_COLOUR[kind]} />
      <path d={ICONS[kind]} fill="#fff" transform="translate(3.600 3.600) scale(.7)" />
    </svg>
  );
}
/** "2 timber, 1 clay" as pictures. */
export function Goods({ hand, size = 20 }: { hand: Hand; size?: number }) {
  return (
    <span className="goods">
      {RESOURCES.filter((r) => hand[r]).map((r) => (
        <span key={r}>{hand[r] > 1 && <b>{hand[r]}</b>}<GoodsIcon kind={r} size={size} /></span>
      ))}
    </span>
  );
}

/** A price: what you already have stands out, what you lack is only an outline. */
export function Price({ cost, have }: { cost: Hand; have: Hand }) {
  return (
    <span className="price">
      {RESOURCES.filter((r) => cost[r]).map((r) => <span key={r} className={have[r] < cost[r] ? 'lack' : undefined}>{cost[r] > 1 && <b>{cost[r]}</b>}<GoodsIcon kind={r} size={14} /></span>)}
    </span>
  );
}

const PATHS = {
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z', close: 'M5 6.400 6.400 5 12 10.600 17.600 5 19 6.400 13.400 12 19 17.600 17.600 19 12 13.400 6.400 19 5 17.600 10.600 12z',
  menu: 'M4 6h16v2.400H4zM4 10.800h16v2.400H4zM4 15.600h16V18H4z', sound: 'M4 9v6h4l5 4V5L8 9zM15.500 8.500v7a4 4 0 0 0 0-7zM15.500 4.500v2a6 6 0 0 1 0 11v2a8 8 0 0 0 0-15z',
  mute: 'M4 9v6h4l5 4V5L8 9zM16 9.400 17.400 8 19.500 10.100 21.600 8 23 9.400 20.900 11.500 23 13.600 21.600 15 19.500 12.900 17.400 15 16 13.600 18.100 11.500z',
  view: 'M12 2 21 7v10l-9 5-9-5V7zm0 2.400L6.200 7.600 12 10.900l5.800-3.300z', help: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m-1.200 15.500h2.400V20h-2.400zM12 5.500c2.500 0 4.200 1.500 4.200 3.700 0 2.600-2.900 3-2.900 5.200v1.100h-2.500v-1.400c0-3 2.800-3.200 2.800-4.900 0-.8-.6-1.400-1.600-1.400s-1.700.7-1.700 1.800H7.800c0-2.500 1.800-4.100 4.200-4.100',
  history: 'M12 3a9 9 0 1 1-8.500 6h2.600A6.600 6.600 0 1 0 12 5.400V3m-1 4h2v4.600l3.400 2-1 1.700L11 12.800z', trade: 'M7 4 2 9l5 5v-3.500h9v-3H7zM17 10v3.500H8v3h9V20l5-5z',
  road: 'M8.500 3h7L20 21H4zM11 5v3h2V5zm0 5.500V14h2v-3.500zm0 6V20h2v-3.500z', cabin: 'M12 3 2.500 11H5v9h5v-6h4v6h5v-9h2.500z', town: 'M6 2 2.500 7V21H12v-4h3v4h6.500v-9L17 8l-3.500 3V7H9.500zM5 9h2v3H5zm0 5h2v3H5z',
  card: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m6 5-3.500 5 3.500 5 3.500-5z', end: 'M5 4l9 8-9 8zM16 4h3v16h-3z', dice: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m3 3.500a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400m8 7.600a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400m-4-3.800a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400',
  hand: 'M4 6.500 13 4l4 14-9 2.500zM15 4.500l5 1.200L17.500 18z', check: 'M9.500 18.500 3.500 12.500 5.600 10.400 9.500 14.300 18.400 5.400 20.500 7.500z',
  lookout: 'M12 5C6.500 5 2.500 9.500 1.500 12c1 2.500 5 7 10.500 7s9.500-4.500 10.500-7C21.500 9.500 17.500 5 12 5m0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8m0 2.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600',
  builders: 'M3 17h18v3H3zM5 13h14v2.500H5zM11 3h2v3h4l-1 5H8L7 6h4z', harvest: 'M12 2c2 2 2 5 0 7-2-2-2-5 0-7M11 22V10h2v12zM14 14c0-3 2-5 5-5 0 3-2 5-5 5M10 14c0-3-2-5-5-5 0 3 2 5 5 5', levy: 'M9 2h6l-1.500 4h-3zM8.500 7h7c3 3 5 6 5 9.500 0 3-2 5-5 5h-7c-3 0-5-2-5-5 0-3.500 2-6.500 5-9.500',
  landmark: 'M12 1.500 15 8l7 .8-5.200 4.800L18.200 21 12 17.300 5.800 21l1.400-7.400L2 8.800 9 8z',
};
type IconName = keyof typeof PATHS;
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
export const CARD_ICON: Record<Card, IconName> = { lookout: 'lookout', builders: 'builders', harvest: 'harvest', levy: 'levy', landmark: 'landmark' };

/** Plus and minus for each kind of goods. */
export function Stepper({ value, max, onChange, note, idle }: { value: Hand; max: (r: Resource) => number; onChange: (h: Hand) => void; note?: (r: Resource) => ReactNode; /** Shown where the minus goes, until there is something to take away. */ idle?: (r: Resource) => ReactNode }) {
  const w = useWords();
  return (
    <div className="stepper">
      {RESOURCES.map((r) => {
        const top = max(r);
        const set = (n: number) => onChange({ ...value, [r]: n });
        return (
          <div key={r} className={value[r] ? 'on' : undefined}>
            <button className="pick" disabled={value[r] >= top} onClick={() => set(value[r] + 1)} aria-label={`${w.goods[r]} +1`}>
              <GoodsIcon kind={r} size={36} />
              <b>{value[r]}</b>
            </button>
            {value[r] ? <button className="less" onClick={() => set(value[r] - 1)} aria-label={`${w.goods[r]} −1`}>−</button> : <small className="less-room">{idle?.(r)}</small>}
            {note && <small>{note(r)}</small>}
          </div>
        );
      })}
    </div>
  );
}

export function Sheet({ title, onClose, children, wide }: { title: ReactNode; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  const w = useWords();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const id = useId();
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(before)) box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current?.();
    };
    // Tab must not reach the buttons behind.
    const keep = (e: FocusEvent) => {
      if (!(e.target as Element).closest('[role=dialog]')) box.current?.focus();
    };
    addEventListener('keydown', key);
    addEventListener('focusin', keep);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('focusin', keep);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`sheet${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={box}>
        <header><h2 id={id}>{title}</h2>{onClose && <button className="plain" onClick={onClose} aria-label={w.close}><Icon name="close" /></button>}</header>
        {children}
      </div>
    </div>
  );
}
