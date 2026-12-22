import { afterEach, describe, expect, it } from 'vitest';
import type { SeatInfo } from '@games/shared';
import { cardsEn, explainSteps, inWords, VARIANTS } from '../shared/explain';
import { FINALE_FACTOR, MAX_SEATS, MS, NO_IDEA, POINTS, ROUND_TYPES, SECONDS, SMUGGLE_OPTIONS, SMUGGLE_WORDS, WORD_OPTIONS, type CluelessData, type ExpertData, type LiesData, type RoundType, type SwAction, type SwConfig, type SwState } from '../shared/types';
import { accusedOf, createState, expected, makePlan, needsAction, onAction, onPlayerChange, ranking, seatsFor, setVoice, speakerOf, start, type Ctx } from './engine';
import plugin, { validateConfig } from './index';
import { contentOf, PACKS } from './packs';
import { viewFor } from './view';

const NAMES = ['anna', 'ben', 'cleo', 'dana', 'emil', 'frieda', 'gustav', 'hanna', 'ilse', 'jonas', 'karla', 'lena', 'max', 'nora', 'oskar', 'paula', 'quentin', 'rosa', 'sven', 'tina'];
const seatsOf = (n: number): SeatInfo[] => NAMES.slice(0, n).map(id => ({ id, name: id, teamId: null }));

/** A room with a controlled clock: timers fire when the clock gets there */
function room(n: number, over: Partial<SwConfig> = {}, plan?: RoundType[], seed0 = 7) {
  const v = validateConfig({ ...plugin.defaultConfig, ...over });
  if ('error' in v) throw new Error(v.error);
  let seed = seed0;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const timers = new Map<string, { at: number; action: SwAction }>();
  const said: Array<{ text: string; at: number; ms: number }> = [];
  const cues: string[] = [];
  let now = 1_000_000;
  const ctx = (): Ctx => ({
    room: 'TEST', admins: ['anna'], now, random,
    schedule: (id, ms, action) => { timers.set(id, { at: now + ms, action }); },
    cancel: id => { timers.delete(id); },
    cue: (kind, ms, data) => { cues.push(kind); if (kind === 'say') said.push({ at: now + (ms ?? 0), ...(data as { text: string; ms: number }) }); },
    run: () => {}, log: () => {},
  });
  let state: SwState = createState(seatsOf(n), v.config, new Set(), random);
  if (plan) state.plan = plan;
  state = start(state, ctx());
  const r = {
    get s() { return state; },
    get now() { return now; },
    said, cues, timers,
    ids: () => state.players.map(p => p.id),
    act(by: string, action: SwAction) { state = onAction(structuredClone(state), by, action, ctx()); },
    change(id: string, c: 'online' | 'offline' | 'left') { state = onPlayerChange(structuredClone(state), id, c, ctx()); },
    /** Let the next timer fire */
    step() {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) throw new Error(`nothing scheduled in ${state.phase}`);
      timers.delete(next[0]);
      now = Math.max(now, next[1].at);
      state = onAction(structuredClone(state), 'system', next[1].action, ctx());
    },
    wait(ms: number) { now += ms; },
    until(phase: string, beat?: number) {
      for (let i = 0; i < 400; i++) {
        if (state.phase === phase && (beat === undefined || state.beat === beat)) return;
        r.step();
      }
      throw new Error(`never reached ${phase} (now ${state.phase} ${state.beat})`);
    },
    view: (who: string) => viewFor(state, who),
    get clueless() { return state.data as CluelessData; },
    get lies() { return state.data as LiesData; },
    get expert() { return state.data as ExpertData; },
  };
  return r;
}
type Room = ReturnType<typeof room>;

