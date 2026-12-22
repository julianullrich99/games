import type { PlayerId } from '@games/shared';

/*
 * Schwindel: a film-noir evening of bluffing, in rounds ("cases") of three types.
 *   clueless – everyone knows the secret word but one or two; each says one word aloud, then a vote
 *   lies     – two truths and a lie: all write at once, then some sit in the hot seat
 *   expert   – two fake experts explain an invented term aloud and smuggle in odd words
 * Speaking happens aloud in the room; phones hold the secrets and votes, the TV is the show.
 */

export type RoundType = 'clueless' | 'lies' | 'expert';
export const ROUND_TYPES: RoundType[] = ['clueless', 'lies', 'expert'];

export type ScreenMode = 'phones' | 'screen';

export interface SwConfig {
  packs: string[];
  /** Number of rounds; the last one counts double */
  rounds: number;
  types: RoundType[];
  screenMode: ScreenMode;
  /** The moderator speaks */
  narrator: boolean;
}

export const LIMITS = { rounds: { min: 3, max: 9 } } as const;
export const ROUND_CHOICES = [3, 6, 7, 8, 9];

export const MIN_ACTIVE = 3;
/** Fewer players: no "clueless" rounds */
export const MIN_CLUELESS = 4;
/** From this many players on: two clueless ones */
export const TWO_CLUELESS_FROM = 9;
/** From this many players on: one pass of words instead of two (it would drag) */
export const ONE_PASS_FROM = 13;
/** Hot seats per "lies" round */
export const MAX_SEATS = 5;
export const STATEMENTS = 3;
export const SMUGGLE_WORDS = 3;
export const SMUGGLE_OPTIONS = 8;
export const WORD_OPTIONS = 6;
export const MAX_STATEMENT = 70;
/** expert: a voter has no suspicion about a word */
export const NO_IDEA = '-';

/** Ronny says these numbers aloud (shared/explain.ts builds his sentences from them) */
export const SECONDS = {
  speak: 15,
  voteClueless: 30,
  guess: 20,
  write: 90,
  hotseat: 15,
  prep: 20,
  talk: 30,
  voteExpert: 30,
} as const;

export const POINTS = {
  /** clueless: a right suspicion */
  spotted: 1,
  /** clueless: got away */
  escaped: 3,
  /** clueless: caught, but guessed the word */
  guessed: 2,
  /** lies: found the lie */
  lieFound: 1,
  /** lies: author, per player fooled */
  fooled: 1,
  /** expert: more convincing */
  convincing: 2,
  /** expert: as convincing as the other */
  convincingTie: 1,
  /** expert: per smuggled word nobody guessed */
  smuggled: 1,
  /** expert: a right guess */
  wordFound: 1,
} as const;
export const FINALE_FACTOR = 2;

/** Shortest lengths of the show's moments in ms; they last at least as long as the moderator talks */
export const MS = {
  opening: 6500,
  roundIntro: 4200,
  /** An explanation step without a voice: reading time */
  stepBase: 1400,
  stepPerChar: 48,
  /** clueless: time to read the word */
  secret: 14000,
  tally: 4200,
  accused: 3200,
  truth: 4600,
  verdict: 5200,
  /** lies: the three statements appear one by one before the clock starts */
  cards: 4600,
  votesIn: 2600,
  oneTrue: 2400,
  lie: 5600,
  term: 3800,
  convincing: 3400,
  winner: 4200,
  words: 5600,
  standings: 6500,
  awards: 7000,
  place: 3600,
  champion: 9000,
  /** Grace after everyone is done */
  early: 700,
  /** Between two lines of the moderator */
  gap: 350,
  /** Offline longer than this → inactive (not picked any more) */
  away: 120_000,
} as const;

// ── Packs ───────────────────────────────────────────────────────────────────

export interface Pack {
  id: string;
  name: string;
  description: string;
  ageRating: number;
  language: 'de';
  /** A category reads as "Die Kategorie lautet: …"; the wrong guesses come from the same category */
  words: Array<{ name: string; words: string[] }>;
  topics: Array<{ name: string; hint: string }>;
  terms: string[];
  smuggle: string[];
}

export interface PackInfo {
  id: string;
  name: string;
  description: string;
  words: number;
  topics: number;
  terms: number;
}

// ── State ───────────────────────────────────────────────────────────────────

