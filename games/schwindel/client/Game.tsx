import { useLateSync } from '@games/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ACTIVE_PHASES, MAX_STATEMENT, NO_IDEA, POINTS, FINALE_FACTOR, STATEMENTS, type CluelessView, type ExpertView, type LiesView, type SwAction } from '../shared/types';
import { Face, Polaroid, Shower, Stamp, art, clockOf, fitName, isIn, listNames, nameOf, rank, stepOf, typeOf, useNoirBody, useNow, type Props } from './parts';
import type { NoirSound } from './sound';
import { useAudio } from './useAudio';

/*
 * The phone: a secret file. One clear thing to do at a time, big targets; while waiting it says
 * who is still missing. Without a TV ("phones" mode) it also shows what the TV would.
 * Nothing on an open screen gives a secret away: words sit under a cover (hold to show), and the
 * clueless player's screens look like everybody else's.
 */

type Send = (action: SwAction) => Promise<string | null>;
type P = Props & { send: Send; sound: NoirSound };

export default function Game(props: Props) {
  const { view, t, me } = props;
  const sound = useAudio(props, 'phone');
  const [error, setError] = useState<string | null>(null);
  useNoirBody();
  const root = useRef<HTMLDivElement>(null);
  useLateSync(root, view.phaseAt, props.serverTime);
  useEffect(() => setError(null), [view.round, view.phase, view.beat]);

  const mine = isIn(view, me) && view.expected.includes(me);
  const open = mine && !view.done.includes(me!);

  // Something to do: a buzz, and a bell when the whole room waits for me
  const alone = view.phase === 'speak' || view.phase === 'talk';
  const call = open ? `${view.round}:${view.phase}:${alone || view.phase === 'hotseat' ? view.beat : 0}` : '';
  useEffect(() => {
    if (!call) return;
    navigator.vibrate?.(alone ? [90, 60, 90] : 40);
    if (alone) sound.ui('turn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call]);

  const send: Send = async action => {
    const err = await props.send(action);
    if (action.type !== 'draft') setError(err);
    if (!err && action.type !== 'draft') {
      sound.ui(action.type === 'tick_word' || action.type.startsWith('host_') ? 'tap' : 'send');
      navigator.vibrate?.(15);
    }
    return err;
  };
  const p: P = { ...props, send, sound };

  return (
    <div ref={root} className="swp">
      {ACTIVE_PHASES.includes(view.phase) && <Timer {...p} />}
      {view.paused && <div className="swp-error" style={{ background: '#26365a' }}>{view.paused.reason === 'players' ? t('paused_players') : t('paused')}</div>}
      {error && <div className="swp-error" role="alert">{error}</div>}
      <Body {...p} />
      <Extras {...p} />
    </div>
  );
}

function Timer({ view, serverTime }: P) {
  const c = clockOf(view, useNow(serverTime));
  if (!c) return <div className="swp-timer" />;
  return (
    <div className={`swp-timer ${c.running && c.seconds <= 5 ? 'urgent' : ''}`} role="timer">
      <span><i style={{ transform: `scaleX(${c.share})` }} /></span><b>{c.seconds}</b>
    </div>
  );
}

const Center = ({ children }: { children: ReactNode }) => <div className="swp-main center">{children}</div>;

function Chip({ view, players, id }: Pick<P, 'view' | 'players'> & { id: string }) {
  return <span className="swp-chip"><Face view={view} players={players} id={id} />{nameOf(view, id)}</span>;
}

/** Who the room waits for */
function Waiting({ view, players, t }: P) {
  const missing = view.expected.filter(id => !view.done.includes(id));
  return (
    <div className="swp-wait">
      <span className="swp-label">{missing.length === 0 ? t('p_all_in') : t(missing.length === 1 ? 'p_wait_one' : 'p_wait_for')}</span>
      {missing.length > 0 && <span>{missing.map(id => <Chip key={id} view={view} players={players} id={id} />)}</span>}
    </div>
  );
}

function Body(p: P) {
  const { view, players, t, me } = p;
  const phones = view.screenMode === 'phones';
  switch (view.phase) {
    case 'opening':
      return (
        <Center>
          <h2 className="huge amber">Schwindel</h2>
          {isIn(view, me) && <Polaroid view={view} players={players} id={me} w={9} unit="rem" tilt={-3} clip />}
          <p>{t('p_opening_sub')}</p>
          <p className="soft">{t('p_opening')}</p>
        </Center>
      );
    case 'roundIntro': {
      const type = typeOf(view);
      return (
        <Center>
          <span className="swp-label">{t('case_of', { n: view.round + 1, total: view.plan.length })}</span>
          <img className="swp-photo" src={art(type)} alt="" />
          <h2>{t(type === 'clueless' && view.variant.clueless === 2 ? 'round_clueless_two' : `round_${type}`)}</h2>
          <p>{t(`sub_${type}`)}</p>
          {view.finale && <Stamp delay={0.4}>{t('finale')}: {t('double')}</Stamp>}
        </Center>
      );
    }
    case 'explain': {
      const { step, index, total, art: src } = stepOf(view, t);
      const k = view.finale ? FINALE_FACTOR : 1;
      return (
        <Center>
          <span className="swp-label">{t('rule_of', { n: index + 1, total })}</span>
          {phones && <img className="swp-photo" src={src} alt="" key={index} />}
          <h2>{step.title}</h2>
          {step.points && <ul className="swp-list">{step.points.map(x => <li key={x.for}><b className="amber">+{x.n}{k > 1 ? ` ×${k}` : ''}</b><span>{x.for}</span></li>)}</ul>}
        </Center>
      );
    }
    case 'standings': return <Standings {...p} />;
    case 'awards': return <Awards {...p} />;
    case 'podium': case 'over': return <Ceremony {...p} />;
    default:
  }
  const d = view.data;
  if (d?.kind === 'clueless') return <Clueless {...p} d={d} />;
  if (d?.kind === 'lies') return <Lies {...p} d={d} />;
  if (d?.kind === 'expert') return <Expert {...p} d={d} />;
  return <Center><p>{t('p_mm_wait')}</p></Center>;
}

// ── The clueless one ────────────────────────────────────────────────────────

/** Covered until it is held down, so nobody next to you can read it */
function Secret({ d, t, sound, small = false, onSeen }: P & { d: CluelessView; small?: boolean; onSeen?: () => void }) {
  const [open, setOpen] = useState(false);
  const show = () => { if (!open) { setOpen(true); onSeen?.(); sound.ui('peek'); } };
  const hide = () => setOpen(false);
  const mine = d.mine;
  if (!mine) return null;
  return (
    <button type="button" className={`swp-secret ${small ? 'small' : ''} ${open ? 'open' : ''}`}
      onPointerDown={e => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already up again */ } show(); }} onPointerUp={hide} onPointerCancel={hide} onLostPointerCapture={hide} onBlur={hide}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); show(); } }} onKeyUp={hide} onContextMenu={e => e.preventDefault()}>
      {open ? (
        mine.clueless
          ? <><b style={{ fontSize: small ? undefined : '2.7rem' }}>{t('p_clueless')}</b><span>{t('category')}: {d.category}. {t('p_clueless_sub')}</span></>
          : <><span>{t('p_your_word')}</span><b style={{ fontSize: small ? undefined : `${Math.min(3.4, 38 / Math.max(6, mine.word.length))}rem` }}>{mine.word}</b><span>{t('category')}: {d.category}</span></>
      ) : (
        small
          ? <span>👁 {t('p_word_again')} · {t('p_hold')}</span>
          : <><em>{t('secret_title')}</em><span style={{ fontSize: '1.25rem', marginTop: '1rem' }}>{t('p_hold')}</span><span style={{ opacity: 0.75 }}>{t('p_hold_sub')}</span></>
      )}
    </button>
  );
}

