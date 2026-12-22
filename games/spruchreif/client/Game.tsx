import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MAX_LEN, type BluffView, type DuelView, type SpruchAction } from '../shared/types';
import {
  DoneChips,
  EndScreen,
  GapText,
  Scoreboard,
  Timer,
  Who,
  lastPoints,
  useNow,
  type Props,
} from './parts';
import type { ShowSound } from './sound';
import { ShowStage, useShowBody } from './show';
import { LateProvider, useLateStart } from './sync';
import { useShowAudio } from './useShowAudio';

type Send = (action: SpruchAction) => Promise<string | null>;

export default function Game(props: Props) {
  const { view, players, t, serverTime, me } = props;
  const sound = useShowAudio(props, 'phone');
  const now = useNow(serverTime);
  const [error, setError] = useState<string | null>(null);
  const phones = view.screenMode === 'phones';
  useShowBody(view);
  const root = useRef<HTMLDivElement>(null);
  const late = useLateStart(view, serverTime, root);
  const show = (scene: ReactNode, className = '') => (
    <LateProvider value={late}><div ref={root} className={`sr sr-phone sr-on-dark flex flex-col gap-4 ${className}`}>{scene}</div></LateProvider>
  );

  // A fresh phase: old errors are gone
  useEffect(() => setError(null), [view.round, view.step, view.phase]);

  const send: Send = async action => {
    const err = await props.send(action);
    setError(err);
    if (!err) {
      if (action.type === 'submit_answer') { sound.ui('submit'); navigator.vibrate?.(15); }
      if (action.type === 'submit_vote') { sound.ui('vote'); navigator.vibrate?.(15); }
      if (action.type === 'toggle_laugh') sound.ui('laugh');
    }
    return err;
  };

  if (view.phase === 'over') {
    return show(
      <>
        <EndScreen view={view} players={players} t={t} />
        <Extras {...props} send={send} sound={sound} />
      </>,
    );
  }

  const action = <ActionPanel {...props} send={send} error={error} />;
  const hasAction = me !== null && view.expected.includes(me);
  const showAction = hasAction || view.phase === 'input';
  // Phones mode: while this player answers or votes, the panel already shows the question
  const actionCoversStage = showAction && me !== null && view.players.some(p => p.id === me) && ['input', 'vote', 'whoWroteIt'].includes(view.phase);

  return show(
    <>
      <Timer view={view} now={now} t={t} />

      {view.paused && (
        <div className="sr-card px-4 py-3 text-sm" style={{ background: '#ffe1dc' }}>
          {view.paused.reason === 'players' ? t('paused_players') : t('paused')}
        </div>
      )}

      {showAction ? action : null}

      {/* Everything the TV shows is on the phone too (smaller), unless the phone is busy asking for input */}
      {actionCoversStage ? null : <ShowStage view={view} players={players} t={t} now={now} />}

      {['input', 'vote', 'whoWroteIt'].includes(view.phase) && <DoneChips view={view} players={players} t={t} />}
      {/* Between questions; a round ends with the standings (or the finale) */}
      {view.phase !== 'standings' && !lastOfRound(view) && (view.phase === 'authors' || (phones && view.phase === 'result')) && (
        <Scoreboard view={view} players={players} t={t} delta={lastPoints(view)} />
      )}

      <Extras {...props} send={send} sound={sound} />
    </>,
    'pb-8',
  );
}

/** Nothing comes after this phase in this round */
function lastOfRound(view: Props['view']): boolean {
  return view.step >= view.steps - 1 && (view.phase === 'authors' || (view.phase === 'result' && view.rounds[view.round]?.type !== 'duel'));
}

/** Everything rarely needed, folded away: sound levels, and the host's controls */
function Extras(props: Props & { send: Send; sound: ShowSound }) {
  const { view, t, admin, me, sound } = props;
  const [open, setOpen] = useState(false);
  // Only the phone that plays the show (no TV) has a narrator level; everything else is the host's
  const voice = view.screenMode === 'phones' && !!me && view.musicBy === me;
  const host = admin && view.phase !== 'over';
  if (!voice && !host) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-3">
      <button type="button" className="sr-chip px-4 py-2 text-sm" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        ⚙ {host ? t('host') : t('sound_settings')} {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="flex w-full flex-col gap-3">
          {voice && <div className="sr-card flex flex-col gap-1 p-3"><SoundRow sound={sound} t={t} /></div>}
          {host && <HostPanel {...props} />}
        </div>
      )}
    </div>
  );
}

// ── What this player does now ───────────────────────────────────────────────

