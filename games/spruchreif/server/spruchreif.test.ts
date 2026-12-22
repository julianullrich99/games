import { afterEach, describe, expect, it } from 'vitest';
import { GameError, type SeatInfo } from '@games/shared';
import type { DuelView, BluffView, SpruchAction, SpruchConfig, SpruchState } from '../shared/types';
import { createState, groupAnswers, onAction, onPlayerChange, scoreDuel, scoreHerd, scoreMostLikely, setServices, start, type Ctx } from './engine';
import plugin, { validateConfig } from './index';
import { promptsOf } from './packs';
import { normalize, sameAnswer, tooCloseToTruth } from './text';
import { viewFor } from './view';

describe('text', () => {
  it('normalizes umlauts, articles and punctuation', () => {
    expect(normalize('  Der  Hund! ')).toBe('hund');
    expect(normalize('Käsefüße')).toBe('kaesefuesse');
  });
  it('matches typos, plurals and articles', () => {
    expect(sameAnswer('Der Hund', 'hund')).toBe(true);
    expect(sameAnswer('Hund', 'Hunde')).toBe(true);
    expect(sameAnswer('Katze', 'Katzen')).toBe(true);
    expect(sameAnswer('Pizza Hawaii', 'Piza Hawaii')).toBe(true);
    expect(sameAnswer('Hund', 'Katze')).toBe(false);
    expect(sameAnswer('Rad', 'Rat')).toBe(false); // typos only from 5 letters
  });
  it('blocks lies too close to the truth, but not short near-misses', () => {
    expect(tooCloseToTruth('kfc', ['KFC'])).toBe(true);
    expect(tooCloseToTruth('Fried Chicken', ['KFC', 'Fried Chicken'])).toBe(true);
    expect(tooCloseToTruth('Einhörner', ['Einhorn'])).toBe(false);
    expect(tooCloseToTruth('Einhrn', ['Einhorn'])).toBe(true);
    expect(tooCloseToTruth('Einhonr', ['Einhorn'])).toBe(false); // 2 typos on 7 letters: a new word
    expect(tooCloseToTruth('Ratte', ['Motte'])).toBe(false);
  });
});

describe('scoring', () => {
  it('herd: biggest group, ties, all different, odd one out', () => {
    const g = groupAnswers([['a', 'Hund'], ['b', 'hunde'], ['c', 'Katze'], ['d', 'Maus']]);
    expect(g.map(x => x.members.length)).toEqual([2, 1, 1]);
    expect(scoreHerd(g, false).points).toEqual({ a: 100, b: 100 });
    const tie = groupAnswers([['a', 'Hund'], ['b', 'Hund'], ['c', 'Katze'], ['d', 'Katze']]);
    expect(scoreHerd(tie, false).points).toEqual({ a: 50, b: 50, c: 50, d: 50 });
    expect(scoreHerd(groupAnswers([['a', 'x1'], ['b', 'y2']]), false).points).toEqual({});
    const odd = groupAnswers([['a', 'Hund'], ['b', 'Hund'], ['c', 'Katze']]);
    expect(scoreHerd(odd, true)).toMatchObject({ points: { a: 100, b: 100, c: -50 }, odd: 'c' });
  });
  it('duel: share of votes, sweep bonus only with 2+ votes', () => {
    expect(scoreDuel(2, 1)).toEqual({ a: 667, b: 333, sweep: null });
    expect(scoreDuel(3, 0)).toEqual({ a: 1000, b: 0, sweep: 'a' });
    expect(scoreDuel(1, 0)).toEqual({ a: 1000, b: 0, sweep: null });
    expect(scoreDuel(0, 0)).toEqual({ a: 0, b: 0, sweep: null });
  });
  it('most likely: majority voters score, ties score half', () => {
    expect(scoreMostLikely({ a: 'c', b: 'c', c: 'a' })).toEqual({ leaders: ['c'], points: { a: 200, b: 200 } });
    expect(scoreMostLikely({ a: 'c', b: 'd', c: 'x', d: 'x', e: 'c', f: 'd' }).points).toEqual({ a: 100, b: 100, c: 100, d: 100, e: 100, f: 100 });
    expect(scoreMostLikely({ a: 'c', b: 'd', c: 'd', e: 'c' }).points).toEqual({ a: 100, b: 100, c: 100, e: 100 });
  });
});