function Clueless(p: P & { d: CluelessView }) {
  const { view, players, t, me, send, d } = p;
  const inGame = isIn(view, me);
  switch (view.phase) {
    case 'secret': return <SecretPhase {...p} />;
    case 'speak': {
      if (!d.speaker) return <Center><p>{t('p_mm_wait')}</p></Center>;
      if (d.speaker === me) {
        return (
          <div className="swp-main">
            <div style={{ textAlign: 'center' }}><h2 className="huge amber">{t('p_your_turn')}</h2><p>{t('p_say_one')}</p></div>
            <Secret {...p} small />
            <button type="button" className="swp-btn giant" onClick={() => void send({ type: 'spoken', turn: d.turn })}>{t('p_said')}</button>
          </div>
        );
      }
      const total = d.order.length * d.passes;
      let until = 0;
      for (let i = d.turn; i < total && d.order[i % d.order.length] !== me; i++) until += 1;
      const coming = inGame && d.turn + until < total;
      return (
        <div className="swp-main">
          <Center>
            <Polaroid key={d.turn} view={view} players={players} id={d.speaker} w={11} unit="rem" tilt={-3} className="sw-throw" />
            <h2>{nameOf(view, d.speaker)} {t('p_listen')}</h2>
            <p>{t('category')}: {d.category}</p>
            {inGame && <p className="soft">{!coming ? t('p_had_turn') : until === 1 ? t('p_next_you') : t('p_turns_until', { n: until })}</p>}
          </Center>
          <Secret {...p} small />
        </div>
      );
    }
    case 'vote': return inGame ? <Suspects {...p} /> : <Center><h2>{t(`vote_clueless_${d.count}`)}</h2><Waiting {...p} /></Center>;
    case 'guess': {
      if (me && d.caught?.includes(me)) {
        return (
          <div className="swp-main">
            <h2>{t('p_guess')}</h2><p className="soft">{t('p_guess_sub')}</p>
            <div className="swp-grid">
              {(d.options ?? []).map(o => (
                <button key={o} type="button" className={`swp-option word ${d.myGuess === o ? 'on' : ''}`} disabled={!!d.myGuess} onClick={() => void send({ type: 'guess_word', word: o })}>{o}</button>
              ))}
            </div>
          </div>
        );
      }
      return (
        <Center>
          <div className="swp-cast">{(d.caught ?? []).map(id => <Polaroid key={id} view={view} players={players} id={id} w={9} unit="rem" tilt={-3} />)}</div>
          <h2>{listNames(view, d.caught ?? [], t)} {t((d.caught ?? []).length > 1 ? 'p_guess_wait_2' : 'p_guess_wait')}</h2>
          <div className="swp-grid" style={{ width: '100%' }}>{(d.options ?? []).map(o => <span key={o} className="swp-option word">{o}</span>)}</div>
        </Center>
      );
    }
    case 'verdict':
      return (
        <Center>
          <p>{t('word_was')}</p>
          <h2 className="huge amber" style={{ fontSize: `${Math.min(4.4, 40 / Math.max(6, (d.word ?? '').length))}rem` }}>{d.word}</h2>
          {(d.caught ?? []).map(id => {
            const g = d.guesses?.[id];
            const ok = !!g && g === d.word;
            return (
              <div key={id} className="swp-main center" style={{ flex: 'none' }}>
                <Chip view={view} players={players} id={id} />
                <p>{g ? `„${g}“` : t('guessed_nothing')}</p>
                <Stamp tone={ok ? 'green' : 'red'} delay={1.2}>{ok ? `${t('stamp_right')} +${POINTS.guessed * (view.finale ? FINALE_FACTOR : 1)}` : t('stamp_wrong')}</Stamp>
              </div>
            );
          })}
        </Center>
      );
    default:
  }
  // The reveal in three beats
  if (view.beat === 0) return <Center><h2 className="huge">{t('p_drumroll')}</h2></Center>;
  if (view.beat === 1) {
    const accused = d.accused ?? [];
    return (
      <Center>
        <h2>{me && accused.includes(me) ? t('p_you_suspected') : t('accused_title')}</h2>
        <div className="swp-cast">{accused.map(id => <span key={id} className="sw-relative"><Polaroid view={view} players={players} id={id} w={accused.length > 2 ? 7 : 11} unit="rem" tilt={-3} className="sw-zoom" /></span>)}</div>
        <Stamp delay={0.7}>{t('stamp_suspect')}</Stamp>
      </Center>
    );
  }
  const clueless = d.clueless ?? [];
  const mineOut = !!me && clueless.includes(me);
  const caught = !!me && !!d.caught?.includes(me);
  const right = d.myVote.filter(id => clueless.includes(id)).length;
  return (
    <Center>
      <p>{t(clueless.length > 1 ? 'truth_2' : 'truth_1')}</p>
      <div className="swp-cast">
        {clueless.map(id => (
          <span key={id} className="sw-relative" style={{ paddingBottom: '1.6rem' }}>
            <Polaroid view={view} players={players} id={id} w={clueless.length > 1 ? 9 : 12} unit="rem" tilt={-3} className="sw-zoom" />
            <Stamp tone={d.caught?.includes(id) ? 'red' : 'green'} delay={0.9} className="over">{t(d.caught?.includes(id) ? 'stamp_caught' : 'stamp_escaped')}</Stamp>
          </span>
        ))}
      </div>
      {mineOut
        ? <><h2 className={caught ? 'red' : 'green'}>{t(caught ? 'p_you_caught' : 'p_you_escaped')}</h2>{caught && <p>{t('p_you_caught_sub')}</p>}</>
        : inGame && <h2 className={right ? 'green' : ''}>{!d.myVote.length ? t('p_no_vote') : right ? `${t('p_right_nose')} +${right * POINTS.spotted * (view.finale ? FINALE_FACTOR : 1)}` : t('p_wrong_nose')}</h2>}
    </Center>
  );
}

