import type { PlayerId } from '@games/shared';

/*
 * Spruchreif: a show of rounds, each of one round type.
 *   herd        – everyone answers the same question; the biggest group scores
 *   duel        – two players answer the same prompt, the others vote for the funnier one
 *   bluff       – a real fact with a gap: write a believable lie, then find the truth
 *   mostLikely  – "who would most likely …": vote with the majority
 */

export type RoundType = 'herd' | 'duel' | 'bluff' | 'mostLikely';
export const ROUND_TYPES: RoundType[] = ['herd', 'duel', 'bluff', 'mostLikely'];

export interface RoundConfig {
  type: RoundType;
  /** Prompts; for duel the number of passes */
  prompts: number;
  multiplier: number;
}

export type TimerScale = 0.75 | 1 | 1.5;
export const TIMER_SCALES: TimerScale[] = [0.75, 1, 1.5];
export type ScreenMode = 'phones' | 'screen';

export interface SpruchConfig {
  packs: string[];
  rounds: RoundConfig[];
  timerScale: TimerScale;
  screenMode: ScreenMode;
  /** The host confirmed everyone is of age (needed for 18+ packs) */
  adult: boolean;
  /** herd: the only one alone in a group gets −50 */
  herdOddOneOut: boolean;
  /** duel: authors stay secret until a "who wrote it?" bonus at the end of a pass */
  duelWhoWroteIt: boolean;
  /** A moderator voice reads prompts and comments on the results (where music plays) */
  narrator: boolean;
}

export const LIMITS = {
  rounds: { min: 1, max: 8 },
  prompts: { min: 1, max: 6 },
  duelPasses: { min: 1, max: 2 },
  multipliers: [1, 1.5, 2, 3],
} as const;

export const DEFAULT_ROUNDS: RoundConfig[] = [
  { type: 'herd', prompts: 2, multiplier: 1 },
  { type: 'duel', prompts: 1, multiplier: 1 },
  { type: 'bluff', prompts: 2, multiplier: 1.5 },
  { type: 'mostLikely', prompts: 3, multiplier: 2 },
];

export const MAX_LEN = { herd: 30, duel: 80, bluff: 40 } as const;

/**
 * Base durations in ms (input / vote phases are multiplied by timerScale). Kept short on purpose:
 * the show should feel snappy; phases also end early once everyone is done, and never cut the
 * moderator off (they wait for the line that is playing).
 */
export const MS = {
  herd: { intro: 2500, input: 25000, reveal: 2500, result: 3500 },
  duel: { intro: 2500, input: 70000, vote: 15000, result: 4500, whoWroteIt: 12000, authors: 8000 },
  bluff: { intro: 3000, input: 35000, vote: 20000, result: 4000, revealStep: 3000 },
  mostLikely: { intro: 2000, vote: 15000, reveal: 5500, result: 3500 },
  /** Grace after everyone is done */
  early: 800,
  /** Disconnected longer than this → inactive (no new duels) */
  away: 120_000,
  /** Shown before the first prompt of a round */
  roundIntro: 7000,
  /** The points between two rounds: old scores, counting up, overtaking */
  standings: 7000,
  /** herd: longest wait for the AI to group answers before the plain grouping is used */
  judging: 8000,
} as const;

export const POINTS = {
  herdMajority: 100,
  herdTie: 50,
  herdOddOneOut: -50,
  duel: 1000,
  duelSweep: 250,
  whoWroteIt: 100,
  bluffTruth: 500,
  bluffFooled: 250,
  laugh: 50,
  laughMax: 250,
  mostLikely: 200,
  mostLikelyTie: 100,
} as const;

export const MIN_ACTIVE = 3;

// ── Packs ───────────────────────────────────────────────────────────────────

export interface BluffPrompt {
  q: string;
  a: string;
  accept?: string[];
  decoys?: string[];
}

export interface Pack {
  id: string;
  name: string;
  description: string;
  ageRating: 0 | 12 | 16 | 18;
  language: 'de';
  prompts: { herd: string[]; duel: string[]; mostLikely: string[]; bluff: BluffPrompt[] };
}

export interface PackInfo {
  id: string;
  name: string;
  description: string;
  ageRating: number;
  counts: Record<RoundType, number>;
}

/** A drawn prompt; `text` has {player} filled in */
export interface Prompt {
  id: string;
  text: string;
  /** How the moderator reads it (from the pack text; {player} can't be voiced) */
  spoken?: string;
  /** bluff only */
  truth?: string;
  accept?: string[];
  decoys?: string[];
}

// ── State ───────────────────────────────────────────────────────────────────

export type Phase =
  | 'roundIntro'
  | 'intro'
  | 'input'
  | 'vote'
  | 'reveal'
  | 'result'
  | 'whoWroteIt'
  | 'authors'
  /** Between two rounds: the points are counted (`round` is still the one that just ended) */
  | 'standings'
  | 'over';

export interface HerdGroup {
  id: string;
  /** Shown text (the first answer of the group) */
  label: string;
  members: PlayerId[];
}