export type Phase =
  | 'opening' | 'roundIntro' | 'explain'
  | 'secret' | 'speak' | 'vote' | 'reveal' | 'guess' | 'verdict'
  | 'write' | 'hotseat'
  | 'prep' | 'talk'
  | 'standings' | 'awards' | 'podium' | 'over';

/** Phases in which players do something on their phones */
export const ACTIVE_PHASES: Phase[] = ['secret', 'speak', 'vote', 'guess', 'write', 'hotseat', 'prep', 'talk'];

export interface CluelessData {
  kind: 'clueless';
  category: string;
  word: string;
  clueless: PlayerId[];
  passes: number;
  order: PlayerId[];
  /** Index into order × passes */
  turn: number;
  ready: PlayerId[];
  /** Voter → suspects (as many as there are clueless players) */
  votes: Record<PlayerId, PlayerId[]>;
  /** Suspects with the most votes */
  accused: PlayerId[];
  caught: PlayerId[];
  options: string[];
  guesses: Record<PlayerId, string>;
}

export interface Dossier {
  author: PlayerId;
  topic: string;
  texts: string[];
  /** Index of the lie */
  lie: number;
}

export interface LiesData {
  kind: 'lies';
  topic: string;
  hint: string;
  /** Everyone writes in this round; otherwise it uses what was written before */
  writing: boolean;
  /** [truth, truth, lie] as typed; shuffled when it becomes a dossier */
  drafts: Record<PlayerId, string[]>;
  sent: PlayerId[];
  /** This round's hot seats */
  seats: Dossier[];
  current: number;
  votes: Record<PlayerId, number>;
  /** The true statement that is stamped first (the most suspected one) */
  firstTrue: number;
  points: Record<PlayerId, number>;
}

export interface ExpertDesk {
  id: PlayerId;
  words: string[];
  /** Words the expert ticked off as said */
  said: string[];
  /** What the others choose from: the words and decoys */
  options: string[];
  ready: boolean;
  talked: boolean;
}

export interface ExpertData {
  kind: 'expert';
  term: string;
  desks: ExpertDesk[];
  current: number;
  votes: Record<PlayerId, { best: PlayerId | null; words: Record<PlayerId, string> }>;
  points: Record<PlayerId, number>;
}

export type RoundData = CluelessData | LiesData | ExpertData;

export interface PlayerStats {
  /** Players fooled with own lies */
  fooled: number;
  /** Lies, clueless players and smuggled words found */
  found: number;
  /** Smuggled words nobody noticed */
  smuggled: number;
  /** Votes caught while innocent */
  suspected: number;
  escaped: number;
}

export type AwardId = 'fooled' | 'found' | 'smuggled' | 'suspected' | 'escaped';

export interface SwState {
  config: SwConfig;
  players: Array<{ id: PlayerId; name: string }>;
  scores: Record<PlayerId, number>;
  /** Points of this round, for the standings */
  gains: Record<PlayerId, number>;
  offline: Record<PlayerId, number>;
  away: PlayerId[];
  plan: RoundType[];
  round: number;
  phase: Phase;
  /** Step within a staged phase (explanation step, reveal beat) */
  beat: number;
  /** The clock starts here (after the moderator's line) … */
  startsAt: number | null;
  /** … and ends here */
  deadline: number | null;
  phaseMs: number | null;
  /** Server time this phase or beat began (missing in rooms saved before) */
  phaseAt?: number;
  /** Timer generation: stale ticks are ignored */
  seq: number;
  paused: { reason: 'host' | 'players'; remaining: number | null } | null;
  data: RoundData | null;
  /** Round types already explained in this match */
  explained: RoundType[];
  /** Written statements that still wait for their hot seat */
  dossiers: Dossier[];
  expertCount: Record<PlayerId, number>;
  cluelessCount: Record<PlayerId, number>;
  seatCount: Record<PlayerId, number>;
  stats: Record<PlayerId, PlayerStats>;
  /** Content ids drawn in this match (remembered by the room) */
  used: string[];
  categoriesUsed: string[];
  musicBy: PlayerId | null;
  talkUntil: number | null;
  recentLines: string[];
}

export interface VoiceClip {
  file: string;
  text: string;
  ms: number;
}

// ── Actions ─────────────────────────────────────────────────────────────────

