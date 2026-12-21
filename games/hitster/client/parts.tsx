import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameUiProps, PlayerInfo, TFunction } from '@games/shared';
import { Avatar } from '@games/ui';
import { COOP, type Card, type EntityView, type HitsterAction, type HitsterView, type LogEntry } from '../shared/types';
import './theme.css';

export type Props = GameUiProps<HitsterView, HitsterAction>;

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Cassette-label colour of a card's decade (light, ink text on top) */
export function decadeColor(year: number): string {
  if (year < 1970) return '#ffb27a';
  if (year < 1980) return '#ffc53d';
  if (year < 1990) return '#7fd6c2';
  if (year < 2000) return '#ff9fb4';
  if (year < 2010) return '#8fb8ff';
  return '#c9a7ff';
}

/** Equalizer bars: dance while the song plays */
export function Equalizer({ on, big = false, bars = 9 }: { on: boolean; big?: boolean; bars?: number }) {
  return (
    <span className={`hx-eq ${on ? 'on' : ''} ${big ? 'big' : ''}`} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => <i key={i} style={{ animationDelay: `-${((i * 0.37) % 0.9).toFixed(2)}s`, animationDuration: `${0.6 + ((i * 7) % 5) / 10}s` }} />)}
    </span>
  );
}

/** Re-render every `ms` (for countdowns) */
export function useNow(serverTime: () => number, ms = 250): number {
  const [now, setNow] = useState(serverTime);
  useEffect(() => {
    const id = setInterval(() => setNow(serverTime()), ms);
    return () => clearInterval(id);
  }, [serverTime, ms]);
  return now;
}

export function secondsUntil(deadline: number | null | undefined, now: number): number {
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
}

export function nameOf(view: HitsterView, players: PlayerInfo[], id: string, t: TFunction): string {
  if (id === COOP) return t('mode_cooperative');
  return view.entities.find(e => e.id === id)?.name ?? players.find(p => p.id === id)?.name ?? '?';
}

/** The seat may act for the entry on turn */
export function isMyTurn(view: HitsterView, me: string | null): boolean {
  const turn = view.turn;
  if (!turn || !me) return false;
  return turn.activeId === me || (view.myEntity !== null && view.myEntity !== COOP && view.myEntity === turn.activeId);
}

export function canChallenge(view: HitsterView, me: string | null): boolean {
  const turn = view.turn;
  if (!turn || !me || turn.phase !== 'challenge' || view.config.mode === 'cooperative') return false;
  if (isMyTurn(view, me) || turn.challengers.includes(me)) return false;
  if (view.myEntity === null || !view.turnOrder.includes(view.myEntity)) return false;
  // No coin, no challenge
  const own = view.entities.find(e => e.id === view.myEntity);
  return !view.config.tokensEnabled || (own?.tokens ?? 0) >= 1;
}

export function isTeamEntry(view: HitsterView, players: PlayerInfo[], id: string): boolean {
  return id !== COOP && !players.some(p => p.id === id) && view.entities.some(e => e.id === id);
}

export function turnTitle(view: HitsterView, players: PlayerInfo[], me: string | null, t: TFunction): string {
  const turn = view.turn!;
  if (isMyTurn(view, me)) return t('your_turn_title');
  const name = nameOf(view, players, turn.activeId, t);
  return t(isTeamEntry(view, players, turn.activeId) ? 'team_turn' : 'their_turn', { name });
}

// ── Audio ───────────────────────────────────────────────────────────────────

/** Turn audio (seq:audioSeq) this device already started (shared by all seats on the device) */
let playedKey = '';
const PREVIEW_MS = 30_000;

/**
 * Plays the turn's preview in sync (cue), or catches up after a reload; sound effects for cues.
 * With a Spotify speaker the song plays there and phones stay quiet ('stop' cue).
 * At the end of the game the song keeps playing.
 */