function SecretPhase(p: P & { d: CluelessView }) {
  const { view, t, me, send, d } = p;
  const [seen, setSeen] = useState(false);
  if (!d.mine) return <Center><p>{t('category')}</p><h2 className="huge amber">{d.category}</h2><Waiting {...p} /></Center>;
  const done = !!me && view.done.includes(me);
  return (
    <div className="swp-main">
      <Secret {...p} onSeen={() => setSeen(true)} />
      <button type="button" className="swp-btn" disabled={!seen || done} onClick={() => void send({ type: 'ready' })}>{done ? t('p_know_done') : t('p_know')}</button>
      {done && <Waiting {...p} />}
    </div>
  );
}

function Suspects(p: P & { d: CluelessView }) {
  const { view, players, t, me, send, d } = p;
  const [chosen, setChosen] = useState<string[]>(d.myVote);
  const others = view.players.filter(x => x.id !== me);
  const need = Math.min(d.count, others.length);
  const pick = (id: string) => {
    // One suspect too many: the oldest one is let go
    const next = chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id].slice(-need);
    setChosen(next);
    void send({ type: 'suspect', players: next }).then(err => { if (err) setChosen(d.myVote); });
  };
  const full = chosen.length >= need;
  const three = others.length > 10;
  const tall = !three && others.some(x => x.name.split(/[\s-]+/).some(w => w.length > 8));
  return (
    <div className="swp-main">
      <h2>{t(`p_vote_${d.count}`)}</h2>
      <div className={`swp-grid ${three ? 'three' : tall ? 'tall' : ''}`}>
        {others.map(x => (
          <button key={x.id} type="button" className={`swp-suspect ${chosen.includes(x.id) ? 'on' : ''}`} aria-pressed={chosen.includes(x.id)} onClick={() => pick(x.id)}>
            <Face view={view} players={players} id={x.id} /><span style={{ fontSize: `${fitName(x.name, three ? 5.6 : tall ? 8.4 : 5, 1.1)}rem` }}>{x.name}</span>
          </button>
        ))}
      </div>
      {chosen.length > 0 && <p style={{ textAlign: 'center' }}>{full ? t('p_vote_sent') : t('p_vote_more')}</p>}
      {full && <Waiting {...p} />}
    </div>
  );
}