/** Everybody does something sensible in the running phase */
function bots(r: Room): void {
  const { s } = r;
  const d = s.data;
  const todo = expected(s).filter(id => needsAction(s, id));
  if (s.phase === 'secret' || s.phase === 'prep') for (const id of todo) r.act(id, { type: 'ready' });
  if (d?.kind === 'clueless' && s.phase === 'speak') r.act(speakerOf(d)!, { type: 'spoken', turn: d.turn });
  if (d?.kind === 'clueless' && s.phase === 'vote') for (const id of todo) r.act(id, { type: 'suspect', players: r.ids().filter(x => x !== id).slice(0, d.clueless.length) });
  if (d?.kind === 'clueless' && s.phase === 'guess') for (const id of todo) r.act(id, { type: 'guess_word', word: d.options[0] });
  if (s.phase === 'write') for (const id of todo) r.act(id, { type: 'submit_lies', texts: [`${id} wahr eins`, `${id} wahr zwei`, `${id} gelogen`] });
  if (s.phase === 'hotseat') for (const [i, id] of todo.entries()) r.act(id, { type: 'pick_lie', index: i % 3 });
  if (d?.kind === 'expert' && s.phase === 'talk') r.act(d.desks[d.current].id, { type: 'tick_word', word: d.desks[d.current].words[0], on: true });
  if (d?.kind === 'expert' && s.phase === 'vote') for (const id of todo) r.act(id, { type: 'judge', best: d.desks[0].id, words: { [d.desks[0].id]: d.desks[0].options[0], [d.desks[1].id]: NO_IDEA } });
}

afterEach(() => setVoice(null));

describe('plan', () => {
  it('spreads the types, repeats none back to back and ends with a round for everyone', () => {
    let x = 3;
    const random = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 40; i++) {
      for (const rounds of [6, 7, 8, 9]) {
        const plan = makePlan(ROUND_TYPES, rounds, 8, random);
        expect(plan).toHaveLength(rounds);
        expect(new Set(plan.slice(0, 3)).size).toBe(3);
        plan.forEach((t, k) => { if (k) expect(t).not.toBe(plan[k - 1]); });
        expect(plan.at(-1)).toBe('clueless');
        for (const t of ROUND_TYPES) expect(plan.filter(p => p === t).length).toBeGreaterThanOrEqual(Math.floor(rounds / 3));
      }
    }
  });
  it('leaves out "clueless" with three players and copes with a single type', () => {
    expect(makePlan(ROUND_TYPES, 6, 3, () => 0.5)).not.toContain('clueless');
    expect(makePlan(['expert'], 3, 5, () => 0.5)).toEqual(['expert', 'expert', 'expert']);
    expect(makePlan(['clueless'], 3, 3, () => 0.5)).toEqual(['lies', 'lies', 'lies']);
  });
  it('spreads hot seats over the rounds', () => {
    expect([seatsFor(4, 2), seatsFor(5, 1), seatsFor(6, 2), seatsFor(8, 2), seatsFor(9, 2), seatsFor(12, 2), seatsFor(20, 3)]).toEqual([4, 5, 3, 4, 5, 5, 5]);
  });
});

