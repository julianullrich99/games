import { useEffect } from 'react';
import { Countdown, Splash } from '@games/ui';
import { Answered, Results, Scores, fmt, useSecondsLeft, type Props } from './parts';

export default function Tv({ view, t, lang, serverTime, onCue, audio }: Props) {
  const left = useSecondsLeft(view.deadline, serverTime);
  const unit = view.question.unit[lang];

  useEffect(() => onCue((cue, delay) => {
    if (cue.kind === 'reveal') audio.effect('chime', delay);
    if (cue.kind === 'done') audio.effect('fanfare', delay);
  }), [onCue, audio]);

  if (view.phase === 'done') {
    return <Scores view={view} t={t} big />;
  }

  return (
    <div className="flex flex-1 flex-col gap-8">
      <div className="flex items-center justify-between text-2xl text-white/60">
        <span>{t('question_of', { n: view.round + 1, total: view.rounds })}</span>
        {view.phase === 'question'
          ? <Countdown deadline={view.deadline} totalMs={view.answerMs} serverTime={serverTime} big />
          : <span className="rounded-full bg-night-700 px-6 py-2 text-3xl">{t('next_in', { s: left })}</span>}
      </div>
      {view.phase === 'question' && <Splash id={view.round} text={t('question_of', { n: view.round + 1, total: view.rounds })} />}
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