// ── Two truths, one lie ─────────────────────────────────────────────────────

function Lies(p: P & { d: LiesView }) {
  const { view, players, t, me, send, d } = p;
  if (view.phase === 'write') {
    if (!d.my || !isIn(view, me)) return <Center><p>{t('p_topic')}</p><h2 className="amber">{d.topic}</h2><Waiting {...p} /></Center>;
    if (d.my.sent) {
      return (
        <div className="swp-main">
          <Center>
            <Stamp tone="green">{t('p_sent')}</Stamp>
            <ul className="swp-list">{d.my.texts.map((x, i) => <li key={i}><b className={i === 2 ? 'red' : ''}>{i === 2 ? '✕' : '✓'}</b><span>{x}</span></li>)}</ul>
          </Center>
          <Waiting {...p} />
          <button type="button" className="swp-btn dark slim" onClick={() => void send({ type: 'edit_lies' })}>{t('p_edit')}</button>
        </div>
      );
    }
    return <WriteForm key={`${view.round}`} {...p} />;
  }
  const seat = d.seat;
  if (!seat) return <Center><h2 className="huge">{t('nothing_written')}</h2><p>{t('nothing_written_sub')}</p></Center>;
  const author = seat.author === me;
  const reveal = view.phase === 'reveal';
  const k = view.finale ? FINALE_FACTOR : 1;
  if (author && !reveal) {
    return (
      <Center>
        <h2 className="huge amber">{t('p_poker')}</h2><p>{t('p_poker_sub')}</p>
        <Waiting {...p} />
      </Center>
    );
  }
  const total = reveal && view.beat === 2;
  const fooled = seat.texts.reduce((n, _, i) => n + (d.stamps[i] === false ? d.votes?.[i]?.length ?? 0 : 0), 0);
  const hit = d.myVote !== null && d.stamps[d.myVote] === true;
  return (
    <div className="swp-main">
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <Polaroid key={seat.author} view={view} players={players} id={seat.author} w={6} unit="rem" tilt={-3} />
        <div><span className="swp-label">{seat.topic}</span><h2 style={{ fontSize: '2.2rem' }}>{reveal && !total ? t('p_drumroll') : t('p_pick_lie')}</h2></div>
      </div>
      {seat.texts.map((text, i) => (
        <button key={i} type="button" disabled={reveal || author || !isIn(view, me)} aria-pressed={d.myVote === i}
          className={`swp-option ${d.stamps[i] === true ? 'lie' : d.myVote === i ? 'on' : ''}`} onClick={() => void send({ type: 'pick_lie', index: i })}>
          <b>{['A', 'B', 'C'][i]}</b><span>{text}{d.stamps[i] !== null && d.stamps[i] !== undefined && <strong style={{ display: 'block' }}>{t(d.stamps[i] ? 'stamp_lie' : 'stamp_true')}</strong>}</span>
        </button>
      ))}
      {!reveal && d.myVote !== null && <><p style={{ textAlign: 'center' }}>{t('p_pick_sent')}</p><Waiting {...p} /></>}
      {total && (author
        ? <h2 className={fooled ? 'green' : 'red'} style={{ textAlign: 'center' }}>{fooled ? `${t('p_fooled_n', { n: fooled })} +${fooled * POINTS.fooled * k}` : t('p_fooled_0')}</h2>
        : isIn(view, me) && <h2 className={hit ? 'green' : 'red'} style={{ textAlign: 'center' }}>{d.myVote === null ? t('p_no_vote') : hit ? `${t('p_found_lie')} +${POINTS.lieFound * k}` : t('p_missed_lie')}</h2>)}
    </div>
  );
}

