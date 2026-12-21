import type { PlayerId } from '@games/shared';

/*
 * Hitster: a song plays, the player on turn puts it into their timeline by release year.
 * Rules follow hitster-online (Apache-2.0, see ../NOTICE).
 */

export type GameMode = 'original' | 'pro' | 'expert' | 'cooperative';

export interface Card {
  trackId: string;
  title: string;
  artist: string;
  releaseYear: number;
  /** Spotify track page */
  previewUrl: string;
  /** 30 s MP3 when known */
  streamUrl?: string | null;
  albumArt: string;
  genres?: string[];
}

export interface HitsterConfig {
  /** Decade ("80s"), genre / topic ("Schlager") or a Spotify playlist link; '' = hits of all decades */
  source: string;
  mode: GameMode;
  cardsToWin: number;
  /** Seconds to place before the turn is skipped; null = no limit */
  turnSeconds: number | null;
  tokensEnabled: boolean;
}

export const CARDS_TO_WIN = { min: 1, max: 30, default: 6 } as const;
export const TURN_SECONDS_OPTIONS = [30, 60, 90, 120, 180, null] as const;
export const STARTING_TOKENS: Record<GameMode, number> = { original: 2, pro: 5, expert: 3, cooperative: 5 };
export const MAX_TOKENS = 5;
/** Time for the others to challenge after a card was placed (counted down on every screen) */
export const CHALLENGE_MS = 3_000;
export const REVEAL_MS = 5_000;
/** Wait for an offline player on turn before skipping them */
export const OFFLINE_WAIT_MS = 15_000;
/** Turns missed while offline before leaving the turn order */
export const MAX_MISSED = 2;
/** Audio starts this long after the turn is ready, so every device starts together */
export const PLAY_DELAY_MS = 600;
export const LOG_MAX = 50;
export const COOP = 'cooperative';

/** Owner of a timeline and coins: a player, a team, or everyone (cooperative) */
export interface Entity {
  id: string;
  name: string;
  members: PlayerId[];
}

export type TurnPhase = 'waiting' | 'place' | 'challenge' | 'flip';

export interface TurnResult {
  correct: boolean;
  /** The card counts (correct, and named in Pro / Expert) */
  kept: boolean;
  /** Where the card belongs */
  position: number;
  timedOut: boolean;
  bought: boolean;
  /** Challengers (player ids): stole the card / lost a coin */
  stole: PlayerId[];
  lostCoin: PlayerId[];
}

export interface Turn {
  seq: number;
  /** Bumped on every (re)start of the turn's audio; async audio results carry it */
  audioSeq: number;
  /** Spotify device playing the full song, null when the turn uses previews */
  speaker?: string | null;
  /** Songs drawn again this turn because Spotify couldn't play them */
  replaced: number;
  /** Turn-order entry: player id, or team id in team mode */
  activeId: string;
  phase: TurnPhase;
  card: Card | null;
  /** undefined while loading, null when there is no preview */
  streamUrl?: string | null;
  /** Server time the preview starts */
  playAt?: number;
  deadline: number | null;
  position?: number;
  challengeEnds?: number;
  challengers: PlayerId[];
  named: boolean;
  /** Last guess of the player on turn (for the reveal) */
  guess?: { title: string; artist: string; year?: number };
  result?: TurnResult;
  /** Server time the next turn starts (flip) */
  nextAt?: number;
  /** Server time the turn's audio was last (re)started — to spot a result lost in a restart */
  audioAt?: number;
  /** MusicBrainz answered for the card in play (a year or "unknown song") */
  yearChecked?: boolean;
  /** The year lookup couldn't ask MusicBrainz once and was tried again */
  yearRetried?: boolean;
}

export type LogEvent =
  | { event: 'placed'; who: string; seconds: number }
  | { event: 'challenged'; who: string }
  | { event: 'revealed'; who: string; title: string; artist: string; year: number; kept: boolean }
  | { event: 'challenge_won'; who: string; placer: string }
  | { event: 'challenge_lost'; who: string; placer: string }
  | { event: 'skipped'; who: string; coins: number }
  | { event: 'bought'; who: string; coins: number }
  | { event: 'named'; who: string; result: 'counts' | 'gained' | 'max' | 'wrong' }
  | { event: 'turn_skipped'; who: string; reason: 'offline' | 'timeout' | 'bought' }
  | { event: 'left'; who: string }
  | { event: 'spotify_fallback'; device: string }
  | { event: 'song_replaced'; device: string };

