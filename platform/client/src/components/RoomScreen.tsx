import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Crown } from './Crown';
import { GameIcon } from './GameIcon';
import type { GameSettingsProps, GameUiProps, PlayerInfo, RoomInfo } from '@games/shared';
import { clientGame, clientGames } from '../games';
import { LanguageSwitcher, useI18n } from '../i18n';
import { roomClient, type Seat } from '../socket/roomClient';
import { useRoom } from '../socket/useRoom';
import { Qr, joinUrl, tvUrl } from './Qr';
import { Avatar } from '@games/ui';
import { torn } from './paper';
import { Ranking } from './Ranking';
import { Teams } from './Teams';
import { useGameListings } from '../useApi';
import { MuteToggle } from './MuteToggle';
import { AvatarPicker } from './AvatarPicker';
import { StartingOverlay } from './StartingOverlay';
import { MusicToggle } from './MusicToggle';
import { setMusicAuto } from '../music';
import { gameAudio } from '../services';

type Check = (res: { ok: boolean; code?: string; params?: Record<string, string | number> }) => boolean;

export function RoomScreen() {
  const snap = useRoom();
  const room = snap.room!;
  const { t, gameT } = useI18n();
  const me = snap.seats[0];
  const isAdmin = !!me && room.admins.includes(me.id);
  // Phones play the music only while no TV watches the room
  useEffect(() => setMusicAuto(room.observers === 0), [room.observers]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const leave = () => {
    if (window.confirm(t('leave_confirm'))) roomClient.leave();
  };
  const toLobby = () => {
    if (room.status === 'ended' || window.confirm(t('back_to_lobby_confirm'))) roomClient.endGame();
  };

  const inSettings = settingsOpen && room.status === 'lobby' && !!room.gameId;

  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col overflow-x-clip px-4 pb-8">
      <header className="sticky top-0 z-10 -mx-4 mb-4 flex items-center gap-2 border-b-[3px] border-ink bg-night-900/90 px-4 py-3 backdrop-blur">
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-lg leading-tight text-gold">{room.gameId ? gameT(room.gameId)('name') : t('app_name')}</div>
          <div className="font-display text-xs tracking-widest text-ink/60">{room.code}</div>
        </div>
        {isAdmin && room.status !== 'lobby' && (
          <button className="btn-ghost btn-small shrink-0 whitespace-nowrap" onClick={toLobby} title={t('back_to_lobby')} aria-label={t('back_to_lobby')}>
            <span aria-hidden className="sm:hidden">⌂</span><span className="hidden sm:inline">{t('back_to_lobby')}</span>
          </button>
        )}
        <MusicToggle room={room} isAdmin={isAdmin} />
        <MuteToggle />
        {/* In a game the header gets crowded on small phones; the language is picked in the lobby */}
        <div className={room.status !== 'lobby' ? 'hidden shrink-0 sm:block' : 'shrink-0'}><LanguageSwitcher /></div>
        <button className="btn-ghost btn-small shrink-0 whitespace-nowrap" onClick={leave} title={t('leave')} aria-label={t('leave')}>
          {room.status !== 'lobby'
            ? <><span aria-hidden className="sm:hidden">✕</span><span className="hidden sm:inline">{t('leave')}</span></>
            : t('leave')}
        </button>
      </header>

      {!snap.connected && (
        <div className="mb-3 rounded-2xl border-[3px] border-ink bg-coral px-4 py-2 text-sm font-bold text-ink">{t('disconnected')}</div>
      )}

      {room.status !== 'lobby' ? (
        <GameStage room={room} seats={snap.seats} isAdmin={isAdmin} />
      ) : inSettings ? (
        <SettingsScreen room={room} isAdmin={isAdmin} onClose={() => setSettingsOpen(false)} />
      ) : (
        <Lobby room={room} seats={snap.seats} isAdmin={isAdmin} onOpenSettings={() => setSettingsOpen(true)} />
      )}
      <StartingOverlay room={room} />
    </div>
  );
}

// ── Lobby ────────────────────────────────────────────────────────────────────

function useCheck(): [string | null, Check] {
  const { tError } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const check = useCallback<Check>(res => {
    setError(res.ok ? null : tError(res.code ?? 'internal_error', res.params));
    return res.ok;
  }, [tError]);
  return [error, check];
}

