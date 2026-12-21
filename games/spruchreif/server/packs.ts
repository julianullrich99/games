import { ROUND_TYPES, type Pack, type PackInfo, type Prompt, type RoundType } from '../shared/types';
import buero from '../packs/buero.json';
import nsfw from '../packs/nsfw.json';
import standard from '../packs/standard.json';
import weihnachten from '../packs/weihnachten.json';

/** Every pack on this server. Adding one = a JSON file in packs/ + one entry here. */
export const PACKS: Pack[] = [standard, weihnachten, buero, nsfw] as Pack[];

export function packInfo(pack: Pack): PackInfo {
  return {
    id: pack.id,
    name: pack.name,
    description: pack.description,
    ageRating: pack.ageRating,
    counts: Object.fromEntries(ROUND_TYPES.map(t => [t, pack.prompts[t]?.length ?? 0])) as Record<RoundType, number>,
  };
}

/** Prompts of the given packs by round type; ids are `${packId}:${type}:${index}` */
export function promptsOf(packIds: string[]): Record<RoundType, Prompt[]> {
  const out: Record<RoundType, Prompt[]> = { herd: [], duel: [], bluff: [], mostLikely: [] };
  for (const pack of PACKS.filter(p => packIds.includes(p.id))) {
    for (const type of ['herd', 'duel', 'mostLikely'] as const) {
      pack.prompts[type].forEach((text, i) => out[type].push({ id: `${pack.id}:${type}:${i}`, text }));
    }
    (pack.prompts.bluff ?? []).forEach((b, i) =>
      out.bluff.push({ id: `${pack.id}:bluff:${i}`, text: b.q, truth: b.a, accept: b.accept, decoys: b.decoys }),
    );
  }
  return out;
}
