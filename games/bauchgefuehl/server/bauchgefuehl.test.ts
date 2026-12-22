import { afterEach, describe, expect, it } from 'vitest';
import { GameError, type SeatInfo } from '@games/shared';
import { explainCards } from '../shared/explain';
import { average, blitzWinner, groupOrder, rankPoints, scalePoints, scoreWho } from '../shared/scoring';
import { FINALE_FACTOR, MS, PER_ROUND, ROUND_TYPES, SECONDS, type BgAction, type BgConfig, type BgState, type RoundType } from '../shared/types';
import { checkClue, createState, expected, makePlan, onAction, onPlayerChange, pickAwards, podiumSteps, setVoice, start, type Ctx } from './engine';
import plugin, { validateConfig } from './index';
import { itemsOf } from './packs';
import { viewFor } from './view';

afterEach(() => setVoice(null));

describe('scoring', () => {
  it('gradmesser: closer is better, exact edges', () => {
    expect([0, 3, 3.1, 7, 12, 18, 25, 25.1, 60].map(d => scalePoints(50 + d > 100 ? 0 : 50 + d, 50 + d > 100 ? 60 : 50))).toEqual([5, 5, 4, 4, 3, 2, 1, 0, 0]);
  });
  it('average is rounded and never NaN', () => {
    expect(average([])).toBe(0);
    expect(average([5, 0, 3])).toBe(3);
  });
  it('wer kennt wen: right guesses, subject capped, nothing without an answer', () => {
    expect(scoreWho('a', { a: 2, b: 2, c: 1 })).toEqual({ a: 1, b: 2 });
    expect(scoreWho('a', { b: 2, c: 1 })).toEqual({});
    const all = Object.fromEntries('abcdefghij'.split('').map(id => [id, 0]));
    expect(scoreWho('a', all).a).toBe(5);
    expect(scoreWho('a', { a: 0, b: 1 })).toEqual({});
  });
  it('blitz: majority, tie, minority, everyone the same', () => {
    expect(blitzWinner(3, 1, false)).toBe('a');
    expect(blitzWinner(3, 1, true)).toBe('b');
    expect(blitzWinner(2, 2, false)).toBe('both');
    expect(blitzWinner(2, 2, true)).toBe('both');
    expect(blitzWinner(4, 0, true)).toBe('none');
    expect(blitzWinner(4, 0, false)).toBe('a');
    expect(blitzWinner(0, 0, false)).toBe('none');
  });
  it('ranking: average order, and points for places off', () => {
    const g = groupOrder([[0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 0, 2, 3, 4]], 5);
    expect(g.solution).toEqual([0, 1, 2, 3, 4]);
    expect(g.average[0]).toBeCloseTo(4 / 3);
    expect(rankPoints([0, 1, 2, 3, 4], [0, 1, 2, 3, 4])).toBe(5);
    expect(rankPoints([1, 0, 2, 3, 4], [0, 1, 2, 3, 4])).toBe(4);
    expect(rankPoints([4, 3, 2, 1, 0], [0, 1, 2, 3, 4])).toBe(0);
  });
});

describe('match plan', () => {
  it('starts with the blitz, ends with the gradmesser, never the same type twice in a row', () => {
    for (let seed = 1; seed < 60; seed++) {
      let s = seed;
      const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (const rounds of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
        const plan = makePlan([...ROUND_TYPES], rounds, random);
        expect(plan).toHaveLength(rounds);
        expect(plan[0]).toBe('blitz');
        expect(plan.at(-1)).toBe('scale');
        expect(plan.some((t, i) => t === plan[i - 1])).toBe(false);
        if (rounds >= 5) expect(new Set(plan).size).toBe(4);
      }
      for (const types of [['scale', 'who'], ['blitz', 'rank'], ['who', 'blitz', 'scale']] as RoundType[][]) {
        const plan = makePlan(types, 8, random);
        expect(plan).toHaveLength(8);
        expect(plan.some((t, i) => t === plan[i - 1])).toBe(false);
      }
    }
    expect(makePlan(['who'], 3, Math.random)).toEqual(['who', 'who', 'who']);
  });
});