// ── Full games ──────────────────────────────────────────────────────────────

const seats: SeatInfo[] = ['anna', 'ben', 'cleo', 'dana'].map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), teamId: null }));

function harness(over: Partial<SpruchConfig> = {}) {
  const v = validateConfig({ ...plugin.defaultConfig, ...over });
  if ('error' in v) throw new Error(v.error);
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const timers = new Map<string, SpruchAction>();
  const cues: string[] = [];
  const said: string[] = [];
  const runs: Array<{ task: () => Promise<unknown>; then: (r: unknown) => SpruchAction }> = [];
  let now = 1_000_000;
  const ctx = (): Ctx => ({
    room: 'TEST',
    admins: ['anna'],
    now,
    random,
    schedule: (id, _ms, action) => { timers.set(id, action); },
    cancel: id => { timers.delete(id); },
    cue: (kind, _ms, data) => { cues.push(kind); if (kind === 'say') said.push((data as { text: string }).text); },
    run: (task, then) => { runs.push({ task, then: then as (r: unknown) => SpruchAction }); },
    log: () => {},
  });
  let state: SpruchState = createState(seats, v.config, promptsOf(v.config.packs), new Set(), random).state;
  state = start(state, ctx());
  const h = {
    get state() { return state; },
    cues,
    said,
    runs,
    timers,
    /** Finish the async jobs (AI, speech) in order and feed their results back */
    async settle() {
      while (runs.length) {
        const { task, then } = runs.shift()!;
        const result = await task().catch((err: Error) => err);
        h.act('system', then(result));
      }
      return h;
    },
    act(by: string, action: SpruchAction) { now += 100; state = onAction(structuredClone(state), by, action, ctx()); return h; },
    /** Fire the phase timer */
    tick() {
      const t = timers.get('phase');
      if (!t) throw new Error(`no timer in ${state.phase}`);
      return h.act('system', t);
    },
    change(id: string, change: 'online' | 'offline' | 'left') { state = onPlayerChange(structuredClone(state), id, change, ctx()); return h; },
  };
  return h;
}

