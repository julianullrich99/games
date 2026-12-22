import { useEffect, useMemo, type ReactNode } from 'react';
import type { PlayerId } from '@games/shared';
import { SCALE_BANDS } from '../shared/scoring';
import type { BlitzView, BgView, RankView, ScaleView, WhoView } from '../shared/types';
import type { SceneProps } from './Tv';
import { ART, Blob, Burst, Emo, Face, Riso, Strip, fit, nameOf, useAfter } from './parts';

/* The TV's four round types: the question, and the reveal in its beats. */

// ── Gradmesser ──────────────────────────────────────────────────────────────

/** Flags on the strip: lanes above each other; a crowded spot fans out to both sides, the pins lean */
function plantFlags(guesses: Record<PlayerId, number>, lanes: number, gap: number): Array<{ id: PlayerId; at: number; x: number; lane: number }> {
  const sorted = Object.entries(guesses).sort((a, b) => a[1] - b[1]).map(([id, at], i) => ({ id, at, x: at, lane: i % lanes }));
  for (let lane = 0; lane < lanes; lane++) {
    const row = sorted.filter(f => f.lane === lane);
    // Push apart, evenly in both directions, a few times
    for (let round = 0; round < 40; round++) {
      let moved = false;
      for (let i = 1; i < row.length; i++) {
        const miss = gap - (row[i].x - row[i - 1].x);
        if (miss > 0.01) { row[i - 1].x -= miss / 2; row[i].x += miss / 2; moved = true; }
      }
      if (row.length) {
        row[0].x = Math.max(0, row[0].x);
        row[row.length - 1].x = Math.min(100, row[row.length - 1].x);
      }
      if (!moved) break;
    }
  }
  return sorted;
}

const STRIP_EM = 70;

