import { useContext, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { PlayerInfo, TFunction } from '@games/shared';
import { Avatar } from '@games/ui';
import type { SpruchView } from '../shared/types';
import { colourOf } from './parts';
import { Late, useMoments } from './sync';

/*
 * The points between two rounds, as a little race: the old scores, what the round brought,
 * counting up, then the rows overtake each other and the leader gets the crown.
 */

/** ms after the scene began: gains pop up, count, overtake, crown (sounds: useShowAudio) */
export const STANDINGS_AT = { gains: 900, count: 1500, move: 2900, lead: 4000 } as const;
const MOMENTS = [STANDINGS_AT.gains, STANDINGS_AT.count, STANDINGS_AT.move, STANDINGS_AT.lead];
const COUNT_MS = 1100;

type Scores = Record<string, number>;
const of = (s: Scores, id: string) => s[id] ?? 0;

/** Player ids, best first; a tie keeps the order of `then` */
function order(view: SpruchView, scores: Scores, then?: string[]): string[] {
  const ids = then ?? view.players.map(p => p.id);
  return [...ids].sort((a, b) => of(scores, b) - of(scores, a));
}
const placeOf = (view: SpruchView, scores: Scores, id: string) => 1 + view.players.filter(p => of(scores, p.id) > of(scores, id)).length;

/** Did anybody overtake somebody in the round that just ended? */
export function hasOvertaking(view: SpruchView): boolean {
  const before = order(view, view.before ?? {});
  return order(view, view.scores, before).some((id, i) => before[i] !== id);
}

function useRace(view: SpruchView) {
  const at = useMoments(MOMENTS);
  const old = view.before ?? view.scores;
  const before = useMemo(() => order(view, old), [view.players, old]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = useMemo(() => order(view, view.scores, before), [view.players, view.scores, before]); // eslint-disable-line react-hooks/exhaustive-deps
  // The numbers run while counting (a screen that came late joins them where they are)
  const late = useContext(Late);
  const [begin] = useState(() => Date.now() - late);
  const [share, setShare] = useState(0);
  const counting = at === 2;
  useEffect(() => {
    if (!counting) return;
    const run = () => setShare(Math.max(0, Math.min(1, (Date.now() - begin - STANDINGS_AT.count) / COUNT_MS)));
    run();
    const id = setInterval(run, 60);
    return () => clearInterval(id);
  }, [counting, begin]);
  const part = at < 2 ? 0 : at > 2 ? 1 : 1 - (1 - share) ** 2;
  const moved = at >= 3;
  return {
    before, after, moved,
    gains: at >= 1,
    counted: at >= 2,
    crown: at >= 4,
    order: moved ? after : before,
    score: (id: string) => Math.round(of(old, id) + (of(view.scores, id) - of(old, id)) * part),
    gain: (id: string) => of(view.scores, id) - of(old, id),
    place: (id: string) => placeOf(view, moved ? view.scores : old, id),
    climbed: (id: string) => placeOf(view, old, id) - placeOf(view, view.scores, id),
    leads: (id: string) => of(view.scores, id) > 0 && placeOf(view, view.scores, id) === 1,
  };
}

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

/** The rows of the race; sizes in `em` of the board (TV: --u, phone: rem) */
function Board({ view, players, t, race, rows, cols, width, height, gap, avatar, tight = false }: {
  view: SpruchView; players: PlayerInfo[]; t: TFunction; race: ReturnType<typeof useRace>;
  rows: number; cols: number; width: number; height: number; gap: number; avatar: number;
  /** Half a phone wide: name and points only (the own gain is on the card above) */
  tight?: boolean;
}) {
  const max = Math.max(1, ...view.players.map(p => of(view.scores, p.id)), ...view.players.map(p => of(view.before ?? {}, p.id)));
  return (
    <ol className={`sr-board ${tight ? 'tight' : ''}`} style={{ width: `${cols * width + (cols - 1) * gap}em`, height: `${rows * height}em` }}>
      {race.before.map(id => view.players.find(p => p.id === id)!).map((p, start) => {
        const i = race.order.indexOf(p.id);
        const up = race.climbed(p.id);
        const gain = race.gain(p.id);
        const lead = race.crown && race.leads(p.id);
        return (
          <li key={p.id} className={`sr-lane ${lead ? 'lead' : ''} ${race.moved && up > 0 ? 'up' : ''} ${p.id === view.me ? 'me' : ''}`}
            style={{ width: `${width}em`, height: `${height}em`, zIndex: up > 0 ? 2 : 1, opacity: p.away ? 0.55 : 1, transform: `translate(${Math.floor(i / rows) * (width + gap)}em, ${(i % rows) * height}em)` }}>
            <span className="sr-lane-in sr-rise" style={{ '--row': `${height}em`, animationDelay: `${0.1 + start * 0.04}s` } as CSSProperties}>
              <span className="sr-lane-fill" style={{ background: colourOf(view, p.id), transform: `scaleX(${Math.max(0.02, race.score(p.id) / max)})` }} />
              <b className="sr-lane-place">{race.place(p.id)}</b>
              <Avatar name={p.name} avatar={players.find(x => x.id === p.id)?.avatar} size={avatar} />
              <b className="sr-lane-name">{p.name}</b>
              {lead && !tight && <span className="sr-lane-crown sr-pop" aria-hidden>👑</span>}
              {race.moved && up > 0 && !tight && <span className="sr-lane-up sr-pop" aria-label={t('climbed', { n: up })}>▲{up}</span>}
              {race.gains && gain !== 0 && !tight && <span className={`sr-lane-gain sr-pop ${gain < 0 ? 'minus' : ''}`} style={{ animationDelay: `${start * 0.03}s` }}>{signed(gain)}</span>}
              <b className="sr-lane-score">{race.score(p.id)}</b>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** TV px of the board's unit: 1/100 of a 16:9 screen */
function useUnit(): number {
  const read = () => Math.min(window.innerWidth, (window.innerHeight * 16) / 9) / 100;
  const [u, setU] = useState(read);
  useEffect(() => {
    const on = () => setU(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return u;
}

export function TvStandings({ view, players, t }: { view: SpruchView; players: PlayerInfo[]; t: TFunction }) {
  const race = useRace(view);
  const u = useUnit();
  const n = view.players.length;
  const cols = n > 10 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const height = Math.min(6.4, 39 / rows);
  const leaders = race.after.filter(race.leads);
  const top = leaders.length ? view.players.find(p => p.id === leaders[0]) : undefined;
  return (
    <div className="sr-standings" style={{ fontSize: `${u}px` }}>
      {/* The left side stays free below: that's where Ronny talks */}
      <div className="sr-standings-side">
        <h2 className="sr-headline sr-pop">{t('standings')}</h2>
        <span className="sr-standings-sub sr-rise">{t('after_round', { n: view.round + 1, total: view.rounds.length })}</span>
        {race.crown && top && (
          <div className="sr-top sr-pop">
            {leaders.length === 1 && <span className="sr-top-face"><Avatar name={top.name} avatar={players.find(p => p.id === top.id)?.avatar} size={Math.round(u * 5)} /></span>}
            <span className="min-w-0"><small>{t('in_lead')}</small><b>{leaders.length > 1 ? t('tie_n', { n: leaders.length }) : top.name}</b></span>
          </div>
        )}
      </div>
      <Board view={view} players={players} t={t} race={race} rows={rows} cols={cols} width={cols > 1 ? 33.5 : 64} height={height} gap={1} avatar={Math.round(u * height * 0.6)} />
    </div>
  );
}

/** Phone: the own place first, then everyone */
export function PhoneStandings({ view, players, t }: { view: SpruchView; players: PlayerInfo[]; t: TFunction }) {
  const race = useRace(view);
  const n = view.players.length;
  const me = view.players.find(p => p.id === view.me);
  const [width] = useState(() => Math.min(window.innerWidth - 32, 480) / 16);
  const cols = n > 10 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  return (
    <div className="flex flex-col items-center gap-4">
      <h2 className="sr-headline sr-pop text-3xl">{t('standings')}</h2>
      {me && (
        <div className="sr-mine sr-pop">
          <span className="sr-mine-place" key={race.place(me.id)}><small>{t('place')}</small><b className="sr-pop">{race.place(me.id)}</b></span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <b className="sr-mine-score">{race.score(me.id)}</b>
              {race.gains && race.gain(me.id) !== 0 && <b className={`sr-mine-gain sr-pop ${race.gain(me.id) < 0 ? 'minus' : ''}`}>{signed(race.gain(me.id))}</b>}
            </span>
            <span className="text-sm font-bold leading-snug">{race.moved ? distance(view, me.id, t) : t('counting')}</span>
          </span>
        </div>
      )}
      <Board view={view} players={players} t={t} race={race} rows={rows} cols={cols} width={cols > 1 ? (width - 0.4) / 2 : width} height={cols > 1 ? 2.6 : 3} gap={0.4} avatar={cols > 1 ? 22 : 28} tight={cols > 1} />
    </div>
  );
}

/** How far it is to the next one in front (or, for the leader, behind) */
export function distance(view: SpruchView, me: string, t: TFunction): string {
  const mine = of(view.scores, me);
  const others = view.players.filter(p => p.id !== me);
  const ahead = others.filter(p => of(view.scores, p.id) > mine).sort((a, b) => of(view.scores, a.id) - of(view.scores, b.id))[0];
  if (ahead) return t('behind', { n: of(view.scores, ahead.id) - mine, name: ahead.name });
  const next = others.sort((a, b) => of(view.scores, b.id) - of(view.scores, a.id))[0];
  if (!next) return '';
  const lead = mine - of(view.scores, next.id);
  return lead === 0 ? t('level', { name: next.name }) : t('ahead', { n: lead, name: next.name });
}
