import { useLateSync, useStep } from '@games/ui';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FINALE_FACTOR, POINTS, SECONDS, type CluelessView, type ExpertView, type LiesView, type SwView } from '../shared/types';
import { Face, Heads, Polaroid, Shower, Stamp, art, clockOf, fitName, listNames, nameOf, rank, stepOf, typeOf, useNoirBody, useNow, type Props } from './parts';
import { useAudio, useTalk } from './useAudio';

/*
 * The big screen: a film noir in 16:9. Everything is measured in cqw (1 % of the picture's width;
 * the picture is 100 × 56.25), so it looks the same on every TV and never scrolls.
 *   0–7 cqw   case, title of the scene, clock
 *   7–47 cqw  the scene
 *   47–56 cqw Ronny's subtitles
 */

const cq = (n: number) => `${n}cqw`;
const LETTERS = ['A', 'B', 'C'];

export default function Tv(props: Props) {
  const { view } = props;
  const root = useRef<HTMLDivElement>(null);
  useLateSync(root, view.phaseAt, props.serverTime);
  const sound = useAudio(props, 'tv');
  const talk = useTalk(sound);
  useNoirBody();

  const scene = sceneOf(view);
  return (
    <div ref={root} className="sw-tv">
      <Backdrop view={view} />
      <div className="sw-box">
        <Header {...props} />
        <div key={scene} className="sw-scene"><Scene {...props} /></div>
        <Blinds key={`b${scene}`} />
        {view.paused && (
          <div className="sw-pause">
            <span className="sw-title" style={{ fontSize: cq(11) }}>{props.t('paused')}</span>
            {view.paused.reason === 'players' && <span className="sw-type" style={{ fontSize: cq(2.2) }}>{props.t('paused_players')}</span>}
          </div>
        )}
        <Ronny text={talk} />
      </div>
    </div>
  );
}

/** A new scene opens through the venetian blinds; beats within a scene don't */
function sceneOf(v: SwView): string {
  const at = `${v.round}`;
  switch (v.phase) {
    case 'speak': return `${at}:speak`;
    case 'explain': return `${at}:explain`;
    case 'talk': return `${at}:talk${v.beat}`;
    case 'hotseat': return `${at}:seat${v.data?.kind === 'lies' ? v.data.seat?.index : 0}`;
    case 'vote': return v.data?.kind === 'clueless' ? `${at}:lineup` : `${at}:vote`;
    case 'reveal':
      if (v.data?.kind === 'clueless') return v.beat === 0 ? `${at}:lineup` : `${at}:truth`;
      if (v.data?.kind === 'lies') return v.beat === 9 ? `${at}:empty` : `${at}:seat${v.data.seat?.index}`;
      return `${at}:reveal${v.beat < 2 ? 0 : v.beat}`;
    case 'podium': case 'over': return v.phase;
    default: return `${at}:${v.phase}`;
  }
}

const BACKDROP = (v: SwView): string => {
  switch (v.phase) {
    case 'opening': case 'roundIntro': return 'city';
    case 'awards': case 'podium': case 'over': return 'stage';
    case 'secret': case 'write': case 'prep': case 'standings': case 'explain': return 'office';
    case 'talk': return 'stage';
    default: return typeOf(v) === 'expert' ? 'stage' : 'room';
  }
};

function Backdrop({ view }: { view: SwView }) {
  const now = BACKDROP(view);
  return (
    <div className="sw-backdrop" aria-hidden>
      {['city', 'office', 'room', 'stage'].map(n => <div key={n} className={n === now ? 'on' : ''} style={{ backgroundImage: `url(${art(n)})` }} />)}
      <i className="sw-shade" />
      <i className="sw-smoke" /><i className="sw-smoke two" />
    </div>
  );
}

