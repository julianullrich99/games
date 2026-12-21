import { describe, expect, it } from 'vitest';
import { GameError } from '@games/shared';
import { COOP, type Card, type HitsterAction, type HitsterConfig, type HitsterState } from '../shared/types';
import { createRules, createState, isPlacementCorrect, result, type Ctx } from './engine';

const card = (year: number, title = `Song ${year}`, artist = 'Band'): Card => ({
  trackId: `t${year}-${title}`, title, artist, releaseYear: year, previewUrl: '', albumArt: '',
});

const config = (over: Partial<HitsterConfig> = {}): HitsterConfig =>
  ({ source: '', mode: 'original', cardsToWin: 3, turnSeconds: 60, tokensEnabled: true, ...over });

function fakeCtx(now = 1000) {
  const timers = new Map<string, { inMs: number; action: HitsterAction }>();
  const cues: string[] = [];
  const runs: Array<() => Promise<unknown>> = [];
  const ctx: Ctx = {
    room: 'TEST',
    admins: [],
    now,
    random: () => 0.5,
    schedule: (id, inMs, action) => { timers.set(id, { inMs, action }); },
    cancel: id => { timers.delete(id); },
    cue: kind => { cues.push(kind); },
    run: task => { runs.push(task); },
    log: () => {},
  };
  return { ctx, timers, cues, runs };
}

const base = {
  streamUrl: async () => 'https://p.scdn.co/x.mp3',
  originalYear: async () => null,
  speaker: () => null,
  play: async () => {},
  verify: async () => 'ok' as const,
  pause: async () => {},
};
const rules = createRules(base);
const speakerRules = createRules({ ...base, speaker: () => ({ deviceId: 'd1', deviceName: 'Wohnzimmer' }) });
const players = [{ id: 'a', name: 'Anna', teamId: null }, { id: 'b', name: 'Ben', teamId: null }];

/** Anna starts with 1970 (oldest), Ben with 1990; then the deck */
function game(deck: Card[], over: Partial<HitsterConfig> = {}): { state: HitsterState; f: ReturnType<typeof fakeCtx> } {
  const state = createState(players, null, config(over), [card(1970), card(1990), ...deck], () => 0.5);
  const f = fakeCtx();
  return { state: rules.start(state, f.ctx), f };
}

const act = (state: HitsterState, by: string, action: HitsterAction, now = 2000) =>
  rules.onAction(state, by, action, fakeCtx(now).ctx);

