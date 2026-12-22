import { ROUND_TYPES, type BlitzItem, type Items, type Label, type Pack, type PackInfo, type RankItem, type RoundType, type ScaleItem, type WhoItem } from '../shared/types';
import familie from '../packs/familie.json';
import standard from '../packs/standard.json';
import weihnachten from '../packs/weihnachten.json';

/** Every pack on this server. Adding one = a JSON file in packs/ + one entry here. */
export const PACKS: Pack[] = [standard, familie, weihnachten];

/*
 * Lines of a pack ({name} is the player it is about):
 *   scales  "🐣 harmlos | 💀 lebensgefährlich"
 *   who     "Was macht {name} mit einer Million Euro? | ✈ Kündigen und weg | …" (four answers)
 *   blitz   "🍕 Pizza | 🥙 Döner"
 *   rank    "Was nervt am meisten? | 🦟 Mücke im Schlafzimmer | …" (five things, first place = most)
 */

const parts = (line: string) => line.split('|').map(s => s.trim());

function label(text: string): Label {
  const space = text.indexOf(' ');
  // The one-ink emoji font wants the plain character (no "colour picture" selector)
  return { icon: text.slice(0, space).replace(/️/g, ''), text: text.slice(space + 1).trim() };
}

const parse = {
  scale: (id: string, line: string): ScaleItem => { const [l, r] = parts(line); return { id, left: label(l), right: label(r) }; },
  who: (id: string, line: string): WhoItem => { const [q, ...o] = parts(line); return { id, q, options: o.map(label) }; },
  blitz: (id: string, line: string): BlitzItem => { const [a, b] = parts(line); return { id, a: label(a), b: label(b) }; },
  rank: (id: string, line: string): RankItem => { const [q, ...i] = parts(line); return { id, q, items: i.map(label) }; },
};

const LIST: Record<RoundType, 'scales' | 'who' | 'blitz' | 'rank'> = { scale: 'scales', who: 'who', blitz: 'blitz', rank: 'rank' };

/** Everything in the given packs; ids are `${pack}:${type}:${index}` */
export function itemsOf(packIds: string[]): Items {
  const out: Items = { scale: [], who: [], blitz: [], rank: [] };
  for (const pack of PACKS.filter(p => packIds.includes(p.id))) {
    for (const type of ROUND_TYPES) {
      (out[type] as unknown[]).push(...pack[LIST[type]].map((line, i) => parse[type](`${pack.id}:${type}:${i}`, line)));
    }
  }
  return out;
}

export function packInfo(pack: Pack): PackInfo {
  return {
    id: pack.id,
    name: pack.name,
    description: pack.description,
    counts: Object.fromEntries(ROUND_TYPES.map(t => [t, pack[LIST[t]].length])) as Record<RoundType, number>,
  };
}

// ── Read aloud ──────────────────────────────────────────────────────────────

/** Ronny's name for everyone: clips are made ahead of time, so he can't say real names */
export const DINGS = 'Dings';

export const spokenWho = (item: WhoItem) => item.q.replaceAll('{name}', DINGS);
export const spokenBlitz = (item: BlitzItem) => `${item.a.text} oder ${item.b.text}?`;
export const spokenRank = (item: RankItem) => item.q;