export function ScaleScene({ view, props, sound, data }: SceneProps & { data: ScaleView }) {
  const { t, players } = props;
  const reveal = view.phase === 'reveal';
  const beat = reveal ? view.beat : -1;
  const n = Object.keys(data.guesses ?? {}).length;
  const lanes = n > 12 ? 4 : n > 5 ? 3 : 2;
  const size = n > 12 ? 2.7 : n > 5 ? 3.3 : 4.4;
  const nameEm = n > 12 ? 1.05 : n > 5 ? 1.35 : 1.8;
  const laneEm = size + nameEm * 1.25 + 0.25;
  const flags = useMemo(() => (data.guesses ? plantFlags(data.guesses, lanes, ((n > 12 ? 5.6 : n > 5 ? 7.6 : 11) / STRIP_EM) * 100) : []), [data.guesses, lanes, n]);
  const opened = useAfter(1500, beat >= 1 ? data.id : 'no') && beat >= 1;
  const best = Object.values(data.guesses ?? {}).some(g => data.target !== null && Math.abs(g - data.target) <= SCALE_BANDS[0].max);

  useEffect(() => { if (beat === 0) flags.forEach((_, i) => sound.sfx('flag', i, 350 + i * 220)); /* once per beat */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat]);
  useEffect(() => { if (beat === 1) sound.sfx('search'); }, [beat, sound]);
  useEffect(() => { if (opened && beat === 1) { sound.sfx('open'); if (best) sound.sfx('bull', 0, 250); } }, [opened, beat, best, sound]);
  useEffect(() => { if (beat === 2) sound.sfx('points', 3); }, [beat, sound]);

  const giver = nameOf(view, data.giver);
  return (
    <div className={`bg-scale ${reveal ? 'is-reveal' : ''} ${n > 12 ? 'is-many' : ''} ${opened ? 'is-open' : ''}`}>
      <div className="bg-scale-top">
        {view.phase === 'clue' ? (
          <div className="bg-thinking">
            <Face view={view} players={players} id={data.giver} size={9} className="bg-wobble" />
            <div>
              <div className="bg-display" style={{ fontSize: `${fit(`${t('clue_wait', { name: giver })} ....`, 4.6, 58, 1)}em` }}>{t('clue_wait', { name: giver })}<span className="bg-dots"><i /><i /><i /></span></div>
              <div className="bg-thinking-sub">{t('clue_wait_sub')}</div>
            </div>
          </div>
        ) : (
          <div className="bg-clue">
            <Face view={view} players={players} id={data.giver} size={reveal ? 4.6 : 6.5}>
              {data.points && <Stamp n={data.points[data.giver] ?? 0} />}
            </Face>
            <div className="bg-clue-word">
              <small>{t('clue_from', { name: giver })}</small>
              <Riso style={{ fontSize: `${fit(data.clue ?? t('clue_none'), reveal ? 5 : 9.5, 62, 1, 0.64)}em` }}>{data.clue ?? t('clue_none')}</Riso>
            </div>
          </div>
        )}
      </div>

      <div className="bg-scale-strip">
        <Strip>
          <Target target={opened ? data.target : null} />
          {beat === 1 && !opened && <span className="bg-search" />}
          {opened && data.target !== null && <Burst x={data.target} y={50} pieces={best ? 40 : 18} />}
          {flags.map((f, i) => {
            const height = 0.6 + f.lane * laneEm;
            const off = data.target === null ? 99 : Math.abs(f.at - data.target);
            const lean = ((f.x - f.at) / 100) * STRIP_EM;
            return (
              <span key={f.id} className={`bg-flag ${opened && off > 25 ? 'is-far' : ''}`} style={{ left: `${f.at}%`, animationDelay: `${0.35 + i * 0.22}s`, zIndex: 10 - f.lane }}>
                <svg className="bg-flag-pin" style={{ height: `${height + 5}em` }} viewBox={`-20 0 40 ${height + 5}`} preserveAspectRatio="none" overflow="visible">
                  <line x1={0} y1={height + 5} x2={lean} y2={0} />
                  <circle cx={0} cy={height + 5} r=".55" />
                </svg>
                <span className="bg-flag-head" style={{ bottom: `${height + 4.6}em`, marginLeft: `${lean}em` }}>
                  <Face view={view} players={players} id={f.id} size={size}>{data.points && <Stamp n={data.points[f.id] ?? 0} delay={i * 0.06} />}</Face>
                  <b className={n > 5 && nameOf(view, f.id).length > 12 ? 'is-long' : ''} style={{ fontSize: `${fit(nameOf(view, f.id), n > 5 && nameOf(view, f.id).length > 12 ? (n > 12 ? 0.92 : 1.1) : nameEm, n > 12 ? 7 : n > 5 ? 9.4 : 13, n > 5 ? 2 : 1)}em` }}>{nameOf(view, f.id)}</b>
                </span>
              </span>
            );
          })}
        </Strip>
        <Blob icon={data.left.icon} ink="pink" size={11.5} shape={0} className="bg-pole-l" />
        <Blob icon={data.right.icon} ink="blue" size={11.5} shape={2} className="bg-pole-r" />
        <b className="bg-pole-text is-l" style={{ fontSize: `${fit(data.left.text, 3.7, 36, 1)}em` }}>{data.left.text}</b>
        <b className="bg-pole-text is-r" style={{ fontSize: `${fit(data.right.text, 3.7, 36, 1)}em` }}>{data.right.text}</b>
      </div>
    </div>
  );
}

/** The hidden spot tears open: rings of points around it */
export function Target({ target, plain = false }: { target: number | null; plain?: boolean }) {
  if (target === null) return null;
  return (
    <span className={`bg-target ${plain ? 'is-plain' : ''}`}>
      {[...SCALE_BANDS].reverse().map(b => {
        const from = Math.max(0, target - b.max), to = Math.min(100, target + b.max);
        return <span key={b.points} className="bg-band" data-p={b.points} style={{ left: `${from}%`, width: `${to - from}%`, transformOrigin: `${((target - from) / (to - from)) * 100}% 50%` }} />;
      })}
      <span className="bg-target-star" style={{ left: `${target}%` }}><b>{SCALE_BANDS[0].points}</b></span>
      {SCALE_BANDS.slice(1).flatMap((b, i) => {
        const mid = (b.max + SCALE_BANDS[i].max) / 2;
        return [target - mid, target + mid].filter(x => x > 1.5 && x < 98.5).map(x => <b key={`${b.points}${x}`} className="bg-band-n" style={{ left: `${x}%` }}>{b.points}</b>);
      })}
    </span>
  );
}

