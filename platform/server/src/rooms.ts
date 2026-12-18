import { randomInt, randomUUID } from 'crypto';
import {
  GameError,
  nextRandom,
  type AnyGamePlugin,
  type ErrorMessage,
  type GameContext,
  type GameViewMessage,
  type PlayerChange,
  type PlayerId,
  type RoomInfo,
  type RoomStatus,
  type SeatInfo,
  type Viewer,
} from '@games/shared';

/*
 * Rooms and the games running in them. No sockets in here: index.ts tells the manager what
 * happened and gets told (via Outbox) what changed. That keeps this testable.
 */

export interface Player {
  id: PlayerId;
  name: string;
  online: boolean;
  spectator: boolean;
}

export interface PendingTimer {
  at: number;
  action: unknown;
}

export interface GameRuntime {
  state: unknown;
  seed: number;
  timers: Record<string, PendingTimer>;
}

export interface Room {
  code: string;
  /** May pick games, change settings, start/end games, kick and name other admins. Never empty. */
  admins: PlayerId[];
  status: RoomStatus;
  /** Chosen by the owner in the lobby; null until then */
  gameId: string | null;
  config: unknown;
  players: Player[];
  game: GameRuntime | null;
  /** Since when nobody (player or TV) is connected; null while someone is */
  emptySince: number | null;
}

export interface Outbox {
  /** Room info, views or both changed: resend to every socket of the room */
  changed(code: string): void;
  cue(code: string, cue: { kind: string; data: unknown; playAt: number }): void;
  /** Room is gone: drop its sockets */
  deleted(code: string): void;
  log(code: string, area: string, message: string): void;
}

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: handle => clearTimeout(handle as NodeJS.Timeout),
};

export type Result<T = object> = ({ ok: true } & T) | ({ ok: false } & ErrorMessage);

const fail = (code: string, params?: Record<string, string | number>): { ok: false } & ErrorMessage =>
  ({ ok: false, code, params });

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I / O
const MAX_NAME = 20;
const MAX_PLAYERS_PER_ROOM = 30;

export function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const clean = name.replace(/\s+/g, ' ').trim();
  return clean.length >= 1 && clean.length <= MAX_NAME ? clean : null;
}

export interface RoomManagerOptions {
  games: Map<string, AnyGamePlugin>;
  outbox: Outbox;
  clock?: Clock;
  /** Delete a room this long after the last device left */
  emptyRoomTtlMs?: number;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private timerHandles = new Map<string, unknown>(); // `${code}/${timerId}` → handle
  private deleteHandles = new Map<string, unknown>();
  private starting = new Set<string>();
  /** Bumped on every start/end so late async results of an old game are dropped */
  private generation = new Map<string, number>();
  private readonly games: Map<string, AnyGamePlugin>;
  private readonly out: Outbox;
  private readonly clock: Clock;
  private readonly emptyRoomTtlMs: number;

