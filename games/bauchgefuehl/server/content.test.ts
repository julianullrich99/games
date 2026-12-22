import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FINALE_CARD, explainCards, word } from '../shared/explain';
import { POINTS, RANK_STEP, SCALE_MAX, scalePoints } from '../shared/scoring';
import { FINALE_FACTOR, PER_ROUND, ROUND_TYPES, SECONDS, TEMPOS } from '../shared/types';
import { allLines } from './lines';
import { PACKS, itemsOf, spokenBlitz, spokenRank, spokenWho } from './packs';
import { voiceKey, type Manifest } from './voice';
import { voiceLines } from './voiceLines';

describe('packs', () => {
  const all = itemsOf(PACKS.map(p => p.id));
  it('every entry is complete and unique', () => {
    for (const x of all.scale) for (const l of [x.left, x.right]) expect(l.text.length, x.id).toBeGreaterThan(1);
    for (const x of all.who) {
      expect(x.options, x.id).toHaveLength(4);
      expect(new Set(x.options.map(o => o.text)).size, x.id).toBe(4);
      expect(x.q, x.id).toContain('{name}');
    }
    for (const x of all.rank) expect(new Set(x.items.map(i => i.text)).size, x.id).toBe(5);
    const labels = [...all.scale.flatMap(x => [x.left, x.right]), ...all.who.flatMap(x => x.options), ...all.blitz.flatMap(x => [x.a, x.b]), ...all.rank.flatMap(x => x.items)];
    for (const l of labels) { expect(l.icon, l.text).toMatch(/^\P{L}+$/u); expect(l.text.length, l.text).toBeLessThanOrEqual(34); }
    const once = (list: string[]) => expect(list.filter((t, i) => list.indexOf(t) !== i)).toEqual([]);
    once(all.who.map(x => x.q));
    once(all.rank.map(x => x.q));
    once(all.blitz.map(spokenBlitz));
    once(all.scale.map(x => `${x.left.text}|${x.right.text}`));
  });
  it('is enough for a long evening', () => {
    expect(all.scale.length).toBeGreaterThanOrEqual(120);
    expect(all.who.length).toBeGreaterThanOrEqual(80);
    expect(all.blitz.length).toBeGreaterThanOrEqual(150);
    expect(all.rank.length).toBeGreaterThanOrEqual(60);
    // The default pack alone lasts for the longest match
    const std = itemsOf(['standard']);
    for (const t of ROUND_TYPES) expect(std[t].length).toBeGreaterThanOrEqual(PER_ROUND[t] * 5);
  });
});

/** Number words Ronny uses; every one in an explanation must be a constant of that round */
const NUMBERS: Record<string, number> = { einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40, fünfundvierzig: 45, sechzig: 60 };

describe('explanations match the rules', () => {
  const numbers = (text: string) => [...text.toLowerCase().matchAll(/\p{L}+/gu)].map(m => NUMBERS[m[0]]).filter(n => n !== undefined);
  const has = (text: string, n: number, unit: string) => expect(text.toLowerCase()).toContain(`${word(n)} ${unit}`);

  for (const tempo of TEMPOS) {
    const s = SECONDS[tempo];
    const text = (t: (typeof ROUND_TYPES)[number]) => explainCards(t, tempo).map(c => c.text).join(' ');
    it(`says the real seconds and points (${tempo})`, () => {
      has(text('scale'), s.clue, 'sekunden');
      has(text('scale'), s.scale, 'sekunden');
      has(text('scale'), SCALE_MAX, 'punkte');
      has(text('who'), s.who, 'sekunden');
      has(text('who'), POINTS.whoRight, 'punkte');
      has(text('who'), POINTS.whoSeen, 'punkt');
      expect(text('who')).toContain(`höchstens ${word(POINTS.whoSeenMax)}.`);
      has(text('who'), itemsOf(['standard']).who[0].options.length, 'antworten');
      has(text('blitz'), PER_ROUND.blitz, 'fragen');
      has(text('blitz'), s.blitz, 'sekunden');
      has(text('blitz'), POINTS.blitz, 'punkt');
      has(text('rank'), s.rank, 'sekunden');
      has(text('rank'), itemsOf(['standard']).rank[0].items.length, 'karten');
      has(text('rank'), POINTS.rankMax, 'punkte');
      has(text('rank'), RANK_STEP, 'plätze');
    });
    it(`says no other number (${tempo})`, () => {
      const allowed = {
        scale: [1, s.clue, s.scale, SCALE_MAX],
        who: [1, 4, s.who, POINTS.whoRight, POINTS.whoSeen, POINTS.whoSeenMax],
        blitz: [1, 2, PER_ROUND.blitz, s.blitz, POINTS.blitz],
        rank: [1, 2, 5, s.rank, POINTS.rankMax, RANK_STEP],
      };
      for (const t of ROUND_TYPES) for (const n of numbers(text(t))) expect(allowed[t], `${t}: ${n}`).toContain(n);
    });
  }
  it('best score, finale factor', () => {
    expect(scalePoints(50, 50)).toBe(SCALE_MAX);
    expect(FINALE_FACTOR).toBe(2);
    expect(FINALE_CARD.text).toContain('doppelt');
  });
});

describe('voice', () => {
  it('stays within the budget and never says a real name', () => {
    const lines = voiceLines();
    expect(lines.reduce((n, l) => n + l.text.length, 0)).toBeLessThan(20_000);
    expect(lines.some(l => /[{}|]/.test(l.text))).toBe(false);
  });

  const dir = join(__dirname, '..', 'voice');
  it.runIf(existsSync(join(dir, 'manifest.json')))('every fixed line and every question read aloud has a clip', () => {
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
    const all = itemsOf(PACKS.map(p => p.id));
    const texts = [...allLines().map(l => l.text), ...all.who.map(spokenWho), ...all.blitz.map(spokenBlitz), ...all.rank.map(spokenRank)];
    const missing = texts.filter(text => {
      const entry = manifest[voiceKey(text)];
      return !entry || !existsSync(join(dir, entry.file));
    });
    expect(missing).toEqual([]);
  });
});
