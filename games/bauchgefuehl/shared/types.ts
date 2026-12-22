import type { PlayerId } from '@games/shared';

/*
 * Bauchgefühl: a show of rounds, each of one round type.
 *   scale  – Gradmesser: one player gives a one-word clue for a hidden spot on a scale, the others slide
 *   who    – Wer kennt wen?: a question about one player with four options; they pick, the others guess
 *   blitz  – Mehrheits-Blitz: five either/or questions, the majority scores (the last one: the minority)
 *   rank   – Ranking: sort five things; closeness to the group's order (or one player's order) scores
 */

export type RoundType = 'scale' | 'who' | 'blitz' | 'rank';
export const ROUND_TYPES: RoundType[] = ['scale', 'who', 'blitz', 'rank'];

export type Tempo = 'fast' | 'normal' | 'slow';
export const TEMPOS: Tempo[] = ['fast', 'normal', 'slow'];

export interface BgConfig {
  packs: string[];
  /** Number of rounds of the match */
  rounds: number;
  /** Round types in the mix (at least one) */
  types: RoundType[];
  tempo: Tempo;
  /** Ronny talks (clips play on the TV) */
  narrator: boolean;
}

export const LIMITS = { rounds: { min: 3, max: 12 } } as const;

/** Questions per round of a type (rank: the group's order, then one player's) */
export const PER_ROUND: Record<RoundType, number> = { scale: 2, who: 3, blitz: 5, rank: 2 };

/** Seconds players have to act, per tempo. Ronny and the explain cards read them from here. */
export const SECONDS: Record<Tempo, Record<RoundType | 'clue', number>> = {
  fast: { clue: 30, scale: 15, who: 15, blitz: 6, rank: 20 },
  normal: { clue: 40, scale: 20, who: 20, blitz: 8, rank: 30 },
  slow: { clue: 60, scale: 30, who: 30, blitz: 12, rank: 45 },
};

/** Shortest durations of the show's own moments (ms); they also last as long as Ronny talks */
export const MS = {
  opening: 7000,
  /** Round title, before the explanation or the first question */
  title: 4200,
  /** One explanation card without a voice: at least this, plus reading time */
  card: 2600,
  cardPerChar: 48,
  /** Gradmesser: flags drop in (plus a bit per flag), the target opens, the points */
  scaleFlags: 2600,
  perFlag: 220,
  scaleTarget: 4200,
  scalePoints: 4800,
  /** Wer kennt wen: the guesses, the search light and the answer, the points */
  whoGuesses: 3000,
  whoAnswer: 4600,
  whoPoints: 3800,
  blitz: 5200,
  /** Ranking: places 5–2, place 1, the points */
  rankPlace: 1900,
  rankFirst: 3400,
  rankPoints: 5200,
  announce: 4500,
  standings: 6500,
  awards: 8000,
  podium: 4200,
  drumroll: 3000,
  /** The comment waits this long, so it comes after the picture */
  scaleComment: 2300,
  whoComment: 2700,
  blitzComment: 1700,
  rankComment: 700,
  /** A clue giver who lost the connection gets this long to come back */
  giverBack: 12_000,
  /** At most one reaction per player in this time */
  react: 350,
  /** Grace after everyone is done */
  early: 900,
  /** Pause between two of Ronny's lines */
  gap: 350,
  /** Disconnected longer than this → inactive (not waited for, never in the spotlight) */
  away: 60_000,
} as const;

/** The last round counts this much */
export const FINALE_FACTOR = 2;

/** The game needs this many active players; fewer pause it */
export const MIN_ACTIVE = 2;
export const MIN_PLAYERS = 3;
export const MAX_CLUE = 24;

export const REACTIONS = ['clap', 'laugh', 'heart', 'snail', 'shock'] as const;
export type Reaction = (typeof REACTIONS)[number];

// ── Content ─────────────────────────────────────────────────────────────────

/** A word with its little picture (an emoji, printed in one ink) */
export interface Label { icon: string; text: string }

