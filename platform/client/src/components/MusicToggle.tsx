import { useEffect, useRef, useState } from 'react';
import type { RoomInfo } from '@games/shared';
import { musicOn, musicVolume, onMusicChange, setMusicPref, setMusicVolume } from '../music';
import { useI18n } from '../i18n';
import { roomClient } from '../socket/roomClient';

/**
 * Background music: on/off plus volume for this device; admins also set the TV's volume.
 * `tv`: on the TV screen the room's volume applies (set by an admin from a phone).
 */
export function MusicToggle({ big = false, room = null, isAdmin = false, tv = false }: {
  big?: boolean; room?: RoomInfo | null; isAdmin?: boolean; tv?: boolean;
}) {
  const { t } = useI18n();
  const [on, setOn] = useState(musicOn);
  const [vol, setVol] = useState(musicVolume);
  const [open, setOpen] = useState(false);
  const [tvVol, setTvVol] = useState(room?.tvMusic ?? 0.5);
  const tvTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => onMusicChange(() => { setOn(musicOn()); setVol(musicVolume()); }), []);
  useEffect(() => { if (room) setTvVol(room.tvMusic); }, [room?.tvMusic]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  const changeTv = (v: number) => {
    setTvVol(v);
    if (tvTimer.current) clearTimeout(tvTimer.current);
    tvTimer.current = setTimeout(() => void roomClient.setTvMusic(v), 150);
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className={`btn-ghost ${big ? 'px-4 py-2 text-2xl' : 'btn-small'} ${on ? '' : 'opacity-50'}`}
        aria-expanded={open}
        aria-label={t(on ? 'music_off' : 'music_on')}
        onClick={() => setOpen(o => !o)}
      >
        <svg width={big ? 26 : 18} height={big ? 26 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" />
          {!on && <path d="M3 3l18 18" />}
        </svg>
      </button>
      {open && (
        <div className={`${big ? 'absolute right-0 top-full mt-2 w-64' : 'fixed inset-x-3 top-16 mx-auto max-w-xs sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-64'} z-50 flex flex-col gap-3 rounded-2xl bg-night-800 p-4 text-left text-sm shadow-2xl ring-1 ring-ink/10`}>
          <button
            type="button"
            className={`btn btn-small ${on ? 'bg-accent text-ink' : 'bg-night-600'}`}
            onClick={() => {
              roomClient.log('audio', `background music ${on ? 'off' : 'on'}`);
              setMusicPref(on ? 'off' : 'on');
            }}
          >
            {t(on ? 'music_off' : 'music_on')}
          </button>
          {!tv && (
            <label className="flex flex-col gap-1">
              <span className="text-ink/60">{t('music_volume')}</span>
              <input type="range" min={0} max={1} step={0.05} value={vol} className="accent-accent"
                onChange={e => setMusicVolume(Number(e.target.value))} />
            </label>
          )}
          {room && (isAdmin || tv) && (
            <label className="flex flex-col gap-1">
              <span className="text-ink/60">{t('tv_music_volume')}</span>
              <input type="range" min={0} max={1} step={0.05} value={tvVol} disabled={!isAdmin} className="accent-accent"
                onChange={e => changeTv(Number(e.target.value))} />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
