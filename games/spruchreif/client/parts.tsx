import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { GameUiProps, PlayerInfo, TFunction } from '@games/shared';
import { Avatar } from '@games/ui';
import type {
  BluffView,
  DuelAnswerView,
  DuelView,
  HerdView,
  MostLikelyView,
  RoundType,
  SpruchAction,
  SpruchView,
} from '../shared/types';
import './theme.css';

export type Props = GameUiProps<SpruchView, SpruchAction>;

// ── Helpers ─────────────────────────────────────────────────────────────────

export function useNow(serverTime: () => number, ms = 250): number {
  const [now, setNow] = useState(serverTime);
  useEffect(() => {
    const id = setInterval(() => setNow(serverTime()), ms);
    return () => clearInterval(id);
  }, [serverTime, ms]);
  return now;
}

export function secondsLeft(view: SpruchView, now: number): number | null {
  if (view.paused) return view.paused.remaining === null ? null : Math.ceil(view.paused.remaining / 1000);
  return view.deadline === null ? null : Math.max(0, Math.ceil((view.deadline - now) / 1000));
}

export function nameOf(view: SpruchView, id: string): string {
  return view.players.find(p => p.id === id)?.name ?? '?';
}

export function names(view: SpruchView, ids: string[], t: TFunction): string {
  return ids.length ? ids.map(id => (id === view.me ? t('you') : nameOf(view, id))).join(', ') : t('nobody');
}

export const roundType = (view: SpruchView): RoundType | null => view.rounds[view.round]?.type ?? null;

export function Who({ view, players, id, size = 26, me = false }: { view: SpruchView; players: PlayerInfo[]; id: string; size?: number; me?: boolean }) {
  const name = nameOf(view, id);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Avatar name={name} avatar={players.find(p => p.id === id)?.avatar} size={size} />
      <span className={`truncate font-semibold ${me ? 'sr-mustard' : ''}`}>{name}</span>
    </span>
  );
}

/** Bluff questions: the gap as a highlighted blank, or filled with the truth */
export function GapText({ text, fill }: { text: string; fill?: string | null }) {
  const [before, after] = text.split('______');
  if (after === undefined) return <>{text}</>;
  return (
    <>
      {before}
      {fill
        ? <span className="sr-pop rounded-lg px-2" style={{ background: 'var(--mustard)', color: '#3b2b4f' }}>{fill}</span>
        : <span className="inline-block w-24 border-b-4 align-baseline" style={{ borderColor: 'var(--mustard)' }} />}
      {after}
    </>
  );
}

export function promptText(view: SpruchView, t: TFunction): string {
  const d = view.data;
  if (!d) return '';
  if (d.kind === 'mostLikely') return t('most_likely_q', { text: d.text });
  if (d.kind === 'herd' || d.kind === 'bluff') return d.text;
  return '';
}

// ── Header, timer, chips ────────────────────────────────────────────────────

export function RoundLine({ view, t, big = false }: { view: SpruchView; t: TFunction; big?: boolean }) {
  const type = roundType(view);
  const r = view.rounds[view.round];
  if (!type || !r) return null;
  return (
    <div className={`flex flex-wrap items-center gap-2 ${big ? 'text-2xl' : 'text-sm'}`}>
      <span className="sr-display sr-orange">{t(`round_${type}`)}</span>
      <span className="sr-muted">· {t('round_of', { n: view.round + 1, total: view.rounds.length })}</span>
      {r.multiplier !== 1 && <span className="sr-chip" style={{ background: 'var(--mustard)', color: '#3b2b4f' }}>{t('multiplier', { m: String(r.multiplier).replace('.', ',') })}</span>}
    </div>
  );
}

export function Timer({ view, now, big = false, t }: { view: SpruchView; now: number; big?: boolean; t: TFunction }) {
  const s = secondsLeft(view, now);
  if (view.paused) {
    return <span className={`sr-chip ${big ? 'text-2xl' : ''}`} style={{ background: 'var(--red)', color: '#fff' }}>{t('paused')}</span>;
  }
  if (s === null || !view.phaseMs) return null;
  const left = view.deadline ? Math.max(0, view.deadline - now) : 0;
  const frac = Math.min(1, left / view.phaseMs);
  const urgent = s <= 10 && ['input', 'vote', 'whoWroteIt'].includes(view.phase);
  return (
    <div className={`flex items-center gap-3 ${big ? 'w-80' : 'w-full'}`}>
      <div className="sr-bar-track flex-1"><div className={`sr-bar-fill ${urgent ? 'urgent' : ''}`} style={{ width: `${frac * 100}%` }} /></div>
      <span className={`sr-display tabular-nums ${big ? 'text-4xl' : 'text-xl'} ${urgent ? '' : 'sr-mustard'}`} style={urgent ? { color: '#c0392b' } : undefined}>{s}</span>
    </div>
  );
}