describe('spruchreif game', () => {
  it('plays a whole show through all round types', () => {
    const h = harness({
      rounds: [
        { type: 'herd', prompts: 1, multiplier: 1 },
        { type: 'duel', prompts: 1, multiplier: 1 },
        { type: 'bluff', prompts: 1, multiplier: 1.5 },
        { type: 'mostLikely', prompts: 1, multiplier: 2 },
      ],
    });
    expect(h.state.phase).toBe('roundIntro');

    // herd
    h.tick().tick();
    expect(h.state.phase).toBe('input');
    const herdId = (h.state.data as { prompt: { id: string } }).prompt.id;
    h.act('anna', { type: 'submit_answer', promptId: herdId, text: 'Hund' })
      .act('ben', { type: 'submit_answer', promptId: herdId, text: 'der Hund' })
      .act('cleo', { type: 'submit_answer', promptId: herdId, text: 'Hunde' })
      .act('dana', { type: 'submit_answer', promptId: herdId, text: 'Katze' });
    h.tick(); // early end
    expect(h.state.phase).toBe('reveal');
    expect(h.timers.has('phase')).toBe(true); // runs on by itself
    expect(() => h.act('ben', { type: 'host_next' })).toThrow(GameError);
    h.tick();
    expect(h.state.phase).toBe('result');
    expect(h.state.scores).toMatchObject({ anna: 100, ben: 100, cleo: 100, dana: 0 });
    h.tick();
    // The standings: what everybody had before the round and has now
    expect(viewFor(h.state, 'tv')).toMatchObject({ phase: 'standings', round: 0, before: { anna: 0, dana: 0 }, scores: { anna: 100, dana: 0 }, data: null });
    h.tick();

    // duel: 4 players → 4 duels, everyone writes 2 answers
    h.tick().tick();
    expect(h.state.phase).toBe('input');
    const duels = h.state.data?.kind === 'duel' ? h.state.data.duels : [];
    expect(duels).toHaveLength(4);
    for (const s of seats) expect(duels.filter(d => d.a === s.id || d.b === s.id)).toHaveLength(2);
    for (const d of duels) {
      h.act(d.a, { type: 'submit_answer', promptId: d.id, text: `A von ${d.a}` });
      if (d !== duels[0]) h.act(d.b, { type: 'submit_answer', promptId: d.id, text: `B von ${d.b}` });
    }
    h.tick(); // input ends: duel 0 is decided without a vote (b is missing)
    expect(h.state.phase).toBe('result');
    const auto = h.state.data?.kind === 'duel' ? h.state.data.duels[0] : null;
    expect(auto?.outcome).toBe('auto');
    expect(auto?.points.a).toBe(1000);
    h.tick();
    for (let i = 1; i < 4; i++) {
      expect(h.state.phase).toBe('vote');
      const d = duels[i];
      const view = viewFor(h.state, seats.find(s => s.id !== d.a && s.id !== d.b)!.id).data as DuelView;
      expect(view.current?.a.author).toBeNull();
      expect(() => h.act(d.a, { type: 'submit_vote', promptId: d.id, optionId: 'a' })).toThrow(GameError);
      for (const s of seats) if (s.id !== d.a && s.id !== d.b) h.act(s.id, { type: 'submit_vote', promptId: d.id, optionId: 'a' });
      h.tick(); // early end
      expect(h.state.phase).toBe('result');
      const res = viewFor(h.state, 'tv').data as DuelView;
      expect(res.current?.a.votes).toBe(2);
      expect(res.current?.a.author).toBeNull(); // "who wrote it?" keeps authors secret
      h.tick();
    }
    expect(h.state.phase).toBe('whoWroteIt');
    while (h.state.phase === 'whoWroteIt') h.tick();
    expect(h.state.phase).toBe('authors');
    expect((viewFor(h.state, 'tv').data as DuelView).all?.[0].a.author).toBeTruthy();
    h.tick();
    expect(h.state.phase).toBe('standings');
    h.tick();

    // bluff
    h.tick().tick();
    expect(h.state.phase).toBe('input');
    const bluff = h.state.data!.kind === 'bluff' ? h.state.data : null;
    expect(() => h.act('anna', { type: 'submit_answer', promptId: bluff!.prompt.id, text: bluff!.prompt.truth! })).toThrow('spruchreif.too_close');
    h.act('anna', { type: 'submit_answer', promptId: bluff!.prompt.id, text: 'Gelogen eins' })
      .act('ben', { type: 'submit_answer', promptId: bluff!.prompt.id, text: 'gelogen eins!' }) // same lie
      .act('cleo', { type: 'submit_answer', promptId: bluff!.prompt.id, text: 'Gelogen zwei' });
    h.tick(); // dana is missing: decoy added, vote
    expect(h.state.phase).toBe('vote');
    const data = h.state.data!.kind === 'bluff' ? h.state.data : null;
    const shared = data!.options.find(o => o.authors.length === 2)!;
    const truth = data!.options.find(o => o.truth)!;
    const v = viewFor(h.state, 'dana').data as BluffView;
    expect(v.options?.every(o => o.authors === null && o.truth === null)).toBe(true);
    expect(() => h.act('anna', { type: 'submit_vote', promptId: data!.prompt.id, optionId: shared.id })).toThrow('spruchreif.own_answer');
    h.act('anna', { type: 'submit_vote', promptId: data!.prompt.id, optionId: truth.id })
      .act('cleo', { type: 'submit_vote', promptId: data!.prompt.id, optionId: shared.id })
      .act('dana', { type: 'submit_vote', promptId: data!.prompt.id, optionId: shared.id })
      .act('ben', { type: 'toggle_laugh', promptId: data!.prompt.id, optionId: data!.options.find(o => o.authors.includes('cleo'))!.id })
      .act('ben', { type: 'submit_vote', promptId: data!.prompt.id, optionId: truth.id });
    const before = { ...h.state.scores };
    h.tick();
    expect(h.state.phase).toBe('reveal');
    expect(h.timers.has('phase')).toBe(true); // one answer after the other, by itself
    while (h.state.phase === 'reveal') h.tick();
    expect(h.state.phase).toBe('result');
    // truth ×1.5 = 750; fooled 2 × 250 × 1.5 = 750 for both authors; laugh 50 × 1.5 = 75
    expect(h.state.scores.anna - before.anna).toBe(750 + 750);
    expect(h.state.scores.ben - before.ben).toBe(750 + 750);
    expect(h.state.scores.cleo - before.cleo).toBe(75);
    h.tick();
    expect(h.state.phase).toBe('standings');
    h.tick();

    // most likely ×2
    h.tick().tick();
    expect(h.state.phase).toBe('vote');
    const ml = h.state.data!.kind === 'mostLikely' ? h.state.data : null;
    for (const [by, target] of [['anna', 'ben'], ['ben', 'ben'], ['cleo', 'ben'], ['dana', 'anna']]) {
      h.act(by, { type: 'submit_vote', promptId: ml!.prompt.id, optionId: target });
    }
    h.tick().tick();
    expect(h.state.phase).toBe('result');
    expect(h.state.titles.ben).toEqual([ml!.prompt.text]);
    h.tick();
    expect(h.state.phase).toBe('over');
    expect(plugin.result(h.state)?.ranking[0].place).toBe(1);
  });

  it('gives no most-likely title when every vote went to someone else', () => {
    const h = harness({ rounds: [{ type: 'mostLikely', prompts: 1, multiplier: 1 }] });
    h.tick().tick();
    expect(h.state.phase).toBe('vote');
    const ml = h.state.data!.kind === 'mostLikely' ? h.state.data : null;
    for (const [by, target] of [['anna', 'ben'], ['ben', 'cleo'], ['cleo', 'dana'], ['dana', 'anna']]) {
      h.act(by, { type: 'submit_vote', promptId: ml!.prompt.id, optionId: target });
    }
    h.tick().tick();
    expect(h.state.phase).toBe('result');
    expect(h.state.titles).toEqual({});
  });

  it('pauses with fewer than 3 active players and goes on when they are back', () => {
    const h = harness();
    h.change('cleo', 'offline').change('dana', 'offline');
    h.act('system', { type: 'away', player: 'cleo' }).act('system', { type: 'away', player: 'dana' });
    expect(h.state.paused?.reason).toBe('players');
    expect(() => h.act('anna', { type: 'host_resume' })).toThrow('spruchreif.too_few_players');
    h.change('dana', 'online');
    expect(h.state.paused).toBeNull();
  });

  it('host can pause, extend and hide answers', () => {
    const h = harness({ rounds: [{ type: 'herd', prompts: 1, multiplier: 1 }] });
    h.tick().tick();
    const id = (h.state.data as { prompt: { id: string } }).prompt.id;
    const deadline = h.state.deadline!;
    h.act('anna', { type: 'host_extend', seconds: 30 });
    expect(h.state.deadline).toBe(deadline + 30_000);
    h.act('anna', { type: 'host_pause' });
    expect(h.state.deadline).toBeNull();
    h.act('anna', { type: 'host_resume' });
    expect(h.state.deadline).not.toBeNull();
    for (const s of seats) h.act(s.id, { type: 'submit_answer', promptId: id, text: s.id === 'dana' ? 'Quatsch' : 'Hund' });
    h.tick();
    h.act('anna', { type: 'host_hide_answer', promptId: id, answerId: 'cleo' }).act('anna', { type: 'host_next' });
    expect(h.state.scores).toMatchObject({ anna: 100, ben: 100, cleo: 0 });
  });

  it('host merges herd groups before scoring', () => {
    const h = harness({ rounds: [{ type: 'herd', prompts: 1, multiplier: 1 }] });
    h.tick().tick();
    const id = (h.state.data as { prompt: { id: string } }).prompt.id;
    const texts = { anna: 'Hund', ben: 'Dackel', cleo: 'Katze', dana: 'Maus' } as Record<string, string>;
    for (const s of seats) h.act(s.id, { type: 'submit_answer', promptId: id, text: texts[s.id] });
    h.tick();
    const groups = h.state.data?.kind === 'herd' ? h.state.data.groups : [];
    h.act('anna', { type: 'host_merge_groups', promptId: id, groupIds: [groups[0].id, groups[1].id] }).act('anna', { type: 'host_next' });
    expect(h.state.scores).toMatchObject({ anna: 100, ben: 100 });
  });
});