function WriteForm({ d, t, send, sound }: P & { d: LiesView }) {
  const [texts, setTexts] = useState<string[]>(() => Array.from({ length: STATEMENTS }, (_, i) => d.my?.texts[i] ?? ''));
  const latest = useRef({ texts, send });
  latest.current = { texts, send };
  const dirty = useRef(false);
  // What is typed counts, also when the time runs out before "hand in"
  useEffect(() => {
    if (!dirty.current) return;
    const id = setTimeout(() => { dirty.current = false; void latest.current.send({ type: 'draft', texts }); }, 700);
    return () => clearTimeout(id);
  }, [texts]);
  const set = (i: number, v: string) => { dirty.current = true; setTexts(x => x.map((o, k) => (k === i ? v.replace(/\n/g, ' ').slice(0, MAX_STATEMENT) : o))); };
  const starters = t('starters').split('|');
  const [shown, setShown] = useState(() => Math.floor(Math.random() * starters.length));
  const idea = (i: number) => {
    const next = (shown + 1) % starters.length;
    setShown(next);
    set(i, starters[next].replace('…', ''));
    sound.ui('tap');
  };
  const ready = texts.every(x => x.trim().length > 1);
  return (
    <form className="swp-main" onSubmit={e => { e.preventDefault(); if (ready) void send({ type: 'submit_lies', texts }); }}>
      <div><span className="swp-label">{t('p_topic')}</span><h2 className="amber">{d.topic}</h2>{d.hint && <p className="soft">{d.hint}</p>}</div>
      {texts.map((text, i) => {
        const lie = i === STATEMENTS - 1;
        return (
          <label key={i} className={`swp-field ${lie ? 'lie' : ''}`}>
            <span>{t(lie ? 'p_lie' : `p_true_${i + 1}`)}
              {text.trim() ? <small>{text.length}/{MAX_STATEMENT}</small> : <small role="button" tabIndex={0} style={{ padding: '0.5rem 0', textDecoration: 'underline' }} onClick={e => { e.preventDefault(); idea(i); }}>🎲 {t('p_start')}</small>}
            </span>
            <textarea rows={2} value={text} maxLength={MAX_STATEMENT} placeholder={t(lie ? 'p_lie_ph' : 'p_true_ph')} enterKeyHint="next" onChange={e => set(i, e.target.value)} />
          </label>
        );
      })}
      <button type="submit" className="swp-btn" disabled={!ready}>{t('p_submit')}</button>
    </form>
  );
}

// ── The fake expert ─────────────────────────────────────────────────────────

