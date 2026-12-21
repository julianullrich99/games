import type { RoomInfo } from './protocol';

/*
 * The contract between the platform and a game.
 *
 * A game is a package under games/<id> with a server part (GamePlugin) and a client part
 * (ClientGame). The platform owns rooms, players, sockets, timers and the restart handoff;
 * the game owns its rules and what each seat may see.
 *
 * Game state, actions, views and config must be plain JSON: the platform copies state with
 * structuredClone, sends views over Socket.io and writes state to the handoff file.
 */

export type PlayerId = string;
export type Viewer = PlayerId | 'tv' | 'spectator';

export interface SeatInfo {
  id: PlayerId;
  name: string;
  /** Set when the room plays in teams (only for games with meta.teams) */
  teamId: string | null;
}

export interface TeamInfo {
  id: string;
  name: string;
  playerIds: PlayerId[];
}

export interface GameMeta {
  minPlayers: number;
  maxPlayers: number;
  /** Has a TV view worth opening on a big screen */
  tv: boolean;
  /** Can be played in teams; the lobby then offers team building */
  teams?: boolean;
}

/** Thrown from onAction to reject an action. `code` is a message key of the game (or platform). */
export class GameError extends Error {
  constructor(public code: string, public params?: Record<string, string | number>) {
    super(code);
    this.name = 'GameError';
  }
}

export interface SetupContext {
  /** Room code */
  room: string;
  /** Teams with at least one player, or null when the room plays without teams */
  teams: TeamInfo[] | null;
  now: number;
  random(): number;
  log(area: string, message: string): void;
}

export interface SettingsContext {
  room: string;
  /** Asking player, or 'tv' for an observer screen */
  player: PlayerId | 'tv';
  /** The asking player is an admin (may change settings) */
  admin: boolean;
  log(area: string, message: string): void;
}

/** Request / response for a game's own HTTP routes under /api/games/<id>/ */
export interface GameHttpRequest {
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  body: unknown;
  /** e.g. https://games.example.org (behind the proxy), for redirect URIs */
  origin: string;
}
export interface GameHttpResponse {
  status(code: number): GameHttpResponse;
  json(data: unknown): void;
  html(markup: string): void;
  redirect(url: string): void;
  /** Raw bytes (e.g. audio), cached by the browser for `maxAgeSeconds` */
  send(body: Uint8Array, type: string, maxAgeSeconds?: number): void;
}
export type GameHttpHandler = (req: GameHttpRequest, res: GameHttpResponse) => void | Promise<void>;

/** What the platform offers a game's server code outside of a single action */
export interface GameServerApi {
  /** Register a route under /api/games/<gameId><path>, e.g. '/spotify/callback' */
  route(method: 'get' | 'post', path: string, handler: GameHttpHandler): void;
  /** Send an action (by: 'system') into the running game of a room */
  dispatch(code: string, action: unknown): { ok: boolean; code?: string };
  /** Change a room's lobby config from outside (e.g. after a login); goes through validateConfig */
  updateConfig(code: string, update: (config: unknown) => unknown): { ok: boolean; code?: string };
  /** Room info, or null when the room is gone or plays another game */
  room(code: string): RoomInfo | null;
  log(code: string, area: string, message: string): void;
}

export interface GameServerHooks {
  /** Once at server start */
  init?(api: GameServerApi): void;
  /** Runtime data that is not game state (e.g. per-room logins): saved in the restart handoff */
  saveRuntime?(): unknown;
  restoreRuntime?(data: unknown): void;
  /** A room was deleted: drop its runtime data */
  roomDeleted?(code: string): void;
}

export interface GameContext<A> {
  /** Room code (e.g. to look up runtime data of the game's server part) */
  room: string;
  /** Admins of the room right now (e.g. for host-only actions) */
  admins: readonly PlayerId[];
  /** Server time (Unix ms) for this action. Use this, never Date.now(). */
  now: number;
  /** Seeded per room and kept across restarts. Use this, never Math.random(). */
  random(): number;
  /** Fire `action` (as by: 'system') in `inMs`. Same id replaces a pending timer. Survives restarts. */
  schedule(id: string, inMs: number, action: A): void;
  cancel(id: string): void;
  /** Something every device should do at the same moment (play a sound, start a countdown). Not stored. */
  cue(kind: string, inMs?: number, data?: unknown): void;
  /** Async side effect; its result comes back as an action (by: 'system'). Lost on restart. */
  run<T>(task: () => Promise<T>, then: (result: T | Error) => A): void;
  log(area: string, message: string): void;
}

export type PlayerChange = 'online' | 'offline' | 'left';

export interface GameResult {
  /** Player ids in final order, best first; ties share a place */
  ranking: Array<{ id: PlayerId; place: number; score?: number }>;
}

export interface GamePlugin<S = unknown, A = unknown, C = unknown, V = unknown> {
  id: string;
  meta: GameMeta;
  defaultConfig: C;
  /** Clean up config from the client: the usable config, or a message key for the error. */
  validateConfig(config: unknown): { config: C } | { error: string };
  setup(players: SeatInfo[], config: C, ctx: SetupContext): S | Promise<S>;
  /**
   * Optional: questions from the game's settings screen that need the server, e.g. "search
   * playlists" or "preview this deck". Answers go back only to the asking client. Throw GameError
   * to refuse. Config changes still go through validateConfig.
   */
  settingsRequest?(config: C, request: unknown, ctx: SettingsContext): unknown | Promise<unknown>;
  /** Optional: config was picked or changed in the lobby; start slow work early (fire and forget) */
  prepare?(config: C, ctx: SettingsContext): void;
  /** Optional: server-wide hooks (HTTP routes, runtime data outside game state) */
  server?: GameServerHooks;
  /** Optional: runs right after setup with a full context, e.g. to start the first timer. */
  start?(state: S, ctx: GameContext<A>): S;
  /**
   * Apply one action. `state` is a private copy: mutate it or return a new object.
   * `by` is the acting player, or 'system' for scheduled / async results.
   */
  onAction(state: S, by: PlayerId | 'system', action: A, ctx: GameContext<A>): S;
  /** A player went offline, came back, or left / was kicked. */
  onPlayerChange?(state: S, player: PlayerId, change: PlayerChange, ctx: GameContext<A>): S;
  /** What one seat may see. Hidden information is removed here and nowhere else. */
  viewFor(state: S, viewer: Viewer): V;
  /** Whether this player is expected to act now (drives the shared-phone switcher). */
  needsAction?(state: S, player: PlayerId): boolean;
  /** Set once the game is over. */
  result(state: S): GameResult | null;
}

/** Erases the type parameters so plugins with different types fit in one registry. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGamePlugin = GamePlugin<any, any, any, any>;

export function defineGame<S, A, C, V>(plugin: GamePlugin<S, A, C, V>): GamePlugin<S, A, C, V> {
  return plugin;
}