export function useTurnAudio({ view, audio, onCue, serverTime }: Props): void {
  useEffect(() => onCue((cue, delayMs) => {
    const data = cue.data as { url?: string; seq?: number; audioSeq?: number } | null;
    switch (cue.kind) {
      case 'play':
        if (data?.url && data.seq !== undefined) {
          playedKey = `${data.seq}:${data.audioSeq ?? 0}`;
          audio.play(data.url, { delayMs });
        }
        break;
      case 'stop': audio.stop(); break;
      case 'right': audio.effect('success', delayMs); break;
      case 'wrong': audio.effect('fail', delayMs); break;
      case 'challenge': audio.effect('tick', delayMs); break;
      case 'named': audio.effect('chime', delayMs); navigator.vibrate?.([40, 60, 40]); break;
      case 'won': audio.effect('fanfare', delayMs); break;
    }
  }), [onCue, audio]);

  const turn = view.turn;
  useEffect(() => {
    if (!turn || view.over || turn.phase === 'flip' || turn.speaker || !turn.streamUrl || !turn.playAt) return;
    const key = `${turn.seq}:${turn.audioSeq}`;
    if (playedKey === key) return;
    const elapsed = serverTime() - turn.playAt;
    if (elapsed > PREVIEW_MS - 2000) return;
    playedKey = key;
    audio.play(turn.streamUrl, elapsed < 0 ? { delayMs: -elapsed } : { offsetS: elapsed / 1000 });
  }, [turn?.seq, turn?.audioSeq, turn?.speaker, turn?.streamUrl, turn?.playAt, turn?.phase, view.over, audio, serverTime]);
}

/** Sound is actually coming right now (for the spinning record) */
export function isPlaying(view: HitsterView, now: number, muted: boolean): boolean {
  const turn = view.turn;
  if (!turn || turn.phase === 'flip' || !turn.playAt) return false;
  if (turn.speaker) return now >= turn.playAt;
  if (!turn.streamUrl || muted) return false;
  return now >= turn.playAt && now - turn.playAt < PREVIEW_MS;
}

// ── Icons (stroke SVG) ──────────────────────────────────────────────────────

