import { useLateSync } from '@games/ui';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { MAX_CLUE, REACTIONS, type BgView, type BlitzView, type RankView, type RoundView, type ScaleView, type WhoView } from '../shared/types';
import { SCALE_MAX } from '../shared/scoring';
import { ART, Blob, Emo, Face, REACTION_ICON, Rain, Riso, Strip, TYPE_ICON, fit, nameOf, timeLeft, useAfter, useBody, useNow, type Props } from './parts';
import { Target } from './rounds';
import type { ShowSound } from './sound';
import { useShowAudio } from './useShowAudio';

/*
 * The phone: a controller first. One thing to do per screen, big enough for a thumb; when there is
 * nothing to do, who we are waiting for and something to send to the TV.
 */

const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch { /* not allowed */ } };

interface Ctx extends Props { sound: ShowSound; act: (action: Parameters<Props['send']>[0]) => Promise<boolean> }

export default function Game(props: Props) {
  const { view, me, send } = props;
  const { sound } = useShowAudio(props, 'phone');
  const [error, setError] = useState<string | null>(null);
  useBody('bg-phone-body');
  const root = useRef<HTMLDivElement>(null);
  useLateSync(root, view.phaseAt, props.serverTime);

  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 3200);
    return () => clearTimeout(id);
  }, [error]);

  // My turn starts: a buzz in the hand
  const myTurn = !!me && view.expected.includes(me) && !view.done.includes(me) && !view.paused;
  useEffect(() => { if (myTurn) buzz([40, 60, 40]); }, [myTurn, view.phase, view.data?.id]);

  const act: Ctx['act'] = async action => {
    const err = await send(action);
    setError(err);
    if (err) buzz([30, 40, 30]);
    return !err;
  };
  const ctx: Ctx = { ...props, sound, act };
  const type = view.plan[view.round];
  const key = `${view.round}:${view.step}:${view.phase}:${view.data?.id ?? ''}`;

  return (
    <div ref={root} className="bg-phone bg-play" data-type={type} data-phase={view.phase}>
      <PhoneTop {...ctx} />
      <main key={key} className="bg-main">
        {view.paused ? (
          <Center><Blob icon="⏸" ink="yellow" size={7} /><h1>{props.t(view.paused === 'players' ? 'paused_players' : 'paused')}</h1>{view.paused === 'players' && <p>{props.t('paused_players_sub')}</p>}</Center>
        ) : <Screen {...ctx} />}
      </main>
      {error && <div role="alert" className="bg-toast">{error}</div>}
      {props.admin && view.phase !== 'over' && <HostBar {...ctx} />}
    </div>
  );
}

function PhoneTop({ view, t, me, serverTime }: Ctx) {
  // The new score only after the TV has shown where it comes from
  const score = me ? view.scores[me] ?? 0 : 0;
  const [shown, setShown] = useState(score);
  useEffect(() => { const id = setTimeout(() => setShown(score), 1800); return () => clearTimeout(id); }, [score]);
  const now = useNow(serverTime);
  const left = view.phase === 'answer' || view.phase === 'clue' ? timeLeft(view, now) : null;
  const urgent = !!left && left.s <= (view.data?.kind === 'blitz' ? 3 : 5);
  return (
    <header className={`bg-ptop ${urgent ? 'is-urgent' : ''}`}>
      {left && <span className="bg-ptop-fill" style={{ transform: `scaleX(${left.share})` }} />}
      <span>{view.finale ? `${t('finale')} ×2` : `${view.round + 1}/${view.plan.length}`}</span>
      <b className="bg-ptop-title">{view.phase === 'opening' ? t('name') : view.phase === 'ceremony' || view.phase === 'over' ? t('final') : t(`type_${view.plan[view.round]}`)}</b>
      {left ? <b className="bg-ptop-s">{left.s}</b> : me ? <span>{shown} {t(shown === 1 ? 'points_one' : 'points')}</span> : <span />}
    </header>
  );
}

