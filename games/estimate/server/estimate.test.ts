import { describe, expect, it } from 'vitest';
import type { GameContext } from '@games/shared';
import game, { scoreRound } from './index';
import type { EstimateAction, EstimateState } from '../shared/types';

function ctx(now = 0) {
  const scheduled: string[] = [];
  const cancelled: string[] = [];
  const c: GameContext<EstimateAction> = {
    room: 'TEST',
    admins: [],
    now,
    random: () => 0.5,
    schedule: id => scheduled.push(id),
    cancel: id => cancelled.push(id),
    cue: () => {},
    run: () => {},
    log: () => {},
  };
  return { c, scheduled, cancelled };
}

async function newGame(rounds = 3): Promise<EstimateState> {
  const players = [{ id: 'a', name: 'Anna', teamId: null }, { id: 'b', name: 'Ben', teamId: null }, { id: 'c', name: 'Cem', teamId: null }];
  const state = await game.setup(players, { rounds, answerSeconds: 30 }, { room: 'TEST', teams: null, now: 0, random: () => 0.5, log: () => {} });
  return game.start!(state, ctx().c);
}

describe('estimate', () => {
  it('scores 3/2/1 with shared places and an exact bonus', () => {
    const r = scoreRound(100, { a: 100, b: 90, c: 110, d: 50 }, ['a', 'b', 'c', 'd', 'e']);
    const points = Object.fromEntries(r.map(x => [x.id, x.points]));
    expect(points).toEqual({ a: 4, b: 2, c: 2, d: 0, e: 0 });
  });

  it('hides the answer and other guesses until the reveal', async () => {
    let s = await newGame();
    s = game.onAction(s, 'a', { type: 'guess', value: 42 }, ctx().c);
    const forB = game.viewFor(s, 'b');
    expect(forB.answer).toBeNull();
    expect(forB.myGuess).toBeNull();
    expect(forB.answered).toEqual(['a']);
    expect(game.viewFor(s, 'a').myGuess).toBe(42);
    expect(JSON.stringify(game.viewFor(s, 'tv'))).not.toContain('42');
  });

  it('reveals when everyone online has answered, then plays to the end', async () => {
    let s = await newGame(2);
    s = game.onPlayerChange!(s, 'c', 'offline', ctx().c);
    s = game.onAction(s, 'a', { type: 'guess', value: 1 }, ctx().c);
    expect(s.phase).toBe('question');
    s = game.onAction(s, 'b', { type: 'guess', value: 2 }, ctx().c);
    expect(s.phase).toBe('reveal');
    expect(game.viewFor(s, 'b').answer).toBe(s.questions[0].answer);
    s = game.onAction(s, 'system', { type: 'next' }, ctx().c);
    expect(s.round).toBe(1);
    s = game.onAction(s, 'system', { type: 'timeout' }, ctx().c);
    s = game.onAction(s, 'a', { type: 'next' }, ctx().c);
    expect(s.phase).toBe('done');
    expect(game.result(s)!.ranking).toHaveLength(3);
  });

  it('rejects late or invalid guesses', async () => {
    const s = await newGame();
    expect(() => game.onAction(s, 'a', { type: 'guess', value: Number.NaN }, ctx().c)).toThrow('estimate.invalid_number');
    expect(() => game.onAction(s, 'a', { type: 'timeout' }, ctx().c)).toThrow('not_allowed');
  });
});
