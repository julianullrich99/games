import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { avatarArt, type GameUiProps, type PlayerInfo, type TFunction } from '@games/shared';
import { avatarColor } from '@games/ui';
import { cardsEn, explainSteps } from '../shared/explain';
import type { RoundType, SwAction, SwView } from '../shared/types';
import './theme.css';

export type Props = GameUiProps<SwView, SwAction>;

export const art = (name: string) => new URL(`./art/${name}.webp`, import.meta.url).href;

/** The picture of every explanation step (same order as shared/explain.ts) */
const STEP_ART: Record<RoundType, string[]> = {
  clueless: ['x-secret', 'x-speak', 'x-mask', 'x-point', 'x-loot'],
  lies: ['x-type', 'x-cards', 'x-seat', 'x-loot'],
  expert: ['x-experts', 'x-talk', 'x-suitcase', 'x-search', 'x-loot'],
};

export const typeOf = (view: SwView): RoundType => view.plan[view.round] ?? view.plan[view.plan.length - 1] ?? 'lies';

export function stepOf(view: SwView, t: TFunction) {
  const type = typeOf(view);
  const steps = explainSteps(type, view.variant);
  const i = Math.min(view.beat, steps.length - 1);
  const en = t('lang') === 'en' ? cardsEn(type, view.variant)[i] : null;
  const step = en ? { title: en.title, points: steps[i].points?.map((p, k) => ({ n: p.n, for: en.points?.[k] ?? p.for })) } : steps[i];
  return { step, index: i, total: steps.length, art: art(STEP_ART[type][i]) };
}

/** The room turns into a night in the city: platform chrome in the game's colours */
export function useNoirBody(): void {
  useEffect(() => {
    document.body.classList.add('sw-noir');
    return () => document.body.classList.remove('sw-noir');
  }, []);
}

export function useNow(serverTime: () => number, ms = 200): number {
  const [now, setNow] = useState(serverTime);
  useEffect(() => {
    const id = setInterval(() => setNow(serverTime()), ms);
    return () => clearInterval(id);
  }, [serverTime, ms]);
  return now;
}

/** The clock of an input phase: it stands still until `startsAt` */
export function clockOf(view: SwView, now: number): { seconds: number; share: number; running: boolean } | null {
  if (view.startsAt === null || !view.phaseMs) return null;
  const left = view.paused ? view.paused.remaining : view.deadline === null ? null : view.deadline - now;
  if (left === null) return null;
  const ms = Math.min(view.phaseMs, Math.max(0, left));
  return { seconds: Math.ceil(ms / 1000), share: ms / view.phaseMs, running: !view.paused && now >= view.startsAt };
}

export const nameOf = (view: SwView, id: string) => view.players.find(p => p.id === id)?.name ?? '?';
export const isIn = (view: SwView, me: string | null): me is string => !!me && view.players.some(p => p.id === me);
export const names = (view: SwView, ids: string[]) => ids.map(id => nameOf(view, id)).join(', ');

/** "Anna", "Anna und Ben", "Anna, Ben und Cleo" */
export function listNames(view: SwView, ids: string[], t: TFunction): string {
  const all = ids.map(id => nameOf(view, id));
  return all.length < 2 ? all[0] ?? '' : `${all.slice(0, -1).join(', ')} ${t('and')} ${all[all.length - 1]}`;
}

export function rank(view: SwView, scores: Record<string, number>): Array<{ id: string; score: number; place: number }> {
  return view.players
    .map(p => ({ id: p.id, score: scores[p.id] ?? 0, place: 1 + view.players.filter(o => (scores[o.id] ?? 0) > (scores[p.id] ?? 0)).length }))
    .sort((a, b) => b.score - a.score);
}

/** The character's square picture (or its emoji / initial on a colour) */
export function Face({ view, players, id, className = '' }: { view: SwView; players: PlayerInfo[]; id: string; className?: string }) {
  const name = nameOf(view, id);
  const avatar = players.find(p => p.id === id)?.avatar;
  const src = avatarArt(avatar);
  return (
    <span className={`sw-face ${className}`} style={src ? undefined : { background: avatarColor(name) }}>
      {src ? <img src={src} alt="" draggable={false} /> : <b>{avatar || name.trim().charAt(0).toUpperCase()}</b>}
    </span>
  );
}

/**
 * Lettering that always fits: the longest word decides, up to two lines.
 * `per` = width of the box in units of the font size at 1 (Special Elite ≈ 0.56 em per letter).
 */
export function fitName(name: string, width: number, max: number, lines = 2, em = 0.6): number {
  const longest = Math.max(...(name.match(/[^\s-]+-?/g) ?? [name]).map(w => w.length), Math.ceil(name.length / lines));
  return Math.min(max, width / (longest * em));
}

/** Police photo with the name in typewriter letters; `w` in cqw (TV) or rem (phone) */
export function Polaroid({ view, players, id, w, unit = 'cqw', tilt = 0, delay = 0, clip = false, dim = false, className = '', children }: {
  view: SwView; players: PlayerInfo[]; id: string; w: number; unit?: 'cqw' | 'rem'; tilt?: number; delay?: number; clip?: boolean; dim?: boolean; className?: string; children?: ReactNode;
}) {
  const name = nameOf(view, id);
  const style = {
    '--w': `${w}${unit}`, '--tilt': `${tilt}deg`, animationDelay: `${delay}s`,
    '--name': `${fitName(name, w * 0.9, w * 0.17)}${unit}`,
  } as CSSProperties;
  return (
    <span className={`sw-polaroid ${dim ? 'dim' : ''} ${className}`} style={style}>
      {clip && <i className="sw-clip" aria-hidden />}
      <Face view={view} players={players} id={id} />
      <span className="sw-polaroid-name">{name}</span>
      {children}
    </span>
  );
}

/** Small round heads: voters on a card, who is still missing */
export function Heads({ view, players, ids, size, unit = 'cqw', delay = 0, step = 0.08 }: { view: SwView; players: PlayerInfo[]; ids: string[]; size: number; unit?: 'cqw' | 'rem'; delay?: number; step?: number }) {
  return (
    <span className="sw-heads" style={{ '--h': `${size}${unit}` } as CSSProperties}>
      {ids.map((id, i) => <span key={id} className="sw-head sw-drop" style={{ animationDelay: `${delay + i * step}s` }}><Face view={view} players={players} id={id} /></span>)}
    </span>
  );
}

export function Stamp({ children, tone = 'red', delay = 0, className = '', tilt = -8 }: { children: ReactNode; tone?: 'red' | 'green' | 'amber' | 'grey'; delay?: number; className?: string; tilt?: number }) {
  return <span className={`sw-stamp ${tone} ${className}`} style={{ animationDelay: `${delay}s`, '--tilt': `${tilt}deg` } as CSSProperties}><span>{children}</span></span>;
}

/** Red paper confetti and gold for the winner (transform/opacity only) */
export function Shower({ n = 60 }: { n?: number }) {
  const [bits] = useState(() => Array.from({ length: n }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 3, dur: 3.2 + Math.random() * 2.6, turn: Math.random() * 900 - 450,
    color: ['#e8b64c', '#d7263d', '#f4ead2', '#f7d58a'][i % 4], w: 0.6 + Math.random() * 0.7,
  })));
  return (
    <span className="sw-shower" aria-hidden>
      {bits.map((b, i) => <i key={i} style={{ left: `${b.left}%`, background: b.color, width: `${b.w}em`, height: `${b.w * 0.5}em`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, '--turn': `${b.turn}deg` } as CSSProperties} />)}
    </span>
  );
}
