import { GameError, shuffle, type GameContext, type PlayerChange, type PlayerId, type SeatInfo } from '@games/shared';
import { MINORITY_CARD, SOLO_CARD, explainCards } from '../shared/explain';
import { average, blitzWinner, groupOrder, rankPoints, scalePoints, scoreWho } from '../shared/scoring';
import {
  FINALE_FACTOR, MAX_CLUE, MIN_ACTIVE, MS, PER_ROUND, REACTIONS, ROUND_TYPES, SECONDS,
  type Award, type AwardId, type BgAction, type BgConfig, type BgState, type BlitzData, type Items, type Phase, type PodiumStep,
  type RankData, type RoundType, type ScaleData, type Stats, type WhoData,
} from '../shared/types';
import * as L from './lines';
import type { Line } from './lines';
import { spokenBlitz, spokenRank, spokenWho } from './packs';
import type { Voice } from './voice';

export type Ctx = GameContext<BgAction>;

const TIMER = 'phase';

let voice: Pick<Voice, 'clip'> | null = null;
/** Ronny's clips (null: he stays silent, everything runs on the clock) */
export function setVoice(next: Pick<Voice, 'clip'> | null): void {
  voice = next;
}

// ── Setup ───────────────────────────────────────────────────────────────────

/**
 * The round types of a match. Everybody warms up with the blitz, the finale is the Gradmesser (the
 * biggest show), in between every type comes once before any comes again, never twice in a row.
 */
export function makePlan(types: RoundType[], rounds: number, random: () => number): RoundType[] {
  const starts = (p: RoundType[]) => !types.includes('blitz') || p[0] === 'blitz';
  const ends = (p: RoundType[]) => !types.includes('scale') || p[p.length - 1] === 'scale';
  let plan: RoundType[] = [];
  let spare: RoundType[] | null = null;
  // Draw until one fits (about every tenth does)
  for (let i = 0; i < 1000; i++) {
    plan = [];
    while (plan.length < rounds) plan.push(...shuffle(types, random));
    plan = plan.slice(0, rounds);
    if (plan.some((t, k) => t === plan[k - 1])) continue;
    if (starts(plan) && ends(plan)) return plan;
    spare ??= plan;
  }
  return spare ?? plan;
}

const NO_STATS: Stats = { scalePoints: 0, scaleCount: 0, whoRight: 0, seenOf: 0, seenBy: 0, majority: 0, minority: 0, rankPoints: 0 };

/** Questions a match can need of each type */
function needed(plan: RoundType[]): Record<RoundType, number> {
  return Object.fromEntries(ROUND_TYPES.map(t => [t, plan.filter(p => p === t).length * PER_ROUND[t]])) as Record<RoundType, number>;
}