export function Stamp({ n, delay = 0 }: { n: number; delay?: number }) {
  return <span className={`bg-stamp ${n > 0 ? '' : 'is-zero'}`} style={{ animationDelay: `${0.15 + delay}s` }}>{n > 0 ? `+${n}` : '0'}</span>;
}

// ── Wer kennt wen ───────────────────────────────────────────────────────────

export function WhoScene({ view, props, sound, data }: SceneProps & { data: WhoView }) {
  const { t, players } = props;
  const reveal = view.phase === 'reveal';
  const beat = reveal ? view.beat : -1;
  const silent = reveal && view.beats === 1;
  const found = useAfter(1900, beat >= 1 ? data.id : 'no') && beat >= 1;
  const name = nameOf(view, data.subject);
  const guesses = Object.entries(data.guesses ?? {});
  const right = guesses.filter(([, g]) => g === data.answer).length;
  useEffect(() => { if (beat === 0) guesses.slice(0, 12).forEach((_, i) => sound.sfx('flag', i, 200 + i * 90)); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat]);
  useEffect(() => { if (beat === 1) sound.sfx('drumroll'); }, [beat, sound]);
  useEffect(() => { if (found && beat === 1) { sound.sfx('stamp'); sound.sfx(right ? 'hit' : 'miss', 0, 220); } }, [found, beat, right, sound]);
  useEffect(() => { if (beat === 2) sound.sfx('points', 3); }, [beat, sound]);
  const faceEm = guesses.length > 14 ? 2.4 : guesses.length > 8 ? 3.1 : 3.8;
  return (
    <div className={`bg-who ${reveal ? 'is-told' : ''} ${found ? 'is-found' : ''}`}>
      <div className="bg-qzone"><h1 className="bg-question" style={{ fontSize: `${questionEm(data.q)}em` }}>{highlight(data.q, name)}</h1></div>
      <div className="bg-who-star">
        <span className="bg-spot" />
        <Face view={view} players={players} id={data.subject} size={15} className={view.phase === 'answer' ? 'bg-bob' : ''}>
          {data.points && <Stamp n={data.points[data.subject] ?? 0} />}
        </Face>
        <b className="bg-tape" style={{ fontSize: `${fit(name, 3, 20, 1)}em` }}>{name}</b>
        {silent && <div className="bg-who-silent">{t('who_silent', { name })}</div>}
      </div>
      <div className="bg-options">
        {data.options.map((o, i) => (
          <div key={i} className={`bg-option bg-option-${i} ${found && data.answer === i ? 'is-right' : ''} ${found && data.answer !== i ? 'is-wrong' : ''}`}>
            <Blob icon={o.icon} ink={(['pink', 'yellow', 'blue', 'paper'] as const)[i]} size={reveal ? 5.4 : 7.4} shape={i} />
            <b style={{ fontSize: `${reveal ? fit(o.text, 2.6, 20, 2, 0.62) : fit(o.text, 3.4, 18.2, 2, 0.6)}em` }}>{o.text}</b>
            <span className="bg-option-faces">
              {guesses.filter(([, g]) => g === i).map(([id], k) => (
                <Face key={id} view={view} players={players} id={id} size={faceEm} className="bg-fly" style={{ animationDelay: `${0.2 + k * 0.09}s` }}>
                  {data.points && (data.points[id] ?? 0) > 0 && <Stamp n={data.points[id]} />}
                </Face>
              ))}
            </span>
            {found && data.answer === i && <span className="bg-true">{t('who_right')}</span>}
          </div>
        ))}
        {beat === 1 && !found && <span className="bg-beam" />}
      </div>
    </div>
  );
}

/** One big line, or two smaller ones that still fit the row */
const questionEm = (q: string) => Math.max(fit(q, 5.2, 86, 1, 0.58), fit(q, 2.75, 80, 2, 0.58));

function highlight(text: string, name: string): ReactNode {
  const at = text.indexOf(name);
  return at < 0 ? text : <>{text.slice(0, at)}<mark>{name}</mark>{text.slice(at + name.length)}</>;
}

// ── Mehrheits-Blitz ─────────────────────────────────────────────────────────

