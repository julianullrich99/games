import { GameError, shuffle, type GameContext, type PlayerChange, type PlayerId, type SeatInfo } from '@games/shared';
import {
  MAX_LEN,
  MIN_ACTIVE,
  MS,
  POINTS,
  type BluffData,
  type BluffOption,
  type Duel,
  type DuelData,
  type HerdData,
  type HerdGroup,
  type MostLikelyData,
  type NarrationClip,
  type NarrationLine,
  type Phase,
  type Prompt,
  type RoundType,
  type SpruchAction,
  type SpruchConfig,
  type SpruchState,
} from '../shared/types';
import type { ShowAi } from './ai';
import { ROUND_INTRO, WELCOME_FALLBACK, nameList, spokenGap } from './lines';
import { cleanText, normalize, sameAnswer, tooCloseToTruth } from './text';

export type Ctx = GameContext<SpruchAction>;

const TIMER = 'phase';
/** herd: deadline for the AI grouping */
const JUDGE = 'judge';

// ── Services (set by the server; tests and a server without keys run without them) ──

export interface ShowServices {
  ai: Pick<ShowAi, 'groupHerd' | 'decoys'> | null;
  /** Turn a line into a playable clip (the AI writes comments, a TTS engine speaks) */
  narrate: ((line: NarrationLine, adult: boolean) => Promise<NarrationClip>) | null;
}

let services: ShowServices = { ai: null, narrate: null };

export function setServices(next: ShowServices): void {
  services = next;
}

// ── Setup ───────────────────────────────────────────────────────────────────

/** Prompts a show needs of each type (duel: one per player and pass) */
export function needed(config: SpruchConfig, players: number): Record<RoundType, number> {
  const out: Record<RoundType, number> = { herd: 0, duel: 0, bluff: 0, mostLikely: 0 };
  for (const r of config.rounds) out[r.type] += r.type === 'duel' ? r.prompts * players : r.prompts;
  return out;
}

/**
 * New game. `played`: prompt ids this room already had; a type whose unplayed prompts don't
 * cover the show starts over (all prompts again, with a notice for the host).
 */
export function createState(
  seats: SeatInfo[],
  config: SpruchConfig,
  all: Record<RoundType, Prompt[]>,
  played: ReadonlySet<string>,
  random: () => number,
): { state: SpruchState; recycled: RoundType[] } {
  const need = needed(config, seats.length);
  const recycled: RoundType[] = [];
  const pool = {} as Record<RoundType, Prompt[]>;
  for (const type of Object.keys(all) as RoundType[]) {
    const fresh = all[type].filter(p => !played.has(p.id));
    if (fresh.length < need[type] && fresh.length < all[type].length) recycled.push(type);
    pool[type] = shuffle(fresh.length >= need[type] ? fresh : all[type], random);
  }
  // Round types without any prompt in the chosen packs (e.g. bluff in an 18+ only show) drop out
  const rounds = config.rounds.filter(r => all[r.type].length > 0);
  const state: SpruchState = {
    config,
    players: seats.map(s => ({ id: s.id, name: s.name })),
    scores: Object.fromEntries(seats.map(s => [s.id, 0])),
    offline: {},
    away: [],
    rounds,
    round: 0,
    step: 0,
    phase: 'roundIntro',
    deadline: null,
    phaseMs: null,
    seq: 0,
    paused: null,
    pool,
    all,
    used: [],
    placeholderUsed: [],
    data: null,
    titles: {},
    stats: Object.fromEntries(seats.map(s => [s.id, { laughs: 0, fooled: 0, herd: 0 }])),
    notice: recycled.length ? 'prompts_recycled' : rounds.length < config.rounds.length ? 'rounds_dropped' : null,
    musicBy: null,
    heldLines: [],
    talkUntil: null,
  };
  return { state, recycled };
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const nameOf = (state: SpruchState, id: PlayerId) => state.players.find(p => p.id === id)?.name ?? '?';
const isPlayer = (state: SpruchState, id: string) => state.players.some(p => p.id === id);
/** Still in the game (not away for long) */
const active = (state: SpruchState) => state.players.filter(p => !state.away.includes(p.id)).map(p => p.id);
/** Connected right now */
const online = (state: SpruchState) => state.players.filter(p => state.offline[p.id] === undefined).map(p => p.id);
const multiplier = (state: SpruchState) => state.rounds[state.round]?.multiplier ?? 1;
const pts = (state: SpruchState, base: number) => Math.round(base * multiplier(state));
const scaled = (state: SpruchState, ms: number) => Math.round(ms * state.config.timerScale);
const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];
const narratorOn = (state: SpruchState) => state.config.narrator && services.narrate !== null;

// ── Moderator ───────────────────────────────────────────────────────────────

/** Which moment of the show this is: a line belongs to one (or a few) of them */
function keyOf(state: SpruchState, phase: Phase = state.phase, of?: string): string {
  const d = state.data;
  if (of !== undefined) return `${state.round}:${state.step}:${phase}:${of}`;
  let sub = '';
  if (d?.kind === 'duel' && (phase === 'vote' || phase === 'result')) sub = String(d.current);
  if (d?.kind === 'duel' && phase === 'whoWroteIt') sub = `w${d.whoIndex}`;
  if (d?.kind === 'bluff' && phase === 'reveal') sub = String(d.revealed);
  return `${state.round}:${state.step}:${phase}:${sub}`;
}

/**
 * Have the moderator say something. Speaking takes a moment (AI text, then speech), so the clip
 * comes back as a 'narrate' action and plays only if the show is still at one of `at`
 * (default: now). `hold`: it may arrive early and waits for the first of `at`.
 */
/**
 * `hold`: it may come early and waits for the first of `at`.
 * `fit`: the phase was started long enough to wait for this line; once it is there, the phase
 * lasts as long as the line (or ends right away without one).
 */
function say(state: SpruchState, ctx: Ctx, line: NarrationLine, opts: { at?: string[]; hold?: boolean; fit?: boolean } = {}): void {
  const narrate = services.narrate;
  if (!state.config.narrator || !narrate) return;
  const adult = state.config.adult;
  const at = opts.at ?? [keyOf(state)];
  const hold = opts.hold === true;
  const fit = opts.fit === true;
  ctx.run(() => narrate(line, adult), res => ({ type: 'narrate', at, hold, fit, clip: res instanceof Error ? null : res }));
}

const shortText = (text: string) => (text.length > 60 ? `${text.slice(0, 57)}…` : text);

