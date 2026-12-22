/*
 * Small UI kit shared by the platform and the games. Tailwind classes only (the platform's
 * tailwind config scans this folder), plus a few keyframes in platform/client/src/index.css.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { avatarArt } from '@games/shared';

export { useLateSync, useStep } from './sync';

const AVATAR_COLORS = ['#ff8a7a', '#ffb27a', '#f5b520', '#6cc9a0', '#5fc4b0', '#8fb8ff', '#a98bf5', '#ff9fd0'];

/** Stable colour per name */
export function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/**
 * Avatar: the picked character's paper illustration as a round cut-out with a soft shadow, or the
 * emoji / initial on a colour stable per name when there is no illustration. `bob` lets it sway.
 */
export function Avatar({ name, avatar, size = 32, dim = false, bob = false }: {
  name: string; avatar?: string | null; size?: number; dim?: boolean; bob?: boolean;
}) {
  const art = avatarArt(avatar);
  const style = {
    width: size, height: size,
    boxShadow: size >= 40 ? '0 2px 2px rgba(80,60,40,.25), 0 5px 12px rgba(80,60,40,.15)' : '0 1px 2px rgba(80,60,40,.3)',
  };
  const motion = bob ? 'animate-bob' : '';
  if (art) {
    return (
      <span aria-hidden className={`inline-block shrink-0 overflow-hidden rounded-full bg-cream ${motion} ${dim ? 'opacity-40 grayscale' : ''}`} style={style}>
        <img src={art} alt="" draggable={false} className="h-full w-full object-cover" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-black text-white ${motion} ${dim ? 'opacity-40' : ''}`}
      style={{ ...style, fontSize: avatar ? size * 0.55 : size * 0.45, lineHeight: 1, background: avatarColor(name) }}
    >
      {avatar || name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

/**
 * Time left until a server deadline, as m:ss plus a shrinking bar.
 * `serverTime` comes from the game props (clock-corrected), never Date.now().
 */
export function Countdown({ deadline, totalMs, serverTime, urgentAtS = 5, big = false }: {
  deadline: number; totalMs?: number; serverTime: () => number; urgentAtS?: number; big?: boolean;
}) {
  const left = () => Math.max(0, deadline - serverTime());
  const [ms, setMs] = useState(left);
  useEffect(() => {
    setMs(left());
    const id = setInterval(() => setMs(left()), 200);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  const s = Math.ceil(ms / 1000);
  const urgent = s <= urgentAtS;
  const label = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}`;
  return (
    <div className={`flex items-center gap-2 ${big ? 'text-4xl' : 'text-base'}`} role="timer" aria-live="off">
      <span className={`rounded-full border-2 border-ink px-3 py-0.5 font-display tabular-nums tracking-wide ${urgent ? 'bg-coral text-ink' : 'bg-night-700 text-ink'}`}>
        {label}
      </span>
      {totalMs && (
        <span className={`overflow-hidden rounded-full bg-night-700 ${big ? 'h-3 w-64' : 'h-2 w-24'}`}>
          <span
            className={`block h-full transition-[width] duration-200 ease-linear ${urgent ? 'bg-coral' : 'bg-accent'}`}
            style={{ width: `${Math.min(100, (ms / totalMs) * 100)}%` }}
          />
        </span>
      )}
    </div>
  );
}

/** Short overlay ("Your turn!", "Question 3") that fades out; never blocks input */
export function Splash({ text, id, ms = 1400 }: { text: string; /** change to show again */ id: string | number; ms?: number }) {
  const [show, setShow] = useState(true);
  useEffect(() => {
    setShow(true);
    const t = setTimeout(() => setShow(false), ms);
    return () => clearTimeout(t);
  }, [id, ms]);
  if (!show) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center" role="status" aria-live="polite">
      <div className="animate-splash rounded-3xl border-4 border-ink bg-accent px-8 py-5 text-center font-display text-4xl tracking-wide text-ink shadow-hard-lg">{text}</div>
    </div>
  );
}

const CONFETTI_COLORS = ['#ffcf33', '#2ad4bf', '#ff5a5f', '#ff7ac6', '#7c8cff', '#7c3aed'];

/** CSS-only confetti burst; positions come from the index so renders are stable */
export function Confetti({ pieces = 60 }: { pieces?: number }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden>
      {Array.from({ length: pieces }, (_, i) => (
        <span
          key={i}
          className={`confetti-piece ${i % 3 === 0 ? 'rounded-full' : ''}`}
          style={{
            left: `${(i * 37) % 100}%`,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDelay: `${(((i * 53) % 100) / 100) * 1.2}s`,
            animationDuration: `${2.4 + (((i * 29) % 100) / 100) * 1.6}s`,
            ['--drift' as string]: `${((i * 41) % 61) - 30}vw`,
            ['--spin' as string]: `${((i * 67) % 720) - 360}deg`,
          }}
        />
      ))}
    </div>
  );
}
export { Host } from './Host';

const CUT_COLORS = ['#ff8a7a', '#f5b520', '#5fc4b0', '#8fb8ff', '#a98bf5', '#ff9fd0'];

/** A word as letters cut from paper scraps, each a little tilted (titles, room codes) */
export function CutLetters({ text, className = '', offset = 0 }: { text: string; className?: string; offset?: number }) {
  return (
    <span className={`inline-block whitespace-nowrap font-display ${className}`} aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={i} aria-hidden className="cut" style={{ '--c': CUT_COLORS[(i + offset) % CUT_COLORS.length], '--r': `${((i * 37) % 9) - 4}deg` } as CSSProperties}>{ch}</span>
      ))}
    </span>
  );
}