function HostBar({ view, t, act }: Ctx) {
  const [busy, setBusy] = useState(false);
  const run = async (type: 'host_next' | 'host_pause' | 'host_resume') => {
    if (busy) return;
    setBusy(true);
    await act({ type });
    setTimeout(() => setBusy(false), 400);
  };
  return (
    <footer className="bg-hostbar">
      {view.paused
        ? <button type="button" onClick={() => void run('host_resume')} disabled={busy || view.paused === 'players'}>{t('host_resume')}</button>
        : <button type="button" onClick={() => void run('host_pause')} disabled={busy}>{t('host_pause')}</button>}
      <button type="button" onClick={() => void run('host_next')} disabled={busy}>{t(view.phase === 'intro' ? 'host_skip' : 'host_next')}</button>
    </footer>
  );
}

const Center = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`bg-center ${className}`}>{children}</div>;
const Art = ({ name }: { name: string }) => <img className="bg-part" src={`${ART}/${name}.webp`} alt="" />;

function Screen(c: Ctx) {
  const { view, t, me } = c;
  const d = view.data;
  const type = view.plan[view.round];
  switch (view.phase) {
    case 'opening': return <Center><img className="bg-picon" src="/art/games/bauchgefuehl.webp" alt="" /><h1><Riso>{t('opening_phone')}</Riso></h1><p>{t('opening_sub')}</p><React {...c} /></Center>;
    case 'intro': return <Center><Art name={view.finale ? 'finale' : type} /><h1 style={{ fontSize: `${fit(t(`type_${type}`), 3, 21, 1, 0.62)}rem` }}><Riso>{t(`type_${type}`)}</Riso></h1><p>{t(`hint_${type}`)}</p>{view.finale && <span className="bg-tape">×2 {t('double')}</span>}</Center>;
    case 'announce': {
      const solo = d?.kind === 'rank' ? d.solo : null;
      return solo
        ? <Center><Face view={view} players={c.players} id={solo} size={8}><Emo className="bg-crown">👑</Emo></Face><h1 className="bg-wrap">{solo === me ? t('solo_title_you') : t('solo_title', { name: nameOf(view, solo) })}</h1><p>{t('solo_sub')}</p></Center>
        : <Center className="is-yellow"><Blob icon="🙃" ink="pink" size={8} className="bg-turn" /><h1>{t('minority_title')}</h1><p className="bg-pbig">{t('minority_sub')}</p></Center>;
    }
    case 'clue': case 'answer':
      if (!d) return null;
      if (!me) return <Watching {...c} />;
      if (d.kind === 'scale') return view.phase === 'clue' ? (d.giver === me ? <GiveClue {...c} d={d} me={me} /> : <WaitClue {...c} d={d} />) : (d.giver === me ? <MyClue {...c} d={d} /> : <Slide key={d.id} {...c} d={d} me={me} />);
      if (d.kind === 'who') return <Pick {...c} d={d} me={me} />;
      if (d.kind === 'blitz') return <Vote {...c} d={d} />;
      return <Sort key={d.id} {...c} d={d} me={me} />;
    case 'reveal': return d ? <Outcome {...c} d={d} /> : null;
    case 'standings': return <MyPlace {...c} />;
    case 'ceremony': return <Center><Art name="finale" /><h1 className="bg-wrap">{t(view.beat === 0 ? 'awards' : 'drumroll')}</h1><MyAward {...c} /><React {...c} /></Center>;
    case 'over': return <Final {...c} />;
  }
}

const Watching = (c: Ctx) => <Center><Art name={c.view.plan[c.view.round]} /><h1 className="bg-wrap">{c.t('spectator')}</h1><Missing {...c} /></Center>;

