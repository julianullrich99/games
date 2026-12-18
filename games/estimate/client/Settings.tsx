import { useEffect, useState } from 'react';
import type { GameSettingsProps, GameSettingsSummaryProps } from '@games/shared';
import { CONFIG_LIMITS, type EstimateConfig } from '../shared/types';

function Stepper({ label, hint, value, min, max, step, readOnly, onChange }: {
  label: string; hint?: string; value: number; min: number; max: number; step: number; readOnly: boolean; onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div>
        <div className="font-medium">{label}</div>
        {hint && <div className="text-sm text-white/50">{hint}</div>}
      </div>
      <div className="flex items-center gap-2">
        {!readOnly && <button className="btn-ghost btn-small w-10" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>}
        <span className="w-12 text-center text-xl font-bold tabular-nums">{value}</span>
        {!readOnly && <button className="btn-ghost btn-small w-10" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>}
      </div>
    </div>
  );
}

export default function Settings({ config, onChange, readOnly, request, t }: GameSettingsProps<EstimateConfig>) {
  const [pool, setPool] = useState<number | null>(null);
  useEffect(() => {
    void request<{ questions: number }>({ type: 'pool' }).then(res => { if (res.ok) setPool(res.data.questions); });
  }, [request]);
  const maxRounds = Math.min(CONFIG_LIMITS.rounds.max, pool ?? CONFIG_LIMITS.rounds.max);

  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h3 className="mb-1 font-bold">{t('settings_game')}</h3>
        <Stepper label={t('rounds')} hint={pool !== null ? t('pool_size', { n: pool }) : undefined}
          value={config.rounds} min={CONFIG_LIMITS.rounds.min} max={maxRounds} step={1} readOnly={readOnly}
          onChange={rounds => void onChange({ ...config, rounds })} />
      </section>
      <section className="card">
        <h3 className="mb-1 font-bold">{t('settings_time')}</h3>
        <Stepper label={t('answer_seconds')} value={config.answerSeconds} {...CONFIG_LIMITS.answerSeconds} step={5} readOnly={readOnly}
          onChange={answerSeconds => void onChange({ ...config, answerSeconds })} />
      </section>
    </div>
  );
}

export function SettingsSummary({ config, t }: GameSettingsSummaryProps<EstimateConfig>) {
  return <>{t('summary', { rounds: config.rounds, seconds: config.answerSeconds })}</>;
}