/** Move the running phase's end (keeps the timer, the progress bar and a pause in step) */
function setDeadline(state: SpruchState, ctx: Ctx, at: number): void {
  if (state.deadline === null || state.paused) return;
  state.phaseMs = (state.phaseMs ?? 0) + (at - state.deadline);
  state.deadline = at;
  ctx.schedule(TIMER, Math.max(0, at - ctx.now), { type: 'tick', seq: state.seq });
}

/** Play a line now; the phase doesn't end while it talks */
function speak(state: SpruchState, ctx: Ctx, clip: NarrationClip, fit: boolean): void {
  if (state.paused) {
    ctx.log('moderator', `paused, skipped: ${shortText(clip.text)}`);
    return;
  }
  ctx.cue('say', 0, clip);
  ctx.log('moderator', `says: ${shortText(clip.text)}`);
  // Lines queue up on the TV: this one starts when the one before has ended
  const until = Math.max(ctx.now, state.talkUntil ?? 0) + clip.ms + 600;
  state.talkUntil = until;
  if (state.deadline === null) return;
  if (fit) setDeadline(state, ctx, until + 400);
  else if (state.deadline < until) setDeadline(state, ctx, until);
}

function onNarrate(state: SpruchState, action: Extract<SpruchAction, { type: 'narrate' }>, ctx: Ctx): SpruchState {
  const now = action.at.includes(keyOf(state));
  if (!action.clip) {
    // The line the phase waited for won't come: go on
    if (now && action.fit && state.deadline !== null) setDeadline(state, ctx, Math.min(state.deadline, ctx.now + 1000));
    return state;
  }
  if (now) {
    speak(state, ctx, action.clip, action.fit);
  } else if (action.hold) {
    state.heldLines.push({ at: action.at[0], clip: action.clip, fit: action.fit });
    ctx.log('moderator', `holds for later: ${shortText(action.clip.text)}`);
  } else {
    ctx.log('moderator', `too late: ${shortText(action.clip.text)}`);
  }
  return state;
}

function award(state: SpruchState, into: Record<PlayerId, number>, id: PlayerId, points: number): void {
  if (!points || !isPlayer(state, id)) return;
  into[id] = (into[id] ?? 0) + points;
  state.scores[id] = (state.scores[id] ?? 0) + points;
}

function setPhase(state: SpruchState, ctx: Ctx, phase: Phase, ms: number | null): SpruchState {
  state.phase = phase;
  state.seq += 1;
  state.phaseMs = ms;
  ctx.cancel(TIMER);
  if (state.paused) {
    state.paused.remaining = ms;
    state.deadline = null;
  } else {
    state.deadline = ms === null ? null : ctx.now + ms;
    if (ms !== null) ctx.schedule(TIMER, ms, { type: 'tick', seq: state.seq });
  }
  ctx.cue('phase', 0, { phase, round: state.round, step: state.step });
  const key = keyOf(state);
  for (const line of state.heldLines.filter(l => l.at === key)) speak(state, ctx, line.clip, line.fit);
  state.heldLines = state.heldLines.filter(l => l.at !== key);
  return state;
}

/** Draw the next prompt of a type; {player} becomes a connected player not in `exclude` */
function draw(state: SpruchState, type: RoundType, exclude: PlayerId[], ctx: Ctx): Prompt | null {
  if (state.pool[type].length === 0) {
    if (state.all[type].length === 0) return null;
    const unusedHere = state.all[type].filter(p => !state.used.includes(p.id));
    state.pool[type] = shuffle(unusedHere.length ? unusedHere : state.all[type], ctx.random);
    state.notice = 'prompts_recycled';
    ctx.log('prompts', `${type}: pool empty, reusing prompts`);
  }
  const prompt = { ...state.pool[type].shift()! };
  state.used.push(prompt.id);
  if (prompt.text.includes('{player}')) {
    const base = state.players.map(p => p.id).filter(id => !exclude.includes(id));
    const connected = base.filter(id => state.offline[id] === undefined && !state.away.includes(id));
    const fresh = connected.filter(id => !state.placeholderUsed.includes(id));
    const pick = fresh.length ? fresh : connected.length ? connected : base;
    const who = pick.length ? pick[Math.floor(ctx.random() * pick.length)] : null;
    if (who) state.placeholderUsed.push(who);
    prompt.text = prompt.text.replaceAll('{player}', who ? nameOf(state, who) : '…');
  }
  return prompt;
}

// ── Who has to do what ──────────────────────────────────────────────────────

/**
 * Players expected to submit in this phase. By default only connected ones (others don't hold
 * the game up); `all`: also disconnected ones, who may still come back and submit.
 */
export function expected(state: SpruchState, all = false): PlayerId[] {
  const d = state.data;
  if (!d) return [];
  const on = (all ? state.players.map(p => p.id) : online(state)).filter(id => !state.away.includes(id));
  switch (state.phase) {
    case 'input':
      if (d.kind === 'duel') return on.filter(id => d.duels.some(x => x.a === id || x.b === id));
      return d.kind === 'herd' || d.kind === 'bluff' ? on : [];
    case 'vote':
      if (d.kind === 'duel') {
        const duel = d.duels[d.current];
        return duel ? on.filter(id => id !== duel.a && id !== duel.b) : [];
      }
      return d.kind === 'bluff' || d.kind === 'mostLikely' ? on : [];
    case 'whoWroteIt': {
      if (d.kind !== 'duel') return [];
      const item = d.whoWroteIt[d.whoIndex];
      const duel = item && d.duels.find(x => x.id === item.duelId);
      return duel ? on.filter(id => id !== duel[item.side]) : [];
    }
    default:
      return [];
  }
}

/** Players who submitted in this phase */
export function doneList(state: SpruchState): PlayerId[] {
  const d = state.data;
  if (!d) return [];
  switch (state.phase) {
    case 'input':
      if (d.kind === 'herd') return Object.keys(d.answers);
      if (d.kind === 'bluff') return Object.keys(d.lies);
      if (d.kind === 'duel') {
        return state.players.map(p => p.id).filter(id => {
          const mine = d.duels.filter(x => x.a === id || x.b === id);
          return mine.length > 0 && mine.every(x => (x.a === id ? x.answers.a : x.answers.b) !== undefined);
        });
      }
      return [];
    case 'vote':
      if (d.kind === 'duel') return Object.keys(d.duels[d.current]?.votes ?? {});
      if (d.kind === 'bluff' || d.kind === 'mostLikely') return Object.keys(d.votes);
      return [];
    case 'whoWroteIt':
      return d.kind === 'duel' ? Object.keys(d.whoWroteIt[d.whoIndex]?.guesses ?? {}) : [];
    default:
      return [];
  }
}

