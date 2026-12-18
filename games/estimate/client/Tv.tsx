import { useEffect } from 'react';
import { Answered, Results, Scores, fmt, useSecondsLeft, type Props } from './parts';

/** Short chime on the TV when the answer is revealed */
function chime(delayMs: number) {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const start = ctx.currentTime + delayMs / 1000;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.25, start + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.12 + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + i * 0.12);
      osc.stop(start + i * 0.12 + 0.6);
    });
    setTimeout(() => void ctx.close(), delayMs + 1500);
  } catch { /* no audio */ }
}

export default function Tv({ view, t, lang, serverTime, onCue }: Props) {
  const left = useSecondsLeft(view.deadline, serverTime);
  const unit = view.question.unit[lang];

  useEffect(() => onCue((cue, delay) => {
    if (cue.kind === 'reveal') chime(delay);
  }), [onCue]);

  if (view.phase === 'done') {
    return <Scores view={view} t={t} big />;
  }

  return (
    <div className="flex flex-1 flex-col gap-8">
      <div className="flex items-center justify-between text-2xl text-white/60">
        <span>{t('question_of', { n: view.round + 1, total: view.rounds })}</span>
        <span className={`rounded-full px-6 py-2 font-mono text-4xl font-black ${view.phase === 'question' && left <= 5 ? 'bg-coral text-night-950' : 'bg-night-700 text-white'}`}>
          {view.phase === 'question' ? t('seconds_left', { s: left }) : t('next_in', { s: left })}
        </span>
      </div>
      <h2 className="text-6xl font-black leading-tight">{view.question.text[lang]}</h2>

      {view.phase === 'question' ? (
        <div>
          <p className="mb-4 text-3xl text-white/60">{t('answered', { n: view.answered.length, total: view.players.length })}</p>
          <Answered view={view} big />
        </div>
      ) : view.answer !== null && (
        <div className="grid grid-cols-[auto_1fr] items-start gap-10">
          <div className="card px-10 py-8 text-center">
            <div className="text-2xl text-white/60">{t('answer')}</div>
            <div className="text-7xl font-black text-accent tabular-nums">{fmt(view.answer, lang)}</div>
            <div className="text-3xl text-white/70">{unit}</div>
          </div>
          <Results view={view} t={t} lang={lang} big />
        </div>
      )}

      <div className="mt-auto"><Scores view={view} t={t} big /></div>
    </div>
  );
}
