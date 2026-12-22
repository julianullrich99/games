import { useCallback, useEffect, useRef, useState } from 'react';
import { CHALLENGE_MS, COOP } from '../shared/types';
import {
  Coins,
  EndScreen,
  Equalizer,
  HistorySheet,
  IconCart,
  IconFlag,
  IconMic,
  IconSpeaker,
  IconSwap,
  PlayerStrip,
  Record,
  RevealPanel,
  Sheet,
  Ticker,
  Timeline,
  canChallenge,
  isMyTurn,
  isPlaying,
  nameOf,
  secondsUntil,
  turnTitle,
  useNow,
  useTurnAudio,
  type Props,
} from './parts';
import { AudioPanel, useAudioStatus } from './spotify';

type Guess = { title: string; artist: string; year: string };
const NO_GUESS: Guess = { title: '', artist: '', year: '' };

export default function Game(props: Props) {
  const { view, me, players, send, sendAs, otherSeats, t, serverTime, audio, admin, request, lang } = props;
  // The songs are the music: the room's background music stays off while Hitster runs
  useEffect(() => { audio.ownMusic(true); return () => audio.ownMusic(false); }, [audio]);
  // The page is the poster on the phone
  useEffect(() => { document.body.classList.add('hx-show'); return () => document.body.classList.remove('hx-show'); }, []);
  useTurnAudio(props);
  // Whoever connected Spotify may change the audio mid-game too, not only admins
  const { status: audioStatus } = useAudioStatus(request, lang, 30_000);
  const canChangeAudio = admin || !!audioStatus?.canManage;
  const now = useNow(serverTime);
  const turn = view.turn;
  const mine = isMyTurn(view, me);
  const [slot, setSlot] = useState<number | null>(null);
  const [guess, setGuess] = useState<Guess>(NO_GUESS);
  const [sheet, setSheet] = useState<'audio' | 'history' | null>(null);
  const bottomBar = useBottomBar();
  const [showMine, setShowMine] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // New turn (or another seat on this device): fresh placeholder and guess
  const activeEntity = turn?.entityId ?? null;
  useEffect(() => {
    // No spot picked at first: the player taps a gap
    setSlot(null);
    setGuess(NO_GUESS);
    setError(null);
    setShowMine(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn?.seq, me]);

  const act = async (action: Parameters<typeof send>[0]) => {
    setBusy(true);
    const err = await send(action);
    setBusy(false);
    setError(err);
    if (!err) navigator.vibrate?.(30);
  };

  const myEntity = view.entities.find(e => e.id === view.myEntity) ?? null;
  const coins = myEntity?.tokens ?? 0;
  const tokens = view.config.tokensEnabled;

  const header = (
    <div className="flex items-center justify-between gap-2 pr-11">
      <span className="hx-display hx-poster-text text-3xl">hitster<span style={{ color: 'var(--sun)' }}>.</span></span>
      <span className="flex items-center gap-2">
        {canChangeAudio && (
          <button type="button" className="hx-icon-btn" style={{ width: 40, height: 40 }} aria-label={t('audio_settings')} title={t('audio_settings')} onClick={() => setSheet('audio')}>
            <IconSpeaker size={18} />
          </button>
        )}
        {myEntity && tokens && <Coins n={coins} />}
      </span>
    </div>
  );

  const audioSheet = sheet === 'audio' && (
    <Sheet title={t('audio_settings')} onClose={() => setSheet(null)} closeLabel={t('close')}>
      <p className="mb-3 text-xs hx-muted">{t('audio_live_hint')}</p>
      <AudioPanel request={request} t={t} lang={lang} />
      <button type="button" className="hx-btn hx-btn-secondary mt-5 w-full" onClick={() => setSheet(null)}>{t('close')}</button>
    </Sheet>
  );

  if (view.over) {
    return (
      <div className="hx hx-scene flex flex-col gap-4">
        {header}
        <EndScreen view={view} players={players} t={t} />
        {audioSheet}
      </div>
    );
  }

  if (!turn) return <div className="hx hx-scene">{header}</div>;

  const activeName = nameOf(view, players, turn.activeId, t);
  const watching = !mine;
  // Watching: "Lena | Meine" switch instead of two timelines
  const ownTimeline = watching && showMine && myEntity && myEntity.id !== activeEntity;
  const timelineEntity = ownTimeline ? myEntity! : view.entities.find(e => e.id === activeEntity);
  const left = secondsUntil(turn.deadline, now);
  // The record's ring counts down: the turn while placing, then the challenge window
  const challengeLeft = turn.phase === 'challenge' ? secondsUntil(turn.challengeEnds, now) : 0;
  const ring = turn.phase === 'place' && turn.deadline && view.config.turnSeconds
    ? (turn.deadline - now) / (view.config.turnSeconds * 1000)
    : turn.phase === 'challenge' && turn.challengeEnds ? (turn.challengeEnds - now) / CHALLENGE_MS : null;
  const ringLabel = turn.phase === 'place' && view.config.turnSeconds && turn.deadline ? String(left) : turn.phase === 'challenge' ? String(challengeLeft) : '?';
  const playing = isPlaying(view, now, audio.muted());
  const challengeOpen = canChallenge(view, me);
  const iChallenged = !!me && turn.challengers.includes(me);
  // Others on this phone: the server decides whether they may; the placer's teammates never
  const activeMembers = view.entities.find(e => e.id === turn.activeId)?.members ?? [turn.activeId];
  const localChallengers = turn.phase === 'challenge' && view.config.mode !== 'cooperative'
    ? otherSeats.filter(s => s.id !== turn.activeId && !activeMembers.includes(s.id))
    : [];
  const challengeAs = async (id: string) => {
    setBusy(true);
    const err = await sendAs(id, { type: 'challenge' });
    setBusy(false);
    setError(err);
    if (!err) navigator.vibrate?.(30);
  };

  return (
    <div className="hx hx-scene flex flex-col gap-4" style={{ paddingBottom: bottomBar.pad }}>
      {header}
      <PlayerStrip view={view} players={players} t={t} compact />

      {turn.phase === 'flip' ? (
        <RevealPanel view={view} players={players} t={t} now={now} />
      ) : (
        <div className="flex items-center gap-4 rounded-3xl p-4 hx-surface">
          <div className="flex shrink-0 flex-col items-center gap-2">
            <Record size={84} spinning={playing} ring={ring} label={ringLabel} art={mine ? turn.albumArt : undefined} />
            <Equalizer on={playing} bars={7} />
          </div>
          <div className="min-w-0 flex-1">
            <div className={`hx-display text-2xl leading-tight ${mine ? 'hx-pink' : ''}`}>
              {turn.phase === 'waiting' ? t('waiting_offline', { name: activeName, s: left }) : turnTitle(view, players, me, t)}
            </div>
            <div className="mt-1 text-sm hx-muted">
              {turn.phase === 'challenge'
                ? t(mine ? 'placed_wait_mine' : 'placed_wait', { s: challengeLeft })
                : turn.phase === 'place'
                  ? turn.speaker === undefined && turn.streamUrl === undefined ? t('loading_song') : !turn.speaker && turn.streamUrl === null ? t('no_preview') : view.config.turnSeconds ? t('where_does_it_go') : t('no_limit_hint')
                  : null}
            </div>
            {turn.speaker && (
              <div className="mt-1 flex items-center gap-1.5 text-xs hx-muted"><IconSpeaker size={14} /> {t('playing_on', { device: turn.speaker })}</div>
            )}
            {turn.challengers.length > 0 && (
              <div className="mt-1 text-sm hx-pink">{t('challengers', { names: turn.challengers.map(id => players.find(p => p.id === id)?.name ?? '?').join(', ') })}</div>
            )}
          </div>
        </div>
      )}

      {mine && turn.phase === 'place' && (
        <GuessFields
          t={t}
          guess={guess}
          onChange={setGuess}
          expert={view.config.mode === 'expert'}
          hint={t(`guess_hint_${view.config.mode === 'cooperative' ? 'original' : view.config.mode}`)}
          required={view.config.mode === 'pro' || view.config.mode === 'expert'}
        />
      )}

      {watching && myEntity && myEntity.id !== COOP && myEntity.id !== activeEntity && (
        <div className="grid grid-cols-2 gap-1 rounded-xl p-1 hx-surface" role="tablist">
          {[false, true].map(own => (
            <button key={String(own)} type="button" role="tab" aria-selected={showMine === own}
              className="rounded-lg py-2 text-sm font-semibold" style={{ minHeight: 40, background: showMine === own ? 'var(--surface-3)' : undefined, color: showMine === own ? 'var(--fg)' : 'var(--muted)' }}
              onClick={() => setShowMine(own)}>
              {own ? t('mine') : activeName}
            </button>
          ))}
        </div>
      )}

      {timelineEntity && (
        <Timeline
          cards={timelineEntity.cards}
          t={t}
          slot={mine && turn.phase === 'place' ? slot : null}
          onSlot={mine && turn.phase === 'place' ? setSlot : undefined}
          pending={!ownTimeline && turn.phase === 'challenge' ? turn.position : undefined}
          reveal={!ownTimeline && turn.phase === 'flip' && turn.card && turn.result
            ? { card: turn.card, position: turn.result.position, kept: turn.result.kept }
            : null}
        />
      )}

      <Ticker view={view} t={t} onOpen={() => setSheet('history')} />

      {/* Fixed action area: each action shows once */}
      {mine && turn.phase === 'place' && (
        <div ref={bottomBar.ref} className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3" style={{ background: 'linear-gradient(transparent, var(--bg) 30%)' }}>
          <div className="mx-auto flex max-w-lg flex-col gap-2">
            {error && <div className="hx-error rounded-xl px-3 py-2 text-sm">{error}</div>}
            <button type="button" className="hx-btn hx-btn-primary w-full text-lg" disabled={busy || slot === null}
              onClick={() => slot !== null && void act({ type: 'place', position: slot, guess: toGuess(guess) })}>
              {slot === null ? t('pick_gap') : t('place_here')}
            </button>
            {tokens && <div className="grid grid-cols-2 gap-2">
              {tokens && (
                <button type="button" className="hx-btn hx-btn-secondary px-2 text-sm" disabled={busy || coins < 1} onClick={() => void act({ type: 'skip' })}>
                  <IconSwap /> {t('skip')} · 1
                </button>
              )}
              {tokens && (
                <button type="button" className="hx-btn hx-btn-secondary px-2 text-sm" disabled={busy || coins < 3} onClick={() => void act({ type: 'buy' })}>
                  <IconCart /> {t('buy')} · 3
                </button>
              )}
            </div>}
          </div>
        </div>
      )}

      {(challengeOpen || (iChallenged && turn.phase === 'challenge') || localChallengers.length > 0) && (
        <div ref={bottomBar.ref} className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3" style={{ background: 'linear-gradient(transparent, var(--bg) 30%)' }}>
          <div className="mx-auto flex max-w-lg flex-col gap-2 rounded-2xl p-4 hx-surface">
            <div className="font-semibold">{t('is_wrong', { name: activeName })}</div>
            {turn.challengeEnds && (
              <div className="overflow-hidden rounded" style={{ background: 'var(--track-off)' }}>
                {/* Driven by the same clock as the seconds on the record, so bar and text end together
                    (a CSS animation whose duration was recomputed on every render ran out early) */}
                <div className="hx-challenge-bar" style={{ transform: `scaleX(${Math.max(0, Math.min(1, (turn.challengeEnds - now) / CHALLENGE_MS))})`, transition: 'transform 250ms linear' }} />
              </div>
            )}
            {error && <div className="text-sm" style={{ color: 'var(--bad-text)' }}>{error}</div>}
            {(challengeOpen || iChallenged) && (
              <button type="button" className="hx-btn hx-btn-primary w-full" disabled={busy || iChallenged} onClick={() => void act({ type: 'challenge' })}>
                <IconFlag /> {iChallenged ? t('challenged') : t('challenge')}{localChallengers.length > 0 && me ? ` · ${nameOf(view, players, me, t)}` : ''}
              </button>
            )}
            {localChallengers.map(s => {
              const done = turn.challengers.includes(s.id);
              return (
                <button key={s.id} type="button" className="hx-btn hx-btn-primary w-full" disabled={busy || done} onClick={() => void challengeAs(s.id)}>
                  <IconFlag /> {done ? t('challenged') : t('challenge')} · {s.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {sheet === 'history' && <HistorySheet view={view} t={t} onClose={() => setSheet(null)} />}
      {audioSheet}
    </div>
  );
}

/** The fixed action bar's height, so the page can scroll its last rows out from under it */
function useBottomBar() {
  const [pad, setPad] = useState(48);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) { setPad(48); return; }
    observer.current = new ResizeObserver(() => setPad(el.offsetHeight + 16));
    observer.current.observe(el);
  }, []);
  return { ref, pad };
}

function toGuess(g: Guess): { title: string; artist: string; year?: number } | undefined {
  const title = g.title.trim();
  const artist = g.artist.trim();
  const year = Number.parseInt(g.year, 10);
  if (!title && !artist && !Number.isFinite(year)) return undefined;
  return { title, artist, year: Number.isFinite(year) ? year : undefined };
}

/** Title / artist (/ year) right on the screen, sent along with "Place here" */
function GuessFields({ t, guess, onChange, expert, hint, required }: {
  t: Props['t']; guess: Guess; onChange: (g: Guess) => void; expert: boolean; hint: string; required: boolean;
}) {
  const field = 'w-full min-w-0 rounded-xl px-3 py-2.5 text-base outline-none focus:ring-2';
  const style = { background: 'var(--surface-2)', color: 'var(--fg)', '--tw-ring-color': 'var(--pink)' } as React.CSSProperties;
  return (
    <div className="flex flex-col gap-2 rounded-2xl p-3 hx-surface">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <IconMic /> {t('guess_inline')}
        {!required && <span className="text-xs font-normal hx-muted">· {t('guess_optional')}</span>}
      </div>
      <div className={`grid gap-2 ${expert ? 'grid-cols-[1fr_1fr_72px]' : 'grid-cols-2'}`}>
        <input className={field} style={style} placeholder={t('guess_title')} aria-label={t('guess_title')} value={guess.title} autoComplete="off" enterKeyHint="next"
          onChange={e => onChange({ ...guess, title: e.target.value })} />
        <input className={field} style={style} placeholder={t('guess_artist')} aria-label={t('guess_artist')} value={guess.artist} autoComplete="off"
          onChange={e => onChange({ ...guess, artist: e.target.value })} />
        {expert && (
          <input className={field} style={style} placeholder={t('guess_year')} aria-label={t('guess_year')} value={guess.year} inputMode="numeric"
            onChange={e => onChange({ ...guess, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
        )}
      </div>
      <p className="text-xs hx-muted">{hint}</p>
    </div>
  );
}