/** Everyone connected is done: end the phase after a short grace */
function checkEarly(state: SpruchState, ctx: Ctx): SpruchState {
  if (state.paused || state.deadline === null || !['input', 'vote', 'whoWroteIt'].includes(state.phase)) return state;
  const exp = expected(state);
  const done = new Set(doneList(state));
  if (exp.length === 0 || !exp.every(id => done.has(id))) return state;
  // Not before the moderator has finished reading out
  const end = Math.max(ctx.now + MS.early, state.talkUntil ?? 0);
  if (state.deadline <= end) return state;
  state.deadline = end;
  ctx.schedule(TIMER, end - ctx.now, { type: 'tick', seq: state.seq });
  return state;
}

/** Fewer than MIN_ACTIVE players left: pause until they're back (or the host ends the game) */
function checkPlayers(state: SpruchState, ctx: Ctx): SpruchState {
  if (state.phase === 'over') return state;
  const enough = active(state).length >= MIN_ACTIVE;
  if (!enough && !state.paused) {
    pause(state, ctx, 'players');
    ctx.log('game', `paused: only ${active(state).length} active players`);
  } else if (enough && state.paused?.reason === 'players') {
    resume(state, ctx);
    ctx.log('game', 'resumed: enough players again');
  }
  return state;
}

function pause(state: SpruchState, ctx: Ctx, reason: 'host' | 'players'): void {
  if (state.paused) {
    state.paused.reason = reason === 'players' ? 'players' : state.paused.reason;
    return;
  }
  state.paused = { reason, remaining: state.deadline === null ? null : Math.max(0, state.deadline - ctx.now) };
  state.deadline = null;
  ctx.cancel(TIMER);
}

function resume(state: SpruchState, ctx: Ctx): void {
  const remaining = state.paused?.remaining ?? null;
  state.paused = null;
  if (remaining !== null) {
    state.deadline = ctx.now + remaining;
    ctx.schedule(TIMER, remaining, { type: 'tick', seq: state.seq });
  }
}

// ── Flow ────────────────────────────────────────────────────────────────────

function startRound(state: SpruchState, ctx: Ctx): SpruchState {
  if (state.round >= state.rounds.length) return finish(state, ctx);
  const r = state.rounds[state.round];
  state.step = 0;
  state.data = null;
  state.placeholderUsed = [];
  if (r.type === 'duel' && active(state).length < MIN_ACTIVE) {
    ctx.log('round', `duel skipped: ${active(state).length} active players`);
    state.round += 1;
    return startRound(state, ctx);
  }
  ctx.log('round', `${state.round + 1}/${state.rounds.length}: ${r.type} ×${r.multiplier}, ${r.prompts} ${r.type === 'duel' ? 'pass(es)' : 'prompt(s)'}`);
  const welcome = state.round === 0 && narratorOn(state);
  setPhase(state, ctx, 'roundIntro', welcome ? MS.welcome : MS.roundIntro);
  const intro = pick(ROUND_INTRO[r.type], ctx.random);
  if (welcome) {
    // One line, so the welcome can't arrive after the round's introduction
    say(state, ctx, {
      react: 'begruessung',
      facts: { spieler: state.players.map(p => p.name), runden: state.rounds.map(x => x.type) },
      fallback: pick(WELCOME_FALLBACK, ctx.random),
      then: intro,
    }, { fit: true });
  } else {
    say(state, ctx, { text: intro });
  }
  return state;
}

function startStep(state: SpruchState, ctx: Ctx): SpruchState {
  state.heldLines = [];
  const type = state.rounds[state.round].type;
  if (type === 'duel') return startDuelPass(state, ctx);
  const prompt = draw(state, type, [], ctx);
  if (!prompt) return nextStep(state, ctx);
  ctx.log('prompt', `${type} ${state.step + 1}: ${prompt.text}`);
  const reading = { at: [keyOf(state, 'intro'), keyOf(state, type === 'mostLikely' ? 'vote' : 'input')] };
  if (type === 'herd') {
    state.data = { kind: 'herd', prompt, answers: {}, hidden: [], groups: [], points: {}, oddOneOut: null, judging: false };
    setPhase(state, ctx, 'intro', MS.herd.intro);
    say(state, ctx, { text: prompt.text }, reading);
    return state;
  }
  if (type === 'bluff') {
    state.data = { kind: 'bluff', prompt, lies: {}, options: [], votes: {}, laughs: {}, order: [], revealed: 0, points: {}, aiDecoys: [] };
    setPhase(state, ctx, 'intro', MS.bluff.intro);
    say(state, ctx, { text: spokenGap(prompt.text) }, reading);
    const ai = services.ai;
    if (ai && prompt.truth) {
      // Stand-ins for lies nobody writes; asked now so they are there when voting starts
      const { id, text, truth } = prompt;
      ctx.run(() => ai.decoys(text, truth, prompt.decoys ?? [], 3), res => ({ type: 'ai_decoys', promptId: id, decoys: res instanceof Error ? [] : res }));
    }
    return state;
  }
  state.data = { kind: 'mostLikely', prompt, votes: {}, leaders: [], points: {} };
  setPhase(state, ctx, 'intro', MS.mostLikely.intro);
  say(state, ctx, { text: `Wer würde am ehesten ${prompt.text}?` }, reading);
  return state;
}

function nextStep(state: SpruchState, ctx: Ctx): SpruchState {
  state.step += 1;
  if (state.step < state.rounds[state.round].prompts) return startStep(state, ctx);
  state.round += 1;
  return startRound(state, ctx);
}

function finish(state: SpruchState, ctx: Ctx): SpruchState {
  state.data = null;
  setPhase(state, ctx, 'over', null);
  ctx.cue('over');
  const ranking = [...state.players].sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0));
  ctx.log('game', `over: ${ranking.map(p => `${p.name}=${state.scores[p.id] ?? 0}`).join(' ')}`);
  const winner = ranking[0];
  if (winner) {
    say(state, ctx, {
      react: 'finale',
      facts: { rangliste: ranking.map(p => ({ name: p.name, punkte: state.scores[p.id] ?? 0, titel: state.titles[p.id] ?? [] })) },
      fallback: `${winner.name} gewinnt Spruchreif. Herzlichen Glückwunsch. Ich gehe jetzt nach Hause.`,
    });
  }
  return state;
}

/** The running phase is over (timer, everyone done, or the host pressed "next") */
function advance(state: SpruchState, ctx: Ctx): SpruchState {
  if (state.phase === 'over') return state;
  if (state.phase === 'roundIntro') return startStep(state, ctx);
  const d = state.data;
  if (!d) return nextStep(state, ctx);
  switch (d.kind) {
    case 'herd': return advanceHerd(state, d, ctx);
    case 'duel': return advanceDuel(state, d, ctx);
    case 'bluff': return advanceBluff(state, d, ctx);
    case 'mostLikely': return advanceMostLikely(state, d, ctx);
  }
}

