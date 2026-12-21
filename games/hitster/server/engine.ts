import { GameError, type GameContext, type GameResult, type PlayerChange, type PlayerId, type SeatInfo, type TeamInfo } from '@games/shared';
import {
  CHALLENGE_MS,
  COOP,
  LOG_MAX,
  MAX_MISSED,
  MAX_TOKENS,
  OFFLINE_WAIT_MS,
  PLAY_DELAY_MS,
  REVEAL_MS,
  STARTING_TOKENS,
  type Card,
  type Entity,
  type EntityStats,
  type HitsterAction,
  type HitsterConfig,
  type HitsterState,
  type LogEvent,
  type Turn,
} from '../shared/types';
import { artistMatches, titleMatches } from './naming';

/*
 * Hitster rules on plain JSON state. Turn flow:
 *   startTurn → place (or timeout / skip / buy) → challenge window → flip → REVEAL_MS → next turn
 * Timers go through ctx.schedule (they survive restarts); the preview URL and the original year
 * come back from ctx.run as 'audio' / 'year' actions tagged with the turn's seq.
 */

export type Ctx = GameContext<HitsterAction>;

/** Async helpers the rules need from the server (Spotify embed, MusicBrainz) */
export interface Services {
  streamUrl(card: Card): Promise<string | null>;
  originalYear(card: Card): Promise<number | null | undefined>;
  /** MusicBrainz was already asked about this song (its year is checked); optional */
  yearChecked?(card: Card): boolean;
  /** Spotify device for full songs in this room, or null (previews) */
  speaker(room: string): { deviceId: string; deviceName: string } | null;
  play(room: string, deviceId: string, card: Card): Promise<void>;
  /** Did the song really start? (see audio.ts) */
  verify(room: string, card: Card): Promise<'ok' | 'other' | 'not_playing' | 'unknown'>;
  pause(room: string): Promise<void>;
}

/** Cards looked at when drawing, to prefer one whose year is already checked */
const DRAW_LOOKAHEAD = 8;
/** Songs drawn again per turn when Spotify can't play them */
const MAX_REPLACEMENTS = 2;
/**
 * Audio of a turn still unresolved after this long lost its async result (ctx.run does not
 * survive a server restart): start it again when a player comes back. Every Spotify request
 * times out after 5 s, so a live request is never this old.
 */
export const AUDIO_STALE_MS = 15_000;

export function emptyStats(): EntityStats {
  return { turns: 0, kept: 0, streak: 0, bestStreak: 0, steals: 0, named: 0 };
}

const T_PLACE = 'place';
const T_OFFLINE = 'offline';
const T_CHALLENGE = 'challenge';
const T_NEXT = 'next';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

