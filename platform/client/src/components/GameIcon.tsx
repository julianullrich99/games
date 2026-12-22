import { useI18n } from '../i18n';

/** Games with an illustration in /art/games (scripts/gen-art.mjs); others show their emoji */
const ART = new Set(['estimate', 'hitster', 'spruchreif', 'bauchgefuehl', 'schwindel']);

export function GameIcon({ id, size = 40, className = '' }: { id: string; size?: number; className?: string }) {
  const { gameT } = useI18n();
  if (ART.has(id)) {
    return (
      <img
        src={`/art/games/${id}.webp`}
        alt=""
        draggable={false}
        className={`inline-block shrink-0 rounded-[28%] border-ink object-cover ${className}`}
        style={{ width: size, height: size, borderWidth: Math.max(2, Math.round(size / 18)) }}
      />
    );
  }
  return <span className={`inline-block shrink-0 text-center ${className}`} style={{ fontSize: size * 0.75, width: size, lineHeight: 1 }}>{gameT(id)('icon')}</span>;
}