// ── herd ────────────────────────────────────────────────────────────────────

export function groupAnswers(answers: Array<[PlayerId, string]>): HerdGroup[] {
  const groups: HerdGroup[] = [];
  const texts = new Map(answers);
  for (const [id, text] of answers) {
    if (!normalize(text)) continue;
    const group = groups.find(g => g.members.some(m => sameAnswer(texts.get(m)!, text)));
    if (group) group.members.push(id);
    else groups.push({ id: `g${groups.length}`, label: text, members: [id] });
  }
  return groups;
}

/** Points for the herd: biggest group +100 (tie: +50 each), all different: nobody */
export function scoreHerd(groups: HerdGroup[], oddOneOut: boolean): { points: Record<PlayerId, number>; majority: PlayerId[]; odd: PlayerId | null } {
  const points: Record<PlayerId, number> = {};
  const max = Math.max(0, ...groups.map(g => g.members.length));
  if (max <= 1) return { points, majority: [], odd: null };
  const leaders = groups.filter(g => g.members.length === max);
  const each = leaders.length === 1 ? POINTS.herdMajority : POINTS.herdTie;
  const majority = leaders.flatMap(g => g.members);
  for (const id of majority) points[id] = each;
  let odd: PlayerId | null = null;
  const singles = groups.filter(g => g.members.length === 1);
  if (oddOneOut && singles.length === 1) {
    odd = singles[0].members[0];
    points[odd] = POINTS.herdOddOneOut;
  }
  return { points, majority, odd };
}

function advanceHerd(state: SpruchState, d: HerdData, ctx: Ctx): SpruchState {
  switch (state.phase) {
    case 'intro':
      return setPhase(state, ctx, 'input', scaled(state, MS.herd.input));
    case 'input': {
      const order = state.players.map(p => p.id).filter(id => d.answers[id] !== undefined && !d.hidden.includes(id));
      d.groups = groupAnswers(order.map(id => [id, d.answers[id]]));
      ctx.log('herd', d.groups.map(g => `${g.label}×${g.members.length}`).join(', ') || 'no answers');
      const ai = services.ai;
      if (ai && d.groups.length >= 2) {
        // The jury (AI) decides which answers mean the same; the plain grouping counts if it takes too long
        d.judging = true;
        setPhase(state, ctx, 'reveal', null);
        const promptId = d.prompt.id;
        const question = d.prompt.text;
        const groups = d.groups.map(g => ({ id: g.id, answer: g.label }));
        ctx.schedule(JUDGE, MS.judging, { type: 'ai_herd', promptId, merges: null });
        ctx.run(() => ai.groupHerd(question, groups), res => ({ type: 'ai_herd', promptId, merges: res instanceof Error ? null : res }));
        return state;
      }
      setPhase(state, ctx, 'reveal', null);
      return revealHerd(state, d, ctx);
    }
    case 'reveal': {
      if (d.judging) return revealHerd(state, d, ctx);
      const res = scoreHerd(d.groups, state.config.herdOddOneOut);
      for (const [id, base] of Object.entries(res.points)) award(state, d.points, id, pts(state, base));
      for (const id of res.majority) if (state.stats[id]) state.stats[id].herd += 1;
      d.oddOneOut = res.odd;
      return setPhase(state, ctx, 'result', MS.herd.result);
    }
    default:
      return nextStep(state, ctx);
  }
}

/** Show the herd's groups (after the jury, if there was one) and comment on them */
function revealHerd(state: SpruchState, d: HerdData, ctx: Ctx): SpruchState {
  d.judging = false;
  ctx.cancel(JUDGE);
  ctx.cue('reveal');
  const groups = [...d.groups].sort((x, y) => y.members.length - x.members.length);
  if (groups.length) {
    say(state, ctx, {
      react: 'herde_aufgedeckt',
      facts: {
        frage: d.prompt.text,
        gruppen: groups.map(g => ({ antwort: g.label, spieler: g.members.map(id => nameOf(state, id)) })),
      },
      fallback: groups[0].members.length > 1
        ? `Die meisten sagen: ${groups[0].label}. Originell ist was anderes.`
        : 'Jeder hat was anderes geschrieben. Eine Herde ist das nicht, das ist ein Sauhaufen.',
    }, { at: [keyOf(state), keyOf(state, 'result')] });
  }
  return state;
}

/** The jury's verdict: merge what means the same into the biggest of those groups */
function onAiHerd(state: SpruchState, action: Extract<SpruchAction, { type: 'ai_herd' }>, ctx: Ctx): SpruchState {
  const d = state.data;
  if (d?.kind !== 'herd' || d.prompt.id !== action.promptId || !d.judging) return state;
  for (const set of action.merges ?? []) {
    const groups = set.map(id => d.groups.find(g => g.id === id)).filter((g): g is HerdGroup => !!g);
    if (groups.length < 2) continue;
    // Into the biggest; on a tie the answer given first keeps its name
    groups.sort((x, y) => y.members.length - x.members.length || d.groups.indexOf(x) - d.groups.indexOf(y));
    const [target, ...rest] = groups;
    for (const g of rest) target.members.push(...g.members);
    d.groups = d.groups.filter(g => !rest.includes(g));
  }
  if (action.merges?.length) ctx.log('herd', `jury: ${d.groups.map(g => `${g.label}×${g.members.length}`).join(', ')}`);
  else if (!action.merges) ctx.log('herd', 'jury: no verdict, plain grouping');
  return revealHerd(state, d, ctx);
}

// ── duel ────────────────────────────────────────────────────────────────────

function startDuelPass(state: SpruchState, ctx: Ctx): SpruchState {
  const players = shuffle(active(state), ctx.random);
  if (players.length < MIN_ACTIVE) {
    state.round += 1;
    return startRound(state, ctx);
  }
  const duels: Duel[] = [];
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    const b = players[(i + 1) % players.length];
    const prompt = draw(state, 'duel', [a, b], ctx);
    if (!prompt) break;
    duels.push({ id: `d${state.step}-${i}`, prompt, a, b, answers: {}, hidden: {}, votes: {}, outcome: null, points: { a: 0, b: 0 }, sweep: null });
  }
  ctx.log('duel', `pass ${state.step + 1}: ${duels.map(x => `${nameOf(state, x.a)} vs ${nameOf(state, x.b)}`).join(', ')}`);
  state.data = { kind: 'duel', pass: state.step, duels, current: 0, whoWroteIt: [], whoIndex: 0, passPoints: {} };
  return setPhase(state, ctx, 'intro', MS.duel.intro);
}