describe('moderator and AI', () => {
  afterEach(() => setServices({ ai: null, voice: null }));

  const herdSetup = (texts: Record<string, string>) => {
    const h = harness({ rounds: [{ type: 'herd', prompts: 1, multiplier: 1 }] });
    h.tick().tick();
    const id = (h.state.data as { prompt: { id: string } }).prompt.id;
    for (const s of seats) h.act(s.id, { type: 'submit_answer', promptId: id, text: texts[s.id] });
    return { h, id };
  };

  it('herd: the AI jury merges what means the same, then the groups are shown', async () => {
    setServices({
      ai: { groupHerd: async (_q, groups) => [[groups.find(g => g.answer === 'Dackel')!.id, groups.find(g => g.answer === 'Hund')!.id]], decoys: async () => [] },
      voice: null,
    });
    const { h } = herdSetup({ anna: 'Hund', ben: 'Dackel', cleo: 'Katze', dana: 'Maus' });
    h.tick();
    expect(h.state.phase).toBe('reveal');
    expect(viewFor(h.state, 'ben')).toMatchObject({ data: { judging: true, groups: null } });
    expect(h.cues).not.toContain('reveal');
    await h.settle();
    const d = h.state.data?.kind === 'herd' ? h.state.data : null;
    expect(d?.judging).toBe(false);
    expect(d?.groups.find(g => g.label === 'Hund')?.members.sort()).toEqual(['anna', 'ben']);
    expect(h.timers.has('judge')).toBe(false);
    expect(h.cues).toContain('reveal');
    h.act('anna', { type: 'host_next' });
    expect(h.state.scores).toMatchObject({ anna: 100, ben: 100, cleo: 0 });
  });

  it('herd: without a verdict in time the plain grouping counts, a late verdict is ignored', async () => {
    setServices({ ai: { groupHerd: async () => [], decoys: async () => [] }, voice: null });
    const { h } = herdSetup({ anna: 'Hund', ben: 'Dackel', cleo: 'Katze', dana: 'Maus' });
    h.tick();
    const judge = h.timers.get('judge')!;
    expect(judge).toMatchObject({ type: 'ai_herd', merges: null });
    h.act('system', judge);
    expect(h.state.data).toMatchObject({ judging: false });
    const late = h.runs[0];
    h.runs.length = 0;
    h.act('system', late.then([['g0', 'g1']]));
    expect(h.state.data?.kind === 'herd' && h.state.data.groups.length).toBe(4);
  });

  it('herd: the host can skip the jury', () => {
    setServices({ ai: { groupHerd: () => new Promise(() => {}), decoys: async () => [] }, voice: null });
    const { h } = herdSetup({ anna: 'Hund', ben: 'Hund', cleo: 'Katze', dana: 'Maus' });
    h.tick();
    h.act('anna', { type: 'host_next' });
    expect(h.state).toMatchObject({ phase: 'reveal', data: { judging: false } });
    h.act('anna', { type: 'host_next' });
    expect(h.state.phase).toBe('result');
  });

  it('bluff: stand-in lies from the AI fill in for missing lies, never the truth', async () => {
    setServices({ ai: { groupHerd: async () => [], decoys: async (_q, truth) => [truth, 'Zebra', 'Giraffe'] }, voice: null });
    const h = harness({ rounds: [{ type: 'bluff', prompts: 1, multiplier: 1 }] });
    h.tick();
    expect(h.runs).toHaveLength(1);
    await h.settle();
    const d = h.state.data?.kind === 'bluff' ? h.state.data : null;
    expect(d?.aiDecoys).toEqual(['Zebra', 'Giraffe']);
    // Pack decoys removed: the AI's have to step in
    d!.prompt.decoys = [];
    h.tick(); // → input
    h.act('anna', { type: 'submit_answer', promptId: d!.prompt.id, text: 'Lama' });
    h.tick(); // → vote
    const options = h.state.data?.kind === 'bluff' ? h.state.data.options : [];
    // 3 players without a lie → both stand-ins; the truth once
    expect(options.filter(o => o.decoy).map(o => o.text).sort()).toEqual(['Giraffe', 'Zebra']);
    expect(options.filter(o => o.truth)).toHaveLength(1);
  });

  /** A voice that knows every text and talks for `ms` */
  const voice = (ms: number, known: (text: string) => boolean = () => true) => ({
    clip: (text: string) => (known(text) ? { file: 'x.mp3', ms, text } : null),
  });

  it('welcomes, explains the round and reads each prompt; the phase lasts while it talks', () => {
    setServices({ ai: null, voice: voice(2000) });
    const h = harness({ rounds: [{ type: 'mostLikely', prompts: 2, multiplier: 2 }] });
    // Welcome, the round's name, how it works, double points
    expect(h.said).toHaveLength(4);
    expect(h.said[2]).toContain('Wer von euch würde am ehesten');
    expect(h.said[3]).toMatch(/doppelt/);
    expect(h.state.deadline).toBeGreaterThanOrEqual(h.state.talkUntil!);
    h.tick(); // → intro: the prompt is read
    expect(h.said[4]).toMatch(/^Wer würde am ehesten .+\?$/);
    // With the narrator switched off nothing is said
    h.state.config.narrator = false;
    const n = h.said.length;
    h.tick().tick();
    expect(h.said).toHaveLength(n);
  });

  it('the host skipping ahead cuts the moderator off', () => {
    setServices({ ai: null, voice: voice(5000) });
    const h = harness({ rounds: [{ type: 'herd', prompts: 1, multiplier: 1 }] });
    expect(h.state.talkUntil).not.toBeNull();
    h.act('anna', { type: 'host_next' });
    expect(h.cues).toContain('hush');
    // Only the prompt's reading (said after the cut) is still running
    expect(h.state.talkUntil).toBeLessThanOrEqual(h.state.deadline!);
  });

  it('a text without a clip stays silent', () => {
    setServices({ ai: null, voice: voice(1000, () => false) });
    const h = harness({ rounds: [{ type: 'herd', prompts: 1, multiplier: 1 }] });
    expect(h.said).toEqual([]);
    expect(h.state.talkUntil).toBeNull();
  });

  it('waits for the moderator: no early end while reading', () => {
    setServices({ ai: null, voice: voice(6000) });
    const h = harness({ rounds: [{ type: 'mostLikely', prompts: 1, multiplier: 1 }] });
    h.state.talkUntil = null; // the welcome is over (the harness doesn't move the clock on ticks)
    h.tick(); // → intro, reading
    h.tick(); // → vote: the reading (6 s) still runs
    const id = (h.state.data as { prompt: { id: string } }).prompt.id;
    for (const s of seats) h.act(s.id, { type: 'submit_vote', promptId: id, optionId: 'anna' });
    // Everyone voted, but the reading still runs: no early end before it's over
    expect(h.state.deadline).toBeGreaterThanOrEqual(h.state.talkUntil!);
  });

  it('duel: each vote reads its prompt and asks to vote; names and answers are never read', () => {
    setServices({ ai: null, voice: voice(1500) });
    const h = harness({ rounds: [{ type: 'duel', prompts: 1, multiplier: 1 }], narrator: true });
    h.tick().tick(); // → input
    const d = () => (h.state.data?.kind === 'duel' ? h.state.data : null)!;
    for (const duel of d().duels) {
      h.act(duel.a, { type: 'submit_answer', promptId: duel.id, text: `A von ${duel.a}` });
      h.act(duel.b, { type: 'submit_answer', promptId: duel.id, text: `B von ${duel.b}` });
    }
    const before = h.said.length;
    h.tick();
    expect(h.state.phase).toBe('vote');
    expect(h.said.length).toBe(before + 2);
    expect(h.said[before]).toBe(d().duels[0].prompt.spoken);
    for (const id of ['anna', 'ben', 'cleo', 'dana']) {
      for (const line of h.said) expect(line).not.toContain(id[0].toUpperCase() + id.slice(1));
      for (const line of h.said) expect(line).not.toContain(`von ${id}`);
    }
  });

});