export function BlitzScene({ view, props, sound, data }: SceneProps & { data: BlitzView }) {
  const { t, players } = props;
  const reveal = view.phase === 'reveal' && !!data.votes;
  const ran = useAfter(1000, reveal ? data.id : 'no') && reveal;
  const stamped = useAfter(1700, reveal ? data.id : 'no') && reveal;
  const side = (s: 'a' | 'b') => Object.entries(data.votes ?? {}).filter(([, v]) => v === s).map(([id]) => id);
  const a = side('a'), b = side('b');
  const total = a.length + b.length;
  useEffect(() => { if (reveal && total) { sound.sfx('run', 0, 60); sound.sfx('tug', 0, 780); } }, [reveal, total, sound]);
  useEffect(() => { if (stamped) { sound.sfx('stamp'); sound.sfx(data.winner === 'none' ? 'miss' : 'hit', 0, 80); } }, [stamped, data.winner, sound]);
  // The seam moves towards the smaller side, but never swallows it
  const share = ran && total ? Math.max(0.27, Math.min(0.73, a.length / total)) : 0.5;
  const wins = (s: 'a' | 'b') => data.winner === s || data.winner === 'both';
  const verdict = !total ? t('nobody') : data.winner === 'both' ? t('tie') : data.winner === 'none' ? t('no_minority') : t(data.minority ? 'minority' : 'majority');
  const half = (s: 'a' | 'b', ids: PlayerId[]) => {
    const label = data[s];
    const width = 96 * (s === 'a' ? share : 1 - share);
    const faceEm = ids.length > 12 ? 3.1 : ids.length > 6 ? 3.8 : 5;
    const per = Math.max(3, Math.floor((width - 5) / (faceEm + 0.7)));
    return (
      <div className={`bg-half is-${s} ${stamped && !wins(s) ? 'is-out' : ''} ${stamped && wins(s) ? 'is-in' : ''}`}
        style={{ transform: `translateX(${(s === 'a' ? (share - 0.5) * 48 : (share - 0.5) * 48)}em)` }}>
        <div className="bg-half-label" style={{ transform: `scale(${width < 38 ? 0.72 : 1})` }}>
          <span className="bg-half-pic"><Emo className="bg-half-icon">{label.icon}</Emo>{ran && <span className="bg-half-n">{ids.length}</span>}</span>
          <b style={{ fontSize: `${fit(label.text, 6, 39, 2, 0.62)}em` }}>{label.text}</b>
        </div>
        {reveal && (
          <div className="bg-half-crowd" style={{ maxWidth: `${per * (faceEm + 0.7)}em` }}>
            {ids.map((id, i) => <Face key={id} view={view} players={players} id={id} size={faceEm} className={`bg-run is-${s}`} style={{ animationDelay: `${i * 0.05}s` }} />)}
          </div>
        )}
      </div>
    );
  };
  return (
    <div className={`bg-blitz ${data.minority ? 'is-minority' : ''}`}>
      <div className="bg-blitz-a" style={{ transform: `translateX(${(share - 1) * 100}%)` }} />
      {half('a', a)}
      {half('b', b)}
      <div className="bg-blitz-seam" style={{ transform: `translateX(${(share - 0.5) * 96}em)` }}>{!reveal && <span>{t('or')}</span>}</div>
      {!reveal && <div className={`bg-blitz-task ${data.minority ? 'is-min' : ''}`}>{t(data.minority ? 'blitz_task_min' : 'blitz_task')}</div>}
      {stamped && (
        <div className={`bg-verdict ${data.winner === 'a' ? 'is-a' : data.winner === 'b' ? 'is-b' : ''}`}>
          <b>{verdict}</b>{data.winner !== 'none' && <span>+{view.finale ? 2 : 1}</span>}
        </div>
      )}
    </div>
  );
}

// ── Ranking ─────────────────────────────────────────────────────────────────