/** Points of a voted duel */
export function scoreDuel(votesA: number, votesB: number): { a: number; b: number; sweep: 'a' | 'b' | null } {
  const total = votesA + votesB;
  if (total === 0) return { a: 0, b: 0, sweep: null };
  const a = Math.round((POINTS.duel * votesA) / total);
  const b = Math.round((POINTS.duel * votesB) / total);
  const sweep = total >= 2 && votesA === total ? 'a' : total >= 2 && votesB === total ? 'b' : null;
  return { a, b, sweep };
}

/** Show duel `from` or the next one that isn't skipped; then the bonus / the authors */
function duelStep(state: SpruchState, d: DuelData, from: number, ctx: Ctx): SpruchState {
  let i = from;
  while (i < d.duels.length && d.duels[i].outcome === 'skipped') i++;
  d.current = i;
  if (i >= d.duels.length) return afterDuels(state, d, ctx);
  const duel = d.duels[i];
  if (duel.outcome === 'auto') return setPhase(state, ctx, 'result', MS.duel.result);
  return setPhase(state, ctx, 'vote', scaled(state, MS.duel.vote));
}

function afterDuels(state: SpruchState, d: DuelData, ctx: Ctx): SpruchState {
  if (state.config.duelWhoWroteIt) {
    const answers = d.duels
      .flatMap(duel => (['a', 'b'] as const).map(side => ({
        duel,
        side,
        votes: Object.values(duel.votes).filter(v => v === side).length,
      })))
      .filter(x => x.duel.answers[x.side] !== undefined && !x.duel.hidden[x.side] && x.duel.outcome !== 'skipped');
    answers.sort((x, y) => y.votes - x.votes);
    d.whoWroteIt = answers.slice(0, 3).map(x => ({ duelId: x.duel.id, side: x.side, guesses: {} }));
    d.whoIndex = 0;
    if (d.whoWroteIt.length) {
      setPhase(state, ctx, 'whoWroteIt', scaled(state, MS.duel.whoWroteIt));
      sayWhoWroteIt(state, d, ctx);
      return state;
    }
  }
  return setPhase(state, ctx, 'authors', MS.duel.authors);
}

function sayWhoWroteIt(state: SpruchState, d: DuelData, ctx: Ctx): void {
  const item = d.whoWroteIt[d.whoIndex];
  const duel = d.duels.find(x => x.id === item?.duelId);
  const answer = duel?.answers[item.side];
  if (answer) say(state, ctx, { text: `Wer hat das geschrieben? ${answer}` });
}

function advanceDuel(state: SpruchState, d: DuelData, ctx: Ctx): SpruchState {
  switch (state.phase) {
    case 'intro':
      return setPhase(state, ctx, 'input', scaled(state, MS.duel.input));
    case 'input':
      for (const duel of d.duels) {
        const hasA = duel.answers.a !== undefined;
        const hasB = duel.answers.b !== undefined;
        if (!hasA && !hasB) duel.outcome = 'skipped';
        else if (!hasA || !hasB) {
          // One answer missing: the other wins outright, no vote, no sweep bonus
          duel.outcome = 'auto';
          const side = hasA ? 'a' : 'b';
          const p = duel.hidden[side] ? 0 : pts(state, POINTS.duel);
          duel.points[side] = p;
          award(state, d.passPoints, duel[side], p);
        }
      }
      // All readings asked for now, each waits for its duel
      d.duels.forEach((duel, i) => {
        if (duel.outcome !== null) return;
        say(state, ctx, { text: `${spokenGap(duel.prompt.text)} ... ${duel.answers.a} ... oder ... ${duel.answers.b}` }, { at: [keyOf(state, 'vote', String(i))], hold: true });
      });
      return duelStep(state, d, 0, ctx);
    case 'vote': {
      const duel = d.duels[d.current];
      const votes = Object.values(duel.votes);
      const res = scoreDuel(votes.filter(v => v === 'a').length, votes.filter(v => v === 'b').length);
      duel.outcome = 'vote';
      duel.sweep = res.sweep;
      for (const side of ['a', 'b'] as const) {
        const p = duel.hidden[side] ? 0 : pts(state, res[side]) + (res.sweep === side ? pts(state, POINTS.duelSweep) : 0);
        duel.points[side] = p;
        award(state, d.passPoints, duel[side], p);
      }
      ctx.log('duel', `${duel.id}: ${duel.points.a}/${duel.points.b}${res.sweep ? ' sweep' : ''}`);
      ctx.cue('result');
      setPhase(state, ctx, 'result', narratorOn(state) ? MS.duelTalk : MS.duel.result);
      const count = (side: 'a' | 'b') => votes.filter(v => v === side).length;
      // With "who wrote it" coming up, the authors stay a secret
      const secret = state.config.duelWhoWroteIt;
      const side = (s: 'a' | 'b') => ({
        antwort: duel.hidden[s] ? null : duel.answers[s] ?? null,
        stimmen: count(s),
        ...(secret ? {} : { spieler: nameOf(state, duel[s]) }),
      });
      say(state, ctx, {
        react: 'duell_ergebnis',
        facts: {
          aufgabe: duel.prompt.text,
          a: side('a'),
          b: side('b'),
          ...(res.sweep ? { alle_stimmen_fuer: res.sweep } : {}),
          ...(secret ? { hinweis: 'Wer was geschrieben hat, ist noch geheim: nenn keine Namen.' } : {}),
        },
        fallback: null,
      }, { fit: true });
      return state;
    }
    case 'result':
      return duelStep(state, d, d.current + 1, ctx);
    case 'whoWroteIt': {
      const item = d.whoWroteIt[d.whoIndex];
      const duel = d.duels.find(x => x.id === item.duelId)!;
      const author = duel[item.side];
      for (const [guesser, guess] of Object.entries(item.guesses)) {
        if (guess === author) award(state, d.passPoints, guesser, pts(state, POINTS.whoWroteIt));
      }
      d.whoIndex += 1;
      if (d.whoIndex < d.whoWroteIt.length) {
        setPhase(state, ctx, 'whoWroteIt', scaled(state, MS.duel.whoWroteIt));
        sayWhoWroteIt(state, d, ctx);
        return state;
      }
      ctx.cue('reveal');
      return setPhase(state, ctx, 'authors', MS.duel.authors);
    }
    default:
      return nextStep(state, ctx);
  }
}

// ── bluff ───────────────────────────────────────────────────────────────────