export type SwAction =
  | { type: 'ready' }
  | { type: 'spoken'; turn: number }
  | { type: 'suspect'; players: PlayerId[] }
  | { type: 'guess_word'; word: string }
  | { type: 'draft'; texts: string[] }
  | { type: 'submit_lies'; texts: string[] }
  | { type: 'edit_lies' }
  | { type: 'pick_lie'; index: number }
  | { type: 'tick_word'; word: string; on: boolean }
  | { type: 'talk_done' }
  | { type: 'judge'; best: PlayerId | null; words: Record<PlayerId, string> }
  | { type: 'host_next' }
  | { type: 'host_extend' }
  | { type: 'host_pause' }
  | { type: 'host_resume' }
  | { type: 'host_music'; player: PlayerId }
  /** system */
  | { type: 'tick'; seq: number }
  | { type: 'away'; player: PlayerId };

// ── Views ───────────────────────────────────────────────────────────────────

export interface CluelessView {
  kind: 'clueless';
  category: string;
  /** How many clueless players there are */
  count: number;
  passes: number;
  /** Own secret; null on the TV and for spectators */
  mine: { clueless: true } | { clueless: false; word: string } | null;
  order: PlayerId[];
  turn: number;
  speaker: PlayerId | null;
  myVote: PlayerId[];
  /** reveal: votes per suspect and who gave them */
  votes: Record<PlayerId, PlayerId[]> | null;
  accused: PlayerId[] | null;
  clueless: PlayerId[] | null;
  caught: PlayerId[] | null;
  options: string[] | null;
  myGuess: string | null;
  word: string | null;
  guesses: Record<PlayerId, string> | null;
}

export interface LiesView {
  kind: 'lies';
  topic: string;
  hint: string;
  writing: boolean;
  my: { texts: string[]; sent: boolean } | null;
  seat: { author: PlayerId; topic: string; texts: string[]; index: number; total: number } | null;
  /** The author's own phone knows */
  myLie: number | null;
  myVote: number | null;
  /** reveal */
  votes: Record<number, PlayerId[]> | null;
  /** Per statement: false = true statement, true = the lie, null = not stamped yet */
  stamps: Array<boolean | null>;
  points: Record<PlayerId, number> | null;
}

export interface ExpertWordView {
  word: string;
  /** Ticked off by the expert */
  said: boolean;
  /** Players who noticed it */
  by: PlayerId[];
}

export interface ExpertDeskView {
  id: PlayerId;
  ready: boolean;
  talked: boolean;
  /** Own words (experts only), with ticks */
  mine: Array<{ word: string; said: boolean }> | null;
  /** Choices for the others */
  options: string[] | null;
  /** reveal */
  votes: PlayerId[] | null;
  winner: boolean | null;
  words: ExpertWordView[] | null;
}

export interface ExpertView {
  kind: 'expert';
  term: string;
  desks: ExpertDeskView[];
  current: number;
  myVote: { best: PlayerId | null; words: Record<PlayerId, string> } | null;
  points: Record<PlayerId, number> | null;
}

export type RoundView = CluelessView | LiesView | ExpertView;

export interface SwView {
  screenMode: ScreenMode;
  players: Array<{ id: PlayerId; name: string; offline: boolean; away: boolean }>;
  /** Scores before this round while it runs; standings add `gains` */
  scores: Record<PlayerId, number>;
  gains: Record<PlayerId, number> | null;
  plan: RoundType[];
  round: number;
  finale: boolean;
  phase: Phase;
  beat: number;
  startsAt: number | null;
  deadline: number | null;
  phaseMs: number | null;
  /** Server time this phase or beat began (missing in rooms saved before) */
  phaseAt?: number;
  paused: SwState['paused'];
  done: PlayerId[];
  expected: PlayerId[];
  /** Explanation variant of this round (step texts come from shared/explain.ts) */
  variant: ExplainVariant;
  data: RoundView | null;
  awards: Array<{ id: AwardId; players: PlayerId[]; value: number }> | null;
  musicBy: PlayerId | null;
  me: PlayerId | null;
}

export interface ExplainVariant {
  /** Clueless players in this round */
  clueless: 1 | 2;
  passes: 1 | 2;
  /** lies: everyone gets a hot seat in this round */
  allSeats: boolean;
}