export interface ScaleItem { id: string; left: Label; right: Label }
export interface WhoItem { id: string; q: string; options: Label[] }
export interface BlitzItem { id: string; a: Label; b: Label }
export interface RankItem { id: string; q: string; items: Label[] }

export interface Items { scale: ScaleItem[]; who: WhoItem[]; blitz: BlitzItem[]; rank: RankItem[] }

/** A pack file: every entry is one line, "icon text | icon text" (see server/packs.ts) */
export interface Pack {
  id: string;
  name: string;
  description: string;
  scales: string[];
  who: string[];
  blitz: string[];
  rank: string[];
}

export interface PackInfo { id: string; name: string; description: string; counts: Record<RoundType, number> }

// ── State ───────────────────────────────────────────────────────────────────

/*
 * opening   title and welcome
 * intro     a round: beat 0 = its title, beats 1… = one explanation card each (first time only)
 * announce  something special before a question: 'minority' (last blitz question) or 'solo' (one player's order)
 * clue      Gradmesser: the clue giver types
 * answer    everyone acts
 * reveal    the payoff, in beats
 * standings after each round
 * ceremony  awards, then the podium from the bottom up
 * over      final ranking
 */
export type Phase = 'opening' | 'intro' | 'announce' | 'clue' | 'answer' | 'reveal' | 'standings' | 'ceremony' | 'over';
export type Announcement = 'minority' | 'solo';

type Points = Record<PlayerId, number>;

export interface ScaleData {
  kind: 'scale';
  item: ScaleItem;
  giver: PlayerId;
  /** Hidden spot, 0–100 */
  target: number;
  clue: string | null;
  guesses: Record<PlayerId, number>;
  locked: PlayerId[];
  points: Points;
}

export interface WhoData {
  kind: 'who';
  item: WhoItem;
  subject: PlayerId;
  /** Option index per player; the subject's own is the answer */
  picks: Record<PlayerId, number>;
  points: Points;
}

export type Side = 'a' | 'b';

export interface BlitzData {
  kind: 'blitz';
  item: BlitzItem;
  /** Last question of the round: the minority wins */
  minority: boolean;
  votes: Record<PlayerId, Side>;
  /** Side(s) that score */
  winner: Side | 'both' | 'none' | null;
  points: Points;
}

export interface RankData {
  kind: 'rank';
  item: RankItem;
  /** "Wie sortiert …?": this player's order is the solution */
  solo: PlayerId | null;
  /** Each player's order: item indexes, first = top. Drafts count when the time is up. */
  orders: Record<PlayerId, number[]>;
  locked: PlayerId[];
  solution: number[] | null;
  /** Average place per item (1–5), only for the group's order */
  average: number[] | null;
  points: Points;
}

export type RoundData = ScaleData | WhoData | BlitzData | RankData;

/** Counters for the awards at the end */
export interface Stats {
  scalePoints: number; scaleCount: number;
  whoRight: number;
  /** As the subject: guessers in all / right ones */
  seenOf: number; seenBy: number;
  majority: number; minority: number;
  rankPoints: number;
}

export type AwardId = 'oracle' | 'reader' | 'book' | 'riddle' | 'herd' | 'rebel' | 'sorter';
export interface Award { id: AwardId; player: PlayerId }