function ActionPanel(props: Props & { send: Send; error: string | null }) {
  const { view, t, me, send, error } = props;
  const d = view.data;
  if (!me || !d) return null;
  const isPlayer = view.players.some(p => p.id === me);
  if (!isPlayer) return null;

  if (view.phase === 'input' && (d.kind === 'herd' || d.kind === 'bluff')) {
    const bluff = d.kind === 'bluff';
    return (
      <TextForm
        key={d.promptId}
        title={bluff ? t('bluff_write') : t('your_answer')}
        prompt={bluff ? <GapText text={d.text} /> : d.text}
        placeholder={bluff ? t('bluff_placeholder') : t('herd_placeholder')}
        max={bluff ? MAX_LEN.bluff : MAX_LEN.herd}
        saved={bluff ? (d as BluffView).myLie : d.kind === 'herd' ? d.myAnswer : null}
        error={error}
        t={t}
        onSend={text => send({ type: 'submit_answer', promptId: d.promptId, text })}
      />
    );
  }
  if (view.phase === 'input' && d.kind === 'duel') return <DuelInput d={d} {...props} />;
  if (view.phase === 'vote' && d.kind === 'duel') return <DuelVote d={d} {...props} />;
  if (view.phase === 'whoWroteIt' && d.kind === 'duel' && d.who) {
    const who = d.who;
    if (who.mine) return <Info text={t('who_yours')} />;
    return (
      <div className="sr-card flex flex-col gap-3 p-4">
        <span className="sr-display text-xl sr-mustard">{t('who_title')}</span>
        <span className="text-lg font-bold">„{who.answer}“</span>
        <span className="text-sm sr-muted">{who.text}</span>
        <PlayerGrid {...props} exclude={[me]} chosen={who.myGuess} onPick={id => void send({ type: 'submit_vote', promptId: who.promptId, optionId: id })} />
        {error && <ErrorLine text={error} />}
      </div>
    );
  }
  if ((view.phase === 'vote' || view.phase === 'reveal') && d.kind === 'bluff' && d.options) return <BluffVote d={d} {...props} />;
  if (view.phase === 'vote' && d.kind === 'mostLikely') {
    return (
      <div className="sr-card flex flex-col gap-3 p-4">
        <span className="sr-display text-xl leading-snug">{t('most_likely_q', { text: d.text })}</span>
        <span className="text-sm sr-muted">{t('ml_pick')}</span>
        <PlayerGrid {...props} exclude={[]} chosen={d.myVote} onPick={id => void send({ type: 'submit_vote', promptId: d.promptId, optionId: id })} />
        {error && <ErrorLine text={error} />}
      </div>
    );
  }
  return null;
}

function Info({ text }: { text: string }) {
  return <div className="sr-card px-4 py-4 text-center sr-muted">{text}</div>;
}

function ErrorLine({ text }: { text: string }) {
  return <div className="rounded-xl px-3 py-2 text-sm" style={{ background: 'rgba(239,91,76,0.18)', color: '#c0392b' }}>{text}</div>;
}

function TextForm({ title, prompt, placeholder, max, saved, error, t, onSend }: {
  title: string; prompt: React.ReactNode; placeholder: string; max: number; saved: string | null; error: string | null;
  t: Props['t']; onSend: (text: string) => Promise<string | null>;
}) {
  const [text, setText] = useState(saved ?? '');
  const [editing, setEditing] = useState(saved === null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const err = await onSend(text);
    setBusy(false);
    if (!err) setEditing(false);
  };
  return (
    <div className="sr-card flex flex-col gap-3 p-4">
      <span className="text-sm font-semibold sr-orange">{title}</span>
      <span className="sr-display text-2xl leading-snug">{prompt}</span>
      {editing ? (
        <form className="flex flex-col gap-2" onSubmit={e => void submit(e)}>
          <input className="sr-input" value={text} maxLength={max} placeholder={placeholder} autoFocus autoComplete="off" enterKeyHint="send"
            onChange={e => setText(e.target.value)} />
          <div className="flex items-center justify-between text-xs sr-muted"><span />{text.length}/{max}</div>
          {error && <ErrorLine text={error} />}
          <button className="sr-btn sr-btn-primary" disabled={!text.trim() || busy}>{t('send')}</button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 flex-1"><span className="text-xs sr-teal">{t('sent')} ✓</span><span className="block truncate text-lg font-bold">{saved}</span></span>
          <button type="button" className="sr-btn sr-btn-secondary sr-btn-small" onClick={() => { setText(saved ?? ''); setEditing(true); }}>{t('change')}</button>
        </div>
      )}
      {!editing && <span className="text-center text-sm font-bold sr-muted">{t('sent_wait')}</span>}
    </div>
  );
}

