import type { PlayerId, Viewer } from '@games/shared';
import type { CluelessData, CluelessView, ExpertData, ExpertView, LiesData, LiesView, RoundView, SwState, SwView } from '../shared/types';
import { awardsOf, bestVotes, doneList, expected, isFinale, noticed, speakerOf, variantOf } from './engine';

/*
 * What one seat may see. The secret word, who is clueless, which statement is the lie and the
 * smuggled words leave the server only with their reveal (or for the player they belong to).
 */

function cluelessView(s: SwState, d: CluelessData, me: PlayerId | null): CluelessView {
  const p = s.phase;
  const revealing = p === 'reveal' || p === 'guess' || p === 'verdict';
  const truth = (p === 'reveal' && s.beat >= 2) || p === 'guess' || p === 'verdict';
  const started = !['roundIntro', 'explain'].includes(p);
  const votes: Record<PlayerId, PlayerId[]> = {};
  if (revealing) for (const [voter, list] of Object.entries(d.votes)) for (const id of list) (votes[id] ??= []).push(voter);
  return {
    kind: 'clueless',
    category: started ? d.category : '',
    count: d.clueless.length,
    passes: d.passes,
    mine: me && started && s.players.some(x => x.id === me) ? (d.clueless.includes(me) ? { clueless: true } : { clueless: false, word: d.word }) : null,
    order: d.order,
    turn: d.turn,
    speaker: p === 'speak' ? speakerOf(d) : null,
    myVote: me ? d.votes[me] ?? [] : [],
    votes: revealing ? votes : null,
    accused: revealing && (truth || s.beat >= 1) ? d.accused : null,
    clueless: truth ? d.clueless : null,
    caught: truth ? d.caught : null,
    options: p === 'guess' || (p === 'verdict' && d.caught.length > 0) ? d.options : null,
    myGuess: me ? d.guesses[me] ?? null : null,
    word: p === 'verdict' ? d.word : null,
    guesses: p === 'verdict' ? d.guesses : null,
  };
}

function liesView(s: SwState, d: LiesData, me: PlayerId | null): LiesView {
  const p = s.phase;
  const seat = p === 'hotseat' || (p === 'reveal' && s.beat < 9) ? d.seats[d.current] : undefined;
  const votes: Record<number, PlayerId[]> = {};
  if (seat && p === 'reveal') for (const [id, i] of Object.entries(d.votes)) (votes[i] ??= []).push(id);
  const stamps = (seat?.texts ?? []).map((_, i) => {
    if (p !== 'reveal' || s.beat < 1) return null;
    if (s.beat === 1) return i === d.firstTrue ? false : null;
    return i === seat!.lie;
  });
  return {
    kind: 'lies',
    topic: ['roundIntro', 'explain'].includes(p) ? '' : d.topic,
    hint: d.hint,
    writing: d.writing,
    my: me && p === 'write' ? { texts: d.drafts[me] ?? [], sent: d.sent.includes(me) } : null,
    seat: seat ? { author: seat.author, topic: seat.topic, texts: seat.texts, index: d.current, total: d.seats.length } : null,
    myLie: seat && me === seat.author ? seat.lie : null,
    myVote: me && seat ? d.votes[me] ?? null : null,
    votes: p === 'reveal' && seat ? votes : null,
    stamps,
    points: p === 'reveal' && s.beat === 2 ? d.points : null,
  };
}

function expertView(s: SwState, d: ExpertData, me: PlayerId | null): ExpertView {
  const p = s.phase;
  const hidden = ['roundIntro', 'explain'].includes(p);
  const revealed = p === 'reveal' && s.beat >= 1;
  const counts = d.desks.map(x => bestVotes(d, x.id).length);
  const expert = !!me && d.desks.some(x => x.id === me);
  return {
    kind: 'expert',
    term: hidden ? '' : d.term,
    desks: d.desks.map((x, i) => ({
      id: x.id,
      ready: x.ready,
      talked: x.talked,
      mine: me === x.id && !hidden ? x.words.map(word => ({ word, said: x.said.includes(word) })) : null,
      options: p === 'vote' && !!me && !expert && x.talked ? x.options : null,
      votes: revealed ? bestVotes(d, x.id) : null,
      winner: revealed ? counts[i] > 0 && counts[i] === Math.max(...counts) : null,
      words: p === 'reveal' && s.beat >= i + 2 && x.talked
        ? x.words.map(word => ({ word, said: x.said.includes(word), by: noticed(d, x, word) }))
        : null,
    })),
    current: d.current,
    myVote: me ? d.votes[me] ?? null : null,
    points: p === 'reveal' && s.beat >= 1 ? d.points : null,
  };
}

export function viewFor(s: SwState, viewer: Viewer): SwView {
  const me = viewer === 'tv' || viewer === 'spectator' ? null : viewer;
  const d = s.data;
  let data: RoundView | null = null;
  if (d?.kind === 'clueless') data = cluelessView(s, d, me);
  else if (d?.kind === 'lies') data = liesView(s, d, me);
  else if (d?.kind === 'expert') data = expertView(s, d, me);
  // Points only show up with the standings, not while the reveals are still running
  const settled = s.phase === 'podium' || s.phase === 'over';
  return {
    screenMode: s.config.screenMode,
    players: s.players.map(p => ({ ...p, offline: s.offline[p.id] !== undefined, away: s.away.includes(p.id) })),
    scores: settled ? s.scores : Object.fromEntries(s.players.map(p => [p.id, (s.scores[p.id] ?? 0) - (s.gains[p.id] ?? 0)])),
    gains: s.phase === 'standings' ? s.gains : null,
    plan: s.plan,
    round: s.round,
    finale: isFinale(s),
    phase: s.phase,
    beat: s.beat,
    startsAt: s.startsAt,
    deadline: s.deadline,
    phaseMs: s.phaseMs,
    phaseAt: s.phaseAt,
    paused: s.paused,
    done: doneList(s),
    expected: expected(s, true),
    variant: variantOf(s),
    data,
    awards: s.phase === 'awards' ? awardsOf(s) : null,
    musicBy: s.musicBy,
    me,
  };
}