  constructor(opts: RoomManagerOptions) {
    this.games = opts.games;
    this.out = opts.outbox;
    this.clock = opts.clock ?? realClock;
    this.emptyRoomTtlMs = opts.emptyRoomTtlMs ?? 30 * 60 * 1000;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  all(): Room[] {
    return [...this.rooms.values()];
  }

  // ── Lobby ─────────────────────────────────────────────────────────────────

  create(sessionId: string, rawName: unknown): Result<{ code: string; sessionId: string }> {
    const name = cleanName(rawName);
    if (!name) return fail('invalid_name');
    const code = this.newCode();
    const room: Room = {
      code,
      admins: [sessionId],
      status: 'lobby',
      gameId: null,
      config: null,
      players: [{ id: sessionId, name, online: true, spectator: false }],
      game: null,
      emptySince: null,
    };
    this.rooms.set(code, room);
    this.out.log(code, 'room', `created by ${name}`);
    this.out.changed(code);
    return { ok: true, code, sessionId };
  }

  /**
   * Join or rejoin. Same session → back in your seat. Name of an offline player → take over that
   * seat (you get their session id). Name of an online player → name_taken.
   */
  join(sessionId: string, rawCode: unknown, rawName: unknown): Result<{ code: string; sessionId: string }> {
    const room = typeof rawCode === 'string' ? this.get(rawCode.trim()) : undefined;
    if (!room) return fail('room_not_found');
    const name = cleanName(rawName);
    if (!name) return fail('invalid_name');

    const own = room.players.find(p => p.id === sessionId);
    const namesake = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (own) {
      if (namesake && namesake !== own) return fail('name_taken');
      own.name = name;
      this.setOnline(room, own, true);
      return { ok: true, code: room.code, sessionId };
    }
    if (namesake) {
      if (namesake.online) return fail('name_taken');
      this.out.log(room.code, 'room', `${name} took over their seat again`);
      this.setOnline(room, namesake, true);
      return { ok: true, code: room.code, sessionId: namesake.id };
    }
    if (room.players.length >= MAX_PLAYERS_PER_ROOM) return fail('room_full');
    const spectator = room.status !== 'lobby';
    room.players.push({ id: sessionId, name, online: true, spectator });
    this.out.log(room.code, 'room', `${name} joined${spectator ? ' (spectator)' : ''}`);
    this.touch(room);
    this.out.changed(room.code);
    return { ok: true, code: room.code, sessionId };
  }

  /** Socket count of a player dropped to zero or rose from zero */
  presence(code: string, playerId: PlayerId, online: boolean): void {
    const room = this.get(code);
    const player = room?.players.find(p => p.id === playerId);
    if (room && player && player.online !== online) this.setOnline(room, player, online);
  }

  /** Number of TV / observer sockets changed; used for empty-room cleanup only */
  devicesChanged(code: string, anyDeviceConnected: boolean): void {
    const room = this.get(code);
    if (!room) return;
    const someoneOnline = anyDeviceConnected || room.players.some(p => p.online);
    if (someoneOnline) {
      room.emptySince = null;
      this.cancelDelete(room.code);
    } else if (room.emptySince === null) {
      room.emptySince = this.clock.now();
      this.scheduleDelete(room.code, this.emptyRoomTtlMs);
    }
  }

  leave(code: string, playerId: PlayerId): void {
    const room = this.get(code);
    if (room) this.removePlayer(room, playerId, 'left');
  }

  kick(code: string, by: PlayerId, target: PlayerId): Result {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    if (target === by) return fail('cannot_kick_self');
    if (!room.players.some(p => p.id === target)) return fail('player_not_found');
    this.removePlayer(room, target, 'kicked');
    return { ok: true };
  }

  /** Admin: make another player an admin, or take it back (there is always at least one) */
  setAdmin(code: string, by: PlayerId, target: PlayerId, admin: boolean): Result {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    const player = room.players.find(p => p.id === target);
    if (!player) return fail('player_not_found');
    if (admin) {
      if (!room.admins.includes(target)) room.admins.push(target);
    } else {
      if (room.admins.length === 1 && room.admins[0] === target) return fail('last_admin');
      room.admins = room.admins.filter(id => id !== target);
    }
    this.out.log(room.code, 'room', `${player.name} ${admin ? 'is now an admin' : 'is no admin any more'}`);
    this.out.changed(room.code);
    return { ok: true };
  }

  /** Settings screen asks the game something (e.g. search a playlist). Lobby only, any player. */
  async settingsRequest(code: string, by: PlayerId, request: unknown): Promise<Result<{ data: unknown }>> {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.players.some(p => p.id === by)) return fail('not_in_room');
    if (!room.gameId) return fail('no_game_selected');
    const plugin = this.plugin(room);
    if (!plugin.settingsRequest) return fail('not_allowed');
    try {
      const data = await plugin.settingsRequest(structuredClone(room.config), request, {
        admin: room.admins.includes(by),
        log: (area, message) => this.out.log(room.code, area, message),
      });
      return { ok: true, data: data ?? null };
    } catch (err) {
      if (err instanceof GameError) return fail(err.code, err.params);
      this.out.log(room.code, 'game', `settings request failed: ${(err as Error).stack ?? err}`);
      return fail('internal_error');
    }
  }

  selectGame(code: string, by: PlayerId, gameId: string): Result {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    if (room.status === 'playing') return fail('game_running');
    const plugin = this.games.get(gameId);
    if (!plugin) return fail('unknown_game');
    if (room.gameId !== gameId) {
      room.gameId = gameId;
      room.config = structuredClone(plugin.defaultConfig);
    }
    this.backToLobby(room);
    this.out.log(room.code, 'room', `game: ${gameId}`);
    this.out.changed(room.code);
    return { ok: true };
  }