/** Whom everyone is waiting for */
function Missing({ view, players, t, me }: Ctx) {
  const open = view.expected.filter(id => !view.done.includes(id) && id !== me);
  if (!open.length) return <p className="bg-missing"><b>{t('waiting_all')}</b></p>;
  return (
    <div className="bg-missing">
      <span>{t('waiting_for')}</span>
      <span className="bg-missing-list">{open.slice(0, 6).map(id => <span key={id}><Face view={view} players={players} id={id} size={1.9} />{nameOf(view, id)}</span>)}{open.length > 6 && <span>+{open.length - 6}</span>}</span>
    </div>
  );
}

/** Stamps for the TV: something to do for the hands while waiting */
function React({ act, t, sound, me }: Ctx) {
  if (!me) return null;
  return (
    <div className="bg-reacts" aria-label={t('react')}>
      <small>{t('react')}</small>
      <div>{REACTIONS.map((kind, i) => <button key={kind} type="button" aria-label={t(`react_${kind}`)} onClick={() => { sound.sfx('react', i); buzz(12); void act({ type: 'react', kind }); }}><Emo>{REACTION_ICON[kind]}</Emo></button>)}</div>
    </div>
  );
}

// ── Gradmesser ──────────────────────────────────────────────────────────────

const Poles = ({ d }: { d: ScaleView }) => (
  <div className="bg-ppoles">
    <span><Blob icon={d.left.icon} ink="pink" size={3} /><b>{d.left.text}</b></span>
    <span><Blob icon={d.right.icon} ink="blue" size={3} shape={2} /><b>{d.right.text}</b></span>
  </div>
);

function GiveClue({ view, t, act, sound, d }: Ctx & { d: ScaleView; me: string }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = text.trim().length > 0 && !busy;
  return (
    <form className="bg-task" onSubmit={async e => {
      e.preventDefault();
      if (!ready) return;
      setBusy(true);
      if (await act({ type: 'clue', id: d.id, text })) { sound.sfx('lock'); buzz(40); }
      setBusy(false);
    }}>
      <h2>{t('clue_task')}</h2>
      <Strip className="bg-pstrip is-small"><Target target={d.target} plain /></Strip>
      <Poles d={d} />
      <input className="bg-input" value={text} maxLength={MAX_CLUE} placeholder={t('clue_placeholder')} aria-label={t('clue_placeholder')} autoComplete="off" autoCapitalize="sentences" enterKeyHint="send" onChange={e => setText(e.target.value)} />
      <small className="bg-rules">{t('clue_rules')}</small>
      <button type="submit" className="bg-go" disabled={!ready}>{view.done.length ? t('done') : t('clue_send')}</button>
    </form>
  );
}

const WaitClue = (c: Ctx & { d: ScaleView }) => (
  <Center>
    <Face view={c.view} players={c.players} id={c.d.giver} size={7} className="bg-wobble" />
    <h1 className="bg-wrap">{c.t('clue_wait', { name: nameOf(c.view, c.d.giver) })}</h1>
    <Poles d={c.d} />
    <React {...c} />
  </Center>
);

const MyClue = (c: Ctx & { d: ScaleView }) => (
  <Center>
    <small className="bg-over">{c.t('clue_yours')}</small>
    <h1 style={{ fontSize: `${fit(c.d.clue ?? c.t('clue_none'), 3.4, 21, 1, 0.64)}rem` }}><Riso>{c.d.clue ?? c.t('clue_none')}</Riso></h1>
    <Strip className="bg-pstrip is-small"><Target target={c.d.target} plain /></Strip>
    <Missing {...c} /><React {...c} />
  </Center>
);