/** New game. `played`: questions this room already had; a type that runs out starts over. */
export function createState(seats: SeatInfo[], config: BgConfig, all: Items, played: ReadonlySet<string>, random: () => number): { state: BgState; recycled: RoundType[] } {
  const plan = makePlan(config.types, config.rounds, random);
  const need = needed(plan);
  const recycled: RoundType[] = [];
  const pool = Object.fromEntries(ROUND_TYPES.map(type => {
    const list = all[type] as Array<{ id: string }>;
    const fresh = list.filter(x => !played.has(x.id));
    const enough = fresh.length >= need[type];
    if (!enough) recycled.push(type);
    return [type, shuffle(enough ? fresh : list, random)];
  })) as unknown as Items;
  const zero = () => Object.fromEntries(seats.map(s => [s.id, 0]));
  return {
    recycled,
    state: {
      config,
      players: seats.map(s => ({ id: s.id, name: s.name })),
      scores: zero(),
      before: zero(),
      stats: Object.fromEntries(seats.map(s => [s.id, { ...NO_STATS }])),
      offline: {},
      away: [],
      plan,
      round: 0,
      step: 0,
      phase: 'opening',
      beat: 0,
      beats: 1,
      announce: null,
      deadline: null,
      phaseMs: null,
      clockFrom: null,
      seq: 0,
      paused: null,
      pool,
      all,
      used: [],
      data: null,
      turns: Object.fromEntries(seats.map(s => [s.id, { scale: 0, who: 0, rank: 0 }])),
      lastStar: null,
      explained: [],
      speech: [],
      talkUntil: 0,
      recentLines: [],
      reactAt: {},
      awards: [],
    },
  };
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const isPlayer = (s: BgState, id: string) => s.players.some(p => p.id === id);
const nameOf = (s: BgState, id: PlayerId) => s.players.find(p => p.id === id)?.name ?? '?';
const active = (s: BgState) => s.players.map(p => p.id).filter(id => !s.away.includes(id));
const online = (s: BgState) => active(s).filter(id => s.offline[id] === undefined);
export const isFinale = (s: BgState) => s.plan.length > 1 && s.round === s.plan.length - 1;
const factor = (s: BgState) => (isFinale(s) ? FINALE_FACTOR : 1);
export const typeOf = (s: BgState): RoundType => s.plan[Math.min(s.round, s.plan.length - 1)];

function award(s: BgState, into: Record<PlayerId, number>, id: PlayerId, points: number): void {
  if (!isPlayer(s, id)) return;
  into[id] = (into[id] ?? 0) + points * factor(s);
  s.scores[id] = (s.scores[id] ?? 0) + points * factor(s);
}

/** One of a few variants, none that was said lately */
function one(s: BgState, ctx: Ctx, pool: Line[]): Line {
  const fresh = pool.filter(l => !s.recentLines.includes(l.text));
  const last = s.recentLines.filter(t => pool.some(l => l.text === t)).at(-1);
  const list = fresh.length ? fresh : pool.length > 1 ? pool.filter(l => l.text !== last) : pool;
  const line = list[Math.floor(ctx.random() * list.length)];
  s.recentLines = [...s.recentLines, line.text].slice(-60);
  return line;
}

/** Who gets the spotlight next: fewest turns in this role, then in all, never twice in a row */
function star(s: BgState, ctx: Ctx, role: 'scale' | 'who' | 'rank'): PlayerId {
  const on = online(s).length ? online(s) : active(s).length ? active(s) : s.players.map(p => p.id);
  const list = on.length > 1 ? on.filter(id => id !== s.lastStar) : on;
  const all = (id: PlayerId) => s.turns[id].scale + s.turns[id].who + s.turns[id].rank;
  const [first] = shuffle(list, ctx.random).sort((a, b) => s.turns[a][role] - s.turns[b][role] || all(a) - all(b));
  s.turns[first][role] += 1;
  s.lastStar = first;
  return first;
}

function draw<T extends RoundType>(s: BgState, type: T, ctx: Ctx): Items[T][number] {
  const pool = s.pool[type] as Array<Items[T][number]>;
  if (!pool.length) pool.push(...shuffle(s.all[type] as Array<Items[T][number]>, ctx.random));
  const item = pool.shift()!;
  s.used.push(item.id);
  return item;
}

// ── Ronny and the clock ─────────────────────────────────────────────────────

/** Queue a line behind the ones before it. Without a clip it is skipped. Returns whether he talks. */
function say(s: BgState, ctx: Ctx, text: string, notBefore = 0): boolean {
  if (!s.config.narrator || !voice) return false;
  const clip = voice.clip(text);
  if (!clip) {
    ctx.log('moderator', `no clip for: ${text}`);
    return false;
  }
  const start = Math.max(ctx.now + notBefore, s.talkUntil);
  ctx.cue('say', start - ctx.now, clip);
  s.speech.push({ ...clip, start });
  s.talkUntil = start + clip.ms + MS.gap;
  return true;
}

interface Moment {
  /** Shortest duration (ms); Ronny's lines make it longer */
  ms?: number;
  /** Duration when Ronny says nothing here (reading time) */
  silentMs?: number;
  /** Players act for this many seconds; the clock starts when Ronny has finished */
  seconds?: number;
  lines?: Array<Line | string | null>;
  /** The first line waits this long (so a comment doesn't come before the picture) */
  after?: number;
  beat?: number;
  beats?: number;
}

/** The one way into a phase or beat: shows it, lets Ronny talk, sets the timer */
function enter(s: BgState, ctx: Ctx, phase: Phase, m: Moment): BgState {
  s.phase = phase;
  s.beat = m.beat ?? 0;
  s.beats = m.beats ?? 1;
  s.phaseAt = ctx.now;
  s.seq += 1;
  s.speech = [];
  s.talkUntil = Math.max(s.talkUntil, ctx.now);
  let talks = false;
  for (const line of m.lines ?? []) {
    if (line) talks = say(s, ctx, typeof line === 'string' ? line : line.text, talks ? 0 : m.after ?? 0) || talks;
  }
  if (m.seconds !== undefined) {
    s.phaseMs = m.seconds * 1000;
    s.clockFrom = s.talkUntil;
    s.deadline = s.clockFrom + s.phaseMs;
  } else {
    const ms = Math.max(m.ms ?? 0, talks ? 0 : m.silentMs ?? 0);
    s.clockFrom = null;
    s.deadline = Math.max(ctx.now + ms, s.talkUntil);
    s.phaseMs = s.deadline - ctx.now;
  }
  arm(s, ctx);
  return s;
}

function arm(s: BgState, ctx: Ctx): void {
  if (s.deadline === null) ctx.cancel(TIMER);
  else ctx.schedule(TIMER, Math.max(0, s.deadline - ctx.now), { type: 'tick', seq: s.seq });
}

function hush(s: BgState, ctx: Ctx): void {
  if (s.talkUntil > ctx.now) ctx.cue('hush');
  s.talkUntil = ctx.now;
}

function pause(s: BgState, ctx: Ctx, reason: 'host' | 'players'): void {
  if (s.paused) {
    if (reason === 'players') s.paused.reason = 'players';
    return;
  }
  s.paused = { reason, at: ctx.now };
  if (s.talkUntil > ctx.now) ctx.cue('hush');
  ctx.cancel(TIMER);
}

/** Go on where it stopped. What Ronny was saying or still had to say comes again in full. */
function resume(s: BgState, ctx: Ctx): void {
  if (!s.paused) return;
  const at = s.paused.at;
  s.paused = null;
  const cut = s.speech.filter(l => l.start + l.ms > at);
  s.speech = s.speech.filter(l => l.start + l.ms <= at);
  s.talkUntil = ctx.now;
  for (const l of cut) say(s, ctx, l.text);
  if (s.deadline === null) return;
  if (s.clockFrom !== null) {
    const left = s.deadline - Math.max(at, s.clockFrom);
    s.deadline = s.talkUntil + Math.max(0, left);
    s.clockFrom = s.deadline - (s.phaseMs ?? 0);
  } else {
    s.deadline = Math.max(ctx.now + (s.deadline - at), s.talkUntil);
  }
  arm(s, ctx);
}

// ── Who has to do what ──────────────────────────────────────────────────────

/** Players everyone waits for right now (`all`: also those who just lost the connection) */
export function expected(s: BgState, all = false): PlayerId[] {
  const d = s.data;
  const on = all ? active(s) : online(s);
  if (!d) return [];
  if (s.phase === 'clue') return d.kind === 'scale' ? on.filter(id => id === d.giver) : [];
  if (s.phase !== 'answer') return [];
  return d.kind === 'scale' ? on.filter(id => id !== d.giver) : on;
}

export function doneList(s: BgState): PlayerId[] {
  const d = s.data;
  if (!d) return [];
  if (s.phase === 'clue') return d.kind === 'scale' && d.clue !== null ? [d.giver] : [];
  if (s.phase !== 'answer') return [];
  switch (d.kind) {
    case 'scale': case 'rank': return d.locked;
    case 'who': return Object.keys(d.picks);
    case 'blitz': return Object.keys(d.votes);
  }
}

/** Everyone connected is done: no waiting for the clock (but for Ronny's sentence) */
function checkEarly(s: BgState, ctx: Ctx): BgState {
  if (s.paused || s.deadline === null || (s.phase !== 'clue' && s.phase !== 'answer')) return s;
  const exp = expected(s);
  const done = new Set(doneList(s));
  if (!exp.length || !exp.every(id => done.has(id))) return s;
  const soon = Math.max(ctx.now + MS.early, s.talkUntil);
  if (s.deadline <= soon) return s;
  if (s.phase === 'answer' && s.data?.kind !== 'blitz') say(s, ctx, one(s, ctx, L.ALL_DONE).text);
  s.deadline = Math.max(ctx.now + MS.early, s.talkUntil);
  arm(s, ctx);
  return s;
}

function checkPlayers(s: BgState, ctx: Ctx): BgState {
  if (s.phase === 'over') return s;
  const enough = active(s).length >= MIN_ACTIVE;
  if (!enough && s.paused?.reason !== 'players') {
    pause(s, ctx, 'players');
    ctx.log('game', `paused: ${active(s).length} active players`);
  } else if (enough && s.paused?.reason === 'players') {
    resume(s, ctx);
    ctx.log('game', 'resumed: enough players again');
  }
  return s;
}

// ── Rounds ──────────────────────────────────────────────────────────────────

/** A majority needs three; with two left the round becomes a "Wer kennt wen?" */
const playable = (type: RoundType, n: number) => type !== 'blitz' || n >= 3;

function startRound(s: BgState, ctx: Ctx): BgState {
  if (!playable(typeOf(s), active(s).length)) {
    ctx.log('round', `${typeOf(s)} needs more players`);
    s.plan[s.round] = 'who';
  }
  const type = typeOf(s);
  s.step = 0;
  s.data = null;
  s.announce = null;
  s.before = { ...s.scores };
  const first = !s.explained.includes(type);
  const cards = first ? explainCards(type, s.config.tempo).length : 0;
  ctx.log('round', `${s.round + 1}/${s.plan.length}: ${type}${first ? ' (explained)' : ''}${isFinale(s) ? ' (finale)' : ''}`);
  return enter(s, ctx, 'intro', {
    ms: MS.title,
    beats: 1 + cards,
    lines: [
      isFinale(s) ? L.FINALE_LINE : s.round === 0 ? one(s, ctx, L.FIRST_ROUND) : null,
      one(s, ctx, L.ANNOUNCE[type]),
      first ? null : one(s, ctx, L.REMINDER[type]),
    ],
  });
}

function nextIntroBeat(s: BgState, ctx: Ctx): BgState {
  const type = typeOf(s);
  const card = explainCards(type, s.config.tempo)[s.beat];
  if (s.beat + 1 >= s.beats || !card) {
    if (!s.explained.includes(type)) s.explained.push(type);
    return startStep(s, ctx);
  }
  return enter(s, ctx, 'intro', { beat: s.beat + 1, beats: s.beats, silentMs: readingTime(card.text), lines: [card.text] });
}

const readingTime = (text: string) => MS.card + text.length * MS.cardPerChar;

function startStep(s: BgState, ctx: Ctx): BgState {
  const type = typeOf(s);
  s.announce = null;
  switch (type) {
    case 'scale': return startScale(s, ctx);
    case 'who': {
      const item = draw(s, 'who', ctx);
      s.data = { kind: 'who', item, subject: star(s, ctx, 'who'), picks: {}, points: {} };
      ctx.log('who', `${nameOf(s, s.data.subject)}: ${item.q}`);
      return ask(s, ctx);
    }
    case 'blitz': {
      const item = draw(s, 'blitz', ctx);
      const minority = s.step === PER_ROUND.blitz - 1;
      s.data = { kind: 'blitz', item, minority, votes: {}, winner: null, points: {} };
      if (!minority) return ask(s, ctx);
      s.announce = 'minority';
      return enter(s, ctx, 'announce', { ms: MS.announce, silentMs: readingTime(MINORITY_CARD.text), lines: [L.MINORITY_LINE] });
    }
    case 'rank': {
      const raw = draw(s, 'rank', ctx);
      const item = { ...raw, items: shuffle(raw.items, ctx.random) };
      const solo = s.step === PER_ROUND.rank - 1 ? star(s, ctx, 'rank') : null;
      s.data = { kind: 'rank', item, solo, orders: {}, locked: [], solution: null, average: null, points: {} };
      ctx.log('rank', `${item.q}${solo ? ` (like ${nameOf(s, solo)})` : ''}`);
      if (!solo) return ask(s, ctx);
      const first = !s.explained.includes('solo');
      if (first) s.explained.push('solo');
      s.announce = 'solo';
      return enter(s, ctx, 'announce', { ms: MS.announce, silentMs: first ? readingTime(SOLO_CARD.text) : 0, lines: [first ? L.SOLO_LINE : L.SOLO_AGAIN_LINE] });
    }
  }
}

function startScale(s: BgState, ctx: Ctx, keep?: ScaleData): BgState {
  const item = keep?.item ?? draw(s, 'scale', ctx);
  // Not at the very edge, so there is room to miss on both sides
  const target = keep?.target ?? 5 + Math.round(ctx.random() * 90);
  const giver = star(s, ctx, 'scale');
  s.data = { kind: 'scale', item, giver, target, clue: null, guesses: {}, locked: [], points: {} };
  ctx.log('scale', `${item.left.text} ↔ ${item.right.text}: ${nameOf(s, giver)} gives the clue for ${target}`);
  return enter(s, ctx, 'clue', { seconds: SECONDS[s.config.tempo].clue, lines: [one(s, ctx, L.CLUE_GO)] });
}

/** Everyone acts now: Ronny reads the question, then the clock starts */
function ask(s: BgState, ctx: Ctx): BgState {
  const d = s.data!;
  s.announce = null;
  const seconds = SECONDS[s.config.tempo][d.kind];
  switch (d.kind) {
    case 'scale': return enter(s, ctx, 'answer', { seconds, lines: [d.clue === null ? one(s, ctx, L.NO_CLUE) : one(s, ctx, L.SLIDE_GO)] });
    case 'who': return enter(s, ctx, 'answer', { seconds, lines: [spokenWho(d.item), one(s, ctx, L.WHO_GO)] });
    case 'blitz': return enter(s, ctx, 'answer', { seconds, lines: [spokenBlitz(d.item)] });
    case 'rank': return enter(s, ctx, 'answer', { seconds, lines: [spokenRank(d.item), d.solo ? null : one(s, ctx, L.RANK_GO)] });
  }
}

function nextStep(s: BgState, ctx: Ctx): BgState {
  s.step += 1;
  if (s.step < PER_ROUND[typeOf(s)]) return startStep(s, ctx);
  s.data = null;
  // The finale's points stay secret until the ceremony
  return s.round >= s.plan.length - 1 ? startCeremony(s, ctx) : showStandings(s, ctx);
}

function ranked(s: BgState, scores: Record<PlayerId, number>): PlayerId[] {
  return s.players.map(p => p.id).sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
}

function showStandings(s: BgState, ctx: Ctx): BgState {
  const now = ranked(s, s.scores);
  const top = (scores: Record<PlayerId, number>) => {
    const max = Math.max(...s.players.map(p => scores[p.id] ?? 0));
    return s.players.map(p => p.id).filter(id => (scores[id] ?? 0) === max);
  };
  const leaders = top(s.scores);
  const before = top(s.before);
  const line = s.round === 0 ? L.STANDINGS.first
    : s.round === s.plan.length - 2 ? L.STANDINGS.last
      : !leaders.some(id => before.includes(id)) ? L.STANDINGS.lead
        : (s.scores[now[0]] ?? 0) - (s.scores[now[1]] ?? 0) <= 1 ? L.STANDINGS.close
          : L.STANDINGS.same;
  return enter(s, ctx, 'standings', { ms: MS.standings, lines: [one(s, ctx, line)] });
}

/** The running phase is over: its time is up, everyone is done, or the host pressed "next" */
function advance(s: BgState, ctx: Ctx): BgState {
  switch (s.phase) {
    case 'opening': return startRound(s, ctx);
    case 'intro': return nextIntroBeat(s, ctx);
    case 'announce': case 'clue': return s.data ? ask(s, ctx) : nextStep(s, ctx);
    case 'answer': case 'reveal': return s.data ? reveal(s, ctx) : nextStep(s, ctx);
    case 'standings':
      s.round += 1;
      return startRound(s, ctx);
    case 'ceremony': return nextCeremonyBeat(s, ctx);
    case 'over': return s;
  }
}

// ── Reveals ─────────────────────────────────────────────────────────────────

function reveal(s: BgState, ctx: Ctx): BgState {
  const d = s.data!;
  const start = s.phase === 'answer';
  const beat = start ? 0 : s.beat + 1;
  if (!start && beat >= s.beats) return nextStep(s, ctx);
  const done = new Set(doneList(s));
  const late = start && d.kind !== 'blitz' && expected(s).some(id => !done.has(id)) ? one(s, ctx, L.TIME_UP) : null;
  switch (d.kind) {
    case 'scale': return revealScale(s, d, beat, late, ctx);
    case 'who': return revealWho(s, d, beat, late, ctx);
    case 'blitz': return revealBlitz(s, d, ctx);
    case 'rank': return revealRank(s, d, beat, late, ctx);
  }
}

function revealScale(s: BgState, d: ScaleData, beat: number, late: Line | null, ctx: Ctx): BgState {
  const guesses = Object.entries(d.guesses);
  const raw = guesses.map(([, g]) => scalePoints(g, d.target));
  if (beat === 0) {
    // Nobody moved the slider: straight to the target
    const flags = guesses.length > 0;
    return enter(s, ctx, 'reveal', { beats: 3, ms: flags ? MS.scaleFlags + guesses.length * MS.perFlag : 600, lines: [late, flags ? one(s, ctx, L.SCALE_FLAGS) : null] });
  }
  if (beat === 1) {
    const best = Math.max(0, ...raw);
    const pool = !raw.length ? L.SCALE_RESULT.nobody : best >= 5 ? L.SCALE_RESULT.bull : best >= 3 ? L.SCALE_RESULT.good : L.SCALE_RESULT.bad;
    return enter(s, ctx, 'reveal', { beat, beats: 3, ms: MS.scaleTarget, after: MS.scaleComment, lines: [one(s, ctx, pool)] });
  }
  guesses.forEach(([id], i) => {
    award(s, d.points, id, raw[i]);
    if (s.stats[id]) { s.stats[id].scalePoints += raw[i]; s.stats[id].scaleCount += 1; }
  });
  if (d.clue !== null) award(s, d.points, d.giver, average(raw));
  return enter(s, ctx, 'reveal', { beat, beats: 3, ms: MS.scalePoints });
}

function revealWho(s: BgState, d: WhoData, beat: number, late: Line | null, ctx: Ctx): BgState {
  const answer = d.picks[d.subject];
  const guesses = Object.entries(d.picks).filter(([id]) => id !== d.subject);
  const right = guesses.filter(([, p]) => p === answer);
  if (answer === undefined) return enter(s, ctx, 'reveal', { beats: 1, ms: MS.whoGuesses, lines: [late, one(s, ctx, L.WHO_RESULT.silent)] });
  if (beat === 0) return enter(s, ctx, 'reveal', { beats: 3, ms: MS.whoGuesses, lines: [late, one(s, ctx, L.WHO_GUESSES)] });
  if (beat === 1) {
    const pool = !right.length ? L.WHO_RESULT.none : right.length === guesses.length ? L.WHO_RESULT.all : L.WHO_RESULT.some;
    return enter(s, ctx, 'reveal', { beat, beats: 3, ms: MS.whoAnswer, after: MS.whoComment, lines: [one(s, ctx, pool)] });
  }
  for (const [id, points] of Object.entries(scoreWho(d.subject, d.picks))) award(s, d.points, id, points);
  for (const [id] of right) if (s.stats[id]) s.stats[id].whoRight += 1;
  const subject = s.stats[d.subject];
  if (subject) { subject.seenOf += guesses.length; subject.seenBy += right.length; }
  return enter(s, ctx, 'reveal', { beat, beats: 3, ms: MS.whoPoints });
}

function revealBlitz(s: BgState, d: BlitzData, ctx: Ctx): BgState {
  const votes = Object.entries(d.votes);
  const a = votes.filter(([, v]) => v === 'a').length;
  const b = votes.length - a;
  d.winner = blitzWinner(a, b, d.minority);
  for (const [id, side] of votes) {
    if (d.winner === 'both' || d.winner === side) award(s, d.points, id, 1);
    const own = side === 'a' ? a : b;
    if (s.stats[id] && a !== b) s.stats[id][own * 2 > votes.length ? 'majority' : 'minority'] += 1;
  }
  const R = L.BLITZ_RESULT;
  const pool = !votes.length ? R.none
    : a === b ? R.tie
      : d.minority ? (d.winner === 'none' ? R.sameAll : R.minority)
        : Math.min(a, b) === 0 ? R.all
          : Math.abs(a - b) <= 1 ? R.close : R.clear;
  return enter(s, ctx, 'reveal', { ms: MS.blitz, after: MS.blitzComment, lines: [one(s, ctx, pool)] });
}

function revealRank(s: BgState, d: RankData, beat: number, late: Line | null, ctx: Ctx): BgState {
  const count = d.item.items.length;
  const beats = count + 1;
  if (beat === 0) {
    const orders = Object.values(d.orders);
    if (!orders.length) return enter(s, ctx, 'reveal', { beats: 1, ms: MS.rankPlace, lines: [late, one(s, ctx, L.RANK_RESULT.nobody)] });
    // The star didn't sort anything: the group's order counts after all
    if (d.solo && !d.orders[d.solo]) d.solo = null;
    if (d.solo) d.solution = d.orders[d.solo];
    else ({ solution: d.solution, average: d.average } = groupOrder(orders, count));
    return enter(s, ctx, 'reveal', { beats, ms: MS.rankPlace, lines: [late, one(s, ctx, L.RANK_REVEAL)] });
  }
  if (beat < count - 1) return enter(s, ctx, 'reveal', { beat, beats, ms: MS.rankPlace });
  if (beat === count - 1) return enter(s, ctx, 'reveal', { beat, beats, ms: MS.rankFirst, lines: [one(s, ctx, L.RANK_FIRST)] });
  const raw = Object.entries(d.orders).filter(([id]) => id !== d.solo).map(([id, o]) => [id, rankPoints(o, d.solution!)] as const);
  for (const [id, points] of raw) {
    award(s, d.points, id, points);
    if (s.stats[id]) s.stats[id].rankPoints += points;
  }
  const all = raw.map(([, p]) => p);
  if (d.solo) award(s, d.points, d.solo, average(all));
  const best = Math.max(0, ...all);
  const pool = best >= 5 ? L.RANK_RESULT.perfect : best >= 3 ? L.RANK_RESULT.good : L.RANK_RESULT.bad;
  return enter(s, ctx, 'reveal', { beat, beats, ms: MS.rankPoints, after: MS.rankComment, lines: [one(s, ctx, pool)] });
}

// ── The end ─────────────────────────────────────────────────────────────────

/** Places 1–3 from the bottom up; players with the same score share a place */
export function podiumSteps(s: BgState): PodiumStep[] {
  const order = ranked(s, s.scores);
  const place = (id: PlayerId) => 1 + order.filter(o => (s.scores[o] ?? 0) > (s.scores[id] ?? 0)).length;
  return [3, 2, 1].map(p => ({ place: p, ids: order.filter(id => place(id) === p) })).filter(x => x.ids.length);
}

/** Up to four honorary titles, each to somebody else, only when they mean something */
export function pickAwards(s: BgState, random: () => number): Award[] {
  const rate = (a: number, b: number) => (b > 0 ? a / b : -1);
  const score: Record<AwardId, (x: Stats) => number> = {
    oracle: x => (x.scaleCount ? rate(x.scalePoints, x.scaleCount) : -1),
    reader: x => x.whoRight || -1,
    book: x => (x.seenBy ? rate(x.seenBy, x.seenOf) : -1),
    riddle: x => (x.seenOf ? 1 - rate(x.seenBy, x.seenOf) - 0.5 : -1),
    herd: x => x.majority || -1,
    rebel: x => x.minority || -1,
    sorter: x => x.rankPoints || -1,
  };
  const out: Award[] = [];
  for (const id of shuffle(Object.keys(score) as AwardId[], random)) {
    if (out.length === 4) break;
    const best = s.players
      .filter(p => !out.some(a => a.player === p.id))
      .map(p => ({ player: p.id, value: score[id](s.stats[p.id] ?? NO_STATS) }))
      .sort((a, b) => b.value - a.value)[0];
    if (best && best.value > 0) out.push({ id, player: best.player });
  }
  return out;
}

/** Beats: the titles, place 3, place 2 (those there are), a drum roll; then 'over' shows the winner */
function startCeremony(s: BgState, ctx: Ctx): BgState {
  s.awards = pickAwards(s, ctx.random);
  const beats = podiumSteps(s).length + 1;
  return enter(s, ctx, 'ceremony', { beats, ms: s.awards.length ? MS.awards : MS.drumroll, lines: [one(s, ctx, L.AWARDS)] });
}

function nextCeremonyBeat(s: BgState, ctx: Ctx): BgState {
  const steps = podiumSteps(s);
  const beat = s.beat + 1;
  if (beat > steps.length) return finish(s, ctx);
  const step = steps[beat - 1];
  const beats = steps.length + 1;
  if (step.place === 1) return enter(s, ctx, 'ceremony', { beat, beats, ms: MS.drumroll, lines: [one(s, ctx, L.WINNER)] });
  return enter(s, ctx, 'ceremony', { beat, beats, ms: MS.podium, lines: [one(s, ctx, L.PLACE[step.place as 2 | 3])] });
}

function finish(s: BgState, ctx: Ctx): BgState {
  const winners = podiumSteps(s).at(-1)?.ids ?? [];
  enter(s, ctx, 'over', { after: 1500, lines: [winners.length > 1 ? one(s, ctx, L.FINALE_TIE) : one(s, ctx, L.FINALE)] });
  s.deadline = null;
  s.phaseMs = null;
  ctx.cancel(TIMER);
  ctx.log('game', `over: ${ranked(s, s.scores).map(id => `${nameOf(s, id)}=${s.scores[id] ?? 0}`).join(' ')}`);
  return s;
}

// ── Actions ─────────────────────────────────────────────────────────────────

const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z]/g, '');

