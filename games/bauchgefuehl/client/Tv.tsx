import { useEffect, useRef, useState } from 'react';
import { useLateSync } from '@games/ui';
import type { Reaction } from '../shared/types';
import type { BgView } from '../shared/types';
import { Ronny } from './Ronny';
import { Emo, Face, REACTION_ICON, TYPE_ICON, nameOf, timeLeft, useBody, useNow, type Props } from './parts';
import { Announce, Awards, Explain, Opening, Podium, RoundTitle, Standings } from './scenes';
import { BlitzScene, RankScene, ScaleScene, WhoScene } from './rounds';
import type { ShowSound } from './sound';
import { useShowAudio } from './useShowAudio';

/*
 * The big screen: a 96 × 54 em stage that always fills the screen, so everything scales with it.
 * Top row: rounds, clock (the platform's code and QR sit top right). Bottom row: Ronny with his
 * subtitle, and who is done. Everything between belongs to the scene.
 */

export interface SceneProps { view: BgView; props: Props; sound: ShowSound }

/** Scenes that differ in this are separated by a wipe of the ink roller */
function sceneKey(v: BgView): string {
  switch (v.phase) {
    case 'opening': return 'opening';
    case 'intro': return `${v.round}:${v.beat === 0 ? 'title' : 'explain'}`;
    case 'announce': return `${v.round}:${v.step}:announce`;
    case 'clue': case 'answer': case 'reveal': return `${v.round}:${v.step}:play:${v.data?.id}`;
    case 'standings': return `${v.round}:standings`;
    case 'ceremony': return v.beat === 0 ? 'awards' : 'podium';
    case 'over': return 'podium';
  }
}