function Blinds() {
  return <div className="sw-blinds" aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.028}s` }} />)}</div>;
}

function Ronny({ text }: { text: string | null }) {
  // Keep the last line while it fades out
  const [last, setLast] = useState('');
  useEffect(() => { if (text) setLast(text); }, [text]);
  return (
    <div className={`sw-ronny ${text ? 'on' : ''}`} aria-live="polite">
      <span className="sw-ronny-fox"><img src={art('ronny')} alt="" /></span>
      <p key={last} style={{ fontSize: cq(last.length > 150 ? 1.75 : last.length > 90 ? 2.05 : 2.4) }}>{last}</p>
    </div>
  );
}

function roundTitle(view: SwView, t: Props['t']): string {
  const type = typeOf(view);
  return t(type === 'clueless' && view.variant.clueless === 2 ? 'round_clueless_two' : `round_${type}`);
}

function Header({ view, t, serverTime }: Props) {
  if (['opening', 'roundIntro', 'awards', 'podium', 'over'].includes(view.phase)) return null;
  return (
    <div className="sw-head">
      <span className="sw-tab">{view.finale ? t('finale') : t('case_of', { n: view.round + 1, total: view.plan.length })}</span>
      <span className="sw-head-title">{roundTitle(view, t)}</span>
      {view.finale && <span className="sw-tab red">×{FINALE_FACTOR}</span>}
      <Clock view={view} serverTime={serverTime} />
    </div>
  );
}

function Clock({ view, serverTime }: { view: SwView; serverTime: () => number }) {
  const now = useNow(serverTime);
  const c = clockOf(view, now);
  if (!c || view.phase === 'secret' || view.phase === 'talk') return null; // the talk has its own big bar
  const urgent = c.running && c.seconds <= 5;
  return (
    <span className={`sw-clock ${urgent ? 'urgent' : ''} ${c.running ? '' : 'wait'}`} role="timer">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="44" className="bg" />
        <circle cx="50" cy="50" r="44" className="fg" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - c.share} transform="rotate(-90 50 50)" />
      </svg>
      <b key={urgent ? c.seconds : 'x'}>{c.seconds}</b>
    </span>
  );
}

function Scene(props: Props) {
  const { view } = props;
  switch (view.phase) {
    case 'opening': return <Opening {...props} />;
    case 'roundIntro': return <RoundIntro {...props} />;
    case 'explain': return <Explain {...props} />;
    case 'standings': return <Standings {...props} />;
    case 'awards': return <Awards {...props} />;
    case 'podium': return <Podium {...props} />;
    case 'over': return <Over {...props} />;
    default:
  }
  const d = view.data;
  if (d?.kind === 'clueless') return <Clueless {...props} d={d} />;
  if (d?.kind === 'lies') return <Lies {...props} d={d} />;
  if (d?.kind === 'expert') return <Expert {...props} d={d} />;
  return null;
}

// ── Opening, case, rules ────────────────────────────────────────────────────

function Opening({ view, players, t }: Props) {
  const n = view.players.length;
  const w = n > 14 ? 7 : n > 10 ? 8 : n > 7 ? 8.2 : 10.5;
  return (
    <div className="sw-col" style={{ paddingTop: 0 }}>
      <h1 className="sw-neon" aria-label="Schwindel">
        {[...'SCHWINDEL'].map((c, i) => <span key={i} className={i === 5 ? 'broken' : ''} style={{ animationDelay: `${0.25 + [3, 0, 6, 1, 8, 4, 2, 7, 5][i] * 0.11}s` }}>{c}</span>)}
      </h1>
      <p className="sw-type sw-fade" style={{ fontSize: cq(2.6), animationDelay: '1.6s' }}>{t('slogan')}</p>
      <div className="sw-row" style={{ marginTop: cq(1), gap: cq(1), maxWidth: cq(n > 14 ? 88 : 92), alignItems: 'flex-start' }}>
        {view.players.map((p, i) => <Polaroid key={p.id} view={view} players={players} id={p.id} w={w} tilt={((i * 47) % 11) - 5} delay={2 + i * (n > 10 ? 0.12 : 0.22)} clip className="sw-throw" />)}
      </div>
    </div>
  );
}

function RoundIntro({ view, t }: Props) {
  const type = typeOf(view);
  const title = roundTitle(view, t);
  return (
    <div className="sw-split" style={{ paddingTop: cq(3) }}>
      <div className="sw-photo sw-throw" style={{ width: cq(46), '--tilt': '-3deg' } as CSSProperties}><i className="sw-clip" /><img src={art(type)} alt="" /></div>
      <div className="sw-stack" style={{ width: cq(40), alignItems: 'flex-start' }}>
        <span className="sw-type sw-slide" style={{ fontSize: cq(2.6), animationDelay: '.25s', color: 'var(--amber)' }}>{t('case_of', { n: view.round + 1, total: view.plan.length })}</span>
        <h2 className="sw-title sw-slide" style={{ fontSize: cq(fitName(title, 40, 8.6, 2, 0.44)), animationDelay: '.4s' }}>{title}</h2>
        <span className="sw-type sw-slide" style={{ fontSize: cq(2.2), animationDelay: '.7s' }}>{t(`sub_${type}`)}</span>
        {view.finale
          ? <Stamp delay={1.1} tilt={-5} className="huge">{t('finale')}: {t('double')}</Stamp>
          : <span className="sw-plan sw-fade" style={{ animationDelay: '1s' }}>{view.plan.map((_, i) => <i key={i} className={i < view.round ? 'past' : i === view.round ? 'now' : ''}>{i + 1}</i>)}</span>}
      </div>
    </div>
  );
}

function Explain({ view, t }: Props) {
  const { step, index, total, art: src } = stepOf(view, t);
  const k = view.finale ? FINALE_FACTOR : 1;
  return (
    <div className="sw-split" key={index}>
      <div className="sw-photo sw-throw" style={{ width: cq(44), '--tilt': `${index % 2 ? 2 : -2}deg` } as CSSProperties}><i className="sw-clip" /><img src={src} alt="" /></div>
      <div className="sw-paper sw-slide" style={{ width: cq(43), minHeight: cq(28) }}>
        <span className="sw-type" style={{ fontSize: cq(1.7), opacity: 0.7 }}>{t('rule_of', { n: index + 1, total })}</span>
        <h2 className="sw-title" style={{ fontSize: cq(step.points ? 4.4 : step.title.length > 60 ? 4.1 : step.title.length > 42 ? 4.7 : 5.4) }}>{step.title}</h2>
        {step.points && (
          <ul className="sw-loot">
            {step.points.map((p, i) => <li key={p.for} className="sw-slide" style={{ animationDelay: `${0.4 + i * 0.45}s` }}><b className="sw-coin">+{p.n}</b>{k > 1 && <b className="sw-double">×{k}</b>}<span>{p.for}</span></li>)}
          </ul>
        )}
        <span className="sw-dots">{Array.from({ length: total }, (_, i) => <i key={i} className={i <= index ? 'on' : ''} />)}</span>
      </div>
    </div>
  );
}

/** Who is done and who the room waits for (every name readable) */
function Missing({ view, players, compact = false }: Props & { compact?: boolean }) {
  const n = view.expected.length;
  const per = n > 10 ? Math.ceil(n / 2) : Math.max(1, n);
  const gap = n > 10 ? 0.7 : 1.1;
  const w = Math.min(n > 14 ? 8.4 : 13, 91 / per - gap);
  return (
    <div className="sw-row sw-missing" style={{ gap: cq(gap), maxWidth: cq(per * (w + gap) + 0.2), marginTop: compact ? cq(1) : 0 }}>
      {view.expected.map(id => {
        const done = view.done.includes(id);
        const name = nameOf(view, id);
        return (
          <span key={id} className={done ? 'done' : ''} style={{ width: cq(w) }}>
            <span className="sw-missing-head" style={{ width: cq(n > 14 ? 3.6 : 4.4) }}><Face view={view} players={players} id={id} />{done && <i>✓</i>}</span>
            <b style={{ fontSize: cq(fitName(name, w - 0.4, 1.6, 2, 0.58)) }}>{name}</b>
          </span>
        );
      })}
    </div>
  );
}

const Phone = ({ children, delay = 0 }: { children: ReactNode; delay?: number }) => <span className="sw-phone sw-fade" style={{ animationDelay: `${delay}s` }}><i />{children}</span>;

// ── The clueless one ────────────────────────────────────────────────────────

function Clueless(props: Props & { d: CluelessView }) {
  const { view, players, t, d } = props;
  const crowd = view.expected.length > 10;
  switch (view.phase) {
    case 'secret':
      return (
        <div className={`sw-col ${crowd ? 'crowd' : ''}`} style={{ gap: cq(crowd ? 1 : 1.6) }}>
          <div className="sw-folder sw-throw">
            <span className="sw-type">{t('category')}</span>
            <h2 className="sw-title" style={{ fontSize: cq(Math.min(crowd ? 7 : 9, 78 / Math.max(6, d.category.length) * 1.35)) }}>{d.category}</h2>
            <Stamp delay={0.8} tilt={9} className="corner">{t('secret_title')}</Stamp>
          </div>
          <p className="sw-type sw-fade" style={{ fontSize: cq(2.4), animationDelay: '1s' }}>{t(`secret_count_${d.count}`)}</p>
          <Phone delay={1.2}>{t('look_phone')}</Phone>
          <Missing {...props} />
        </div>
      );
    case 'speak': return <Speak {...props} />;
    case 'vote': return <Lineup {...props} />;
    case 'reveal': return view.beat === 0 ? <Lineup {...props} /> : <Truth {...props} />;
    case 'guess': {
      const who = d.caught ?? [];
      return (
        <div className="sw-split">
          <div className="sw-row" style={{ width: cq(28), gap: cq(1.5) }}>
            {who.map((id, i) => <Polaroid key={id} view={view} players={players} id={id} w={who.length > 1 ? 13 : 20} tilt={i ? 4 : -4} clip className="sw-throw" />)}
          </div>
          <div className="sw-stack" style={{ width: cq(58) }}>
            <h2 className="sw-title" style={{ fontSize: cq(5) }}>{t('guess_title')}</h2>
            <div className="sw-words">{(d.options ?? []).map((o, i) => <span key={o} className="sw-card-in" style={{ animationDelay: `${0.4 + i * 0.12}s`, fontSize: cq(fitName(o, 25, 3.8, 1, 0.45)) }}>{o}</span>)}</div>
          </div>
        </div>
      );
    }
    default: {
      const k = view.finale ? FINALE_FACTOR : 1;
      const guessers = d.caught ?? [];
      const word = d.word ?? '';
      return (
        <div className="sw-col" style={{ gap: cq(1.5) }}>
          <span className="sw-type sw-fade" style={{ fontSize: cq(2.6) }}>{t('word_was')}</span>
          <h2 className="sw-title sw-slam" style={{ fontSize: cq(Math.min(17, 88 / Math.max(5, word.length) * 2)), color: 'var(--amber)', animationDelay: '.9s' }}>{word}</h2>
          <div className="sw-row" style={{ gap: cq(5), marginTop: cq(2), alignItems: 'flex-start' }}>
            {guessers.map(id => {
              const g = d.guesses?.[id];
              const ok = g === word;
              return (
                <div key={id} className="sw-row sw-fade" style={{ gap: cq(2), animationDelay: '1.3s' }}>
                  <Polaroid view={view} players={players} id={id} w={11} tilt={-4} />
                  <div className="sw-stack" style={{ alignItems: 'flex-start' }}>
                    <span className="sw-type" style={{ fontSize: cq(2.6) }}>{g ? `„${g}“` : t('guessed_nothing')}</span>
                    <Stamp tone={ok ? 'green' : 'red'} delay={1.6}>{ok ? t('stamp_right') : t('stamp_wrong')}{ok ? ` +${POINTS.guessed * k}` : ''}</Stamp>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }
  }
}

function Speak({ view, players, t, d }: Props & { d: CluelessView }) {
  const n = d.order.length;
  const pos = d.turn % Math.max(1, n);
  const pass = Math.floor(d.turn / Math.max(1, n)) + 1;
  const two = n > 10; // two rows, name beside the face
  const w = two ? 91 / Math.ceil(n / 2) - 0.6 : Math.min(8.4, 91 / n - 0.6);
  const id = d.speaker;
  return (
    <div className="sw-speak">
      <div className="sw-speak-info">
        <span className="sw-type">{t('category')}</span>
        <h3 className="sw-title" style={{ fontSize: cq(fitName(d.category, 27, 4.6, 2, 0.42)) }}>{d.category}</h3>
        {d.passes > 1 && <span className="sw-type" style={{ marginTop: cq(1.4), color: 'var(--amber)' }}>{t('pass_of', { n: pass, total: d.passes })}</span>}
      </div>
      {id && (
        <div key={d.turn} className="sw-spot">
          <i className="sw-cone" />
          <Polaroid view={view} players={players} id={id} w={two ? 16.5 : 18} tilt={-2} className="sw-throw" />
          <span className="sw-title sw-slide" style={{ fontSize: cq(3.4), marginTop: cq(0.8), animationDelay: '.2s' }}>{t('speak_now')}</span>
        </div>
      )}
      <div className={`sw-order ${two ? 'two' : ''}`} style={{ '--cols': Math.ceil(n / 2) } as CSSProperties}>
        {d.order.map((o, i) => (
          <span key={o} className={i < pos ? 'past' : i === pos ? 'now' : ''} style={{ width: cq(w) }}>
            <Face view={view} players={players} id={o} />
            <b style={{ fontSize: cq(fitName(nameOf(view, o), two ? w - 3.6 : w, two ? 1.45 : 1.6, 2, two ? 0.66 : 0.58)) }}>{nameOf(view, o)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The police lineup: everybody against the wall; first the votes come in secretly, then they land */
function Lineup({ view, players, t, d }: Props & { d: CluelessView }) {
  const ids = view.players.filter(p => !p.away || d.order.includes(p.id)).map(p => p.id);
  const n = ids.length;
  const rows = n > 10 ? 2 : 1;
  const per = Math.ceil(n / rows);
  const w = Math.min(rows > 1 ? 7.6 : 14, 93 / per - 1);
  const tally = view.phase === 'reveal';
  const max = Math.max(1, ...Object.values(d.votes ?? {}).map(v => v.length));
  return (
    <div className="sw-col" style={{ gap: cq(rows > 1 ? 0.6 : 1.4) }}>
      <h2 className="sw-title" style={{ fontSize: cq(rows > 1 ? 4.6 : 6) }}>{tally ? t('votes_in') : t(`vote_clueless_${d.count}`)}</h2>
      <div className="sw-wall">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="sw-wall-row" style={{ gap: cq(1), minHeight: cq(rows > 1 ? 14.5 : 26) }}>
            {ids.slice(r * per, (r + 1) * per).map((id, i) => {
              const votes = d.votes?.[id] ?? [];
              const wait = 0.3 + (r * per + i) * 0.05;
              return (
                <span key={id} className="sw-suspect" style={{ width: cq(w) }}>
                  <Polaroid view={view} players={players} id={id} w={w} tilt={((i * 31) % 5) - 2} dim={tally && !votes.length} className="sw-throw" delay={tally ? 0 : wait}>
                    {!tally && view.done.includes(id) && <i className="sw-voted">✓</i>}
                  </Polaroid>
                  {tally && votes.length > 0 && (
                    <span className="sw-pins">
                      <b className="sw-slam" style={{ fontSize: cq(rows > 1 ? 3 : 4.6), animationDelay: `${0.5 + (votes.length / max) * 1.3}s` }}>{votes.length}</b>
                      {rows === 1 && <Heads view={view} players={players} ids={votes} size={Math.min(2.6, (w * 2) / Math.max(4, votes.length))} delay={0.4} step={1.2 / votes.length} />}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {!tally && rows === 1 && <Phone delay={0.8}>{t('look_phone')}</Phone>}
    </div>
  );
}

function Truth({ view, players, t, d }: Props & { d: CluelessView }) {
  const accused = d.accused ?? [];
  const truth = view.beat >= 2;
  if (!truth) {
    const w = accused.length > 6 ? 11 : accused.length > 3 ? 14 : accused.length > 2 ? 18 : 22;
    return (
      <div className="sw-col" style={{ gap: cq(1.6) }}>
        <h2 className="sw-title" style={{ fontSize: cq(4.6) }}>{accused.length > 3 ? t('accused_n', { n: accused.length }) : t('accused_title')}</h2>
        <div className="sw-row" style={{ gap: cq(2.4) }}>
          {accused.map((id, i) => (
            <span key={id} className="sw-relative">
              <Polaroid view={view} players={players} id={id} w={w} tilt={i % 2 ? 3 : -3} delay={i * 0.12} className="sw-zoom" />
              <Stamp delay={0.7 + i * 0.12} className={accused.length > 6 ? 'over small' : 'over'}>{t('stamp_suspect')}</Stamp>
              <span className="sw-type sw-votes">{t(d.votes?.[id]?.length === 1 ? 'votes_1' : 'votes_n', { n: d.votes?.[id]?.length ?? 0 })}</span>
            </span>
          ))}
        </div>
      </div>
    );
  }
  const clueless = d.clueless ?? [];
  const innocent = accused.filter(id => !clueless.includes(id));
  const nose = [...new Set(clueless.flatMap(id => d.votes?.[id] ?? []))];
  return (
    <div className="sw-split" style={{ gap: cq(3) }} key="truth">
      <div className="sw-stack" style={{ width: cq(clueless.length > 1 ? 54 : 40) }}>
        <h2 className="sw-title sw-fade" style={{ fontSize: cq(4) }}>{t(clueless.length > 1 ? 'truth_2' : 'truth_1')}</h2>
        <div className="sw-row" style={{ gap: cq(3) }}>
          {clueless.map((id, i) => {
            const got = d.caught?.includes(id);
            return (
              <span key={id} className="sw-relative">
                <i className="sw-halo" />
                <Polaroid view={view} players={players} id={id} w={clueless.length > 1 ? 20 : 24} tilt={i ? 4 : -4} className="sw-zoom" delay={0.1 + i * 0.25} />
                <Stamp tone={got ? 'red' : 'green'} delay={0.9 + i * 0.3} className={clueless.length > 1 ? 'over' : 'over big'}>{t(got ? 'stamp_caught' : 'stamp_escaped')}{got ? '' : ` +${POINTS.escaped * (view.finale ? FINALE_FACTOR : 1)}`}</Stamp>
              </span>
            );
          })}
        </div>
      </div>
      <div className="sw-stack" style={{ width: cq(34), alignItems: 'flex-start', gap: cq(2) }}>
        <div className="sw-stack sw-fade" style={{ alignItems: 'flex-start', animationDelay: '1.6s' }}>
          <span className="sw-type" style={{ fontSize: cq(2) }}>{nose.length ? t('good_nose') : t('no_nose')}</span>
          {nose.length > 0 && nose.length <= 6
            ? <span className="sw-namelist">{nose.map(id => <span key={id}><Heads view={view} players={players} ids={[id]} size={3} />{nameOf(view, id)}</span>)}</span>
            : <Heads view={view} players={players} ids={nose} size={4.2} delay={1.7} />}
        </div>
        {innocent.length > 0 && (
          <div className="sw-row sw-fade" style={{ gap: cq(2), animationDelay: '2.1s', justifyContent: 'flex-start' }}>
            {innocent.slice(0, 4).map(id => (
              <span key={id} className="sw-relative"><Polaroid view={view} players={players} id={id} w={innocent.length > 2 ? 6.8 : 9} tilt={3} /><Stamp tone="grey" delay={2.4} className="over small">{t('stamp_innocent')}</Stamp></span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Two truths, one lie ─────────────────────────────────────────────────────

function Lies(props: Props & { d: LiesView }) {
  const { view, players, t, d } = props;
  if (view.phase === 'write') {
    return (
      <div className={`sw-col ${view.expected.length > 10 ? 'crowd' : ''}`} style={{ gap: cq(view.expected.length > 10 ? 1 : 1.4) }}>
        <span className="sw-type sw-fade" style={{ fontSize: cq(2.2) }}>{t('write_title')}</span>
        <h2 className="sw-title sw-slam" style={{ fontSize: cq(Math.min(9.5, 150 / Math.max(8, d.topic.length))), animationDelay: '.3s' }}>{d.topic}</h2>
        {d.hint && <p className="sw-type sw-fade" style={{ fontSize: cq(2), animationDelay: '.9s', maxWidth: cq(76) }}>{d.hint}</p>}
        <div className="sw-row sw-fade" style={{ gap: cq(1.4), animationDelay: '1.1s' }}>
          {[false, false, true].map((lie, i) => <span key={i} className={`sw-mini-card ${lie ? 'lie' : ''}`}>{t(lie ? 'write_rule_lie' : 'write_rule_true')}</span>)}
        </div>
        <Missing {...props} compact />
      </div>
    );
  }
  const seat = d.seat;
  if (!seat) {
    return <Notice title={t('nothing_written')} text={t('nothing_written_sub')} />;
  }
  const reveal = view.phase === 'reveal';
  const done = reveal && view.beat === 2;
  const fooled = seat.texts.reduce((n, _, i) => n + (d.stamps[i] === false ? d.votes?.[i]?.length ?? 0 : 0), 0);
  return (
    <div className="sw-split" style={{ gap: cq(3) }}>
      <div className="sw-stack" style={{ width: cq(25) }}>
        <span className="sw-type" style={{ fontSize: cq(1.8), color: 'var(--amber)' }}>{t('hotseat_title')} · {t('seat_of', { n: seat.index + 1, total: seat.total })}</span>
        <span className="sw-relative">
          <i className="sw-halo" />
          <Polaroid view={view} players={players} id={seat.author} w={20} tilt={-3} clip className="sw-throw" />
          {done && <b className="sw-coin big sw-slam" style={{ animationDelay: '1.5s' }}>+{d.points?.[seat.author] ?? 0}</b>}
        </span>
        <span className="sw-type" style={{ fontSize: cq(1.7), textAlign: 'center' }}>{seat.topic}</span>
      </div>
      <div className="sw-stack" style={{ width: cq(66), gap: cq(1.1) }}>
        <h2 className="sw-title" style={{ fontSize: cq(4) }}>
          {done ? (fooled ? t('fooled_n', { name: nameOf(view, seat.author), n: fooled }) : t('fooled_none', { name: nameOf(view, seat.author) })) : t('which_lie')}
        </h2>
        {seat.texts.map((text, i) => {
          const stamp = d.stamps[i];
          const voters = d.votes?.[i] ?? [];
          return (
            <div key={i} className={`sw-statement sw-card-in ${stamp === true ? 'lie' : stamp === false ? 'true' : ''}`} style={{ animationDelay: `${0.9 + i * 1.1}s` }}>
              <b>{LETTERS[i]}</b>
              <span className="sw-statement-text" style={{ fontSize: cq(text.length > 52 ? 2.35 : text.length > 34 ? 2.8 : 3.2) }}>{text}</span>
              <span className="sw-statement-by">{reveal && voters.length > 0 && <Heads view={view} players={players} ids={voters} size={voters.length > 10 ? 1.7 : voters.length > 5 ? 2.2 : 2.8} />}</span>
              {stamp !== null && stamp !== undefined && <Stamp tone={stamp ? 'red' : 'grey'} className="edge" tilt={stamp ? -7 : 5}>{t(stamp ? 'stamp_lie' : 'stamp_true')}</Stamp>}
            </div>
          );
        })}
        {!reveal && <Tally view={view} />}
      </div>
    </div>
  );
}

/** Votes so far as dots: nobody sees who hesitates */
function Tally({ view }: { view: SwView }) {
  const n = view.done.filter(id => view.expected.includes(id)).length;
  return <span className="sw-tally sw-fade" style={{ animationDelay: '4.6s' }}>{view.expected.map((id, i) => <i key={id} className={i < n ? 'on' : ''} />)}</span>;
}

function Notice({ title, text }: { title: string; text: string }) {
  return <div className="sw-col"><h2 className="sw-title sw-slam" style={{ fontSize: cq(9) }}>{title}</h2><p className="sw-type sw-fade" style={{ fontSize: cq(2.6), animationDelay: '.6s' }}>{text}</p></div>;
}

// ── The fake expert ─────────────────────────────────────────────────────────

const termSize = (term: string, width: number, max: number) => Math.min(max, width / Math.max(4, ...term.split(/[\s-]+/).map(w => w.length)) / 0.42);

function Expert(props: Props & { d: ExpertView }) {
  const { view, players, t, d } = props;
  const k = view.finale ? FINALE_FACTOR : 1;
  if (view.phase === 'prep') {
    return (
      <div className="sw-col" style={{ gap: cq(1.6) }}>
        <span className="sw-type sw-fade" style={{ fontSize: cq(2.2) }}>{t('term_label')}</span>
        <h2 className="sw-title sw-slam" style={{ fontSize: cq(termSize(d.term, 88, 10)), color: 'var(--amber)', animationDelay: '.9s' }}>{d.term}</h2>
        <span className="sw-type sw-fade" style={{ fontSize: cq(1.9), animationDelay: '1.4s', opacity: 0.8 }}>{t('term_fake')}</span>
        <div className="sw-row" style={{ gap: cq(4), marginTop: cq(0.5) }}>
          {d.desks.map((x, i) => (
            <span key={x.id} className="sw-contents">
              {i > 0 && <span className="sw-title sw-fade" style={{ fontSize: cq(5), color: 'var(--red)', animationDelay: '2s' }}>{t('versus')}</span>}
              <span className="sw-relative">
                <Polaroid view={view} players={players} id={x.id} w={14.5} tilt={i ? 4 : -4} delay={1.6 + i * 0.3} clip className="sw-throw" />
                {x.ready && <Stamp tone="green" className="over">{t('expert_ready')}</Stamp>}
              </span>
            </span>
          ))}
        </div>
      </div>
    );
  }
  if (view.phase === 'talk') {
    const desk = d.desks[d.current];
    if (!desk) return null;
    return (
      <div className="sw-split" style={{ gap: cq(4) }}>
        <div className="sw-spot" style={{ position: 'relative', width: cq(32) }}>
          <i className="sw-cone" />
          <Polaroid view={view} players={players} id={desk.id} w={24} tilt={-2} className="sw-throw" />
        </div>
        <div className="sw-stack" style={{ width: cq(52), alignItems: 'flex-start', gap: cq(1.6) }}>
          <span className="sw-type" style={{ fontSize: cq(2.4), color: 'var(--amber)' }}>{t('expert_n', { n: d.current + 1 })} {t('explains')}</span>
          <h2 className="sw-title" style={{ fontSize: cq(termSize(d.term, 50, 8.6)) }}>{d.term}</h2>
          <TalkBar {...props} />
          <span className="sw-row sw-fade" style={{ gap: cq(1), animationDelay: '1s', justifyContent: 'flex-start' }}>
            <span className="sw-case" aria-hidden /><span className="sw-type" style={{ fontSize: cq(2) }}>{t('smuggles')}</span>
          </span>
        </div>
      </div>
    );
  }
  if (view.phase === 'vote') {
    const crowd = view.expected.length > 10;
    return (
      <div className={`sw-col ${crowd ? 'crowd' : ''}`} style={{ gap: cq(crowd ? 1 : 1.4) }}>
        <h2 className="sw-title" style={{ fontSize: cq(5.4) }}>{t('judge_title')}</h2>
        <div className="sw-row" style={{ gap: cq(5) }}>
          <Polaroid view={view} players={players} id={d.desks[0].id} w={crowd ? 9.4 : 13} tilt={-4} className="sw-throw" />
          <div className="sw-stack" style={{ gap: cq(1.4) }}>
            <span className="sw-question sw-slide">{t('judge_best')}</span>
            <span className="sw-question sw-slide" style={{ animationDelay: '.3s' }}>{t('judge_words')}</span>
          </div>
          <Polaroid view={view} players={players} id={d.desks[1]?.id ?? d.desks[0].id} w={crowd ? 9.4 : 13} tilt={4} className="sw-throw" delay={0.15} />
        </div>
        <Phone delay={0.6}>{t('look_phone')}</Phone>
        <Missing {...props} />
      </div>
    );
  }
  // Reveals
  if (view.beat === 9) return <Notice title={t('no_experts')} text={t('no_experts_sub')} />;
  if (view.beat < 2) {
    const shown = view.beat === 1;
    const total = d.desks.reduce((n, x) => n + (x.votes?.length ?? 0), 0);
    const tie = shown && d.desks.every(x => x.winner);
    const lean = !shown || total === 0 ? 0 : (((d.desks[1]?.votes?.length ?? 0) - (d.desks[0].votes?.length ?? 0)) / total) * 9;
    return (
      <div className="sw-col" style={{ gap: cq(1.2) }}>
        <h2 className="sw-title" style={{ fontSize: cq(5) }}>{t('tally_expert')}</h2>
        <div className={`sw-scale ${shown ? '' : 'sway'}`} style={{ '--lean': `${lean}deg` } as CSSProperties}>
          {d.desks.map((x, i) => (
            <span key={x.id} className="sw-pan">
              <span className="sw-relative">
                <Polaroid view={view} players={players} id={x.id} w={17} tilt={i ? 3 : -3} dim={shown && !x.winner} />
                {shown && x.winner && <Stamp delay={0.5} className="over" tone={tie ? 'amber' : 'red'}>{t(tie ? 'stamp_tie' : 'stamp_convincing')} +{(tie ? POINTS.convincingTie : POINTS.convincing) * k}</Stamp>}
              </span>
              {shown && <span className="sw-row" style={{ gap: cq(1), minHeight: cq(5) }}><b className="sw-title sw-slam" style={{ fontSize: cq(5), animationDelay: '.2s' }}>{x.votes?.length ?? 0}</b><Heads view={view} players={players} ids={x.votes ?? []} size={(x.votes?.length ?? 0) > 8 ? 2 : 2.8} /></span>}
            </span>
          ))}
        </div>
      </div>
    );
  }
  const desk = d.desks[view.beat - 2];
  if (!desk) return null;
  return (
    <div className="sw-split" style={{ gap: cq(3) }}>
      <Polaroid view={view} players={players} id={desk.id} w={20} tilt={-3} clip className="sw-throw" />
      <div className="sw-stack" style={{ width: cq(62), gap: cq(1.4) }}>
        <h2 className="sw-title" style={{ fontSize: cq(4.4) }}>{t('suitcase_of', { name: nameOf(view, desk.id) })}</h2>
        {(desk.words ?? []).map((w, i) => {
          const state = !w.said ? 'forgotten' : w.by.length ? 'noticed' : 'smuggled';
          const at = 1 + i * 1.1;
          return (
            <div key={w.word} className={`sw-loot-word sw-flip ${state}`} style={{ animationDelay: `${at}s` }}>
              <b style={{ fontSize: cq(fitName(w.word, 27, 4.6, 1, 0.45)) }}>{w.word}</b>
              <span className="sw-loot-by">{w.by.length > 0 && <Heads view={view} players={players} ids={w.by} size={w.by.length > 6 ? 2 : 2.8} delay={at + 0.3} />}</span>
              <Stamp tone={state === 'smuggled' ? 'green' : state === 'noticed' ? 'red' : 'grey'} delay={at + 0.3} tilt={-3}>{t(`word_${state}`)}{state === 'smuggled' ? ` +${POINTS.smuggled * k}` : ''}</Stamp>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TalkBar({ view, serverTime }: Props) {
  const c = clockOf(view, useNow(serverTime, 250));
  return <span className="sw-talkbar"><i style={{ transform: `scaleX(${c?.share ?? 1})` }} /><b>{c?.seconds ?? SECONDS.talk}</b></span>;
}

// ── Standings: the photos swap places ───────────────────────────────────────

function Standings({ view, players, t }: Props) {
  const after = useStep(1900, view.round);
  const gains = view.gains ?? {};
  const before = rank(view, view.scores);
  const total = Object.fromEntries(view.players.map(p => [p.id, (view.scores[p.id] ?? 0) + (gains[p.id] ?? 0)]));
  const then = rank(view, total);
  const n = view.players.length;
  const cols = n > 10 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const h = Math.min(6.6, 37 / rows);
  const width = cols > 1 ? 44 : 66;
  const max = Math.max(1, ...Object.values(total));
  return (
    <div className="sw-col" style={{ gap: cq(1) }}>
      <div className="sw-row" style={{ gap: cq(2), alignItems: 'baseline' }}>
        <h2 className="sw-title" style={{ fontSize: cq(5) }}>{t('standings')}</h2>
        <span className="sw-type" style={{ fontSize: cq(1.8), opacity: 0.8 }}>{t('after_case', { n: view.round + 1, total: view.plan.length })}</span>
      </div>
      <div className="sw-board" style={{ width: cq(cols > 1 ? 90 : width), height: cq(rows * h) }}>
        {view.players.map(p => {
          const list = after ? then : before;
          const at = list.findIndex(r => r.id === p.id);
          const from = before.findIndex(r => r.id === p.id);
          const to = then.findIndex(r => r.id === p.id);
          const place = list[at].place;
          const up = from - to;
          const x = Math.floor(at / rows) * (width + 2);
          const y = (at % rows) * h;
          return (
            <div key={p.id} className={`sw-board-row ${place === 1 && list[at].score > 0 ? 'lead' : ''} ${after && up > 0 ? 'up' : ''}`}
              style={{ width: cq(width), height: cq(h - 0.5), transform: `translate(${x}cqw, ${y}cqw)`, zIndex: up > 0 ? 2 : 1, fontSize: cq(h * 0.42) }}>
              <i className="sw-board-bar" style={{ transform: `scaleX(${(list[at].score / max) * 0.96})` }} />
              <b className="sw-board-place">{place}</b>
              <Face view={view} players={players} id={p.id} />
              <span className="sw-board-name" style={{ fontSize: cq(fitName(p.name, width - h * 5, h * 0.4, 1, 0.56)) }}>{p.name}</span>
              {(gains[p.id] ?? 0) > 0 && <em className="sw-slam" style={{ animationDelay: '1.2s' }}>+{gains[p.id]}</em>}
              <span className={`sw-board-move ${after && up > 0 ? 'on' : ''}`}>▲</span>
              <b className="sw-board-score">{list[at].score}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── The ceremony ────────────────────────────────────────────────────────────

function Awards({ view, players, t }: Props) {
  const list = view.awards ?? [];
  if (!list.length) return <Notice title={t('awards')} text={t('no_awards')} />;
  return (
    <div className="sw-col" style={{ gap: cq(2) }}>
      <h2 className="sw-title sw-slide" style={{ fontSize: cq(6) }}>{t('awards')}</h2>
      <div className="sw-row" style={{ gap: cq(2), alignItems: 'stretch' }}>
        {list.map((a, i) => (
          <div key={a.id} className="sw-paper sw-award sw-throw" style={{ width: cq(21), animationDelay: `${0.6 + i * 0.6}s`, '--tilt': `${[-2, 1.5, -1, 2][i]}deg` } as CSSProperties}>
            <h3 className="sw-title" style={{ fontSize: cq(fitName(t(`award_${a.id}`), 18, 3.4, 1, 0.43)) }}>{t(`award_${a.id}`)}</h3>
            <span className="sw-row" style={{ gap: cq(0.6) }}>{a.players.map(id => <span key={id} className="sw-award-face" style={{ width: cq(a.players.length > 2 ? 5.4 : a.players.length > 1 ? 7.6 : 11) }}><Face view={view} players={players} id={id} /></span>)}</span>
            <b className="sw-type" style={{ fontSize: cq(a.players.length > 1 ? 1.5 : fitName(nameOf(view, a.players[0]), 17, 2.3, 1)) }}>{listNames(view, a.players, t)}</b>
            <span className="sw-type" style={{ fontSize: cq(1.45), opacity: 0.75 }}>{t(`award_${a.id}_${a.value === 1 ? 1 : 'n'}`, { n: a.value })}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Podium({ view, players, t }: Props) {
  const list = rank(view, view.scores);
  const at = (place: number) => list.filter(r => r.place === place);
  if (view.beat >= 2) return <Champion view={view} players={players} t={t} />;
  return (
    <div className="sw-podium">
      {([[2, 1], [1, 2], [3, 0]] as const).map(([place, beat]) => {
        const who = at(place);
        const on = place > 1 && view.beat >= beat && who.length > 0;
        const w = who.length > 4 ? 6 : who.length > 2 ? 8 : who.length > 1 ? 11 : 16;
        return (
          <div key={place} className={`sw-step p${place}`}>
            {on && <div className="sw-row" style={{ gap: cq(0.8), maxWidth: cq(28) }}>{who.map((r, i) => <Polaroid key={r.id} view={view} players={players} id={r.id} w={w} tilt={i % 2 ? 3 : -3} className="sw-throw" delay={0.4 + i * 0.1} />)}</div>}
            {place === 1 && <span className="sw-title sw-unknown">?</span>}
            <div className="sw-block"><b>{place}</b>{on && <span>{who[0].score} {t(who[0].score === 1 ? 'points_1' : 'points')}</span>}</div>
          </div>
        );
      })}
    </div>
  );
}

function Champion({ view, players, t }: Pick<Props, 'view' | 'players' | 't'>) {
  const first = rank(view, view.scores).filter(r => r.place === 1);
  const w = first.length > 6 ? 9 : first.length > 3 ? 12 : first.length > 1 ? 17 : 20.5;
  return (
    <div className="sw-col sw-champ">
      <i className="sw-rays" />
      <h2 className="sw-neon small sw-fade" style={{ animationDelay: '1.5s' }}>{t(first.length > 1 ? 'champions' : 'champion')}</h2>
      <div className="sw-row" style={{ gap: cq(1.6) }}>
        {first.map((r, i) => <span key={r.id} className="sw-relative"><Polaroid view={view} players={players} id={r.id} w={w} tilt={i % 2 ? 3 : -3} className="sw-zoom gold" delay={1.3 + i * 0.1} /></span>)}
      </div>
      <b className="sw-title sw-fade" style={{ fontSize: cq(4), color: 'var(--amber)', animationDelay: '2s' }}>{first[0]?.score ?? 0} {t('points')}</b>
      <Shower n={70} />
    </div>
  );
}

function Over({ view, players, t }: Props) {
  const list = rank(view, view.scores);
  const first = list.filter(r => r.place === 1);
  const n = list.length;
  const cols = n > 10 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const h = Math.min(5.6, 41 / rows);
  return (
    <div className="sw-split" style={{ gap: cq(3), paddingTop: cq(2) }}>
      <div className="sw-stack" style={{ width: cq(cols > 1 ? 26 : 36) }}>
        <span className="sw-title" style={{ fontSize: cq(cols > 1 ? 3 : 3.8), color: 'var(--amber)', textAlign: 'center' }}>{t(first.length > 1 ? 'champions' : 'champion')}</span>
        <div className="sw-row" style={{ gap: cq(1) }}>{first.slice(0, 6).map((r, i) => <Polaroid key={r.id} view={view} players={players} id={r.id} w={first.length > 2 ? 9 : first.length > 1 ? 12 : cols > 1 ? 19 : 23} tilt={i % 2 ? 3 : -3} className="gold" />)}</div>
      </div>
      <div className="sw-stack" style={{ width: cq(cols > 1 ? 66 : 50), gap: cq(0.8) }}>
        <h2 className="sw-title" style={{ fontSize: cq(3.6) }}>{t('final_result')}</h2>
        <div className="sw-final" style={{ gridTemplateRows: `repeat(${rows}, ${h - 0.4}cqw)`, gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: cq(0.4) }}>
          {list.map((r, i) => (
            <div key={r.id} className={`sw-board-row static sw-slide ${r.place === 1 ? 'lead' : ''}`} style={{ fontSize: cq(h * 0.42), animationDelay: `${i * 0.05}s` }}>
              <b className="sw-board-place">{r.place}</b><Face view={view} players={players} id={r.id} />
              <span className="sw-board-name" style={{ fontSize: cq(fitName(nameOf(view, r.id), (cols > 1 ? 32 : 49) - h * 3.8, h * 0.4, 1, 0.56)) }}>{nameOf(view, r.id)}</span>
              <b className="sw-board-score">{r.score}</b>
            </div>
          ))}
        </div>
      </div>
      <Shower n={26} />
    </div>
  );
}