/** Per timeline owner, for the streak pill and the end screen */
export interface EntityStats {
  turns: number;
  kept: number;
  streak: number;
  bestStreak: number;
  /** Cards taken from others by challenging */
  steals: number;
  /** Songs named right */
  named: number;
}

export type LogEntry = LogEvent & { id: number };

export interface HitsterState {
  config: HitsterConfig;
  players: Array<{ id: PlayerId; name: string; teamId: string | null }>;
  teams: boolean;
  entities: Record<string, Entity>;
  timelines: Record<string, Card[]>;
  tokens: Record<string, number>;
  turnOrder: string[];
  turnIndex: number;
  deck: Card[];
  turn: Turn | null;
  pendingSkips: string[];
  missed: Record<PlayerId, number>;
  offline: PlayerId[];
  log: LogEntry[];
  logSeq: number;
  stats: Record<string, EntityStats>;
  over: boolean;
  /** Entity id, or null (cooperative loss / nobody) */
  winner: string | null;
}

export type HitsterAction =
  | { type: 'place'; position: number; guess?: { title: string; artist: string; year?: number } }
  | { type: 'challenge' }
  | { type: 'skip' }
  | { type: 'buy' }
  /** system only */
  | { type: 'timeout'; seq: number }
  | { type: 'offline_skip'; seq: number }
  | { type: 'resolve'; seq: number }
  | { type: 'next'; seq: number }
  | { type: 'audio'; seq: number; audioSeq: number; streamUrl: string | null }
  | { type: 'speaker'; seq: number; audioSeq: number; ok: boolean; deviceName: string; error?: string }
  | { type: 'verify'; seq: number; audioSeq: number; verdict: 'ok' | 'other' | 'not_playing' | 'unknown' }
  /** Audio settings changed mid-turn (mode, device, unlink) */
  | { type: 'audio_changed' }
  | { type: 'noop' }
  /** `unknown`: MusicBrainz couldn't be asked (throttled, offline) — not an answer */
  | { type: 'year'; seq: number; trackId: string; year: number | null; unknown?: boolean };

export interface EntityView {
  id: string;
  name: string;
  members: PlayerId[];
  cards: Card[];
  tokens: number;
  offline: boolean;
  /** Still in the turn order */
  playing: boolean;
  stats: EntityStats;
}

/** The card in play as a seat may see it: the song only after the flip */
export interface TurnView {
  seq: number;
  audioSeq: number;
  speaker?: string | null;
  activeId: string;
  /** Timeline the card goes into */
  entityId: string;
  phase: TurnPhase;
  streamUrl?: string | null;
  playAt?: number;
  deadline: number | null;
  position?: number;
  challengeEnds?: number;
  challengers: PlayerId[];
  named: boolean;
  /** Blurred cover, for the players on turn only */
  albumArt?: string;
  card?: Card;
  guess?: Turn['guess'];
  result?: TurnResult;
  nextAt?: number;
}

export interface HitsterView {
  config: HitsterConfig;
  entities: EntityView[];
  turnOrder: string[];
  turn: TurnView | null;
  deckLeft: number;
  log: LogEntry[];
  over: boolean;
  winner: string | null;
  /** The viewer's entity (team / own / cooperative), null on the TV */
  myEntity: string | null;
}

export type SettingsRequest =
  | { type: 'preview'; source: string }
  | { type: 'search'; query: string }
  | { type: 'status' };

export type Lang = 'de' | 'en';

/** A Spotify Connect device of the linked account */
export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
}

export type AudioMode = 'previews' | 'spotify';

/** Audio set-up of a room, as the settings / audio sheet shows it (no tokens) */
export interface AudioStatus {
  /** Spotify Connect is set up on this server */
  configured: boolean;
  mode: AudioMode;
  account: string | null;
  deviceId: string | null;
  deviceName: string | null;
  /** The asking player may change it (admin, or who linked the account) */
  canManage: boolean;
  /** Path of the login page (opens in a new tab) */
  loginUrl: string | null;
}

export interface PlaylistHit {
  id: string;
  name: string;
  owner: string;
  image: string | null;
  tracks: number;
  url: string;
}

export interface PreviewTrack {
  title: string;
  artist: string;
  year: number;
  albumArt: string;
  streamUrl: string | null;
}
