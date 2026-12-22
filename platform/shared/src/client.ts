import type { ComponentType, LazyExoticComponent } from 'react';
import type { PlayerId, GameResult } from './plugin';
import type { CueMessage, Lang, PlayerInfo } from './protocol';

export type TParams = Record<string, string | number>;
/** Looks up a game key first (`<gameId>.<key>`), then a platform key. */
export type TFunction = (key: string, params?: TParams) => string;

export interface GameUiProps<V = unknown, A = unknown> {
  view: V;
  /** Resolves with null when accepted, or the translated error text */
  send: (action: A) => Promise<string | null>;
  /** Acting seat on this device; null on the TV and for spectators */
  me: PlayerId | null;
  players: PlayerInfo[];
  result: GameResult | null;
  t: TFunction;
  lang: Lang;
  /** Current server time (Unix ms), for deadlines in the view */
  serverTime: () => number;
  /** This device's sound (shared, gesture-unlocked, respects the device mute) */
  audio: GameAudio;
  /** Goes to the server log as `[ROOM] client <name> <area>: message` (playback problems etc.) */
  log: (area: string, message: string) => void;
  /** Ask the game's server part (GamePlugin.settingsRequest), also during the game and from the TV */
  request: <R = unknown>(request: unknown) => Promise<{ ok: true; data: R } | { ok: false; error: string }>;
  /** Seat is an admin of the room */
  admin: boolean;
  /** Subscribe to synced cues; returns unsubscribe. `delayMs` is when to fire, already clock-corrected. */
  onCue: (handler: (cue: CueMessage, delayMs: number) => void) => () => void;
  /**
   * The other players sharing this device (not `me`, no spectators). Lets a game offer an
   * action to them right where it happens (e.g. a challenge) instead of a seat switch.
   */
  otherSeats: Array<{ id: PlayerId; name: string }>;
  /** Like `send`, for one of `otherSeats` */
  sendAs: (seat: PlayerId, action: A) => Promise<string | null>;
}

/**
 * The game's settings screen. It gets the whole screen below the platform's header (title +
 * "Done"), so it can have its own tabs, steps, search, previews, etc.
 */
export type SoundEffect = 'chime' | 'success' | 'fail' | 'tick' | 'fanfare';

export interface GameAudio {
  /** Play a URL `delayMs` from now (pass a cue's delay to stay in sync across devices) */
  play(url: string, opts?: { delayMs?: number; offsetS?: number }): void;
  stop(): void;
  /** Short built-in sound */
  effect(kind: SoundEffect, delayMs?: number): void;
  muted(): boolean;
  /** The shared, gesture-unlocked AudioContext, for games that make their own sound */
  context(): AudioContext | null;
  /** The game plays its own music: the platform's background music steps back while on */
  ownMusic(on: boolean): void;
  /** Music volume of this device, 0–1 (the TV follows the room's setting) */
  musicVolume(): number;
  /** Mute or music volume changed */
  onChange(fn: () => void): () => void;
}

export interface GameSettingsProps<C = unknown> {
  config: C;
  /** Admins only (others get readOnly). Resolves with null when saved, or the translated error. */
  onChange: (config: C) => Promise<string | null>;
  readOnly: boolean;
  /** Ask the game's server part (GamePlugin.settingsRequest), e.g. to search or preview something */
  request: <R = unknown>(request: unknown) => Promise<{ ok: true; data: R } | { ok: false; error: string }>;
  players: PlayerInfo[];
  t: TFunction;
  lang: Lang;
}

/** Short summary of the current settings on the lobby card, e.g. "8 rounds · 30 s" */
export interface GameSettingsSummaryProps<C = unknown> {
  config: C;
  t: TFunction;
  lang: Lang;
}

type Component<P> = ComponentType<P> | LazyExoticComponent<ComponentType<P>>;

export interface ClientGame<V = unknown, A = unknown, C = unknown> {
  id: string;
  /** Messages under this game's namespace. Must contain `name` and `tagline`. */
  messages: Record<Lang, Record<string, string>>;
  Game: Component<GameUiProps<V, A>>;
  /** Defaults to Game with me = null */
  Tv?: Component<GameUiProps<V, A>>;
  Settings?: Component<GameSettingsProps<C>>;
  SettingsSummary?: Component<GameSettingsSummaryProps<C>>;
  /** The game shows its own end screen; the platform then leaves out its ranking */
  ownResult?: boolean;
  /** The game's phone screen starts at the very top and leaves the right corner (56 px) free for the platform's menu button */
  ownTop?: boolean;
}

/** Erases the type parameters for the registry. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyClientGame = ClientGame<any, any, any>;
