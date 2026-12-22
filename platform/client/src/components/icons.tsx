import type { ReactNode } from 'react';

/* One set of line icons for the platform's controls: same stroke everywhere, no emoji (they look
   different on every phone, and some TVs have none). */
const PATHS = {
  menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  sound: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4.2 4.2 0 010 6M18 6.5a7.8 7.8 0 010 11" /></>,
  soundOff: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>,
  music: <><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></>,
  musicOff: <><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /><path d="M3 3l18 18" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 2.6 4 5.6 4 9s-1 6.400-4 9c-3-2.600-4-5.600-4-9s1-6.400 4-9z" /></>,
  home: <path d="M3.500 11.500L12 4l8.500 7.500M6 9.500V20h4.500v-5.500h3V20H18V9.500" />,
  leave: <><path d="M14 4H6v16h8" /><path d="M10.500 12H21M17 8l4 4-4 4" /></>,
  tv: <><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  pencil: <path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z" />,
  sliders: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.600" /><circle cx="8" cy="17" r="2.600" /></>,
  phone: <><rect x="7" y="2.500" width="10" height="19" rx="2.500" /><path d="M11 18.500h2" /></>,
  camera: <><path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z" /><circle cx="12" cy="13" r="3.500" /></>,
  image: <><rect x="3.500" y="4.500" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.700" /><path d="M4 17l5-4 3.500 3 3-2.500L20 17" /></>,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3.500" /><path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01" strokeWidth={2.800} /></>,
  replay: <><path d="M5 12a7 7 0 107-7H7" /><path d="M10 2L7 5l3 3" /></>,
  play: <path d="M7 4.500l12 7.500-12 7.500z" fill="currentColor" />,
  sparkle: <path d="M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z" fill="currentColor" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