function Expert(p: P & { d: ExpertView }) {
  const { view, players, t, me, send, serverTime, d } = p;
  const now = useNow(serverTime, 300);
  const mine = d.desks.find(x => x.id === me);
  const ids = d.desks.map(x => x.id);
  const term = <h2 className="amber" style={{ fontSize: `${Math.min(3.2, 34 / Math.max(8, ...d.term.split(/[\s-]+/).map(w => w.length)))}rem` }}>{d.term}</h2>;
  const words = (tick: boolean) => (
    <>
      {(mine?.mine ?? []).map(w => tick
        ? <button key={w.word} type="button" className={`swp-option word ${w.said ? 'said' : ''}`} style={{ minHeight: '4.4rem', fontSize: '2rem' }} aria-pressed={w.said} onClick={() => void send({ type: 'tick_word', word: w.word, on: !w.said })}>{w.word}<span className="tick">{w.said ? '✓' : '○'}</span></button>
        : <span key={w.word} className="swp-option word" style={{ fontSize: '2rem' }}>{w.word}</span>)}
    </>
  );
  if (view.phase === 'prep') {
    if (mine) {
      return (
        <div className="swp-main">
          <h2>{t('p_you_expert')}</h2>{term}<p>{t('p_you_expert_sub')}</p>
          {words(false)}
          <button type="button" className="swp-btn" disabled={mine.ready} onClick={() => void send({ type: 'ready' })}>{mine.ready ? t('p_ready_done') : t('p_ready')}</button>
        </div>
      );
    }
    return (
      <Center>
        <span className="swp-label">{t('term_label')}</span>{term}
        <div className="swp-cast">{ids.map((id, i) => <Polaroid key={id} view={view} players={players} id={id} w={8} unit="rem" tilt={i ? 4 : -4} />)}</div>
        <p>{listNames(view, ids, t)} {t('p_prepare')}</p>
      </Center>
    );
  }
  if (view.phase === 'talk') {
    const desk = d.desks[d.current];
    if (mine && desk?.id === me) {
      const early = view.startsAt !== null && now < view.startsAt;
      return (
        <div className="swp-main">
          <h2 className="huge amber">{t('p_talk_now')}</h2>
          {term}
          <p>{t('p_talk_tick')}</p>
          {words(true)}
          <div style={{ flex: 1 }} />
          <button type="button" className="swp-btn red" disabled={early} onClick={() => void send({ type: 'talk_done' })}>{t('p_talk_done')}</button>
        </div>
      );
    }
    if (mine && !mine.talked) return <div className="swp-main"><h2>{nameOf(view, desk?.id ?? '')} {t('p_listen')}</h2><p>{t('p_talk_next')}</p>{words(false)}</div>;
    return (
      <Center>
        {desk && <Polaroid key={desk.id} view={view} players={players} id={desk.id} w={12} unit="rem" tilt={-3} className="sw-throw" />}
        <h2>{nameOf(view, desk?.id ?? '')} {t('explains')}</h2>{term}
        <p>{t('p_talk_listen')}</p>
      </Center>
    );
  }
  if (view.phase === 'vote') {
    if (mine) return <div className="swp-main"><h2>{t('p_expert_judged')}</h2>{mine.talked && <><p>{t('p_ticks_open')}</p>{words(true)}</>}<Waiting {...p} /></div>;
    if (!isIn(view, me)) return <Center><h2>{t('judge_title')}</h2><Waiting {...p} /></Center>;
    return <Judge {...p} />;
  }
  // Reveals
  if (view.beat === 9) return <Center><h2>{t('no_experts')}</h2><p>{t('no_experts_sub')}</p></Center>;
  if (view.beat === 0) return <Center><h2 className="huge">{t('p_drumroll')}</h2><p>{t('tally_expert')}</p></Center>;
  if (view.beat === 1) {
    const tie = d.desks.every(x => x.winner);
    return (
      <Center>
        <div className="swp-cast">
          {d.desks.map((x, i) => <span key={x.id}><Polaroid view={view} players={players} id={x.id} w={8.5} unit="rem" tilt={i ? 4 : -4} dim={!x.winner} /><h2 className="amber" style={{ marginTop: '0.6rem' }}>{x.votes?.length ?? 0}</h2></span>)}
        </div>
        {d.desks.some(x => x.winner) && <Stamp delay={0.5} tone={tie ? 'amber' : 'red'}>{tie ? t('stamp_tie') : `${nameOf(view, d.desks.find(x => x.winner)!.id)}: ${t('stamp_convincing')}`}</Stamp>}
      </Center>
    );
  }
  const desk = d.desks[view.beat - 2];
  if (!desk) return null;
  const guess = d.myVote?.words[desk.id];
  return (
    <div className="swp-main">
      <h2>{t('suitcase_of', { name: nameOf(view, desk.id) })}</h2>
      {(desk.words ?? []).map((w, i) => {
        const state = !w.said ? 'forgotten' : w.by.length ? 'noticed' : 'smuggled';
        return (
          <div key={w.word} className="swp-wait sw-flip" style={{ animationDelay: `${1 + i * 1.1}s`, background: '#f6f0e0', color: '#1b1a1f' }}>
            <h2>{w.word}</h2>
            <Stamp tone={state === 'smuggled' ? 'green' : state === 'noticed' ? 'red' : 'grey'} tilt={-3} delay={1.3 + i * 1.1}>{t(`word_${state}`)}</Stamp>
            {guess === w.word && w.said && <b className="sw-fade" style={{ animationDelay: `${1.4 + i * 1.1}s` }}>{t('p_right_nose')} +{POINTS.wordFound * (view.finale ? FINALE_FACTOR : 1)}</b>}
          </div>
        );
      })}
    </div>
  );
}

