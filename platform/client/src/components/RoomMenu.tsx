import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { RoomInfo } from '@games/shared';
import { isMuted, onMutedChange, setMuted } from '../audio';
import { musicOn, musicVolume, onMusicChange, setMusicPref, setMusicVolume } from '../music';
import { LanguageSwitcher, useI18n } from '../i18n';
import { roomClient } from '../socket/roomClient';
import { Icon, type IconName } from './icons';

/**
 * Everything around the game (sound, music, language, lobby, leave) behind one small button, so
 * the game has the whole phone. The button sits at the top of the page and scrolls away with it.
 */
export function RoomMenu({ room, isAdmin, title, onLobby, onLeave }: {
  room: RoomInfo; isAdmin: boolean; title: string; onLobby: () => void; onLeave: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="absolute right-2 top-1 z-20 grid h-12 w-12 place-items-center"
        aria-label={t('menu')}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#1d1826]/60 text-white"><Icon name="menu" size={19} /></span>
      </button>
      {open && (
        <Sheet label={t('menu')} onClose={() => setOpen(false)}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-xl">{title}</div>
              <div className="font-display tracking-[0.18em] text-ink/70">{room.code}</div>
            </div>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-full bg-night-600" aria-label={t('close')} onClick={() => setOpen(false)}><Icon name="close" /></button>
          </div>
          <Sound />
          <Music room={room} isAdmin={isAdmin} />
          <div className="flex min-h-12 items-center gap-3 rounded-xl bg-white px-4 py-2 font-bold">
            <Icon name="globe" /><span className="flex-1">{t('language')}</span><LanguageSwitcher big />
          </div>
          {isAdmin && room.status !== 'lobby' && <Row icon="home" onClick={() => { setOpen(false); onLobby(); }}>{t('back_to_lobby')}</Row>}
          <Row icon="leave" className="text-[#b3392a]" onClick={() => { setOpen(false); onLeave(); }}>{t('leave_room')}</Row>
        </Sheet>
      )}
    </>
  );
}

/** Panel from the bottom edge; closes with a tap beside it or Escape */
function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); before?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}
        className="room-sheet flex max-h-[92dvh] w-full max-w-md flex-col gap-2 overflow-y-auto rounded-t-3xl bg-night-800 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink outline-none">
        {children}
      </div>
    </div>
  );
}

function Row({ icon, onClick, className = '', children }: { icon: IconName; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button type="button" className={`flex min-h-12 items-center gap-3 rounded-xl bg-white px-4 py-2 text-left font-bold ${className}`} onClick={onClick}>
      <Icon name={icon} /><span>{children}</span>
    </button>
  );
}

function Switch({ icon, on, onChange, children }: { icon: IconName; on: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="flex min-h-12 w-full items-center gap-3 text-left font-bold" onClick={onChange}>
      <Icon name={icon} /><span className="flex-1">{children}</span>
      <span aria-hidden className={`relative h-7 w-12 rounded-full transition-colors ${on ? 'bg-mint' : 'bg-ink/25'}`}>
        <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

function Sound() {
  const { t } = useI18n();
  const [muted, setState] = useState(isMuted);
  useEffect(() => onMutedChange(setState), []);
  return (
    <div className="rounded-xl bg-white px-4">
      <Switch icon={muted ? 'soundOff' : 'sound'} on={!muted} onChange={() => {
        roomClient.log('audio', `device sound ${muted ? 'on' : 'off'}`);
        setMuted(!muted);
      }}>{t('sound_device')}</Switch>
    </div>
  );
}

function Music({ room, isAdmin }: { room: RoomInfo; isAdmin: boolean }) {
  const { t } = useI18n();
  const [on, setOn] = useState(musicOn);
  const [vol, setVol] = useState(musicVolume);
  const [tvVol, setTvVol] = useState(room.tvMusic);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => onMusicChange(() => { setOn(musicOn()); setVol(musicVolume()); }), []);
  useEffect(() => setTvVol(room.tvMusic), [room.tvMusic]);
  return (
    <div className="rounded-xl bg-white px-4 pb-1">
      <Switch icon={on ? 'music' : 'musicOff'} on={on} onChange={() => {
        roomClient.log('audio', `background music ${on ? 'off' : 'on'}`);
        setMusicPref(on ? 'off' : 'on');
      }}>{t('music')}</Switch>
      {on && <Volume label={t('music_volume')} value={vol} onChange={setMusicVolume} />}
      {isAdmin && (
        <Volume label={t('tv_music_volume')} value={tvVol} onChange={v => {
          setTvVol(v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => void roomClient.setTvMusic(v), 150);
        }} />
      )}
    </div>
  );
}

function Volume({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col pb-2 text-sm font-semibold text-ink/75">{label}
      <input type="range" min={0} max={1} step={0.05} value={value} className="h-8 accent-coral" onChange={e => onChange(Number(e.target.value))} />
    </label>
  );
}