describe('clues', () => {
  const item = { id: 'x', left: { icon: '', text: 'riecht gut' }, right: { icon: '', text: 'gefährlich' } };
  const check = (text: string) => { const r = checkClue(text, { item }); return 'error' in r ? r.error.split('.')[1] : r.clue; };
  it('is one word, no number, not on the scale', () => {
    expect(check('  Käsefuß ')).toBe('Käsefuß');
    expect(check('Haifisch-Becken')).toBe('Haifisch-Becken');
    expect(check('')).toBe('empty');
    expect(check('...')).toBe('empty');
    expect(check('zwei Wörter')).toBe('one_word');
    expect(check('80%')).toBe('no_numbers');
    expect(check('Teil3')).toBe('no_numbers');
    expect(check('Gefährlich')).toBe('on_scale');
    expect(check('ungefährlich')).toBe('on_scale');
    expect(check('x'.repeat(60))).toHaveLength(24);
  });
});

// ── Full games ──────────────────────────────────────────────────────────────

const NAMES = ['anna', 'ben', 'cleo', 'dana', 'emil', 'finn'];

function harness(over: Partial<BgConfig> = {}, count = 4, opts: { voice?: number; seed?: number } = {}) {
  const seats: SeatInfo[] = NAMES.slice(0, count).map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), teamId: null }));
  const v = validateConfig({ ...plugin.defaultConfig, ...over });
  if ('error' in v) throw new Error(v.error);
  if (opts.voice) setVoice({ clip: text => ({ file: 'x.mp3', ms: opts.voice!, text }) });
  let seed = opts.seed ?? 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const timers = new Map<string, { at: number; action: BgAction }>();
  const said: Array<{ at: number; text: string; phase: string }> = [];
  const cues: string[] = [];
  let now = 1_000_000;
  let state: BgState;
  const ctx = (): Ctx => ({
    room: 'TEST', admins: ['anna'], now, random,
    schedule: (id, ms, action) => { timers.set(id, { at: now + ms, action }); },
    cancel: id => { timers.delete(id); },
    cue: (kind, ms = 0, data) => { cues.push(kind); if (kind === 'say') said.push({ at: now + ms, text: (data as { text: string }).text, phase: state?.phase }); },
    run: () => { throw new Error('no jobs'); },
    log: () => {},
  }) as Ctx;
  state = createState(seats, v.config, itemsOf(v.config.packs), new Set(), random).state;
  state = start(state, ctx());
  const h = {
    get state() { return state; },
    get now() { return now; },
    said, cues, timers,
    pass(ms: number) { now += ms; return h; },
    act(by: string, action: BgAction, ms = 10) { now += ms; state = onAction(structuredClone(state), by, action, ctx()); return h; },
    /** The next timer fires on time */
    tick() {
      const t = timers.get('phase');
      if (!t) throw new Error(`no timer in ${state.phase}`);
      now = Math.max(now, t.at);
      timers.delete('phase');
      state = onAction(structuredClone(state), 'system', t.action, ctx());
      return h;
    },
    fire(id: string) {
      const t = timers.get(id)!;
      now = Math.max(now, t.at);
      timers.delete(id);
      state = onAction(structuredClone(state), 'system', t.action, ctx());
      return h;
    },
    change(id: string, change: 'online' | 'offline' | 'left') { now += 10; state = onPlayerChange(structuredClone(state), id, change, ctx()); return h; },
    view: (who: string) => viewFor(state, who as never),
    until(pred: (s: BgState) => boolean, max = 400) {
      for (let i = 0; !pred(state); i++) {
        if (i > max) throw new Error(`never happened, stuck in ${state.phase}`);
        h.tick();
      }
      return h;
    },
    /** Everyone does something for the running question */
    everyone(pick = (i: number) => i % 2) {
      const d = state.data!;
      state.players.map(p => p.id).forEach((id, i) => {
        if (!expected(state).includes(id)) return;
        if (d.kind === 'scale') h.act(id, { type: 'slide', id: d.item.id, value: 20 + i * 10, done: true });
        if (d.kind === 'who') h.act(id, { type: 'pick', id: d.item.id, option: pick(i) });
        if (d.kind === 'blitz') h.act(id, { type: 'vote', id: d.item.id, side: pick(i) ? 'b' : 'a' });
        if (d.kind === 'rank') h.act(id, { type: 'order', id: d.item.id, order: pick(i) ? [1, 0, 2, 3, 4] : [0, 1, 2, 3, 4], done: true });
      });
      return h;
    },
  };
  return h;
}
const err = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof GameError ? e.code ?? e.message : String(e); } return null; };
const isAnswer = (kind: RoundType) => (s: BgState) => s.phase === 'answer' && s.data?.kind === kind;