describe('hitster rules', () => {
  it('checks placement by year, equal years count', () => {
    const tl = [card(1970), card(1990)];
    expect(isPlacementCorrect(tl, card(1980), 1)).toBe(true);
    expect(isPlacementCorrect(tl, card(1980), 0)).toBe(false);
    expect(isPlacementCorrect(tl, card(1990), 2)).toBe(true);
    expect(isPlacementCorrect(tl, card(1970), 0)).toBe(true);
  });

  it('oldest starting card goes first, card drawn, timer and audio started', () => {
    const { state, f } = game([card(1980), card(2000)]);
    expect(state.turnOrder).toEqual(['a', 'b']);
    expect(state.turn?.activeId).toBe('a');
    expect(state.turn?.card?.releaseYear).toBe(1980);
    expect(f.timers.get('place')?.inMs).toBe(60_000);
    expect(f.runs).toHaveLength(2); // stream url + original year
  });

  it('place → challenge window → flip keeps a correct card → next turn', () => {
    let { state } = game([card(1980), card(2000), card(2010)]);
    const f = fakeCtx(2000);
    state = rules.onAction(state, 'a', { type: 'place', position: 1 }, f.ctx);
    expect(state.turn?.phase).toBe('challenge');
    expect(f.timers.get('challenge')?.action).toEqual({ type: 'resolve', seq: 1 });
    state = act(state, 'system', { type: 'resolve', seq: 1 });
    expect(state.turn?.phase).toBe('flip');
    expect(state.turn?.result?.kept).toBe(true);
    expect(state.timelines.a.map(c => c.releaseYear)).toEqual([1970, 1980]);
    state = act(state, 'system', { type: 'next', seq: 1 });
    expect(state.turn?.activeId).toBe('b');
  });

  it('draws a card whose year is already checked before unchecked ones', () => {
    const checked = new Set(['t2000-Song 2000']);
    const picky = createRules({ ...base, yearChecked: c => checked.has(c.trackId) });
    const state = createState(players, null, config(), [card(1970), card(1990), card(1980), card(2000), card(2010)], () => 0.5);
    const started = picky.start(state, fakeCtx().ctx);
    expect(started.turn?.card?.releaseYear).toBe(2000);
    expect(started.deck.map(c => c.releaseYear)).toEqual([1980, 2010]);
  });

  it('rejects actions from the wrong player', () => {
    const { state } = game([card(1980), card(2000)]);
    expect(() => act(state, 'b', { type: 'place', position: 0 })).toThrow(GameError);
  });

  it('a right challenger steals a wrong card; a wrong one loses a coin', () => {
    let { state } = game([card(1980), card(2000), card(2010)]);
    state = act(state, 'a', { type: 'place', position: 0 }); // 1980 before 1970: wrong
    state = act(state, 'b', { type: 'challenge' });
    expect(() => act(state, 'b', { type: 'challenge' })).toThrow(GameError);
    state = act(state, 'system', { type: 'resolve', seq: 1 });
    expect(state.timelines.a).toHaveLength(1);
    expect(state.timelines.b.map(c => c.releaseYear)).toEqual([1980, 1990]);

    state = act(state, 'system', { type: 'next', seq: 1 });
    state = act(state, 'b', { type: 'place', position: 2 }); // 2000 after 1990: right
    state = act(state, 'a', { type: 'challenge' });
    state = act(state, 'system', { type: 'resolve', seq: 2 });
    expect(state.tokens.a).toBe(1);
  });

  it('no coin, no challenge', () => {
    let { state } = game([card(1980), card(2000)]);
    state = { ...state, tokens: { ...state.tokens, b: 0 } };
    state = act(state, 'a', { type: 'place', position: 0 });
    expect(() => act(state, 'b', { type: 'challenge' })).toThrow(GameError);
  });

  it('naming the song gives a coin in Original, is required in Pro', () => {
    let { state } = game([card(1980, 'Take On Me', 'a-ha'), card(2000)]);
    state = act(state, 'a', { type: 'place', position: 1, guess: { title: 'take on me', artist: 'A-ha' } });
    expect(state.tokens.a).toBe(3);
    expect(state.turn?.named).toBe(true);

    let pro = game([card(1980, 'Take On Me', 'a-ha'), card(2000)], { mode: 'pro' }).state;
    pro = act(pro, 'a', { type: 'place', position: 1, guess: { title: 'wrong', artist: 'x' } });
    pro = act(pro, 'system', { type: 'resolve', seq: 1 });
    expect(pro.turn?.result).toMatchObject({ correct: true, kept: false });
  });

  it('skip costs a coin and draws a new card for the same player; buy places it and skips the next turn', () => {
    let { state } = game([card(1980), card(2000), card(2005), card(2010), card(2015)]);
    state = act(state, 'a', { type: 'skip' });
    expect(state.tokens.a).toBe(1);
    expect(state.turn?.activeId).toBe('a');
    expect(state.turn?.card?.releaseYear).toBe(2000);

    state.tokens.a = 3;
    state = act(state, 'a', { type: 'buy' });
    expect(state.tokens.a).toBe(0);
    expect(state.timelines.a.map(c => c.releaseYear)).toEqual([1970, 2000]);
    expect(state.pendingSkips).toEqual(['a']);
    state = act(state, 'system', { type: 'next', seq: state.turn!.seq });
    expect(state.turn?.activeId).toBe('b');
    state = act(state, 'b', { type: 'place', position: 0 });
    state = act(state, 'system', { type: 'resolve', seq: state.turn!.seq });
    state = act(state, 'system', { type: 'next', seq: state.turn!.seq });
    expect(state.turn?.activeId).toBe('b'); // a sat out
  });

  it('timeout reveals the card without keeping it', () => {
    let { state } = game([card(1980), card(2000)]);
    state = act(state, 'system', { type: 'timeout', seq: 1 });
    expect(state.turn?.result).toMatchObject({ timedOut: true, kept: false, position: 1 });
  });

  it('stale timers are ignored', () => {
    let { state } = game([card(1980), card(2000)]);
    state = act(state, 'system', { type: 'timeout', seq: 99 });
    expect(state.turn?.phase).toBe('place');
  });

  it('first to cardsToWin wins', () => {
    let { state } = game([card(1980), card(2000), card(1985)], { cardsToWin: 2 });
    state = act(state, 'a', { type: 'place', position: 1 });
    state = act(state, 'system', { type: 'resolve', seq: 1 });
    expect(state.over).toBe(true);
    expect(state.winner).toBe('a');
    expect(result(state)?.ranking[0]).toMatchObject({ id: 'a', place: 1, score: 2 });
  });

  it('empty deck: most cards wins', () => {
    let { state } = game([card(1980)]);
    state = act(state, 'a', { type: 'place', position: 1 });
    state = act(state, 'system', { type: 'resolve', seq: 1 });
    expect(state.over).toBe(true);
    expect(state.winner).toBe('a');
  });

  it('offline player on turn is skipped after the wait, then leaves the order after 2 misses', () => {
    let { state } = game([card(1980), card(2000), card(2001), card(2002), card(2003), card(2004)]);
    const f = fakeCtx(2000);
    state = rules.onPlayerChange!(state, 'a', 'offline', f.ctx);
    expect(f.timers.get('offline')?.action).toEqual({ type: 'offline_skip', seq: 1 });
    state = act(state, 'system', { type: 'offline_skip', seq: 1 });
    expect(state.missed.a).toBe(1);
    state = act(state, 'system', { type: 'next', seq: state.turn!.seq });
    state = act(state, 'b', { type: 'place', position: 0 });
    state = act(state, 'system', { type: 'resolve', seq: state.turn!.seq });
    state = act(state, 'system', { type: 'next', seq: state.turn!.seq });
    expect(state.turn).toMatchObject({ activeId: 'a', phase: 'waiting' });
    state = act(state, 'system', { type: 'offline_skip', seq: state.turn!.seq });
    expect(state.turnOrder).toEqual(['b']);
    expect(state.turn?.activeId).toBe('b');
  });

  it('a player coming back ends the wait', () => {
    let { state } = game([card(1980), card(2000), card(2001)]);
    state = rules.onPlayerChange!(state, 'a', 'offline', fakeCtx().ctx);
    state = act(state, 'system', { type: 'offline_skip', seq: 1 });
    state = act(state, 'system', { type: 'next', seq: 1 });
    state = act(state, 'b', { type: 'place', position: 0 });
    state = act(state, 'system', { type: 'resolve', seq: 2 });
    state = act(state, 'system', { type: 'next', seq: 2 });
    expect(state.turn?.phase).toBe('waiting');
    state = rules.onPlayerChange!(state, 'a', 'online', fakeCtx().ctx);
    expect(state.turn).toMatchObject({ activeId: 'a', phase: 'place' });
  });

  it('a player leaving on turn: the other one wins', () => {
    let { state } = game([card(1980), card(2000)]);
    state = rules.onPlayerChange!(state, 'a', 'left', fakeCtx().ctx);
    expect(state.over).toBe(true);
    expect(state.winner).toBe('b');
  });

  it('cooperative: shared timeline, wrong costs a shared coin, no challenges', () => {
    const state0 = createState(players, null, config({ mode: 'cooperative' }), [card(1970), card(1990), card(1980), card(2000)], () => 0.5);
    let state = rules.start(state0, fakeCtx().ctx);
    expect(state.timelines[COOP].map(c => c.releaseYear)).toEqual([1970, 1990]);
    const first = state.turn!.activeId;
    state = act(state, first, { type: 'place', position: 0 });
    expect(state.turn?.phase).toBe('flip');
    expect(state.tokens[COOP]).toBe(4);
  });

  it('teams: one timeline per team, any member places', () => {
    const seats = [
      { id: 'a', name: 'Anna', teamId: 't1' }, { id: 'c', name: 'Cem', teamId: 't1' },
      { id: 'b', name: 'Ben', teamId: 't2' },
    ];
    const teams = [{ id: 't1', name: 'Rot', playerIds: ['a', 'c'] }, { id: 't2', name: 'Blau', playerIds: ['b'] }];
    let state = rules.start(createState(seats, teams, config(), [card(1970), card(1990), card(1980), card(2000)], () => 0.5), fakeCtx().ctx);
    expect(state.turn?.activeId).toBe('t1');
    state = act(state, 'c', { type: 'place', position: 1 });
    state = act(state, 'b', { type: 'challenge' });
    state = act(state, 'system', { type: 'resolve', seq: 1 });
    expect(state.timelines.t1).toHaveLength(2);
    expect(state.tokens.t2).toBe(1);
    // Cem leaving keeps the team in the game
    state = rules.onPlayerChange!(state, 'c', 'left', fakeCtx().ctx);
    expect(state.turnOrder).toEqual(['t1', 't2']);
  });

  it('year correction moves the card in play back before the flip', () => {
    let { state } = game([card(2017, 'Old Song'), card(2000)]);
    const trackId = state.turn!.card!.trackId;
    state = act(state, 'system', { type: 'year', seq: 1, trackId, year: 1975 });
    expect(state.turn?.card?.releaseYear).toBe(1975);
  });

  it('audio result starts playback with a cue', () => {
    let { state } = game([card(1980), card(2000)]);
    const f = fakeCtx(5000);
    state = rules.onAction(state, 'system', { type: 'audio', seq: 1, audioSeq: 1, streamUrl: 'u' }, f.ctx);
    expect(state.turn?.streamUrl).toBe('u');
    expect(state.turn?.playAt).toBe(5600);
    expect(f.cues).toContain('play');
  });

  it('drops stale audio results after an audio restart', () => {
    let { state } = game([card(1980), card(2000)]);
    // Full songs switched on while the preview was still loading
    state = speakerRules.onAction(state, 'system', { type: 'audio_changed' }, fakeCtx(2000).ctx);
    expect(state.turn?.audioSeq).toBe(2);
    const f = fakeCtx(5000);
    state = rules.onAction(state, 'system', { type: 'audio', seq: 1, audioSeq: 1, streamUrl: 'old' }, f.ctx);
    expect(state.turn?.streamUrl).toBeUndefined();
    expect(f.cues).not.toContain('play');
  });

  it('counts streaks and best streak', () => {
    let { state } = game([card(1980), card(2000), card(1960), card(2010)], { cardsToWin: 10 });
    // Anna: 1980 between 1970 and … → correct
    state = speakerless(state, 'a', 1);
    expect(state.stats.a.streak).toBe(1);
    // Ben (1990): 2000 after → correct
    state = speakerless(state, 'b', 1);
    // Anna: 1960 at the end → wrong
    state = speakerless(state, 'a', 2);
    expect(state.stats.a).toMatchObject({ turns: 2, kept: 1, streak: 0, bestStreak: 1 });
    expect(state.stats.b).toMatchObject({ turns: 2, kept: 1, streak: 1 }); // 2nd turn already started
  });

  it('speaker: plays on Spotify, verify "other" replaces the song, "not_playing" falls back to previews', () => {
    const state0 = createState(players, null, config(), [card(1970), card(1990), card(1980), card(2000), card(2010)], () => 0.5);
    const f0 = fakeCtx();
    let state = speakerRules.start(state0, f0.ctx);
    expect(f0.runs).toHaveLength(2); // play + original year
    const sa = (action: HitsterAction, ctx = fakeCtx(3000)) => speakerRules.onAction(state, 'system', action, ctx.ctx);
    const f1 = fakeCtx(3000);
    state = speakerRules.onAction(state, 'system', { type: 'speaker', seq: 1, audioSeq: 1, ok: true, deviceName: 'Wohnzimmer' }, f1.ctx);
    expect(state.turn?.speaker).toBe('Wohnzimmer');
    expect(f1.cues).toContain('stop');
    expect(f1.runs).toHaveLength(1); // verify
    const first = state.turn!.card!.trackId;
    state = sa({ type: 'verify', seq: 1, audioSeq: 1, verdict: 'other' });
    expect(state.turn?.card?.trackId).not.toBe(first);
    expect(state.turn?.replaced).toBe(1);
    expect(state.log.some(l => l.event === 'song_replaced')).toBe(true);
    const { seq, audioSeq: aseq } = state.turn!;
    expect(state.turn?.activeId).toBe('a');
    state = sa({ type: 'speaker', seq, audioSeq: aseq, ok: true, deviceName: 'Wohnzimmer' });
    state = sa({ type: 'verify', seq, audioSeq: aseq, verdict: 'not_playing' });
    expect(state.turn?.speaker).toBeNull();
    expect(state.log.some(l => l.event === 'spotify_fallback')).toBe(true);
  });

  it('an audio change while previews stay previews lets them play on', () => {
    let { state } = game([card(1980), card(2000)]);
    state = act(state, 'system', { type: 'audio', seq: 1, audioSeq: 1, streamUrl: 'u' });
    expect(state.turn?.speaker).toBeNull();
    const f = fakeCtx(3000);
    state = rules.onAction(state, 'system', { type: 'audio_changed' }, f.ctx);
    expect(state.turn?.audioSeq).toBe(1);
    expect(state.turn?.streamUrl).toBe('u');
    expect(f.runs).toHaveLength(0);
    // Switched to full songs: the running turn moves to the device right away, deadline kept
    const deadline = state.turn!.deadline;
    const f2 = fakeCtx(4000);
    state = speakerRules.onAction(state, 'system', { type: 'audio_changed' }, f2.ctx);
    expect(state.turn?.audioSeq).toBe(2);
    expect(state.turn?.streamUrl).toBeUndefined();
    expect(f2.runs).toHaveLength(1); // play
    expect(state.turn?.deadline).toBe(deadline);
  });

  it('full song → previews mid-turn pauses the device and restarts the previews', () => {
    const state0 = createState(players, null, config(), [card(1970), card(1990), card(1980), card(2000)], () => 0.5);
    let state = speakerRules.start(state0, fakeCtx().ctx);
    state = speakerRules.onAction(state, 'system', { type: 'speaker', seq: 1, audioSeq: 1, ok: true, deviceName: 'Wohnzimmer' }, fakeCtx(3000).ctx);
    const f = fakeCtx(4000);
    state = rules.onAction(state, 'system', { type: 'audio_changed' }, f.ctx);
    expect(state.turn?.speaker).toBeNull();
    expect(f.runs).toHaveLength(2); // pause + preview url
  });

  it('a song Spotify cannot play is replaced at most twice per turn, then previews', () => {
    const deck = [card(1970), card(1990), card(1980), card(2000), card(2010), card(1960)];
    let state = speakerRules.start(createState(players, null, config(), deck, () => 0.5), fakeCtx().ctx);
    const sa = (action: HitsterAction) => speakerRules.onAction(state, 'system', action, fakeCtx(3000).ctx);
    for (let i = 0; i < 3; i++) {
      const { seq, audioSeq } = state.turn!;
      state = sa({ type: 'speaker', seq, audioSeq, ok: true, deviceName: 'Wohnzimmer' });
      state = sa({ type: 'verify', seq, audioSeq, verdict: 'other' });
    }
    expect(state.turn?.replaced).toBe(2);
    expect(state.turn?.activeId).toBe('a');
    expect(state.turn?.speaker).toBeNull();
    expect(state.log.filter(l => l.event === 'song_replaced')).toHaveLength(2);
    expect(state.log.some(l => l.event === 'spotify_fallback')).toBe(true);
  });

  it('a year lookup that could not ask MusicBrainz is tried once more', () => {
    let { state } = game([card(2017, 'Old Song'), card(2000)]);
    const trackId = state.turn!.card!.trackId;
    const f = fakeCtx(3000);
    state = rules.onAction(state, 'system', { type: 'year', seq: 1, trackId, year: null, unknown: true }, f.ctx);
    expect(f.runs).toHaveLength(1);
    const f2 = fakeCtx(4000);
    state = rules.onAction(state, 'system', { type: 'year', seq: 1, trackId, year: null, unknown: true }, f2.ctx);
    expect(f2.runs).toHaveLength(0);
    state = act(state, 'system', { type: 'year', seq: 1, trackId, year: 1975 });
    expect(state.turn?.card?.releaseYear).toBe(1975);
    expect(state.turn?.yearChecked).toBe(true);
  });

  it('after a restart, a returning player restarts audio and the year lookup that were lost', () => {
    let { state } = game([card(1980), card(2000)]); // started at 1000: audio + year runs pending
    // Restart: those runs are gone. Anna comes back 20 s later.
    const f = fakeCtx(21_000);
    state = rules.onPlayerChange!(state, 'a', 'online', f.ctx);
    expect(f.runs).toHaveLength(2); // year + preview url
    expect(state.turn?.audioSeq).toBe(2);
    // A quick reconnect while the audio is still loading leaves it alone
    const f2 = fakeCtx(22_000);
    state = rules.onPlayerChange!(state, 'b', 'online', f2.ctx);
    expect(state.turn?.audioSeq).toBe(2);
    // Year answered and audio resolved: nothing to recover
    state = act(state, 'system', { type: 'year', seq: 1, trackId: state.turn!.card!.trackId, year: null });
    state = act(state, 'system', { type: 'audio', seq: 1, audioSeq: 2, streamUrl: 'u' });
    const f3 = fakeCtx(60_000);
    state = rules.onPlayerChange!(state, 'a', 'online', f3.ctx);
    expect(f3.runs).toHaveLength(0);
  });

  it('speaker failure falls back to previews', () => {
    const state0 = createState(players, null, config(), [card(1970), card(1990), card(1980), card(2000)], () => 0.5);
    let state = speakerRules.start(state0, fakeCtx().ctx);
    const f = fakeCtx(3000);
    state = speakerRules.onAction(state, 'system', { type: 'speaker', seq: 1, audioSeq: 1, ok: false, deviceName: 'Wohnzimmer', error: 'x' }, f.ctx);
    expect(state.turn?.speaker).toBeNull();
    expect(f.runs.length).toBeGreaterThan(0); // stream url for previews
  });
});

/** Place for `by` at `position`, then resolve and advance */
function speakerless(state: HitsterState, by: string, position: number): HitsterState {
  const seq = state.turn!.seq;
  state = act(state, by, { type: 'place', position });
  state = act(state, 'system', { type: 'resolve', seq });
  return act(state, 'system', { type: 'next', seq });
}
