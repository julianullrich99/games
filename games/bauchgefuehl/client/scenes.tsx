import { useEffect, useMemo, type ReactNode } from 'react';
import type { PlayerId } from '@games/shared';
import { MINORITY_CARD, SOLO_CARD, explainCards } from '../shared/explain';
import { POINTS, RANK_STEP, SCALE_BANDS } from '../shared/scoring';
import { SECONDS, type BgView, type RoundType, type Tempo } from '../shared/types';
import type { SceneProps } from './Tv';
import { ART, AWARD_ICON, Blob, Burst, Emo, Face, Rain, Riso, Strip, TYPE_ICON, fit, nameOf, useAfter } from './parts';

/* The TV's scenes around the questions: titles, explanations, standings, the ceremony. */

export function Opening({ view, props, sound }: SceneProps) {
  useEffect(() => { sound.sfx('title', 0, 500); }, [sound]);
  const word = 'Bauchgefühl';
  return (
    <div className="bg-opening">
      <img className="bg-opening-belly" src="/art/games/bauchgefuehl.webp" alt="" />
      <h1 className="bg-opening-title" aria-label={word}>
        {[...word].map((ch, i) => <span key={i} style={{ animationDelay: `${0.45 + i * 0.09}s`, ['--tilt' as string]: `${((i * 53) % 13) - 6}deg` }}><Riso>{ch}</Riso></span>)}
      </h1>
      <div className="bg-opening-sub bg-tape">{props.t('opening_sub')}</div>
      <div className="bg-opening-cast">
        {view.players.map((p, i) => (
          <span key={p.id} className="bg-cast" style={{ animationDelay: `${2.4 + i * 0.12}s` }}>
            <Face view={view} players={props.players} id={p.id} size={view.players.length > 12 ? 3.4 : 5} />
            <b style={{ fontSize: view.players.length > 12 ? '1.15em' : '1.7em' }}>{p.name}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function RoundTitle({ view, props, sound }: SceneProps) {
  const { t } = props;
  const type = view.plan[view.round];
  useEffect(() => { sound.sfx('round', 0, 250); }, [sound]);
  const title = t(`type_${type}`);
  return (
    <div className="bg-title">
      <img className="bg-title-art" src={`${ART}/${view.finale ? 'finale' : type}.webp`} alt="" />
      <div className="bg-title-round bg-tape">{view.finale ? t('finale') : t('round', { n: view.round + 1, total: view.plan.length })}</div>
      <h1 className="bg-title-name"><Riso style={{ fontSize: `${fit(title, 11, 88, 1, 0.62)}em` }}>{title}</Riso></h1>
      {view.finale
        ? <div className="bg-title-x2"><b>×2</b><span>{t('double')}</span></div>
        : <div className="bg-title-sub">{t(`sub_${type}`)}</div>}
    </div>
  );
}

// ── Explanations ────────────────────────────────────────────────────────────

export function Explain({ view, props, sound }: SceneProps) {
  const type = view.plan[view.round];
  const cards = explainCards(type, view.tempo);
  const n = Math.min(view.beat, cards.length) - 1;
  const card = cards[n];
  useEffect(() => { sound.sfx('points', n); }, [sound, n]);
  return (
    <div className="bg-explain">
      <div className="bg-explain-head">
        <Riso>{props.t(`type_${type}`)}</Riso>
        <span className="bg-explain-steps">{cards.map((c, i) => <i key={i} className={i === n ? 'is-now' : i < n ? 'is-past' : ''}><Emo>{c.icon}</Emo></i>)}</span>
      </div>
      <div className="bg-explain-demo" key={`d${n}`}><Demo type={type} card={n} tempo={view.tempo} /></div>
      <div className="bg-explain-text" key={n}><p style={{ fontSize: `${fit(card.text, 3.7, 40, 6, 0.56)}em` }}>{emphasize(card.text)}</p></div>
    </div>
  );
}

/** The words that matter, marked with ink */
const KEYWORDS = /(genau ein Wort|\p{L}+ Sekunden|(?:einen|zwei|drei|vier|fünf) Punkte?|höchstens \p{L}+|Durchschnitt der anderen|heimlich|vier Antworten|Mehrheit|Minderheit|Gleichstand|Platz eins nach oben|tauschen|Rangliste der Gruppe|letzten Frage|nur Dings|Volltreffer|verboten|den Regler|Fünf Fragen|fünf Karten|versteckt|zwei Plätze)/gu;
function emphasize(text: string): ReactNode {
  return text.split(KEYWORDS).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

const Clock = ({ s }: { s: number }) => <span className="bg-demo-clock"><span className="bg-demo-clock-fill" /><b>{s}</b></span>;
const Plus = ({ n, className = '' }: { n: number | string; className?: string }) => <b className={`bg-plus ${className}`}>+{n}</b>;
const Person = ({ ink, icon, className = '' }: { ink: 'pink' | 'blue' | 'yellow'; icon: string; className?: string }) => <Blob icon={icon} ink={ink} size={5.4} shape={ink.length} className={className} />;

/** A small moving picture of exactly what Ronny is saying */
function Demo({ type, card, tempo }: { type: RoundType; card: number; tempo: Tempo }) {
  const s = SECONDS[tempo];
  switch (`${type}${card}`) {
    case 'scale0': return (
      <div className="bg-demo"><div className="bg-demo-top"><Person ink="pink" icon="🙈" /><Person ink="yellow" icon="👀" className="is-star" /><Person ink="blue" icon="🙈" /></div>
        <Strip className="bg-demo-strip"><span className="bg-demo-secret"><Emo>🎯</Emo></span></Strip></div>);
    case 'scale1': return (
      <div className="bg-demo"><div className="bg-demo-word">Käsefuß</div><div className="bg-demo-row"><s>80</s><s>zwei Wörter</s></div><Clock s={s.clue} /></div>);
    case 'scale2': return (
      <div className="bg-demo"><Strip className="bg-demo-strip"><span className="bg-demo-knob"><Emo>👆</Emo></span></Strip><Clock s={s.scale} /></div>);
    case 'scale3': return (
      <div className="bg-demo"><div className="bg-demo-bands">{[...SCALE_BANDS].reverse().map(b => <i key={b.points} data-p={b.points}>{b.points}</i>)}{SCALE_BANDS.slice(1).map(b => <i key={`r${b.points}`} data-p={b.points}>{b.points}</i>)}</div>
        <div className="bg-demo-row"><Person ink="yellow" icon="💬" /><span className="bg-demo-big">= Ø</span></div></div>);
    case 'who0': return (
      <div className="bg-demo"><Blob icon="🤷" ink="pink" size={14} className="bg-wobble" /><div className="bg-tape" style={{ fontSize: '3em' }}>Dings</div></div>);
    case 'who1': return (
      <div className="bg-demo"><div className="bg-demo-grid"><i /><i className="is-pick"><Emo>🤫</Emo></i><i /><i /></div><div className="bg-demo-row"><Person ink="pink" icon="🤔" /><Person ink="blue" icon="🤔" /><Person ink="yellow" icon="🤔" /></div></div>);
    case 'who2': return <div className="bg-demo"><Clock s={s.who} /></div>;
    case 'who3': return (
      <div className="bg-demo"><div className="bg-demo-row"><Person ink="blue" icon="🤓" /><Plus n={POINTS.whoRight} /></div>
        <div className="bg-demo-row"><Person ink="pink" icon="👑" /><Plus n={POINTS.whoSeen} /><Plus n={POINTS.whoSeen} /><Plus n={POINTS.whoSeen} /><span className="bg-demo-max">max. {POINTS.whoSeenMax}</span></div></div>);
    case 'blitz0': return <div className="bg-demo"><div className="bg-demo-halves"><i><Emo>🍕</Emo></i><i><Emo>🥙</Emo></i><span className="bg-demo-tap"><Emo>👆</Emo></span></div></div>;
    case 'blitz1': return <div className="bg-demo"><Clock s={s.blitz} /></div>;
    case 'blitz2': return (
      <div className="bg-demo"><div className="bg-demo-halves"><i><span className="bg-demo-crowd"><Emo>🙂</Emo><Emo>🙂</Emo><Emo>🙂</Emo></span><Plus n={POINTS.blitz} /></i><i><span className="bg-demo-crowd"><Emo>🙁</Emo></span></i></div></div>);
    case 'blitz3': return <div className="bg-demo"><Blob icon="🙃" ink="yellow" size={17} className="bg-turn" /></div>;
    case 'rank0': return <div className="bg-demo"><div className="bg-demo-cards is-drag">{[1, 2, 3, 4, 5].map(i => <i key={i}><b>{i}</b></i>)}</div></div>;
    case 'rank1': return <div className="bg-demo"><div className="bg-demo-cards is-swap">{[1, 2, 3, 4, 5].map(i => <i key={i}><b>{i}</b></i>)}</div><Clock s={s.rank} /></div>;
    case 'rank2': return <div className="bg-demo"><div className="bg-demo-lists"><span>{[0, 1, 2].map(k => <i key={k}><u /><u /><u /></i>)}</span><Emo>➡</Emo><i className="is-sum"><u /><u /><u /></i></div></div>;
    default: return (
      <div className="bg-demo"><div className="bg-demo-row"><Emo className="bg-demo-check">✔</Emo><Plus n={POINTS.rankMax} /></div><div className="bg-demo-row bg-demo-minus"><span>{RANK_STEP} ↕</span><b>−1</b></div></div>);
  }
}

export function Announce({ view, props, sound }: SceneProps) {
  const { t, players } = props;
  const solo = view.announce === 'solo' && view.data?.kind === 'rank' ? view.data.solo : null;
  useEffect(() => { sound.sfx(solo ? 'first' : 'flip', 0, 150); }, [sound, solo]);
  if (solo) {
    const title = t('solo_title', { name: nameOf(view, solo) });
    return (
      <div className="bg-announce is-solo">
        <img className="bg-announce-art" src={`${ART}/solo.webp`} alt="" />
        <Face view={view} players={players} id={solo} size={13} className="bg-announce-face"><Emo className="bg-crown">👑</Emo></Face>
        <h1 style={{ fontSize: `${fit(title, 8, 84, 1, 0.62)}em` }}><Riso>{title}</Riso></h1>
        <p>{emphasize(SOLO_CARD.text.split('! ').slice(1).join('! ').replaceAll('Dings', nameOf(view, solo)))}</p>
      </div>
    );
  }
  return (
    <div className="bg-announce is-minority">
      <Blob icon="🙃" ink="pink" size={15} className="bg-announce-smile" />
      <h1 className="bg-announce-stop"><Riso>{t('minority_title')}</Riso></h1>
      <div className="bg-announce-flip">{t('minority_sub')}</div>
      <p>{emphasize(MINORITY_CARD.text.split('! ').slice(2).join('! '))}</p>
    </div>
  );
}

// ── Standings ───────────────────────────────────────────────────────────────

const orderBy = (view: BgView, scores: Record<PlayerId, number>, then?: Record<PlayerId, number>) =>
  view.players.map(p => p.id).sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || (then ? (then[b] ?? 0) - (then[a] ?? 0) : 0));
const placeIn = (view: BgView, scores: Record<PlayerId, number>, id: PlayerId) => 1 + view.players.filter(p => (scores[p.id] ?? 0) > (scores[id] ?? 0)).length;

export function Standings({ view, props, sound }: SceneProps) {
  const { t, players } = props;
  const counted = useAfter(1100, view.round);
  const moved = useAfter(2300, view.round);
  const before = useMemo(() => orderBy(view, view.before), [view]);
  const after = useMemo(() => orderBy(view, view.scores, view.before), [view]);
  const change = after.some((id, i) => before[i] !== id);
  useEffect(() => { if (counted) sound.sfx('points', 4); }, [counted, sound]);
  useEffect(() => { if (moved && change) sound.sfx('overtake'); }, [moved, change, sound]);

  const n = view.players.length;
  const cols = n > 10 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const h = Math.min(7.2, 33 / rows);
  const w = cols === 2 ? 42 : 66;
  const scores = counted ? view.scores : view.before;
  const max = Math.max(1, ...Object.values(view.scores));
  return (
    <div className="bg-standings">
      <h1><Riso>{t('standings')}</Riso></h1>
      <div className="bg-rows" style={{ width: `${cols * w + (cols - 1) * 2}em`, height: `${rows * h}em` }}>
        {view.players.map(p => {
          const i = (moved ? after : before).indexOf(p.id);
          const plus = (view.scores[p.id] ?? 0) - (view.before[p.id] ?? 0);
          const up = before.indexOf(p.id) - after.indexOf(p.id);
          return (
            <div key={p.id} className={`bg-row ${moved && up > 0 ? 'is-up' : ''}`} style={{
              width: `${w}em`, height: `${h - 0.6}em`, zIndex: up > 0 ? 2 : 1,
              transform: `translate(${Math.floor(i / rows) * (w + 2)}em, ${(i % rows) * h}em)`,
            }}>
              <span className="bg-row-place" style={{ fontSize: `${Math.min(3.2, h * 0.52)}em` }}>{placeIn(view, moved ? view.scores : view.before, p.id)}</span>
              <span className="bg-row-bar">
                <span className="bg-row-ink" style={{ transform: `scaleX(${0.04 + 0.96 * ((scores[p.id] ?? 0) / max)})` }} />
                <Face view={view} players={players} id={p.id} size={Math.min(4.6, h * 0.74)} />
                <b className="bg-row-name" style={{ fontSize: `${Math.min(2.7, h * 0.46)}em` }}>{p.name}</b>
                {counted && plus > 0 && <span className="bg-row-plus" style={{ fontSize: `${Math.min(2.4, h * 0.42)}em` }}>+{plus}</span>}
                <b className="bg-row-score" style={{ fontSize: `${Math.min(3.3, h * 0.54)}em` }}>{scores[p.id] ?? 0}</b>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Ceremony ────────────────────────────────────────────────────────────────

export function Awards({ view, props, sound }: SceneProps) {
  const { t, players } = props;
  const list = view.awards ?? [];
  useEffect(() => { list.forEach((_, i) => sound.sfx('award', i, 900 + i * 1100)); /* once */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound]);
  return (
    <div className="bg-awards">
      <h1><Riso>{t('awards')}</Riso></h1>
      <div className="bg-award-row">
        {list.map((a, i) => (
          <div key={a.id} className="bg-award" style={{ animationDelay: `${0.8 + i * 1.1}s`, ['--tilt' as string]: `${[-3, 2, -1.5, 3][i]}deg` }}>
            <Blob icon={AWARD_ICON[a.id]} ink={(['yellow', 'pink', 'blue', 'yellow'] as const)[i]} size={6} shape={i} />
            <b className="bg-award-title" style={{ fontSize: `${fit(t(`award_${a.id}`), 2.7, 17.5, 2)}em` }}>{t(`award_${a.id}`)}</b>
            <span className="bg-award-sub">{t(`award_${a.id}_sub`)}</span>
            <Face view={view} players={players} id={a.player} size={7} />
            <b className="bg-award-name" style={{ fontSize: `${fit(nameOf(view, a.player), 2.4, 17.5, 1)}em` }}>{nameOf(view, a.player)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Podium({ view, props, sound }: SceneProps) {
  const { t, players } = props;
  const over = view.phase === 'over';
  const steps = view.podium ?? [];
  const shown = steps.map(s => s.place).join();
  const drum = !over && view.beat === view.beats - 1;
  useEffect(() => {
    if (over) sound.sfx('winner');
    else if (drum) sound.sfx('drumroll');
    else if (shown) sound.sfx('podium');
  }, [sound, over, drum, shown]);
  const winners = steps.find(s => s.place === 1)?.ids ?? [];
  const title = over ? (winners.length > 1 ? t('winners') : t('winner')) : drum ? t('drumroll') : t('finale');
  const list = over ? orderBy(view, view.scores) : [];
  return (
    <div className={`bg-podium ${over ? 'is-over' : ''}`}>
      {over && <span className="bg-rays" />}
      <h1 key={title}><Riso>{title}</Riso></h1>
      <div className="bg-podium-steps">
        {[2, 1, 3].map(place => {
          const step = steps.find(s => s.place === place);
          const ids = step?.ids ?? [];
          // Several on one step: smaller faces, all names
          const size = (place === 1 ? 10 : 7) / Math.max(1, Math.sqrt(ids.length) * 0.95);
          return (
            <div key={place} className={`bg-step bg-step-${place} ${step ? 'is-in' : ''} ${place === 1 && drum ? 'is-drum' : ''}`}>
              <div className={`bg-step-faces ${place === 1 && ids.length === 2 ? 'is-pair' : ids.length > 2 ? 'is-more' : ''}`}>
                {ids.slice(0, 6).map(id => (
                  <span key={id}>
                    <Face view={view} players={players} id={id} size={size}>{place === 1 && ids.length < 3 && <Emo className="bg-crown">👑</Emo>}</Face>
                    <b style={{ fontSize: `${fit(nameOf(view, id), ids.length > 2 ? 1.5 : place === 1 ? 3 : 2.2, ids.length > 2 ? 7.5 : place === 1 && ids.length === 2 ? 11.5 : 15, ids.length > 2 || (place === 1 && ids.length === 2) ? 2 : 1)}em` }}>{nameOf(view, id)}</b>
                  </span>
                ))}
                {ids.length > 6 && <b className="bg-step-more">+{ids.length - 6}</b>}
                {place === 1 && !step && <Emo className="bg-step-q">❔</Emo>}
              </div>
              <div className="bg-step-block"><b>{place}</b>{over && ids[0] && <span>{view.scores[ids[0]] ?? 0} {t('points')}</span>}</div>
            </div>
          );
        })}
      </div>
      {over && (
        <div className={`bg-final ${list.length > 10 ? 'is-long' : ''}`}>
          {list.map((id, i) => (
            <span key={id} style={{ animationDelay: `${2 + i * 0.08}s` }}>
              <b>{placeIn(view, view.scores, id)}</b><Face view={view} players={players} id={id} size={2.2} /><em style={{ fontSize: `${fit(nameOf(view, id), list.length > 10 ? 1.25 : 1.6, 11.6, 1)}em` }}>{nameOf(view, id)}</em><b>{view.scores[id] ?? 0}</b>
            </span>
          ))}
        </div>
      )}
      {over && <><Burst pieces={48} x={36} y={34} /><Rain /></>}
    </div>
  );
}

export { TYPE_ICON };