describe('whole match', () => {
  for (const count of [3, 4, 6]) {
    it(`plays to the end with ${count} players who all act`, () => {
      const h = harness({}, count, { voice: 2500, seed: count });
      const seen = new Set<string>();
      for (let i = 0; h.state.phase !== 'over' && i < 600; i++) {
        const s = h.state;
        if (s.phase === 'clue') { seen.add('clue'); h.act((s.data as { giver: string }).giver, { type: 'clue', id: s.data!.item.id, text: 'Quatsch' }); }
        if (s.phase === 'answer') { seen.add(s.data!.kind); h.everyone(); }
        h.tick();
      }
      expect(h.state.phase).toBe('over');
      expect(seen.size).toBe(5);
      expect(h.timers.has('phase')).toBe(false);
      expect(new Set(h.state.used).size).toBe(h.state.used.length);
      const result = plugin.result(h.state)!;
      expect(result.ranking).toHaveLength(count);
      expect(result.ranking[0].place).toBe(1);
      const minutes = (h.now - 1_000_000) / 60_000;
      expect(minutes).toBeGreaterThan(6);
      expect(minutes).toBeLessThan(35);
      // Fair turns in the spotlight
      const all = Object.values(h.state.turns).map(t => t.scale + t.who + t.rank);
      expect(Math.max(...all) - Math.min(...all)).toBeLessThanOrEqual(3);
      // Never the same line twice in a row
      expect(h.said.some((l, i) => l.text === h.said[i - 1]?.text)).toBe(false);
    });
  }

  it('runs through on its own when nobody does anything', () => {
    const h = harness({}, 4).until(s => s.phase === 'over', 900);
    expect(Object.values(h.state.scores).every(n => n === 0)).toBe(true);
  });

  it('counts the finale double', () => {
    const h = harness({ rounds: 3, types: ['blitz'] }).until(s => s.round === 2 && s.phase === 'answer');
    const before = { ...h.state.scores };
    h.everyone(() => 0).tick();
    expect(h.state.scores.anna - before.anna).toBe(FINALE_FACTOR);
    // The standings don't give the finale away
    expect(h.view('tv').scores).toEqual(h.state.before);
  });
});

describe("Ronny's timing", () => {
  it('explains a type fully the first time, before anyone has to act, and never again', () => {
    const h = harness({ rounds: 12 }, 4, { voice: 5000 });
    const intros: Record<string, number> = {};
    while (h.state.phase !== 'over') {
      if (h.state.phase === 'intro' && h.state.beat === 0) {
        const type = h.state.plan[h.state.round];
        const first = !intros[type];
        intros[type] = (intros[type] ?? 0) + 1;
        const cards = explainCards(type, 'normal');
        expect(h.state.beats).toBe(first ? cards.length + 1 : 1);
        if (first) {
          for (const card of cards) {
            h.tick();
            expect(h.state.phase).toBe('intro');
            expect(h.said.at(-1)!.text).toBe(card.text);
          }
        }
      }
      h.tick();
    }
    expect(Object.keys(intros)).toHaveLength(4);
  });

  it('starts the clock when he has finished, and never ends a phase while he talks', () => {
    const h = harness({}, 4, { voice: 4000 });
    for (let i = 0; h.state.phase !== 'over' && i < 700; i++) {
      const s = h.state;
      if (s.phase === 'answer' || s.phase === 'clue') {
        const seconds = SECONDS.normal[s.phase === 'clue' ? 'clue' : s.data!.kind];
        expect(s.clockFrom).toBeGreaterThanOrEqual(s.talkUntil);
        expect(s.deadline! - s.clockFrom!).toBe(seconds * 1000);
      }
      if (s.deadline !== null) expect(s.deadline).toBeGreaterThanOrEqual(s.talkUntil);
      h.tick();
    }
    // One line after the other
    for (let i = 1; i < h.said.length; i++) expect(h.said[i].at - h.said[i - 1].at).toBeGreaterThanOrEqual(4000);
  });

  it('silent show: everything is shown long enough to read', () => {
    const h = harness({ narrator: false }).until(s => s.phase === 'intro' && s.beat === 1);
    expect(h.said).toHaveLength(0);
    expect(h.state.phaseMs).toBeGreaterThan(MS.card);
  });

  it('a pause stops him, then he says the cut line again', () => {
    const h = harness({}, 4, { voice: 5000 }).until(s => s.phase === 'intro' && s.beat === 2);
    const text = h.said.at(-1)!.text;
    h.act('anna', { type: 'host_pause' }, 1000);
    expect(h.cues.at(-1)).toBe('hush');
    expect(h.timers.has('phase')).toBe(false);
    expect(h.view('ben').deadline).toBeNull();
    h.act('anna', { type: 'host_resume' }, 60_000);
    expect(h.said.at(-1)!.text).toBe(text);
    expect(h.state.deadline).toBeGreaterThanOrEqual(h.now + 5000);
  });

  it('a pause keeps the time that was left', () => {
    const h = harness({ narrator: false }).until(isAnswer('blitz'));
    h.act('anna', { type: 'host_pause' }, 3000).act('anna', { type: 'host_resume' }, 60_000);
    expect(h.state.deadline! - h.now).toBe(5000);
  });

  it('skipping the explanation goes straight to the question', () => {
    const h = harness({}, 4, { voice: 5000 }).until(s => s.phase === 'intro' && s.beat === 1);
    h.act('anna', { type: 'host_next' });
    expect(h.cues).toContain('hush');
    expect(h.state.phase).toBe('answer');
  });
});