  setConfig(code: string, by: PlayerId, config: unknown): Result {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    if (room.status === 'playing') return fail('game_running');
    if (!room.gameId) return fail('no_game_selected');
    const checked = this.plugin(room).validateConfig(config);
    if ('error' in checked) return fail(checked.error);
    room.config = checked.config;
    this.out.changed(room.code);
    return { ok: true };
  }

  async start(code: string, by: PlayerId): Promise<Result> {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    if (room.status === 'playing' || this.starting.has(room.code)) return fail('game_running');
    if (!room.gameId) return fail('no_game_selected');
    const plugin = this.plugin(room);
    const checked = plugin.validateConfig(room.config);
    if ('error' in checked) return fail(checked.error);
    const seats: SeatInfo[] = room.players.map(p => ({ id: p.id, name: p.name }));
    if (seats.length < plugin.meta.minPlayers) return fail('too_few_players', { min: plugin.meta.minPlayers });
    if (seats.length > plugin.meta.maxPlayers) return fail('too_many_players', { max: plugin.meta.maxPlayers });

    this.starting.add(room.code);
    let seed = randomInt(0, 2 ** 32);
    const random = () => {
      const r = nextRandom(seed);
      seed = r.seed;
      return r.value;
    };
    try {
      const state = await plugin.setup(seats, checked.config, {
        now: this.clock.now(),
        random,
        log: (area, message) => this.out.log(room.code, area, message),
      });
      if (this.rooms.get(room.code) !== room) return fail('room_not_found');
      this.clearTimers(room);
      this.bumpGeneration(room.code);
      room.game = { state, seed, timers: {} };
      room.status = 'playing';
      for (const p of room.players) p.spectator = false;
      this.out.log(room.code, 'game', `${room.gameId} started with ${seats.map(s => s.name).join(', ')}`);
      if (plugin.start) {
        const res = this.apply(room, ctx => plugin.start!(structuredClone(room.game!.state), ctx));
        if (!res.ok) {
          this.backToLobby(room);
          this.out.changed(room.code);
          return res;
        }
      } else {
        this.afterChange(room);
      }
      // Players already offline at the start
      for (const p of room.players) if (!p.online) this.notifyPlayer(room, p.id, 'offline');
      return { ok: true };
    } catch (err) {
      if (err instanceof GameError) return fail(err.code, err.params);
      this.out.log(room.code, 'game', `setup failed: ${(err as Error).stack ?? err}`);
      return fail('internal_error');
    } finally {
      this.starting.delete(room.code);
    }
  }

  /** Admin: end the game (running or finished) and go back to the lobby */
  endGame(code: string, by: PlayerId): Result {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    this.backToLobby(room);
    this.out.log(room.code, 'game', 'back to lobby');
    this.out.changed(room.code);
    return { ok: true };
  }

  // ── Game actions ──────────────────────────────────────────────────────────

  action(code: string, by: PlayerId, action: unknown): Result {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    const player = room.players.find(p => p.id === by);
    if (!player) return fail('not_in_room');
    if (room.status !== 'playing' || !room.game) return fail('no_game_running');
    if (player.spectator) return fail('spectator_only');
    return this.dispatch(room, by, action);
  }

  private dispatch(room: Room, by: PlayerId | 'system', action: unknown): Result {
    const plugin = this.plugin(room);
    return this.apply(room, ctx => plugin.onAction(structuredClone(room.game!.state), by, action, ctx));
  }