function Slide(c: Ctx & { d: ScaleView; me: string }) {
  const { view, t, act, sound, d, me } = c;
  const [value, setValue] = useState(d.mine ?? 50);
  const [touched, setTouched] = useState(d.mine !== null);
  const track = useRef<HTMLDivElement>(null);
  const sent = useRef(0);
  const drag = useRef<{ dx: number } | null>(null);
  const notch = useRef(Math.round(value / 4));
  const locked = view.done.includes(me);

  const place = (x: number) => {
    const box = track.current!.getBoundingClientRect();
    const v = Math.max(0, Math.min(100, ((x - box.left) / box.width) * 100));
    setValue(v);
    setTouched(true);
    const n = Math.round(v / 4);
    if (n !== notch.current) { notch.current = n; buzz(6); }
    // The draft counts when the time is up: keep the server roughly up to date
    if (Date.now() - sent.current > 400) { sent.current = Date.now(); void act({ type: 'slide', id: d.id, value: v, done: false }); }
    return v;
  };
  const down = (e: ReactPointerEvent) => {
    if (locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { dx: 0 };
    place(e.clientX);
  };
  const move = (e: ReactPointerEvent) => { if (drag.current) place(e.clientX); };
  const up = (e: ReactPointerEvent) => {
    if (!drag.current) return;
    drag.current = null;
    const v = place(e.clientX);
    sent.current = Date.now();
    void act({ type: 'slide', id: d.id, value: v, done: false });
    sound.sfx('drop');
  };
  return (
    <div className="bg-task">
      <small className="bg-over">{d.clue ? t('clue_from', { name: nameOf(view, d.giver) }) : t('slide_blind')}</small>
      <h1 style={{ fontSize: `${fit(d.clue ?? t('clue_none'), 3.6, 21, 1, 0.64)}rem` }}><Riso>{d.clue ?? t('clue_none')}</Riso></h1>
      <div className={`bg-slider ${locked ? 'is-locked' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="slider" tabIndex={0} aria-label={t('slide_task')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}
        onKeyDown={e => {
          const step = e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0;
          if (!step || locked) return;
          const v = Math.max(0, Math.min(100, value + step));
          setValue(v); setTouched(true);
          void act({ type: 'slide', id: d.id, value: v, done: false });
        }}>
        <Strip className="bg-pstrip" tall />
        <div ref={track} className="bg-track">
          <span className="bg-knob" style={{ left: `${value}%` }}><i /></span>
        </div>
        {!touched && <span className="bg-draghint"><Emo>👆</Emo>{t('slide_drag')}</span>}
      </div>
      <Poles d={d} />
      {locked
        ? <Locked {...c} onChange={() => void act({ type: 'slide', id: d.id, value, done: false })} />
        : <button type="button" className="bg-go" disabled={!touched} onClick={async () => { if (await act({ type: 'slide', id: d.id, value, done: true })) { sound.sfx('lock'); buzz(40); } }}>{t('slide_lock')}</button>}
    </div>
  );
}

/** Sent: the stamp, who is still missing, and the stamps for the TV */
function Locked(c: Ctx & { onChange: () => void }) {
  return (
    <div className="bg-locked">
      <Missing {...c} />
      <button type="button" className="bg-again" onClick={c.onChange}>{c.t('change')}</button>
      <React {...c} />
    </div>
  );
}

// ── Wer kennt wen ───────────────────────────────────────────────────────────

function Pick(c: Ctx & { d: WhoView; me: string }) {
  const { t, act, sound, d, me, view, players } = c;
  const [mine, setMine] = useState(d.mine);
  const star = d.subject === me;
  return (
    <div className="bg-task">
      <div className={`bg-whohead ${star ? 'is-me' : ''}`}>
        <Face view={view} players={players} id={d.subject} size={3.6}>{star && <Emo className="bg-crown">👑</Emo>}</Face>
        <span><b>{star ? t('who_you') : d.q}</b>{star ? <small>{d.q}</small> : null}</span>
      </div>
      <div className="bg-opts">
        {d.options.map((o, i) => (
          <button key={i} type="button" aria-pressed={mine === i} className={`bg-opt bg-opt-${i} ${mine === i ? 'is-on' : ''} ${mine !== null && mine !== i ? 'is-off' : ''}`}
            onClick={async () => { const old = mine; setMine(i); sound.sfx('pick'); buzz(30); if (!(await act({ type: 'pick', id: d.id, option: i }))) setMine(old); }}>
            <Emo>{o.icon}</Emo><b>{o.text}</b>
          </button>
        ))}
      </div>
      {mine === null ? <p className="bg-foot">{star ? t('who_you_task') : t('who_guess', { name: nameOf(view, d.subject) })}</p> : <Missing {...c} />}
    </div>
  );
}

// ── Mehrheits-Blitz ─────────────────────────────────────────────────────────

function Vote(c: Ctx & { d: BlitzView }) {
  const { t, act, sound, d } = c;
  const [mine, setMine] = useState(d.mine);
  const half = (side: 'a' | 'b') => (
    <button type="button" aria-pressed={mine === side} className={`bg-vote is-${side} ${mine === side ? 'is-on' : mine ? 'is-off' : ''}`}
      onClick={async () => { const old = mine; setMine(side); sound.sfx('pick'); buzz(30); if (!(await act({ type: 'vote', id: d.id, side }))) setMine(old); }}>
      <Emo>{d[side].icon}</Emo><b style={{ fontSize: `${fit(d[side].text, 2.5, 19, 2, 0.62)}rem` }}>{d[side].text}</b>
      {mine === side && <span className="bg-in">{t('done')}</span>}
    </button>
  );
  return <div className="bg-votes">{half('a')}<div className={`bg-votes-q ${d.minority ? 'is-min' : ''}`}>{t(d.minority ? 'blitz_task_min' : 'blitz_task')}</div>{half('b')}</div>;
}

// ── Ranking ─────────────────────────────────────────────────────────────────

function Sort(c: Ctx & { d: RankView; me: string }) {
  const { t, act, sound, d, me, view, players } = c;
  const [order, setOrder] = useState<number[]>(d.mine ?? d.items.map((_, i) => i));
  const [picked, setPicked] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ item: number; dy: number } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; from: number; moved: boolean; order: number[] } | null>(null);
  const locked = view.done.includes(me);
  const push = (next: number[], done = false) => act({ type: 'order', id: d.id, order: next, done });
  const rowHeight = () => list.current!.getBoundingClientRect().height / d.items.length;

  const down = (e: ReactPointerEvent, item: number) => {
    if (locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, from: order.indexOf(item), moved: false, order };
  };
  const move = (e: ReactPointerEvent, item: number) => {
    const s = start.current;
    if (!s) return;
    const dy = e.clientY - s.y;
    if (!s.moved && Math.abs(dy) < 7) return;
    if (!s.moved) { s.moved = true; setPicked(null); buzz(15); }
    const to = Math.max(0, Math.min(order.length - 1, s.from + Math.round(dy / rowHeight())));
    const next = s.order.filter(x => x !== item);
    next.splice(to, 0, item);
    if (next.join() !== order.join()) { setOrder(next); buzz(8); sound.sfx('tap'); }
    setDrag({ item, dy: dy - (to - s.from) * rowHeight() });
  };
  const up = (item: number) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s) return;
    if (s.moved) { sound.sfx('drop'); void push(order); return; }
    // A tap: pick one card, then the one it changes places with
    buzz(12);
    sound.sfx('tap');
    if (picked === null || picked === item) { setPicked(picked === item ? null : item); return; }
    const next = order.map(x => (x === picked ? item : x === item ? picked : x));
    setPicked(null);
    setOrder(next);
    void push(next);
  };
  return (
    <div className="bg-task">
      {d.solo && <div className="bg-solo-tag"><Face view={view} players={players} id={d.solo} size={2} /><b>{d.solo === me ? t('solo_you') : t('solo_task', { name: nameOf(view, d.solo) })}</b></div>}
      <h2 className="bg-q">{d.q}</h2>
      <div ref={list} className={`bg-sort ${locked ? 'is-locked' : ''}`}>
        {d.items.map((label, item) => {
          const place = order.indexOf(item);
          const dragging = drag?.item === item;
          const style: CSSProperties = { transform: `translateY(calc(${place * 100}% + ${dragging ? drag.dy : 0}px)) ${dragging ? 'rotate(-1.5deg) scale(1.03)' : ''}`, transition: dragging ? 'none' : undefined, zIndex: dragging ? 5 : 1 };
          return (
            <div key={item} role="button" tabIndex={0} aria-label={`${place + 1}. ${label.text}`} className={`bg-srow ${dragging ? 'is-drag' : ''} ${picked === item ? 'is-picked' : ''} ${place === 0 ? 'is-first' : ''}`} style={style}
              onPointerDown={e => down(e, item)} onPointerMove={e => move(e, item)} onPointerUp={() => up(item)} onPointerCancel={() => { start.current = null; setDrag(null); }}
              onKeyDown={e => {
                const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                const to = place + by;
                if (!by || locked || to < 0 || to >= order.length) return;
                const next = [...order];
                [next[place], next[to]] = [next[to], next[place]];
                setOrder(next); void push(next);
              }}>
              <span><b className="bg-srow-n">{place + 1}</b><Emo>{label.icon}</Emo><b className="bg-srow-t">{label.text}</b><i aria-hidden /></span>
            </div>
          );
        })}
      </div>
      {locked ? <div className="bg-locked"><Missing {...c} /><button type="button" className="bg-again" onClick={() => void push(order)}>{t('change')}</button></div> : <button type="button" className="bg-go" onClick={async () => { if (await push(order, true)) { sound.sfx('lock'); buzz(40); } }}>{t('rank_lock')}</button>}
    </div>
  );
}

// ── Results ─────────────────────────────────────────────────────────────────

function Outcome(c: Ctx & { d: RoundView }) {
  const { view, t, me, sound, d } = c;
  const gained = d.points && me ? d.points[me] ?? 0 : null;
  const best = d.kind === 'scale' || d.kind === 'rank' ? SCALE_MAX * (view.finale ? 2 : 1) : null;
  // The blitz opens on the TV first: the crowd runs, then the stamp
  const [ready, setReady] = useState(d.kind !== 'blitz');
  useEffect(() => { const id = setTimeout(() => setReady(true), 1700); return () => clearTimeout(id); }, []);
  const show = gained !== null && ready;
  useEffect(() => { if (show) { buzz(gained ? [30, 40, 80] : 20); sound.sfx(gained ? 'lock' : 'drop'); } }, [show, gained, sound]);
  if (show) {
    return (
      <Center className={gained ? 'is-win' : ''}>
        <b className={`bg-gain ${gained ? '' : 'is-zero'}`}>{gained ? `+${gained}` : '0'}</b>
        <h1 className="bg-wrap">{!gained ? t('result_zero') : best && gained >= best ? t('result_hit') : gained >= 3 ? t('result_good') : d.kind === 'scale' || d.kind === 'rank' ? t('result_some') : t('result_good')}</h1>
        <MyAnswer {...c} />
        <React {...c} />
      </Center>
    );
  }
  return <Center><MyAnswer {...c} />{me && <p>{t('reveal_soon')}</p>}<React {...c} /></Center>;
}

function MyAnswer({ d, t, me }: Ctx & { d: RoundView }) {
  // The TV searches first: the target must not be out on the phone before it opens there
  const target = d.kind === 'scale' ? d.target : null;
  const opened = useAfter(1700, target ?? 'closed') || !!d.points;
  if (!me) return <Art name={d.kind} />;
  if (d.kind === 'scale') {
    const at = d.giver === me ? null : d.mine;
    if (d.giver !== me && at === null) return <p>{t('no_tip')}</p>;
    return (
      <div className="bg-mine">
        <small className="bg-over">{d.clue ?? t('clue_none')}</small>
        <Strip className="bg-pstrip is-small"><Target target={opened ? target : null} plain />{at !== null && <span className="bg-knob is-mini" style={{ left: `${at}%` }}><i /></span>}</Strip>
        {at !== null && opened && d.target !== null && <small className="bg-over">{t('target_off', { n: Math.round(Math.abs(at - d.target)) })}</small>}
      </div>
    );
  }
  if (d.kind === 'rank') {
    if (!d.mine) return <p>{t('no_tip')}</p>;
    return <div className="bg-mine"><small className="bg-over">{t('rank_your')}</small><ol className="bg-minelist">{d.mine.map((item, i) => { const ok = d.points && d.solution?.[i] === item; return <li key={item} className={ok ? 'is-ok' : ''}><b>{i + 1}</b><Emo>{d.items[item].icon}</Emo>{d.items[item].text}</li>; })}</ol></div>;
  }
  const label = d.kind === 'who' ? (d.mine === null ? null : d.options[d.mine]) : d.mine ? d[d.mine] : null;
  if (!label) return <p>{t('no_tip')}</p>;
  return <div className="bg-mine"><small className="bg-over">{t('your_tip')}</small><Blob icon={label.icon} ink={d.kind === 'who' ? (['pink', 'yellow', 'blue', 'paper'] as const)[d.mine ?? 0] : d.mine === 'b' ? 'blue' : 'pink'} size={5} /><b className="bg-pbig">{label.text}</b></div>;
}

const placeIn = (view: BgView, scores: Record<string, number>, id: string) => 1 + view.players.filter(p => (scores[p.id] ?? 0) > (scores[id] ?? 0)).length;

function MyPlace(c: Ctx) {
  const { view, t, me } = c;
  if (!me) return <Watching {...c} />;
  const place = placeIn(view, view.scores, me);
  const diff = view.round === 0 ? 0 : placeIn(view, view.before, me) - place;
  return (
    <Center>
      <small className="bg-over">{t('standings_you')}</small>
      <b className="bg-gain">{place}.</b>
      <h1>{view.scores[me] ?? 0} {t((view.scores[me] ?? 0) === 1 ? 'points_one' : 'points')}</h1>
      {view.round > 0 && <p className="bg-tape">{diff > 0 ? t('up', { n: diff }) : diff < 0 ? t('down', { n: -diff }) : t('same')}</p>}
      <React {...c} />
    </Center>
  );
}

function MyAward({ view, t, me }: Ctx) {
  const mine = view.awards?.find(a => a.player === me);
  return mine ? <p className="bg-tape">{t(`award_${mine.id}`)}</p> : null;
}

function Final(c: Ctx) {
  const { view, t, me, players, sound } = c;
  const order = view.players.map(p => p.id).sort((a, b) => (view.scores[b] ?? 0) - (view.scores[a] ?? 0));
  const place = me ? placeIn(view, view.scores, me) : 0;
  useEffect(() => { if (place === 1) { sound.sfx('winner'); buzz([60, 60, 60, 60, 200]); } }, [place, sound]);
  return (
    <div className="bg-task bg-pfinal">
      {me && <div className="bg-pfinal-me"><Face view={view} players={players} id={me} size={6}>{place === 1 && <Emo className="bg-crown">👑</Emo>}</Face><h1 className="bg-wrap">{place === 1 ? t('winner_you') : t('place', { n: place })}</h1><MyAward {...c} /></div>}
      <ol className="bg-plist">{order.map(id => <li key={id} className={id === me ? 'is-me' : ''}><b>{placeIn(view, view.scores, id)}</b><Face view={view} players={players} id={id} size={1.9} /><span>{nameOf(view, id)}</span><b>{view.scores[id] ?? 0}</b></li>)}</ol>
      {place === 1 && <Rain pieces={34} />}
    </div>
  );
}
export { TYPE_ICON };