/** One word, no number, none of the words on the scale: the clue, or an error code */
export function checkClue(raw: string, d: Pick<ScaleData, 'item'>): { clue: string } | { error: string } {
  const clue = raw.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, MAX_CLUE);
  if (!fold(clue) && !/\p{L}/u.test(clue)) return { error: /\d/.test(clue) ? 'bauchgefuehl.no_numbers' : 'bauchgefuehl.empty' };
  if (/\s/.test(clue)) return { error: 'bauchgefuehl.one_word' };
  if (/\d/.test(clue)) return { error: 'bauchgefuehl.no_numbers' };
  const mine = fold(clue);
  const words = `${d.item.left.text} ${d.item.right.text}`.split(/\s+/).map(fold).filter(w => w.length > 3);
  if (words.some(w => mine === w || (mine.length > 3 && (mine.includes(w) || (w.includes(mine) && mine.length >= w.length - 3))))) {
    return { error: 'bauchgefuehl.on_scale' };
  }
  return { clue };
}

function toggle(list: PlayerId[], id: PlayerId, on: boolean): PlayerId[] {
  return on ? [...new Set([...list, id])] : list.filter(x => x !== id);
}

function act(s: BgState, by: PlayerId, action: BgAction, ctx: Ctx): void {
  const late = () => new GameError('bauchgefuehl.too_late');
  if (s.paused) throw new GameError('bauchgefuehl.paused');
  const d = s.data;
  if (action.type === 'react') {
    if (!REACTIONS.includes(action.kind)) throw new GameError('not_allowed');
    if (ctx.now - (s.reactAt[by] ?? 0) < MS.react) return;
    s.reactAt[by] = ctx.now;
    ctx.cue('react', 0, { player: by, kind: action.kind });
    return;
  }
  if (!d || !('id' in action) || action.id !== d.item.id) throw late();
  switch (action.type) {
    case 'clue': {
      if (d.kind !== 'scale' || s.phase !== 'clue') throw late();
      if (d.giver !== by) throw new GameError('not_allowed');
      const res = checkClue(String(action.text ?? ''), d);
      if ('error' in res) throw new GameError(res.error);
      d.clue = res.clue;
      return;
    }
    case 'slide': {
      if (d.kind !== 'scale' || s.phase !== 'answer') throw late();
      if (d.giver === by) throw new GameError('not_allowed');
      const value = Number(action.value);
      if (!Number.isFinite(value)) throw new GameError('not_allowed');
      d.guesses[by] = Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
      d.locked = toggle(d.locked, by, action.done === true);
      return;
    }
    case 'pick': {
      if (d.kind !== 'who' || s.phase !== 'answer') throw late();
      if (!Number.isInteger(action.option) || !d.item.options[action.option]) throw new GameError('not_allowed');
      d.picks[by] = action.option;
      return;
    }
    case 'vote': {
      if (d.kind !== 'blitz' || s.phase !== 'answer') throw late();
      if (action.side !== 'a' && action.side !== 'b') throw new GameError('not_allowed');
      d.votes[by] = action.side;
      return;
    }
    case 'order': {
      if (d.kind !== 'rank' || s.phase !== 'answer') throw late();
      const n = d.item.items.length;
      const order = Array.isArray(action.order) ? action.order.map(Number) : [];
      if (order.length !== n || new Set(order).size !== n || order.some(i => !Number.isInteger(i) || i < 0 || i >= n)) throw new GameError('not_allowed');
      d.orders[by] = order;
      d.locked = toggle(d.locked, by, action.done === true);
      return;
    }
  }
}