describe('explanations', () => {
  const text = (type: RoundType, i = 0) => explainSteps(type, VARIANTS[i]).map(s => s.spoken).join(' ');
  const points = (n: number) => (n === 1 ? 'einen Punkt' : `${inWords(n)} Punkte`);
  it('name the real numbers', () => {
    const c = text('clueless');
    expect(c).toContain(`${inWords(SECONDS.speak)} Sekunden`);
    expect(c).toContain(`${inWords(SECONDS.voteClueless)} Sekunden`);
    expect(c).toContain('zwei Durchgänge');
    expect(c).toContain(`richtige Verdacht bringt ${points(POINTS.spotted)}`);
    expect(c).toContain(`kassiert er ${points(POINTS.escaped)}`);
    expect(c).toContain(`rettet sich ${points(POINTS.guessed)}`);
    expect(text('clueless', 3)).toContain('einen Durchgang');
    expect(text('clueless', 3)).toContain('bis auf zwei');
    const l = text('lies');
    expect(l).toContain(`${inWords(SECONDS.write)} Sekunden`);
    expect(l).toContain(`${inWords(SECONDS.hotseat)} Sekunden`);
    expect(l).toContain(`Lüge findet, bekommt ${points(POINTS.lieFound)}`);
    expect(l).toContain(`${points(POINTS.fooled)} für jeden`);
    const e = text('expert');
    expect(e).toContain(`${inWords(SECONDS.prep)} Sekunden`);
    expect(e).toContain(`jeweils ${inWords(SECONDS.talk)} Sekunden`);
    expect(e).toContain(`${inWords(SECONDS.voteExpert)} Sekunden`);
    expect(e).toContain(`${inWords(SMUGGLE_WORDS)} Schmuggelwörter`);
    expect(e).toContain(`bekommt ${points(POINTS.convincing)}, bei Gleichstand bekommen beide ${points(POINTS.convincingTie)}`);
    expect(e).toContain(`keiner bemerkt, bringt ihm ${points(POINTS.smuggled)}`);
    expect(e).toContain(`Tipp bringt euch ${points(POINTS.wordFound)}`);
  });
  it('has an English card for every step and every points chip', () => {
    for (const type of ['clueless', 'lies', 'expert'] as const) for (const v of VARIANTS) {
      expect(cardsEn(type, v).map(c => c.points?.length)).toEqual(explainSteps(type, v).map(x => x.points?.length));
    }
  });

  it('the point chips on the card match', () => {
    const chips = (t: RoundType) => explainSteps(t, VARIANTS[0]).at(-1)!.points!.map(p => p.n);
    expect(chips('clueless')).toEqual([POINTS.spotted, POINTS.escaped, POINTS.guessed]);
    expect(chips('lies')).toEqual([POINTS.lieFound, POINTS.fooled]);
    expect(chips('expert')).toEqual([POINTS.convincing, POINTS.smuggled, POINTS.wordFound]);
  });
  it('come once per type, completely, before anyone has to act', () => {
    setVoice({ clip: text => ({ file: 'x.mp3', ms: 3000, text }) });
    const r = room(5, {}, ['clueless', 'lies', 'clueless']);
    r.until('secret');
    const steps = explainSteps('clueless', VARIANTS[0]).map(s => s.spoken);
    const lines = r.said.map(x => x.text);
    expect(lines.slice(lines.indexOf(steps[0]), lines.indexOf(steps[0]) + steps.length)).toEqual(steps);
    // The phase began after the last sentence was over
    const last = r.said.find(x => x.text === steps.at(-1))!;
    expect(r.now).toBeGreaterThanOrEqual(last.at + last.ms);
    r.until('standings');
    r.until('standings', 0);
    const count = r.said.filter(x => steps.includes(x.text)).length;
    r.step();
    for (let i = 0; i < 200 && r.s.round < 2; i++) { bots(r); r.step(); }
    r.until('secret');
    expect(r.said.filter(x => steps.includes(x.text)).length).toBe(count);
  });
});

describe('moderator timing', () => {
  it('lines never overlap, input clocks start after them, no line twice in a row', () => {
    setVoice({ clip: text => ({ file: 'x.mp3', ms: 1000 + text.length * 60, text }) });
    const r = room(6, { rounds: 9 });
    for (let i = 0; i < 2000 && r.s.phase !== 'over'; i++) {
      const talking = r.said.at(-1);
      if (r.s.startsAt !== null && talking) expect(r.s.startsAt).toBeGreaterThanOrEqual(talking.at + talking.ms);
      if (r.s.deadline !== null && talking) expect(r.s.deadline).toBeGreaterThanOrEqual(talking.at + talking.ms);
      bots(r);
      r.step();
    }
    expect(r.s.phase).toBe('over');
    for (let i = 1; i < r.said.length; i++) {
      expect(r.said[i].at).toBeGreaterThanOrEqual(r.said[i - 1].at + r.said[i - 1].ms);
      expect(r.said[i].text).not.toBe(r.said[i - 1].text);
    }
    // The first line waits a moment for the TV to load the game
    expect(r.said[0].at - 1_000_000).toBeGreaterThan(1000);
  });
});