/** How tight the TV has to pack lists: 0 roomy, 1 tight (9–12), 2 very tight (13+) */
function density(n: number) { return n > 12 ? 2 : n > 8 ? 1 : 0; }

/** Who is done in this phase (no content) */
export function DoneChips({ view, players, t, big = false }: { view: SpruchView; players: PlayerInfo[]; t: TFunction; big?: boolean }) {
  if (view.expected.length === 0) return null;
  const done = new Set(view.done);
  const n = view.expected.filter(id => done.has(id)).length;
  const tight = big && view.expected.length > 12;
  return (
    <div className="flex flex-col gap-2">
      <span className={`sr-muted ${big ? 'text-xl' : 'text-sm'}`}>{t('done_count', { n, total: view.expected.length })}</span>
      <div className="flex flex-wrap gap-2">
        {view.expected.map(id => {
          const ok = done.has(id);
          const p = view.players.find(x => x.id === id);
          return (
            <span key={id} className={`sr-chip ${big ? (tight ? 'px-3 py-1 text-lg' : 'px-4 py-2 text-xl') : ''}`}
              style={{ background: ok ? 'rgba(127,214,194,0.35)' : 'var(--surface-2)', color: ok ? '#158a76' : 'var(--muted)', opacity: p?.offline ? 0.5 : 1 }}>
              <Avatar name={p?.name ?? '?'} avatar={players.find(x => x.id === id)?.avatar} size={big ? (tight ? 24 : 28) : 20} />
              {p?.name}{ok ? ' ✓' : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function Points({ n }: { n: number }) {
  if (!n) return <span className="sr-muted tabular-nums">0</span>;
  return <span className="sr-display tabular-nums" style={{ color: n > 0 ? '#158a76' : '#c0392b' }}>{n > 0 ? `+${n}` : n}</span>;
}

export function Scoreboard({ view, players, t, big = false, delta }: { view: SpruchView; players: PlayerInfo[]; t: TFunction; big?: boolean; delta?: Record<string, number> | null }) {
  const sorted = [...view.players].sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0));
  const k = big ? density(sorted.length) : 0;
  return (
    <div className="flex flex-col gap-2">
      <span className={`sr-muted ${big ? 'text-xl' : 'text-sm'}`}>{t('standings')}</span>
      <div className={`grid gap-2 ${big ? ['grid-cols-3', 'grid-cols-4', 'grid-cols-5'][k] : 'grid-cols-2'}`}>
        {sorted.map(p => (
          <div key={p.id} className={`sr-card-2 flex min-w-0 items-center justify-between gap-2 px-3 ${k ? 'py-1' : 'py-2'}`} style={{ opacity: p.away ? 0.5 : 1 }}>
            <span className="min-w-0 truncate"><Who view={view} players={players} id={p.id} size={big ? [32, 28, 24][k] : 22} me={p.id === view.me} /></span>
            <span className="flex items-center gap-2">
              {delta?.[p.id] ? <span className={big ? 'text-xl' : 'text-xs'}><Points n={delta[p.id]} /></span> : null}
              <span className={`sr-display tabular-nums ${big ? (k ? 'text-xl' : 'text-2xl') : ''}`}>{view.scores[p.id] ?? 0}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Stage: the show (TV, or every phone without a TV) ───────────────────────

export function Stage({ view, players, t, now, big = false }: { view: SpruchView; players: PlayerInfo[]; t: TFunction; now: number; big?: boolean }) {
  const type = roundType(view);
  const d = view.data;
  const title = big ? 'text-6xl' : 'text-3xl';
  if (view.phase === 'roundIntro' && type) {
    const r = view.rounds[view.round];
    return (
      <div className={`sr-stage flex flex-col items-center gap-4 px-6 text-center ${big ? 'py-20' : 'py-10'}`}>
        <img src={`/art/spruchreif/${type}.webp`} alt="" className={`sr-art sr-pop ${big ? 'w-[26rem]' : 'w-56'}`} />
        <span className={`sr-muted ${big ? 'text-2xl' : ''}`}>{t('round_of', { n: view.round + 1, total: view.rounds.length })}</span>
        <h2 className={`sr-display sr-pop sr-mustard ${big ? 'text-8xl' : 'text-5xl'}`}>{t(`round_${type}`)}</h2>
        <p className={`sr-rise max-w-2xl ${big ? 'text-3xl' : 'text-lg'}`} style={{ animationDelay: '0.3s' }}>{t(`explain_${type}`)}</p>
        {r.multiplier !== 1 && <span className="sr-chip sr-pop px-4 py-2 text-lg" style={{ background: 'var(--orange)', color: '#3b2b4f', animationDelay: '0.6s' }}>{t('multiplier', { m: String(r.multiplier).replace('.', ',') })}</span>}
      </div>
    );
  }
  if (!d) return <div className={`sr-stage px-6 py-10 text-center sr-display ${title}`}>{t('get_ready')}</div>;

  switch (d.kind) {
    case 'herd': return <HerdStage view={view} d={d} players={players} t={t} big={big} />;
    case 'duel': return <DuelStage view={view} d={d} players={players} t={t} big={big} />;
    case 'bluff': return <BluffStage view={view} d={d} players={players} t={t} big={big} />;
    case 'mostLikely': return <MostLikelyStage view={view} d={d} players={players} t={t} big={big} now={now} />;
  }
}

/** The question on its stage. `compact`: answers are shown below it, so on the TV it gives them the room. */
function PromptCard({ children, big, sub, compact = false }: { children: ReactNode; big: boolean; sub?: ReactNode; compact?: boolean }) {
  const pad = big ? (compact ? 'py-5' : 'py-14') : compact ? 'py-5' : 'py-8';
  const size = big ? (compact ? 'text-4xl' : 'text-6xl') : compact ? 'text-2xl' : 'text-3xl';
  return (
    <div className={`sr-stage flex flex-col items-center gap-2 px-6 text-center ${pad}`}>
      {sub && <span className={`sr-muted ${big ? 'text-xl' : 'text-sm'}`}>{sub}</span>}
      <h2 className={`sr-display sr-rise leading-tight ${size}`}>{children}</h2>
    </div>
  );
}

function stepLabel(view: SpruchView, t: TFunction): string {
  return roundType(view) === 'duel'
    ? t('pass_of', { n: view.step + 1, total: view.steps })
    : t('prompt_of', { n: view.step + 1, total: view.steps });
}

function HerdStage({ view, d, players, t, big }: { view: SpruchView; d: HerdView; players: PlayerInfo[]; t: TFunction; big: boolean }) {
  const prompt = <PromptCard big={big} sub={stepLabel(view, t)}>{d.text}</PromptCard>;
  if (d.judging) {
    return (
      <div className="flex flex-col gap-4">
        {prompt}
        <div className={`sr-display sr-mustard animate-pulse text-center ${big ? 'text-4xl' : 'text-2xl'}`}>{t('herd_judging')}</div>
      </div>
    );
  }
  if (!d.groups || view.phase === 'intro' || view.phase === 'input') return prompt;
  const result = view.phase === 'result';
  const max = Math.max(0, ...d.groups.map(g => g.count));
  const leaders = d.groups.filter(g => g.count === max);
  return (
    <div className="flex flex-col gap-4">
      <div className={`sr-display text-center ${big ? 'text-4xl' : 'text-2xl'}`}>{d.text}</div>
      <div className="flex flex-col gap-2">
        {d.groups.map((g, i) => {
          const lead = max > 1 && g.count === max;
          return (
            <div key={g.id} className="sr-card sr-rise flex flex-col gap-2 px-4 py-3"
              style={{ animationDelay: `${i * (big ? 0.7 : 0.35)}s`, boxShadow: lead && result ? 'inset 0 0 0 3px var(--mustard)' : undefined }}>
              <div className="flex items-center justify-between gap-3">
                <span className={`font-bold ${big ? 'text-3xl' : 'text-lg'}`}>{g.label}</span>
                <span className={`sr-display tabular-nums ${big ? 'text-4xl' : 'text-2xl'} ${lead ? 'sr-mustard' : 'sr-muted'}`}>{g.count}×</span>
              </div>
              {g.members && (
                <div className="flex flex-wrap gap-3">
                  {g.members.map(id => (
                    <span key={id} className="flex items-center gap-1">
                      <Who view={view} players={players} id={id} size={big ? 30 : 20} me={id === view.me} />
                      {d.points && <span className="text-sm"><Points n={d.points[id] ?? 0} /></span>}
                      {d.oddOneOut === id && <span className="sr-chip" style={{ background: 'var(--red)', color: '#fff' }}>{t('herd_odd')}</span>}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {result && (
        <div className={`text-center ${big ? 'text-2xl' : ''} sr-muted`}>
          {max <= 1 ? t('herd_none') : leaders.length > 1 ? t('herd_tie') : null}
        </div>
      )}
    </div>
  );
}

function AnswerCard({ a, label, t, big, highlight, players, view }: {
  a: DuelAnswerView; label: string; t: TFunction; big: boolean; highlight?: boolean; players: PlayerInfo[]; view: SpruchView;
}) {
  return (
    <div className="sr-card sr-pop flex flex-1 flex-col gap-3 px-5 py-4"
      style={{ boxShadow: highlight ? 'inset 0 0 0 3px var(--mustard)' : undefined }}>
      <span className={`sr-display sr-orange ${big ? 'text-3xl' : 'text-xl'}`}>{label}</span>
      <span className={`font-bold leading-snug ${big ? 'text-4xl' : 'text-xl'}`}>
        {a.hidden ? <em className="sr-muted">{t('hidden')}</em> : a.text ?? <em className="sr-muted">{t('no_answer')}</em>}
      </span>
      {(a.votes !== null || a.author) && (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          {a.author ? <Who view={view} players={players} id={a.author} size={big ? 32 : 22} me={a.author === view.me} /> : <span />}
          <span className="flex items-center gap-3">
            {a.votes !== null && <span className={`sr-muted ${big ? 'text-2xl' : 'text-sm'}`}>{a.votes === 1 ? t('vote_one') : t('votes', { n: a.votes })}</span>}
            {a.points !== null && <span className={big ? 'text-3xl' : 'text-lg'}><Points n={a.points} /></span>}
          </span>
        </div>
      )}
      {a.voters && a.voters.length > 0 && <span className={`sr-muted ${big ? 'text-lg' : 'text-xs'}`}>{t('chose', { names: names(view, a.voters, t) })}</span>}
    </div>
  );
}

function DuelStage({ view, d, players, t, big }: { view: SpruchView; d: DuelView; players: PlayerInfo[]; t: TFunction; big: boolean }) {
  if (view.phase === 'intro' || view.phase === 'input') {
    return <PromptCard big={big} sub={stepLabel(view, t)}>{t('explain_duel')}</PromptCard>;
  }
  if (d.current && (view.phase === 'vote' || view.phase === 'result')) {
    const c = d.current;
    const result = view.phase === 'result';
    const win = result && c.a.votes !== null && c.b.votes !== null ? (c.a.votes > c.b.votes ? 'a' : c.b.votes > c.a.votes ? 'b' : null) : null;
    return (
      <div className="flex flex-col gap-4">
        <PromptCard big={big} compact sub={t('duel_of', { n: c.index + 1, total: c.total })}>{c.text}</PromptCard>
        <div className={`flex gap-3 ${big ? 'flex-row' : 'flex-col'}`}>
          <AnswerCard a={c.a} label="A" t={t} big={big} highlight={win === 'a' || (c.outcome === 'auto' && !!c.a.text)} players={players} view={view} />
          <AnswerCard a={c.b} label="B" t={t} big={big} highlight={win === 'b' || (c.outcome === 'auto' && !!c.b.text)} players={players} view={view} />
        </div>
        {result && c.outcome === 'auto' && <div className={`text-center sr-mustard ${big ? 'text-3xl' : ''}`}>{t('duel_auto')}</div>}
        {result && c.sweep && <div className={`sr-display sr-pop text-center sr-mustard ${big ? 'text-6xl' : 'text-3xl'}`}>{t('sweep')}</div>}
      </div>
    );
  }
  if (d.who) {
    return (
      <div className="flex flex-col gap-4">
        <PromptCard big={big} compact sub={`${t('who_title')} · ${t('who_of', { n: d.who.index + 1, total: d.who.total })}`}>{d.who.text}</PromptCard>
        <div className={`sr-card sr-pop px-6 py-6 text-center font-bold ${big ? 'text-5xl' : 'text-2xl'}`}>„{d.who.answer}“</div>
        <div className={`text-center sr-muted ${big ? 'text-2xl' : ''}`}>{t('who_hint')}</div>
      </div>
    );
  }
  if (d.all) {
    const many = d.all.length;
    return (
      <div className="flex flex-col gap-4">
        <h2 className={`sr-display text-center sr-mustard ${big ? 'text-5xl' : 'text-3xl'}`}>{t('authors_title')}</h2>
        <div className={`grid gap-3 ${big ? ['grid-cols-2', 'grid-cols-3', 'grid-cols-4'][density(many * 2)] : 'grid-cols-1'}`}>
          {d.all.map((x, i) => (
            <div key={x.duelId} className={`sr-card sr-rise flex flex-col px-4 ${big && many > 4 ? 'gap-1 py-2' : 'gap-2 py-3'}`} style={{ animationDelay: `${i * 0.25}s` }}>
              <span className={`sr-muted ${big && many <= 4 ? 'text-lg' : 'text-sm'}`}>{x.text}</span>
              {(['a', 'b'] as const).map(side => {
                const a = x[side];
                return (
                  <div key={side} className="flex items-center justify-between gap-3">
                    <span className={`min-w-0 flex-1 ${big ? (many > 4 ? 'text-base' : 'text-xl') : ''}`}>
                      {a.hidden ? <em className="sr-muted">{t('hidden')}</em> : a.text ?? <em className="sr-muted">{t('no_answer')}</em>}
                    </span>
                    {a.author && <Who view={view} players={players} id={a.author} size={big ? 26 : 20} me={a.author === view.me} />}
                    <span className="w-14 text-right"><Points n={a.points ?? 0} /></span>
                  </div>
                );
              })}
              {x.sweep && <span className="sr-chip self-start" style={{ background: 'var(--mustard)', color: '#3b2b4f' }}>{t('sweep')}</span>}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
}

function BluffStage({ view, d, players, t, big }: { view: SpruchView; d: BluffView; players: PlayerInfo[]; t: TFunction; big: boolean }) {
  const question = <GapText text={d.text} fill={d.truth} />;
  if (!d.options) return <PromptCard big={big} sub={stepLabel(view, t)}>{question}</PromptCard>;
  const reveal = view.phase === 'reveal' || view.phase === 'result';
  const shown = d.options.filter(o => o.truth !== null);
  // Reveal order: shown ones in the order they came, the rest after
  const list = reveal ? [...shown, ...d.options.filter(o => o.truth === null)] : d.options;
  const k = big ? density(list.length) : 0;
  return (
    <div className="flex flex-col gap-4">
      <PromptCard big={big} compact>{question}</PromptCard>
      <div className={`grid ${k ? 'gap-2' : 'gap-3'} ${big ? (k === 2 ? 'grid-cols-3' : 'grid-cols-2') : 'grid-cols-1'}`}>
        {list.map((o, i) => {
          const open = o.truth !== null;
          const isLast = reveal && open && i === shown.length - 1 && view.phase === 'reveal';
          return (
            <div key={o.id} className={`sr-card flex flex-col gap-1 px-4 ${k ? 'py-2' : 'py-3'} ${isLast ? 'sr-pop' : ''}`}
              style={{
                opacity: reveal && !open ? 0.45 : 1,
                boxShadow: open && o.truth ? 'inset 0 0 0 3px var(--teal)' : isLast ? 'inset 0 0 0 3px var(--mustard)' : undefined,
              }}>
              <div className="flex items-center justify-between gap-2">
                <span className={`font-bold ${big ? ['text-3xl', 'text-2xl', 'text-xl'][k] : 'text-lg'}`}>{o.hidden ? <em className="sr-muted">{t('hidden')}</em> : o.text}</span>
                {open && o.truth && <span className="sr-chip" style={{ background: 'var(--teal)', color: '#3b2b4f' }}>{t('truth')}</span>}
                {open && o.decoy && <span className="sr-chip sr-muted">{t('decoy')}</span>}
              </div>
              {open && (
                <div className={`flex flex-wrap gap-x-4 gap-y-1 sr-muted ${big && !k ? 'text-lg' : 'text-sm'}`}>
                  <span>{t('chose', { names: names(view, o.voters ?? [], t) })}</span>
                  {!o.truth && !o.decoy && o.authors && <span className="sr-orange">{t('written_by', { names: names(view, o.authors, t) })}</span>}
                  {!!o.laughs && <span>{t('laughs', { n: o.laughs })}</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {d.points && <PointsList view={view} players={players} points={d.points} big={big} />}
    </div>
  );
}

function MostLikelyStage({ view, d, players, t, big, now }: { view: SpruchView; d: MostLikelyView; players: PlayerInfo[]; t: TFunction; big: boolean; now: number }) {
  const q = t('most_likely_q', { text: d.text });
  if (!d.counts) return <PromptCard big={big} sub={stepLabel(view, t)}>{q}</PromptCard>;
  const rows = view.players.map(p => ({ id: p.id, n: d.counts![p.id] ?? 0 })).sort((a, b) => a.n - b.n);
  const max = Math.max(1, ...rows.map(r => r.n));
  // Reveal one bar after the other over the reveal phase
  const elapsed = view.phase === 'reveal' && view.deadline && view.phaseMs ? Math.max(0, now - (view.deadline - view.phaseMs)) : Infinity;
  const per = view.phaseMs ? (view.phaseMs * 0.8) / rows.length : 0;
  const k = big ? density(rows.length) : 0;
  return (
    <div className="flex flex-col gap-4">
      <div className={`sr-display text-center ${big ? 'text-4xl' : 'text-2xl'}`}>{q}</div>
      <div className={k ? 'grid grid-flow-col grid-cols-2 gap-x-10 gap-y-1' : 'flex flex-col gap-2'} style={k ? { gridTemplateRows: `repeat(${Math.ceil(rows.length / 2)}, auto)` } : undefined}>
        {rows.map((r, i) => {
          const visible = elapsed >= i * per;
          const lead = d.leaders?.includes(r.id) && visible;
          return (
            <div key={r.id} className="flex items-center gap-3" style={{ opacity: visible ? 1 : 0.15, transition: 'opacity 0.3s' }}>
              <span className={`min-w-0 truncate ${big ? (k ? 'w-48' : 'w-56') : 'w-32'}`}><Who view={view} players={players} id={r.id} size={big ? (k ? 26 : 32) : 22} me={r.id === view.me} /></span>
              <div className="sr-bar-track flex-1" style={{ height: big ? (k ? 16 : 22) : 12 }}>
                {visible && <div className="sr-bar-fill sr-grow" style={{ width: `${(r.n / max) * 100}%`, background: lead ? 'var(--orange)' : undefined }} />}
              </div>
              <span className={`sr-display w-10 text-right tabular-nums ${big ? (k ? 'text-2xl' : 'text-3xl') : 'text-lg'}`}>{visible ? r.n : ''}</span>
            </div>
          );
        })}
      </div>
      {view.phase === 'result' && d.leaders && d.leaders.length > 0 && (
        <div className="sr-stage sr-pop flex flex-col items-center gap-2 px-6 py-6 text-center">
          <span className={`sr-muted ${big ? 'text-2xl' : ''}`}>{t('ml_title')}</span>
          <div className="flex flex-wrap justify-center gap-4">
            {d.leaders.map(id => <span key={id} className={big ? 'text-4xl' : 'text-2xl'}><Who view={view} players={players} id={id} size={big ? 56 : 36} me={id === view.me} /></span>)}
          </div>
          <span className={`sr-display sr-mustard ${big ? 'text-3xl' : 'text-xl'}`}>„{d.text}“</span>
        </div>
      )}
      {d.points && <PointsList view={view} players={players} points={d.points} big={big} />}
    </div>
  );
}

function PointsList({ view, players, points, big }: { view: SpruchView; players: PlayerInfo[]; points: Record<string, number>; big: boolean }) {
  const list = Object.entries(points).filter(([, n]) => n !== 0).sort((a, b) => b[1] - a[1]);
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {list.map(([id, n]) => (
        <span key={id} className={`sr-chip sr-pop ${big ? 'px-4 py-2 text-xl' : ''}`}>
          <Who view={view} players={players} id={id} size={big ? 26 : 18} me={id === view.me} /> <Points n={n} />
        </span>
      ))}
    </div>
  );
}

/** Points of the prompt that just ended (for the scoreboard's +n) */
export function lastPoints(view: SpruchView): Record<string, number> | null {
  const d = view.data;
  if (!d || view.phase !== 'result') return d?.kind === 'duel' ? d.passPoints : null;
  if (d.kind === 'herd' || d.kind === 'bluff' || d.kind === 'mostLikely') return d.points;
  return null;
}

// ── End ─────────────────────────────────────────────────────────────────────

export function EndScreen({ view, players, t, big = false }: { view: SpruchView; players: PlayerInfo[]; t: TFunction; big?: boolean }) {
  const ranked = useMemo(() => [...view.players].sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0)), [view.players, view.scores]);
  const placeOf = (id: string) => 1 + ranked.filter(p => (view.scores[p.id] ?? 0) > (view.scores[id] ?? 0)).length;
  const badges = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const [key, label] of [['laughs', 'badge_laughs'], ['fooled', 'badge_fooled'], ['herd', 'badge_herd']] as const) {
      const max = Math.max(0, ...view.players.map(p => view.stats[p.id]?.[key] ?? 0));
      if (max <= 0) continue;
      for (const p of view.players) if ((view.stats[p.id]?.[key] ?? 0) === max) (out[p.id] ??= []).push(t(label));
    }
    return out;
  }, [view.players, view.stats, t]);
  const top = ranked[0];
  const colors = ['var(--mustard)', '#d9d9d9', '#d98a4e'];
  const k = big ? density(ranked.length) : 0;
  return (
    <div className="flex flex-col gap-5">
      <div className={`sr-stage flex flex-col items-center gap-2 px-6 text-center ${k ? 'py-4' : 'py-8'}`}>
        <span className={`sr-muted ${big ? 'text-2xl' : ''}`}>{t('final')}</span>
        {top && <h2 className={`sr-display sr-pop sr-mustard ${big ? (k ? 'text-5xl' : 'text-7xl') : 'text-4xl'}`}>{t('wins', { name: top.name })}</h2>}
        <div className="sr-stripes mt-2 w-40" />
      </div>
      <ol className={big ? `grid gap-3 ${['grid-cols-2', 'grid-cols-3', 'grid-cols-4'][k]}` : 'flex flex-col gap-2'}>
        {ranked.map((p, i) => {
          const place = placeOf(p.id);
          return (
            <li key={p.id} className={`sr-card sr-rise flex items-start gap-3 ${k ? 'px-3 py-2' : 'px-4 py-3'}`} style={{ animationDelay: `${(ranked.length - i) * 0.15}s`, boxShadow: place <= 3 ? `inset 0 0 0 3px ${colors[place - 1]}` : undefined }}>
              <span className={`sr-display w-8 text-center ${big && !k ? 'text-4xl' : 'text-2xl'}`} style={{ color: ['#b06a00', '#6b7280', '#a0522d'][place - 1] ?? 'var(--muted)' }}>{place}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className={`truncate ${big && !k ? 'text-2xl' : 'text-lg'}`}><Who view={view} players={players} id={p.id} size={big ? [40, 32, 28][k] : 28} me={p.id === view.me} /></span>
                {(view.titles[p.id] ?? []).map((title, j) => <span key={j} className={`sr-mustard ${big && !k ? 'text-lg' : big ? 'text-sm' : 'text-xs'}`}>„{title}“</span>)}
                {badges[p.id] && (
                  <span className="flex flex-wrap gap-1">
                    {badges[p.id].map(b => <span key={b} className="sr-chip" style={{ background: 'rgba(127,214,194,0.35)', color: '#158a76' }}>{b}</span>)}
                  </span>
                )}
              </div>
              <span className={`sr-display tabular-nums ${big && !k ? 'text-4xl' : 'text-2xl'}`}>{view.scores[p.id] ?? 0}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
