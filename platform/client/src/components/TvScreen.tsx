import { Suspense, useEffect, useMemo, useState } from 'react';
import { Avatar } from '@games/ui';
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
    return <div className="flex h-full items-center justify-center text-3xl text-white/60">{t('connecting')} {code}</div>;
  }

  const url = joinUrl(room.code);
  const Tv = game?.Tv ?? game?.Game;

  return (
    <div className="flex min-h-full flex-col p-8 text-xl">
      <header className="mb-6 flex items-center gap-6">
        <div className="text-4xl font-black">{game ? `${gt('icon')} ${gt('name')}` : `🎲 ${t('app_name')}`}</div>
        <div className="flex-1" />
        <div className="text-right">
          <div className="font-mono text-5xl font-black tracking-[0.3em] text-accent">{room.code}</div>
          <div className="text-base text-white/50">{window.location.host}</div>
        </div>
        {room.status !== 'lobby' && <Qr text={url} className="h-24 w-24" />}
        <div className="flex flex-col items-end gap-2">
          <MusicToggle big tv room={room} />
          <MuteToggle big />
          <LanguageSwitcher />
        </div>
      </header>

      {needsTap && (
        <button className="mb-4 rounded-xl bg-accent/20 px-4 py-3 text-left text-accent" onClick={() => setNeedsTap(false)}>
          🔊 {t('tv_tap_for_sound')}
        </button>
      )}

      {!snap.connected && <div className="mb-4 rounded-xl bg-coral/20 px-4 py-2 text-coral">{t('disconnected')}</div>}

      {room.status === 'lobby' || !view ? (
        <div className="flex flex-1 items-center justify-center gap-16">
          <Qr text={url} className="h-[min(50vh,28rem)] w-[min(50vh,28rem)]" />
          <div>
            <p className="mb-6 text-3xl text-white/70">{t('invite_hint', { code: room.code })}</p>
            <ul className="flex max-w-xl flex-wrap gap-3">
              {room.players.map(p => (
                <li key={p.id} className={`flex items-center gap-3 rounded-2xl px-5 py-3 text-3xl font-bold ${p.online ? 'bg-night-700' : 'bg-night-800 text-white/30'}`}>
                  <Avatar name={p.name} avatar={p.avatar} size={44} dim={!p.online} />
                  {p.name}
                </li>
              ))}
            </ul>
            {room.players.length === 0 && <p className="text-white/50">{t('tv_waiting')}</p>}
          </div>
        </div>
      ) : (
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
