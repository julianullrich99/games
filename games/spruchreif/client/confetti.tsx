import { useContext, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Late } from './sync';

const COLOURS = ['#ffd23f', '#ff5a5f', '#2ad4bf', '#7c8cff', '#ff7ac6', '#fff'];

/**
 * Paper scraps, transform/opacity only. `rain` falls over the whole screen (the winner), `burst`
 * shoots out of the middle of the box it stands in (a clean sweep, the truth).
 */
export function Confetti({ pieces = 60, kind = 'rain', delay = 0 }: { pieces?: number; kind?: 'rain' | 'burst'; delay?: number }) {
  // The rain falls outside the scene (which the platform may shrink), so it catches up by itself
  const late = useContext(Late) / 1000;
  const [bits] = useState(() => Array.from({ length: pieces }, (_, i) => {
    const angle = (i / pieces) * Math.PI * 2 + Math.random();
    const far = 10 + Math.random() * 20;
    return {
      left: `${Math.random() * 100}%`,
      background: COLOURS[i % COLOURS.length],
      animationDelay: `${delay + (kind === 'rain' ? Math.random() * 3.5 - late : 0)}s`,
      animationDuration: `${kind === 'rain' ? 3 + Math.random() * 2.5 : 0.9 + Math.random() * 0.7}s`,
      '--x': kind === 'rain' ? `${Math.random() * 30 - 15}vw` : `${Math.cos(angle) * far}vw`,
      '--y': `${Math.sin(angle) * far * 0.6}vw`,
      '--turn': `${Math.random() * 1440 - 720}deg`,
    } as CSSProperties;
  }));
  const scraps = <span className={`sr-confetti ${kind}`} aria-hidden>{bits.map((style, i) => <i key={i} style={style} />)}</span>;
  return kind === 'rain' ? createPortal(scraps, document.body) : scraps;
}