export interface BgState {
  config: BgConfig;
  players: Array<{ id: PlayerId; name: string }>;
  scores: Record<PlayerId, number>;
  /** Scores when the running round began (the standings show the movement) */
  before: Record<PlayerId, number>;
  stats: Record<PlayerId, Stats>;
  offline: Record<PlayerId, number>;
  away: PlayerId[];
  plan: RoundType[];
  round: number;
  step: number;
  phase: Phase;
  /** Step within a phase that shows things one after the other */
  beat: number;
  beats: number;
  /** Server time this phase or beat began (missing in rooms saved before) */
  phaseAt?: number;
  announce: Announcement | null;
  deadline: number | null;
  phaseMs: number | null;
  /** The clock of an input phase starts here (when Ronny has finished) */
  clockFrom: number | null;
  /** Bumped per phase and beat; older timers are ignored */
  seq: number;
  paused: { reason: 'host' | 'players'; at: number } | null;
  pool: Items;
  all: Items;
  used: string[];
  data: RoundData | null;
  /** How often each player was the clue giver / the subject */
  turns: Record<PlayerId, { scale: number; who: number; rank: number }>;
  lastStar: PlayerId | null;
  explained: Array<RoundType | 'solo'>;
  /** Lines of the running phase: replayed when a pause cut them off */
  speech: Array<NarrationClip & { start: number }>;
  talkUntil: number;
  recentLines: string[];
  /** Last reaction per player (rate limit) */
  reactAt: Record<PlayerId, number>;
  awards: Award[];
}

/** A spoken line, ready to play */
export interface NarrationClip {
  /** Audio file under /api/games/bauchgefuehl/voice/ */
  file: string;
  text: string;
  ms: number;
}

// ── Actions ─────────────────────────────────────────────────────────────────

/** `id` is the question the player saw: a late tap never counts for the next one */
export type BgAction =
  | { type: 'clue'; id: string; text: string }
  | { type: 'slide'; id: string; value: number; done: boolean }
  | { type: 'pick'; id: string; option: number }
  | { type: 'vote'; id: string; side: Side }
  | { type: 'order'; id: string; order: number[]; done: boolean }
  | { type: 'react'; kind: Reaction }
  | { type: 'host_next' }
  | { type: 'host_pause' }
  | { type: 'host_resume' }
  /** system */
  | { type: 'tick'; seq: number }
  | { type: 'away'; player: PlayerId };

// ── Views ───────────────────────────────────────────────────────────────────

export interface ScaleView {
  kind: 'scale';
  id: string;
  left: Label;
  right: Label;
  giver: PlayerId;
  clue: string | null;
  /** The clue giver sees it from the start, everyone else once it opens */
  target: number | null;
  mine: number | null;
  guesses: Record<PlayerId, number> | null;
  points: Points | null;
}

export interface WhoView {
  kind: 'who';
  id: string;
  /** With the player's name in it */
  q: string;
  options: Label[];
  subject: PlayerId;
  mine: number | null;
  answer: number | null;
  guesses: Record<PlayerId, number> | null;
  points: Points | null;
}

export interface BlitzView {
  kind: 'blitz';
  id: string;
  a: Label;
  b: Label;
  minority: boolean;
  mine: Side | null;
  votes: Record<PlayerId, Side> | null;
  winner: BlitzData['winner'];
  points: Points | null;
}

export interface RankView {
  kind: 'rank';
  id: string;
  q: string;
  items: Label[];
  solo: PlayerId | null;
  mine: number[] | null;
  /** Place 1–5; null = not shown yet */
  solution: Array<number | null> | null;
  average: number[] | null;
  points: Points | null;
}

export type RoundView = ScaleView | WhoView | BlitzView | RankView;

export interface PodiumStep { place: number; ids: PlayerId[] }

export interface BgView {
  players: Array<{ id: PlayerId; name: string; offline: boolean; away: boolean }>;
  scores: Record<PlayerId, number>;
  before: Record<PlayerId, number>;
  plan: RoundType[];
  round: number;
  step: number;
  steps: number;
  finale: boolean;
  phase: Phase;
  beat: number;
  beats: number;
  phaseAt?: number;
  announce: Announcement | null;
  deadline: number | null;
  clockFrom: number | null;
  phaseMs: number | null;
  paused: 'host' | 'players' | null;
  expected: PlayerId[];
  done: PlayerId[];
  data: RoundView | null;
  tempo: Tempo;
  awards: Award[] | null;
  /** ceremony / over: the places uncovered so far, last uncovered last */
  podium: PodiumStep[] | null;
  me: PlayerId | null;
}
