import { createHash, randomInt, randomUUID } from 'crypto';
import {
  GameError,
  defaultAvatar,
  isAvatar,
  nextRandom,
  type AnyGamePlugin,
  type ErrorMessage,
  type GameContext,
  type GameViewMessage,
  type PlayerChange,
  type PlayerId,
  type RoomInfo,
  type RoomStatus,
  type RoomSummary,
  type SeatInfo,
  type TeamInfo,
  type Viewer,
} from '@games/shared';
import { readSelfie, type Selfie } from './selfies';

/*
 * Rooms and the games running in them. No sockets in here: index.ts tells the manager what
 * happened and gets told (via Outbox) what changed. That keeps this testable.
 */

export interface Player {
  /** Public: every device in the room sees it, games use it */
  id: PlayerId;
  /** sha256 of the device's secret session token. Never sent to any client. */
  key: string;
  name: string;
  avatar: string;
  /** The picture behind avatar 'selfie:<id>' */
  selfie?: Selfie;
  online: boolean;
  /** When the player's last device went away; null while online */
  offlineSince: number | null;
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
  teams: TeamInfo[];
  game: GameRuntime | null;
  /** Background music volume on TV screens (0–1) */
  tvMusic: number;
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
const MAX_TEAMS = 8;
/** A seat can be taken over by name only after its owner was gone this long */
export const TAKEOVER_AFTER_MS = 60_000;

/** What the server keeps of a session token: its hash, so a leaked state file opens no seat */
export const tokenKey = (token: string): string => createHash('sha256').update(token).digest('hex');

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
  /** At most this many rooms at once */
  maxRooms?: number;
  /** Public id for a new player; random. Tests make it predictable. */
  newPlayerId?: (token: string) => PlayerId;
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
  private readonly maxRooms: number;
  private readonly newPlayerId: (token: string) => PlayerId;