export interface HerdData {
  kind: 'herd';
  prompt: Prompt;
  answers: Record<PlayerId, string>;
  /** Answers the host hid */
  hidden: PlayerId[];
  groups: HerdGroup[];
  points: Record<PlayerId, number>;
  oddOneOut: PlayerId | null;
  /** reveal: the AI is still grouping similar answers ("Hund" + "Dackel") */
  judging: boolean;
}

export interface Duel {
  id: string;
  prompt: Prompt;
  a: PlayerId;
  b: PlayerId;
  answers: { a?: string; b?: string };
  hidden: { a?: boolean; b?: boolean };
  votes: Record<PlayerId, 'a' | 'b'>;
  /** Set when the duel was decided (voted, automatically, or skipped) */
  outcome: 'vote' | 'auto' | 'skipped' | null;
  points: { a: number; b: number };
  sweep: 'a' | 'b' | null;
}

export interface WhoWroteItItem {
  duelId: string;
  side: 'a' | 'b';
  guesses: Record<PlayerId, PlayerId>;
}

export interface DuelData {
  kind: 'duel';
  pass: number;
  duels: Duel[];
  /** Duel being voted on / shown */
  current: number;
  whoWroteIt: WhoWroteItItem[];
  whoIndex: number;
  /** Points of this pass per player (shown in 'authors') */
  passPoints: Record<PlayerId, number>;
}

export interface BluffOption {
  id: string;
  text: string;
  authors: PlayerId[];
  truth: boolean;
  decoy: boolean;
  hidden: boolean;
}

export interface BluffData {
  kind: 'bluff';
  prompt: Prompt;
  lies: Record<PlayerId, string>;
  options: BluffOption[];
  votes: Record<PlayerId, string>;
  laughs: Record<PlayerId, string[]>;
  /** Reveal order (option ids, truth last) and how many are shown */
  order: string[];
  revealed: number;
  points: Record<PlayerId, number>;
  /** Stand-in lies written by the AI for this prompt (used after the pack's own decoys) */
  aiDecoys: string[];
}

export interface MostLikelyData {
  kind: 'mostLikely';
  prompt: Prompt;
  votes: Record<PlayerId, PlayerId>;
  leaders: PlayerId[];
  points: Record<PlayerId, number>;
}

export type RoundData = HerdData | DuelData | BluffData | MostLikelyData;

export interface PlayerStats {
  laughs: number;
  fooled: number;
  herd: number;
}

export interface SpruchState {
  config: SpruchConfig;
  players: Array<{ id: PlayerId; name: string }>;
  scores: Record<PlayerId, number>;
  /** Disconnected players (since when) */
  offline: Record<PlayerId, number>;
  /** Away longer than MS.away: no new duels, don't count for pausing */
  away: PlayerId[];
  rounds: RoundConfig[];
  round: number;
  /** Prompt (or duel pass) within the round */
  step: number;
  phase: Phase;
  deadline: number | null;
  phaseMs: number | null;
  /** Timer generation: stale 'tick' actions are ignored */
  seq: number;
  paused: { reason: 'host' | 'players'; remaining: number | null } | null;
  /** Unplayed prompts per type (shuffled); drawn from the front */
  pool: Record<RoundType, Prompt[]>;
  /** Every prompt of the chosen packs, for refilling */
  all: Record<RoundType, Prompt[]>;
  /** Prompt ids drawn in this game (remembered by the room) */
  used: string[];
  /** Players used for {player} in this round */
  placeholderUsed: PlayerId[];
  data: RoundData | null;
  titles: Record<PlayerId, string[]>;
  stats: Record<PlayerId, PlayerStats>;
  /** Message key for the host, e.g. prompts ran out and were reused */
  notice: string | null;
  /** phones mode: the one phone that plays music and jingles (the host's, unless handed on) */
  musicBy: PlayerId | null;
  /** A moderator line that arrived before its phase (played when the phase starts) */
  /** Lines that came early and wait for their moment */
  heldLines: Array<{ at: string; clip: NarrationClip; fit: boolean }>;
  /** Server time until the moderator talks: phases don't end before (talking isn't cut off) */
  talkUntil: number | null;
  /** The moderator's latest lines: a pool picks a line not said lately */
  recentLines?: string[];
  /** Server time the running phase (or beat of it) started; missing in games from before */
  phaseAt?: number;
  /** The scores when the round began (for the standings); missing in games from before */
  roundScores?: Record<PlayerId, number>;
  /** roundIntro: when the moderator explains the round, and for how long */
  explain?: { at: number; ms: number };
}

/** A spoken moderator line, ready to play */
export interface NarrationClip {
  /** Audio file under /api/games/spruchreif/voice/ */
  file: string;
  text: string;
  /** Length of the clip */
  ms: number;
}

/** What the moderator should say: a fixed text, or a comment the AI writes (with a fallback) */
export type NarrationLine =
  | { text: string }
  | { react: string; facts: Record<string, unknown>; fallback: string | null; then?: string };

// ── Actions ─────────────────────────────────────────────────────────────────

