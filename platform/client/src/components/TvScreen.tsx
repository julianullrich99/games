import { Suspense, useEffect, useMemo, useState } from 'react';
import { Crown } from './Crown';
import { GameIcon } from './GameIcon';
import { Avatar, CutLetters, Host } from '@games/ui';
import type { RoomInfo } from '@games/shared';
import { useGameListings } from '../useApi';
import { clientGame } from '../games';
import { useI18n } from '../i18n';
import { roomClient } from '../socket/roomClient';
import { useRoom } from '../socket/useRoom';
import { Qr, joinUrl } from './Qr';
import { Ranking } from './Ranking';
import { MuteToggle } from './MuteToggle';
import { MusicToggle } from './MusicToggle';
import { setMusicAuto, setMusicVolumeOverride } from '../music';
import { LanguageSwitcher } from '../i18n';
import { gameAudio } from '../services';

/** Big screen: join QR in the lobby, the game's TV view while playing. No seat, no input. */
export function TvScreen({ code }: { code: string }) {
  useEffect(() => setMusicAuto(true), []);
  const snap = useRoom();
  const { t, gameT, lang } = useI18n();
  const room = snap.room;
  const view = snap.tvView;
  // The TV plays music at the volume an admin set for the room
  useEffect(() => {
    setMusicVolumeOverride(room ? room.tvMusic : null);
    return () => setMusicVolumeOverride(null);
  }, [room?.tvMusic]); // eslint-disable-line react-hooks/exhaustive-deps
  // Browsers only play sound after one click/tap on the page
  const [needsTap, setNeedsTap] = useState(true);
  useEffect(() => {
    const done = () => setNeedsTap(false);
    window.addEventListener('pointerdown', done, { once: true });
    window.addEventListener('keydown', done, { once: true });
    return () => {
      window.removeEventListener('pointerdown', done);
      window.removeEventListener('keydown', done);
    };
  }, []);
  const game = room?.gameId ? clientGame(room.gameId) : undefined;
  const gt = useMemo(() => gameT(room?.gameId ?? ''), [gameT, room?.gameId]);

  if (!room) {
    return <div className="flex h-full items-center justify-center text-3xl text-ink/60">{t('connecting')} {code}</div>;
  }

  const url = joinUrl(room.code);
  const Tv = game?.Tv ?? game?.Game;

  if (room.status === 'lobby' || !view) {
    return (
      <div className="relative h-full overflow-hidden bg-night-950">
        <TvLobby room={room} url={url} />
        <div className="absolute right-3 top-3 z-20 flex items-center gap-2 opacity-60 transition hover:opacity-100">
          <MusicToggle tv room={room} />
          <MuteToggle />
          <LanguageSwitcher />
        </div>
        {needsTap && (
          <button className="btn-primary absolute bottom-4 left-1/2 z-20 -translate-x-1/2 text-base" onClick={() => setNeedsTap(false)}>
            🔊 {t('tv_tap_for_sound')}
          </button>
        )}
        {!snap.connected && <div className="absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-xl border-[3px] border-ink bg-coral px-4 py-2 font-bold text-ink">{t('disconnected')}</div>}
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col p-8 text-xl">
      <header className="mb-6 flex items-center gap-6">
        <div className="title-pop flex -rotate-2 items-center gap-4 text-5xl">{game && room.gameId && <GameIcon id={room.gameId} size={64} />}{game ? gt('name') : t('app_name')}</div>
        <div className="flex-1" />
        <div className="text-right">
          <div className="title-pop text-5xl tracking-[0.25em] !text-coral">{room.code}</div>
          <div className="text-base font-bold text-ink/60">{window.location.host}</div>
        </div>
        <Qr text={url} className="h-24 w-24 border-[3px] border-ink" />
        <div className="flex flex-col items-end gap-2">
          <MusicToggle big tv room={room} />
          <MuteToggle big />
          <LanguageSwitcher />
        </div>
      </header>

      {needsTap && (
        <button className="mb-4 rounded-xl bg-accent/20 px-4 py-3 text-left text-gold" onClick={() => setNeedsTap(false)}>
          🔊 {t('tv_tap_for_sound')}
        </button>
      )}

      {!snap.connected && <div className="mb-4 rounded-xl bg-coral/20 px-4 py-2 text-coral">{t('disconnected')}</div>}

      {(
        <div className="flex flex-1 flex-col gap-6">
          {view.result && !game?.ownResult && <Ranking result={view.result} players={room.players} big />}
          {Tv && (
            <Suspense fallback={null}>
              <Tv
                view={view.view}
                me={null}
                players={room.players}
                result={view.result}
                t={gt}
                lang={lang}
                serverTime={roomClient.serverTime}
                onCue={roomClient.onCue}
                audio={gameAudio}
                log={roomClient.log}
                send={async () => null}
                otherSeats={[]}
                sendAs={async () => null}
                admin={false}
                request={async req => {
                  const res = await roomClient.settingsRequest(req);
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  return res.ok ? { ok: true, data: res.data as any } : { ok: false, error: res.code };
                }}
              />
            </Suspense>
          )}
        </div>
      )}
    </div>
  );
}

/** Seats shown on the TV: every player, then free places up to a full row (at least 8) */
function slotCount(players: number): number {
  const cols = players > 8 ? 6 : 4;
  return Math.max(8, Math.ceil((players + 1) / cols) * cols);
}

/** Lobby on the big screen: an open storybook. Left page: game, QR and code; right page: the cast on the village square. */
function TvLobby({ room, url }: { room: RoomInfo; url: string }) {
  const { t, gameT } = useI18n();
  const listing = useGameListings().find(g => g.id === room.gameId);
  const gt = room.gameId ? gameT(room.gameId) : null;
  const admin = room.players.find(p => p.id === room.admins[0])?.name ?? '';
  const newest = room.players.at(-1);
  const missing = listing ? Math.max(0, listing.minPlayers - room.players.length) : 0;
  const line = room.players.length === 0
    ? t('host_empty')
    : [
        newest ? t('host_welcome', { name: newest.name }) : '',
        !gt ? t('host_pick_game', { name: admin }) : missing > 0 ? t('host_need_more', { game: gt('name'), count: missing }) : t('host_ready', { name: admin, game: gt('name') }),
      ].join(' ');
  // The host talks for a moment whenever the line changes
  const [talking, setTalking] = useState(true);
  useEffect(() => {
    setTalking(true);
    const id = setTimeout(() => setTalking(false), Math.min(6000, 400 + line.length * 55));
    return () => clearTimeout(id);
  }, [line]);
  const slots = slotCount(room.players.length);
  const cols = slots > 8 ? 6 : 4;

  const rows = Math.ceil(slots / cols);
  const size = cols === 4 ? (rows > 2 ? 4.6 : 5.6) : rows > 3 ? 3.3 : 4;

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-night-950" style={{ backgroundImage: 'var(--paper-noise)' }}>
      {/* The book art is scaled so its pages sit at: left 11.6–49.3cqw, right 53.1–86.9cqw, 3.9–51.4cqw down */}
      <div className="tv-stage relative aspect-video w-[min(100vw,177.78vh)] bg-[length:125%] bg-center bg-no-repeat text-ink" style={{ backgroundImage: 'url(/art/book/book.webp)' }}>
        <div className="absolute left-[2cqw] top-[1.4cqw] z-10 text-[2.6cqw]"><CutLetters text={t('app_name')} /></div>

        {/* left page */}
        <div className="absolute left-[11.6cqw] top-[3.9cqw] flex h-[47.5cqw] w-[37.7cqw] flex-col items-center pt-[2.4cqw] text-center">
          <div className="relative grid h-[7.4cqw] w-[31cqw] place-items-center bg-contain bg-center bg-no-repeat" style={{ backgroundImage: 'url(/art/book/ribbon.webp)' }}>
            <span className="-mt-[0.4cqw] max-w-[22cqw] truncate font-display text-[3.2cqw] text-white [text-shadow:0_0.2cqw_0_rgba(150,40,30,.35)]">{gt ? gt('name') : t('app_name')}</span>
          </div>
          <div className="mt-[1.6cqw] rounded-[0.8cqw] bg-white p-[0.8cqw] shadow-hard"><Qr text={url} className="h-[15cqw] w-[15cqw] !rounded-[0.4cqw]" /></div>
          <div className="mt-[1.2cqw] text-[1.6cqw] font-extrabold text-ink/70">{t('tv_join_at')} {window.location.host}</div>
          <div className="mt-[0.6cqw] text-[1.8cqw] font-extrabold">{t('room_code')}</div>
          <div className="font-display text-[6cqw] leading-none tracking-[0.25em] text-ink">{room.code}</div>
        </div>

        {/* right page: the village square */}
        <div className="paper-drop absolute left-[54.4cqw] top-[5.4cqw] h-[44.4cqw] w-[31.2cqw] rotate-[0.4deg]">
          <div className="relative h-full w-full bg-cover bg-center" style={{ backgroundImage: 'url(/art/book/scene.webp)', clipPath: torn(5, 50, 1.2) }}>
            <div className="paper-tag absolute left-1/2 top-[1.4cqw] -translate-x-1/2 px-[2.2cqw] py-[0.5cqw] font-display text-[2.2cqw]">
              {listing && listing.maxPlayers <= 12 ? t('tv_count_of', { count: room.players.length, max: listing.maxPlayers }) : t('player_count', { count: room.players.length })}
            </div>
            <ul className="absolute inset-x-[1.4cqw] bottom-[6.2cqw] top-[15cqw] grid content-end gap-x-[0.6cqw] gap-y-[0.8cqw]" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
              {Array.from({ length: slots }, (_, i) => {
                const p = room.players[i];
                return p ? (
                  <li key={p.id} className="flex min-w-0 animate-pop flex-col items-center gap-[0.4cqw]">
                    <span className={p.online ? 'animate-bob' : ''} style={{ animationDelay: `${-(i * 0.7) % 2.6}s` }}>
                      <span className="block rounded-full" style={{ width: `${size}cqw`, height: `${size}cqw` }}>
                        <AvatarFill name={p.name} avatar={p.avatar} dim={!p.online} />
                      </span>
                    </span>
                    <span className={`paper-tag line-clamp-2 max-w-full break-words px-[0.7cqw] py-[0.15cqw] text-center font-extrabold leading-tight ${p.online ? '' : 'opacity-50'}`} style={{ fontSize: `${Math.max(1, size * 0.23)}cqw` }}>
                      {room.admins.includes(p.id) && <Crown className="mr-[0.3cqw] inline h-[1em] w-[1.3em] align-[-0.1em]" />}{p.name}
                    </span>
                  </li>
                ) : (
                  <li key={`free-${i}`} className="flex flex-col items-center gap-[0.4cqw]">
                    <span className="grid place-items-center rounded-full border-[0.25cqw] border-dashed !border-ink/30 bg-white/40 font-display text-ink/35" style={{ width: `${size}cqw`, height: `${size}cqw`, fontSize: `${size * 0.4}cqw` }}>+</span>
                  </li>
                );
              })}
            </ul>
            <div key={line} className="absolute inset-x-[2cqw] bottom-[1.4cqw] animate-pop rounded-full bg-[#5b4a72]/90 px-[1.6cqw] py-[0.8cqw] text-center text-[1.45cqw] font-bold leading-snug text-white">
              {line}
            </div>
          </div>
        </div>

        <Host talking={talking} className="absolute bottom-[0.4cqw] left-[1.5cqw] z-10 h-[11cqw] w-[10cqw]" />
        {gt && missing === 0 && room.players.length > 0 && (
          <div className="ribbon absolute bottom-[1.2cqw] right-[3cqw] z-10 animate-wiggle bg-coral px-[2.8cqw] py-[1cqw] font-display text-[1.8cqw] text-white">
            {t('tv_starts_soon', { name: admin })}
          </div>
        )}
      </div>
    </div>
  );
}

/** clip-path polygon with deckled (torn paper) edges; stable per seed */
function torn(seed: number, n = 46, depth = 1.4): string {
  let x = seed;
  const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647) * depth;
  const pts: string[] = [];
  const h = Math.round(n / 2);
  for (let i = 0; i <= n; i++) pts.push(`${(i * 100) / n}% ${rnd()}%`);
  for (let i = 0; i <= h; i++) pts.push(`${100 - rnd()}% ${(i * 100) / h}%`);
  for (let i = 0; i <= n; i++) pts.push(`${100 - (i * 100) / n}% ${100 - rnd()}%`);
  for (let i = 0; i <= h; i++) pts.push(`${rnd()}% ${100 - (i * 100) / h}%`);
  return `polygon(${pts.join(',')})`;
}

/** Avatar that fills its box (sizes in container units) */
function AvatarFill({ name, avatar, dim }: { name: string; avatar: string; dim: boolean }) {
  return (
    <span className="block h-full w-full [&>span]:!h-full [&>span]:!w-full [&>span]:!shadow-[0_0.3cqw_0.3cqw_rgba(80,60,40,.35)]">
      <Avatar name={name} avatar={avatar} size={64} dim={dim} />
    </span>
  );
}