export function RankScene({ view, props, sound, data }: SceneProps & { data: RankView }) {
  const { t, players, lang } = props;
  const reveal = view.phase === 'reveal';
  const last = reveal && view.beat === view.beats - 1;
  const shownCount = data.solution?.filter(x => x !== null).length ?? 0;
  const count = data.items.length;
  useEffect(() => {
    if (!shownCount || last) return;
    sound.sfx(shownCount === count ? 'first' : 'print', shownCount * 2);
  }, [shownCount, count, last, sound]);
  useEffect(() => { if (last && data.points) sound.sfx('points', 4); }, [last, data.points, sound]);
  const solo = data.solo;
  const winners = Object.entries(data.points ?? {}).sort((a, b) => b[1] - a[1]);
  const small = winners.length > 10;
  const large = winners.length <= 6;
  return (
    <div className={`bg-rank ${reveal ? 'is-reveal' : ''}`}>
      <div className="bg-qzone"><h1 className="bg-question" style={{ fontSize: `${questionEm(data.q)}em` }}>{data.q}</h1></div>
      {!reveal ? (
        <>
          <div className="bg-cards">
            {data.items.map((item, i) => (
              <div key={i} className="bg-card" style={{ ['--tilt' as string]: `${[-4, 2.5, -1.5, 4, -3][i]}deg`, animationDelay: `${0.15 + i * 0.12}s` }}>
                <Blob icon={item.icon} ink={(['pink', 'yellow', 'blue', 'yellow', 'pink'] as const)[i]} size={8.5} shape={i} />
                <b style={{ fontSize: `${fit(item.text, 2.5, 14.6, 3, 0.58)}em` }}>{item.text}</b>
              </div>
            ))}
          </div>
          <div className="bg-rank-task">
            {solo ? <><Face view={view} players={players} id={solo} size={4.4} /><b>{t('solo_task', { name: nameOf(view, solo) })}</b></> : <b>{t('rank_task_tv')}</b>}
          </div>
        </>
      ) : !data.solution ? <div className="bg-rank-none"><Blob icon="🤷" size={14} ink="pink" /><b>{t('rank_nobody')}</b></div> : (
        <>
          <ol className="bg-places">
            {data.solution.map((item, place) => (
              <li key={place} className={`bg-place ${item !== null ? 'is-in' : ''} ${place === 0 ? 'is-first' : ''}`}>
                <b className="bg-place-n">{place + 1}</b>
                <span className="bg-place-card">
                  {item !== null && (
                    <span className="bg-place-print">
                      <Emo>{data.items[item].icon}</Emo>
                      <b style={{ fontSize: `${fit(data.items[item].text, 3, 36, 1, 0.6)}em` }}>{data.items[item].text}</b>
                      {data.average && <small>{`Ø ${data.average[item].toLocaleString(lang, { maximumFractionDigits: 1 })}`}</small>}
                    </span>
                  )}
                  {item !== null && <span className="bg-roller" />}
                </span>
              </li>
            ))}
          </ol>
          <div className="bg-rank-side">
            <div className="bg-tape" style={{ fontSize: `${fit(solo ? t('rank_solo', { name: nameOf(view, solo) }) : t('rank_group'), 2.2, 29, 1)}em` }}>{solo ? t('rank_solo', { name: nameOf(view, solo) }) : t('rank_group')}</div>
            {!last ? (
              solo ? <Face view={view} players={players} id={solo} size={15} className="bg-bob"><Emo className="bg-crown">👑</Emo></Face> : <img src={`${ART}/rank.webp`} alt="" />
            ) : (
              <div className={`bg-gains ${small ? 'is-small' : large ? 'is-large' : ''}`}>
                {winners.map(([id, n], i) => (
                  <span key={id} style={{ animationDelay: `${i * 0.07}s` }}>
                    <Face view={view} players={players} id={id} size={small ? 2.3 : large ? 3.9 : 3.2} />
                    <em style={{ fontSize: `${fit(nameOf(view, id), small ? 1.25 : large ? 2.5 : 1.9, small ? 7.6 : 16, small ? 2 : 1)}em` }}>{nameOf(view, id)}</em>
                    <b className={n > 0 ? '' : 'is-zero'}>{n > 0 ? `+${n}` : '0'}</b>
                  </span>
                ))}
              </div>
            )}
          </div>
          {shownCount === count && !last && <Burst x={36} y={26} pieces={30} />}
        </>
      )}
    </div>
  );
}
export type { BgView };