function DuelInput({ d, t, send, error }: Props & { d: DuelView; send: Send; error: string | null }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (d.mine.length === 0) return null;
  const open = d.mine.find(m => m.answer === null && m.duelId !== editing);
  const current = d.mine.find(m => m.duelId === editing) ?? open;
  const n = current ? d.mine.indexOf(current) + 1 : d.mine.length;
  if (current) {
    return (
      <TextForm
        key={current.duelId}
        title={`${t('duel_write')} · ${t('duel_progress', { n, total: d.mine.length })}`}
        prompt={current.text}
        placeholder={t('your_answer')}
        max={MAX_LEN.duel}
        saved={editing ? null : current.answer}
        error={error}
        t={t}
        onSend={async text => {
          const err = await send({ type: 'submit_answer', promptId: current.duelId, text });
          if (!err) setEditing(null);
          return err;
        }}
      />
    );
  }
  return (
    <div className="sr-card flex flex-col gap-3 p-4">
      <span className="font-semibold sr-teal">{t('duel_all_done')}</span>
      {d.mine.map(m => (
        <div key={m.duelId} className="sr-card-2 flex items-center gap-3 px-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block text-xs sr-muted">{m.text}</span>
            <span className="block truncate font-semibold">{m.answer}</span>
          </span>
          <button type="button" className="sr-btn sr-btn-secondary sr-btn-small" onClick={() => setEditing(m.duelId)}>{t('change')}</button>
        </div>
      ))}
    </div>
  );
}

function DuelVote({ d, t, send, error }: Props & { d: DuelView; send: Send; error: string | null }) {
  const c = d.current;
  if (!c) return null;
  if (c.mySide) return <Info text={t('duel_your_duel')} />;
  return (
    <div className="sr-card flex flex-col gap-3 p-4">
      <span className="text-sm font-semibold sr-orange">{t('duel_vote')}</span>
      <span className="sr-display text-xl leading-snug">{c.text}</span>
      {(['a', 'b'] as const).map(side => {
        const a = c[side];
        return (
          <button key={side} type="button" className={`sr-option w-full ${c.myVote === side ? 'chosen' : ''}`} disabled={!a.text}
            onClick={() => void send({ type: 'submit_vote', promptId: c.duelId, optionId: side })}>
            <span className="sr-display mr-2 sr-orange">{side.toUpperCase()}</span>
            {a.hidden ? t('hidden') : a.text ?? t('no_answer')}
          </button>
        );
      })}
      {error && <ErrorLine text={error} />}
    </div>
  );
}

function BluffVote({ d, view, t, send, error }: Props & { d: BluffView; send: Send; error: string | null }) {
  const voting = view.phase === 'vote';
  return (
    <div className="sr-card flex flex-col gap-3 p-4">
      <span className="text-sm font-semibold sr-orange">{t('bluff_pick')}</span>
      <span className="sr-display text-xl leading-snug"><GapText text={d.text} fill={d.truth} /></span>
      {d.options!.map(o => {
        const laughed = d.myLaughs.includes(o.id);
        return (
          <div key={o.id} className="flex items-stretch gap-2">
            <button type="button" className={`sr-option flex-1 ${d.myVote === o.id ? 'chosen' : ''}`} disabled={o.mine || !voting}
              onClick={() => void send({ type: 'submit_vote', promptId: d.promptId, optionId: o.id })}>
              {o.hidden ? t('hidden') : o.text}
              {o.mine && <span className="mt-1 block text-xs sr-muted">{t('bluff_your_lie')}</span>}
            </button>
            {!o.mine && (
              <button type="button" aria-pressed={laughed} aria-label="😂" className="sr-option flex w-14 shrink-0 items-center justify-center text-2xl"
                style={{ padding: 0, background: laughed ? 'rgba(246,196,69,0.25)' : undefined, filter: laughed ? 'none' : 'grayscale(0.8)' }}
                onClick={() => void send({ type: 'toggle_laugh', promptId: d.promptId, optionId: o.id })}>😂</button>
            )}
          </div>
        );
      })}
      <span className="text-xs sr-muted">{t('bluff_laugh_hint')}</span>
      {error && <ErrorLine text={error} />}
    </div>
  );
}

function PlayerGrid({ view, players, exclude, chosen, onPick }: Props & { exclude: string[]; chosen: string | null; onPick: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {view.players.filter(p => !exclude.includes(p.id)).map(p => (
        <button key={p.id} type="button" className={`sr-option flex w-full items-center ${chosen === p.id ? 'chosen' : ''}`} onClick={() => onPick(p.id)}>
          <Who view={view} players={players} id={p.id} size={28} me={p.id === view.me} />
        </button>
      ))}
    </div>
  );
}

// ── Host ────────────────────────────────────────────────────────────────────

