import type { RoomInfo } from '@games/shared';
import { useI18n } from '../i18n';
import { GameIcon } from './GameIcon';
import { torn } from './paper';

/** Shown to everyone while the game gets ready (e.g. a playlist is loading) */
export function StartingOverlay({ room, tv = false }: { room: RoomInfo; tv?: boolean }) {
  const { t, gameT } = useI18n();
  if (!room.starting) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" role="status" aria-live="polite">
      <div className="animate-pop" style={{ filter: 'drop-shadow(0 10px 14px rgba(20,5,20,.5))' }}>
        <div
          className={`flex -rotate-1 flex-col items-center bg-[#fdf7ec] text-center text-ink ${tv ? 'gap-6 px-28 py-16' : 'gap-3 px-8 py-9'}`}
          style={{ clipPath: torn(31, 40, 1, 2) }}
        >
          {room.gameId && <span className="animate-bob"><GameIcon id={room.gameId} size={tv ? 200 : 104} /></span>}
          {room.gameId && <span className={`font-display ${tv ? 'text-7xl' : 'text-3xl'}`}>{gameT(room.gameId)('name')}</span>}
          <span className={`flex items-center font-bold text-ink/80 ${tv ? 'gap-5 text-4xl' : 'gap-2.5 text-lg'}`}>
            <span className={`inline-block shrink-0 animate-spin rounded-full border-ink/15 border-t-coral ${tv ? 'h-11 w-11 border-[6px]' : 'h-6 w-6 border-4'}`} aria-hidden="true" />
            {t('game_starting')}
          </span>
        </div>
      </div>
    </div>
  );
}
