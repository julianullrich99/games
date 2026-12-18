import { GameError, defineGame, shuffle, type GameContext, type PlayerId } from '@games/shared';
import {
  CONFIG_LIMITS,
  REVEAL_MS,
  type EstimateAction,
  type EstimateConfig,
  type EstimateState,
  type EstimateView,
  type RoundResult,
} from '../shared/types';
import { QUESTIONS } from './questions';

/*
 * Estimation quiz: everyone guesses a number at the same time, closest wins the round.
 * Points per round: 3 / 2 / 1 for the closest three distances (ties share a place), +1 for an exact hit.
 */

const PLACE_POINTS = [3, 2, 1];
const EXACT_BONUS = 1;
const TIMEOUT = 'timeout';
const NEXT = 'next';

type Ctx = GameContext<EstimateAction>;

function clampInt(value: unknown, { min, max }: { min: number; max: number }, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function scoreRound(answer: number, guesses: Record<PlayerId, number>, players: PlayerId[]): RoundResult[] {
  const withDiff = players.map(id => {
    const guess = guesses[id] ?? null;
    return { id, guess, diff: guess === null ? null : Math.abs(guess - answer), points: 0 };
  });
  // Competition ranking: two players tied for 1st → both get 3, the next gets 1 (3rd place)
  for (const r of withDiff) {
    if (r.diff === null) continue;
    const place = withDiff.filter(o => o.diff !== null && o.diff < r.diff!).length;
    r.points = (PLACE_POINTS[place] ?? 0) + (r.diff === 0 ? EXACT_BONUS : 0);
  }
  return withDiff.sort((a, b) => (a.diff ?? Infinity) - (b.diff ?? Infinity));
}

function startQuestion(state: EstimateState, ctx: Ctx): EstimateState {
  state.phase = 'question';
  state.guesses = {};
  state.results = [];
  state.deadline = ctx.now + state.config.answerSeconds * 1000;
  ctx.schedule(TIMEOUT, state.config.answerSeconds * 1000, { type: 'timeout' });
  ctx.cue('question');
  ctx.log('round', `${state.round + 1}/${state.questions.length}: ${state.questions[state.round].id}`);
  return state;
}

function reveal(state: EstimateState, ctx: Ctx): EstimateState {
  const question = state.questions[state.round];
  state.results = scoreRound(question.answer, state.guesses, state.players.map(p => p.id));
  for (const r of state.results) state.scores[r.id] = (state.scores[r.id] ?? 0) + r.points;
  state.phase = 'reveal';
  state.deadline = ctx.now + REVEAL_MS;
  ctx.cancel(TIMEOUT);
  ctx.schedule(NEXT, REVEAL_MS, { type: 'next' });
  ctx.cue('reveal');
  ctx.log('round', `reveal ${question.answer}: ${state.results.map(r => `${state.players.find(p => p.id === r.id)?.name ?? r.id}=${r.guess}(+${r.points})`).join(' ')}`);
  return state;
}

function next(state: EstimateState, ctx: Ctx): EstimateState {
  ctx.cancel(NEXT);
  if (state.round + 1 >= state.questions.length) {
    state.phase = 'done';
    ctx.cue('done');
    return state;
  }
  state.round += 1;
  return startQuestion(state, ctx);
}

/** Everyone who is online has answered */
function allAnswered(state: EstimateState): boolean {
  const waiting = state.players.filter(p => !state.offline.includes(p.id) && state.guesses[p.id] === undefined);
  return waiting.length === 0 && Object.keys(state.guesses).length > 0;
}

export default defineGame<EstimateState, EstimateAction, EstimateConfig, EstimateView>({
  id: 'estimate',
  meta: { minPlayers: 1, maxPlayers: 30, tv: true },
  defaultConfig: { rounds: 8, answerSeconds: 30 },

  validateConfig(raw) {
    const c = (raw ?? {}) as Partial<EstimateConfig>;
    return {
      config: {
        rounds: clampInt(c.rounds, CONFIG_LIMITS.rounds, 8),
        answerSeconds: clampInt(c.answerSeconds, CONFIG_LIMITS.answerSeconds, 30),
      },
    };
  },

  setup(players, config, ctx) {
    const questions = shuffle(QUESTIONS, ctx.random).slice(0, config.rounds);
    return {
      config: { ...config, rounds: questions.length },
      players: players.map(p => ({ id: p.id, name: p.name })),
      scores: Object.fromEntries(players.map(p => [p.id, 0])),
      questions,
      round: 0,
      phase: 'question',
      deadline: ctx.now,
      guesses: {},
      offline: [],
      results: [],
    };
  },

  settingsRequest(_config, request) {
    if ((request as { type?: unknown })?.type === 'pool') return { questions: QUESTIONS.length };
    throw new GameError('not_allowed');
  },

  start(state, ctx) {
    return startQuestion(state, ctx);
  },

  onAction(state, by, action, ctx) {
    switch (action.type) {
      case 'guess': {
        if (by === 'system') throw new GameError('not_allowed');
        if (state.phase !== 'question') throw new GameError('estimate.too_late');
        if (!state.players.some(p => p.id === by)) throw new GameError('not_allowed');
        const value = Number(action.value);
        if (!Number.isFinite(value) || Math.abs(value) > 1e12) throw new GameError('estimate.invalid_number');
        state.guesses[by] = value;
        return allAnswered(state) ? reveal(state, ctx) : state;
      }
      case 'timeout':
        if (by !== 'system') throw new GameError('not_allowed');
        return state.phase === 'question' ? reveal(state, ctx) : state;
      case 'next':
        if (state.phase !== 'reveal') return state; // a late timer or a double tap
        return next(state, ctx);
      default:
        throw new GameError('not_allowed');
    }
  },

  onPlayerChange(state, player, change, ctx) {
    if (change === 'left') {
      state.players = state.players.filter(p => p.id !== player);
      delete state.guesses[player];
    }
    state.offline = state.offline.filter(id => id !== player);
    if (change === 'offline') state.offline.push(player);
    if (state.phase === 'question' && allAnswered(state)) return reveal(state, ctx);
    return state;
  },

  viewFor(state, viewer) {
    const question = state.questions[state.round];
    const revealed = state.phase !== 'question';
    return {
      round: state.round,
      rounds: state.questions.length,
      phase: state.phase,
      deadline: state.deadline,
      answerMs: state.config.answerSeconds * 1000,
      question: { text: question.text, unit: question.unit },
      answer: revealed ? question.answer : null,
      answered: Object.keys(state.guesses),
      myGuess: viewer !== 'tv' && viewer !== 'spectator' ? state.guesses[viewer] ?? null : null,
      results: revealed ? state.results : [],
      scores: state.scores,
      players: state.players,
    };
  },

  needsAction(state, player) {
    return state.phase === 'question' && state.guesses[player] === undefined && state.players.some(p => p.id === player);
  },

  result(state) {
    if (state.phase !== 'done') return null;
    const ranked = [...state.players].sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0));
    return {
      ranking: ranked.map(p => ({
        id: p.id,
        place: 1 + ranked.filter(o => (state.scores[o.id] ?? 0) > (state.scores[p.id] ?? 0)).length,
        score: state.scores[p.id] ?? 0,
      })),
    };
  },
});
