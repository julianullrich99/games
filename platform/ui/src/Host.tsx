/** The show's host: a little presenter cut from paper. `talking` moves the mouth. */
export function Host({ talking = false, className = '' }: { talking?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 100 112" className={className} aria-hidden style={{ filter: 'drop-shadow(0 3px 3px rgba(80,60,40,.35))' }}>
      <g className="animate-bob" style={{ transformOrigin: '50% 95%' }}>
        <path d="M20 60 Q18 30 50 26 Q82 30 80 60 L84 100 Q50 112 16 100Z" fill="#8f7ae6" />
        <path d="M24 64 Q24 38 50 34 Q76 38 76 64 L79 98 Q50 106 21 98Z" fill="#a693f0" />
        <path d="M38 72 L50 80 L62 72 L62 88 L50 80 L38 88Z" fill="#ffc94d" />
        <circle cx="50" cy="40" r="22" fill="#ffe0c2" />
        <path d="M28 34 Q34 12 56 16 Q74 18 72 36 Q60 26 44 30 Q34 32 28 34Z" fill="#5b4a72" />
        <g className="host-blink"><circle cx="42" cy="40" r="3" fill="#3b2b4f" /><circle cx="58" cy="40" r="3" fill="#3b2b4f" /></g>
        <circle cx="35" cy="47" r="3.5" fill="#ff9fb4" opacity=".7" /><circle cx="65" cy="47" r="3.5" fill="#ff9fb4" opacity=".7" />
        <ellipse className={talking ? 'host-talk' : ''} cx="50" cy="51" rx="5.5" ry={talking ? 4.2 : 1.6} fill="#3b2b4f" />
        <path d="M84 60 L92 44" stroke="#8a7f99" strokeWidth="5" strokeLinecap="round" />
        <circle cx="93" cy="40" r="7" fill="#5b4a72" />
      </g>
    </svg>
  );
}