/** Deal one face-up card per entity; the oldest starting card goes first. `deck` is already shuffled. */
export function createState(
  players: SeatInfo[],
  teams: TeamInfo[] | null,
  config: HitsterConfig,
  deck: Card[],
  random: () => number,
): HitsterState {
  const entities: Record<string, Entity> = {};
  const timelines: Record<string, Card[]> = {};
  const tokens: Record<string, number> = {};
  const remaining = [...deck];
  const draw = () => {
    const card = remaining.shift();
    if (!card) throw new GameError('hitster.not_enough_tracks');
    return card;
  };
  const start = STARTING_TOKENS[config.mode];
  let turnOrder: string[];

  if (config.mode === 'cooperative') {
    entities[COOP] = { id: COOP, name: 'cooperative', members: players.map(p => p.id) };
    timelines[COOP] = players.map(draw).sort((a, b) => a.releaseYear - b.releaseYear);
    tokens[COOP] = start;
    turnOrder = shuffled(players.map(p => p.id), random);
  } else {
    const groups: Entity[] = teams && teams.length > 0
      ? teams.map(t => ({ id: t.id, name: t.name, members: [...t.playerIds] }))
      : players.map(p => ({ id: p.id, name: p.name, members: [p.id] }));
    if (teams && groups.length < 2) throw new GameError('hitster.need_two_teams');
    for (const e of groups) {
      entities[e.id] = e;
      timelines[e.id] = [draw()];
      tokens[e.id] = start;
    }
    // Random order among equal years, then oldest first
    turnOrder = shuffled(groups.map(e => e.id), random)
      .sort((a, b) => timelines[a][0].releaseYear - timelines[b][0].releaseYear);
  }

  return {
    config,
    players: players.map(p => ({ id: p.id, name: p.name, teamId: p.teamId })),
    teams: !!teams && teams.length > 0 && config.mode !== 'cooperative',
    entities,
    timelines,
    tokens,
    turnOrder,
    turnIndex: 0,
    deck: remaining,
    turn: null,
    pendingSkips: [],
    missed: {},
    offline: [],
    log: [],
    logSeq: 0,
    stats: Object.fromEntries(Object.keys(entities).map(id => [id, emptyStats()])),
    over: false,
    winner: null,
  };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Correct if the year fits between its neighbours (same year as a neighbour counts). */
export function isPlacementCorrect(timeline: Card[], card: Card, position: number): boolean {
  const leftOk = position === 0 || card.releaseYear >= timeline[position - 1].releaseYear;
  const rightOk = position === timeline.length || card.releaseYear <= timeline[position].releaseYear;
  return leftOk && rightOk;
}

/** Where the card belongs in the timeline */
export function correctPosition(timeline: Card[], card: Card): number {
  return timeline.filter(c => c.releaseYear <= card.releaseYear).length;
}

/** Timeline / coin owner of a turn-order entry */
export function timelineOf(state: HitsterState, activeId: string): string {
  return state.config.mode === 'cooperative' ? COOP : activeId;
}

/** Timeline / coin owner a player belongs to */
export function entityOfPlayer(state: HitsterState, player: PlayerId): string | null {
  if (state.config.mode === 'cooperative') return state.players.some(p => p.id === player) ? COOP : null;
  return Object.values(state.entities).find(e => e.members.includes(player))?.id ?? null;
}

/** The player may act for the turn-order entry on turn */
export function isOnTurn(state: HitsterState, player: PlayerId): boolean {
  const turn = state.turn;
  if (!turn) return false;
  if (turn.activeId === player) return true;
  return state.teams && (state.entities[turn.activeId]?.members.includes(player) ?? false);
}

export function canChallenge(state: HitsterState, player: PlayerId): boolean {
  const turn = state.turn;
  if (!turn || turn.phase !== 'challenge' || state.config.mode === 'cooperative') return false;
  if (isOnTurn(state, player) || turn.challengers.includes(player)) return false;
  const own = entityOfPlayer(state, player);
  if (own === null || !state.turnOrder.includes(own)) return false;
  // A challenge costs a coin when it's wrong: without one you can't challenge
  return !state.config.tokensEnabled || (state.tokens[own] ?? 0) >= 1;
}

function isEntryOnline(state: HitsterState, activeId: string): boolean {
  const members = state.teams ? state.entities[activeId]?.members ?? [] : [activeId];
  return members.some(id => !state.offline.includes(id));
}

export function nameOf(state: HitsterState, id: string): string {
  return state.entities[id]?.name ?? state.players.find(p => p.id === id)?.name ?? id;
}

export function stats(state: HitsterState, entity: string): EntityStats {
  state.stats ??= {};
  return (state.stats[entity] ??= emptyStats());
}

function addLog(state: HitsterState, event: LogEvent): void {
  state.logSeq += 1;
  state.log.push({ ...event, id: state.logSeq } as HitsterState['log'][number]);
  if (state.log.length > LOG_MAX) state.log.splice(0, state.log.length - LOG_MAX);
}

function song(card: Card): string {
  return `"${card.title}" – ${card.artist} (${card.releaseYear})`;
}

// ---------------------------------------------------------------------------
// Turn flow
// ---------------------------------------------------------------------------

export function createRules(services: Services) {
  function startTurn(state: HitsterState, ctx: Ctx, replaced = 0): HitsterState {
    for (const id of [T_PLACE, T_OFFLINE, T_CHALLENGE, T_NEXT]) ctx.cancel(id);
    if (state.over) return state;
    if (state.turnOrder.length === 0) return finish(state, null, ctx);
    const seq = (state.turn?.seq ?? 0) + 1;
    const hadSpeaker = !!state.turn?.speaker;

    // Entries that bought a card last time sit this turn out (at most one round of them)
    for (let i = 0; i < state.turnOrder.length; i++) {
      const activeId = state.turnOrder[state.turnIndex];
      if (!state.pendingSkips.includes(activeId)) break;
      state.pendingSkips = state.pendingSkips.filter(id => id !== activeId);
      addLog(state, { event: 'turn_skipped', who: nameOf(state, activeId), reason: 'bought' });
      ctx.log('turn', `${nameOf(state, activeId)} sits out (bought last turn)`);
      state.turnIndex = (state.turnIndex + 1) % state.turnOrder.length;
    }
    const activeId = state.turnOrder[state.turnIndex];

    if (!isEntryOnline(state, activeId)) {
      state.turn = { seq, audioSeq: 0, replaced: 0, activeId, phase: 'waiting', card: null, deadline: ctx.now + OFFLINE_WAIT_MS, challengers: [], named: false };
      ctx.schedule(T_OFFLINE, OFFLINE_WAIT_MS, { type: 'offline_skip', seq });
      ctx.log('turn', `${nameOf(state, activeId)} is offline — waiting ${OFFLINE_WAIT_MS / 1000}s`);
      return state;
    }

    const card = drawCard(state);
    if (!card) return finishByDeck(state, ctx);
    const seconds = state.config.turnSeconds;
    state.turn = {
      seq,
      audioSeq: 0,
      replaced,
      activeId,
      phase: 'place',
      card,
      deadline: seconds === null ? null : ctx.now + seconds * 1000,
      challengers: [],
      named: false,
    };
    if (seconds !== null) ctx.schedule(T_PLACE, seconds * 1000, { type: 'timeout', seq });
    const sp = services.speaker(ctx.room);
    ctx.log('turn', `${nameOf(state, activeId)}${replaced ? ` (new song #${replaced})` : ''}: ${song(card)} | ${sp ? `full song on ${sp.deviceName}` : 'previews'} | deck ${state.deck.length} left${seconds !== null ? ` | ${seconds}s` : ''}`);
    if (!replaced) stats(state, timelineOf(state, activeId)).turns += 1;

    startAudio(state, ctx, hadSpeaker);
    askYear(state, ctx);
    return state;
  }

  /**
   * Next card: one of the next few whose year MusicBrainz already checked, if there is one.
   * When MusicBrainz is busy, an unchecked card can carry a re-release year (a 1977 song as
   * 2020), so a checked one is the safer pick; the order of the deck is otherwise kept.
   */
  function drawCard(state: HitsterState): Card | undefined {
    const look = Math.min(state.deck.length, DRAW_LOOKAHEAD);
    if (services.yearChecked) {
      for (let i = 0; i < look; i++) {
        if (services.yearChecked(state.deck[i])) return state.deck.splice(i, 1)[0];
      }
    }
    return state.deck.shift();
  }

  /** Original year of the card in play (MusicBrainz, urgent); comes back as a 'year' action */
  function askYear(state: HitsterState, ctx: Ctx): void {
    const turn = state.turn!;
    const card = turn.card!;
    const { seq } = turn;
    ctx.run(() => services.originalYear(card), res => ({
      type: 'year',
      seq,
      trackId: card.trackId,
      year: res instanceof Error || res === undefined ? null : res,
      unknown: res instanceof Error || res === undefined,
    }));
  }

  /**
   * Async results of the running turn are lost when the server restarts (ctx.run). When a
   * player comes back, ask again for what is still missing: the card's year (lookups are
   * cached and deduplicated) and audio that never resolved.
   */
  function recoverLostWork(state: HitsterState, ctx: Ctx): void {
    const turn = state.turn;
    if (state.over || !turn?.card || (turn.phase !== 'place' && turn.phase !== 'challenge')) return;
    if (!turn.yearChecked) askYear(state, ctx);
    const unresolved = turn.streamUrl === undefined && !turn.speaker;
    if (unresolved && (turn.audioAt === undefined || ctx.now - turn.audioAt > AUDIO_STALE_MS)) {
      ctx.log('audio', `turn audio never resolved (restart?) — starting it again`);
      startAudio(state, ctx, false);
    }
  }

  /**
   * (Re)start the turn's audio: the full song on the room's Spotify device, or the 30 s preview
   * on every device. Results come back as 'speaker' / 'audio' actions with this audioSeq.
   */
  function startAudio(state: HitsterState, ctx: Ctx, wasSpeaker: boolean): void {
    const turn = state.turn!;
    const card = turn.card!;
    turn.audioSeq += 1;
    turn.audioAt = ctx.now;
    turn.streamUrl = undefined;
    turn.playAt = undefined;
    turn.speaker = undefined;
    const { seq, audioSeq } = turn;
    const sp = services.speaker(ctx.room);
    if (sp) {
      ctx.run(() => services.play(ctx.room, sp.deviceId, card), res => ({
        type: 'speaker', seq, audioSeq, ok: !(res instanceof Error), deviceName: sp.deviceName,
        error: res instanceof Error ? res.message : undefined,
      }));
      return;
    }
    // Don't let the last full song play on next to the previews
    if (wasSpeaker) ctx.run(() => services.pause(ctx.room), () => ({ type: 'noop' }));
    previews(state, ctx);
  }

  function previews(state: HitsterState, ctx: Ctx): void {
    const turn = state.turn!;
    const card = turn.card!;
    turn.speaker = null;
    const { seq, audioSeq } = turn;
    ctx.run(() => services.streamUrl(card), res => ({ type: 'audio', seq, audioSeq, streamUrl: res instanceof Error ? null : res }));
  }

  /** Spotify failed this turn: pause the device, previews for everyone */
  function fallback(state: HitsterState, ctx: Ctx, device: string, why: string): HitsterState {
    const turn = state.turn!;
    addLog(state, { event: 'spotify_fallback', device });
    ctx.log('spotify', `${why} on ${device} — previews this turn`);
    turn.audioSeq += 1;
    turn.audioAt = ctx.now;
    ctx.run(() => services.pause(ctx.room), () => ({ type: 'noop' }));
    previews(state, ctx);
    return state;
  }

  function nextTurn(state: HitsterState, ctx: Ctx): HitsterState {
    if (state.turnOrder.length > 0) state.turnIndex = (state.turnIndex + 1) % state.turnOrder.length;
    return startTurn(state, ctx);
  }

  /** Reveal the card; the next turn starts after REVEAL_MS (or the game ends). */
  function flip(state: HitsterState, ctx: Ctx, opts: { timedOut?: boolean; bought?: boolean } = {}): HitsterState {
    const turn = state.turn!;
    const card = turn.card!;
    ctx.cancel(T_PLACE);
    ctx.cancel(T_CHALLENGE);
    const owner = timelineOf(state, turn.activeId);
    const timeline = state.timelines[owner] ?? [];
    const position = opts.timedOut ? correctPosition(timeline, card) : turn.position ?? 0;
    const correct = !opts.timedOut && isPlacementCorrect(timeline, card, position);
    const mode = state.config.mode;
    const kept = correct && (opts.bought || (mode !== 'pro' && mode !== 'expert') || turn.named);
    const stole: PlayerId[] = [];
    const lostCoin: PlayerId[] = [];

    if (kept) timeline.splice(position, 0, card);
    if (mode === 'cooperative') {
      if (!correct && !opts.timedOut && state.config.tokensEnabled) state.tokens[COOP] = Math.max(0, state.tokens[COOP] - 1);
    } else if (!opts.timedOut) {
      for (const challenger of turn.challengers) {
        const ent = entityOfPlayer(state, challenger);
        if (!ent || !state.timelines[ent]) continue;
        if (!correct) {
          // Only the first challenger can take the card
          if (stole.length === 0) {
            const theirs = state.timelines[ent];
            theirs.splice(correctPosition(theirs, card), 0, card);
            stole.push(challenger);
            stats(state, ent).steals += 1;
            addLog(state, { event: 'challenge_won', who: nameOf(state, challenger), placer: nameOf(state, turn.activeId) });
          }
        } else {
          state.tokens[ent] = Math.max(0, (state.tokens[ent] ?? 0) - 1);
          lostCoin.push(challenger);
          addLog(state, { event: 'challenge_lost', who: nameOf(state, challenger), placer: nameOf(state, turn.activeId) });
        }
      }
    }

    // Streak: right placements in a row (buying keeps it as it is)
    if (!opts.bought) {
      const st = stats(state, owner);
      if (kept) {
        st.kept += 1;
        st.streak += 1;
        st.bestStreak = Math.max(st.bestStreak, st.streak);
      } else {
        st.streak = 0;
      }
    } else {
      stats(state, owner).kept += 1;
    }

    turn.phase = 'flip';
    turn.result = { correct, kept, position, timedOut: !!opts.timedOut, bought: !!opts.bought, stole, lostCoin };
    turn.nextAt = ctx.now + REVEAL_MS;
    addLog(state, {
      event: 'revealed',
      who: nameOf(state, turn.activeId),
      title: card.title,
      artist: card.artist,
      year: card.releaseYear,
      kept,
    });
    ctx.cue(kept ? 'right' : 'wrong');
    ctx.log('flip', `${nameOf(state, turn.activeId)} ${song(card)} at ${position} → ${correct ? 'RIGHT' : 'WRONG'}${kept !== correct ? ' (not named)' : ''}${opts.timedOut ? ' (timed out)' : ''}${stole.length ? ` | stolen by ${nameOf(state, stole[0])}` : ''}${lostCoin.length ? ` | ${lostCoin.length} challenger(s) lose a coin` : ''}`);

    // Win / loss
    const target = state.config.cardsToWin;
    if (mode === 'cooperative') {
      if (state.timelines[COOP].length >= target) return finish(state, COOP, ctx);
      if (state.config.tokensEnabled && state.tokens[COOP] <= 0) return finish(state, null, ctx);
    } else {
      const winner = state.turnOrder.find(id => state.timelines[id].length >= target);
      if (winner) return finish(state, winner, ctx);
    }
    if (state.deck.length === 0) return finishByDeck(state, ctx);

    ctx.schedule(T_NEXT, REVEAL_MS, { type: 'next', seq: turn.seq });
    return state;
  }

  function finish(state: HitsterState, winner: string | null, ctx: Ctx): HitsterState {
    for (const id of [T_PLACE, T_OFFLINE, T_CHALLENGE, T_NEXT]) ctx.cancel(id);
    state.over = true;
    state.winner = winner;
    ctx.cue(winner ? 'won' : 'over');
    ctx.log('round', `over — ${winner ? `winner ${nameOf(state, winner)}` : 'no winner'}`);
    return state;
  }

  /** Deck empty: most cards wins, then the highest average year. Cooperative: lost. */
  function finishByDeck(state: HitsterState, ctx: Ctx): HitsterState {
    if (state.config.mode === 'cooperative') return finish(state, null, ctx);
    const ranked = rankEntities(state);
    return finish(state, ranked[0]?.id ?? null, ctx);
  }

  /** Skip the turn of the entry on turn without a placement (time up or offline). */
  function skipTurn(state: HitsterState, reason: 'timeout' | 'offline', ctx: Ctx): HitsterState {
    const turn = state.turn!;
    addLog(state, { event: 'turn_skipped', who: nameOf(state, turn.activeId), reason });
    ctx.log('turn', `${nameOf(state, turn.activeId)} skipped (${reason === 'timeout' ? 'time up' : 'offline'})`);
    if (reason === 'offline') {
      const members = state.teams ? state.entities[turn.activeId]?.members ?? [] : [turn.activeId];
      for (const m of members) state.missed[m] = (state.missed[m] ?? 0) + 1;
      if (members.every(m => (state.missed[m] ?? 0) >= MAX_MISSED)) {
        ctx.log('turn', `${nameOf(state, turn.activeId)} leaves the turn order (missed ${MAX_MISSED} turns)`);
        removeFromTurnOrder(state, turn.activeId);
        if (turn.card) state.deck.unshift(turn.card);
        state.turn = { ...turn, phase: 'flip', card: null };
        return startTurn(state, ctx);
      }
    }
    // A drawn card is shown at the spot it belonged
    if (turn.card) return flip(state, ctx, { timedOut: true });
    return nextTurn(state, ctx);
  }

  /** Remove an entry; turnIndex keeps pointing at the entry that comes next. */
  function removeFromTurnOrder(state: HitsterState, id: string): void {
    const idx = state.turnOrder.indexOf(id);
    if (idx === -1) return;
    state.turnOrder.splice(idx, 1);
    if (state.turnOrder.length === 0) { state.turnIndex = 0; return; }
    if (idx < state.turnIndex) state.turnIndex -= 1;
    state.turnIndex %= state.turnOrder.length;
    state.pendingSkips = state.pendingSkips.filter(s => s !== id);
  }

  function start(state: HitsterState, ctx: Ctx): HitsterState {
    ctx.cue('start');
    return startTurn(state, ctx);
  }

  function onAction(state: HitsterState, by: PlayerId | 'system', action: HitsterAction, ctx: Ctx): HitsterState {
    const turn = state.turn;
    if (by === 'system') {
      if (action.type === 'noop') return state;
      if (action.type === 'audio_changed') {
        // Mode / device changed: the running turn plays on the new output, from the start
        if (!turn?.card || (turn.phase !== 'place' && turn.phase !== 'challenge')) return state;
        // Previews before and after (e.g. the TV registered while previews are on): let them play on
        if (turn.speaker === null && !services.speaker(ctx.room)) return state;
        ctx.log('audio', `audio changed mid-turn — ${turn.speaker ? `was full song on ${turn.speaker}` : 'was previews'}, restarting`);
        startAudio(state, ctx, !!turn.speaker);
        return state;
      }
      if (!turn || !('seq' in action) || action.seq !== turn.seq) return state; // stale
      if ('audioSeq' in action && action.audioSeq !== turn.audioSeq) return state; // audio restarted meanwhile
      switch (action.type) {
        case 'timeout':
          return turn.phase === 'place' ? skipTurn(state, 'timeout', ctx) : state;
        case 'offline_skip':
          return turn.phase === 'waiting' || turn.phase === 'place' ? skipTurn(state, 'offline', ctx) : state;
        case 'resolve':
          return turn.phase === 'challenge' ? flip(state, ctx) : state;
        case 'next':
          return turn.phase === 'flip' ? nextTurn(state, ctx) : state;
        case 'speaker':
          if (turn.phase === 'flip' || !turn.card) return state;
          if (!action.ok) return fallback(state, ctx, action.deviceName, `play failed (${action.error ?? '?'})`);
          turn.speaker = action.deviceName;
          turn.playAt = ctx.now;
          ctx.cue('stop');
          ctx.log('spotify', `playing on ${action.deviceName}`);
          {
            const card = turn.card;
            const { seq, audioSeq } = turn;
            ctx.run(() => services.verify(ctx.room, card), res => ({ type: 'verify', seq, audioSeq, verdict: res instanceof Error ? 'unknown' : res }));
          }
          return state;
        case 'verify': {
          if (action.verdict === 'ok' || action.verdict === 'unknown' || !turn.speaker) return state;
          const device = turn.speaker;
          if (action.verdict === 'other' && turn.phase === 'place' && turn.replaced < MAX_REPLACEMENTS && state.deck.length > 0) {
            // Song not available: discard it unseen, same player gets a new one
            addLog(state, { event: 'song_replaced', device });
            ctx.log('spotify', `"${turn.card?.title}" did not play on ${device} — drawing a new song`);
            return startTurn(state, ctx, turn.replaced + 1);
          }
          if (turn.phase === 'flip') return state;
          return fallback(state, ctx, device, action.verdict === 'other' ? 'song did not start' : 'song loaded but not playing');
        }
        case 'audio':
          if (turn.phase === 'flip' || turn.phase === 'waiting') return state;
          turn.streamUrl = action.streamUrl;
          if (action.streamUrl) {
            turn.playAt = ctx.now + PLAY_DELAY_MS;
            ctx.cue('play', PLAY_DELAY_MS, { url: action.streamUrl, seq: turn.seq, audioSeq: turn.audioSeq });
          } else {
            ctx.log('audio', `no preview for ${turn.card ? song(turn.card) : '?'}`);
          }
          return state;
        case 'year':
          if (turn.phase === 'flip' || !turn.card || turn.card.trackId !== action.trackId) return state;
          if (action.unknown) {
            // MusicBrainz couldn't be asked (throttled): try once more while the turn runs
            if (!turn.yearRetried) {
              turn.yearRetried = true;
              ctx.log('years', `"${turn.card.title}": MusicBrainz not reachable — asking again`);
              askYear(state, ctx);
            }
            return state;
          }
          turn.yearChecked = true;
          if (action.year !== null && action.year < turn.card.releaseYear) {
            ctx.log('years', `"${turn.card.title}" – ${turn.card.artist}: ${turn.card.releaseYear} → ${action.year} (MusicBrainz)`);
            turn.card.releaseYear = action.year;
          }
          return state;
        default:
          return state;
      }
    }

    if (state.over || !turn) throw new GameError('hitster.not_now');
    switch (action.type) {
      case 'place': {
        if (!isOnTurn(state, by)) throw new GameError('hitster.not_your_turn');
        if (turn.phase !== 'place' || !turn.card) throw new GameError('hitster.not_now');
        const timeline = state.timelines[timelineOf(state, turn.activeId)];
        const position = Math.floor(Number(action.position));
        if (!Number.isFinite(position) || position < 0 || position > timeline.length) throw new GameError('hitster.bad_position');
        ctx.cancel(T_PLACE);
        if (action.guess && (action.guess.title || action.guess.artist)) applyGuess(state, by, action.guess, ctx);
        turn.position = position;
        const seconds = turn.deadline !== null && state.config.turnSeconds !== null
          ? Math.max(0, Math.round(state.config.turnSeconds - (turn.deadline - ctx.now) / 1000))
          : 0;
        addLog(state, { event: 'placed', who: nameOf(state, by), seconds });
        if (state.config.mode === 'cooperative' || !hasChallengers(state)) return flip(state, ctx);
        turn.phase = 'challenge';
        turn.challengeEnds = ctx.now + CHALLENGE_MS;
        ctx.schedule(T_CHALLENGE, CHALLENGE_MS, { type: 'resolve', seq: turn.seq });
        ctx.cue('placed');
        return state;
      }
      case 'challenge': {
        if (!canChallenge(state, by)) throw new GameError(turn.challengers.includes(by) ? 'hitster.already_challenged' : 'hitster.cannot_challenge');
        turn.challengers.push(by);
        addLog(state, { event: 'challenged', who: nameOf(state, by) });
        ctx.cue('challenge');
        return state;
      }
      case 'skip': {
        if (!isOnTurn(state, by)) throw new GameError('hitster.not_your_turn');
        if (turn.phase !== 'place' || !turn.card) throw new GameError('hitster.not_now');
        if (!state.config.tokensEnabled) throw new GameError('hitster.tokens_disabled');
        const owner = timelineOf(state, turn.activeId);
        if ((state.tokens[owner] ?? 0) < 1) throw new GameError('hitster.no_coins');
        state.tokens[owner] -= 1;
        addLog(state, { event: 'skipped', who: nameOf(state, by), coins: state.tokens[owner] });
        ctx.log('turn', `${nameOf(state, by)} skips ${song(turn.card)}`);
        // Same entry again with a new card
        return startTurn(state, ctx);
      }
      case 'buy': {
        if (!isOnTurn(state, by)) throw new GameError('hitster.not_your_turn');
        if (turn.phase !== 'place' || !turn.card) throw new GameError('hitster.not_now');
        if (!state.config.tokensEnabled) throw new GameError('hitster.tokens_disabled');
        const owner = timelineOf(state, turn.activeId);
        if ((state.tokens[owner] ?? 0) < 3) throw new GameError('hitster.no_coins');
        state.tokens[owner] -= 3;
        turn.position = correctPosition(state.timelines[owner], turn.card);
        turn.challengers = [];
        if (!state.pendingSkips.includes(turn.activeId)) state.pendingSkips.push(turn.activeId);
        addLog(state, { event: 'bought', who: nameOf(state, by), coins: state.tokens[owner] });
        return flip(state, ctx, { bought: true });
      }
      default:
        throw new GameError('hitster.not_now');
    }
  }

  /** Anyone besides the placer who could challenge (another entry still in the game) */
  function hasChallengers(state: HitsterState): boolean {
    const active = state.turn!.activeId;
    return state.turnOrder.some(id => id !== active);
  }

  function applyGuess(state: HitsterState, by: PlayerId, guess: { title: string; artist: string; year?: number }, ctx: Ctx): void {
    const turn = state.turn!;
    const card = turn.card!;
    const title = String(guess.title ?? '').slice(0, 120);
    const artist = String(guess.artist ?? '').slice(0, 120);
    const year = guess.year === undefined || guess.year === null ? undefined : Math.floor(Number(guess.year));
    turn.guess = { title, artist, year };
    const mode = state.config.mode;
    const right = titleMatches(title, card.title) && artistMatches(artist, card.artist) && (mode !== 'expert' || year === card.releaseYear);
    ctx.log('turn', `${nameOf(state, by)} guesses "${title}" – ${artist}${year ? ` (${year})` : ''} → ${right ? 'right' : 'wrong'}`);
    ctx.cue(right ? 'named' : 'named_wrong');
    if (!right) {
      addLog(state, { event: 'named', who: nameOf(state, by), result: 'wrong' });
      return;
    }
    turn.named = true;
    const owner = timelineOf(state, turn.activeId);
    stats(state, owner).named += 1;
    if (mode === 'pro' || mode === 'expert' || !state.config.tokensEnabled) {
      addLog(state, { event: 'named', who: nameOf(state, by), result: 'counts' });
    } else if ((state.tokens[owner] ?? 0) >= MAX_TOKENS) {
      addLog(state, { event: 'named', who: nameOf(state, by), result: 'max' });
    } else {
      state.tokens[owner] = (state.tokens[owner] ?? 0) + 1;
      addLog(state, { event: 'named', who: nameOf(state, by), result: 'gained' });
    }
  }

  function onPlayerChange(state: HitsterState, player: PlayerId, change: PlayerChange, ctx: Ctx): HitsterState {
    if (state.over || !state.players.some(p => p.id === player)) return state;
    if (change === 'offline') {
      if (!state.offline.includes(player)) state.offline.push(player);
      const turn = state.turn;
      if (turn && turn.phase === 'place' && !isEntryOnline(state, turn.activeId)) {
        ctx.schedule(T_OFFLINE, OFFLINE_WAIT_MS, { type: 'offline_skip', seq: turn.seq });
      }
      return state;
    }
    if (change === 'online') {
      state.offline = state.offline.filter(id => id !== player);
      state.missed[player] = 0;
      const turn = state.turn;
      if (turn && isEntryOnline(state, turn.activeId)) {
        if (turn.phase === 'place') ctx.cancel(T_OFFLINE);
        if (turn.phase === 'waiting') return startTurn(state, ctx);
      }
      recoverLostWork(state, ctx);
      return state;
    }

    // Left or kicked: out of the game; a team stays until its last member is gone
    addLog(state, { event: 'left', who: nameOf(state, player) });
    state.offline = state.offline.filter(id => id !== player);
    state.players = state.players.filter(p => p.id !== player);
    const entId = entityOfPlayer(state, player);
    if (state.config.mode === 'cooperative') {
      state.entities[COOP].members = state.entities[COOP].members.filter(id => id !== player);
      return dropEntry(state, player, ctx);
    }
    if (!entId) return state;
    const ent = state.entities[entId];
    ent.members = ent.members.filter(id => id !== player);
    if (ent.members.length > 0) {
      const turn = state.turn;
      if (turn?.activeId === entId && turn.phase === 'place' && !isEntryOnline(state, entId)) {
        ctx.schedule(T_OFFLINE, OFFLINE_WAIT_MS, { type: 'offline_skip', seq: turn.seq });
      }
      return state;
    }
    return dropEntry(state, entId, ctx);
  }

  /** A turn-order entry is gone; abort its turn if it was on. */
  function dropEntry(state: HitsterState, id: string, ctx: Ctx): HitsterState {
    const turn = state.turn;
    const wasOnTurn = turn?.activeId === id && turn.phase !== 'flip';
    const idx = state.turnOrder.indexOf(id);
    if (idx === -1) return state;
    state.turnOrder.splice(idx, 1);
    state.pendingSkips = state.pendingSkips.filter(s => s !== id);
    if (state.turnOrder.length === 0) return finish(state, null, ctx);
    if (idx < state.turnIndex) state.turnIndex -= 1;
    state.turnIndex %= state.turnOrder.length;
    if (state.config.mode !== 'cooperative' && state.turnOrder.length === 1 && Object.keys(state.entities).length > 1) {
      // Only one left: they win
      return finish(state, state.turnOrder[0], ctx);
    }
    if (wasOnTurn) {
      if (turn?.card) state.deck.unshift(turn.card);
      return startTurn(state, ctx);
    }
    return state;
  }

  return { start, onAction, onPlayerChange };
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

/** Entities by cards (desc), then average year (desc) */
export function rankEntities(state: HitsterState): Array<{ id: string; cards: number; avg: number }> {
  return Object.keys(state.entities)
    .filter(id => id !== COOP)
    .map(id => {
      const cards = state.timelines[id] ?? [];
      return { id, cards: cards.length, avg: cards.length ? cards.reduce((s, c) => s + c.releaseYear, 0) / cards.length : 0 };
    })
    .sort((a, b) => b.cards - a.cards || b.avg - a.avg);
}

export function result(state: HitsterState): GameResult | null {
  if (!state.over) return null;
  if (state.config.mode === 'cooperative') {
    const score = state.timelines[COOP]?.length ?? 0;
    return { ranking: state.players.map(p => ({ id: p.id, place: 1, score })) };
  }
  const ranked = rankEntities(state);
  // Winner first (they may have fewer cards than someone else only if they won by default)
  if (state.winner) ranked.sort((a, b) => (a.id === state.winner ? -1 : b.id === state.winner ? 1 : 0));
  const ranking: GameResult['ranking'] = [];
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    const place = i === 0 ? 1 : prev.cards === r.cards && prev.avg === r.avg && prev.id !== state.winner ? ranking[ranking.length - 1].place : i + 1;
    for (const id of state.entities[r.id].members) ranking.push({ id, place, score: r.cards });
  });
  // Players who left their team mid-game are no longer listed
  return { ranking };
}

export type { Turn };
