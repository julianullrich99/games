import type { PlayerId } from '@games/shared';

export interface EstimateConfig {
  rounds: number;
  /** Seconds to answer */
  answerSeconds: number;
}

export const CONFIG_LIMITS = {
  rounds: { min: 3, max: 20 },
  answerSeconds: { min: 10, max: 120 },
} as const;

export const REVEAL_MS = 12_000;

export interface LocalText {
  de: string;
  en: string;
}

export interface Question {
  id: string;
  text: LocalText;
  unit: LocalText;
  answer: number;
}

export interface RoundResult {
  id: PlayerId;
  guess: number | null;
  /** Distance to the answer; null without a guess */
  diff: number | null;
  points: number;
}

export interface EstimateState {
  config: EstimateConfig;
  players: Array<{ id: PlayerId; name: string }>;
  scores: Record<PlayerId, number>;
  questions: Question[];
  round: number; // 0-based index into questions
  phase: 'question' | 'reveal' | 'done';
  /** Server time when answering ends (question) or the next round starts (reveal) */
  deadline: number;
  guesses: Record<PlayerId, number>;
  offline: PlayerId[];
  results: RoundResult[];
}

export type EstimateAction =
  | { type: 'guess'; value: number }
  | { type: 'next' }
  /** system only */
  | { type: 'timeout' };

export interface EstimateView {
  round: number;
  rounds: number;
  phase: EstimateState['phase'];
  deadline: number;
  /** Full answering time, for the countdown bar */
  answerMs: number;
  question: { text: LocalText; unit: LocalText };
  /** Only after the reveal */
  answer: number | null;
  /** Who has answered (everyone sees this) */
  answered: PlayerId[];
  /** Your own guess (players only) */
  myGuess: number | null;
  results: RoundResult[];
  scores: Record<PlayerId, number>;
  players: Array<{ id: PlayerId; name: string }>;
}
