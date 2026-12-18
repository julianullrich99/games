import { Suspense, useMemo } from 'react';
import { clientGame } from '../games';
import { useI18n } from '../i18n';
import { roomClient } from '../socket/roomClient';
import { useRoom } from '../socket/useRoom';
import { Qr, joinUrl } from './Qr';
import { Ranking } from './Ranking';

/** Big screen: join QR in the lobby, the game's TV view while playing. No seat, no input. */
export function TvScreen({ code }: { code: string }) {
  const snap = useRoom();
  const { t, gameT, lang } = useI18n();
  const room = snap.room;
  const view = snap.tvView;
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
      </header>

      {!snap.connected && <div className="mb-4 rounded-xl bg-coral/20 px-4 py-2 text-coral">{t('disconnected')}</div>}

      {room.status === 'lobby' || !view ? (
        <div className="flex flex-1 items-center justify-center gap-16">
          <Qr text={url} className="h-[min(50vh,28rem)] w-[min(50vh,28rem)]" />
          <div>
            <p className="mb-6 text-3xl text-white/70">{t('invite_hint', { code: room.code })}</p>
            <ul className="flex max-w-xl flex-wrap gap-3">
              {room.players.map(p => (
                <li key={p.id} className={`rounded-2xl px-5 py-3 text-3xl font-bold ${p.online ? 'bg-night-700' : 'bg-night-800 text-white/30'}`}>
                  {p.name}
                </li>
              ))}
            </ul>
            {room.players.length === 0 && <p className="text-white/50">{t('tv_waiting')}</p>}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-6">
          {view.result && <Ranking result={view.result} players={room.players} big />}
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
                send={async () => null}
              />
            </Suspense>
          )}
        </div>
      )}
    </div>
  );
}