const icon = (d: ReactNode, size = 20) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const IconMic = () => icon(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></>);
export const IconSwap = () => icon(<><path d="M7 7h11l-3-3M17 17H6l3 3" /></>);
export const IconCart = () => icon(<><path d="M3 4h2l2.4 11h10.2L20 8H6.2" /><circle cx="9" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></>);
export const IconFlag = () => icon(<><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></>);
export const IconCheck = () => icon(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const IconFlame = ({ size = 14 }: { size?: number }) => icon(<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2.2 1-3.6 2.2-4.8.2 1.8 1 2.8 2 3.2C11 9 11 6 12 3z" />, size);
export const IconSpeaker = ({ size = 16 }: { size?: number }) => icon(<><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16.5 8.5a5 5 0 010 7" /></>, size);
export const IconExternal = ({ size = 16 }: { size?: number }) => icon(<><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" /></>, size);
export const IconCrown = ({ size = 56 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="#FFB547" stroke="#9A6412" strokeWidth={1.2} strokeLinejoin="round" aria-hidden="true">
    <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5L3 8z" />
  </svg>
);

// ── Pieces ──────────────────────────────────────────────────────────────────

/** Streak badge (2+ right in a row) */
export function StreakPill({ n, t }: { n: number; t: TFunction }) {
  if (n < 2) return null;
  return (
    <span className="hx-chip" title={t('streak_title')} style={{ background: 'rgba(255,197,61,0.35)', color: 'var(--amber-text)', minHeight: 0, padding: '1px 8px', fontSize: 12 }}>
      <IconFlame size={12} /> {n}
    </span>
  );
}

/** Avatar emoji of a player (entities of solo players have the player's id) */
export function avatarOf(players: PlayerInfo[], id: string): string | undefined {
  return players.find(p => p.id === id)?.avatar ?? undefined;
}

export function Coins({ n, label }: { n: number; label?: string }) {
  return (
    <span className="hx-chip hx-surface-2" aria-label={label}>
      <span className="hx-coin" /> <span className="tabular-nums">{n}</span>
    </span>
  );
}

export function Progress({ n, total }: { n: number; total: number }) {
  if (total > 8) return <span className="text-xs font-semibold tabular-nums hx-muted">{n}/{total}</span>;
  return (
    <span className="flex gap-1" aria-label={`${n}/${total}`}>
      {Array.from({ length: total }, (_, i) => <span key={i} className={`hx-dot ${i < n ? 'on' : ''}`} />)}
    </span>
  );
}

export function YearPill({ year, big = false }: { year: number; big?: boolean }) {
  return (
    <span className="hx-year-pill tabular-nums" style={{ fontSize: big ? 24 : undefined }}>
      {year}
    </span>
  );
}

/** Record with a pink "?" label; ring = time left (0–1) */
export function Record({ size, spinning, ring, art, label = '?' }: {
  size: number; spinning: boolean; ring?: number | null; art?: string; label?: string;
}) {
  const stroke = Math.max(4, size / 26);
  const r = size / 2 + stroke;
  const circ = 2 * Math.PI * r;
  const box = size + stroke * 4;
  return (
    <div className="relative shrink-0" style={{ width: box, height: box }}>
      {ring !== undefined && ring !== null && (
        <svg width={box} height={box} className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke="var(--track-off)" strokeWidth={stroke} />
          <circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke="var(--pink)" strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={circ} strokeDashoffset={circ * (1 - Math.max(0, Math.min(1, ring)))} style={{ transition: 'stroke-dashoffset 0.25s linear' }} />
        </svg>
      )}
      <div className={`hx-record absolute ${spinning ? 'hx-spinning' : ''}`} style={{ inset: stroke * 2 }}>
        <div className="hx-record-label">
          {art && <img src={art} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60 blur-md" />}
        </div>
      </div>
      {/* Outside the spinning disc: a countdown has to stay readable */}
      <span className="absolute inset-0 flex items-center justify-center tabular-nums text-white"
        style={{ fontSize: size * (label.length > 2 ? 0.15 : 0.19), fontFamily: "'Bricolage Grotesque', 'Nunito Variable', sans-serif", fontWeight: 800, textShadow: '0 2px 4px rgba(0,0,0,.6)' }}>
        {label}
      </span>
    </div>
  );
}

export function PlayerStrip({ view, players, t, compact = false }: { view: HitsterView; players: PlayerInfo[]; t: TFunction; compact?: boolean }) {
  const turn = view.turn;
  const total = view.config.cardsToWin;
  if (view.config.mode === 'cooperative') {
    const coop = view.entities.find(e => e.id === COOP);
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">{t('mode_cooperative')}</span>
          <span className="flex items-center gap-2">
            <Progress n={coop?.cards.length ?? 0} total={total} />
            {view.config.tokensEnabled && <Coins n={coop?.tokens ?? 0} />}
          </span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-1">
          {view.turnOrder.map(id => {
            const p = players.find(pl => pl.id === id);
            const active = turn?.activeId === id && !view.over;
            return (
              <div key={id} className="flex shrink-0 flex-col items-center gap-1" style={{ opacity: p?.online === false ? 0.45 : 1 }}>
                <span className="rounded-full p-0.5" style={{ boxShadow: active ? '0 0 0 2px var(--pink)' : undefined }}>
                  <Avatar name={p?.name ?? '?'} avatar={p?.avatar} size={compact ? 30 : 36} />
                </span>
                <span className={`max-w-[64px] truncate text-xs ${active ? 'hx-pink font-semibold' : 'hx-muted'}`}>{p?.name}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {view.entities.map(e => {
        const active = turn?.activeId === e.id && !view.over;
        return (
          <div key={e.id}
            className="flex min-w-[92px] shrink-0 flex-col items-center gap-1 rounded-2xl px-2 py-2"
            style={{ background: active ? '#ffe1ee' : 'var(--surface)', boxShadow: active ? 'inset 0 0 0 3px var(--pink), var(--shadow)' : 'var(--shadow)', opacity: !e.playing || e.offline ? 0.45 : 1 }}>
            <Avatar name={e.name} avatar={avatarOf(players, e.id)} size={compact ? 30 : 34} dim={e.offline} />
            <span className={`max-w-[84px] truncate text-xs font-semibold ${active ? 'hx-pink' : ''}`}>{e.name}</span>
            <span className="flex items-center gap-1"><Progress n={e.cards.length} total={total} /><StreakPill n={e.stats.streak} t={t} /></span>
            {view.config.tokensEnabled && (
              <span className="flex items-center gap-1 text-xs hx-muted"><span className="hx-coin" style={{ width: 11, height: 11 }} />{e.tokens}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A face-up timeline card */
export function TimelineCard({ card, tone, big = false }: { card: Card; tone?: 'new' | 'wrong' | 'glow'; big?: boolean }) {
  const ring = tone === 'new' ? 'inset 0 0 0 3px var(--good), 0 3px 0 rgba(90,42,110,.35)' : tone === 'wrong' ? 'inset 0 0 0 3px var(--bad), 0 3px 0 rgba(90,42,110,.35)' : undefined;
  return (
    <div className={`hx-card flex items-center gap-3 px-3 ${big ? 'py-3' : 'py-2'} ${tone === 'glow' ? 'hx-win-glow' : ''}`}
      style={{ '--c': decadeColor(card.releaseYear), boxShadow: ring, opacity: tone === 'wrong' ? 0.85 : 1 } as CSSProperties}>
      <YearPill year={card.releaseYear} big={big} />
      <div className="min-w-0 flex-1">
        <div className={`truncate font-semibold ${big ? 'text-lg' : ''}`}>{card.title}</div>
        <div className="truncate text-sm" style={{ color: 'rgba(42,24,48,.72)' }}>{card.artist}</div>
      </div>
    </div>
  );
}

/**
 * Vertical timeline, oldest on top. Interactive (`onSlot`): a "+" gap before, between and after
 * the cards; tapping one picks that spot (`slot`), nothing is picked at first. `pending`: placed
 * but not revealed, `reveal`: the flipped card at its spot.
 */
export function Timeline({ cards, t, slot, onSlot, pending, reveal }: {
  cards: Card[];
  t: TFunction;
  slot?: number | null;
  onSlot?: (i: number) => void;
  pending?: number;
  reveal?: { card: Card; position: number; kept: boolean } | null;
}) {
  const interactive = !!onSlot && !reveal;
  // A kept card is already in `cards`; a lost one is shown at its spot
  const shown = reveal && !reveal.kept
    ? [...cards.slice(0, reveal.position), reveal.card, ...cards.slice(reveal.position)]
    : cards;

  const gap = (i: number) => {
    const picked = slot === i;
    const where = i === 0 ? t('gap_first') : i === shown.length ? t('gap_last') : t('gap_between', { a: shown[i - 1].releaseYear, b: shown[i].releaseYear });
    return (
      <button key={`gap-${i}`} type="button" aria-pressed={picked} aria-label={where}
        className={`flex w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition ${picked ? 'hx-slot py-3' : 'py-1.5'}`}
        style={picked ? { animation: 'none' } : { border: '2.5px dashed rgba(42,24,48,.6)', color: 'var(--ink)', background: 'rgba(255,243,223,.85)' }}
        onClick={() => { onSlot!(i); navigator.vibrate?.(10); }}>
        {picked ? <><IconCheck /> <span className="hx-display text-lg">{t('here')}</span></> : <span className="text-lg leading-none">+</span>}
      </button>
    );
  };

  const rows: ReactNode[] = [];
  for (let i = 0; i <= shown.length; i++) {
    if (interactive) rows.push(gap(i));
    else if (pending === i && !reveal) {
      rows.push(
        <div key={`pending-${i}`} className="hx-pending flex items-center justify-center gap-3 px-3 py-3">
          <span className="hx-display text-4xl leading-none">?</span>
        </div>,
      );
    }
    if (i < shown.length) {
      const card = shown[i];
      const isReveal = reveal && card === reveal.card;
      rows.push(
        <div key={`${card.trackId}-${i}`}>
          <TimelineCard card={card} tone={isReveal ? (reveal.kept ? 'new' : 'wrong') : undefined} />
        </div>,
      );
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-center text-xs uppercase tracking-wider hx-muted">▲ {t('oldest')}</div>
      <div className="flex flex-col gap-1.5">{rows}</div>
      <div className="text-center text-xs uppercase tracking-wider hx-muted">▼ {t('newest')}</div>
      {interactive && slot === null && <div className="text-center text-xs hx-muted">{t('gap_hint')}</div>}
    </div>
  );
}

export function logText(entry: LogEntry, t: TFunction): string {
  switch (entry.event) {
    case 'revealed': return t(entry.kept ? 'log_revealed_kept' : 'log_revealed_lost', { who: entry.who, title: entry.title, year: entry.year });
    case 'named': return t(`log_named_${entry.result}`, { who: entry.who });
    case 'turn_skipped': return t(`log_turn_skipped_${entry.reason}`, { who: entry.who });
    default: {
      const { event, id: _id, ...params } = entry;
      return t(`log_${event}`, params as Record<string, string | number>);
    }
  }
}

export function Ticker({ view, t, onOpen }: { view: HitsterView; t: TFunction; onOpen: () => void }) {
  const last = view.log[view.log.length - 1];
  if (!last) return null;
  return (
    <div className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm hx-surface">
      <span key={last.id} className="min-w-0 flex-1 truncate hx-muted" style={{ animation: 'hx-fade 0.4s ease-out' }}>{logText(last, t)}</span>
      <button type="button" className="shrink-0 font-semibold hx-pink" style={{ minHeight: 32 }} onClick={onOpen}>{t('history')}</button>
    </div>
  );
}

export function Sheet({ title, onClose, children, closeLabel }: { title: string; onClose: () => void; children: ReactNode; closeLabel: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="hx fixed inset-0 z-40 flex items-end justify-center sm:items-center">
      <button type="button" aria-label={closeLabel} className="hx-sheet-backdrop absolute inset-0" onClick={onClose} />
      <div role="dialog" aria-label={title} className="hx-sheet relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 sm:rounded-3xl">
        <h3 className="hx-display mb-4 text-xl">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function HistorySheet({ view, t, onClose }: { view: HitsterView; t: TFunction; onClose: () => void }) {
  return (
    <Sheet title={t('history')} onClose={onClose} closeLabel={t('close')}>
      <ul className="flex flex-col gap-2 text-sm">
        {[...view.log].reverse().map(e => <li key={e.id} className="hx-muted">{logText(e, t)}</li>)}
      </ul>
      <button type="button" className="hx-btn hx-btn-secondary mt-5 w-full" onClick={onClose}>{t('close')}</button>
    </Sheet>
  );
}

// ── Reveal ──────────────────────────────────────────────────────────────────

export function RevealPanel({ view, players, t, now, big = false }: { view: HitsterView; players: PlayerInfo[]; t: TFunction; now: number; big?: boolean }) {
  const turn = view.turn!;
  const res = turn.result!;
  const card = turn.card;
  const owner = view.entities.find(e => e.id === turn.entityId);
  const total = view.config.cardsToWin;
  const have = owner?.cards.length ?? 0;
  const left = Math.max(0, total - have);
  const pill = res.timedOut ? t('timed_out') : res.bought ? t('bought') : res.stole.length ? t('stolen') : res.kept ? t('hit') : res.correct ? t('not_named') : t('miss');
  const pillGood = res.kept;
  const named = turn.named && !res.bought && view.config.mode !== 'pro' && view.config.mode !== 'expert' && view.config.tokensEnabled;
  const nextIdx = view.turnOrder.length ? (view.turnOrder.indexOf(turn.activeId) + 1) % view.turnOrder.length : -1;
  const nextId = nextIdx >= 0 ? view.turnOrder[nextIdx] : null;
  const names = (ids: string[]) => ids.map(id => players.find(p => p.id === id)?.name ?? '?').join(', ');

  return (
    <div className={`hx-stage flex flex-col items-center gap-3 rounded-3xl px-4 text-center ${big ? 'py-10' : 'py-6'}`}>
      {card && <div className={`hx-display hx-amber hx-rise w-full text-center tabular-nums ${big ? 'text-[120px]' : 'text-7xl'} leading-none`}>{card.releaseYear}</div>}
      {card && (
        <div className={`hx-fade-in flex items-center gap-4 text-left ${big ? 'gap-6' : ''}`} style={{ animationDelay: '0.5s' }}>
          {card.albumArt && (
            <img src={card.albumArt} alt="" className={`shrink-0 rounded-xl object-cover ${big ? 'h-40 w-40' : 'h-20 w-20'}`}
              style={{ boxShadow: '0 4px 12px rgba(42,24,48,.3)' }} />
          )}
          <div className="min-w-0">
          <div className={`font-bold ${big ? 'text-3xl' : 'text-xl'}`}>{card.title}</div>
          <div className={`hx-muted ${big ? 'text-xl' : ''}`}>{card.artist}</div>
          </div>
        </div>
      )}
      <span className="hx-pop hx-chip px-4 py-2 text-base" style={{ background: pillGood ? 'var(--good)' : 'var(--bad)', color: '#fff' }}>
        {pill}
      </span>
      <div className="hx-fade-in flex flex-wrap justify-center gap-2 text-sm">
        {res.kept && <span className="hx-chip hx-surface-2">{t('plus_card')}</span>}
        {res.kept && owner && owner.stats.streak >= 2 && (
          <span className="hx-chip" title={t('streak_title')} style={{ background: 'rgba(255,197,61,0.35)', color: 'var(--amber-text)' }}><IconFlame /> {t('streak', { n: owner.stats.streak })}</span>
        )}
        {named && <span className="hx-chip hx-surface-2"><span className="hx-coin" style={{ width: 12, height: 12 }} />{t('plus_coin')}</span>}
        {res.stole.length > 0 && <span className="hx-chip hx-surface-2">{t('stolen_by', { name: names(res.stole) })}</span>}
        {res.lostCoin.length > 0 && <span className="hx-chip hx-surface-2">{t('lost_coin', { names: names(res.lostCoin) })}</span>}
        {view.config.mode === 'cooperative' && !res.correct && !res.timedOut && view.config.tokensEnabled && <span className="hx-chip hx-surface-2">{t('coop_lost_coin')}</span>}
      </div>
      {total <= 12 && (
        <div className="hx-fade-in flex w-full max-w-xs gap-1.5">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`hx-bar ${i < have ? 'on' : ''} ${res.kept && i === have - 1 ? 'new' : ''}`} />
          ))}
        </div>
      )}
      {!view.over && (
        <div className="hx-fade-in text-sm hx-muted">
          {left === 1 ? t('to_win_one') : t('to_win', { n: left })}
          {nextId && turn.nextAt && <> · {t('next_up', { name: nameOf(view, players, nextId, t), s: secondsUntil(turn.nextAt, now) })}</>}
        </div>
      )}
    </div>
  );
}

// ── End ─────────────────────────────────────────────────────────────────────

export function EndScreen({ view, players, t, big = false }: { view: HitsterView; players: PlayerInfo[]; t: TFunction; big?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const ranked = useMemo(() => {
    const avg = (e: EntityView) => (e.cards.length ? e.cards.reduce((s, c) => s + c.releaseYear, 0) / e.cards.length : 0);
    const list = view.entities.filter(e => e.id !== COOP).sort((a, b) => b.cards.length - a.cards.length || avg(b) - avg(a));
    if (view.winner) list.sort((a, b) => (a.id === view.winner ? -1 : b.id === view.winner ? 1 : 0));
    return list;
  }, [view.entities, view.winner]);
  const coop = view.config.mode === 'cooperative';
  const winner = view.entities.find(e => e.id === view.winner) ?? null;
  const lastCard = view.turn?.card;
  const winCards = winner?.cards ?? [];
  const glowId = lastCard && winCards.some(c => c.trackId === lastCard.trackId) ? lastCard.trackId : winCards[winCards.length - 1]?.trackId;
  const fan = winCards.slice(-7);
  const deckEmpty = !coop && winner && winner.cards.length < view.config.cardsToWin;

  let title: string;
  let detail: string | null = null;
  if (coop) {
    const won = view.winner === COOP;
    title = won ? t('coop_won') : t('coop_lost');
    detail = won ? t('coop_won_detail', { n: winCards.length }) : t('coop_lost_detail');
  } else if (winner) {
    title = t('wins', { name: winner.name });
    const last = winCards.find(c => c.trackId === glowId);
    detail = deckEmpty ? t('deck_empty', { name: winner.name }) : last ? t('win_detail', { n: winCards.length, title: last.title, year: last.releaseYear }) : null;
  } else {
    title = t('no_winner');
  }

  return (
    <div className={`hx-stage flex flex-col items-center gap-4 rounded-3xl px-4 text-center ${big ? 'py-12' : 'py-8'}`}>
      {fan.length > 0 && (
        <div className="relative flex h-40 w-full items-end justify-center" aria-hidden="true">
          {fan.map((c, i) => {
            const mid = (fan.length - 1) / 2;
            const rot = (i - mid) * 9;
            return (
              <div key={c.trackId + i} className={`hx-fan-card hx-card hx-tape absolute bottom-0 flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-2xl p-2 ${c.trackId === glowId ? 'hx-win-glow' : ''}`}
                style={{ '--c': decadeColor(c.releaseYear), transform: `translateX(${(i - mid) * 34}px) rotate(${rot}deg)`, transformOrigin: '50% 120%', animationDelay: `${i * 90}ms`, zIndex: i } as CSSProperties}>
                <YearPill year={c.releaseYear} />
                <span className="line-clamp-2 text-[11px] font-bold leading-tight">{c.title}</span>
              </div>
            );
          })}
        </div>
      )}
      {(winner || (coop && view.winner)) && <span className="hx-crown" style={{ animationDelay: `${fan.length * 90 + 100}ms` }}><IconCrown size={big ? 72 : 52} /></span>}
      <h2 className={`hx-display hx-win-name ${big ? 'text-6xl' : 'text-4xl'}`} style={{ animationDelay: `${fan.length * 90 + 250}ms` }}>{title}</h2>
      {detail && <p className={`hx-muted ${big ? 'text-xl' : ''}`}>{detail}</p>}

      <Awards view={view} players={players} t={t} big={big} />

      {!coop && ranked.length > 0 && (
        <ol className={`flex w-full flex-col gap-2 text-left ${big ? 'max-w-2xl' : 'max-w-sm'}`}>
          {ranked.map((e, i) => {
            const close = winner && e.id !== winner.id && e.cards.length === winner.cards.length - 1;
            const st = e.stats;
            const extra = [
              st.turns > 0 ? t('stat_hits', { kept: st.kept, turns: st.turns }) : null,
              st.steals > 0 ? t('stat_steals', { n: st.steals }) : null,
              st.named > 0 ? t('stat_named', { n: st.named }) : null,
            ].filter(Boolean).join(' · ');
            return (
              <li key={e.id} className="flex items-center gap-3 rounded-xl px-3 py-2 hx-surface-2">
                <span className="hx-display w-6 text-center text-lg hx-muted">{i + 1}</span>
                <Avatar name={e.name} avatar={avatarOf(players, e.id)} size={big ? 40 : 30} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">{e.name}</span>
                    {close && <span className="text-xs hx-pink">{t('so_close')}</span>}
                  </span>
                  {extra && <span className="block truncate text-xs hx-muted">{extra}</span>}
                </span>
                {st.bestStreak >= 2 && <span className="hx-chip shrink-0" title={t('streak_title')} style={{ background: 'rgba(255,197,61,0.35)', color: 'var(--amber-text)', minHeight: 0, padding: '2px 8px', fontSize: 12 }}><IconFlame size={12} /> {st.bestStreak}</span>}
                <span className="hx-display text-lg tabular-nums">{e.cards.length}</span>
              </li>
            );
          })}
        </ol>
      )}

      <button type="button" className="hx-btn hx-btn-secondary" onClick={() => setShowAll(s => !s)}>
        {showAll ? t('hide_timelines') : t('all_timelines')}
      </button>
      {showAll && (
        <div className="grid w-full min-w-0 grid-cols-1 gap-4 text-left sm:grid-cols-2">
          {(coop ? view.entities.filter(e => e.id === COOP) : ranked).map(e => (
            <div key={e.id} className="min-w-0">
              <div className="mb-2 truncate font-semibold">{coop ? t('mode_cooperative') : e.name}</div>
              <div className="flex min-w-0 flex-col gap-1.5">{e.cards.map((c, i) => <TimelineCard key={c.trackId + i} card={c} tone={c.trackId === glowId && e.id === view.winner ? 'glow' : undefined} />)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Fun awards at the end: longest streak, master thief, song expert, sharpshooter */
function Awards({ view, players, t, big }: { view: HitsterView; players: PlayerInfo[]; t: TFunction; big: boolean }) {
  const coop = view.config.mode === 'cooperative';
  // Cooperative: the players' own stats aren't kept, only the team's
  const list = view.entities.filter(e => (coop ? e.id === COOP : e.id !== COOP) && e.stats.turns > 0);
  const best = (score: (e: EntityView) => number, min: number) => {
    let top: EntityView | null = null;
    for (const e of list) if (score(e) >= min && (!top || score(e) > score(top))) top = e;
    return top;
  };
  const awards: Array<{ key: string; label: string; e: EntityView; value: string }> = [];
  const streak = best(e => e.stats.bestStreak, 2);
  if (streak) awards.push({ key: 'streak', label: t('award_streak'), e: streak, value: t('streak', { n: streak.stats.bestStreak }) });
  if (!coop) {
    const thief = best(e => e.stats.steals, 1);
    if (thief) awards.push({ key: 'steals', label: t('award_steals'), e: thief, value: t('stat_steals', { n: thief.stats.steals }) });
  }
  const named = best(e => e.stats.named, 1);
  if (named) awards.push({ key: 'named', label: t('award_named'), e: named, value: t('stat_named', { n: named.stats.named }) });
  const sharp = best(e => (e.stats.turns >= 3 ? e.stats.kept / e.stats.turns : 0), 0.0001);
  if (sharp && !coop) awards.push({ key: 'sharp', label: t('award_accuracy'), e: sharp, value: `${Math.round((sharp.stats.kept / sharp.stats.turns) * 100)} %` });
  if (awards.length === 0) return null;
  return (
    <div className={`flex w-full flex-wrap justify-center gap-2 ${big ? 'max-w-4xl' : 'max-w-sm'}`}>
      {awards.map((a, i) => (
        <div key={a.key} className={`hx-fade-in flex flex-col items-center gap-1 rounded-2xl px-2 py-3 hx-surface-2 ${big ? 'w-[calc(25%-6px)]' : 'w-[calc(50%-4px)]'}`} style={{ animationDelay: `${0.8 + i * 0.15}s` }}>
          <span className="text-[11px] font-semibold uppercase tracking-wider hx-amber">{a.label}</span>
          {a.e.id === COOP
            ? <span className="text-sm font-semibold">{t('mode_cooperative')}</span>
            : <span className="flex items-center gap-1.5"><Avatar name={a.e.name} avatar={avatarOf(players, a.e.id)} size={22} /><span className="max-w-[96px] truncate text-sm font-semibold">{a.e.name}</span></span>}
          <span className="text-xs hx-muted">{a.value}</span>
        </div>
      ))}
    </div>
  );
}