describe('gradmesser', () => {
  const upTo = () => harness({ types: ['scale'], rounds: 3 }).until(s => s.phase === 'clue');
  it('only the clue giver sees the target until it opens', () => {
    const h = upTo();
    const d = h.state.data as { giver: string; target: number; item: { id: string } };
    const other = NAMES.slice(0, 4).find(n => n !== d.giver)!;
    const target = (who: string) => (h.view(who).data as { target: number | null }).target;
    expect(target(d.giver)).toBe(d.target);
    for (const who of [other, 'tv', 'spectator']) expect(target(who)).toBeNull();
    expect(err(() => h.act(other, { type: 'clue', id: d.item.id, text: 'Hallo' }))).toBe('not_allowed');
    h.act(d.giver, { type: 'clue', id: d.item.id, text: 'Hallo' });
    h.tick();
    expect(h.state.phase).toBe('answer');
    expect(err(() => h.act(d.giver, { type: 'slide', id: d.item.id, value: 5, done: true }))).toBe('not_allowed');
    h.act(other, { type: 'slide', id: d.item.id, value: d.target, done: true });
    expect((h.view('tv').data as { guesses: unknown }).guesses).toBeNull();
    h.tick(); // flags
    expect(target('tv')).toBeNull();
    h.tick(); // target
    expect(target('tv')).toBe(d.target);
    expect((h.view('tv').data as { points: unknown }).points).toBeNull();
    expect(h.state.scores[other]).toBe(0);
    h.tick(); // points
    expect(h.state.scores[other]).toBe(5);
    expect(h.state.scores[d.giver]).toBe(5);
  });
  it('without a clue the others still guess, the giver gets nothing', () => {
    const h = upTo();
    const d = h.state.data as { giver: string; target: number };
    h.tick();
    expect(h.state.phase).toBe('answer');
    h.everyone().until(s => s.phase === 'reveal' && s.beat === 2);
    expect(h.state.scores[d.giver]).toBe(0);
  });
  it('the giver leaves: somebody else gets the same scale', () => {
    const h = upTo();
    const d = h.state.data as { giver: string; item: { id: string } };
    h.change(d.giver, 'left');
    const e = h.state.data as { giver: string; item: { id: string } };
    expect(h.state.phase).toBe('clue');
    expect(e.item.id).toBe(d.item.id);
    expect(e.giver).not.toBe(d.giver);
  });
  it('the giver is offline: only a short wait', () => {
    const h = upTo();
    h.change((h.state.data as { giver: string }).giver, 'offline');
    expect(h.state.deadline! - h.now).toBeLessThanOrEqual(MS.giverBack);
  });
});