/** Lies (same lie = one option for both), decoys for missing lies, and the truth, shuffled */
export function buildOptions(state: SpruchState, d: BluffData, random: () => number): BluffOption[] {
  const options: Array<Omit<BluffOption, 'id'>> = [];
  const known = (text: string) => options.some(o => normalize(o.text) === normalize(text));
  for (const p of state.players) {
    const lie = d.lies[p.id];
    if (lie === undefined) continue;
    const same = options.find(o => !o.truth && normalize(o.text) === normalize(lie));
    if (same) same.authors.push(p.id);
    else options.push({ text: lie, authors: [p.id], truth: false, decoy: false, hidden: false });
  }
  const truth = d.prompt.truth ?? '';
  const missing = active(state).filter(id => d.lies[id] === undefined).length;
  const usable = (x: string) => !known(x) && normalize(x) !== normalize(truth);
  // Decoys from the pack first, then the AI's stand-ins
  const decoys = [
    ...shuffle((d.prompt.decoys ?? []).filter(usable), random),
    ...d.aiDecoys.filter(usable),
  ].filter((x, i, all) => all.findIndex(y => normalize(y) === normalize(x)) === i);
  // Each missing lie gets a decoy; never fewer than 3 options when decoys allow
  const want = Math.max(missing, 2 - options.length);
  for (const text of decoys.slice(0, Math.max(0, want))) options.push({ text, authors: [], truth: false, decoy: true, hidden: false });
  options.push({ text: truth, authors: [], truth: true, decoy: false, hidden: false });
  return shuffle(options, random).map((o, i) => ({ ...o, id: `o${i}` }));
}

function advanceBluff(state: SpruchState, d: BluffData, ctx: Ctx): SpruchState {
  const step = state.config.screenMode === 'phones' ? MS.bluff.revealStep : null;
  switch (state.phase) {
    case 'intro':
      return setPhase(state, ctx, 'input', scaled(state, MS.bluff.input));
    case 'input':
      d.options = buildOptions(state, d, ctx.random);
      return setPhase(state, ctx, 'vote', scaled(state, MS.bluff.vote));
    case 'vote': {
      const voters = (id: string) => Object.values(d.votes).filter(v => v === id).length;
      const lies = d.options.filter(o => !o.truth).sort((x, y) => voters(x.id) - voters(y.id));
      d.order = [...lies.map(o => o.id), d.options.find(o => o.truth)!.id];
      d.revealed = 1;
      ctx.cue('reveal');
      setPhase(state, ctx, 'reveal', step);
      sayRevealed(state, d, ctx);
      return state;
    }
    case 'reveal':
      if (d.revealed < d.order.length) {
        d.revealed += 1;
        if (d.revealed === d.order.length) ctx.cue('truth');
        setPhase(state, ctx, 'reveal', step);
        sayRevealed(state, d, ctx);
        if (d.revealed === d.order.length) sayBluffResult(state, d, ctx);
        return state;
      }
      scoreBluff(state, d);
      return setPhase(state, ctx, 'result', MS.bluff.result);
    default:
      return nextStep(state, ctx);
  }
}

/** The option just uncovered, read out: who fell for it, and whose lie it was */
function sayRevealed(state: SpruchState, d: BluffData, ctx: Ctx): void {
  const o = d.options.find(x => x.id === d.order[d.revealed - 1]);
  if (!o || o.hidden) return;
  const fooled = Object.entries(d.votes).filter(([, v]) => v === o.id).map(([id]) => nameOf(state, id));
  const who = fooled.length ? `${nameList(fooled)} ${fooled.length === 1 ? 'hat' : 'haben'} darauf getippt.` : 'Darauf ist niemand reingefallen.';
  let text: string;
  if (o.truth) {
    text = `Und die Wahrheit ist: ${o.text}! ${fooled.length ? `${nameList(fooled)} ${fooled.length === 1 ? 'wusste' : 'wussten'} es.` : 'Und keiner wusste es.'}`;
  } else if (o.decoy) {
    text = `${o.text}. ${who} Das war von uns, Pech gehabt.`;
  } else {
    text = `${o.text}. ${who} Gelogen hat: ${nameList(o.authors.map(id => nameOf(state, id)))}.`;
  }
  say(state, ctx, { text });
}

/** Asked while the truth is shown, played when the scores come in */
function sayBluffResult(state: SpruchState, d: BluffData, ctx: Ctx): void {
  const byId = new Map(d.options.map(o => [o.id, o]));
  const truth = d.options.find(o => o.truth);
  say(state, ctx, {
    react: 'bluff_ergebnis',
    facts: {
      satz: d.prompt.text,
      wahrheit: truth?.text,
      tipps: Object.entries(d.votes).map(([id, v]) => {
        const o = byId.get(v);
        return { spieler: nameOf(state, id), tipp: o?.text, richtig: !!o?.truth, gelogen_von: o?.authors.map(a => nameOf(state, a)) ?? [] };
      }),
    },
    fallback: null,
  }, { at: [keyOf(state, 'result')], hold: true });
}

function scoreBluff(state: SpruchState, d: BluffData): void {
  const byId = new Map(d.options.map(o => [o.id, o]));
  for (const [voter, optionId] of Object.entries(d.votes)) {
    const o = byId.get(optionId);
    if (!o) continue;
    if (o.truth) {
      award(state, d.points, voter, pts(state, POINTS.bluffTruth));
    } else if (!o.hidden) {
      for (const author of o.authors) {
        award(state, d.points, author, pts(state, POINTS.bluffFooled));
        if (state.stats[author]) state.stats[author].fooled += 1;
      }
    }
  }
  const laughs = new Map<string, number>();
  for (const list of Object.values(d.laughs)) for (const id of list) laughs.set(id, (laughs.get(id) ?? 0) + 1);
  for (const o of d.options) {
    const n = laughs.get(o.id) ?? 0;
    if (!n || o.truth || o.hidden) continue;
    for (const author of o.authors) {
      award(state, d.points, author, pts(state, Math.min(POINTS.laughMax, n * POINTS.laugh)));
      if (state.stats[author]) state.stats[author].laughs += n;
    }
  }
}

// ── mostLikely ──────────────────────────────────────────────────────────────

export function scoreMostLikely(votes: Record<PlayerId, PlayerId>): { leaders: PlayerId[]; points: Record<PlayerId, number> } {
  const counts = new Map<PlayerId, number>();
  for (const target of Object.values(votes)) counts.set(target, (counts.get(target) ?? 0) + 1);
  const max = Math.max(0, ...counts.values());
  if (max === 0) return { leaders: [], points: {} };
  const leaders = [...counts.entries()].filter(([, n]) => n === max).map(([id]) => id);
  const each = leaders.length === 1 ? POINTS.mostLikely : POINTS.mostLikelyTie;
  const points: Record<PlayerId, number> = {};
  for (const [voter, target] of Object.entries(votes)) if (leaders.includes(target)) points[voter] = each;
  return { leaders, points };
}

