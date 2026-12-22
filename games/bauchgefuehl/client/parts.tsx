import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource/bagel-fat-one/latin-ext-400.css';
import '@fontsource-variable/rubik';
import '@fontsource/noto-emoji/700.css';
import { avatarArt, type GameUiProps, type PlayerId, type PlayerInfo } from '@games/shared';
import type { AwardId, BgAction, BgView, Reaction, RoundType } from '../shared/types';
import './theme.css';

/* Pieces the TV and the phones share: inks, faces, icons, halftone, texts that fit. */

export type Props = GameUiProps<BgView, BgAction>;
export type T = Props['t'];

export const ART = '/art/bauchgefuehl';
export const TYPE_ICON: Record<RoundType, string> = { scale: '🎯', who: '👀', blitz: '⚡', rank: '📋' };
export const AWARD_ICON: Record<AwardId, string> = { oracle: '🎯', reader: '🔮', book: '📖', riddle: '🗿', herd: '🐑', rebel: '🦄', sorter: '📏' };
export const REACTION_ICON: Record<Reaction, string> = { clap: '👏', laugh: '😂', heart: '❤', snail: '🐌', shock: '😱' };

export const nameOf = (view: BgView, id: PlayerId): string => view.players.find(p => p.id === id)?.name ?? '?';

/** Server time, ticking */
export function useNow(serverTime: () => number, everyMs = 100): number {
  const [now, setNow] = useState(serverTime);
  useEffect(() => {
    const id = setInterval(() => setNow(serverTime()), everyMs);
    return () => clearInterval(id);
  }, [serverTime, everyMs]);
  return now;
}

/** Turns true `ms` after `key` changed: the steps inside one moment of the show */
export function useAfter(ms: number, key: unknown): boolean {
  const [done, setDone] = useState<unknown>(undefined);
  useEffect(() => {
    const id = setTimeout(() => setDone(key), ms);
    return () => clearTimeout(id);
  }, [ms, key]);
  return done === key;
}

/** Time of an input phase: seconds left and the share of it (the clock waits for Ronny) */
export function timeLeft(view: BgView, now: number): { s: number; share: number } | null {
  if (view.deadline === null || view.clockFrom === null || !view.phaseMs) return null;
  const ms = Math.max(0, Math.min(view.phaseMs, view.deadline - Math.max(now, view.clockFrom)));
  return { s: Math.ceil(ms / 1000), share: ms / view.phaseMs };
}

// ── Type that fits ──────────────────────────────────────────────────────────

/** Lines a text needs at `perLine` characters (words are never broken: Infinity if one is too long) */
function linesFor(text: string, perLine: number): number {
  let lines = 1, used = 0;
  for (const word of text.split(/\s+/)) {
    if (word.length > perLine) return Infinity;
    if (used && used + 1 + word.length > perLine) { lines += 1; used = word.length; } else used += (used ? 1 : 0) + word.length;
  }
  return lines;
}

/** Biggest font size (em) up to `max` at which `text` fits `width` em in `lines` lines, never cut off */
export function fit(text: string, max: number, width: number, lines = 1, glyph = 0.59): number {
  let size = max;
  while (size > max * 0.2 && linesFor(text, width / (size * glyph)) > lines) size *= 0.96;
  return Math.round(size * 100) / 100;
}

/** A headline printed in two inks that never quite line up */
export function Riso({ children, className = '', style }: { children: string; className?: string; style?: CSSProperties }) {
  return <span className={`bg-riso ${className}`} data-t={children} style={style}>{children}</span>;
}

