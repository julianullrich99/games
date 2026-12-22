import type { PlayerId, Viewer } from '@games/shared';
import type {
  BluffData,
  BluffView,
  Duel,
  DuelAnswerView,
  DuelData,
  DuelView,
  HerdData,
  HerdView,
  MostLikelyData,
  MostLikelyView,
  RoundView,
  SpruchState,
  SpruchView,
} from '../shared/types';
import { doneList, expected } from './engine';

/*
 * What one seat may see. Nobody learns who wrote what before the result phase, and no
 * answer content leaks before its reveal.
 */

const HIDDEN = '';

function herdView(state: SpruchState, d: HerdData, me: PlayerId | null): HerdView {
  const shown = (state.phase === 'reveal' && !d.judging) || state.phase === 'result';
  const result = state.phase === 'result';
  return {
    kind: 'herd',
    promptId: d.prompt.id,
    text: d.prompt.text,
    myAnswer: me ? d.answers[me] ?? null : null,
    groups: shown
      ? [...d.groups]
        .sort((a, b) => a.members.length - b.members.length)
        .map(g => ({ id: g.id, label: g.label, count: g.members.length, members: result ? g.members : null }))
      : null,
    points: result ? d.points : null,
    oddOneOut: result ? d.oddOneOut : null,
    judging: state.phase === 'reveal' && d.judging,
  };
}

function duelAnswer(duel: Duel, side: 'a' | 'b', authors: boolean, votes: boolean, points: boolean): DuelAnswerView {
  const voters = Object.entries(duel.votes).filter(([, v]) => v === side).map(([id]) => id);
  return {
    text: duel.hidden[side] ? HIDDEN : duel.answers[side] ?? null,
    hidden: !!duel.hidden[side],
    author: authors ? duel[side] : null,
    votes: votes ? voters.length : null,
    // Who voted tells who did not write it: only together with the authors
    voters: votes && authors ? voters : null,
    points: points ? duel.points[side] : null,
  };
}

function duelView(state: SpruchState, d: DuelData, me: PlayerId | null): DuelView {
  const who = state.config.duelWhoWroteIt;
  const phase = state.phase;
  const view: DuelView = {
    kind: 'duel',
    pass: d.pass,
    mine: [],
    current: null,
    who: null,
    all: null,
    passPoints: phase === 'authors' ? d.passPoints : null,
    whoWroteIt: who,
  };
  if (me && (phase === 'intro' || phase === 'input')) {
    view.mine = d.duels
      .filter(x => x.a === me || x.b === me)
      .map(x => ({ duelId: x.id, text: x.prompt.text, answer: (x.a === me ? x.answers.a : x.answers.b) ?? null }));
  }
  if (phase === 'vote' || phase === 'result') {
    const duel = d.duels[d.current];
    if (duel) {
      const result = phase === 'result';
      const playable = d.duels.filter(x => x.outcome !== 'skipped');
      view.current = {
        duelId: duel.id,
        index: Math.max(0, playable.indexOf(duel)),
        total: playable.length,
        text: duel.prompt.text,
        a: duelAnswer(duel, 'a', result && !who, result, result && !who),
        b: duelAnswer(duel, 'b', result && !who, result, result && !who),
        outcome: duel.outcome,
        sweep: result ? duel.sweep : null,
        mySide: me === duel.a ? 'a' : me === duel.b ? 'b' : null,
        myVote: me ? duel.votes[me] ?? null : null,
      };
    }
  }
  if (phase === 'whoWroteIt') {
    const item = d.whoWroteIt[d.whoIndex];
    const duel = item && d.duels.find(x => x.id === item.duelId);
    if (item && duel) {
      view.who = {
        index: d.whoIndex,
        total: d.whoWroteIt.length,
        promptId: `${item.duelId}:${item.side}`,
        text: duel.prompt.text,
        answer: duel.answers[item.side] ?? '',
        mine: me === duel[item.side],
        myGuess: me ? item.guesses[me] ?? null : null,
        correct: null,
      };
    }
  }
  if (phase === 'authors') {
    view.all = d.duels
      .filter(x => x.outcome !== 'skipped')
      .map(x => ({ duelId: x.id, text: x.prompt.text, a: duelAnswer(x, 'a', true, true, true), b: duelAnswer(x, 'b', true, true, true), sweep: x.sweep }));
  }
  return view;
}