/** Three short questions, one per screen; every tap is saved, so running out of time loses nothing */
function Judge(p: P & { d: ExpertView }) {
  const { view, players, t, send, d } = p;
  const desks = d.desks.filter(x => x.talked);
  const [best, setBest] = useState<string | null>(d.myVote?.best ?? null);
  const [words, setWords] = useState<Record<string, string>>(d.myVote?.words ?? {});
  const first = !best ? 0 : desks.findIndex(x => !words[x.id]) + 1 || desks.length + 1;
  const [step, setStep] = useState(first);
  const save = (b: string | null, w: Record<string, string>) => {
    const all = Object.fromEntries(d.desks.map(x => [x.id, x.talked ? w[x.id] : NO_IDEA]).filter(([, v]) => v));
    void send({ type: 'judge', best: b, words: all });
  };
  if (step === 0) {
    return (
      <div className="swp-main">
        <h2>{t('p_judge_best')}</h2>
        <div className="swp-grid">
          {desks.map((x, i) => (
            <button key={x.id} type="button" aria-pressed={best === x.id} className="swp-wait" style={{ border: 0, color: 'inherit', background: best === x.id ? '#d7263d' : '#26365a', padding: '1.2rem 0.4rem' }}
              onClick={() => { setBest(x.id); save(x.id, words); setStep(1); }}>
              <Polaroid view={view} players={players} id={x.id} w={8.4} unit="rem" tilt={i ? 3 : -3} />
            </button>
          ))}
        </div>
      </div>
    );
  }
  const desk = desks[step - 1];
  if (desk) {
    return (
      <div className="swp-main">
        <h2 style={{ fontSize: '2.3rem' }}>{t('p_judge_word', { name: nameOf(view, desk.id) })}</h2>
        <div className="swp-grid">
          {[...(desk.options ?? []), NO_IDEA].map(w => (
            <button key={w} type="button" aria-pressed={words[desk.id] === w} className={`swp-option word ${words[desk.id] === w ? 'on' : ''}`}
              style={{ fontSize: w.length > 12 ? '1.3rem' : undefined, ...(w === NO_IDEA ? { gridColumn: '1 / -1', background: words[desk.id] === w ? undefined : '#26365a', color: words[desk.id] === w ? undefined : '#f4ead2' } : {}) }}
              onClick={() => { const next = { ...words, [desk.id]: w }; setWords(next); save(best, next); setStep(step + 1); }}>
              {w === NO_IDEA ? t('p_no_idea') : w}
            </button>
          ))}
        </div>
        <button type="button" className="swp-btn dark slim" onClick={() => setStep(step - 1)}>{t('p_back')}</button>
      </div>
    );
  }
  return (
    <div className="swp-main">
      <Center>
        <Stamp tone="green">{t('p_judge_done')}</Stamp>
        <ul className="swp-list">
          {best && <li><Face view={view} players={players} id={best} />{nameOf(view, best)}: {t('p_most_convincing')}</li>}
          {desks.map(x => <li key={x.id}><Face view={view} players={players} id={x.id} />{nameOf(view, x.id)}: {words[x.id] === NO_IDEA ? t('p_no_idea') : words[x.id]}</li>)}
        </ul>
      </Center>
      <Waiting {...p} />
      <button type="button" className="swp-btn dark slim" onClick={() => setStep(0)}>{t('p_change')}</button>
    </div>
  );
}

// ── Standings and ceremony ──────────────────────────────────────────────────

function Ranking({ view, players, me, scores }: P & { scores: Record<string, number> }) {
  return (
    <ul className="swp-list">
      {rank(view, scores).map(r => <li key={r.id} className={r.id === me ? 'me' : ''}><b>{r.place}</b><Face view={view} players={players} id={r.id} /><span>{nameOf(view, r.id)}</span><b>{r.score}</b></li>)}
    </ul>
  );
}

