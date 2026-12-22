import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameSettingsProps, GameSettingsSummaryProps } from '@games/shared';
import { ROUND_CHOICES, ROUND_TYPES, type PackInfo, type RoundType, type SwConfig } from '../shared/types';

/** Rough minutes per round with about eight players, explanations and ceremony extra */
const MINUTES: Record<RoundType, number> = { clueless: 4.5, lies: 3.5, expert: 3.5 };

export function estimateMinutes(c: SwConfig): number {
  const avg = c.types.reduce((n, t) => n + MINUTES[t], 0) / Math.max(1, c.types.length);
  return Math.round(2 + c.types.length * 0.7 + avg * c.rounds);
}

export default function Settings({ config, onChange, readOnly, request, t }: GameSettingsProps<SwConfig>) {
  const [packs, setPacks] = useState<PackInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const ask = useRef(request);
  ask.current = request;
  useEffect(() => { void ask.current<PackInfo[]>({ type: 'packs' }).then(r => { if (r.ok) setPacks(r.data); }); }, []);
  const save = async (patch: Partial<SwConfig>) => setError(await onChange({ ...config, ...patch }));
  const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);

  return (
    <div className="flex flex-col gap-4">
      {error && <div className="rounded-2xl bg-coral px-4 py-3 font-bold text-ink">{error}</div>}
      <section className="card flex flex-col gap-3">
        <h3 className="font-display text-xl">{t('packs')}</h3>
        {packs.map(p => (
          <Choice key={p.id} on={config.packs.includes(p.id)} disabled={readOnly} onClick={() => void save({ packs: toggle(config.packs, p.id) })}
            title={p.name}
            text={<>{p.description}<br />{t('pack_counts', { words: p.words, topics: p.topics, terms: p.terms })}</>} />
        ))}
      </section>
      <section className="card flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2"><h3 className="font-display text-xl">{t('rounds')}</h3><span className="text-sm font-bold text-ink/70">{t('duration', { n: estimateMinutes(config) })}</span></div>
        <div className="grid grid-cols-5 gap-2">
          {ROUND_CHOICES.map(n => (
            <button key={n} type="button" disabled={readOnly} aria-pressed={config.rounds === n} onClick={() => void save({ rounds: n })}
              className={`min-h-[3rem] rounded-xl font-display text-xl ${config.rounds === n ? 'bg-accent text-ink' : 'bg-night-700 text-ink'}`}>{n}</button>
          ))}
        </div>
        <span className="text-sm text-ink/70">{t('rounds_hint')}</span>
      </section>
      <section className="card flex flex-col gap-3">
        <h3 className="font-display text-xl">{t('types')}</h3>
        {ROUND_TYPES.map(type => (
          <Choice key={type} on={config.types.includes(type)} disabled={readOnly} onClick={() => void save({ types: toggle(config.types, type) })} title={t(`round_${type}`)} text={t(`type_${type}_desc`)} />
        ))}
      </section>
      <section className="card flex flex-col gap-3">
        <h3 className="font-display text-xl">{t('screen_mode')}</h3>
        {(['screen', 'phones'] as const).map(m => (
          <Choice key={m} on={config.screenMode === m} disabled={readOnly} onClick={() => void save({ screenMode: m })} title={t(`screen_${m}`)} text={t(`screen_${m}_desc`)} />
        ))}
        <Choice on={config.narrator} disabled={readOnly} onClick={() => void save({ narrator: !config.narrator })} title={t('narrator')} />
      </section>
    </div>
  );
}

function Choice({ on, disabled, onClick, title, text }: { on: boolean; disabled?: boolean; onClick: () => void; title: ReactNode; text?: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick}
      className={`flex items-start gap-3 rounded-2xl p-3 text-left text-ink disabled:cursor-default ${on ? 'bg-accent/30 ring-2 ring-inset ring-accent-dark' : 'bg-night-700'}`}>
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sm font-black ${on ? 'bg-accent' : 'bg-white'}`}>{on ? '✓' : ''}</span>
      <span className="min-w-0"><span className="block font-bold">{title}</span>{text && <span className="block text-sm text-ink/70">{text}</span>}</span>
    </button>
  );
}

export function SettingsSummary({ config, t }: GameSettingsSummaryProps<SwConfig>) {
  return <>{t('summary', { rounds: config.rounds, packs: config.packs.length, min: estimateMinutes(config) })}</>;
}