  /** Run one plugin call with a fresh context, commit its state and effects, or roll back on error */
  private apply(room: Room, call: (ctx: GameContext<unknown>) => unknown): Result {
    const game = room.game!;
    const ops: Array<() => void> = [];
    let seed = game.seed;
    const now = this.clock.now();
    const gen = this.generation.get(room.code) ?? 0;
    const ctx: GameContext<unknown> = {
      now,
      random: () => {
        const r = nextRandom(seed);
        seed = r.seed;
        return r.value;
      },
      schedule: (id, inMs, action) => ops.push(() => this.schedule(room, id, now + Math.max(0, inMs), action)),
      cancel: id => ops.push(() => this.cancelTimer(room, id)),
      cue: (kind, inMs = 0, data = null) =>
        ops.push(() => this.out.cue(room.code, { kind, data, playAt: now + Math.max(0, inMs) })),
      run: (task, then) =>
        ops.push(() => {
          task().then(
            result => this.systemAction(room.code, gen, then(result)),
            (err: unknown) => this.systemAction(room.code, gen, then(err instanceof Error ? err : new Error(String(err)))),
          );
        }),
      log: (area, message) => this.out.log(room.code, area, message),
    };
    try {
      const next = call(ctx);
      game.state = next;
      game.seed = seed;
    } catch (err) {
      if (err instanceof GameError) return fail(err.code, err.params);
      this.out.log(room.code, 'game', `action failed: ${(err as Error).stack ?? err}`);
      return fail('internal_error');
    }
    for (const op of ops) op();
    this.afterChange(room);
    return { ok: true };
  }

  private systemAction(code: string, gen: number, action: unknown): void {
    const room = this.rooms.get(code);
    if (!room?.game || room.status !== 'playing' || (this.generation.get(code) ?? 0) !== gen) return;
    const res = this.dispatch(room, 'system', action);
    if (!res.ok) this.out.log(code, 'game', `system action rejected: ${res.code}`);
  }