function Standings(p: P) {
  const { view, t, me } = p;
  const total = Object.fromEntries(view.players.map(x => [x.id, (view.scores[x.id] ?? 0) + (view.gains?.[x.id] ?? 0)]));
  const mine = isIn(view, me) ? rank(view, total).find(r => r.id === me) : undefined;
  return (
    <div className="swp-main" style={{ alignItems: 'center', textAlign: 'center' }}>
      {mine && <><div className="swp-gain sw-slam">+{view.gains?.[mine.id] ?? 0}</div><p>{t('p_this_round')}</p><h2>{t('p_you_place', { n: mine.place })}</h2></>}
      <Ranking {...p} scores={total} />
    </div>
  );
}

function Awards({ view, t }: P) {
  const list = view.awards ?? [];
  return (
    <Center>
      <h2>{t('awards')}</h2>
      {!list.length && <p>{t('no_awards')}</p>}
      {list.map((a, i) => (
        <div key={a.id} className="swp-wait sw-fade" style={{ animationDelay: `${0.7 + i * 0.6}s` }}>
          <h2 className="amber" style={{ fontSize: '2rem' }}>{t(`award_${a.id}`)}</h2><p>{listNames(view, a.players, t)}</p><p className="soft">{t(`award_${a.id}_${a.value === 1 ? 1 : 'n'}`, { n: a.value })}</p>
        </div>
      ))}
    </Center>
  );
}

function Ceremony(p: P) {
  const { view, players, t, me } = p;
  const list = rank(view, view.scores);
  if (view.phase === 'podium' && view.beat < 2) {
    const place = view.beat === 0 ? 3 : 2;
    const who = list.filter(r => r.place === place).map(r => r.id);
    return (
      <Center>
        <h2 className="amber huge">{t(`place_${place}`)}</h2>
        <div className="swp-cast">{who.map((id, i) => <Polaroid key={id} view={view} players={players} id={id} w={who.length > 2 ? 6.5 : 10} unit="rem" tilt={i % 2 ? 3 : -3} className="sw-throw" delay={0.4} />)}</div>
      </Center>
    );
  }
  const first = list.filter(r => r.place === 1).map(r => r.id);
  const won = !!me && first.includes(me);
  return (
    <div className="swp-main" style={{ alignItems: 'center', textAlign: 'center' }}>
      <h2 className="amber">{won ? t('p_you_won') : t(first.length > 1 ? 'champions' : 'champion')}</h2>
      <div className="swp-cast">{first.map((id, i) => <Polaroid key={id} view={view} players={players} id={id} w={first.length > 2 ? 6 : first.length > 1 ? 8 : 12} unit="rem" tilt={i % 2 ? 3 : -3} className="sw-zoom gold" />)}</div>
      {view.phase === 'over' && <><h2 style={{ fontSize: '1.9rem' }}>{t('final_result')}</h2><Ranking {...p} scores={view.scores} /></>}
      {won && <Shower n={36} />}
    </div>
  );
}

// ── Host and sound, folded away ─────────────────────────────────────────────

function Extras({ view, t, admin, me, sound, send }: P) {
  const [open, setOpen] = useState(false);
  const plays = view.screenMode === 'phones' && !!me && view.musicBy === me;
  const host = admin && view.phase !== 'over';
  const [level, setLevel] = useState(sound.voiceLevel());
  if (!plays && !host) return null;
  const btn = (key: string, action: SwAction, disabled = false) => <button type="button" className="swp-btn dark slim" disabled={disabled} onClick={() => void send(action)}>{t(key)}</button>;
  return (
    <div className="swp-host">
      <button type="button" className="toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>⚙ {t(host ? 'host' : 'sound')} {open ? '▾' : '▸'}</button>
      {open && host && (
        <div className="swp-grid">
          {btn(view.phase === 'explain' ? 'h_skip' : 'h_next', { type: 'host_next' })}
          {view.paused ? btn('h_resume', { type: 'host_resume' }) : btn('h_pause', { type: 'host_pause' })}
          {btn('h_extend', { type: 'host_extend' }, !ACTIVE_PHASES.includes(view.phase))}
        </div>
      )}
      {open && host && view.screenMode === 'phones' && (
        <label style={{ flexWrap: 'wrap' }}>{t('h_music')}
          <select value={view.musicBy ?? ''} onChange={e => void send({ type: 'host_music', player: e.target.value })}>{view.players.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
      )}
      {open && plays && (
        <label>{t('voice_volume')}<input type="range" min={0} max={1} step={0.05} value={level} onChange={e => { const n = Number(e.target.value); setLevel(n); sound.setVoiceLevel(n); }} /></label>
      )}
    </div>
  );
}
