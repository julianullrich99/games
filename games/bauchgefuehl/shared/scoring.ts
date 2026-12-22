import type { PlayerId } from '@games/shared';
import type { Side } from './types';

/*
 * Every number of the rules, once. The engine scores with it, the explanations (explain.ts) say
 * it, the TV draws the target with it, and a test compares the three.
 */

export const POINTS = {
  /** Wer kennt wen: right guess / per player who saw through the subject, at most */
  whoRight: 2,
  whoSeen: 1,
  whoSeenMax: 5,
  /** Mehrheits-Blitz: on the winning side */
  blitz: 1,
  /** Ranking: everything in place; every RANK_STEP places off cost one point */
  rankMax: 5,
} as const;

/** Places off in all (summed over the five things) that cost one point */
export const RANK_STEP = 2;

/** Gradmesser: distance to the target (scale 0–100) up to `max` → points. Further away: 0. */
export const SCALE_BANDS = [
  { max: 3, points: 5 },
  { max: 7, points: 4 },
  { max: 12, points: 3 },
  { max: 18, points: 2 },
  { max: 25, points: 1 },
] as const;
export const SCALE_MAX = SCALE_BANDS[0].points;

export function scalePoints(guess: number, target: number): number {
  const off = Math.abs(guess - target);
  return SCALE_BANDS.find(b => off <= b.max)?.points ?? 0;
}

/** Rounded average, 0 for an empty list (clue giver, the player whose order counts) */
export function average(points: number[]): number {
  return points.length ? Math.round(points.reduce((a, b) => a + b, 0) / points.length) : 0;
}

/** Points per player: the subject gets a point per right guess (capped); nobody scores without an answer */
export function scoreWho(subject: PlayerId, picks: Record<PlayerId, number>): Record<PlayerId, number> {
  const answer = picks[subject];
  if (answer === undefined) return {};
  const out: Record<PlayerId, number> = {};
  let right = 0;
  for (const [id, pick] of Object.entries(picks)) {
    if (id === subject || pick !== answer) continue;
    out[id] = POINTS.whoRight;
    right += 1;
  }
  if (right) out[subject] = Math.min(POINTS.whoSeenMax, right * POINTS.whoSeen);
  return out;
}

/** The scoring side: the bigger one (minority: the smaller one that has anybody in it); a tie: both */
export function blitzWinner(a: number, b: number, minority: boolean): Side | 'both' | 'none' {
  if (a + b === 0) return 'none';
  if (a === b) return 'both';
  if (minority) return Math.min(a, b) === 0 ? 'none' : a < b ? 'a' : 'b';
  return a > b ? 'a' : 'b';
}

/** Order by average place; ties: more first places, then the pack's order */
export function groupOrder(orders: number[][], count: number): { solution: number[]; average: number[] } {
  const items = Array.from({ length: count }, (_, i) => i);
  const avg = items.map(i => orders.reduce((sum, o) => sum + o.indexOf(i) + 1, 0) / Math.max(1, orders.length));
  const firsts = items.map(i => orders.filter(o => o[0] === i).length);
  const solution = [...items].sort((x, y) => avg[x] - avg[y] || firsts[y] - firsts[x] || x - y);
  return { solution, average: avg };
}

/** How many places all things together are off */
export function placesOff(order: number[], solution: number[]): number {
  return order.reduce((sum, item, place) => sum + Math.abs(place - solution.indexOf(item)), 0);
}

export function rankPoints(order: number[], solution: number[]): number {
  return Math.max(0, POINTS.rankMax - Math.ceil(placesOff(order, solution) / RANK_STEP));
}
