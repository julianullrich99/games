import { useEffect, type CSSProperties, type ReactNode } from 'react';
import type { PlayerInfo, TFunction } from '@games/shared';
import { Avatar } from '@games/ui';
import type { BluffOptionView, BluffView, DuelAnswerView, DuelView, HerdView, MostLikelyView, SpruchView } from '../shared/types';
import { BRICK_COLOURS, GapText, Points, colourOf, nameOf, roundType } from './parts';
import { ROUND_EXPLAIN } from '../shared/explain';
import { Confetti } from './confetti';
import { PhoneStandings, TvStandings } from './standings';

const art = (name: string) => new URL(`./art/${name}.webp`, import.meta.url).href;

/*
 * The show on its stage: the question in big outlined letters, answers as speech bubbles in a
 * marker hand, every vote a coloured name brick that drops onto the answer it went to, and
 * stamps for the verdict. Works big (TV) and small (phones when there is no TV).
 */

type StageProps = { view: SpruchView; players: PlayerInfo[]; t: TFunction; big: boolean; now: number };


/** The page becomes the stage (a colour per round type) while the show runs */
export function useShowBody(view: SpruchView): void {
  const key = view.phase === 'over' || view.phase === 'standings' ? view.phase : roundType(view) ?? 'duel';
  useEffect(() => {
    document.body.classList.add('sr-show');
    return () => {
      document.body.classList.remove('sr-show');
      delete document.body.dataset.round;
    };
  }, []);
  useEffect(() => { document.body.dataset.round = key; }, [key]);
}


export function Brick({ view, players, id, big, delay = 0, extra, style }: {
  view: SpruchView; players: PlayerInfo[]; id: string; big: boolean; delay?: number; extra?: ReactNode; style?: CSSProperties;
}) {
  const name = nameOf(view, id);
  return (
    <span className={`sr-brick sr-drop ${big ? 'text-2xl' : 'text-sm'}`} style={{ background: colourOf(view, id), animationDelay: `${delay}s`, ...style }}>
      <Avatar name={name} avatar={players.find(p => p.id === id)?.avatar} size={big ? 34 : 20} />
      <span className="max-w-[12ch] truncate">{name}</span>
      {extra}
    </span>
  );
}

export function Headline({ children, big, size, className = '' }: { children: ReactNode; big: boolean; size?: string; className?: string }) {
  return <h2 className={`sr-headline text-center ${size ?? (big ? 'text-6xl' : 'text-3xl')} ${className}`}>{children}</h2>;
}

/** Bigger letters for short answers, smaller for long ones */
function handSize(text: string, big: boolean): string {
  const n = text.length;
  if (big) return n <= 14 ? 'text-7xl' : n <= 30 ? 'text-6xl' : n <= 55 ? 'text-5xl' : 'text-4xl';
  return n <= 14 ? 'text-4xl' : n <= 30 ? 'text-3xl' : n <= 55 ? 'text-2xl' : 'text-xl';
}

function Stamp({ children, colour, big, delay = 0, className = '' }: { children: ReactNode; colour: string; big: boolean; delay?: number; className?: string }) {
  return (
    <span className={`sr-stamp sr-slam ${big ? 'text-5xl' : 'text-2xl'} ${className}`} style={{ color: colour, animationDelay: `${delay}s` }}>
      {children}
    </span>
  );
}

function Burst({ children, big, small = false, dim = false, delay = 0, className = '' }: { children: ReactNode; big: boolean; small?: boolean; dim?: boolean; delay?: number; className?: string }) {
  return (
    <span className={`sr-burst sr-pop ${dim ? 'dim' : ''} ${big ? (small ? 'w-20 text-2xl' : 'w-32 text-4xl') : 'w-16 text-lg'} ${className}`} style={{ animationDelay: `${delay}s` }}>
      {children}
    </span>
  );
}