describe('clueless', () => {
  it('ranks suspects, ties included', () => {
    expect(accusedOf({ a: ['x'], b: ['x'], c: ['y'] }, 1)).toEqual(['x']);
    expect(accusedOf({ a: ['x'], b: ['y'] }, 1).sort()).toEqual(['x', 'y']);
    expect(accusedOf({ a: ['x', 'y'], b: ['x', 'z'], c: ['x', 'y'] }, 2)).toEqual(['x', 'y']);
    expect(accusedOf({}, 1)).toEqual([]);
  });

  it('keeps the secret, gives everyone two turns and early ends', () => {
    const r = room(5, {}, ['clueless', 'lies']);
    r.until('secret');
    const { word, clueless, order } = r.clueless;
    expect(JSON.stringify(r.view('tv'))).not.toContain(`"${word}"`);
    expect(r.view(clueless[0]).data).toMatchObject({ mine: { clueless: true }, clueless: null });
    const other = r.ids().find(id => !clueless.includes(id))!;
    expect(r.view(other).data).toMatchObject({ mine: { clueless: false, word } });
    expect(JSON.stringify(r.view(clueless[0]))).not.toContain(`"${word}"`);
    for (const id of r.ids()) r.act(id, { type: 'ready' });
    expect(r.s.deadline! - r.now).toBeLessThanOrEqual(2500 + MS.early);
    r.until('speak');
    const speakers: string[] = [];
    while (r.s.phase === 'speak') {
      const id = speakerOf(r.clueless)!;
      speakers.push(id);
      expect(expected(r.s)).toEqual([id]);
      expect(() => r.act(r.ids().find(x => x !== id)!, { type: 'spoken', turn: r.clueless.turn })).toThrow();
      r.act(id, { type: 'spoken', turn: r.clueless.turn });
    }
    expect(speakers).toEqual([...order, ...order]);
    expect(r.s.phase).toBe('vote');
  });

  it('a turn runs out after its seconds', () => {
    const r = room(4, {}, ['clueless', 'lies']);
    r.until('speak');
    expect(r.s.deadline! - r.s.startsAt!).toBe(SECONDS.speak * 1000);
    r.step();
    expect(r.clueless.turn).toBe(1);
  });

  it('caught: voters score, and the right word saves two points', () => {
    const r = room(5, {}, ['clueless', 'lies']);
    r.until('vote');
    const [c] = r.clueless.clueless;
    const others = r.ids().filter(id => id !== c);
    expect(() => r.act(c, { type: 'suspect', players: [c] })).toThrow('not_yourself');
    for (const id of others) r.act(id, { type: 'suspect', players: [c] });
    r.act(c, { type: 'suspect', players: [others[0]] });
    r.until('reveal', 0);
    expect(r.view('tv').data).toMatchObject({ clueless: null, accused: null });
    r.until('guess');
    expect(expected(r.s)).toEqual([c]);
    expect(r.clueless.options).toHaveLength(WORD_OPTIONS);
    expect(r.clueless.options).toContain(r.clueless.word);
    expect(r.view('tv').data).toMatchObject({ word: null });
    r.act(c, { type: 'guess_word', word: r.clueless.word });
    r.until('verdict');
    r.until('standings');
    expect(r.s.gains).toEqual({ ...Object.fromEntries(others.map(id => [id, POINTS.spotted])), [c]: POINTS.guessed });
  });

  it('escaped: three points, no guess', () => {
    const r = room(5, {}, ['clueless', 'lies']);
    r.until('vote');
    const [c] = r.clueless.clueless;
    const [x, y] = r.ids().filter(id => id !== c);
    for (const id of r.ids()) r.act(id, { type: 'suspect', players: [id === x ? y : x] });
    r.until('reveal', 2);
    expect(r.view('tv').data).toMatchObject({ clueless: [c], caught: [] });
    r.step();
    expect(r.s.phase).toBe('verdict');
    r.until('standings');
    expect(r.s.gains).toEqual({ [c]: POINTS.escaped });
  });

  it('two clueless from nine players on, one pass from thirteen on', () => {
    const nine = room(9, {}, ['clueless', 'lies']);
    nine.until('vote');
    expect(nine.clueless.clueless).toHaveLength(2);
    expect(nine.clueless.passes).toBe(2);
    const [a, b] = nine.clueless.clueless;
    for (const id of nine.ids()) nine.act(id, { type: 'suspect', players: id === a ? [b] : id === b ? [a] : [a, b] });
    // The two clueless ones named only one suspect: not done yet
    expect(needsAction(nine.s, a)).toBe(true);
    nine.until('standings');
    expect(nine.s.gains[a]).toBe(POINTS.spotted);
    expect(nine.s.gains[nine.ids().find(id => id !== a && id !== b)!]).toBe(2 * POINTS.spotted);
    const many = room(13, {}, ['clueless', 'lies']);
    many.until('speak');
    expect(many.clueless.passes).toBe(1);
  });

  it('skips speakers who are gone and ends when the clueless one leaves', () => {
    const r = room(6, {}, ['clueless', 'lies']);
    r.until('speak');
    const { order, clueless } = r.clueless;
    const next = order[1];
    r.change(next, 'offline');
    r.act(order[0], { type: 'spoken', turn: 0 });
    expect(speakerOf(r.clueless)).toBe(order[2]);
    const innocent = order.find(id => !clueless.includes(id) && id !== order[2])!;
    r.change(innocent, 'left');
    expect(speakerOf(r.clueless)).toBe(order[2]);
    r.change(clueless[0], 'left');
    expect(r.s.phase).toBe('standings');
  });

  it('the speaker dropping out does not stop the round', () => {
    const r = room(5, {}, ['clueless', 'lies']);
    r.until('speak');
    r.change(speakerOf(r.clueless)!, 'offline');
    expect(r.s.deadline! - r.now).toBeLessThanOrEqual(MS.early);
    r.step();
    expect(r.clueless.turn).toBe(1);
  });
});

