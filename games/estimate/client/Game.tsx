import { useEffect, useState, type FormEvent } from 'react';
import { Answered, Results, Scores, fmt, parseNumber, useSecondsLeft, type Props } from './parts';

export default function Game({ view, me, send, t, lang, serverTime, onCue }: Props) {
  const left = useSecondsLeft(view.deadline, serverTime);
  const [input, setInput] = useState('');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = view.question.unit[lang];

  useEffect(() => {
    setInput('');
    setEditing(false);
    setError(null);
  }, [view.round, me]);

  useEffect(() => onCue(cue => {
    if (cue.kind === 'question') navigator.vibrate?.(60);
  }), [onCue]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = parseNumber(input, lang);
    if (value === null) return setError(t('invalid_number'));
    const err = await send({ type: 'guess', value });
    setError(err);
    if (!err) setEditing(false);
  };

  if (view.phase === 'done') {
    return <div className="card"><p className="mb-3 text-center text-2xl font-bold">{t('game_over')}</p><Scores view={view} t={t} /></div>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-sm text-white/60">
        <span>{t('question_of', { n: view.round + 1, total: view.rounds })}</span>
        {view.phase === 'question' && (
          <span className={`rounded-full px-3 py-1 font-mono font-bold ${left <= 5 ? 'bg-coral text-night-950' : 'bg-night-700 text-white'}`}>
            {t('seconds_left', { s: left })}
          </span>
        )}
      </div>

      <h2 className="text-2xl font-bold leading-snug">{view.question.text[lang]}</h2>

      {view.phase === 'question' && (
        <>
          {me && (view.myGuess === null || editing) ? (
            <form className="card" onSubmit={e => void submit(e)}>
              <label className="label">{t('your_guess')}</label>
              <div className="flex items-center gap-2">
                <input
                  className="input text-2xl font-bold tabular-nums"
                  inputMode="decimal"
                  autoFocus
                  value={input}
                  onChange={e => setInput(e.target.value)}
                />
                {unit && <span className="shrink-0 text-lg text-white/60">{unit}</span>}
              </div>
              {error && <p className="mt-2 text-coral">{error}</p>}
              <button className="btn-primary mt-3 w-full" disabled={!input.trim()}>{t('submit')}</button>
            </form>
          ) : me ? (
            <div className="card text-center">
              <div className="text-sm text-white/60">{t('your_guess')}</div>
              <div className="my-1 text-4xl font-black tabular-nums">{fmt(view.myGuess!, lang)} {unit}</div>
              <p className="text-white/60">{t('waiting_for_others')}</p>
              <button className="btn-ghost btn-small mt-2" onClick={() => { setInput(String(view.myGuess)); setEditing(true); }}>{t('change')}</button>
            </div>
          ) : null}
          <div>
            <p className="mb-2 text-sm text-white/60">{t('answered', { n: view.answered.length, total: view.players.length })}</p>
            <Answered view={view} />
          </div>
        </>
      )}

      {view.phase === 'reveal' && view.answer !== null && (
        <>
          <div className="card text-center">
            <div className="text-sm text-white/60">{t('answer')}</div>
            <div className="text-4xl font-black text-accent tabular-nums">{fmt(view.answer, lang)} {unit}</div>
          </div>
          <Results view={view} t={t} lang={lang} />
          {me && (
            <button className="btn-ghost w-full" onClick={() => void send({ type: 'next' })}>
              {t('next')} · {t('next_in', { s: left })}
            </button>
          )}
        </>
      )}

      <Scores view={view} t={t} />
    </div>
  );
}