export type SpruchAction =
  | { type: 'submit_answer'; promptId: string; text: string }
  | { type: 'submit_vote'; promptId: string; optionId: string }
  | { type: 'toggle_laugh'; promptId: string; optionId: string }
  | { type: 'host_next' }
  | { type: 'host_extend'; seconds: number }
  | { type: 'host_pause' }
  | { type: 'host_resume' }
  | { type: 'host_merge_groups'; promptId: string; groupIds: string[] }
  | { type: 'host_hide_answer'; promptId: string; answerId: string }
  | { type: 'host_music'; player: PlayerId }
  /** system */
  | { type: 'tick'; seq: number }
  | { type: 'away'; player: PlayerId }
  /** AI grouped the herd answers (null: no answer in time, keep the plain grouping) */
  | { type: 'ai_herd'; promptId: string; merges: string[][] | null }
  | { type: 'ai_decoys'; promptId: string; decoys: string[] }
  /** A moderator line is ready; play it in one of the phases `at` (`hold`: wait for the first of them) */
  | { type: 'narrate'; at: string[]; hold: boolean; fit: boolean; clip: NarrationClip | null };

// ── Views ───────────────────────────────────────────────────────────────────

export interface HerdView {
  kind: 'herd';
  promptId: string;
  text: string;
  myAnswer: string | null;
  /** reveal / result: groups (smallest first); members only in result */
  groups: Array<{ id: string; label: string; count: number; members: PlayerId[] | null }> | null;
  points: Record<PlayerId, number> | null;
  oddOneOut: PlayerId | null;
  judging: boolean;
}

export interface DuelAnswerView {
  text: string | null;
  hidden: boolean;
  /** Only once authors are shown */
  author: PlayerId | null;
  votes: number | null;
  voters: PlayerId[] | null;
  points: number | null;
}

export interface DuelView {
  kind: 'duel';
  pass: number;
  /** input: the viewer's own prompts */
  mine: Array<{ duelId: string; text: string; answer: string | null }>;
  /** vote / result: the current duel */
  current: {
    duelId: string;
    index: number;
    total: number;
    text: string;
    a: DuelAnswerView;
    b: DuelAnswerView;
    outcome: Duel['outcome'];
    sweep: 'a' | 'b' | null;
    /** The viewer wrote one of them */
    mySide: 'a' | 'b' | null;
    myVote: 'a' | 'b' | null;
  } | null;
  /** whoWroteIt: the answer to guess */
  who: { index: number; total: number; promptId: string; text: string; answer: string; mine: boolean; myGuess: PlayerId | null; correct: PlayerId | null } | null;
  /** authors phase: everything */
  all: Array<{ duelId: string; text: string; a: DuelAnswerView; b: DuelAnswerView; sweep: 'a' | 'b' | null }> | null;
  passPoints: Record<PlayerId, number> | null;
  whoWroteIt: boolean;
}

export interface BluffOptionView {
  id: string;
  text: string;
  hidden: boolean;
  mine: boolean;
  /** reveal (once shown) / result */
  truth: boolean | null;
  decoy: boolean | null;
  authors: PlayerId[] | null;
  voters: PlayerId[] | null;
  laughs: number | null;
}

export interface BluffView {
  kind: 'bluff';
  promptId: string;
  text: string;
  myLie: string | null;
  options: BluffOptionView[] | null;
  myVote: string | null;
  myLaughs: string[];
  revealed: number;
  truth: string | null;
  points: Record<PlayerId, number> | null;
}

export interface MostLikelyView {
  kind: 'mostLikely';
  promptId: string;
  text: string;
  myVote: PlayerId | null;
  counts: Record<PlayerId, number> | null;
  voters: Record<PlayerId, PlayerId[]> | null;
  leaders: PlayerId[] | null;
  points: Record<PlayerId, number> | null;
}

export type RoundView = HerdView | DuelView | BluffView | MostLikelyView;

export interface SpruchView {
  screenMode: ScreenMode;
  players: Array<{ id: PlayerId; name: string; offline: boolean; away: boolean }>;
  scores: Record<PlayerId, number>;
  rounds: RoundConfig[];
  round: number;
  step: number;
  steps: number;
  phase: Phase;
  deadline: number | null;
  /** Full length of the running phase, for the countdown bar */
  phaseMs: number | null;
  /** Server time the phase (or beat) started, for screens that open in the middle of it */
  phaseAt: number | null;
  /** standings: the scores before the round that just ended */
  before: Record<PlayerId, number> | null;
  /** roundIntro: the explanation is read out from `after` ms into the phase, for `ms` */
  explain: { after: number; ms: number } | null;
  paused: SpruchState['paused'];
  /** Who has submitted in this phase (no content) */
  done: PlayerId[];
  /** Who is expected to submit in this phase */
  expected: PlayerId[];
  data: RoundView | null;
  titles: Record<PlayerId, string[]>;
  stats: Record<PlayerId, PlayerStats>;
  notice: string | null;
  musicBy: PlayerId | null;
  me: PlayerId | null;
}