export function onAction(s: BgState, by: PlayerId | 'system', action: BgAction, ctx: Ctx): BgState {
  if (by === 'system') {
    if (action.type === 'tick') return action.seq !== s.seq || s.paused ? s : advance(s, ctx);
    if (action.type === 'away' && s.offline[action.player] !== undefined && !s.away.includes(action.player)) {
      s.away.push(action.player);
      ctx.log('player', `${nameOf(s, action.player)} away`);
      return checkPlayers(checkEarly(s, ctx), ctx);
    }
    return s;
  }
  const host = () => { if (!ctx.admins.includes(by)) throw new GameError('not_admin'); };
  switch (action.type) {
    case 'host_next':
      host();
      if (s.phase === 'over') return s;
      if (active(s).length < MIN_ACTIVE) throw new GameError('bauchgefuehl.too_few_players');
      s.paused = null;
      hush(s, ctx);
      ctx.log('host', `next (${s.phase} ${s.beat})`);
      // An explanation is skipped as a whole, not card by card
      if (s.phase === 'intro') s.beat = s.beats;
      return advance(s, ctx);
    case 'host_pause':
      host();
      if (s.phase !== 'over') pause(s, ctx, 'host');
      return s;
    case 'host_resume':
      host();
      if (active(s).length < MIN_ACTIVE) throw new GameError('bauchgefuehl.too_few_players');
      resume(s, ctx);
      return s;
    case 'tick': case 'away':
      throw new GameError('not_allowed');
    default:
      if (!isPlayer(s, by)) throw new GameError('not_allowed');
      act(s, by, action, ctx);
      return action.type === 'react' ? s : checkEarly(s, ctx);
  }
}

