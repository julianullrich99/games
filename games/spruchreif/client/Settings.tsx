import { useEffect, useRef, useState } from 'react';
import type { GameSettingsProps, GameSettingsSummaryProps } from '@games/shared';
import { LIMITS, ROUND_TYPES, TIMER_SCALES, type PackInfo, type RoundConfig, type RoundType, type SpruchConfig } from '../shared/types';
import './theme.css';

/** Rough minutes per prompt (duel: per pass) at normal pace */
const MINUTES: Record<RoundType, number> = { herd: 1.3, duel: 8, bluff: 2.7, mostLikely: 1.25 };

export function estimateMinutes(config: SpruchConfig): number {
  const m = config.rounds.reduce((sum, r) => sum + MINUTES[r.type] * r.prompts, 0);
  return Math.max(1, Math.round(m * (0.4 + 0.6 * config.timerScale)));
}

const fmtMult = (m: number) => `×${String(m).replace('.', ',')}`;

export default function Settings({ config, onChange, readOnly, request, t }: GameSettingsProps<SpruchConfig>) {
  const [packs, setPacks] = useState<PackInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(request);
  requestRef.current = request;

  useEffect(() => {
    void requestRef.current<PackInfo[]>({ type: 'packs' }).then(res => { if (res.ok) setPacks(res.data); });
  }, []);

  const save = async (next: SpruchConfig) => setError(await onChange(next));
  const setRounds = (rounds: RoundConfig[]) => void save({ ...config, rounds });
  const section = 'sr-card flex flex-col gap-3 p-4';
  const choice = (on: boolean) => ({ background: on ? 'rgba(255,122,47,0.16)' : 'var(--surface-2)', boxShadow: on ? 'inset 0 0 0 2px var(--orange)' : undefined });

  const togglePack = (p: PackInfo) => {
    const on = config.packs.includes(p.id);
    const next = on ? config.packs.filter(id => id !== p.id) : [...config.packs, p.id];
    void save({ ...config, packs: next });
  };

  return (
    <div className="sr flex flex-col gap-4">
      {error && <div className="rounded-xl px-4 py-3 text-sm" style={{ background: 'rgba(239,91,76,0.18)', color: '#c0392b' }}>{error}</div>}

      <section className={section}>
        <h3 className="sr-display text-xl">{t('packs')}</h3>
        <div className="flex flex-col gap-2">
          {(packs ?? []).map(p => {
            const on = config.packs.includes(p.id);
            const locked = p.ageRating >= 18 && !config.adult;
            return (
              <button key={p.id} type="button" disabled={readOnly || (locked && !on)} aria-pressed={on}
                className="flex items-start gap-3 rounded-2xl p-3 text-left disabled:cursor-default" style={{ ...choice(on), opacity: locked && !on ? 0.5 : 1 }}
                onClick={() => togglePack(p)}>
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sm font-bold" style={{ background: on ? 'var(--orange)' : 'var(--line)', color: '#3b2b4f' }}>{on ? '✓' : ''}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {p.name}
                    <span className="sr-chip" style={p.ageRating >= 18 ? { background: 'var(--red)', color: '#fff' } : undefined}>{p.ageRating >= 18 ? '🔞' : t('pack_age', { n: p.ageRating })}</span>
                  </span>
                  <span className="block text-sm sr-muted">{p.description}</span>
                  <span className="block text-xs sr-muted">{t('pack_prompts', { n: Object.values(p.counts).reduce((a, b) => a + b, 0) })}</span>
                </span>
              </button>
            );
          })}
        </div>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-[#ff7a2f]" checked={config.adult} disabled={readOnly}
            onChange={e => {
              const adult = e.target.checked;
              const keep = adult ? config.packs : config.packs.filter(id => (packs?.find(p => p.id === id)?.ageRating ?? 0) < 18);
              void save({ ...config, adult, packs: keep.length ? keep : ['standard'] });
            }} />
          <span>{t('adult_confirm')}</span>
        </label>
        {!config.adult && <span className="text-xs sr-muted">{t('adult_hint')}</span>}
      </section>

      <section className={section}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="sr-display text-xl">{t('show')}</h3>
          <span className="text-sm sr-muted">{t('duration', { n: estimateMinutes(config) })}</span>
        </div>
        <ol className="flex flex-col gap-2">
          {config.rounds.map((r, i) => {
            const lim = r.type === 'duel' ? LIMITS.duelPasses : LIMITS.prompts;
            const update = (patch: Partial<RoundConfig>) => setRounds(config.rounds.map((x, k) => (k === i ? { ...x, ...patch } : x)));
            const move = (dir: -1 | 1) => {
              const next = [...config.rounds];
              [next[i], next[i + dir]] = [next[i + dir], next[i]];
              setRounds(next);
            };
            return (
              <li key={i} className="sr-card-2 flex flex-col gap-2 p-3">
                <div className="flex items-center gap-2">
                  <span className="sr-display w-6 text-lg sr-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 font-semibold">{t(`round_${r.type}`)}</span>
                  {!readOnly && (
                    <span className="flex gap-1">
                      <IconButton label={t('move_up')} disabled={i === 0} onClick={() => move(-1)}>▲</IconButton>
                      <IconButton label={t('move_down')} disabled={i === config.rounds.length - 1} onClick={() => move(1)}>▼</IconButton>
                      <IconButton label={t('remove')} disabled={config.rounds.length <= 1} onClick={() => setRounds(config.rounds.filter((_, k) => k !== i))}>✕</IconButton>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 pl-8 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="sr-muted">{r.type === 'duel' ? t('passes') : t('prompts')}</span>
                    {!readOnly && <IconButton label="−" disabled={r.prompts <= lim.min} onClick={() => update({ prompts: r.prompts - 1 })}>−</IconButton>}
                    <span className="sr-display w-5 text-center text-lg">{r.prompts}</span>
                    {!readOnly && <IconButton label="+" disabled={r.prompts >= lim.max} onClick={() => update({ prompts: r.prompts + 1 })}>+</IconButton>}
                  </span>
                  <span className="flex gap-1">
                    {LIMITS.multipliers.map(m => (
                      <button key={m} type="button" disabled={readOnly} className="sr-chip" style={{ ...choice(r.multiplier === m), minHeight: 32 }}
                        onClick={() => update({ multiplier: m })}>{fmtMult(m)}</button>
                    ))}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        {!readOnly && config.rounds.length < LIMITS.rounds.max && (
          <div className="flex flex-wrap gap-2">
            <span className="w-full text-sm sr-muted">{t('add_round')}</span>
            {ROUND_TYPES.map(type => (
              <button key={type} type="button" className="sr-btn sr-btn-secondary sr-btn-small"
                onClick={() => setRounds([...config.rounds, { type, prompts: type === 'duel' ? 1 : 3, multiplier: type === 'mostLikely' ? 2 : 1 }])}>
                + {t(`round_${type}`)}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className={section}>
        <h3 className="sr-display text-xl">{t('screen_mode')}</h3>
        <div className="grid grid-cols-2 gap-2">
          {(['screen', 'phones'] as const).map(mode => (
            <button key={mode} type="button" disabled={readOnly} aria-pressed={config.screenMode === mode}
              className="flex flex-col gap-1 rounded-2xl p-3 text-left disabled:cursor-default" style={choice(config.screenMode === mode)}
              onClick={() => void save({ ...config, screenMode: mode })}>
              <span className="font-semibold">{t(`screen_${mode}`)}</span>
              <span className="text-xs leading-snug sr-muted">{t(`screen_${mode}_desc`)}</span>
            </button>
          ))}
        </div>
        <h3 className="sr-display text-xl">{t('tempo')}</h3>
        <div className="flex gap-2">
          {TIMER_SCALES.map(s => (
            <button key={s} type="button" disabled={readOnly} className="sr-chip flex-1 justify-center" style={{ ...choice(config.timerScale === s), minHeight: 40 }}
              onClick={() => void save({ ...config, timerScale: s })}>{t(`tempo_${s}`)}</button>
          ))}
        </div>
      </section>

      <section className={section}>
        <h3 className="sr-display text-xl">{t('options')}</h3>
        {([['narrator', 'opt_narrator'], ['duelWhoWroteIt', 'opt_who'], ['herdOddOneOut', 'opt_odd']] as const).map(([key, label]) => (
          <label key={key} className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-[#ff7a2f]" checked={config[key]} disabled={readOnly}
              onChange={e => void save({ ...config, [key]: e.target.checked })} />
            <span>{t(label)}</span>
          </label>
        ))}
      </section>
    </div>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-sm disabled:opacity-30" style={{ background: 'var(--surface)' }}>
      {children}
    </button>
  );
}

export function SettingsSummary({ config, t }: GameSettingsSummaryProps<SpruchConfig>) {
  const adult = config.adult && config.packs.includes('nsfw') ? ' · 🔞' : '';
  return <>{t('summary', { rounds: config.rounds.length, packs: config.packs.length, min: estimateMinutes(config) })}{adult}</>;
}
