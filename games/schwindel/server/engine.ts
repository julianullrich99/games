import { GameError, shuffle, type GameContext, type PlayerChange, type PlayerId, type SeatInfo } from '@games/shared';
import { explainSteps } from '../shared/explain';
import {
  ACTIVE_PHASES,
  FINALE_FACTOR,
  MAX_SEATS,
  MAX_STATEMENT,
  MIN_ACTIVE,
  MIN_CLUELESS,
  MS,
  NO_IDEA,
  ONE_PASS_FROM,
  POINTS,
  SECONDS,
  SMUGGLE_OPTIONS,
  SMUGGLE_WORDS,
  STATEMENTS,
  TWO_CLUELESS_FROM,
  WORD_OPTIONS,
  type AwardId,
  type CluelessData,
  type Dossier,
  type ExpertData,
  type ExpertDesk,
  type ExplainVariant,
  type LiesData,
  type Phase,
  type RoundType,
  type SwAction,
  type SwConfig,
  type SwState,
} from '../shared/types';
import * as L from './lines';
import { contentOf } from './packs';
import type { Voice } from './voice';

export type Ctx = GameContext<SwAction>;

const TIMER = 'phase';

// ── Services (set by the server; tests and a server without clips run without) ──

let voice: Pick<Voice, 'clip'> | null = null;
export function setVoice(next: Pick<Voice, 'clip'> | null): void {
  voice = next;
}

// ── Plan ────────────────────────────────────────────────────────────────────

/**
 * The match: round types spread evenly, every type early once, never the same twice in a row
 * (when there is a choice). The finale is a type where everybody can score.
 */
export function makePlan(types: RoundType[], rounds: number, players: number, random: () => number): RoundType[] {
  let usable = types.filter(t => t !== 'clueless' || players >= MIN_CLUELESS);
  if (!usable.length) usable = ['lies'];
  if (usable.length === 1) return Array.from({ length: rounds }, () => usable[0]);
  const finale: RoundType = usable.includes('clueless') ? 'clueless' : usable.includes('lies') ? 'lies' : usable[0];
  const bag: RoundType[] = [];
  // The finale's type is dealt last so its extra copy is the last round
  const order = [finale, ...shuffle(usable.filter(t => t !== finale), random)];
  for (let i = 0; i < rounds; i++) bag.push(order[i % order.length]);
  bag.splice(bag.indexOf(finale), 1);
  let best = bag;
  let bestCost = Infinity;
  for (let i = 0; i < 300 && bestCost > 0; i++) {
    const plan = [...shuffle(bag, random), finale];
    let cost = 0;
    for (let k = 1; k < plan.length; k++) if (plan[k] === plan[k - 1]) cost += 10;
    cost += usable.length - new Set(plan.slice(0, usable.length)).size;
    // Typing three sentences is a slow start
    if (plan[0] === 'lies' && usable.length > 2) cost += 0.5;
    if (cost < bestCost) { best = plan; bestCost = cost; }
    if (bestCost <= 0) break;
  }
  return best.length === rounds ? best : [...best, finale];
}

export function createState(seats: SeatInfo[], config: SwConfig, played: ReadonlySet<string>, random: () => number): SwState {
  const zero = () => Object.fromEntries(seats.map(s => [s.id, 0]));
  return {
    config,
    players: seats.map(s => ({ id: s.id, name: s.name })),
    scores: zero(),
    gains: {},
    offline: {},
    away: [],
    plan: makePlan(config.types, config.rounds, seats.length, random),
    round: 0,
    phase: 'opening',
    beat: 0,
    startsAt: null,
    deadline: null,
    phaseMs: null,
    seq: 0,
    paused: null,
    data: null,
    explained: [],
    dossiers: [],
    expertCount: zero(),
    cluelessCount: zero(),
    seatCount: zero(),
    stats: Object.fromEntries(seats.map(s => [s.id, { fooled: 0, found: 0, smuggled: 0, suspected: 0, escaped: 0 }])),
    used: [...played],
    categoriesUsed: [],
    musicBy: null,
    talkUntil: null,
    recentLines: [],
  };
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const nameOf = (s: SwState, id: PlayerId) => s.players.find(p => p.id === id)?.name ?? '?';
const isPlayer = (s: SwState, id: string) => s.players.some(p => p.id === id);
const active = (s: SwState) => s.players.filter(p => !s.away.includes(p.id)).map(p => p.id);
const isOnline = (s: SwState, id: PlayerId) => isPlayer(s, id) && s.offline[id] === undefined;
const online = (s: SwState) => s.players.map(p => p.id).filter(id => isOnline(s, id));
export const isFinale = (s: SwState) => s.round === s.plan.length - 1;
const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];

export function variantOf(s: SwState): ExplainVariant {
  const d = s.data;
  return {
    clueless: d?.kind === 'clueless' && d.clueless.length > 1 ? 2 : 1,
    passes: d?.kind === 'clueless' && d.passes === 1 ? 1 : 2,
    allSeats: active(s).length <= MAX_SEATS,
  };
}

function award(s: SwState, id: PlayerId, base: number, into?: Record<PlayerId, number>): void {
  if (!base || !isPlayer(s, id)) return;
  const n = base * (isFinale(s) ? FINALE_FACTOR : 1);
  s.scores[id] = (s.scores[id] ?? 0) + n;
  s.gains[id] = (s.gains[id] ?? 0) + n;
  if (into) into[id] = (into[id] ?? 0) + n;
}

/** Something not used yet in this room; when everything was used, anything */
function drawFresh<T extends { id: string }>(s: SwState, list: T[], random: () => number): T {
  const fresh = list.filter(x => !s.used.includes(x.id));
  const item = pick(fresh.length ? fresh : list, random);
  s.used.push(item.id);
  return item;
}