export function start(s: BgState, ctx: Ctx): BgState {
  return enter(s, ctx, 'opening', { ms: MS.opening, after: 900, lines: [one(s, ctx, L.WELCOME)] });
}

/** Drop what a player who left had done in the running question */
function forget(s: BgState, player: PlayerId, ctx: Ctx): BgState {
  const d = s.data;
  if (!d || (s.phase !== 'clue' && s.phase !== 'answer' && s.phase !== 'announce')) return s;
  if (d.kind === 'scale') {
    if (d.giver === player && s.phase === 'clue' && s.players.length >= MIN_ACTIVE) {
      hush(s, ctx);
      return startScale(s, ctx, d);
    }
    delete d.guesses[player];
  } else if (d.kind === 'who') {
    // The question was about them: a new one about somebody else
    if (d.subject === player && s.players.length >= MIN_ACTIVE) {
      hush(s, ctx);
      return startStep(s, ctx);
    }
    delete d.picks[player];
  } else if (d.kind === 'blitz') {
    delete d.votes[player];
  } else {
    if (d.solo === player) d.solo = null;
    delete d.orders[player];
  }
  return s;
}

export function onPlayerChange(s: BgState, player: PlayerId, change: PlayerChange, ctx: Ctx): BgState {
  if (!isPlayer(s, player)) return s;
  const timer = `away:${player}`;
  if (change === 'offline') {
    s.offline[player] = ctx.now;
    ctx.schedule(timer, MS.away, { type: 'away', player });
    // Everyone waits for this one's word: not for the whole clock
    if (s.phase === 'clue' && s.data?.kind === 'scale' && s.data.giver === player && !s.paused && s.deadline !== null) {
      s.deadline = Math.min(s.deadline, Math.max(ctx.now, s.talkUntil) + MS.giverBack);
      arm(s, ctx);
    }
  } else {
    ctx.cancel(timer);
    delete s.offline[player];
    s.away = s.away.filter(id => id !== player);
    if (change === 'left') {
      s.players = s.players.filter(p => p.id !== player);
      s.awards = s.awards.filter(a => a.player !== player);
      if (s.phase !== 'over' && s.players.length >= MIN_ACTIVE && !s.paused) s = forget(s, player, ctx);
    }
  }
  return s.phase === 'over' ? s : checkPlayers(checkEarly(s, ctx), ctx);
}

export function needsAction(s: BgState, player: PlayerId): boolean {
  return !s.paused && expected(s, true).includes(player) && !doneList(s).includes(player);
}