describe('two truths and a lie', () => {
  const write = (r: Room, ids = r.ids()) => { for (const id of ids) r.act(id, { type: 'submit_lies', texts: [`${id} A`, `${id} B`, `${id} C gelogen`] }); };

  it('scores finders and the author, hides the lie until its stamp', () => {
    const r = room(4, {}, ['lies', 'expert']);
    r.until('write');
    expect(r.s.deadline! - r.s.startsAt!).toBe(SECONDS.write * 1000);
    expect(() => r.act('anna', { type: 'submit_lies', texts: ['nur', 'zwei', ''] })).toThrow('incomplete');
    expect(() => r.act('anna', { type: 'submit_lies', texts: ['Gleich', 'gleich', 'anders'] })).toThrow('same_text');
    write(r);
    r.until('hotseat');
    const seat = r.lies.seats[0];
    expect(seat.texts[seat.lie]).toBe(`${seat.author} C gelogen`);
    const voters = r.ids().filter(id => id !== seat.author);
    expect(() => r.act(seat.author, { type: 'pick_lie', index: 0 })).toThrow();
    expect(r.view(voters[0]).data).toMatchObject({ myLie: null, stamps: [null, null, null] });
    expect(r.view(seat.author).data).toMatchObject({ myLie: seat.lie });
    r.act(voters[0], { type: 'pick_lie', index: seat.lie });
    r.act(voters[1], { type: 'pick_lie', index: (seat.lie + 1) % 3 });
    r.act(voters[2], { type: 'pick_lie', index: (seat.lie + 1) % 3 });
    r.until('reveal', 1);
    const stamps = (r.view('tv').data as { stamps: Array<boolean | null> }).stamps;
    // The most believed "lie" is cleared first; the real one is still open
    expect(stamps[(seat.lie + 1) % 3]).toBe(false);
    expect(stamps[seat.lie]).toBeNull();
    r.step();
    expect((r.view('tv').data as { stamps: boolean[] }).stamps[seat.lie]).toBe(true);
    expect(r.lies.points).toEqual({ [voters[0]]: POINTS.lieFound, [seat.author]: 2 * POINTS.fooled });
    r.until('hotseat', 1);
    expect(r.lies.votes).toEqual({});
  });

  it('counts finished drafts at the end of the time and leaves out the rest', () => {
    const r = room(4, {}, ['lies', 'expert']);
    r.until('write');
    r.act('anna', { type: 'draft', texts: ['eins hier', 'zwei hier', 'drei hier'] });
    r.act('ben', { type: 'draft', texts: ['eins hier', '', ''] });
    r.until('hotseat');
    expect(r.lies.seats.map(x => x.author)).toEqual(['anna']);
  });

  it('nobody wrote anything: on to the next round', () => {
    const r = room(4, {}, ['lies', 'expert']);
    r.until('write');
    r.until('standings');
    expect(r.s.gains).toEqual({});
  });

  it('with many players the rest gets the hot seat in the next round of this type, without writing again', () => {
    const r = room(8, {}, ['lies', 'expert', 'lies', 'clueless']);
    r.until('write');
    write(r);
    r.until('hotseat');
    const first = r.lies.seats.map(x => x.author);
    expect(first).toHaveLength(4);
    r.until('standings');
    r.step();
    r.until('standings');
    r.step();
    expect(r.lies.writing).toBe(false);
    r.until('hotseat');
    expect(r.lies.seats.map(x => x.author)).toHaveLength(4);
    expect(new Set([...first, ...r.lies.seats.map(x => x.author)]).size).toBe(8);
  });

  it('goes on when the player in the hot seat leaves', () => {
    const r = room(5, {}, ['lies', 'expert']);
    r.until('write');
    write(r);
    r.until('hotseat');
    const [a, b] = r.lies.seats.map(x => x.author);
    r.change(a, 'left');
    expect(r.s.phase).toBe('hotseat');
    expect(r.lies.seats[r.lies.current].author).toBe(b);
  });

  it('never seats more than the maximum', () => {
    const r = room(20, {}, ['lies', 'expert']);
    r.until('write');
    write(r);
    r.until('hotseat');
    expect(r.lies.seats).toHaveLength(MAX_SEATS);
  });
});