// ── Moderator ───────────────────────────────────────────────────────────────

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 57)}…` : text);

/** Queue a line behind the one that is playing; the phase lasts until it is over. No clip: silence. */
function say(s: SwState, ctx: Ctx, line: L.Line, delay = 0): boolean {
  if (!s.config.narrator || !voice || s.paused) return false;
  const clip = voice.clip(line.text);
  if (!clip) {
    ctx.log('moderator', `no clip for: ${short(line.text)}`);
    return false;
  }
  const start = Math.max(ctx.now + delay, s.talkUntil ?? 0);
  ctx.cue('say', start - ctx.now, clip);
  s.talkUntil = start + clip.ms + MS.gap;
  return true;
}

/** One of a few variants, never one said lately */
function sayOne(s: SwState, ctx: Ctx, pool: L.Line[], delay = 0): void {
  const recent = s.recentLines;
  const fresh = pool.filter(l => !recent.includes(l.text));
  const line = fresh.length
    ? pick(fresh, ctx.random)
    // All said lately: the one said longest ago
    : [...pool].sort((a, b) => recent.lastIndexOf(a.text) - recent.lastIndexOf(b.text))[0];
  s.recentLines = [...recent.filter(t => t !== line.text), line.text].slice(-80);
  say(s, ctx, line, delay);
}

function hush(s: SwState, ctx: Ctx): void {
  if ((s.talkUntil ?? 0) > ctx.now) ctx.cue('hush');
  s.talkUntil = null;
}

/**
 * Start a moment of the show. It lasts at least `min` ms and as long as the moderator talks.
 * With `clock` it is an input phase: its time starts only after that.
 */
function stage(s: SwState, ctx: Ctx, phase: Phase, beat: number, o: { min?: number; clock?: number; say?: () => void } = {}): SwState {
  s.phase = phase;
  s.beat = beat;
  s.phaseAt = ctx.now;
  s.seq += 1;
  ctx.cancel(TIMER);
  ctx.cue('phase', 0, { phase, beat, round: s.round });
  o.say?.();
  const ready = Math.max(ctx.now + (o.min ?? 0), s.talkUntil ?? 0);
  s.startsAt = o.clock ? ready : null;
  s.deadline = ready + (o.clock ?? 0);
  s.phaseMs = o.clock ?? s.deadline - ctx.now;
  ctx.schedule(TIMER, s.deadline - ctx.now, { type: 'tick', seq: s.seq });
  return s;
}

// ── Who has to do what ──────────────────────────────────────────────────────

export function speakerOf(d: CluelessData): PlayerId | null {
  return d.turn < d.order.length * d.passes ? d.order[d.turn % d.order.length] ?? null : null;
}

/** Expected to act now; `all`: also those who are offline (they may come back) */
export function expected(s: SwState, all = false): PlayerId[] {
  const d = s.data;
  if (!d) return [];
  const on = all ? active(s) : online(s);
  switch (s.phase) {
    case 'secret': case 'write': return on;
    case 'speak': return d.kind === 'clueless' ? on.filter(id => id === speakerOf(d)) : [];
    case 'vote':
      if (d.kind === 'clueless') return on;
      return d.kind === 'expert' ? on.filter(id => !d.desks.some(x => x.id === id)) : [];
    case 'guess': return d.kind === 'clueless' ? on.filter(id => d.caught.includes(id)) : [];
    case 'hotseat': return d.kind === 'lies' ? on.filter(id => id !== d.seats[d.current]?.author) : [];
    case 'prep': return d.kind === 'expert' ? on.filter(id => d.desks.some(x => x.id === id)) : [];
    case 'talk': return d.kind === 'expert' ? on.filter(id => id === d.desks[d.current]?.id) : [];
    default: return [];
  }
}

export function doneList(s: SwState): PlayerId[] {
  const d = s.data;
  if (!d) return [];
  switch (d.kind) {
    case 'clueless':
      if (s.phase === 'secret') return d.ready;
      if (s.phase === 'vote') return Object.keys(d.votes).filter(id => d.votes[id].length >= votesNeeded(s, d));
      if (s.phase === 'guess') return Object.keys(d.guesses);
      return [];
    case 'lies':
      if (s.phase === 'write') return d.sent;
      if (s.phase === 'hotseat') return Object.keys(d.votes);
      return [];
    case 'expert':
      if (s.phase === 'prep') return d.desks.filter(x => x.ready).map(x => x.id);
      if (s.phase === 'vote') {
        return Object.keys(d.votes).filter(id => d.votes[id].best && d.desks.every(x => d.votes[id].words[x.id]));
      }
      return [];
  }
}

/** Suspects each voter names */
const votesNeeded = (s: SwState, d: CluelessData) => Math.min(d.clueless.length, Math.max(1, s.players.length - 1));

/** Everyone connected is done: go on after a short grace, but never cut the moderator off */
function checkEarly(s: SwState, ctx: Ctx): SwState {
  if (s.paused || s.deadline === null || !ACTIVE_PHASES.includes(s.phase)) return s;
  const exp = expected(s);
  // The only one who could act is gone: don't wait. Nobody left to vote: let the clock run.
  if (exp.length === 0 && !['speak', 'talk', 'guess', 'prep'].includes(s.phase)) return s;
  const done = new Set(doneList(s));
  if (!exp.every(id => done.has(id))) return s;
  const end = () => Math.max(ctx.now + MS.early, s.talkUntil ?? 0);
  if (s.deadline <= end()) return s;
  if (s.phase === 'write') sayOne(s, ctx, L.ALL_DONE);
  s.deadline = end();
  ctx.schedule(TIMER, s.deadline - ctx.now, { type: 'tick', seq: s.seq });
  return s;
}

/** Fewer than MIN_ACTIVE players left: pause until they are back (or the host ends the game) */
function checkPlayers(s: SwState, ctx: Ctx): SwState {
  if (s.phase === 'over') return s;
  const enough = active(s).length >= MIN_ACTIVE;
  if (!enough && s.paused?.reason !== 'players') {
    pause(s, ctx, 'players');
    ctx.log('game', `paused: only ${active(s).length} active players`);
  } else if (enough && s.paused?.reason === 'players') {
    return resume(s, ctx);
  }
  return s;
}

function pause(s: SwState, ctx: Ctx, reason: 'host' | 'players'): void {
  if (s.paused) {
    s.paused.reason = reason;
    return;
  }
  hush(s, ctx);
  s.paused = { reason, remaining: s.deadline === null ? null : Math.max(0, s.deadline - ctx.now) };
  s.deadline = null;
  ctx.cancel(TIMER);
}

function resume(s: SwState, ctx: Ctx): SwState {
  const remaining = s.paused?.remaining ?? null;
  s.paused = null;
  if (remaining === null) return s;
  // The explanation was cut off: the step starts again
  if (s.phase === 'explain') return explain(s, ctx, s.beat);
  s.deadline = ctx.now + remaining;
  if (s.startsAt !== null) s.startsAt = s.deadline - (s.phaseMs ?? 0);
  ctx.schedule(TIMER, remaining, { type: 'tick', seq: s.seq });
  return checkEarly(s, ctx);
}

// ── Flow ────────────────────────────────────────────────────────────────────

export function start(s: SwState, ctx: Ctx): SwState {
  s.musicBy = ctx.admins.find(id => isPlayer(s, id)) ?? s.players[0]?.id ?? null;
  ctx.log('game', `plan: ${s.plan.join(' → ')}`);
  return stage(s, ctx, 'opening', 0, {
    min: MS.opening,
    say: () => {
      // The title sting first, and time for the TV to load the game
      sayOne(s, ctx, L.WELCOME, 1800);
      say(s, ctx, L.HOUSE_RULE);
    },
  });
}

function startRound(s: SwState, ctx: Ctx): SwState {
  s.gains = {};
  s.data = null;
  if (s.round >= s.plan.length) return awards(s, ctx);
  if (s.plan[s.round] === 'clueless' && active(s).length < MIN_CLUELESS) {
    s.plan[s.round] = s.config.types.find(t => t !== 'clueless' && t !== s.plan[s.round - 1]) ?? s.config.types.find(t => t !== 'clueless') ?? 'lies';
    ctx.log('round', `too few players for clueless, playing ${s.plan[s.round]}`);
  }
  const type = s.plan[s.round];
  if (type === 'clueless') s.data = setupClueless(s, ctx);
  else if (type === 'lies') s.data = setupLies(s, ctx);
  else s.data = setupExpert(s, ctx);
  ctx.log('round', `${s.round + 1}/${s.plan.length}: ${type}${isFinale(s) ? ' (finale)' : ''}`);
  return stage(s, ctx, 'roundIntro', 0, {
    min: MS.roundIntro,
    say: () => {
      if (isFinale(s)) sayOne(s, ctx, L.FINALE_ANNOUNCE, 500);
      sayOne(s, ctx, L.ROUND_ANNOUNCE[type], 500);
      if (!s.explained.includes(type)) return;
      if (s.data?.kind === 'lies' && !s.data.writing) sayOne(s, ctx, L.OLD_DOSSIERS);
      else sayOne(s, ctx, L.REMINDER[type]);
    },
  });
}

/** The rules, one step at a time; the TV card changes with every step */
function explain(s: SwState, ctx: Ctx, step: number): SwState {
  const type = s.plan[s.round];
  const steps = explainSteps(type, variantOf(s));
  if (step >= steps.length) {
    s.explained.push(type);
    return play(s, ctx);
  }
  const { spoken } = steps[step];
  let spokenAloud = false;
  stage(s, ctx, 'explain', step, { min: 900, say: () => { spokenAloud = say(s, ctx, { text: spoken, mood: 'explain' }); } });
  if (!spokenAloud) return stage(s, ctx, 'explain', step, { min: MS.stepBase + spoken.length * MS.stepPerChar });
  return s;
}

/** The round itself starts (after its intro and explanation) */
function play(s: SwState, ctx: Ctx): SwState {
  const d = s.data;
  if (!d) return standings(s, ctx);
  if (d.kind === 'clueless') {
    return stage(s, ctx, 'secret', 0, {
      min: 2500,
      clock: MS.secret,
      say: () => { sayOne(s, ctx, L.SECRET); },
    });
  }
  if (d.kind === 'lies') {
    if (!d.writing) return hotseat(s, d, 0, ctx);
    return stage(s, ctx, 'write', 0, {
      min: 1200,
      clock: SECONDS.write * 1000,
      say: () => { sayOne(s, ctx, L.TOPIC_INTRO); sayOne(s, ctx, L.WRITE_GO); },
    });
  }
  return stage(s, ctx, 'prep', 0, {
    min: MS.term,
    clock: SECONDS.prep * 1000,
    say: () => { sayOne(s, ctx, L.TERM_INTRO); sayOne(s, ctx, L.PREP); },
  });
}

/** The running moment is over (timer, everyone done, or the host pressed "next") */
function advance(s: SwState, ctx: Ctx): SwState {
  switch (s.phase) {
    case 'opening': return startRound(s, ctx);
    case 'roundIntro': return s.explained.includes(s.plan[s.round]) ? play(s, ctx) : explain(s, ctx, 0);
    case 'explain': return explain(s, ctx, s.beat + 1);
    case 'standings': s.round += 1; return startRound(s, ctx);
    case 'awards': return podium(s, ctx, 0);
    case 'podium': return podium(s, ctx, s.beat + 1);
    case 'over': return s;
    default:
  }
  const d = s.data;
  if (d?.kind === 'clueless') return advanceClueless(s, d, ctx);
  if (d?.kind === 'lies') return advanceLies(s, d, ctx);
  if (d?.kind === 'expert') return advanceExpert(s, d, ctx);
  return standings(s, ctx);
}

const placeOf = (scores: Record<PlayerId, number>, ids: PlayerId[], id: PlayerId) =>
  1 + ids.filter(o => (scores[o] ?? 0) > (scores[id] ?? 0)).length;

function standings(s: SwState, ctx: Ctx): SwState {
  s.data = null;
  // No standings before the ceremony: the winner stays secret
  if (isFinale(s)) return awards(s, ctx);
  const ids = s.players.map(p => p.id);
  const before = Object.fromEntries(ids.map(id => [id, (s.scores[id] ?? 0) - (s.gains[id] ?? 0)]));
  const leaders = ids.filter(id => placeOf(s.scores, ids, id) === 1);
  const newLead = s.round > 0 && leaders.length === 1 && placeOf(before, ids, leaders[0]) > 1;
  const sorted = ids.map(id => s.scores[id] ?? 0).sort((a, b) => b - a);
  const pool = newLead ? L.STANDINGS.lead : s.round > 0 && sorted.length > 1 && sorted[0] - sorted[1] <= 1 && sorted[0] > 0 ? L.STANDINGS.close : L.STANDINGS.normal;
  return stage(s, ctx, 'standings', 0, { min: MS.standings, say: () => sayOne(s, ctx, pool, 300) });
}

export function awardsOf(s: SwState): Array<{ id: AwardId; players: PlayerId[]; value: number }> {
  return L.AWARD_IDS.flatMap(id => {
    const value = Math.max(0, ...s.players.map(p => s.stats[p.id]?.[id] ?? 0));
    const players = value > 0 ? s.players.filter(p => s.stats[p.id]?.[id] === value).map(p => p.id) : [];
    // Shared by half the room is no distinction
    return players.length && players.length <= 3 ? [{ id, players, value }] : [];
  }).slice(0, 4);
}

function awards(s: SwState, ctx: Ctx): SwState {
  s.data = null;
  return stage(s, ctx, 'awards', 0, { min: awardsOf(s).length ? MS.awards : 1500, say: () => sayOne(s, ctx, L.AWARDS_INTRO, 300) });
}

export function ranking(s: SwState): Array<{ id: PlayerId; place: number; score: number }> {
  const ids = s.players.map(p => p.id);
  return ids.map(id => ({ id, place: placeOf(s.scores, ids, id), score: s.scores[id] ?? 0 })).sort((a, b) => b.score - a.score);
}

/** Beats: 0 third place, 1 second place, 2 the winner, then it's over */
function podium(s: SwState, ctx: Ctx, beat: number): SwState {
  const at = (place: number) => ranking(s).filter(r => r.place === place).length;
  if (beat === 0 && !at(3)) return podium(s, ctx, 1);
  if (beat === 1 && !at(2)) return podium(s, ctx, 2);
  if (beat < 2) return stage(s, ctx, 'podium', beat, { min: MS.place, say: () => sayOne(s, ctx, beat === 0 ? L.PLACE_THREE : L.PLACE_TWO, 300) });
  if (beat === 2) {
    ctx.log('game', `over: ${ranking(s).map(r => `${nameOf(s, r.id)}=${r.score}`).join(' ')}`);
    return stage(s, ctx, 'podium', 2, { min: MS.champion, say: () => sayOne(s, ctx, at(1) > 1 ? L.CHAMPIONS : L.CHAMPION, 900) });
  }
  ctx.cancel(TIMER);
  s.phase = 'over';
  s.beat = 0;
  s.phaseAt = ctx.now;
  s.seq += 1;
  s.deadline = s.startsAt = s.phaseMs = null;
  return s;
}

// ── clueless ────────────────────────────────────────────────────────────────

/** Someone who had the fewest turns in this role, but not always: it mustn't be predictable */
function choose(ids: PlayerId[], count: Record<PlayerId, number>, strict: boolean, random: () => number): PlayerId {
  const min = Math.min(...ids.map(id => count[id] ?? 0));
  const rare = ids.filter(id => (count[id] ?? 0) === min);
  return pick(strict || random() < 0.7 ? rare : ids, random);
}

function setupClueless(s: SwState, ctx: Ctx): CluelessData {
  const all = contentOf(s.config.packs).words;
  const other = all.filter(w => !s.categoriesUsed.includes(w.category));
  const w = drawFresh(s, other.length ? other : all, ctx.random);
  s.categoriesUsed.push(w.category);
  const here = active(s).filter(id => isOnline(s, id));
  const pool = here.length >= MIN_CLUELESS ? here : active(s);
  const clueless: PlayerId[] = [];
  for (let i = 0; i < (pool.length >= TWO_CLUELESS_FROM ? 2 : 1); i++) {
    const id = choose(pool.filter(p => !clueless.includes(p)), s.cluelessCount, false, ctx.random);
    clueless.push(id);
    s.cluelessCount[id] = (s.cluelessCount[id] ?? 0) + 1;
  }
  const order = shuffle(active(s), ctx.random);
  // Starting without a clue is nearly hopeless: only rarely
  const innocent = order.findIndex(id => !clueless.includes(id));
  if (clueless.includes(order[0]) && innocent > 0 && ctx.random() < 0.85) [order[0], order[innocent]] = [order[innocent], order[0]];
  return {
    kind: 'clueless', category: w.category, word: w.word, clueless, passes: order.length >= ONE_PASS_FROM ? 1 : 2, order, turn: 0,
    ready: [], votes: {}, accused: [], caught: [],
    options: shuffle([w.word, ...shuffle(w.others, ctx.random).slice(0, WORD_OPTIONS - 1)], ctx.random), guesses: {},
  };
}

function speak(s: SwState, d: CluelessData, turn: number, ctx: Ctx): SwState {
  const total = d.order.length * d.passes;
  let t = turn;
  while (t < total && !isOnline(s, d.order[t % d.order.length])) t += 1;
  // Whether this turn opens the second pass (also when its first speakers are gone)
  const second = d.passes === 2 && t >= d.order.length && (d.turn < d.order.length || turn === d.order.length) && turn > 0;
  d.turn = t;
  if (t >= total) {
    return stage(s, ctx, 'vote', 0, { min: 800, clock: SECONDS.voteClueless * 1000, say: () => sayOne(s, ctx, L.VOTE_CLUELESS) });
  }
  return stage(s, ctx, 'speak', t, {
    min: 700,
    clock: SECONDS.speak * 1000,
    say: () => {
      if (turn === 0) sayOne(s, ctx, L.SPEAK_START);
      else if (second) sayOne(s, ctx, L.SECOND_PASS);
    },
  });
}

/** Suspects with the most votes: fewer than `count` others have more (ties all count) */
export function accusedOf(votes: Record<PlayerId, PlayerId[]>, count: number): PlayerId[] {
  const n = new Map<PlayerId, number>();
  for (const list of Object.values(votes)) for (const id of list) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n].filter(([, v]) => [...n.values()].filter(o => o > v).length < count).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

function truth(s: SwState, d: CluelessData, ctx: Ctx): SwState {
  const someVotes = Object.keys(d.votes).length > 0;
  for (const [voter, suspects] of Object.entries(d.votes)) {
    for (const id of suspects) {
      if (d.clueless.includes(id)) {
        award(s, voter, POINTS.spotted);
        if (s.stats[voter]) s.stats[voter].found += 1;
      } else if (s.stats[id]) s.stats[id].suspected += 1;
    }
  }
  for (const id of d.clueless.filter(x => !d.caught.includes(x))) {
    award(s, id, POINTS.escaped);
    if (s.stats[id]) s.stats[id].escaped += 1;
  }
  const two = d.clueless.length > 1;
  const pool = !someVotes ? L.NO_VOTES
    : d.caught.length === d.clueless.length ? (two ? L.BOTH_CAUGHT : L.CAUGHT)
      : d.caught.length ? L.SPLIT : two ? L.BOTH_ESCAPED : L.ESCAPED;
  ctx.log('clueless', `${d.word}: ${d.clueless.map(id => nameOf(s, id)).join(', ')} – ${d.caught.length} caught`);
  return stage(s, ctx, 'reveal', 2, { min: MS.truth, say: () => sayOne(s, ctx, pool, 900) });
}

function verdict(s: SwState, d: CluelessData, ctx: Ctx): SwState {
  const right = d.caught.filter(id => d.guesses[id] === d.word);
  for (const id of right) award(s, id, POINTS.guessed);
  const pool = !d.caught.length ? L.WORD_SHOWN : right.length ? L.WORD_RIGHT : L.WORD_WRONG;
  return stage(s, ctx, 'verdict', 0, { min: MS.verdict, say: () => sayOne(s, ctx, pool, 1500) });
}

function advanceClueless(s: SwState, d: CluelessData, ctx: Ctx): SwState {
  switch (s.phase) {
    case 'secret': return speak(s, d, 0, ctx);
    case 'speak': return speak(s, d, d.turn + 1, ctx);
    case 'vote':
      d.accused = accusedOf(d.votes, d.clueless.length);
      d.caught = d.clueless.filter(id => d.accused.includes(id));
      if (!d.accused.length) return truth(s, d, ctx);
      return stage(s, ctx, 'reveal', 0, { min: MS.tally, say: () => sayOne(s, ctx, L.TALLY, 300) });
    case 'reveal':
      if (s.beat === 0) return stage(s, ctx, 'reveal', 1, { min: MS.accused, say: () => sayOne(s, ctx, L.ACCUSED, 700) });
      if (s.beat === 1) return truth(s, d, ctx);
      if (d.caught.some(id => isOnline(s, id))) {
        return stage(s, ctx, 'guess', 0, { min: 800, clock: SECONDS.guess * 1000, say: () => sayOne(s, ctx, L.LAST_CHANCE) });
      }
      return verdict(s, d, ctx);
    case 'guess': return verdict(s, d, ctx);
    default: return standings(s, ctx);
  }
}

// ── lies ────────────────────────────────────────────────────────────────────

export const cleanText = (raw: unknown) =>
  // eslint-disable-next-line no-control-regex
  String(raw ?? '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_STATEMENT);

function setupLies(s: SwState, ctx: Ctx): LiesData {
  s.dossiers = s.dossiers.filter(x => isPlayer(s, x.author));
  const writing = s.dossiers.length < 2;
  if (writing) s.dossiers = [];
  const t = writing ? drawFresh(s, contentOf(s.config.packs).topics, ctx.random) : { name: s.dossiers[0].topic, hint: '' };
  const d: LiesData = { kind: 'lies', topic: t.name, hint: t.hint, writing, drafts: {}, sent: [], seats: [], current: 0, votes: {}, firstTrue: 0, points: {} };
  if (!writing) fillSeats(s, d);
  return d;
}

/** Hot seats of this round: all with a small group, otherwise spread over the remaining rounds of this type */
export function seatsFor(waiting: number, roundsLeft: number): number {
  if (waiting <= MAX_SEATS) return waiting;
  return Math.min(MAX_SEATS, Math.max(3, Math.ceil(waiting / Math.max(1, roundsLeft))));
}

function fillSeats(s: SwState, d: LiesData): void {
  const left = s.plan.slice(s.round).filter(t => t === 'lies').length;
  // Whoever sat there least goes first (keeps the shuffled order otherwise)
  const queue = [...s.dossiers].sort((a, b) => (s.seatCount[a.author] ?? 0) - (s.seatCount[b.author] ?? 0));
  d.seats = queue.slice(0, seatsFor(queue.length, left));
  s.dossiers = queue.slice(d.seats.length);
  for (const seat of d.seats) s.seatCount[seat.author] = (s.seatCount[seat.author] ?? 0) + 1;
}

const complete = (texts: string[] | undefined) => !!texts && texts.length === STATEMENTS && texts.every(t => t.length > 1);

function hotseat(s: SwState, d: LiesData, index: number, ctx: Ctx): SwState {
  if (index >= d.seats.length) return standings(s, ctx);
  d.current = index;
  d.votes = {};
  d.points = {};
  return stage(s, ctx, 'hotseat', index, {
    min: MS.cards,
    clock: SECONDS.hotseat * 1000,
    say: () => sayOne(s, ctx, index === 0 ? L.HOTSEAT_FIRST : L.HOTSEAT_NEXT, 300),
  });
}

function advanceLies(s: SwState, d: LiesData, ctx: Ctx): SwState {
  switch (s.phase) {
    case 'write': {
      const missed = expected(s).some(id => !d.sent.includes(id));
      // Three finished sentences count, sent or not
      const authors = shuffle(s.players.map(p => p.id).filter(id => complete(d.drafts[id])), ctx.random);
      for (const author of authors) {
        const order = shuffle([0, 1, 2], ctx.random);
        const dossier: Dossier = { author, topic: d.topic, texts: order.map(i => d.drafts[author][i]), lie: order.indexOf(STATEMENTS - 1) };
        s.dossiers.push(dossier);
      }
      d.drafts = {};
      fillSeats(s, d);
      if (!d.seats.length) {
        // A moment for the line; then the standings
        return stage(s, ctx, 'reveal', 9, { min: 2500, say: () => sayOne(s, ctx, L.NO_STATEMENTS) });
      }
      if (missed) sayOne(s, ctx, L.TIME_UP);
      return hotseat(s, d, 0, ctx);
    }
    case 'hotseat': {
      const seat = d.seats[d.current];
      const count = (i: number) => Object.values(d.votes).filter(v => v === i).length;
      d.firstTrue = seat.texts.map((_, i) => i).filter(i => i !== seat.lie).sort((a, b) => count(b) - count(a))[0];
      return stage(s, ctx, 'reveal', 0, { min: MS.votesIn, say: () => sayOne(s, ctx, L.LIES_IN) });
    }
    case 'reveal': {
      if (s.beat === 0) return stage(s, ctx, 'reveal', 1, { min: MS.oneTrue });
      if (s.beat !== 1) return s.beat === 9 ? standings(s, ctx) : hotseat(s, d, d.current + 1, ctx);
      const seat = d.seats[d.current];
      const votes = Object.entries(d.votes).filter(([id]) => isPlayer(s, id));
      const found = votes.filter(([, v]) => v === seat.lie);
      const fooled = votes.length - found.length;
      for (const [id] of found) {
        award(s, id, POINTS.lieFound, d.points);
        s.stats[id].found += 1;
      }
      award(s, seat.author, fooled * POINTS.fooled, d.points);
      if (s.stats[seat.author]) s.stats[seat.author].fooled += fooled;
      const pool = votes.length && !found.length ? L.LIE_FOOLED_ALL : votes.length && !fooled ? L.LIE_FOUND_ALL : L.LIE_MIXED;
      return stage(s, ctx, 'reveal', 2, { min: MS.lie, say: () => sayOne(s, ctx, pool, 700) });
    }
    default: return standings(s, ctx);
  }
}

// ── expert ──────────────────────────────────────────────────────────────────

function setupExpert(s: SwState, ctx: Ctx): ExpertData {
  const content = contentOf(s.config.packs);
  const d: ExpertData = { kind: 'expert', term: drawFresh(s, content.terms, ctx.random).term, desks: [], current: 0, votes: {}, points: {} };
  // One shuffled stack for both desks: no word appears twice
  const stack = shuffle(content.smuggle.filter(w => !s.used.includes(`s:${w}`)), ctx.random);
  const words = stack.length >= SMUGGLE_OPTIONS * 3 ? stack : shuffle(content.smuggle, ctx.random);
  for (let i = 0; i < 2; i++) {
    const options = words.splice(0, SMUGGLE_OPTIONS);
    for (const w of options) s.used.push(`s:${w}`);
    d.desks.push({ id: nextExpert(s, d, ctx), words: options.slice(0, SMUGGLE_WORDS), said: [], options: shuffle(options, ctx.random), ready: false, talked: false });
  }
  return d;
}

function nextExpert(s: SwState, d: ExpertData, ctx: Ctx): PlayerId {
  const free = active(s).filter(id => !d.desks.some(x => x.id === id));
  const here = free.filter(id => isOnline(s, id));
  const id = choose(here.length ? here : free, s.expertCount, true, ctx.random);
  s.expertCount[id] = (s.expertCount[id] ?? 0) + 1;
  return id;
}

function talk(s: SwState, d: ExpertData, index: number, ctx: Ctx): SwState {
  if (index >= d.desks.length) {
    if (!d.desks.some(x => x.talked)) return stage(s, ctx, 'reveal', 9, { min: 2500, say: () => sayOne(s, ctx, L.EXPERT_VOID) });
    return stage(s, ctx, 'vote', 0, { min: 800, clock: SECONDS.voteExpert * 1000, say: () => sayOne(s, ctx, L.VOTE_EXPERT) });
  }
  d.current = index;
  const desk = d.desks[index];
  if (!isOnline(s, desk.id)) return talk(s, d, index + 1, ctx);
  desk.talked = true;
  return stage(s, ctx, 'talk', index, { min: 1500, clock: SECONDS.talk * 1000, say: () => sayOne(s, ctx, index === 0 || !d.desks[0].talked ? L.EXPERT_ONE : L.EXPERT_TWO, 400) });
}

/** Who noticed which smuggled word of a desk */
export function noticed(d: ExpertData, desk: ExpertDesk, word: string): PlayerId[] {
  if (!desk.said.includes(word)) return [];
  return Object.entries(d.votes).filter(([, v]) => v.words[desk.id] === word).map(([id]) => id);
}

export const bestVotes = (d: ExpertData, id: PlayerId) => Object.entries(d.votes).filter(([, v]) => v.best === id).map(([voter]) => voter);

function openSuitcase(s: SwState, d: ExpertData, desk: ExpertDesk): void {
  for (const word of desk.said) {
    const by = noticed(d, desk, word);
    for (const id of by) {
      award(s, id, POINTS.wordFound, d.points);
      if (s.stats[id]) s.stats[id].found += 1;
    }
    if (!by.length) {
      award(s, desk.id, POINTS.smuggled, d.points);
      if (s.stats[desk.id]) s.stats[desk.id].smuggled += 1;
    }
  }
}

function advanceExpert(s: SwState, d: ExpertData, ctx: Ctx): SwState {
  switch (s.phase) {
    case 'prep': return talk(s, d, 0, ctx);
    case 'talk': return talk(s, d, d.current + 1, ctx);
    case 'vote': return stage(s, ctx, 'reveal', 0, { min: MS.convincing, say: () => sayOne(s, ctx, L.EXPERT_TALLY, 200) });
    case 'reveal': {
      if (s.beat === 0) {
        const [a, b] = d.desks.map(x => bestVotes(d, x.id).length);
        if (a === b && a > 0) for (const x of d.desks) award(s, x.id, POINTS.convincingTie, d.points);
        else if (a !== b) award(s, d.desks[a > b ? 0 : 1].id, POINTS.convincing, d.points);
        const pool = a + b === 0 ? L.EXPERT_NO_VOTES : a === b ? L.EXPERT_TIE : L.EXPERT_WINNER;
        return stage(s, ctx, 'reveal', 1, { min: MS.winner, say: () => sayOne(s, ctx, pool, 700) });
      }
      // Beats 2 and 3: the suitcases
      for (let i = s.beat; i < 3; i++) {
        const desk = d.desks[i - 1];
        if (!desk?.talked) continue;
        openSuitcase(s, d, desk);
        const first = i === 1 || !d.desks[0].talked;
        return stage(s, ctx, 'reveal', i + 1, { min: MS.words, say: () => sayOne(s, ctx, first ? L.SUITCASE_FIRST : L.SUITCASE_SECOND, 100) });
      }
      return standings(s, ctx);
    }
    default: return standings(s, ctx);
  }
}

// ── Actions ─────────────────────────────────────────────────────────────────

const late = () => new GameError('schwindel.too_late');
const no = () => new GameError('not_allowed');

function playerAction(s: SwState, by: PlayerId, a: SwAction, ctx: Ctx): SwState {
  const d = s.data;
  if (!d) throw late();
  switch (a.type) {
    case 'ready':
      if (s.phase === 'secret' && d.kind === 'clueless') {
        if (!d.ready.includes(by)) d.ready.push(by);
      } else if (s.phase === 'prep' && d.kind === 'expert') {
        const desk = d.desks.find(x => x.id === by);
        if (!desk) throw no();
        desk.ready = true;
      } else throw late();
      return checkEarly(s, ctx);
    case 'spoken':
      if (s.phase !== 'speak' || d.kind !== 'clueless' || a.turn !== d.turn) throw late();
      if (speakerOf(d) !== by) throw no();
      if (s.paused) throw late();
      return speak(s, d, d.turn + 1, ctx);
    case 'suspect': {
      if (s.phase !== 'vote' || d.kind !== 'clueless') throw late();
      const list = [...new Set(Array.isArray(a.players) ? a.players.map(String) : [])];
      if (list.includes(by)) throw new GameError('schwindel.not_yourself');
      if (list.length > votesNeeded(s, d) || list.some(id => !isPlayer(s, id))) throw no();
      if (list.length) d.votes[by] = list;
      else delete d.votes[by];
      return checkEarly(s, ctx);
    }
    case 'guess_word':
      if (s.phase !== 'guess' || d.kind !== 'clueless') throw late();
      if (!d.caught.includes(by) || !d.options.includes(String(a.word))) throw no();
      // One shot
      if (d.guesses[by]) throw late();
      d.guesses[by] = String(a.word);
      return checkEarly(s, ctx);
    case 'draft':
    case 'submit_lies': {
      if (s.phase !== 'write' || d.kind !== 'lies') throw late();
      const texts = Array.from({ length: STATEMENTS }, (_, i) => cleanText(Array.isArray(a.texts) ? a.texts[i] : ''));
      if (a.type === 'draft') {
        // A late autosave must not undo what was sent
        if (!d.sent.includes(by)) d.drafts[by] = texts;
        return s;
      }
      if (!complete(texts)) throw new GameError('schwindel.incomplete');
      if (new Set(texts.map(t => t.toLowerCase())).size < STATEMENTS) throw new GameError('schwindel.same_text');
      d.drafts[by] = texts;
      if (!d.sent.includes(by)) d.sent.push(by);
      return checkEarly(s, ctx);
    }
    case 'edit_lies':
      if (s.phase !== 'write' || d.kind !== 'lies') throw late();
      d.sent = d.sent.filter(id => id !== by);
      return s;
    case 'pick_lie': {
      if (s.phase !== 'hotseat' || d.kind !== 'lies') throw late();
      const seat = d.seats[d.current];
      if (seat.author === by || !Number.isInteger(a.index) || a.index < 0 || a.index >= seat.texts.length) throw no();
      d.votes[by] = a.index;
      return checkEarly(s, ctx);
    }
    case 'tick_word': {
      if (d.kind !== 'expert' || !['talk', 'vote'].includes(s.phase)) throw late();
      const desk = d.desks.find(x => x.id === by);
      if (!desk || !desk.words.includes(String(a.word))) throw no();
      if (!desk.talked) throw new GameError('schwindel.not_yet');
      desk.said = desk.words.filter(w => (w === a.word ? a.on === true : desk.said.includes(w)));
      return s;
    }
    case 'talk_done':
      if (s.phase !== 'talk' || d.kind !== 'expert' || s.paused) throw late();
      if (d.desks[d.current].id !== by) throw no();
      if (s.startsAt !== null && ctx.now < s.startsAt) throw new GameError('schwindel.not_yet');
      return talk(s, d, d.current + 1, ctx);
    case 'judge': {
      if (s.phase !== 'vote' || d.kind !== 'expert') throw late();
      if (d.desks.some(x => x.id === by)) throw no();
      const best = a.best && d.desks.some(x => x.id === a.best) ? a.best : null;
      const words: Record<PlayerId, string> = {};
      for (const desk of d.desks) {
        const w = a.words?.[desk.id];
        if (w === NO_IDEA || desk.options.includes(w)) words[desk.id] = w;
      }
      d.votes[by] = { best, words };
      return checkEarly(s, ctx);
    }
    default:
      throw no();
  }
}

export function onAction(s: SwState, by: PlayerId | 'system', a: SwAction, ctx: Ctx): SwState {
  if (by === 'system') {
    if (a.type === 'tick') return a.seq !== s.seq || s.paused ? s : advance(s, ctx);
    if (a.type === 'away' && s.offline[a.player] !== undefined && !s.away.includes(a.player)) {
      s.away.push(a.player);
      ctx.log('player', `${nameOf(s, a.player)} away (inactive)`);
      return checkPlayers(checkEarly(s, ctx), ctx);
    }
    return s;
  }
  if (s.phase === 'over') throw late();
  if (!a || typeof a !== 'object') throw no();
  if (a.type.startsWith('host_') && !ctx.admins.includes(by)) throw new GameError('not_admin');
  switch (a.type) {
    case 'host_next':
      if (s.paused?.reason === 'players') throw new GameError('schwindel.too_few_players');
      s.paused = null;
      ctx.log('host', `next (${s.phase} ${s.beat})`);
      hush(s, ctx);
      // Skipping an explanation skips all of it
      if (s.phase === 'explain') return explain(s, ctx, 99);
      return advance(s, ctx);
    case 'host_extend':
      if (!ACTIVE_PHASES.includes(s.phase)) throw late();
      s.phaseMs = (s.phaseMs ?? 0) + 30_000;
      if (s.paused) {
        if (s.paused.remaining !== null) s.paused.remaining += 30_000;
      } else if (s.deadline !== null) {
        s.deadline += 30_000;
        ctx.schedule(TIMER, s.deadline - ctx.now, { type: 'tick', seq: s.seq });
      }
      return s;
    case 'host_pause':
      pause(s, ctx, s.paused?.reason ?? 'host');
      return s;
    case 'host_resume':
      if (active(s).length < MIN_ACTIVE) throw new GameError('schwindel.too_few_players');
      return s.paused ? resume(s, ctx) : s;
    case 'host_music':
      if (!isPlayer(s, String(a.player))) throw no();
      s.musicBy = String(a.player);
      return s;
    default:
      if (!isPlayer(s, by)) throw no();
      return playerAction(s, by, a, ctx);
  }
}

// ── Players come and go ─────────────────────────────────────────────────────

/** An expert is gone before the show: somebody else takes the desk and its words */
function replaceExpert(s: SwState, d: ExpertData, gone: PlayerId, ctx: Ctx): void {
  const desk = d.desks.find(x => x.id === gone);
  if (!desk || desk.talked || !['roundIntro', 'explain', 'prep'].includes(s.phase)) return;
  const free = active(s).filter(id => isOnline(s, id) && !d.desks.some(x => x.id === id));
  if (!free.length) return;
  s.expertCount[gone] = Math.max(0, (s.expertCount[gone] ?? 1) - 1);
  desk.id = nextExpert(s, d, ctx);
  desk.ready = false;
  ctx.log('expert', `${nameOf(s, desk.id)} takes over the desk`);
}

function removePlayer(s: SwState, id: PlayerId, ctx: Ctx): SwState {
  const speaking = s.phase === 'speak' && s.data?.kind === 'clueless' && speakerOf(s.data) === id;
  s.players = s.players.filter(p => p.id !== id);
  delete s.offline[id];
  delete s.gains[id];
  s.away = s.away.filter(x => x !== id);
  s.dossiers = s.dossiers.filter(x => x.author !== id);
  ctx.cancel(`away:${id}`);
  if (s.musicBy === id) s.musicBy = ctx.admins.find(x => isPlayer(s, x)) ?? s.players[0]?.id ?? null;
  const d = s.data;
  if (d?.kind === 'clueless') {
    const at = d.order.indexOf(id);
    if (at >= 0) {
      // Keep the turn on the same speaker when the order gets shorter
      const n = d.order.length;
      const pass = Math.floor(d.turn / n);
      const pos = d.turn % n;
      d.order.splice(at, 1);
      d.turn = pass * d.order.length + (at < pos ? pos - 1 : pos);
    }
    delete d.votes[id];
    for (const voter of Object.keys(d.votes)) {
      d.votes[voter] = d.votes[voter].filter(x => x !== id);
      if (!d.votes[voter].length) delete d.votes[voter];
    }
    d.accused = d.accused.filter(x => x !== id);
    d.clueless = d.clueless.filter(x => x !== id);
    d.caught = d.caught.filter(x => x !== id);
    if (!d.clueless.length && s.players.length >= MIN_ACTIVE && !['verdict', 'standings'].includes(s.phase)) {
      ctx.log('clueless', 'the clueless player left: round over');
      s.paused = null;
      hush(s, ctx);
      return standings(s, ctx);
    }
    if (speaking && !s.paused) return speak(s, d, d.turn, ctx);
  } else if (d?.kind === 'lies') {
    delete d.votes[id];
    delete d.drafts[id];
    d.sent = d.sent.filter(x => x !== id);
    const at = d.seats.findIndex(x => x.author === id);
    const show = ['hotseat', 'reveal'].includes(s.phase);
    if (at > d.current || (at >= 0 && !show)) d.seats.splice(at, 1);
    else if (at >= 0 && at === d.current) {
      d.seats.splice(at, 1);
      if (!s.paused) return hotseat(s, d, d.current, ctx);
    }
  } else if (d?.kind === 'expert') {
    delete d.votes[id];
    replaceExpert(s, d, id, ctx);
  }
  return s;
}

export function onPlayerChange(s: SwState, id: PlayerId, change: PlayerChange, ctx: Ctx): SwState {
  if (!isPlayer(s, id)) return s;
  if (change === 'offline') {
    s.offline[id] = ctx.now;
    ctx.schedule(`away:${id}`, MS.away, { type: 'away', player: id });
  } else if (change === 'online') {
    delete s.offline[id];
    s.away = s.away.filter(x => x !== id);
    ctx.cancel(`away:${id}`);
  } else {
    s = removePlayer(s, id, ctx);
  }
  return checkPlayers(checkEarly(s, ctx), ctx);
}

export function needsAction(s: SwState, id: PlayerId): boolean {
  return s.phase !== 'over' && expected(s).includes(id) && !doneList(s).includes(id);
}
