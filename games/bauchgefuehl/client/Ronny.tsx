/** Ronny: the host as a two-ink blob with a quiff, a bow tie and a microphone. The mouth moves while he talks. */
export function Ronny({ talking, className = '' }: { talking: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 200 220" aria-hidden className={`bg-ronny ${talking ? 'bg-ronny-talks' : ''} ${className}`}>
      <g className="bg-ronny-body">
        {/* second ink, a little off */}
        <path d="M36 118c-6-54 22-88 68-88s72 36 66 90c-3 30 6 58 10 88H26c6-30 13-60 10-90z" fill="#1f8fff" transform="translate(7 5)" style={{ mixBlendMode: 'multiply' }} />
        <path d="M36 118c-6-54 22-88 68-88s72 36 66 90c-3 30 6 58 10 88H26c6-30 13-60 10-90z" fill="#ff48b0" />
        {/* jacket */}
        <path d="M30 188c18-18 38-26 70-26s54 8 74 26l6 34H24z" fill="#ffe100" />
        <path d="M100 166l-20 54h40z" fill="#f8f5ee" />
        <path d="M100 172l-22-12v26zM100 172l22-12v26z" fill="#1c1a63" />
        <circle cx="100" cy="173" r="6" fill="#1f8fff" />
        {/* quiff */}
        <path d="M44 66C40 30 74 6 112 10c34 2 56 22 54 44-12-10-26-10-38-6 6-8 4-14 0-18-10 18-38 30-84 36z" fill="#1c1a63" />
        {/* face */}
        <g className="bg-ronny-eyes">
          <ellipse cx="78" cy="92" rx="15" ry="18" fill="#fffdf6" />
          <ellipse cx="124" cy="92" rx="15" ry="18" fill="#fffdf6" />
          <circle cx="82" cy="95" r="7.5" fill="#1c1a63" />
          <circle cx="128" cy="95" r="7.5" fill="#1c1a63" />
        </g>
        <path d="M60 68q16-12 32-3M112 64q16-8 30 4" stroke="#1c1a63" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="58" cy="122" r="9" fill="#ff2b8f" opacity=".55" />
        <circle cx="146" cy="122" r="9" fill="#ff2b8f" opacity=".55" />
        <path className="bg-ronny-smile" d="M76 126q26 22 52 0" stroke="#1c1a63" strokeWidth="7" strokeLinecap="round" fill="none" />
        <g className="bg-ronny-mouth">
          <path d="M72 122q30-8 60 0q-2 34-30 34t-30-34z" fill="#1c1a63" />
          <path d="M84 146q18-10 36 0q-6 10-18 10t-18-10z" fill="#ff7ac6" />
        </g>
      </g>
      {/* microphone and hand */}
      <g className="bg-ronny-mic">
        <rect x="150" y="150" width="13" height="52" rx="6" fill="#1c1a63" transform="rotate(14 156 176)" />
        <circle cx="164" cy="142" r="16" fill="#1f8fff" />
        <path d="M152 137h24M151 145h25" stroke="#1c1a63" strokeWidth="2.5" />
        <circle cx="154" cy="182" r="14" fill="#ff48b0" />
      </g>
    </svg>
  );
}