/** "Type on your phones" under a question */
function PhoneHint({ text, big }: { text: string; big: boolean }) {
  return (
    <div className={`sr-on-dark sr-rise flex items-center justify-center gap-3 font-extrabold ${big ? 'text-3xl' : 'text-lg'}`} style={{ animationDelay: '0.8s' }}>
      <span className="animate-bounce">📱</span> {text}
    </div>
  );
}

function stepLabel(view: SpruchView, t: TFunction): string {
  return roundType(view) === 'duel'
    ? t('pass_of', { n: view.step + 1, total: view.steps })
    : t('prompt_of', { n: view.step + 1, total: view.steps });
}

function Sub({ children, big }: { children: ReactNode; big: boolean }) {
  return <div className={`sr-on-dark text-center font-extrabold uppercase tracking-widest opacity-80 ${big ? 'text-xl' : 'text-xs'}`}>{children}</div>;
}

// ── Round intro: how this round works ───────────────────────────────────────

export function Explainer({ view, t, big }: { view: SpruchView; t: TFunction; big: boolean }) {
  const type = roundType(view);
  const r = view.rounds[view.round];
  if (!type || !r) return null;
  // The moderator reads exactly these sentences; each card pops up when it is spoken
  const steps = ROUND_EXPLAIN[type];
  const total = steps.join(' ').length;
  const at = steps.map((_, i) => {
    const share = steps.slice(0, i).join(' ').length / total;
    return view.explain ? (view.explain.after + view.explain.ms * share) / 1000 : 2.5 + share * total / 14;
  });
  return (
    <div className={big ? 'sr-explain big' : 'sr-explain'}>
      <div className="sr-title">
        <img src={art(type)} alt="" className="sr-art sr-pop" />
        <div className="flex min-w-0 flex-col items-center gap-3">
          <Headline big={big} size="sr-title-text" className="sr-slam-in">{t(`round_${type}`)}</Headline>
          {r.multiplier !== 1 && (
            <Stamp big={big} colour="#d22f78" delay={0.8}>{t('multiplier', { m: String(r.multiplier).replace('.', ',') })}</Stamp>
          )}
        </div>
      </div>
      <div className="sr-steps" style={{ '--n': steps.length } as CSSProperties}>
        {steps.map((s, i) => (
          <div key={i} className="sr-step sr-pop" style={{ animationDelay: `${at[i]}s` }}>
            <img src={art(`x-${type}-${i + 1}`)} alt="" />
            <span>{s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── A question waiting for answers ──────────────────────────────────────────

function Question({ view, t, big, children, hint }: { view: SpruchView; t: TFunction; big: boolean; children: ReactNode; hint?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center ${big ? 'min-h-[55vh] gap-8' : 'gap-4 py-4'}`}>
      <Sub big={big}>{stepLabel(view, t)}</Sub>
      <Headline big={big} size={big ? 'text-7xl' : 'text-3xl'} className="sr-pop max-w-6xl"><span className="sr-float">{children}</span></Headline>
      {hint && big && <PhoneHint text={hint} big={big} />}
    </div>
  );
}

// ── Herd ────────────────────────────────────────────────────────────────────

function HerdShow({ view, d, players, t, big }: StageProps & { d: HerdView }) {
  if (!d.groups || view.phase === 'intro' || view.phase === 'input') {
    return <Question view={view} t={t} big={big} hint={view.phase === 'input' ? t('hint_answer') : undefined}>{d.text}</Question>;
  }
  if (d.judging) {
    return (
      <div className="flex flex-col items-center gap-8">
        <Headline big={big} size={big ? 'text-5xl' : 'text-2xl'}>{d.text}</Headline>
        <div className={`sr-headline animate-pulse ${big ? 'text-5xl' : 'text-2xl'}`}>{t('herd_judging')}</div>
      </div>
    );
  }
  const result = view.phase === 'result';
  const max = Math.max(0, ...d.groups.map(g => g.count));
  // Biggest first, so the herd is the first thing you see
  const groups = [...d.groups].sort((a, b) => b.count - a.count);
  const many = groups.length > 6;
  const crowd = view.players.length > 10;
  return (
    <div className={`flex flex-col items-center ${big ? 'gap-12' : 'gap-4'}`}>
      <Headline big={big} size={big ? 'text-5xl' : 'text-2xl'}>{d.text}</Headline>
      <div className={`flex flex-wrap items-start justify-center ${big ? (many ? 'gap-x-16 gap-y-10' : 'gap-x-32 gap-y-14') : 'mt-6 gap-x-4 gap-y-10'}`}>
        {groups.map((g, i) => {
          const lead = max > 1 && g.count === max;
          const delay = (groups.length - 1 - i) * (big ? 0.35 : 0.2);
          return (
            <div key={g.id} className="relative flex flex-col items-center gap-3">
              <div className="relative">
                <div className={`sr-bubble-big small sr-pop ${i % 2 ? 'tail-right' : ''} ${result && lead ? 'win' : ''} ${result && !lead ? 'lose' : ''}`} style={{ animationDelay: `${delay}s` }}>
                  <span className={`sr-hand block text-center ${big ? (many ? 'text-3xl' : 'text-6xl') : 'text-2xl'}`}>{g.label}</span>
                </div>
                <Burst big={big} small={many} dim={!lead} delay={delay + 0.3} className={`absolute ${big ? (many ? '-right-14 -top-10' : '-right-20 -top-14') : '-right-11 -top-9'}`}>{g.count}×</Burst>
                {result && lead && <Stamp big={big} colour="#1fa463" delay={0.8} className={`absolute ${big ? '-left-32 -top-14' : '-left-6 -top-8'}`}>{t('stamp_herd')}</Stamp>}
              </div>
              {g.members && (
                <div className={`mt-4 flex flex-wrap justify-center ${big ? (crowd ? 'max-w-md gap-1.5' : 'max-w-md gap-2') : 'max-w-md gap-1'}`} style={big && crowd && !many ? { zoom: 1.35 } : undefined}>
                  {g.members.map((id, k) => (
                    <Brick key={id} view={view} players={players} id={id} big={big && !many && !crowd} delay={0.3 + k * (crowd ? 0.06 : 0.12)}
                      extra={d.points?.[id] ? <span className="ml-1 rounded bg-white/90 px-1 text-[0.8em]"><Points n={d.points[id]} /></span> : null} />
                  ))}
                </div>
              )}
              {result && d.oddOneOut && g.members?.includes(d.oddOneOut) && <Stamp big={false} colour="#e8453c" delay={1}>{t('herd_odd')}</Stamp>}
            </div>
          );
        })}
      </div>
      {result && max <= 1 && <Headline big={big} size={big ? 'text-4xl' : 'text-xl'}>{t('herd_none')}</Headline>}
    </div>
  );
}

// ── Duel ────────────────────────────────────────────────────────────────────

function DuelBubble({ view, players, t, big, a, side, result, win, lose, total, sweep }: {
  view: SpruchView; players: PlayerInfo[]; t: TFunction; big: boolean; a: DuelAnswerView; side: 'a' | 'b';
  result: boolean; win: boolean; lose: boolean; total: number; sweep: boolean;
}) {
  const text = a.hidden ? t('hidden') : a.text ?? t('no_answer');
  const voters = a.voters ?? [];
  // Authors still secret: the voters would give them away, so the votes come as blank bricks
  const blank = a.voters === null ? a.votes ?? 0 : 0;
  const votesIn = 0.5 + (voters.length + blank) * 0.12;
  const pct = total > 0 && a.votes !== null ? Math.round((a.votes / total) * 100) : null;
  return (
    <div className="relative flex min-w-0 flex-1 flex-col justify-end">
      {/* Votes pile up on the answer */}
      <div className={`flex flex-wrap-reverse content-start justify-center ${big ? 'min-h-[7rem] gap-1.5 pb-3' : 'min-h-[2rem] gap-1 pb-2'}`}>
        {result && voters.map((id, i) => <Brick key={id} view={view} players={players} id={id} big={big} delay={0.5 + i * 0.12} />)}
        {result && Array.from({ length: blank }, (_, i) => (
          <span key={i} className={`sr-brick sr-drop ${big ? 'text-2xl' : 'text-sm'}`} style={{ background: BRICK_COLOURS[i % BRICK_COLOURS.length], animationDelay: `${0.5 + i * 0.12}s` }}>★</span>
        ))}
      </div>
      <div className={`${side === 'a' ? 'sr-in-left' : 'sr-in-right'}`} style={{ animationDelay: side === 'a' ? '0.05s' : '0.45s' }}>
        <div className={`sr-bubble-big ${big ? '' : 'small'} ${side === 'b' ? 'tail-right' : ''} ${win ? 'win sr-bounce' : ''} ${lose ? 'lose' : ''}`}
          style={{ animationDelay: win ? `${votesIn + 0.3}s` : undefined }}>
          <div className={`sr-hand text-center ${a.hidden || !a.text ? 'opacity-50' : ''} ${handSize(text, big)}`}>{text}</div>
          {a.author && (
            <div className={`sr-pop mt-3 flex items-center justify-center gap-3 ${big ? 'text-3xl' : 'text-base'}`} style={{ animationDelay: `${votesIn + 0.5}s` }}>
              <span className="font-display uppercase tracking-wider" style={{ color: colourOf(view, a.author) }}>{nameOf(view, a.author)}</span>
              {a.points !== null && a.points !== 0 && <Points n={a.points} />}
            </div>
          )}
        </div>
      </div>
      {result && pct !== null && (
        <Burst big={big} dim={!win} delay={votesIn} className={`absolute ${big ? '-top-4' : '-top-2'} ${side === 'a' ? (big ? '-left-8' : '-left-3') : (big ? '-right-8' : '-right-3')}`}>{pct}%</Burst>
      )}
      {result && sweep && <Confetti kind="burst" pieces={big ? 44 : 24} delay={votesIn + 0.7} />}
      {result && sweep && (
        <div className={`pointer-events-none absolute inset-x-0 flex justify-center ${big ? '-bottom-12' : '-bottom-8'}`}>
          <Stamp big={big} colour="#d22f78" delay={votesIn + 0.6}>{t('sweep')}</Stamp>
        </div>
      )}
    </div>
  );
}

function DuelShow({ view, d, players, t, big }: StageProps & { d: DuelView }) {
  if (view.phase === 'intro' || view.phase === 'input') {
    return <Question view={view} t={t} big={big} hint={t('hint_duel')}>{t('duel_input_title')}</Question>;
  }
  if (d.current && (view.phase === 'vote' || view.phase === 'result')) {
    const c = d.current;
    const result = view.phase === 'result';
    const total = (c.a.votes ?? 0) + (c.b.votes ?? 0);
    const win = result && c.a.votes !== null && c.b.votes !== null ? (c.a.votes > c.b.votes ? 'a' : c.b.votes > c.a.votes ? 'b' : null) : null;
    const auto = result && c.outcome === 'auto';
    return (
      <div className={`flex flex-col ${big ? 'gap-6' : 'gap-3'}`}>
        <Sub big={big}>{t('duel_of', { n: c.index + 1, total: c.total })}</Sub>
        <Headline big={big} size={big ? 'text-5xl' : 'text-2xl'} className="mx-auto max-w-6xl">{c.text}</Headline>
        <div className={`flex ${big ? 'relative flex-row items-end gap-24 px-10' : 'flex-col gap-6'}`}>
          {big && view.phase === 'vote' && c.a.text && c.b.text && <span className="sr-vs"><Burst big={big} delay={0.9}>{t('vs')}</Burst></span>}
          {(['a', 'b'] as const).map(side => (
            <DuelBubble key={`${c.duelId}-${side}`} view={view} players={players} t={t} big={big} a={c[side]} side={side} result={result} total={total}
              win={win === side || (auto && !!c[side].text)} lose={(win !== null && win !== side) || (auto && !c[side].text)} sweep={c.sweep === side} />
          ))}
        </div>
        {view.phase === 'vote' && !big && null}
        {view.phase === 'vote' && big && <PhoneHint text={t('hint_vote')} big={big} />}
        {auto && <div className="flex justify-center"><Stamp big={big} colour="#f08a1c">{t('duel_auto')}</Stamp></div>}
      </div>
    );
  }
  if (d.who) {
    return (
      <div className={`flex flex-col items-center ${big ? 'gap-8' : 'gap-4'}`}>
        <Sub big={big}>{t('who_title')} · {t('who_of', { n: d.who.index + 1, total: d.who.total })}</Sub>
        <Headline big={big} size={big ? 'text-4xl' : 'text-xl'} className="max-w-5xl">{d.who.text}</Headline>
        <div className={`sr-bubble-big sr-pop ${big ? 'max-w-5xl' : 'small'}`}>
          <div className={`sr-hand text-center ${handSize(d.who.answer, big)}`}>{d.who.answer}</div>
        </div>
        <Headline big={big} size={big ? 'text-5xl' : 'text-2xl'} className="sr-rise">{t('who_question')}</Headline>
      </div>
    );
  }
  if (d.all) {
    const many = d.all.length;
    // A big party: everything on one screen, small cards (the full texts are on the phones)
    if (big && many > 4) {
      return (
        <div className="sr-authors" style={{ '--cols': many > 12 ? 5 : many > 6 ? 4 : 3, '--k': many > 8 ? 1 : 1.3 } as CSSProperties}>
          <Headline big={big} size="sr-authors-title">{t('authors_title')}</Headline>
          <div className="sr-authors-grid">
            {d.all.map((x, i) => (
              <div key={x.duelId} className="sr-pair sr-pop" style={{ animationDelay: `${0.3 + i * 0.12}s` }}>
                <small>{x.text}</small>
                {(['a', 'b'] as const).map(side => {
                  const a = x[side];
                  const other = x[side === 'a' ? 'b' : 'a'];
                  return (
                    <span key={side} className={`sr-pair-row ${(a.points ?? 0) > (other.points ?? 0) ? 'win' : ''}`}>
                      {a.author && <Avatar name={nameOf(view, a.author)} avatar={players.find(p => p.id === a.author)?.avatar} size={26} />}
                      <span className="min-w-0 flex-1">
                        <b className="sr-hand">{a.hidden ? t('hidden') : a.text ?? t('no_answer')}</b>
                        {a.author && <em style={{ color: colourOf(view, a.author) }}>{nameOf(view, a.author)}</em>}
                      </span>
                      {!!a.points && <Points n={a.points} />}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <Headline big={big} size={big ? 'text-5xl' : 'text-3xl'}>{t('authors_title')}</Headline>
        <div className={`grid ${big ? 'gap-x-10 gap-y-8' : 'gap-6'} ${big ? ['grid-cols-2', 'grid-cols-3', 'grid-cols-4'][many > 6 ? 2 : many > 4 ? 1 : 0] : 'grid-cols-1'}`}>
          {d.all.map((x, i) => {
            const base = i * 0.35;
            const win = (x.a.points ?? 0) === (x.b.points ?? 0) ? null : (x.a.points ?? 0) > (x.b.points ?? 0) ? 'a' : 'b';
            return (
              <div key={x.duelId} className={`flex flex-col ${big && many > 4 ? 'gap-2' : 'gap-3'}`}>
                <div className={`sr-on-dark sr-rise font-extrabold opacity-90 ${big && many <= 4 ? 'text-xl' : 'text-sm'}`} style={{ animationDelay: `${base}s` }}>{x.text}</div>
                {(['a', 'b'] as const).map((side, j) => {
                  const a = x[side];
                  const at = base + 0.15 + j * 0.15;
                  return (
                    <div key={side} className="flex items-center gap-3">
                      <div className={`sr-bubble-big small sr-pop min-w-0 flex-1 !px-4 !py-2 ${win === side ? 'win' : win ? 'lose' : ''}`} style={{ animationDelay: `${at}s` }}>
                        <span className={`sr-hand block ${big ? (many > 4 ? 'text-lg' : 'text-2xl') : 'text-lg'}`}>
                          {a.hidden ? t('hidden') : a.text ?? t('no_answer')}
                        </span>
                      </div>
                      {a.author && (
                        <Brick view={view} players={players} id={a.author} big={big && many <= 4} delay={at + 0.3}
                          extra={a.points ? <span className="ml-1 rounded bg-white/90 px-1 text-[0.8em]"><Points n={a.points} /></span> : null} />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return null;
}

// ── Bluff ───────────────────────────────────────────────────────────────────

function verdict(o: BluffOptionView, t: TFunction): { text: string; colour: string } {
  if (o.truth) return { text: t('stamp_truth'), colour: '#1fa463' };
  if (o.decoy) return { text: t('stamp_decoy'), colour: '#2f7de1' };
  return { text: t('stamp_lie'), colour: '#e8453c' };
}

function BluffShow({ view, d, players, t, big }: StageProps & { d: BluffView }) {
  const question = <GapText text={d.text} fill={d.truth} />;
  if (!d.options) return <Question view={view} t={t} big={big} hint={view.phase === 'input' ? t('hint_lie') : undefined}>{question}</Question>;
  const reveal = view.phase === 'reveal';
  const result = view.phase === 'result';
  const shown = d.options.filter(o => o.truth !== null);
  const current = reveal ? shown[shown.length - 1] : undefined;
  const cols = d.options.length > 12 ? 'grid-cols-4' : d.options.length > 6 ? 'grid-cols-3' : 'grid-cols-2';

  // One answer at a time in the spotlight: who fell for it, then the verdict
  if (current) {
    const v = verdict(current, t);
    const voters = current.voters ?? [];
    const at = 0.4 + voters.length * 0.12;
    return (
      <div className={`flex flex-col items-center ${big ? 'gap-6' : 'gap-3'}`}>
        <Headline big={big} size={big ? 'text-4xl' : 'text-xl'} className="max-w-6xl">{question}</Headline>
        <div className={`flex flex-wrap justify-center ${big ? 'min-h-[3.5rem] gap-2' : 'min-h-[1.5rem] gap-1'}`}>
          {voters.map((id, i) => <Brick key={id} view={view} players={players} id={id} big={big} delay={0.4 + i * 0.12} />)}
          {voters.length === 0 && <span className={`sr-on-dark sr-pop font-extrabold ${big ? 'text-3xl' : ''}`} style={{ animationDelay: '0.5s' }}>{t('bluff_nobody')}</span>}
        </div>
        <div key={current.id} className={`sr-bubble-big sr-pop relative ${big ? 'max-w-5xl px-16' : 'small'} ${current.truth ? 'win' : ''}`}>
          {current.truth && <Confetti kind="burst" pieces={big ? 40 : 24} delay={at} />}
          <div className={`sr-hand text-center ${handSize(current.text, big)}`}>{current.hidden ? t('hidden') : current.text}</div>
        </div>
        <div className={`relative z-10 ${big ? '-mt-4' : '-mt-2'}`}><Stamp big={big} colour={v.colour} delay={at}>{v.text}</Stamp></div>
        {!current.truth && !current.decoy && current.authors && current.authors.length > 0 && (
          <div className={`sr-on-dark sr-pop flex flex-wrap items-center justify-center gap-2 font-extrabold ${big ? 'text-3xl' : ''}`} style={{ animationDelay: `${at + 0.5}s` }}>
            {t('lie_by')} {current.authors.map(id => <Brick key={id} view={view} players={players} id={id} big={big} delay={at + 0.6} />)}
          </div>
        )}
      </div>
    );
  }

  // The result in one look: the truth, then who scored
  const truth = result ? d.options.find(o => o.truth) : undefined;
  if (truth) {
    return (
      <div className={`flex flex-col items-center ${big ? 'gap-8' : 'gap-4'}`}>
        <Headline big={big} size={big ? 'text-4xl' : 'text-xl'} className="max-w-6xl">{question}</Headline>
        <div className={`sr-bubble-big win sr-pop relative ${big ? 'max-w-5xl px-16' : 'small'}`}>
          <div className={`sr-hand text-center ${handSize(truth.text, big)}`}>{truth.text}</div>
        </div>
        <div className={`relative z-10 ${big ? '-mt-4' : '-mt-2'}`}><Stamp big={big} colour="#1fa463" delay={0.3}>{t('stamp_truth')}</Stamp></div>
        {d.points && <PointsBricks view={view} players={players} points={d.points} big={big} />}
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-center ${big ? 'gap-6' : 'gap-3'}`}>
      <Headline big={big} size={big ? 'text-5xl' : 'text-2xl'} className="max-w-6xl">{question}</Headline>
      <div className={`grid w-full ${big ? `${cols} gap-x-8 gap-y-10 px-6` : 'grid-cols-1 gap-5'}`}>
        {d.options.map((o, i) => {
          const v = result && o.truth !== null ? verdict(o, t) : null;
          return (
            <div key={o.id} className={`sr-bubble-big small sr-pop relative ${i % 2 ? 'tail-right' : ''} ${o.truth ? 'win' : ''}`} style={{ animationDelay: `${i * 0.12}s` }}>
              <div className={`sr-hand text-center ${big ? (d.options!.length > 6 ? 'text-2xl' : 'text-4xl') : 'text-xl'}`}>{o.hidden ? t('hidden') : o.text}</div>
              {v && <div className="absolute -right-4 -top-5"><Stamp big={false} colour={v.colour}>{v.text}</Stamp></div>}
              {result && o.authors && o.authors.length > 0 && !o.truth && !o.decoy && (
                <div className="mt-1 text-center text-sm font-extrabold opacity-70">{t('lie_by')} {o.authors.map(id => nameOf(view, id)).join(', ')}</div>
              )}
            </div>
          );
        })}
      </div>
      {view.phase === 'vote' && big && <PhoneHint text={t('hint_truth')} big={big} />}
      {result && d.points && <PointsBricks view={view} players={players} points={d.points} big={big} />}
    </div>
  );
}

// ── Who would most likely ───────────────────────────────────────────────────

function MostLikelyShow({ view, d, players, t, big }: StageProps & { d: MostLikelyView }) {
  const q = t('most_likely_q', { text: d.text });
  if (!d.counts) {
    return (
      <div className={`flex flex-col items-center ${big ? 'gap-10' : 'gap-4'}`}>
        <Question view={view} t={t} big={big} hint={view.phase === 'vote' ? t('hint_pick') : undefined}>{q}</Question>
      </div>
    );
  }
  const counts = d.counts;
  const voters = d.voters ?? {};
  // Everyone who got votes, most votes in the middle of the attention: left to right, most first
  const got = view.players.map(p => p.id).filter(id => (counts[id] ?? 0) > 0).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  const result = view.phase === 'result';
  // Fewest votes first, the winner's tower last (then only the names appear on the bricks)
  const wait = (i: number, k: number) => (result ? k * 0.05 : (got.length - 1 - i) * Math.min(0.5, 2.4 / got.length) + k * Math.min(0.15, 1.6 / (counts[got[i]] ?? 1)));
  return (
    <div className={`flex flex-col items-center ${big ? 'gap-6' : 'gap-3'}`}>
      <Headline big={big} size={big ? 'text-5xl' : 'text-2xl'} className="max-w-6xl">{q}</Headline>
      <div className={`flex items-end justify-center ${big ? 'gap-6' : 'flex-wrap gap-3'}`}>
        {got.map((id, i) => {
          const lead = d.leaders?.includes(id);
          const vs = voters[id] ?? [];
          return (
            <div key={id} className="flex min-w-0 flex-col items-center gap-2">
              {/* The votes stack up like a tower above the person */}
              <div className={(counts[id] ?? 0) > 5 ? `sr-tower ${big ? 'mb-2 gap-1' : 'mb-1 gap-0.5'}` : `flex flex-col-reverse items-center ${big ? 'mb-2 gap-1' : 'mb-1 gap-0.5'}`}>
                {vs.length > 0
                  ? vs.map((v, k) => <Brick key={v} view={view} players={players} id={v} big={big && got.length <= 6 && (counts[id] ?? 0) <= 5} delay={wait(i, k)} />)
                  : Array.from({ length: counts[id] ?? 0 }, (_, k) => <span key={k} className="sr-brick sr-drop h-8 w-24" style={{ background: '#fff', animationDelay: `${wait(i, k)}s` }} />)}
              </div>
              <div className={`relative ${result && lead ? 'sr-bounce' : ''}`}>
                <span className="block rounded-full ring-[6px] ring-[#1d1330]" style={{ background: '#fff' }}>
                  <Avatar name={nameOf(view, id)} avatar={players.find(p => p.id === id)?.avatar} size={big ? (got.length > 6 ? 70 : 110) : 48} />
                </span>
              </div>
              <span className={`sr-headline max-w-[12ch] truncate ${big ? 'text-3xl' : 'text-base'}`}>{result && lead ? '👑 ' : ''}{nameOf(view, id)}</span>
              <Burst big={false} dim={!lead} delay={wait(i, 0) + 0.4}>{counts[id]}</Burst>
            </div>
          );
        })}
      </div>
      {result && d.points && <PointsBricks view={view} players={players} points={d.points} big={big} />}
    </div>
  );
}

function PointsBricks({ view, players, points, big }: { view: SpruchView; players: PlayerInfo[]; points: Record<string, number>; big: boolean }) {
  const list = Object.entries(points).filter(([, n]) => n !== 0).sort((a, b) => b[1] - a[1]);
  if (!list.length) return null;
  return (
    <div className={`flex flex-wrap justify-center ${big ? 'gap-2' : 'gap-1'}`}>
      {list.map(([id, n], i) => (
        <Brick key={id} view={view} players={players} id={id} big={big && list.length <= 10} delay={0.4 + i * 0.08}
          extra={<span className="ml-1 rounded bg-white/90 px-1.5 text-[0.85em]"><Points n={n} /></span>} />
      ))}
    </div>
  );
}

// ── Dispatch ────────────────────────────────────────────────────────────────

export function ShowStage(props: { view: SpruchView; players: PlayerInfo[]; t: TFunction; now: number; big?: boolean }) {
  const { view, t } = props;
  const big = props.big ?? false;
  const p = { ...props, big };
  if (view.phase === 'roundIntro') return <Explainer view={view} t={t} big={big} />;
  if (view.phase === 'standings') return big ? <TvStandings {...p} /> : <PhoneStandings {...p} />;
  const d = view.data;
  if (!d) return <Headline big={big}>{t('get_ready')}</Headline>;
  const scene = d.kind === 'herd' ? <HerdShow {...p} d={d} />
    : d.kind === 'duel' ? <DuelShow {...p} d={d} />
      : d.kind === 'bluff' ? <BluffShow {...p} d={d} />
        : <MostLikelyShow {...p} d={d} />;
  // On the TV the scene stands in the middle of the stage, not at its top
  if (!big) return scene;
  // A 720p TV gets the same scene a bit smaller: Ronny and the clock need their room there too
  const zoom = Math.max(0.75, Math.min(1, window.innerHeight / 900));
  return <div className={`sr-scene ${['vote', 'whoWroteIt', 'input'].includes(view.phase) ? 'asking' : ''}`}><div style={{ zoom }}>{scene}</div></div>;
}
