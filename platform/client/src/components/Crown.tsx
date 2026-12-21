/** Small crown for admins (no emoji: screens without an emoji font would show a box) */
export function Crown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 18" className={className} aria-hidden>
      <path d="M2 16 L3 4 L8.5 9 L12 2 L15.5 9 L21 4 L22 16Z" fill="#ffcf33" stroke="#1a1033" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  );
}
