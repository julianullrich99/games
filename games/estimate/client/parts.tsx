import { useEffect, useState } from 'react';
import type { GameUiProps, Lang } from '@games/shared';
import type { EstimateView } from '../shared/types';

export type Props = GameUiProps<EstimateView, import('../shared/types').EstimateAction>;

export function fmt(n: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 2 }).format(n);
}

/** "8.849" is 8849 in German and "1,5" is 1.5; in English the comma groups thousands */
export function parseNumber(raw: string, lang: Lang): number | null {
  let s = raw.replace(/[\s'’_]/g, '');
  s = lang === 'de' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Seconds until a server deadline, ticking */
export function useSecondsLeft(deadline: number, serverTime: () => number): number {
  const calc = () => Math.max(0, Math.ceil((deadline - serverTime()) / 1000));
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    setLeft(calc());
    const id = setInterval(() => setLeft(calc()), 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  return left;
}

export function nameOf(view: EstimateView, id: string): string {
  return view.players.find(p => p.id === id)?.name ?? '?';
}

export function Results({ view, t, lang, big = false }: { view: EstimateView; t: Props['t']; lang: Lang; big?: boolean }) {
  const unit = view.question.unit[lang];
  return (
    <ol className={`space-y-2 ${big ? 'text-3xl' : ''}`}>
      {view.results.map(r => (
        <li key={r.id} className={`flex items-center gap-3 rounded-xl px-4 py-2 ${r.points > 0 ? 'bg-mint/15' : 'bg-night-700'}`}>
          <span className="flex-1 font-semibold">{nameOf(view, r.id)}</span>
          <span className="tabular-nums text-white/80">
            {r.guess === null ? <em className="text-white/40">{t('no_guess')}</em> : `${fmt(r.guess, lang)} ${unit}`}
          </span>
          <span className={`w-36 text-right text-sm text-white/50 ${big ? 'text-xl' : ''}`}>
            {r.diff === 0 ? t('exact') : r.diff !== null ? t('off_by', { diff: fmt(r.diff, lang) }) : ''}
          </span>
          <span className={`w-12 text-right font-black ${r.points > 0 ? 'text-mint' : 'text-white/30'}`}>+{r.points}</span>
        </li>
      ))}
    </ol>
  );
}

export function Scores({ view, t, big = false }: { view: EstimateView; t: Props['t']; big?: boolean }) {
  const sorted = [...view.players].sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0));
  return (
    <div>
      <h3 className={`mb-2 font-bold text-white/60 ${big ? 'text-2xl' : 'text-sm'}`}>{t('scores')}</h3>
      <div className="flex flex-wrap gap-2">
        {sorted.map(p => (
          <span key={p.id} className={`rounded-lg bg-night-700 px-3 py-1 ${big ? 'text-2xl' : 'text-sm'}`}>
            {p.name} <b className="text-accent">{view.scores[p.id] ?? 0}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Answered({ view, big = false }: { view: EstimateView; big?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {view.players.map(p => {
        const done = view.answered.includes(p.id);
        return (
          <span key={p.id} className={`rounded-lg px-3 py-1 ${big ? 'text-3xl' : 'text-sm'} ${done ? 'bg-mint/20 text-mint' : 'bg-night-700 text-white/50'}`}>
            {done ? '✓ ' : ''}{p.name}
          </span>
        );
      })}
    </div>
  );
}