export function Emo({ children, className = '', style }: { children: string; className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={`bg-emo ${className}`} style={style}>{children}</span>;
}

const BLOBS = ['bg-blob-1', 'bg-blob-2', 'bg-blob-3', 'bg-blob-4'];
/** An icon printed on a blob of ink */
export function Blob({ icon, ink = 'yellow', size, shape = 0, className = '', style }: {
  icon: string; ink?: 'pink' | 'blue' | 'yellow' | 'paper'; size: number; shape?: number; className?: string; style?: CSSProperties;
}) {
  return (
    <span aria-hidden className={`bg-iconblob bg-ink-${ink} ${className}`} style={{ width: `${size}em`, height: `${size}em`, ...style }}>
      <span className={`bg-iconblob-fill ${BLOBS[shape % 4]}`} />
      <Emo style={{ fontSize: `${size * 0.56}em` }}>{icon}</Emo>
    </span>
  );
}

// ── Faces ───────────────────────────────────────────────────────────────────

const FACE_INKS = ['#ff48b0', '#1f8fff', '#ffe100', '#ff7a45', '#7a5cff', '#00b89c'];
export function inkOf(view: BgView, id: PlayerId): string {
  const i = view.players.findIndex(p => p.id === id);
  return FACE_INKS[Math.max(0, i) % FACE_INKS.length];
}

/** A player's picture as a round print; `size` in em of the parent */
export function Face({ view, players, id, size, className = '', style, children }: {
  view: BgView; players: PlayerInfo[]; id: PlayerId; size: number; className?: string; style?: CSSProperties; children?: ReactNode;
}) {
  const avatar = players.find(p => p.id === id)?.avatar;
  const art = avatarArt(avatar);
  const away = view.players.find(p => p.id === id);
  return (
    <span className={`bg-face ${className}`} style={{ width: `${size}em`, height: `${size}em`, ...style }}>
      <span className="bg-face-shadow" style={{ background: inkOf(view, id) }} />
      <span className={`bg-face-img ${away?.offline ? 'bg-face-off' : ''}`}>
        {art ? <img src={art} alt="" draggable={false} /> : <b style={{ fontSize: `${size * 0.5}em` }}>{nameOf(view, id).charAt(0).toUpperCase()}</b>}
      </span>
      {children}
    </span>
  );
}

// ── The Gradmesser's strip ──────────────────────────────────────────────────

/** Halftone dots that grow towards one end: rendered once as an image */
function halftone(colour: string, toRight: boolean, turn: number, W = 700, H = 104, P = 9.4): string {
  let d = '';
  const cos = Math.cos(turn), sin = Math.sin(turn);
  for (let i = -20; i < 95; i++) {
    for (let j = -30; j < 40; j++) {
      const x = i * P * cos - j * P * sin;
      const y = i * P * sin + j * P * cos;
      if (x < -P || x > W + P || y < -P || y > H + P) continue;
      const share = Math.max(0, Math.min(1, toRight ? x / W : 1 - x / W));
      const r = P * 0.7 * Math.sqrt(share);
      if (r < 0.7) continue;
      const q = r.toFixed(1);
      d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${q} ${q} 0 1 0 ${(2 * r).toFixed(1)} 0a${q} ${q} 0 1 0-${(2 * r).toFixed(1)} 0`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path fill="${colour}" d="${d}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
interface Dots { pink: string; blue: string }
const dots: { wide?: Dots; tall?: Dots } = {};

/** Paper strip with two living halftone inks; children are placed on it (0–100 % = the scale) */
export function Strip({ children, className = '', tall = false }: { children?: ReactNode; className?: string; /** For the slider on the phone (about 2:1) */ tall?: boolean }) {
  const inks = useMemo(() => {
    const [w, h, p] = tall ? [360, 180, 11] : [700, 104, 9.4];
    return (dots[tall ? 'tall' : 'wide'] ??= { pink: halftone('#ff48b0', false, 0.26, w, h, p), blue: halftone('#1f8fff', true, -0.35, w, h, p) });
  }, [tall]);
  return (
    <div className={`bg-strip ${className}`}>
      <div className="bg-strip-paper">
        <span className="bg-strip-dots bg-strip-pink" style={{ backgroundImage: inks.pink }} />
        <span className="bg-strip-dots bg-strip-blue" style={{ backgroundImage: inks.blue }} />
      </div>
      {children}
    </div>
  );
}

// ── Celebration ─────────────────────────────────────────────────────────────

/** Ink splats and paper bits flying from the middle; positions come from the index (stable renders) */
export function Burst({ pieces = 34, x = 50, y = 50, className = '' }: { pieces?: number; x?: number; y?: number; className?: string }) {
  return (
    <span aria-hidden className={`bg-burst ${className}`} style={{ left: `${x}%`, top: `${y}%` }}>
      {Array.from({ length: pieces }, (_, i) => {
        const angle = (i / pieces) * Math.PI * 2 + (i % 3) * 0.2;
        const far = 9 + ((i * 7) % 11) * 1.7;
        return (
          <span key={i} className={`bg-bit bg-ink-${(['pink', 'blue', 'yellow'] as const)[i % 3]} ${BLOBS[i % 4]}`} style={{
            ['--x' as string]: `${(Math.cos(angle) * far * 1.5).toFixed(1)}em`, ['--y' as string]: `${(Math.sin(angle) * far).toFixed(1)}em`,
            ['--r' as string]: `${(i * 97) % 540}deg`, ['--s' as string]: `${0.6 + ((i * 5) % 7) / 6}`, animationDelay: `${(i % 5) * 25}ms`,
          }} />
        );
      })}
    </span>
  );
}

/** Paper rain for the winner */
export function Rain({ pieces = 60 }: { pieces?: number }) {
  return (
    <span aria-hidden className="bg-rain">
      {Array.from({ length: pieces }, (_, i) => (
        <span key={i} className={`bg-drop bg-ink-${(['pink', 'blue', 'yellow'] as const)[i % 3]} ${BLOBS[i % 4]}`} style={{
          left: `${(i * 37) % 100}%`, ['--d' as string]: `${((i * 41) % 31) - 15}vw`, ['--r' as string]: `${(i * 67) % 720}deg`,
          animationDelay: `${((i * 53) % 100) / 28}s`, animationDuration: `${3 + ((i * 29) % 100) / 40}s`,
        }} />
      ))}
    </span>
  );
}

/** Body classes: the platform's header steps back behind the show */
export function useBody(cls: string): void {
  useEffect(() => {
    document.body.classList.add(cls);
    return () => document.body.classList.remove(cls);
  }, [cls]);
}