describe('fake expert', () => {
  function toVote(r: Room, said: [number, number]) {
    r.until('prep');
    const { desks } = r.expert;
    for (const x of desks) r.act(x.id, { type: 'ready' });
    for (let i = 0; i < 2; i++) {
      r.until('talk', i);
      expect(r.s.deadline! - r.s.startsAt!).toBe(SECONDS.talk * 1000);
      for (const word of desks[i].words.slice(0, said[i])) r.act(desks[i].id, { type: 'tick_word', word, on: true });
      expect(() => r.act(desks[i].id, { type: 'talk_done' })).toThrow('not_yet');
      r.wait(5000);
      r.act(desks[i].id, { type: 'talk_done' });
    }
    expect(r.s.phase).toBe('vote');
  }

  it('hides the words, scores conviction, smuggling and detection', () => {
    const r = room(5, {}, ['expert', 'lies']);
    toVote(r, [3, 1]);
    const [a, b] = r.expert.desks;
    expect(a.options).toHaveLength(SMUGGLE_OPTIONS);
    expect(new Set([...a.options, ...b.options]).size).toBe(2 * SMUGGLE_OPTIONS);
    const voters = r.ids().filter(id => id !== a.id && id !== b.id);
    expect(JSON.stringify(r.view(b.id))).not.toContain(`"${a.words[0]}"`);
    expect(() => r.act(a.id, { type: 'judge', best: a.id, words: {} })).toThrow();
    // b.words[1] was never said: naming it is no hit
    r.act(voters[0], { type: 'judge', best: a.id, words: { [a.id]: a.words[0], [b.id]: b.words[1] } });
    r.act(voters[1], { type: 'judge', best: a.id, words: { [a.id]: a.words[0], [b.id]: b.words[0] } });
    r.act(voters[2], { type: 'judge', best: b.id, words: { [a.id]: NO_IDEA } });
    expect(needsAction(r.s, voters[2])).toBe(true);
    r.act(voters[2], { type: 'judge', best: b.id, words: { [a.id]: NO_IDEA, [b.id]: NO_IDEA } });
    r.until('reveal', 0);
    expect(r.view('tv').data).toMatchObject({ desks: [{ votes: null, words: null }, { votes: null, words: null }] });
    r.until('reveal', 2);
    expect(r.view('tv').data).toMatchObject({ desks: [{ winner: true, words: [{ said: true, by: [voters[0], voters[1]] }, { said: true, by: [] }, { said: true, by: [] }] }, { winner: false, words: null }] });
    r.until('standings');
    expect(r.s.gains).toEqual({ [a.id]: POINTS.convincing + 2 * POINTS.smuggled, [voters[0]]: POINTS.wordFound, [voters[1]]: 2 * POINTS.wordFound });
  });

  it('a tie gives both a point', () => {
    const r = room(4, {}, ['expert', 'lies']);
    toVote(r, [0, 0]);
    const [a, b] = r.expert.desks;
    const voters = r.ids().filter(id => id !== a.id && id !== b.id);
    r.act(voters[0], { type: 'judge', best: a.id, words: { [a.id]: NO_IDEA, [b.id]: NO_IDEA } });
    r.act(voters[1], { type: 'judge', best: b.id, words: { [a.id]: NO_IDEA, [b.id]: NO_IDEA } });
    r.until('standings');
    expect(r.s.gains).toEqual({ [a.id]: POINTS.convincingTie, [b.id]: POINTS.convincingTie });
  });

  it('someone else takes the desk when an expert leaves; an absent one is skipped', () => {
    const r = room(5, {}, ['expert', 'lies']);
    r.until('prep');
    const [a, b] = r.expert.desks.map(x => x.id);
    r.change(a, 'left');
    expect(r.expert.desks[0].id).not.toBe(a);
    expect(r.ids()).toContain(r.expert.desks[0].id);
    r.change(b, 'offline');
    r.act(r.expert.desks[0].id, { type: 'ready' });
    r.until('vote');
    expect(r.expert.desks.map(x => x.talked)).toEqual([true, false]);
    r.until('standings');
  });

  it('everyone gets to be an expert before anyone is twice', () => {
    const r = room(4, {}, ['expert', 'expert', 'lies']);
    r.until('prep');
    const first = r.expert.desks.map(x => x.id);
    r.until('standings');
    r.step();
    r.until('prep');
    expect(new Set([...first, ...r.expert.desks.map(x => x.id)]).size).toBe(4);
  });
});