  private afterChange(room: Room): void {
    if (room.status === 'playing' && room.game && this.plugin(room).result(room.game.state)) {
      room.status = 'ended';
      this.clearTimers(room);
      this.out.log(room.code, 'game', 'finished');
    }
    this.out.changed(room.code);
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  info(code: string, observers: number): RoomInfo | null {
    const room = this.get(code);
    if (!room) return null;
    return {
      code: room.code,
      admins: [...room.admins],
      status: room.status,
      gameId: room.gameId,
      config: room.config,
      players: room.players.map(p => ({ ...p })),
      observers,
    };
  }

  /** seat: a player id, or 'tv' for an observer screen. Null when no game is running. */
  view(code: string, seat: PlayerId | 'tv'): Omit<GameViewMessage, 'serverNow'> | null {
    const room = this.get(code);
    if (!room?.game) return null;
    const plugin = this.plugin(room);
    const player = seat === 'tv' ? undefined : room.players.find(p => p.id === seat);
    const viewer: Viewer = seat === 'tv' ? 'tv' : !player || player.spectator ? 'spectator' : player.id;
    const state = room.game.state;
    return {
      view: plugin.viewFor(state, viewer),
      needsAction: player && !player.spectator && room.status === 'playing' ? plugin.needsAction?.(state, player.id) ?? false : false,
      result: plugin.result(state),
    };
  }

  // ── Restart handoff ───────────────────────────────────────────────────────

  /** Rooms as plain data, for the handoff file */
  snapshot(): Room[] {
    return this.all().map(room => structuredClone(room));
  }

  /** Take rooms from a handoff: everyone counts as offline until their browser reconnects */
  restore(rooms: Room[]): void {
    const now = this.clock.now();
    for (const room of rooms) {
      // Handoff from a version with a single owner
      const legacy = room as Room & { ownerId?: PlayerId };
      if (!Array.isArray(room.admins)) room.admins = legacy.ownerId ? [legacy.ownerId] : [room.players[0]?.id].filter(Boolean);
      delete legacy.ownerId;
      if (room.gameId && !this.games.has(room.gameId)) {
        // That game is gone from this version: keep the room, back in the lobby
        room.gameId = null;
        room.config = null;
        room.game = null;
        room.status = 'lobby';
      }
      for (const p of room.players) p.online = false;
      room.emptySince = now;
      this.rooms.set(room.code, room);
      if (room.game && room.status === 'playing') {
        for (const [id, timer] of Object.entries(room.game.timers)) this.schedule(room, id, timer.at, timer.action);
      }
      this.scheduleDelete(room.code, this.emptyRoomTtlMs);
    }
  }

  /** Stop every timer (shutdown) */
  stopAll(): void {
    for (const handle of this.timerHandles.values()) this.clock.clearTimeout(handle);
    for (const handle of this.deleteHandles.values()) this.clock.clearTimeout(handle);
    this.timerHandles.clear();
    this.deleteHandles.clear();
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  private plugin(room: Room): AnyGamePlugin {
    const plugin = room.gameId ? this.games.get(room.gameId) : undefined;
    if (!plugin) throw new Error(`unknown game ${room.gameId}`);
    return plugin;
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  private setOnline(room: Room, player: Player, online: boolean): void {
    if (player.online === online) {
      if (online) this.touch(room);
      this.out.changed(room.code);
      return;
    }
    player.online = online;
    this.out.log(room.code, 'room', `${player.name} ${online ? 'online' : 'offline'}`);
    if (online) this.touch(room);
    this.notifyPlayer(room, player.id, online ? 'online' : 'offline');
    this.out.changed(room.code);
  }

  private notifyPlayer(room: Room, playerId: PlayerId, change: PlayerChange): void {
    if (room.status !== 'playing' || !room.game) return;
    const plugin = this.plugin(room);
    if (!plugin.onPlayerChange) return;
    const res = this.apply(room, ctx => plugin.onPlayerChange!(structuredClone(room.game!.state), playerId, change, ctx));
    if (!res.ok) this.out.log(room.code, 'game', `player change rejected: ${res.code}`);
  }

  private removePlayer(room: Room, playerId: PlayerId, how: 'left' | 'kicked'): void {
    const player = room.players.find(p => p.id === playerId);
    if (!player) return;
    room.players = room.players.filter(p => p.id !== playerId);
    this.out.log(room.code, 'room', `${player.name} ${how}`);
    room.admins = room.admins.filter(id => id !== playerId);
    if (room.admins.length === 0 && room.players.length > 0) {
      room.admins = [(room.players.find(p => p.online) ?? room.players[0]).id];
    }
    if (room.players.length === 0) {
      this.deleteRoom(room.code);
      return;
    }
    this.notifyPlayer(room, playerId, 'left');
    this.out.changed(room.code);
  }

  private backToLobby(room: Room): void {
    this.clearTimers(room);
    this.bumpGeneration(room.code);
    room.game = null;
    room.status = 'lobby';
    for (const p of room.players) p.spectator = false;
  }

  private bumpGeneration(code: string): void {
    this.generation.set(code, (this.generation.get(code) ?? 0) + 1);
  }

  private touch(room: Room): void {
    room.emptySince = null;
    this.cancelDelete(room.code);
  }

  private schedule(room: Room, id: string, at: number, action: unknown): void {
    this.cancelTimer(room, id);
    room.game!.timers[id] = { at, action };
    const key = `${room.code}/${id}`;
    const gen = this.generation.get(room.code) ?? 0;
    const handle = this.clock.setTimeout(() => {
      this.timerHandles.delete(key);
      if (!room.game || this.rooms.get(room.code) !== room) return;
      delete room.game.timers[id];
      this.systemAction(room.code, gen, action);
    }, Math.max(0, at - this.clock.now()));
    this.timerHandles.set(key, handle);
  }

  private cancelTimer(room: Room, id: string): void {
    const key = `${room.code}/${id}`;
    const handle = this.timerHandles.get(key);
    if (handle !== undefined) this.clock.clearTimeout(handle);
    this.timerHandles.delete(key);
    if (room.game) delete room.game.timers[id];
  }

  private clearTimers(room: Room): void {
    for (const id of Object.keys(room.game?.timers ?? {})) this.cancelTimer(room, id);
  }

  private scheduleDelete(code: string, ms: number): void {
    this.cancelDelete(code);
    this.deleteHandles.set(code, this.clock.setTimeout(() => {
      this.deleteHandles.delete(code);
      const room = this.rooms.get(code);
      if (room && room.emptySince !== null) this.deleteRoom(code);
    }, ms));
  }

  private cancelDelete(code: string): void {
    const handle = this.deleteHandles.get(code);
    if (handle !== undefined) this.clock.clearTimeout(handle);
    this.deleteHandles.delete(code);
  }

  private deleteRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.clearTimers(room);
    this.cancelDelete(code);
    this.bumpGeneration(code);
    this.rooms.delete(code);
    this.out.log(code, 'room', 'deleted');
    this.out.deleted(code);
  }
}

export const newSessionId = (): string => randomUUID();
