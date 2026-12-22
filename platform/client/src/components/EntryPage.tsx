import { useEffect, useState, type FormEvent } from 'react';
import { GameIcon } from './GameIcon';
import { setMusicAuto } from '../music';
import { Icon } from './icons';
import { MusicToggle } from './MusicToggle';
import { LanguageSwitcher, useI18n } from '../i18n';
import { lastRoom, roomClient, saveAvatar, saveName, savedAvatar, savedName } from '../socket/roomClient';
import { Avatar, Host } from '@games/ui';
import { AVATARS, defaultAvatar } from '@games/shared';
import { AvatarPicker } from './AvatarPicker';
import { useRoom } from '../socket/useRoom';
import { useOpenRooms } from '../useApi';

export function EntryPage({ initialCode, onEntered }: { initialCode: string; onEntered: () => void }) {
  const { t, gameT, tError } = useI18n();
  const openRooms = useOpenRooms();
  const snap = useRoom();
  useEffect(() => setMusicAuto(true), []);
  const [name, setName] = useState(savedName);
  const [avatar, setAvatar] = useState<string | null>(savedAvatar);
  const [picking, setPicking] = useState(false);
  const shownAvatar = avatar ?? (name.trim() ? defaultAvatar(name.trim()) : AVATARS[0]);
  const [code, setCode] = useState(initialCode);
  const [tvCode, setTvCode] = useState('');
  const [error, setError] = useState<string | null>(snap.exitReason ? t(snap.exitReason) : null);
  const [busy, setBusy] = useState(false);
  const saved = lastRoom();

  async function run(fn: () => Promise<{ ok: boolean; code?: string; params?: Record<string, string | number> }>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (res.ok) onEntered();
    else setError(tError(res.code ?? 'internal_error', res.params));
  }

  const needName = () => {
    if (name.trim()) {
      saveName(name.trim());
      return false;
    }
    setError(t('invalid_name'));
    return true;
  };

  const joinRoom = (roomCode: string) => {
    if (needName() || !roomCode.trim()) return;
    void run(() => roomClient.join(roomCode.trim().toUpperCase(), name.trim()));
  };

  const join = (e: FormEvent) => {
    e.preventDefault();
    joinRoom(code);
  };

  const create = () => {
    if (needName()) return;
    void run(() => roomClient.create(name.trim()));
  };

  const openTv = (e: FormEvent) => {
    e.preventDefault();
    if (!tvCode.trim()) return;
    window.location.href = `/?tv=${encodeURIComponent(tvCode.trim().toUpperCase())}`;
  };

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-5 px-4 py-6">
      <header className="relative pt-8">
        <div className="absolute right-0 top-0 flex items-center gap-1"><MusicToggle /><LanguageSwitcher /></div>
        <div className="flex items-center gap-3">
          <Host className="h-20 w-[4.5rem] shrink-0" />
          <div>
            <h1 className="title-pop -rotate-2 text-4xl">{t('app_name')}</h1>
            <p className="mt-1 text-sm font-semibold text-ink/70">{t('tagline')}</p>
          </div>
        </div>
      </header>

      {error && <div className="rounded-2xl border-[3px] border-ink bg-coral px-4 py-3 font-bold text-ink shadow-hard-sm">{error}</div>}

      <div className="card">
        <label className="label" htmlFor="name">{t('your_name')}</label>
        <div className="flex items-center gap-2">
        <button type="button" aria-label={t('pick_avatar')} aria-expanded={picking} className="shrink-0 rounded-full ring-accent transition hover:scale-105 focus:ring-4" onClick={() => setPicking(p => !p)}>
          <Avatar name={name || '?'} avatar={shownAvatar} size={56} />
        </button>
        <input
          id="name"
          className="input"
          value={name}
          maxLength={20}
          autoComplete="nickname"
          autoFocus={!!initialCode && !name}
          onKeyDown={e => { if (e.key === 'Enter' && initialCode) joinRoom(initialCode); }}
          placeholder={t('name_placeholder')}
          onChange={e => setName(e.target.value)}
        />
        </div>
        {picking && (
          <div className="mt-3">
            <AvatarPicker label={t('pick_avatar')} value={shownAvatar} onPick={a => { setAvatar(a); saveAvatar(a); setPicking(false); }}
              onSelfie={url => { setAvatar(url); saveAvatar(url); setPicking(false); }} />
          </div>
        )}
      </div>

      <button className="btn-primary w-full py-4 text-lg" disabled={busy} onClick={create}>
        <Icon name="sparkle" size={18} /> {t('create_lobby')}
      </button>

      {saved && (
        <button className="btn-ghost w-full" disabled={busy} onClick={() => void run(() => roomClient.join(saved.code, saved.seats[0].name))}>
          ↩ {t('rejoin', { code: saved.code })}
        </button>
      )}

      {openRooms.length > 0 && (
        <section className="card">
          <h2 className="mb-3 text-lg font-bold">{t('open_rooms')}</h2>
          <ul className="grid gap-2">
            {openRooms.map(r => {
              const gt = r.gameId ? gameT(r.gameId) : null;
              return (
                <li key={r.code} className="flex items-stretch gap-2">
                  <button
                    disabled={busy}
                    onClick={() => joinRoom(r.code)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border-2 border-ink bg-night-700 p-3 text-left shadow-hard-sm transition hover:bg-night-600 active:translate-y-[2px] active:shadow-none disabled:opacity-40"
                  >
                    {r.gameId ? <GameIcon id={r.gameId} size={40} /> : <Avatar name={r.host} size={40} />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{t('room_of', { name: r.host })}</span>
                      <span className="block truncate text-sm text-ink/60">
                        {gt ? `${gt('name')} · ` : ''}{t('player_count', { count: r.players })}
                      </span>
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${r.status === 'lobby' ? 'bg-mint/25 text-leaf' : 'bg-accent/20 text-gold'}`}>
                      {r.status === 'lobby' ? t('in_lobby') : t('in_game')}
                    </span>
                    <span className="font-display text-sm tracking-widest text-ink/50">{r.code}</span>
                  </button>
                  <a href={`/?tv=${encodeURIComponent(r.code)}`} title={t('open_tv')} aria-label={`${t('open_tv')} ${r.code}`}
                    className="flex shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-ink bg-night-700 px-3 text-2xl shadow-hard-sm transition hover:bg-night-600 active:translate-y-[2px] active:shadow-none">
                    <Icon name="tv" size={18} className="inline align-[-3px]" /><span className="text-[10px] font-bold uppercase tracking-wide text-ink/60">TV</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <form className="card" onSubmit={join}>
        <h2 className="mb-3 text-lg font-bold">{t('join_title')}</h2>
        <div className="flex gap-2">
          <input
            className="input font-display uppercase tracking-[0.3em]"
            value={code}
            maxLength={4}
            placeholder="ABCD"
            aria-label={t('room_code')}
            autoCapitalize="characters"
            onChange={e => setCode(e.target.value.replace(/[^a-z]/gi, '').toUpperCase())}
          />
          <button className="btn-primary shrink-0" disabled={busy || code.length !== 4}>{t('join')}</button>
        </div>
      </form>

      <form className="card" onSubmit={openTv}>
        <h2 className="text-lg font-bold"><Icon name="tv" size={18} className="inline align-[-3px]" /> {t('tv_title')}</h2>
        <p className="mb-3 text-sm text-ink/60">{t('tv_hint')}</p>
        <div className="flex gap-2">
          <input
            className="input font-display uppercase tracking-[0.3em]"
            value={tvCode}
            maxLength={4}
            placeholder="ABCD"
            aria-label={t('room_code')}
            onChange={e => setTvCode(e.target.value.replace(/[^a-z]/gi, '').toUpperCase())}
          />
          <button className="btn-ghost shrink-0" disabled={tvCode.length !== 4}>{t('open_tv')}</button>
        </div>
      </form>
    </div>
  );
}