function Lobby({ room, seats, isAdmin, onOpenSettings }: {
  room: RoomInfo; seats: Seat[]; isAdmin: boolean; onOpenSettings: () => void;
}) {
  const { t, gameT, lang } = useI18n();
  const [error, check] = useCheck();
  const [localName, setLocalName] = useState('');
  const [pressed, setPressed] = useState(false);
  const starting = pressed || room.starting;
  const [copied, setCopied] = useState(false);
  /** Own seat whose avatar picker is open (tap your picture in the lobby) */
  const [pickFor, setPickFor] = useState<string | null>(null);
  const pickSeat = room.players.find(p => p.id === pickFor && seats.some(s => s.id === p.id));
  const game = room.gameId ? clientGame(room.gameId) : undefined;
  const gt = room.gameId ? gameT(room.gameId) : null;
  const listing = useGameListings().find(g => g.id === room.gameId);
  /** The server would refuse the start: say so at the button, not only at the top */
  const tooFew = !!listing && room.players.length < listing.minPlayers;

  const addLocal = async (e: FormEvent) => {
    e.preventDefault();
    if (!localName.trim()) return;
    if (check(await roomClient.addLocal(localName.trim()))) setLocalName('');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl(room.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* no clipboard on http */ }
  };

  return (
    <div className="flex flex-col gap-5">
      <DarkTable />
      {error && <div className="rounded-2xl bg-coral px-4 py-3 font-bold text-white shadow-hard-sm">{error}</div>}

      <BookPage seed={3}>
        <div className="-mx-2 -mt-1 mb-2 grid h-16 place-items-center bg-contain bg-center bg-no-repeat" style={{ backgroundImage: 'url(/art/book/ribbon.webp)' }}>
          <span className="-mt-1 max-w-[62%] truncate font-display text-2xl text-white [text-shadow:0_2px_0_rgba(150,40,30,.35)]">{gt ? gt('name') : t('app_name')}</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="shrink-0 rounded-lg bg-white p-1.5 shadow-hard"><Qr text={joinUrl(room.code)} className="h-28 w-28 !rounded" /></div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold">{t('room_code')}</div>
            <div className="font-display text-5xl leading-none tracking-[0.18em] text-ink">{room.code}</div>
            <p className="mt-1 text-xs font-semibold text-ink/70">{t('invite_hint', { code: room.code })}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-primary btn-small" onClick={() => void copy()}>{copied ? t('copied') : t('copy_link')}</button>
          <a className="btn-ghost btn-small" href={tvUrl(room.code)} target="_blank" rel="noreferrer">📺 {t('open_tv_screen')}</a>
        </div>
      </BookPage>

      <BookPage seed={9} tilt="rotate-[0.5deg]">
        <div className="relative -mx-1 overflow-hidden rounded-sm bg-cover bg-center pb-3 pt-2" style={{ backgroundImage: 'url(/art/book/scene.webp)', clipPath: torn(5, 40, 1.2, 2) }}>
          <div className="paper-tag mx-auto mb-14 w-fit px-4 py-1 font-display text-lg">{t('tv_who_plays')} · {room.players.length}</div>
          <ul className="flex flex-wrap justify-center gap-x-2 gap-y-3 px-2">
            {room.players.map((p, i) => {
              const own = seats.some(s => s.id === p.id);
              const pic = (
                <span className={p.online ? 'animate-bob' : ''} style={{ animationDelay: `${-(i * 0.7) % 2.6}s` }}>
                  <span className={`relative block rounded-full ${own ? 'shadow-[0_0_0_3px_#ffd84a,0_4px_6px_rgba(40,20,30,.45)]' : 'shadow-[0_0_0_3px_#fff,0_4px_6px_rgba(40,20,30,.45)]'}`}>
                    <Avatar name={p.name} avatar={p.avatar} size={52} dim={!p.online} />
                    {own && <span aria-hidden className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full border-2 border-ink bg-[#ffd84a] text-[11px] leading-none">✏️</span>}
                  </span>
                </span>
              );
              return (
                <li key={p.id} className="flex w-[4.6rem] animate-pop flex-col items-center gap-1">
                  {own
                    ? <button type="button" aria-label={t('pick_avatar')} aria-expanded={pickFor === p.id} onClick={() => setPickFor(f => f === p.id ? null : p.id)}>{pic}</button>
                    : pic}
                  <span className="paper-tag line-clamp-2 max-w-[110%] px-1.5 [overflow-wrap:normal] py-0.5 text-center text-xs font-black leading-tight">
                    {room.admins.includes(p.id) && <Crown className="mr-0.5 inline h-2.5 w-3 align-[-1px]" />}{p.name}
                  </span>
                </li>
              );
            })}
          </ul>
          {!pickSeat && seats.length > 0 && (
            <p className="paper-tag mx-auto mt-3 w-fit px-3 py-1 text-center text-xs font-bold">✏️ {t('avatar_hint')}</p>
          )}
        </div>
        {pickSeat && (
          <div className="mt-3 animate-pop rounded-xl bg-white p-3 shadow-hard-sm">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-display text-lg">{t('pick_avatar')}{seats.length > 1 ? ` · ${pickSeat.name}` : ''}</span>
              <button type="button" className="btn-ghost btn-small" onClick={() => setPickFor(null)}>✕</button>
            </div>
            <AvatarPicker label={t('pick_avatar')} value={pickSeat.avatar} onPick={a => void roomClient.setAvatar(pickSeat.id, a).then(r => { if (check(r)) setPickFor(null); })} />
          </div>
        )}
        <details className="group mt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between font-display text-lg">
            {t('players')} ({room.players.length})<span className="text-sm text-ink/50 group-open:rotate-180">▾</span>
          </summary>
          <ul className="mt-2 space-y-1.5">
            {room.players.map(p => (
              <PlayerRow key={p.id} player={p} room={room} seats={seats} isAdmin={isAdmin} check={check} />
            ))}
          </ul>
          <form className="mt-3" onSubmit={e => void addLocal(e)}>
            <label className="label">{t('add_local')}</label>
            <div className="flex gap-2">
              <input className="input py-2 text-base" value={localName} maxLength={20} placeholder={t('name_placeholder')} onChange={e => setLocalName(e.target.value)} />
              <button className="btn-ghost shrink-0" disabled={!localName.trim()}>{t('add')}</button>
            </div>
            <p className="mt-1 text-xs text-ink/50">{t('add_local_hint')}</p>
          </form>
        </details>
      </BookPage>

      <BookPage seed={14} tilt="-rotate-[0.4deg]">
        <h2 className="mb-3 text-xl">{isAdmin ? t('choose_game') : t('game')}</h2>
        {isAdmin ? (
          <div className="grid gap-2.5">
            {clientGames.map((g, i) => {
              const sel = g.id === room.gameId;
              return (
                <button
                  key={g.id}
                  onClick={() => void roomClient.selectGame(g.id).then(check)}
                  className={`flex items-center gap-3 p-3 text-left transition active:translate-y-[2px] ${sel ? '-rotate-1 scale-[1.02] text-white' : 'bg-white text-ink'}`}
                  style={{ clipPath: torn(20 + i, 30, 1.2, 3), background: sel ? ['#ff8a7a', '#5fc4b0', '#f5b520', '#8fb8ff'][i % 4] : undefined, filter: 'drop-shadow(0 2px 2px rgba(80,60,40,.3))' }}
                >
                  <GameIcon id={g.id} size={52} />
                  <span>
                    <span className="block font-display text-lg tracking-wide">{gameT(g.id)('name')}</span>
                    <span className={`block text-sm font-semibold ${sel ? 'text-white/90' : 'text-ink/65'}`}>{gameT(g.id)('tagline')}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : gt ? (
          <div className="flex items-center gap-3">
            <GameIcon id={room.gameId!} size={48} />
            <span>
              <span className="block font-bold">{gt('name')}</span>
              <span className="block text-sm text-ink/65">{gt('tagline')}</span>
            </span>
          </div>
        ) : (
          <p className="text-ink/65">{t('admin_choosing')}</p>
        )}

        {game && gt && (game.Settings || game.SettingsSummary) && (
          <div className="mt-4 flex items-center gap-3 border-t border-dashed border-ink/20 pt-4">
            <div className="min-w-0 flex-1 text-sm text-ink/75">
              {game.SettingsSummary && (
                <Suspense fallback={null}>
                  <game.SettingsSummary config={room.config} t={gt} lang={lang} />
                </Suspense>
              )}
            </div>
            {game.Settings && (
              <button className="btn-ghost btn-small shrink-0" onClick={onOpenSettings}>
                ⚙ {isAdmin ? t('settings') : t('show_settings')}
              </button>
            )}
          </div>
        )}
      </BookPage>

      {listing?.teams && <Teams room={room} seats={seats} check={check} />}

      {isAdmin && tooFew && <p className="text-center text-sm font-bold text-white/80">{t('too_few_players', { min: listing!.minPlayers })}</p>}
      {isAdmin ? (
        <button
          className="ribbon-btn"
          disabled={!room.gameId || starting || tooFew}
          onClick={() => {
            setPressed(true);
            void roomClient.start().then(res => { setPressed(false); check(res); });
          }}
        >
          {starting
            ? <><span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" /> {t('starting')}</>
            : <>▶ {room.gameId ? t('start') : t('choose_game_first')}</>}
        </button>
      ) : room.starting ? (
        <p className="flex items-center justify-center gap-2 rounded-full bg-[#5b4a72] px-4 py-3 text-center font-bold text-white">
          <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" /> {t('game_starting')}
        </p>
      ) : room.gameId ? (
        <p className="rounded-full bg-[#5b4a72] px-4 py-3 text-center font-bold text-white">{t('waiting_for_admin')}</p>
      ) : null}
    </div>
  );
}

/** The lobby is an open book on a dark table, like the TV: darkens the page while mounted */
function DarkTable() {
  useEffect(() => {
    document.body.classList.add('book-table');
    return () => document.body.classList.remove('book-table');
  }, []);
  return null;
}

/** A torn book page with coloured paper layers peeking out underneath */
function BookPage({ seed, tilt = '', children }: { seed: number; tilt?: string; children: ReactNode }) {
  return (
    <section className={`relative ${tilt}`}>
      <div className="absolute inset-0 translate-x-1.5 translate-y-1 rotate-[1.2deg] bg-coral" style={{ clipPath: torn(seed + 1, 40, 1.5, 2.5) }} aria-hidden />
      <div className="absolute inset-0 -translate-x-1 translate-y-1.5 -rotate-[1deg] bg-accent" style={{ clipPath: torn(seed + 2, 40, 1.5, 2.5) }} aria-hidden />
      <div className="paper-drop-sm relative">
        <div className="paper-sheet px-5 pb-6 pt-5" style={{ clipPath: torn(seed, 40, 1.2, 1.6) }}>{children}</div>
      </div>
    </section>
  );
}

function PlayerRow({ player: p, room, seats, isAdmin, check }: {
  player: PlayerInfo; room: RoomInfo; seats: Seat[]; isAdmin: boolean; check: Check;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const local = seats.some(s => s.id === p.id);
  const main = seats[0]?.id === p.id;
  const admin = room.admins.includes(p.id);
  const canManage = isAdmin && !main;
  const canRemoveLocal = local && !main;

  return (
    <li className="animate-pop rounded-2xl border-2 border-ink bg-night-700">
      <button
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
        disabled={!canManage && !local}
        onClick={() => setOpen(o => !o)}
      >
        <span className="relative">
          <Avatar name={p.name} avatar={p.avatar} size={40} dim={!p.online} />
          <span className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-ink ${p.online ? 'bg-mint' : 'bg-ink/20'}`} />
        </span>
        <span className={`flex-1 font-bold ${p.online ? '' : 'text-ink/40'}`}>
          {p.name}
          {admin && <span title={t('admin')}><Crown className="ml-1.5 inline h-3.5 w-4 align-[-1px]" /></span>}
          {local && <span className="ml-2 text-xs text-ink/40">{t('on_this_device')}</span>}
          {!p.online && <span className="ml-2 text-xs text-ink/40">{t('offline')}</span>}
        </span>
        {(canManage || local) && <span className="text-ink/40">{open ? '▴' : '▾'}</span>}
      </button>
      {open && local && (
        <div className="px-3 pb-3">
          <AvatarPicker label={t('pick_avatar')} value={p.avatar} onPick={a => void roomClient.setAvatar(p.id, a).then(check)} />
        </div>
      )}
      {open && (canManage || canRemoveLocal) && (
        <div className="flex flex-wrap gap-2 px-3 pb-3">
          {canManage && (
            <button
              className="btn-ghost btn-small bg-night-600"
              onClick={() => void roomClient.setAdmin(p.id, !admin).then(r => { if (check(r)) setOpen(false); })}
            >
              {admin ? t('remove_admin') : `👑 ${t('make_admin')}`}
            </button>
          )}
          {canRemoveLocal ? (
            <button className="btn-ghost btn-small bg-night-600" onClick={() => roomClient.removeLocal(p.id)}>{t('remove')}</button>
          ) : canManage && (
            <button
              className="btn-ghost btn-small bg-night-600 text-coral"
              onClick={() => window.confirm(t('kick_confirm', { name: p.name })) && roomClient.kick(p.id)}
            >
              {t('kick')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// ── Settings ─────────────────────────────────────────────────────────────────

/** The game's own settings screen; the platform only adds the title bar and "Done" */
function SettingsScreen({ room, isAdmin, onClose }: { room: RoomInfo; isAdmin: boolean; onClose: () => void }) {
  const { t, gameT, lang, tError } = useI18n();
  const [error, check] = useCheck();
  const game = clientGame(room.gameId!);
  const gt = useMemo(() => gameT(room.gameId!), [gameT, room.gameId]);

  const onChange = useCallback<GameSettingsProps['onChange']>(async config => {
    const res = await roomClient.setConfig(config);
    check(res);
    return res.ok ? null : tError(res.code, res.params);
  }, [check, tError]);

  const request = useCallback<GameSettingsProps['request']>(async req => {
    const res = await roomClient.settingsRequest(req);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return res.ok ? { ok: true, data: res.data as any } : { ok: false, error: tError(res.code, res.params) };
  }, [tError]);

  if (!game?.Settings) return null;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center gap-3">
        <button className="btn-ghost btn-small" onClick={onClose}>← {t('back')}</button>
        <h2 className="flex flex-1 items-center gap-2 truncate text-xl"><GameIcon id={room.gameId!} size={32} /> {t('settings')}</h2>
        <button className="btn-primary btn-small" onClick={onClose}>{t('done')}</button>
      </div>
      {!isAdmin && <div className="rounded-xl bg-night-800 px-4 py-2 text-sm text-ink/60">{t('settings_read_only')}</div>}
      {error && <div className="rounded-2xl border-[3px] border-ink bg-coral px-4 py-3 font-bold text-ink shadow-hard-sm">{error}</div>}
      <Suspense fallback={<div className="text-ink/50">…</div>}>
        <game.Settings
          config={room.config}
          readOnly={!isAdmin}
          onChange={onChange}
          request={request}
          players={room.players}
          t={gt}
          lang={lang}
        />
      </Suspense>
    </div>
  );
}

/** Mid-game: someone whose phone died (or who lost their seat on a reload) continues on this device */
function TakeOverSeats({ room, seats }: { room: RoomInfo; seats: Seat[] }) {
  const { t, tError } = useI18n();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offline = room.players.filter(p => !p.online && !p.spectator && !seats.some(s => s.id === p.id));
  if (offline.length === 0 || room.status !== 'playing') return null;
  return (
    <div className="mt-2 text-sm">
      <button className="text-ink/50 underline" onClick={() => setOpen(o => !o)}>{t('take_over_title')}</button>
      {open && (
        <div className="mt-2 flex flex-wrap gap-2">
          {offline.map(p => (
            <button
              key={p.id}
              className="btn-ghost btn-small"
              onClick={() => void roomClient.addLocal(p.name).then(r => setError(r.ok ? null : tError(r.code, r.params)))}
            >
              <Avatar name={p.name} avatar={p.avatar} size={20} /> {t('take_over', { name: p.name })}
            </button>
          ))}
          {error && <p className="w-full text-coral">{error}</p>}
        </div>
      )}
    </div>
  );
}

// ── Game ─────────────────────────────────────────────────────────────────────

function GameStage({ room, seats, isAdmin }: { room: RoomInfo; seats: Seat[]; isAdmin: boolean }) {
  const { t, gameT, lang, tError } = useI18n();
  const game = room.gameId ? clientGame(room.gameId) : undefined;
  const [activeId, setActiveId] = useState(seats[0]?.id);
  const [cover, setCover] = useState<string | null>(null);
  const prevNeeds = useRef<Record<string, boolean>>({});

  // Shared phone: whoever has to act gets the screen, behind a "pass the phone" cover
  useEffect(() => {
    const needs = Object.fromEntries(seats.map(s => [s.id, !!s.view?.needsAction]));
    const active = seats.find(s => s.id === activeId) ?? seats[0];
    if (active && !needs[active.id]) {
      const next = seats.find(s => needs[s.id] && !prevNeeds.current[s.id]) ?? seats.find(s => needs[s.id]);
      if (next && next.id !== active.id) {
        setActiveId(next.id);
        if (seats.length > 1) setCover(next.id);
      }
    }
    prevNeeds.current = needs;
  }, [seats, activeId]);

  const seat = seats.find(s => s.id === activeId) ?? seats[0];
  const player = room.players.find(p => p.id === seat?.id);
  const spectator = !player || player.spectator;
  const gt = useMemo(() => gameT(room.gameId ?? ''), [gameT, room.gameId]);

  if (!game || !seat) return null;
  const msg = seat.view;
  const props: GameUiProps | null = msg && {
    view: msg.view,
    me: spectator ? null : seat.id,
    players: room.players,
    result: msg.result,
    t: gt,
    lang,
    serverTime: roomClient.serverTime,
    onCue: roomClient.onCue,
    audio: gameAudio,
    log: roomClient.log,
    admin: room.admins.includes(seat.id),
    request: async req => {
      const res = await roomClient.settingsRequest(req);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return res.ok ? { ok: true, data: res.data as any } : { ok: false, error: tError(res.code, res.params) };
    },
    send: async action => {
      const res = await roomClient.action(seat.id, action);
      return res.ok ? null : tError(res.code, res.params);
    },
    otherSeats: seats
      .filter(s => s.id !== seat.id && room.players.some(p => p.id === s.id && !p.spectator))
      .map(s => ({ id: s.id, name: s.name })),
    sendAs: async (id, action) => {
      if (!seats.some(s => s.id === id)) return tError('not_allowed');
      const res = await roomClient.action(id, action);
      return res.ok ? null : tError(res.code, res.params);
    },
  };

  const coverName = cover && seats.find(s => s.id === cover)?.name;

  return (
    <div className="flex flex-col gap-4">
      {seats.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {seats.map(s => (
            <button
              key={s.id}
              onClick={() => { setActiveId(s.id); setCover(null); }}
              className={`btn-small btn ${s.id === seat.id ? 'bg-accent text-ink' : 'bg-night-700'}`}
            >
              {s.name}{s.view?.needsAction && ' •'}
            </button>
          ))}
        </div>
      )}

      {spectator && <div className="rounded-xl bg-night-800 px-4 py-2 text-sm text-ink/60">{t('watching')}</div>}

      {coverName ? (
        <button onClick={() => setCover(null)} className="card flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
          <span className="text-6xl">📱</span>
          <span className="text-2xl font-bold">{t('pass_to', { name: coverName })}</span>
          <span className="btn-primary mt-2">{t('your_turn')} – {coverName}</span>
        </button>
      ) : (
        <>
          {msg?.result && !game.ownResult && <Ranking result={msg.result} players={room.players} />}
          {props && (
            <Suspense fallback={<div className="text-ink/50">…</div>}>
              <game.Game {...props} />
            </Suspense>
          )}
          {room.status === 'ended' && isAdmin && (
            <div className="flex flex-col gap-2">
              <button className="btn-primary py-4 text-lg" onClick={() => {
                // Same game, same settings, straight back in
                roomClient.endGame();
                void roomClient.start();
              }}>↻ {t('play_again_same')}</button>
              <button className="btn-ghost py-3" onClick={() => roomClient.endGame()}>⌂ {t('play_again')}</button>
            </div>
          )}
          <TakeOverSeats room={room} seats={seats} />
        </>
      )}
    </div>
  );
}