function HostPanel({ view, t, send, players }: Props & { send: Send }) {
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => setSelected([]), [view.round, view.step, view.phase]);
  const d = view.data;
  const herdReveal = d?.kind === 'herd' && view.phase === 'reveal' && d.groups;
  const toggle = (id: string) => setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  const hide = (promptId: string, answerId: string) => void send({ type: 'host_hide_answer', promptId, answerId });

  return (
    <div className="sr-card flex flex-col gap-3 p-4" style={{ boxShadow: 'inset 0 0 0 2px var(--line)' }}>
      <span className="text-xs font-bold uppercase tracking-wider sr-muted">{t('host')}</span>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className="sr-btn sr-btn-primary sr-btn-small" onClick={() => void send({ type: 'host_next' })}>{t('host_next')}</button>
        <button type="button" className="sr-btn sr-btn-secondary sr-btn-small" disabled={view.deadline === null && !view.paused?.remaining}
          onClick={() => void send({ type: 'host_extend', seconds: 30 })}>{t('host_extend')}</button>
        {view.paused
          ? <button type="button" className="sr-btn sr-btn-secondary sr-btn-small" onClick={() => void send({ type: 'host_resume' })}>{t('host_resume')}</button>
          : <button type="button" className="sr-btn sr-btn-secondary sr-btn-small" onClick={() => void send({ type: 'host_pause' })}>{t('host_pause')}</button>}
      </div>

      {view.notice && <span className="text-xs sr-mustard">{t(`notice_${view.notice}`)}</span>}

      {herdReveal && d.kind === 'herd' && (
        <div className="flex flex-col gap-2">
          <span className="text-xs sr-muted">{t('herd_merge_hint')}</span>
          {d.groups!.map(g => (
            <div key={g.id} className="flex items-center gap-2">
              <button type="button" className={`sr-option flex-1 py-2 text-base ${selected.includes(g.id) ? 'chosen' : ''}`} style={{ minHeight: 44 }} onClick={() => toggle(g.id)}>
                {g.label} <span className="sr-muted">· {g.count}×</span>
              </button>
              <button type="button" className="sr-btn sr-btn-secondary sr-btn-small" onClick={() => hide(d.promptId, g.id)}>{t('hide')}</button>
            </div>
          ))}
          <button type="button" className="sr-btn sr-btn-secondary sr-btn-small" disabled={selected.length < 2}
            onClick={() => void send({ type: 'host_merge_groups', promptId: d.promptId, groupIds: selected }).then(err => { if (!err) setSelected([]); })}>
            {t('herd_merge')}
          </button>
        </div>
      )}

      {d?.kind === 'duel' && d.current && (view.phase === 'vote' || view.phase === 'result') && (
        <div className="flex flex-wrap gap-2">
          {(['a', 'b'] as const).filter(side => d.current![side].text && !d.current![side].hidden).map(side => (
            <button key={side} type="button" className="sr-btn sr-btn-secondary sr-btn-small" onClick={() => hide(d.current!.duelId, `${d.current!.duelId}:${side}`)}>
              {t('hide')} {side.toUpperCase()}
            </button>
          ))}
        </div>
      )}

      {d?.kind === 'bluff' && d.options && (view.phase === 'vote' || view.phase === 'reveal') && (
        <div className="flex flex-wrap gap-2">
          {d.options.filter(o => !o.hidden && o.truth !== true).map(o => (
            <button key={o.id} type="button" className="sr-btn sr-btn-secondary sr-btn-small" onClick={() => hide(d.promptId, o.id)}>
              {t('hide')}: {o.text.slice(0, 18)}
            </button>
          ))}
        </div>
      )}

      {view.screenMode === 'phones' && (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="sr-muted">{t('music_device')}</span>
          <select className="sr-input" style={{ width: 'auto', padding: '8px 12px', fontSize: 15 }} value={view.musicBy ?? ''}
            onChange={e => void send({ type: 'host_music', player: e.target.value })}>
            {view.players.map(p => <option key={p.id} value={p.id}>{p.name}{players.find(x => x.id === p.id)?.online === false ? ' (offline)' : ''}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

function SoundRow({ sound, t }: { sound: ShowSound; t: Props['t'] }) {
  const [vv, setVv] = useState(sound.voiceLevel());
  return (
    <label className="flex items-center gap-3 px-1 text-sm sr-muted">
      <span className="w-16">{t('voice_volume')}</span>
      <input type="range" min={0} max={1} step={0.05} value={vv} className="flex-1 accent-[#ff8a7a]"
        onChange={e => { const n = Number(e.target.value); setVv(n); sound.setVoiceLevel(n); }} />
    </label>
  );
}