function advanceMostLikely(state: SpruchState, d: MostLikelyData, ctx: Ctx): SpruchState {
  switch (state.phase) {
    case 'intro':
      return setPhase(state, ctx, 'vote', scaled(state, MS.mostLikely.vote));
    case 'vote': {
      const res = scoreMostLikely(d.votes);
      d.leaders = res.leaders.filter(id => isPlayer(state, id));
      for (const [id, base] of Object.entries(res.points)) d.points[id] = base;
      ctx.cue('reveal');
      setPhase(state, ctx, 'reveal', MS.mostLikely.reveal);
      const votes = state.players
        .map(p => ({ name: p.name, stimmen: Object.values(d.votes).filter(v => v === p.id).length }))
        .filter(x => x.stimmen > 0);
      if (votes.length) {
        say(state, ctx, {
          react: 'am_ehesten_ergebnis',
          facts: { frage: `Wer würde am ehesten ${d.prompt.text}?`, stimmen: votes },
          fallback: d.leaders.length === 1 ? `${nameOf(state, d.leaders[0])}. Überrascht das irgendwen? Mich nicht.` : null,
        }, { at: [keyOf(state), keyOf(state, 'result')] });
      }
      return state;
    }
    case 'reveal': {
      const raw = d.points;
      d.points = {};
      for (const [id, base] of Object.entries(raw)) award(state, d.points, id, pts(state, base));
      // A title only means something when at least two people agreed (not when every vote went elsewhere)
      const top = d.leaders.length ? Object.values(d.votes).filter(v => v === d.leaders[0]).length : 0;
      if (top >= 2) for (const id of d.leaders) (state.titles[id] ??= []).push(d.prompt.text);
      ctx.log('mostLikely', `${d.prompt.text}: ${d.leaders.map(id => nameOf(state, id)).join(', ') || '–'}`);
      return setPhase(state, ctx, 'result', MS.mostLikely.result);
    }
    default:
      return nextStep(state, ctx);
  }
}

// ── Actions ─────────────────────────────────────────────────────────────────

function submitAnswer(state: SpruchState, by: PlayerId, promptId: string, raw: string): void {
  const d = state.data;
  if (state.phase !== 'input' || !d) throw new GameError('spruchreif.too_late');
  if (d.kind === 'herd' || d.kind === 'bluff') {
    if (d.prompt.id !== promptId) throw new GameError('spruchreif.too_late');
    const text = cleanText(raw, MAX_LEN[d.kind]);
    if (!normalize(text)) throw new GameError('spruchreif.empty');
    if (d.kind === 'herd') {
      d.answers[by] = text;
    } else {
      if (tooCloseToTruth(text, [d.prompt.truth ?? '', ...(d.prompt.accept ?? [])])) throw new GameError('spruchreif.too_close');
      d.lies[by] = text;
    }
    return;
  }
  if (d.kind === 'duel') {
    const duel = d.duels.find(x => x.id === promptId && (x.a === by || x.b === by));
    if (!duel) throw new GameError('not_allowed');
    const text = cleanText(raw, MAX_LEN.duel);
    if (!normalize(text)) throw new GameError('spruchreif.empty');
    duel.answers[duel.a === by ? 'a' : 'b'] = text;
    return;
  }
  throw new GameError('not_allowed');
}

function submitVote(state: SpruchState, by: PlayerId, promptId: string, optionId: string): void {
  const d = state.data;
  if (!d) throw new GameError('spruchreif.too_late');
  if (state.phase === 'vote' && d.kind === 'duel') {
    const duel = d.duels[d.current];
    if (!duel || duel.id !== promptId) throw new GameError('spruchreif.too_late');
    if (by === duel.a || by === duel.b) throw new GameError('spruchreif.own_answer');
    if (optionId !== 'a' && optionId !== 'b') throw new GameError('not_allowed');
    duel.votes[by] = optionId;
    return;
  }
  if (state.phase === 'whoWroteIt' && d.kind === 'duel') {
    const item = d.whoWroteIt[d.whoIndex];
    if (!item || `${item.duelId}:${item.side}` !== promptId) throw new GameError('spruchreif.too_late');
    const duel = d.duels.find(x => x.id === item.duelId)!;
    if (duel[item.side] === by) throw new GameError('spruchreif.own_answer');
    if (!isPlayer(state, optionId)) throw new GameError('not_allowed');
    item.guesses[by] = optionId;
    return;
  }
  if (state.phase === 'vote' && d.kind === 'bluff') {
    if (d.prompt.id !== promptId) throw new GameError('spruchreif.too_late');
    const option = d.options.find(o => o.id === optionId);
    if (!option) throw new GameError('not_allowed');
    if (option.authors.includes(by)) throw new GameError('spruchreif.own_answer');
    d.votes[by] = optionId;
    return;
  }
  if (state.phase === 'vote' && d.kind === 'mostLikely') {
    if (d.prompt.id !== promptId) throw new GameError('spruchreif.too_late');
    if (!isPlayer(state, optionId)) throw new GameError('not_allowed');
    d.votes[by] = optionId;
    return;
  }
  throw new GameError('spruchreif.too_late');
}

function toggleLaugh(state: SpruchState, by: PlayerId, promptId: string, optionId: string): void {
  const d = state.data;
  if (!d || d.kind !== 'bluff' || d.prompt.id !== promptId || (state.phase !== 'vote' && state.phase !== 'reveal')) {
    throw new GameError('spruchreif.too_late');
  }
  const option = d.options.find(o => o.id === optionId);
  if (!option) throw new GameError('not_allowed');
  if (option.authors.includes(by)) throw new GameError('spruchreif.own_answer');
  const list = (d.laughs[by] ??= []);
  d.laughs[by] = list.includes(optionId) ? list.filter(id => id !== optionId) : [...list, optionId];
}

function mergeGroups(state: SpruchState, promptId: string, groupIds: string[]): void {
  const d = state.data;
  if (!d || d.kind !== 'herd' || d.prompt.id !== promptId || state.phase !== 'reveal') throw new GameError('spruchreif.too_late');
  const groups = groupIds.map(id => d.groups.find(g => g.id === id)).filter((g): g is HerdGroup => !!g);
  if (groups.length < 2) throw new GameError('not_allowed');
  const [target, ...rest] = groups;
  for (const g of rest) target.members.push(...g.members);
  d.groups = d.groups.filter(g => !rest.includes(g));
}

