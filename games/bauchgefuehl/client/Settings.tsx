import { useEffect, useRef, useState } from 'react';
import type { GameSettingsProps, GameSettingsSummaryProps } from '@games/shared';
import { LIMITS, PER_ROUND, ROUND_TYPES, SECONDS, TEMPOS, type BgConfig, type PackInfo, type RoundType } from '../shared/types';
import { Emo, TYPE_ICON } from './parts';

/** Minutes a match takes: the explanation once per type, then per question what players and Ronny need */
export function estimateMinutes(c: BgConfig): number {
  const s = SECONDS[c.tempo];
  // Seconds per question besides the clock (reveal, Ronny), and how much of the clock is used
  const show: Record<RoundType, number> = { scale: 22, who: 19, blitz: 9, rank: 26 };
  const act: Record<RoundType, number> = { scale: s.clue * 0.6 + s.scale * 0.8, who: s.who * 0.7, blitz: s.blitz * 0.8, rank: s.rank * 0.8 };
  const perType = c.types.map(t => (show[t] + act[t]) * PER_ROUND[t] + 15);
  const round = perType.reduce((a, b) => a + b, 0) / Math.max(1, perType.length);
  return Math.max(1, Math.round((45 + c.types.length * 24 + round * c.rounds) / 60));
}

export default function Settings({ config, onChange, readOnly, request, t }: GameSettingsProps<BgConfig>) {
  const [packs, setPacks] = useState<PackInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(request);
  requestRef.current = request;
  useEffect(() => { void requestRef.current<PackInfo[]>({ type: 'packs' }).then(res => { if (res.ok) setPacks(res.data); }); }, []);

  const save = async (patch: Partial<BgConfig>) => setError(await onChange({ ...config, ...patch }));
  const toggle = <X,>(list: X[], x: X): X[] => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);

  return (
    <div className="bg-phone bg-settings">
      {error && <div role="alert" className="bg-error">{error}</div>}
      <section>
        <h2>{t('settings_packs')}</h2>
        {(packs ?? []).map(p => {
          const on = config.packs.includes(p.id);
          return (
            <button key={p.id} type="button" aria-pressed={on} disabled={readOnly} className={`bg-choice ${on ? 'is-on' : ''}`} onClick={() => void save({ packs: toggle(config.packs, p.id) })}>
              <span className="bg-check"><Emo>{on ? '✔' : ' '}</Emo></span>
              <span><b>{p.name}</b><small>{p.description}</small><small>{t('pack_counts', { n: Object.values(p.counts).reduce((a, b) => a + b, 0) })}</small></span>
            </button>
          );
        })}
      </section>
      <section>
        <h2>{t('settings_rounds')}<small>{t('minutes', { n: estimateMinutes(config) })}</small></h2>
        <div className="bg-stepper">
          <button type="button" aria-label={t('rounds_less')} disabled={readOnly || config.rounds <= LIMITS.rounds.min} onClick={() => void save({ rounds: config.rounds - 1 })}>−</button>
          <b>{config.rounds}</b>
          <button type="button" aria-label={t('rounds_more')} disabled={readOnly || config.rounds >= LIMITS.rounds.max} onClick={() => void save({ rounds: config.rounds + 1 })}>+</button>
        </div>
      </section>
      <section>
        <h2>{t('settings_types')}</h2>
        {ROUND_TYPES.map(type => {
          const on = config.types.includes(type);
          return (
            <button key={type} type="button" aria-pressed={on} disabled={readOnly} className={`bg-choice ${on ? 'is-on' : ''}`} onClick={() => void save({ types: toggle(config.types, type) })}>
              <span className="bg-check"><Emo>{TYPE_ICON[type]}</Emo></span>
              <span><b>{t(`type_${type}`)}</b><small>{t(`hint_${type}`)}</small></span>
            </button>
          );
        })}
      </section>
      <section>
        <h2>{t('settings_tempo')}</h2>
        <div className="bg-segments">
          {TEMPOS.map(tempo => <button key={tempo} type="button" aria-pressed={config.tempo === tempo} disabled={readOnly} className={config.tempo === tempo ? 'is-on' : ''} onClick={() => void save({ tempo })}>{t(`tempo_${tempo}`)}</button>)}
        </div>
        <small className="bg-note">{t('tempo_desc', SECONDS[config.tempo])}</small>
        <button type="button" aria-pressed={config.narrator} disabled={readOnly} className={`bg-choice ${config.narrator ? 'is-on' : ''}`} onClick={() => void save({ narrator: !config.narrator })}>
          <span className="bg-check"><Emo>{config.narrator ? '✔' : ' '}</Emo></span><span><b>{t('settings_narrator')}</b></span>
        </button>
      </section>
    </div>
  );
}

export function SettingsSummary({ config, t }: GameSettingsSummaryProps<BgConfig>) {
  return <>{t('summary', { rounds: config.rounds, min: estimateMinutes(config) })}</>;
}
