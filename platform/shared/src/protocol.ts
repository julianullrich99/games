import type { PlayerId, GameResult } from './plugin';

export type Lang = 'de' | 'en';
export type RoomStatus = 'lobby' | 'playing' | 'ended';

export interface PlayerInfo {
  id: PlayerId;
  name: string;
  avatar: string;
  online: boolean;
  /** Joined while a game was running: watches until the next one */
  spectator: boolean;
}

/** Room as every member sees it */
export interface RoomInfo {
  code: string;
  /** Players who run the room; the first one opened it. Never empty. */
  admins: PlayerId[];
  status: RoomStatus;
  /** null until an admin picks a game */
  gameId: string | null;
  config: unknown;
  players: PlayerInfo[];
  /** Teams built in the lobby (only offered when the game supports teams) */
  teams: Array<{ id: string; name: string; playerIds: PlayerId[] }>;
  observers: number;
  /** Background music volume of the room's TV screens (0–1), set by an admin */
  tvMusic: number;
  /** An admin pressed start and the game is getting ready (e.g. loading a playlist) */
  starting: boolean;
}

/** One line in the list of open rooms on the start page */
export interface RoomSummary {
  code: string;
  gameId: string | null;
  status: RoomStatus;
  host: string;
  players: number;
  online: number;
}

export interface GameViewMessage {
  view: unknown;
  needsAction: boolean;
  result: GameResult | null;
  /** Server clock when sent, so clients can show server deadlines */
  serverNow: number;
}

export interface CueMessage {
  kind: string;
  data: unknown;
  /** Server time the cue fires at; compare with serverNow, never with the device clock */
  playAt: number;
  serverNow: number;
}

export interface ErrorMessage {
  /** Message key: platform keys are plain ('room_not_found'), game keys are the game's own */
  code: string;
  params?: Record<string, string | number>;
}

export type Ack<T = object> = (res: ({ ok: true } & T) | ({ ok: false } & ErrorMessage)) => void;

export interface SocketAuth {
  /** Secret session token of one seat on this device. Never the public player id. */
  sessionId: string;
}

export interface ClientToServerEvents {
  'room:create': (req: { name: string; avatar?: string }, ack: Ack<{ code: string; playerId: PlayerId }>) => void;
  'room:join': (req: { code: string; name: string; avatar?: string }, ack: Ack<{ code: string; playerId: PlayerId }>) => void;
  'room:observe': (req: { code: string }, ack: Ack) => void;
  'room:leave': () => void;
  'room:kick': (req: { playerId: PlayerId }) => void;
  'team:create': (req: { name: string }, ack: Ack) => void;
  'team:join': (req: { teamId: string }, ack: Ack) => void;
  'team:leave': (ack: Ack) => void;
  /** Change your own avatar: one of AVATARS, or a selfie as a JPEG data URL (avatars.ts) */
  'room:avatar': (req: { avatar: string } | { selfie: string }, ack: Ack) => void;
  /** Admin: background music volume on the TV screens */
  'room:tv-music': (req: { volume: number }, ack: Ack) => void;
  'room:admin': (req: { playerId: PlayerId; admin: boolean }, ack: Ack) => void;
  'game:settings-request': (req: { request: unknown }, ack: Ack<{ data: unknown }>) => void;
  'game:select': (req: { gameId: string }, ack: Ack) => void;
  'game:config': (req: { config: unknown }, ack: Ack) => void;
  'game:start': (ack: Ack) => void;
  /** Owner: back to the lobby (ends a running game) */
  'game:end': () => void;
  'game:action': (req: { action: unknown }, ack: Ack) => void;
  'debug:log': (req: { area: string; message: string }) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomInfo) => void;
  /** You are no longer in the room (kicked, or you left from another tab) */
  'room:kicked': () => void;
  /** The room was deleted */
  'room:closed': () => void;
  'game:view': (msg: GameViewMessage) => void;
  'game:cue': (msg: CueMessage) => void;
}

export interface GameListing {
  id: string;
  minPlayers: number;
  maxPlayers: number;
  tv: boolean;
  teams: boolean;
}