function hideAnswer(state: SpruchState, promptId: string, answerId: string, ctx: Ctx): void {
  const d = state.data;
  if (!d) throw new GameError('spruchreif.too_late');
  if (d.kind === 'herd' && d.prompt.id === promptId) {
    // A whole group (the host doesn't know who wrote what) or one player's answer
    const group = d.groups.find(g => g.id === answerId);
    const ids = group ? [...group.members] : d.answers[answerId] !== undefined ? [answerId] : [];
    if (!ids.length) throw new GameError('not_allowed');
    for (const id of ids) {
      if (d.hidden.includes(id)) continue;
      d.hidden.push(id);
      if (d.points[id]) {
        state.scores[id] -= d.points[id];
        d.points[id] = 0;
      }
    }
    for (const g of d.groups) g.members = g.members.filter(id => !ids.includes(id));
    d.groups = d.groups.filter(g => g.members.length > 0);
  } else if (d.kind === 'bluff' && d.prompt.id === promptId) {
    const option = d.options.find(o => o.id === answerId && !o.truth);
    if (option) option.hidden = true;
  } else if (d.kind === 'duel') {
    const [duelId, side] = answerId.split(':') as [string, 'a' | 'b'];
    const duel = d.duels.find(x => x.id === duelId);
    if (!duel || (side !== 'a' && side !== 'b') || duel.answers[side] === undefined) throw new GameError('not_allowed');
    duel.hidden[side] = true;
    // Already scored: take the points back
    if (duel.points[side]) {
      const author = duel[side];
      state.scores[author] -= duel.points[side];
      d.passPoints[author] = (d.passPoints[author] ?? 0) - duel.points[side];
      duel.points[side] = 0;
    }
  } else {
    throw new GameError('not_allowed');
  }
  ctx.log('host', `hid answer ${answerId}`);
}

export function onAction(state: SpruchState, by: PlayerId | 'system', action: SpruchAction, ctx: Ctx): SpruchState {
  if (by === 'system') {
    if (action.type === 'tick') {
      if (action.seq !== state.seq || state.paused) return state;
      return advance(state, ctx);
    }
    if (action.type === 'away') {
      if (state.offline[action.player] !== undefined && !state.away.includes(action.player)) {
        state.away.push(action.player);
        ctx.log('player', `${nameOf(state, action.player)} away (inactive)`);
      }
      return checkPlayers(checkEarly(state, ctx), ctx);
    }
    if (action.type === 'ai_herd') return onAiHerd(state, action, ctx);
    if (action.type === 'ai_decoys') {
      const d = state.data;
      if (d?.kind === 'bluff' && d.prompt.id === action.promptId && !d.options.length) {
        const truth = d.prompt.truth ?? '';
        d.aiDecoys = action.decoys.map(x => cleanText(x, MAX_LEN.bluff)).filter(x => normalize(x) && !tooCloseToTruth(x, [truth, ...(d.prompt.accept ?? [])]));
        ctx.log('bluff', `${d.aiDecoys.length} stand-in lie(s) from the AI`);
      }
      return state;
    }
    if (action.type === 'narrate') return onNarrate(state, action, ctx);
    return state;
  }
  if (state.phase === 'over') throw new GameError('spruchreif.too_late');
  const host = ctx.admins.includes(by);
  const hostOnly = () => { if (!host) throw new GameError('not_admin'); };
  switch (action.type) {
    case 'submit_answer':
      if (!isPlayer(state, by)) throw new GameError('not_allowed');
      submitAnswer(state, by, String(action.promptId), String(action.text ?? ''));
      return checkEarly(state, ctx);
    case 'submit_vote':
      if (!isPlayer(state, by)) throw new GameError('not_allowed');
      submitVote(state, by, String(action.promptId), String(action.optionId));
      return checkEarly(state, ctx);
    case 'toggle_laugh':
      if (!isPlayer(state, by)) throw new GameError('not_allowed');
      toggleLaugh(state, by, String(action.promptId), String(action.optionId));
      return state;
    case 'host_next':
      hostOnly();
      ctx.log('host', `next (${state.phase})`);
      return advance(state, ctx);
    case 'host_extend': {
      hostOnly();
      const ms = Math.max(5, Math.min(120, Number(action.seconds) || 30)) * 1000;
      if (state.paused) {
        if (state.paused.remaining !== null) state.paused.remaining += ms;
      } else if (state.deadline !== null) {
        state.deadline += ms;
        ctx.schedule(TIMER, state.deadline - ctx.now, { type: 'tick', seq: state.seq });
      } else {
        return state;
      }
      state.phaseMs = (state.phaseMs ?? 0) + ms;
      return state;
    }
    case 'host_pause':
      hostOnly();
      pause(state, ctx, 'host');
      return state;
    case 'host_resume':
      hostOnly();
      if (!state.paused) return state;
      if (active(state).length < MIN_ACTIVE) throw new GameError('spruchreif.too_few_players');
      resume(state, ctx);
      return state;
    case 'host_merge_groups':
      hostOnly();
      mergeGroups(state, String(action.promptId), Array.isArray(action.groupIds) ? action.groupIds.map(String) : []);
      return state;
    case 'host_music':
      hostOnly();
      if (!isPlayer(state, String(action.player))) throw new GameError('not_allowed');
      state.musicBy = String(action.player);
      return state;
    case 'host_hide_answer':
      hostOnly();
      hideAnswer(state, String(action.promptId), String(action.answerId), ctx);
      return state;
    default:
      throw new GameError('not_allowed');
  }
}

export function start(state: SpruchState, ctx: Ctx): SpruchState {
  state.musicBy = ctx.admins.find(id => isPlayer(state, id)) ?? state.players[0]?.id ?? null;
  return startRound(state, ctx);
}

export function onPlayerChange(state: SpruchState, player: PlayerId, change: PlayerChange, ctx: Ctx): SpruchState {
  if (!isPlayer(state, player)) return state;
  if (change === 'offline') {
    state.offline[player] = ctx.now;
    ctx.schedule(`away:${player}`, MS.away, { type: 'away', player });
  } else if (change === 'online') {
    delete state.offline[player];
    state.away = state.away.filter(id => id !== player);
    ctx.cancel(`away:${player}`);
  } else {
    state.players = state.players.filter(p => p.id !== player);
    if (state.musicBy === player) state.musicBy = ctx.admins.find(id => isPlayer(state, id)) ?? state.players[0]?.id ?? null;
    delete state.offline[player];
    state.away = state.away.filter(id => id !== player);
    ctx.cancel(`away:${player}`);
  }
  if (state.phase === 'over') return state;
  return checkPlayers(checkEarly(state, ctx), ctx);
}

export function needsAction(state: SpruchState, player: PlayerId): boolean {
  if (state.paused || state.phase === 'over') return false;
  return expected(state, true).includes(player) && !doneList(state).includes(player);
}