  constructor(opts: RoomManagerOptions) {
    this.games = opts.games;
    this.out = opts.outbox;
    this.clock = opts.clock ?? realClock;
    this.emptyRoomTtlMs = opts.emptyRoomTtlMs ?? 30 * 60 * 1000;
    this.maxRooms = opts.maxRooms ?? 300;
    this.newPlayerId = opts.newPlayerId ?? (() => randomUUID());
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  all(): Room[] {
    return [...this.rooms.values()];
  }

  // ── Lobby ─────────────────────────────────────────────────────────────────

  /** token: the device's secret session token. Answers with the new player's public id. */
  create(token: string, rawName: unknown, rawAvatar?: unknown): Result<{ code: string; playerId: PlayerId }> {
    const name = cleanName(rawName);
    if (!name) return fail('invalid_name');
    if (this.rooms.size >= this.maxRooms) return fail('too_many_rooms');
    const code = this.newCode();
    const id = this.newPlayerId(token);
    const room: Room = {
      code,
      admins: [id],
      status: 'lobby',
      gameId: null,
      config: null,
      players: [{ id, key: tokenKey(token), name, avatar: isAvatar(rawAvatar) ? rawAvatar : defaultAvatar(name), online: true, offlineSince: null, spectator: false }],
      teams: [],
      tvMusic: 0.5,
      game: null,
      emptySince: null,
    };
    this.rooms.set(code, room);
    this.out.log(code, 'room', `created by ${name}`);
    this.out.changed(code);
    return { ok: true, code, playerId: id };
  }

  /**
   * Join or rejoin. Same token → back in your seat. Name of a player who has been offline for
   * TAKEOVER_AFTER_MS → take over that seat (it is bound to your token from now on, the old
   * device loses it). Name of a player who is online or only just went away → refused.
   */
  join(token: string, rawCode: unknown, rawName: unknown, rawAvatar?: unknown): Result<{ code: string; playerId: PlayerId }> {
    const room = typeof rawCode === 'string' ? this.get(rawCode.trim()) : undefined;
    if (!room) return fail('room_not_found');
    const name = cleanName(rawName);
    if (!name) return fail('invalid_name');

    const key = tokenKey(token);
    const own = room.players.find(p => p.key === key);
    const namesake = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (own) {
      if (namesake && namesake !== own) return fail('name_taken');
      own.name = name;
      if (isAvatar(rawAvatar)) this.pick(own, rawAvatar);
      this.setOnline(room, own, true);
      return { ok: true, code: room.code, playerId: own.id };
    }
    if (namesake) {
      if (namesake.online) return fail('name_taken');
      const waited = this.clock.now() - (namesake.offlineSince ?? 0);
      if (waited < TAKEOVER_AFTER_MS) {
        return fail('name_just_left', { name: namesake.name, seconds: Math.ceil((TAKEOVER_AFTER_MS - waited) / 1000) });
      }
      this.out.log(room.code, 'room', `${name}'s seat was taken over by another device`);
      namesake.key = key;
      if (isAvatar(rawAvatar)) this.pick(namesake, rawAvatar);
      this.setOnline(room, namesake, true);
      return { ok: true, code: room.code, playerId: namesake.id };
    }
    if (room.players.length >= MAX_PLAYERS_PER_ROOM) return fail('room_full');
    const spectator = room.status !== 'lobby';
    const id = this.newPlayerId(token);
    room.players.push({ id, key, name, avatar: isAvatar(rawAvatar) ? rawAvatar : defaultAvatar(name), online: true, offlineSince: null, spectator });
    this.out.log(room.code, 'room', `${name} joined${spectator ? ' (spectator)' : ''}`);
    this.touch(room);
    this.out.changed(room.code);
    return { ok: true, code: room.code, playerId: id };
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

  setAvatar(code: string, by: PlayerId, avatar: unknown): Result {
    const room = this.get(code);
    const player = room?.players.find(p => p.id === by);
    if (!room || !player) return fail('not_in_room');
    if (!isAvatar(avatar)) return fail('invalid_avatar');
    this.pick(player, avatar);
    this.out.changed(room.code);
    return { ok: true };
  }

  setSelfie(code: string, by: PlayerId, dataUrl: unknown): Result {
    const room = this.get(code);
    const player = room?.players.find(p => p.id === by);
    if (!room || !player) return fail('not_in_room');
    const selfie = readSelfie(dataUrl);
    if (!selfie) return fail('invalid_avatar');
    player.selfie = selfie;
    player.avatar = `selfie:${selfie.id}`;
    this.out.changed(room.code);
    return { ok: true };
  }

  /** A player's picture by its random id; gone as soon as the player or the room is */
  selfie(id: string): Buffer | null {
    for (const room of this.rooms.values()) {
      const found = room.players.find(p => p.selfie?.id === id);
      if (found) return Buffer.from(found.selfie!.data, 'base64');
    }
    return null;
  }

  setTvMusic(code: string, by: PlayerId, volume: unknown): Result {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    const v = Number(volume);
    if (!Number.isFinite(v)) return fail('invalid_value');
    room.tvMusic = Math.min(1, Math.max(0, Math.round(v * 100) / 100));
    this.out.changed(room.code);
    return { ok: true };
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

  // ── Teams (lobby only; everyone manages their own team) ───────────────────

  createTeam(code: string, by: PlayerId, rawName: unknown): Result {
    const room = this.lobbyMember(code, by);
    if ('ok' in room) return room;
    const name = cleanName(rawName);
    if (!name) return fail('invalid_team_name');
    if (room.teams.some(t => t.name.toLowerCase() === name.toLowerCase())) return fail('team_name_taken');
    if (room.teams.length >= MAX_TEAMS) return fail('too_many_teams', { max: MAX_TEAMS });
    this.dropFromTeams(room, by);
    room.teams.push({ id: randomUUID().slice(0, 8), name, playerIds: [by] });
    this.out.changed(room.code);
    return { ok: true };
  }

  joinTeam(code: string, by: PlayerId, teamId: unknown): Result {
    const room = this.lobbyMember(code, by);
    if ('ok' in room) return room;
    const team = room.teams.find(t => t.id === teamId);
    if (!team) return fail('team_not_found');
    if (team.playerIds.includes(by)) return { ok: true };
    this.dropFromTeams(room, by);
    team.playerIds.push(by);
    this.out.changed(room.code);
    return { ok: true };
  }

  leaveTeam(code: string, by: PlayerId): Result {
    const room = this.lobbyMember(code, by);
    if ('ok' in room) return room;
    this.dropFromTeams(room, by);
    this.out.changed(room.code);
    return { ok: true };
  }

  private lobbyMember(code: string, by: PlayerId): Room | ({ ok: false } & ErrorMessage) {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.players.some(p => p.id === by)) return fail('not_in_room');
    if (room.status === 'playing') return fail('game_running');
    return room;
  }

  /** Remove a player from every team; empty teams disappear */
  private dropFromTeams(room: Room, playerId: PlayerId): void {
    for (const t of room.teams) t.playerIds = t.playerIds.filter(id => id !== playerId);
    room.teams = room.teams.filter(t => t.playerIds.length > 0);
  }

  /** Open rooms for the start page: someone is connected */
  summaries(): RoomSummary[] {
    return this.all()
      .filter(r => r.players.some(p => p.online))
      .map(r => ({
        code: r.code,
        gameId: r.gameId,
        status: r.status,
        host: r.players.find(p => p.id === r.admins[0])?.name ?? r.players[0]?.name ?? '',
        players: r.players.length,
        online: r.players.filter(p => p.online).length,
      }));
  }

  /** Change config from game server code (e.g. after a login), bypassing the admin check */
  updateConfig(code: string, gameId: string, update: (config: unknown) => unknown): Result {
    const room = this.get(code);
    if (!room || room.gameId !== gameId) return fail('room_not_found');
    const checked = this.plugin(room).validateConfig(update(structuredClone(room.config)));
    if ('error' in checked) return fail(checked.error);
    room.config = checked.config;
    this.out.changed(room.code);
    this.prepare(room);
    return { ok: true };
  }

  /** Let the game get ready for its config (e.g. load a deck) before anyone presses start */
  private prepare(room: Room): void {
    const plugin = this.plugin(room);
    if (!plugin.prepare) return;
    try {
      plugin.prepare(structuredClone(room.config), {
        room: room.code,
        player: room.admins[0],
        admin: true,
        log: (area, message) => this.out.log(room.code, area, message),
      });
    } catch (err) {
      this.out.log(room.code, 'game', `prepare failed: ${err}`);
    }
  }

  /** Action from game server code (HTTP route, external callback) into the running game */
  systemDispatch(code: string, gameId: string, action: unknown): Result {
    const room = this.get(code);
    if (!room || room.gameId !== gameId) return fail('room_not_found');
    if (room.status !== 'playing' || !room.game) return fail('no_game_running');
    return this.dispatch(room, 'system', action);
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
  async settingsRequest(code: string, by: PlayerId | 'tv', request: unknown): Promise<Result<{ data: unknown }>> {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (by !== 'tv' && !room.players.some(p => p.id === by)) return fail('not_in_room');
    if (!room.gameId) return fail('no_game_selected');
    const plugin = this.plugin(room);
    if (!plugin.settingsRequest) return fail('not_allowed');
    try {
      const data = await plugin.settingsRequest(structuredClone(room.config), request, {
        room: room.code,
        player: by,
        admin: by !== 'tv' && room.admins.includes(by),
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
    this.prepare(room);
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
    this.prepare(room);
    return { ok: true };
  }

  async start(code: string, by: PlayerId): Promise<Result> {
    const room = this.get(code);
    if (!room) return fail('room_not_found');
    if (!room.admins.includes(by)) return fail('not_admin');
    if (this.starting.has(room.code)) return fail('game_starting');
    if (room.status === 'playing') return fail('game_running');
    if (!room.gameId) return fail('no_game_selected');
    const plugin = this.plugin(room);
    const checked = plugin.validateConfig(room.config);
    if ('error' in checked) return fail(checked.error);
    const teams = plugin.meta.teams ? room.teams.filter(t => t.playerIds.length > 0) : [];
    const teamOf = (id: PlayerId) => teams.find(t => t.playerIds.includes(id))?.id ?? null;
    if (teams.length > 0 && room.players.some(p => !teamOf(p.id))) return fail('not_everyone_in_team');
    const seats: SeatInfo[] = room.players.map(p => ({ id: p.id, name: p.name, teamId: teamOf(p.id) }));
    if (seats.length < plugin.meta.minPlayers) return fail('too_few_players', { min: plugin.meta.minPlayers });
    if (seats.length > plugin.meta.maxPlayers) return fail('too_many_players', { max: plugin.meta.maxPlayers });

    this.starting.add(room.code);
    this.out.changed(room.code);
    let seed = randomInt(0, 2 ** 32);
    const random = () => {
      const r = nextRandom(seed);
      seed = r.seed;
      return r.value;
    };
    try {
      const state = await plugin.setup(seats, checked.config, {
        room: room.code,
        teams: teams.length > 0 ? structuredClone(teams) : null,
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
      this.out.changed(room.code);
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
      room: room.code,
      admins: [...room.admins],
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
      teams: structuredClone(room.teams),
      status: room.status,
      gameId: room.gameId,
      config: room.config,
      players: room.players.map(({ id, name, avatar, online, spectator }) => ({ id, name, avatar, online, spectator })),
      observers,
      tvMusic: room.tvMusic,
      starting: this.starting.has(room.code),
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

  /** Rooms as plain data, for the state file. Holds token hashes: never send it to a client. */
  snapshot(): Room[] {
    return this.all().map(room => structuredClone(room));
  }

  /**
   * Take rooms from the state file: everyone counts as offline until their browser reconnects.
   * A room that was already empty keeps its clock and is dropped once that ran out.
   */
  restore(rooms: Room[]): void {
    const now = this.clock.now();
    for (const room of rooms) {
      if (!Array.isArray(room.teams)) room.teams = [];
      if (typeof room.tvMusic !== 'number') room.tvMusic = 0.5;
      for (const p of room.players) {
        if (!isAvatar(p.avatar) && !(p.selfie && p.avatar === `selfie:${p.selfie.id}`)) this.pick(p, defaultAvatar(p.name));
        // Saved before ids and tokens were split: the id was the token
        if (typeof p.key !== 'string') p.key = tokenKey(p.id);
        // Online until now: the owners get their minute to come back before anyone takes over
        p.offlineSince = p.online || typeof p.offlineSince !== 'number' ? now : p.offlineSince;
        p.online = false;
      }
      // Saved from a version with a single owner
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
      const emptySince = typeof room.emptySince === 'number' ? Math.min(room.emptySince, now) : now;
      const left = emptySince + this.emptyRoomTtlMs - now;
      if (left <= 0 || this.rooms.has(room.code)) continue;
      room.emptySince = emptySince;
      this.rooms.set(room.code, room);
      if (room.game && room.status === 'playing') {
        for (const [id, timer] of Object.entries(room.game.timers)) this.schedule(room, id, timer.at, timer.action);
      }
      this.scheduleDelete(room.code, left);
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

  private pick(player: Room['players'][number], avatar: string): void {
    player.avatar = avatar;
    delete player.selfie;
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
    player.offlineSince = online ? null : this.clock.now();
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
    this.dropFromTeams(room, playerId);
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
    for (const plugin of this.games.values()) {
      try { plugin.server?.roomDeleted?.(code); } catch (err) { this.out.log(code, 'game', `roomDeleted failed: ${err}`); }
    }
    this.out.log(code, 'room', 'deleted');
    this.out.deleted(code);
  }
}

export const newSessionId = (): string => randomUUID();
