import { useEffect } from 'react';
import { CHALLENGE_MS, type Card } from '../shared/types';
import {
  EndScreen,
  IconSpeaker,
  PlayerStrip,
  Record,
  RevealPanel,
  YearPill,
  isPlaying,
  logText,
  nameOf,
  secondsUntil,
  turnTitle,
  useNow,
  useTurnAudio,
  type Props,
} from './parts';
import { useSpotifyTvPlayer, type TvPlayerStatus } from './spotify';

/** Small line about the TV's own Spotify player (only while an account is linked) */
function PlayerBadge({ status, t }: { status: TvPlayerStatus; t: Props['t'] }) {
  if (status === 'off') return null;
  const bad = status !== 'ready' && status !== 'starting';
  return (
    <span className="flex items-center gap-2 text-base" style={{ color: bad ? '#ff9b9b' : 'var(--muted)' }}>
      <IconSpeaker size={18} /> {t(`tv_player_${status}`)}
    </span>
  );
}

/** Horizontal timeline for the big screen, oldest on the left */
function WideTimeline({ cards, pending, reveal }: { cards: Card[]; pending?: number; reveal?: { card: Card; position: number; kept: boolean } | null }) {
  const shown = reveal && !reveal.kept ? [...cards.slice(0, reveal.position), reveal.card, ...cards.slice(reveal.position)] : cards;
  const items: React.ReactNode[] = [];
  for (let i = 0; i <= shown.length; i++) {
    if (pending === i && !reveal) {
      items.push(<div key="pending" className="hx-slot flex h-40 w-32 shrink-0 items-center justify-center"><span className="hx-display text-5xl">?</span></div>);
    }
    if (i < shown.length) {
      const c = shown[i];
      const isReveal = reveal && c === reveal.card;
      items.push(
        <div key={c.trackId + i} className="hx-card flex h-40 w-32 shrink-0 flex-col items-center justify-center gap-2 p-3 text-center"
          style={{ boxShadow: isReveal ? `inset 0 0 0 3px ${reveal!.kept ? '#7EE8AE' : '#ff6b6b'}` : undefined }}>
          <YearPill year={c.releaseYear} big />
          <span className="line-clamp-2 text-sm font-semibold leading-tight">{c.title}</span>
          <span className="line-clamp-1 text-xs hx-muted">{c.artist}</span>
        </div>,
      );
    }
  }
  return <div className="flex flex-wrap justify-center gap-3">{items}</div>;
}

export default function Tv(props: Props) {
  const { view, players, t, serverTime, audio, request, log, lang } = props;
  useTurnAudio(props);
  const now = useNow(serverTime);
  const turn = view.turn;
  const player = useSpotifyTvPlayer({ request, log, audio, lang });

  // Browsers only let the Spotify player sound after a click / key on this page
  useEffect(() => {
    const unlock = () => player.activate();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [player.activate]);

  if (view.over) {
    return (
      <div className="hx flex flex-col gap-6">
        <EndScreen view={view} players={players} t={t} big />
      </div>
    );
  }
  if (!turn) return null;

  const owner = view.entities.find(e => e.id === turn.entityId);
  const left = secondsUntil(turn.deadline, now);
  const challengeLeft = turn.phase === 'challenge' ? secondsUntil(turn.challengeEnds, now) : 0;
  const ring = turn.phase === 'place' && turn.deadline && view.config.turnSeconds
    ? (turn.deadline - now) / (view.config.turnSeconds * 1000)
    : turn.phase === 'challenge' && turn.challengeEnds ? (turn.challengeEnds - now) / CHALLENGE_MS : null;
  const ringLabel = turn.phase === 'place' && view.config.turnSeconds !== null && turn.deadline ? String(left) : turn.phase === 'challenge' ? String(challengeLeft) : '?';
  const last = view.log[view.log.length - 1];

  return (
    <div className="hx flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <span className="hx-display text-4xl">hitster<span style={{ color: 'var(--pink)' }}>.</span></span>
        <span className="flex items-center gap-6">
          <PlayerBadge status={player.status} t={t} />
          <span className="text-lg tabular-nums hx-muted">{view.deckLeft}</span>
        </span>
      </div>
      <PlayerStrip view={view} players={players} t={t} />

      {turn.phase === 'flip' ? (
        <RevealPanel view={view} players={players} t={t} now={now} big />
      ) : (
        <div className="flex items-center justify-center gap-10 rounded-3xl p-8 hx-surface">
          <Record size={180} spinning={isPlaying(view, now, audio.muted())} ring={ring} label={ringLabel} />
          <div className="flex flex-col gap-2">
            <div className="hx-display text-6xl">
              {turn.phase === 'waiting'
                ? t('waiting_offline', { name: nameOf(view, players, turn.activeId, t), s: left })
                : turnTitle(view, players, null, t)}
            </div>
            {turn.speaker && <div className="flex items-center gap-2 text-xl hx-muted"><IconSpeaker size={22} /> {t('playing_on', { device: turn.speaker })}</div>}
            {turn.phase === 'challenge' && (
              <div className="text-2xl hx-muted">
                {t('is_wrong', { name: nameOf(view, players, turn.activeId, t) })}
              </div>
            )}
            {turn.challengers.length > 0 && (
              <div className="text-2xl hx-pink">{t('challengers', { names: turn.challengers.map(id => players.find(p => p.id === id)?.name ?? '?').join(', ') })}</div>
            )}
          </div>
        </div>
      )}

      {owner && (
        <div className="flex flex-col gap-3">
          <div className="text-center text-lg hx-muted">{t('timeline_of', { name: nameOf(view, players, owner.id, t) })}</div>
          <WideTimeline
            cards={owner.cards}
            pending={turn.phase === 'challenge' ? turn.position : undefined}
            reveal={turn.phase === 'flip' && turn.card && turn.result ? { card: turn.card, position: turn.result.position, kept: turn.result.kept } : null}
          />
        </div>
      )}

      {last && <div key={last.id} className="rounded-xl px-5 py-3 text-center text-xl hx-surface hx-muted">{logText(last, t)}</div>}
    </div>
  );
}