describe('match', () => {
  it.each([3, 4, 5, 8, 9, 13, 20])('plays to the end with %i players', n => {
    for (const seed of [7, 99, 12345]) {
      const r = room(n, {}, undefined, seed);
      let guard = 0;
      while (r.s.phase !== 'over') {
        if (guard++ > 1500) throw new Error(`stuck in ${r.s.phase}`);
        for (const who of ['tv', 'spectator', ...r.ids()]) JSON.stringify(r.view(who));
        bots(r);
        r.step();
      }
      const result = plugin.result(r.s)!;
      expect(result.ranking).toHaveLength(n);
      expect(result.ranking[0].place).toBe(1);
      expect(result.ranking[0].score).toBeGreaterThan(0);
      if (n >= 4) expect(r.s.plan.filter(t => t === 'clueless')).toHaveLength(2);
    }
  });

  it('nobody acts at all: the show still runs through', () => {
    const r = room(4, { rounds: 3 });
    r.until('over');
    expect(ranking(r.s)).toHaveLength(4);
  });

  it('the finale counts double and its result stays secret until the podium', () => {
    const r = room(4, {}, ['clueless']);
    r.until('vote');
    const [c] = r.clueless.clueless;
    for (const id of r.ids().filter(x => x !== c)) r.act(id, { type: 'suspect', players: [c] });
    r.until('awards');
    expect(r.view('tv').scores).toEqual(Object.fromEntries(r.ids().map(id => [id, 0])));
    r.until('over');
    expect(r.s.scores[r.ids().find(id => id !== c)!]).toBe(POINTS.spotted * FINALE_FACTOR);
  });

  it('pauses below three players and picks up again', () => {
    const r = room(3, {}, ['lies', 'expert']);
    r.until('write');
    r.change('ben', 'offline');
    const away = r.timers.get('away:ben')!;
    r.wait(60_000);
    r.s.deadline = r.now + 200_000; // keep the phase open
    r.act('anna', { type: 'draft', texts: ['a', 'b', 'c'] });
    onActionAway(r, away.action);
    expect(r.s.paused?.reason).toBe('players');
    expect(r.s.deadline).toBeNull();
    expect(() => r.act('anna', { type: 'host_next' })).toThrow('too_few_players');
    r.change('ben', 'online');
    expect(r.s.paused).toBeNull();
    expect(r.s.deadline).toBeGreaterThan(r.now);
  });
  function onActionAway(r: Room, action: SwAction) { r.act('system', action); }

  it('host: pause restarts the sentence, next skips the explanation, others may not', () => {
    setVoice({ clip: text => ({ file: 'x.mp3', ms: 4000, text }) });
    const r = room(4, {}, ['clueless', 'lies']);
    r.until('explain', 1);
    expect(() => r.act('ben', { type: 'host_next' })).toThrow('not_admin');
    r.act('anna', { type: 'host_pause' });
    expect(r.cues.at(-1)).toBe('hush');
    r.wait(10_000);
    r.act('anna', { type: 'host_resume' });
    expect(r.s).toMatchObject({ phase: 'explain', beat: 1 });
    expect(r.said.filter(x => x.text === explainSteps('clueless', VARIANTS[0])[1].spoken)).toHaveLength(2);
    r.act('anna', { type: 'host_next' });
    expect(r.s.phase).toBe('secret');
    expect(r.s.explained).toEqual(['clueless']);
    const before = r.s.deadline!;
    r.act('anna', { type: 'host_extend' });
    expect(r.s.deadline).toBe(before + 30_000);
  });

  it('rejects nonsense', () => {
    const r = room(4, {}, ['clueless', 'lies']);
    expect(() => r.act('anna', { type: 'ready' })).toThrow();
    expect(() => r.act('ghost', { type: 'ready' })).toThrow('not_allowed');
    r.until('vote');
    expect(() => r.act('anna', { type: 'suspect', players: ['ghost'] })).toThrow('not_allowed');
    expect(() => r.act('anna', { type: 'suspect', players: ['ben', 'cleo'] })).toThrow('not_allowed');
  });
});