describe('wer kennt wen', () => {
  it('hides guesses and answer, then scores', () => {
    const h = harness({ types: ['who'], rounds: 3 }).until(isAnswer('who'));
    const d = h.state.data as { subject: string };
    expect((h.view('tv').data as { q: string }).q).not.toContain('{name}');
    h.everyone(() => 2);
    h.tick();
    expect(h.view('tv').data).toMatchObject({ answer: null, points: null });
    expect(Object.keys((h.view('tv').data as { guesses: object }).guesses)).not.toContain(d.subject);
    h.tick();
    expect(h.view('tv').data).toMatchObject({ answer: 2, points: null });
    h.tick();
    expect(h.state.scores[d.subject]).toBe(3);
  });
  it('the subject leaves: a new question about somebody else', () => {
    const h = harness({ types: ['who'], rounds: 3 }).until(isAnswer('who'));
    const d = h.state.data as { subject: string; item: { id: string } };
    h.change(d.subject, 'left');
    expect(h.state.phase).toBe('answer');
    expect((h.state.data as { subject: string }).subject).not.toBe(d.subject);
    expect(h.state.data!.item.id).not.toBe(d.item.id);
  });
});

describe('mehrheits-blitz', () => {
  it('five questions, the last one announced as minority', () => {
    const h = harness({ types: ['blitz'], rounds: 3 }).until(isAnswer('blitz'));
    const kinds: boolean[] = [];
    while (h.state.round === 0 && h.state.phase !== 'standings') {
      if (h.state.phase === 'answer') { kinds.push((h.state.data as { minority: boolean }).minority); h.everyone(i => (i === 0 ? 1 : 0)); }
      h.tick();
    }
    expect(kinds).toEqual([false, false, false, false, true]);
    // Anna is alone every time: only the last question pays her
    expect(h.state.scores).toMatchObject({ anna: 1, ben: 4, cleo: 4, dana: 4 });
  });
  it('ends early when everyone online has voted; a late tap is refused', () => {
    const h = harness({ types: ['blitz'], rounds: 3, narrator: false }).until(isAnswer('blitz'));
    const id = h.state.data!.item.id;
    h.change('dana', 'offline');
    h.everyone();
    expect(h.state.deadline! - h.now).toBeLessThanOrEqual(MS.early);
    h.tick();
    expect(h.state.phase).toBe('reveal');
    expect(err(() => h.act('ben', { type: 'vote', id, side: 'a' }))).toBe('bauchgefuehl.too_late');
  });
  it('with two players left it turns into wer kennt wen', () => {
    const h = harness({ types: ['blitz'], rounds: 3 }, 3).until(s => s.phase === 'standings');
    h.change('cleo', 'left').tick();
    expect(h.state.plan[1]).toBe('who');
  });
});

describe('ranking', () => {
  it('group order, then one player’s order', () => {
    const h = harness({ types: ['rank'], rounds: 3 }).until(isAnswer('rank'));
    expect((h.state.data as { solo: string | null }).solo).toBeNull();
    h.everyone(i => (i === 0 ? 1 : 0)).tick();
    // From the bottom up: only place five is out yet
    expect((h.view('tv').data as { solution: unknown }).solution).toEqual([null, null, null, null, 4]);
    h.until(s => s.phase === 'reveal' && s.beat === s.beats - 1);
    expect(h.state.scores).toMatchObject({ anna: 4, ben: 5 });
    h.tick();
    expect(h.state.phase).toBe('announce');
    h.tick();
    const solo = (h.state.data as { solo: string }).solo;
    expect(solo).toBeTruthy();
    const before = h.state.scores[solo];
    h.everyone(() => 0).until(s => s.phase === 'reveal' && s.beat === s.beats - 1);
    expect(h.state.scores[solo] - before).toBe(5);
  });
  it('drafts count when the time is up; without the star’s order the group decides', () => {
    const h = harness({ types: ['rank'], rounds: 3 }).until(s => s.phase === 'answer' && s.data?.kind === 'rank' && !!s.data.solo);
    const d = h.state.data as { solo: string; item: { id: string } };
    const other = NAMES.slice(0, 4).find(n => n !== d.solo)!;
    h.act(other, { type: 'order', id: d.item.id, order: [4, 3, 2, 1, 0], done: false }).tick();
    expect(h.state.data).toMatchObject({ solo: null, solution: [4, 3, 2, 1, 0] });
    expect(err(() => h.act(other, { type: 'order', id: d.item.id, order: [0, 0, 1, 2, 3], done: true }))).toBeTruthy();
  });
});

