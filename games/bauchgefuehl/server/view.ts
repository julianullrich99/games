import type { PlayerId, Viewer } from '@games/shared';
import { PER_ROUND, type BgState, type BgView, type RoundView } from '../shared/types';
import { doneList, expected, isFinale, podiumSteps, typeOf } from './engine';

/*
 * What one seat may see. The target, the answer, everybody's guesses and the points come with the
 * beat that shows them, never earlier.
 */

const without = <T>(map: Record<PlayerId, T>, id: PlayerId): Record<PlayerId, T> =>
  Object.fromEntries(Object.entries(map).filter(([k]) => k !== id));

function roundView(s: BgState, me: PlayerId | null): RoundView | null {
  const d = s.data;
  if (!d) return null;
  const shown = s.phase === 'reveal';
  const beat = shown ? s.beat : -1;
  const points = shown && beat === s.beats - 1 ? d.points : null;
  const id = d.item.id;
  switch (d.kind) {
    case 'scale':
      return {
        kind: 'scale', id, left: d.item.left, right: d.item.right, giver: d.giver, clue: d.clue,
        target: beat >= 1 || me === d.giver ? d.target : null,
        mine: me ? d.guesses[me] ?? null : null,
        guesses: shown ? d.guesses : null,
        points,
      };
    case 'who':
      return {
        kind: 'who', id, options: d.item.options, subject: d.subject,
        q: d.item.q.replaceAll('{name}', s.players.find(p => p.id === d.subject)?.name ?? '?'),
        mine: me ? d.picks[me] ?? null : null,
        answer: beat >= 1 ? d.picks[d.subject] ?? null : null,
        guesses: shown ? without(d.picks, d.subject) : null,
        points,
      };
    case 'blitz':
      return {
        kind: 'blitz', id, a: d.item.a, b: d.item.b, minority: d.minority,
        mine: me ? d.votes[me] ?? null : null,
        votes: shown ? d.votes : null,
        winner: shown ? d.winner : null,
        points,
      };
    case 'rank': {
      const n = d.item.items.length;
      return {
        kind: 'rank', id, q: d.item.q, items: d.item.items, solo: d.solo,
        mine: me ? d.orders[me] ?? null : null,
        // From the last place up, one per beat
        solution: shown && d.solution ? d.solution.map((item, place) => (place >= n - 1 - beat ? item : null)) : null,
        average: points ? d.average : null,
        points,
      };
    }
  }
}

export function viewFor(s: BgState, viewer: Viewer): BgView {
  const me = viewer !== 'tv' && viewer !== 'spectator' && s.players.some(p => p.id === viewer) ? viewer : null;
  const steps = s.phase === 'ceremony' || s.phase === 'over' ? podiumSteps(s) : null;
  // During the ceremony only the places called so far; the scores would give the rest away
  const podium = steps && (s.phase === 'over' ? steps : steps.slice(0, s.beat).filter(x => x.place !== 1));
  const secret = isFinale(s) && s.phase !== 'over';
  return {
    players: s.players.map(p => ({ id: p.id, name: p.name, offline: s.offline[p.id] !== undefined, away: s.away.includes(p.id) })),
    scores: secret ? s.before : s.scores,
    before: s.before,
    plan: s.plan,
    round: s.round,
    step: s.step,
    steps: PER_ROUND[typeOf(s)],
    finale: isFinale(s),
    phase: s.phase,
    beat: s.beat,
    beats: s.beats,
    phaseAt: s.phaseAt,
    announce: s.announce,
    deadline: s.paused ? null : s.deadline,
    clockFrom: s.paused ? null : s.clockFrom,
    phaseMs: s.phaseMs,
    paused: s.paused?.reason ?? null,
    expected: expected(s),
    done: doneList(s),
    data: roundView(s, me),
    tempo: s.config.tempo,
    awards: steps ? s.awards : null,
    podium,
    me,
  };
}