/** Keeps the old scene on stage until the roller covers it */
function useScene(view: BgView, sound: ShowSound): { shown: BgView; wipe: { n: number; quick: boolean } | null } {
  const key = sceneKey(view);
  const [current, setCurrent] = useState(key);
  const [wipe, setWipe] = useState<{ n: number; quick: boolean } | null>(null);
  const hold = useRef(view);
  if (current === key) hold.current = view;
  useEffect(() => {
    if (current === key) return;
    const quick = view.data?.kind === 'blitz' && hold.current.data?.kind === 'blitz';
    setWipe(w => ({ n: (w?.n ?? 0) + 1, quick }));
    sound.sfx('wipe');
    const id = setTimeout(() => setCurrent(key), quick ? 260 : 450);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { shown: current === key ? view : hold.current, wipe };
}

export default function Tv(props: Props) {
  const { view } = props;
  const root = useRef<HTMLDivElement>(null);
  useLateSync(root, view.phaseAt, props.serverTime);
  const { sound, talk } = useShowAudio(props, 'tv');
  const { shown, wipe } = useScene(view, sound);
  useBody('bg-tv-body');
  const scene = { view: shown, props, sound };
  const type = shown.plan[shown.round];
  // The title and explain cards are what he says: no second copy as a subtitle
  const cardsTalk = shown.phase === 'intro' || shown.phase === 'announce';

  return (
    <div ref={root} className="bg-tv" data-type={['opening', 'standings', 'ceremony', 'over'].includes(shown.phase) ? 'show' : type} data-phase={shown.phase} data-scene={sceneKey(shown) === 'podium' ? 'podium' : undefined}>
      <div className="bg-backdrop" />
      <div className="bg-stage">
        <div key={sceneKey(shown)} className="bg-scene">
          <Scene {...scene} />
        </div>
        {!['opening', 'ceremony', 'over'].includes(shown.phase) && <TopRow view={shown} props={props} />}
        <div className="bg-host">
          <Ronny talking={!!talk} />
          {talk && !cardsTalk && <div key={talk} className="bg-bubble" style={{ maxWidth: bubbleWidth(talk) }}>{talk}</div>}
        </div>
        <DoneRow view={shown} props={props} />
        <Reactions props={props} sound={sound} />
      </div>
      <div className="bg-grain" />
      {wipe && <div key={wipe.n} className={`bg-wipe ${wipe.quick ? 'bg-wipe-quick' : ''}`} aria-hidden><i /><i /><i /></div>}
      {view.paused && (
        <div className="bg-paused">
          <div className="bg-paused-card">
            <div className="bg-display" style={{ fontSize: '6em' }}>{props.t(view.paused === 'players' ? 'paused_players' : 'paused')}</div>
            {view.paused === 'players' && <div style={{ fontSize: '2.4em' }}>{props.t('paused_players_sub')}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Even lines without an empty half: as wide as its text needs in as few lines as fit */
function bubbleWidth(text: string): string {
  const lines = Math.ceil(text.length / 44);
  return `${Math.min(27, (text.length / lines) * 0.57 + 4.4).toFixed(1)}em`;
}

function Scene(p: SceneProps) {
  const { view } = p;
  switch (view.phase) {
    case 'opening': return <Opening {...p} />;
    case 'intro': return view.beat === 0 ? <RoundTitle {...p} /> : <Explain {...p} />;
    case 'announce': return <Announce {...p} />;
    case 'standings': return <Standings {...p} />;
    case 'ceremony': return view.beat === 0 ? <Awards {...p} /> : <Podium {...p} />;
    case 'over': return <Podium {...p} />;
    default:
      switch (view.data?.kind) {
        case 'scale': return <ScaleScene {...p} data={view.data} />;
        case 'who': return <WhoScene {...p} data={view.data} />;
        case 'blitz': return <BlitzScene {...p} data={view.data} />;
        case 'rank': return <RankScene {...p} data={view.data} />;
        default: return null;
      }
  }
}

function TopRow({ view, props }: { view: BgView; props: Props }) {
  const { t, serverTime } = props;
  const now = useNow(serverTime);
  const left = view.phase === 'clue' || view.phase === 'answer' ? timeLeft(view, now) : null;
  const urgent = !!left && left.s <= (view.data?.kind === 'blitz' ? 3 : 5);
  return (
    <div className="bg-top">
      <div className="bg-plan">
        {view.plan.map((type, i) => (
          <span key={i} className={`bg-plan-dot ${i < view.round ? 'is-past' : i === view.round ? 'is-now' : ''} ${i === view.plan.length - 1 ? 'is-finale' : ''}`}>
            <Emo>{TYPE_ICON[type]}</Emo>
          </span>
        ))}
        {view.data && view.steps > 1 && <span className="bg-top-label">{t('question', { n: view.step + 1, total: view.steps })}</span>}
        {view.finale && view.phase !== 'standings' && <span className="bg-top-x2">×2</span>}
      </div>
      {left && (
        <div className={`bg-clock ${urgent ? 'is-urgent' : ''}`}>
          <span className="bg-clock-fill" style={{ transform: `translateY(${(1 - left.share) * 100}%)` }} />
          <b key={urgent ? left.s : 'calm'}>{left.s}</b>
        </div>
      )}
    </div>
  );
}

/** Who has already tapped, and where to look */
function DoneRow({ view, props }: { view: BgView; props: Props }) {
  const { t, players } = props;
  if (view.phase !== 'answer' && view.phase !== 'clue') return null;
  const everyone = view.expected.length > 0 && view.expected.every(id => view.done.includes(id));
  // Those who acted and dropped out stay in the row
  const ids = view.players.map(p => p.id).filter(id => view.expected.includes(id) || view.done.includes(id));
  const one = view.phase === 'clue' && view.data?.kind === 'scale' ? nameOf(view, view.data.giver) : null;
  const size = ids.length > 14 ? 2.7 : ids.length > 8 ? 3.2 : 3.9;
  return (
    <div className="bg-done">
      <div className={`bg-look ${everyone ? 'is-all' : ''}`}><Emo>{everyone ? '✔' : '📱'}</Emo>{everyone ? t('all_in') : one ? t('tv_phone_one', { name: one }) : t('tv_phone')}</div>
      {!one && (
        <div className="bg-done-faces" style={{ maxWidth: `${Math.ceil(ids.length / (ids.length > 10 ? 2 : 1)) * (size + 0.55) + 0.5}em` }}>
          {ids.map(id => {
            const done = view.done.includes(id);
            return <Face key={id} view={view} players={players} id={id} size={size} className={done ? 'is-done' : 'is-open'}>{done && <span className="bg-tick"><Emo>✔</Emo></span>}</Face>;
          })}
        </div>
      )}
    </div>
  );
}

/** Stamps the phones send while they wait */
function Reactions({ props, sound }: { props: Props; sound: ShowSound }) {
  const { onCue } = props;
  const [list, setList] = useState<Array<{ n: number; player: string; kind: Reaction }>>([]);
  const n = useRef(0);
  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const off = onCue(cue => {
      if (cue.kind !== 'react') return;
      const { player, kind } = (cue.data ?? {}) as { player: string; kind: Reaction };
      if (!REACTION_ICON[kind]) return;
      const id = ++n.current;
      setList(l => [...l.slice(-9), { n: id, player, kind }]);
      sound.sfx('react', id);
      timers.push(setTimeout(() => setList(l => l.filter(x => x.n !== id)), 2600));
    });
    return () => { off(); timers.forEach(clearTimeout); };
  }, [onCue, sound]);
  return (
    <div className="bg-reactions" aria-hidden>
      {list.map(r => (
        <span key={r.n} className="bg-reaction" style={{ left: `${(r.n * 37) % 90}%`, ['--tilt' as string]: `${((r.n * 37) % 40) - 20}deg` }}>
          <Emo>{REACTION_ICON[r.kind]}</Emo>
          {props.view.players.some(p => p.id === r.player) && <Face view={props.view} players={props.players} id={r.player} size={2.4} />}
        </span>
      ))}
    </div>
  );
}