describe('config and content', () => {
  it('cleans up the config', () => {
    expect(validateConfig({ packs: ['gibtsnicht'] })).toEqual({ error: 'schwindel.no_packs' });
    expect(validateConfig({ types: [] })).toEqual({ error: 'schwindel.no_types' });
    expect(validateConfig({ rounds: 99, packs: ['familie', 'x'] })).toMatchObject({ config: { rounds: 9, packs: ['familie'] } });
    expect(validateConfig(undefined)).toEqual({ config: plugin.defaultConfig });
  });
  it('has enough, without duplicates', () => {
    const all = contentOf(PACKS.map(p => p.id));
    expect(all.words.length).toBeGreaterThanOrEqual(300);
    expect(all.topics.length).toBeGreaterThanOrEqual(60);
    expect(all.terms.length).toBeGreaterThanOrEqual(150);
    expect(all.smuggle.length).toBeGreaterThanOrEqual(470);
    for (const list of [all.words.map(w => w.id), all.topics.map(t => t.name), all.terms.map(t => t.term), all.smuggle]) {
      expect(list.filter((x, i) => list.indexOf(x) !== i)).toEqual([]);
    }
    for (const w of all.words) expect(new Set([w.word, ...w.others]).size).toBeGreaterThanOrEqual(WORD_OPTIONS);
    for (const p of PACKS) expect(p.smuggle.length).toBeGreaterThanOrEqual(6 * SMUGGLE_OPTIONS);
  });
});