function bluffView(state: SpruchState, d: BluffData, me: PlayerId | null): BluffView {
  const phase = state.phase;
  const voting = phase === 'vote' || phase === 'reveal' || phase === 'result';
  const shownIds = phase === 'result' ? d.options.map(o => o.id) : phase === 'reveal' ? d.order.slice(0, d.revealed) : [];
  const laughs = new Map<string, number>();
  for (const list of Object.values(d.laughs)) for (const id of list) laughs.set(id, (laughs.get(id) ?? 0) + 1);
  const truthShown = d.options.some(o => o.truth && shownIds.includes(o.id));
  return {
    kind: 'bluff',
    promptId: d.prompt.id,
    text: d.prompt.text,
    myLie: me ? d.lies[me] ?? null : null,
    options: voting
      ? d.options.map(o => {
        const shown = shownIds.includes(o.id);
        return {
          id: o.id,
          text: o.hidden ? HIDDEN : o.text,
          hidden: o.hidden,
          mine: !!me && o.authors.includes(me),
          truth: shown ? o.truth : null,
          decoy: shown ? o.decoy : null,
          authors: shown ? o.authors : null,
          voters: shown ? Object.entries(d.votes).filter(([, v]) => v === o.id).map(([id]) => id) : null,
          laughs: shown ? laughs.get(o.id) ?? 0 : null,
        };
      })
      : null,
    myVote: me ? d.votes[me] ?? null : null,
    myLaughs: me ? d.laughs[me] ?? [] : [],
    revealed: phase === 'reveal' ? d.revealed : phase === 'result' ? d.order.length : 0,
    truth: truthShown ? d.prompt.truth ?? null : null,
    points: phase === 'result' ? d.points : null,
  };
}

function mostLikelyView(state: SpruchState, d: MostLikelyData, me: PlayerId | null): MostLikelyView {
  const shown = state.phase === 'reveal' || state.phase === 'result';
  const counts: Record<PlayerId, number> = {};
  const voters: Record<PlayerId, PlayerId[]> = {};
  for (const [voter, target] of Object.entries(d.votes)) {
    counts[target] = (counts[target] ?? 0) + 1;
    (voters[target] ??= []).push(voter);
  }
  return {
    kind: 'mostLikely',
    promptId: d.prompt.id,
    text: d.prompt.text,
    myVote: me ? d.votes[me] ?? null : null,
    counts: shown ? counts : null,
    voters: state.phase === 'result' ? voters : null,
    leaders: shown ? d.leaders : null,
    points: state.phase === 'result' ? d.points : null,
  };
}

export function viewFor(state: SpruchState, viewer: Viewer): SpruchView {
  const me = viewer === 'tv' || viewer === 'spectator' ? null : viewer;
  const d = state.data;
  let data: RoundView | null = null;
  if (d?.kind === 'herd') data = herdView(state, d, me);
  else if (d?.kind === 'duel') data = duelView(state, d, me);
  else if (d?.kind === 'bluff') data = bluffView(state, d, me);
  else if (d?.kind === 'mostLikely') data = mostLikelyView(state, d, me);
  const round = state.rounds[state.round];
  return {
    screenMode: state.config.screenMode,
    players: state.players.map(p => ({ ...p, offline: state.offline[p.id] !== undefined, away: state.away.includes(p.id) })),
    scores: state.scores,
    rounds: state.rounds,
    round: state.round,
    step: state.step,
    steps: round?.prompts ?? 0,
    phase: state.phase,
    deadline: state.deadline,
    phaseMs: state.phaseMs,
    phaseAt: state.phaseAt ?? null,
    before: state.phase === 'standings' ? state.roundScores ?? (state.round === 0 ? {} : state.scores) : null,
    explain: state.phase === 'roundIntro' && state.explain && state.phaseAt !== undefined ? { after: state.explain.at - state.phaseAt, ms: state.explain.ms } : null,
    paused: state.paused,
    done: doneList(state),
    expected: expected(state, true),
    data,
    titles: state.titles,
    stats: state.stats,
    notice: state.notice,
    musicBy: state.musicBy,
    me,
  };
}