describe('standings between two rounds', () => {
  afterEach(() => setServices({ ai: null, voice: null }));
  const two = { rounds: [{ type: 'mostLikely' as const, prompts: 2, multiplier: 1 }, { type: 'mostLikely' as const, prompts: 1, multiplier: 1 }] };

  /** Host skips until the phase comes up */
  function until(h: ReturnType<typeof harness>, phase: string) {
    for (let i = 0; i < 40 && h.state.phase !== phase; i++) h.act('anna', { type: 'host_next' });
    expect(h.state.phase).toBe(phase);
    return h;
  }

  it('comes once per round, not between questions and not after the last round', () => {
    const h = harness(two);
    const seen: string[] = [];
    while (h.state.phase !== 'over') { seen.push(h.state.phase); h.tick(); }
    expect(seen.filter(p => p === 'standings')).toHaveLength(1);
    expect(seen.slice(0, seen.indexOf('standings')).filter(p => p === 'intro')).toHaveLength(2);
    expect(seen.at(-1)).toBe('result');
  });

  it('runs on by itself and can be skipped by the host only', () => {
    const h = until(harness(two), 'standings');
    expect(h.timers.has('phase')).toBe(true);
    expect(h.state.deadline! - h.state.phaseAt!).toBe(7000);
    expect(() => h.act('ben', { type: 'host_next' })).toThrow(GameError);
    h.act('anna', { type: 'host_next' });
    expect(h.state).toMatchObject({ phase: 'roundIntro', round: 1, step: 0 });
  });

  it('survives players leaving, pausing for too few, and nobody has to act', () => {
    const h = until(harness(two), 'standings');
    expect(viewFor(h.state, 'anna')).toMatchObject({ expected: [], done: [] });
    expect(plugin.needsAction!(h.state, 'anna')).toBe(false);
    h.change('dana', 'left');
    expect(h.state.phase).toBe('standings');
    expect(viewFor(h.state, 'tv').players).toHaveLength(3);
    h.change('cleo', 'left');
    expect(h.state.paused?.reason).toBe('players');
    expect(h.state.phase).toBe('standings');
  });

  it('Ronny closes the round over the standings and is not cut off', () => {
    setServices({ ai: null, voice: { clip: text => ({ file: 'x.mp3', ms: 9000, text }) } });
    const h = harness(two);
    until(h, 'result').act('anna', { type: 'host_next' });
    until(h, 'result');
    const n = h.said.length;
    h.act('anna', { type: 'host_next' });
    expect(h.state.phase).toBe('standings');
    expect(h.said).toHaveLength(n + 1);
    expect(h.state.deadline).toBeGreaterThanOrEqual(h.state.talkUntil!);
    // The next (and last) round is announced, not closed again
    h.tick();
    expect(h.said[n + 1]).toMatch(/letzte Runde/i);
  });

  it('goes on with a state from before the standings', () => {
    const h = harness(two);
    until(h, 'result');
    for (const key of ['phaseAt', 'roundScores', 'explain'] as const) delete h.state[key];
    expect(viewFor(h.state, 'tv')).toMatchObject({ phaseAt: null, before: null, explain: null });
    h.act('anna', { type: 'host_next' });
    until(h, 'result').act('anna', { type: 'host_next' });
    expect(viewFor(h.state, 'tv')).toMatchObject({ phase: 'standings', before: {} });
    until(h, 'over');
    // In a later round nobody knows the old scores: they simply stand
    const later = structuredClone(h.state);
    Object.assign(later, { phase: 'standings', round: 1, scores: { anna: 300 } });
    delete later.roundScores;
    expect(viewFor(later, 'tv').before).toEqual({ anna: 300 });
  });

  it('tells the screens when the explanation is read', () => {
    setServices({ ai: null, voice: { clip: text => ({ file: 'x.mp3', ms: 4000, text }) } });
    const h = harness(two);
    // Behind the welcome and the round's name (4 s + 0.6 s each)
    expect(viewFor(h.state, 'tv').explain).toEqual({ after: 9200, ms: 4600 });
    setServices({ ai: null, voice: null });
    expect(viewFor(harness(two).state, 'tv').explain).toEqual({ after: 1500, ms: 4000 });
  });
});