describe('players come and go', () => {
  it('pauses below two and goes on when somebody is back', () => {
    const h = harness({}, 3).until(isAnswer('blitz'));
    h.change('ben', 'offline').change('cleo', 'offline');
    h.fire('away:ben').fire('away:cleo');
    expect(h.state.paused?.reason).toBe('players');
    expect(err(() => h.act('anna', { type: 'host_resume' }))).toBe('bauchgefuehl.too_few_players');
    h.change('ben', 'online');
    expect(h.state.paused).toBeNull();
    expect(h.timers.has('phase')).toBe(true);
  });
  it('anyone can leave in any phase', () => {
    for (let step = 0; step < 90; step += 4) {
      const h = harness({ rounds: 4 }, 4, { seed: step + 1 });
      for (let i = 0; i < step && h.state.phase !== 'over'; i++) { if (h.state.phase === 'answer') h.everyone(); h.tick(); }
      const star = (h.state.data as { subject?: string; giver?: string; solo?: string } | null);
      h.change(star?.subject ?? star?.giver ?? star?.solo ?? 'ben', 'left');
      for (const who of ['anna', 'cleo', 'tv']) h.view(who);
      h.until(s => s.phase === 'over', 900);
    }
  });
});

describe('end', () => {
  it('awards go to different players, the podium shares places on a tie', () => {
    const h = harness({ rounds: 3 }).until(s => s.phase === 'over', 900);
    const s = structuredClone(h.state);
    s.scores = { anna: 10, ben: 10, cleo: 7, dana: 3 };
    expect(podiumSteps(s)).toEqual([{ place: 3, ids: ['cleo'] }, { place: 1, ids: ['anna', 'ben'] }]);
    for (const id of NAMES.slice(0, 4)) s.stats[id] = { scalePoints: 9, scaleCount: 3, whoRight: 3, seenOf: 4, seenBy: 1, majority: 5, minority: 2, rankPoints: 8 };
    const awards = pickAwards(s, Math.random);
    expect(awards).toHaveLength(4);
    expect(new Set(awards.map(a => a.player)).size).toBe(4);
  });
  it('the winner stays secret until the end', () => {
    const h = harness({ rounds: 3, types: ['blitz'] });
    while (h.state.phase !== 'ceremony') { if (h.state.phase === 'answer') h.everyone(i => (i === 3 ? 1 : 0)); h.tick(); }
    while (h.state.phase === 'ceremony') {
      const v = h.view('tv');
      expect(v.podium!.some(p => p.place === 1)).toBe(false);
      expect(v.scores).toEqual(h.state.before);
      h.tick();
    }
    expect(h.view('tv').podium!.at(-1)!.place).toBe(1);
  });
});

describe('settings', () => {
  it('cleans up what comes in', () => {
    expect(validateConfig({ packs: [] })).toEqual({ error: 'bauchgefuehl.no_packs' });
    expect(validateConfig({ types: [] })).toEqual({ error: 'bauchgefuehl.no_types' });
    expect(validateConfig({ rounds: 99, tempo: 'x', packs: ['familie', 'nix'] })).toMatchObject({ config: { rounds: 12, tempo: 'normal', packs: ['familie'] } });
  });
  it('questions a room had do not come back until they run out', () => {
    const all = itemsOf(['standard']);
    const played = new Set(all.who.slice(3).map(x => x.id));
    const seats = NAMES.slice(0, 3).map(id => ({ id, name: id, teamId: null }));
    const cfg = { ...plugin.defaultConfig, types: ['who'] as RoundType[], rounds: 3 };
    expect(createState(seats, cfg, all, played, Math.random).recycled).toEqual(['who']);
    const some = new Set(all.who.slice(0, 5).map(x => x.id));
    const { state, recycled } = createState(seats, cfg, all, some, Math.random);
    expect(recycled).toEqual([]);
    expect(state.pool.who.some(x => some.has(x.id))).toBe(false);
    expect(PER_ROUND.who * 3).toBeLessThanOrEqual(state.pool.who.length);
  });
});
