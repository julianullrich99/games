import type { Pack, PackInfo } from '../shared/types';
import familie from '../packs/familie.json';
import standard from '../packs/standard.json';
import weihnachten from '../packs/weihnachten.json';

/** Every pack on this server. Adding one = a JSON file in packs/ + one entry here. */
export const PACKS: Pack[] = [standard, familie, weihnachten] as Pack[];

export function packInfo(p: Pack): PackInfo {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    words: p.words.reduce((n, c) => n + c.words.length, 0),
    topics: p.topics.length,
    terms: p.terms.length,
  };
}

export interface Content {
  words: Array<{ id: string; category: string; word: string; others: string[] }>;
  topics: Array<{ id: string; name: string; hint: string }>;
  terms: Array<{ id: string; term: string }>;
  smuggle: string[];
}

const cache = new Map<string, Content>();

/** The chosen packs as one pool; ids stay the same across games so a room can remember them */
export function contentOf(packIds: string[]): Content {
  const packs = PACKS.filter(p => packIds.includes(p.id));
  const key = packs.map(p => p.id).join(',');
  let c = cache.get(key);
  if (!c) {
    c = {
      words: packs.flatMap(p => p.words.flatMap(cat => cat.words.map(word => ({
        id: `w:${p.id}:${cat.name}:${word}`, category: cat.name, word, others: cat.words.filter(w => w !== word),
      })))),
      topics: packs.flatMap(p => p.topics.map(t => ({ id: `t:${p.id}:${t.name}`, ...t }))),
      terms: packs.flatMap(p => p.terms.map(term => ({ id: `x:${p.id}:${term}`, term }))),
      smuggle: packs.flatMap(p => p.smuggle),
    };
    cache.set(key, c);
  }
  return c;
}
