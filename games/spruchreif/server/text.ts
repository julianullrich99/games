/*
 * Comparing free-text answers: "Der Hund" = "hund" = "Hunde" = "Hnud"?
 */

const ARTICLES = /^(der|die|das|ein|eine|einen|einem|einer)\s+/;

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(ARTICLES, '')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const PLURAL = ['e', 'en', 'n', 's', 'er'];

/** Same answer for the herd round: identical, one typo (5+ letters) or a simple plural */
export function sameAnswer(a: string, b: string): boolean {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.min(x.length, y.length) >= 5 && levenshtein(x, y) <= 1) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return PLURAL.some(suffix => short + suffix === long);
}

/**
 * A bluff lie that is (almost) the truth. Allowed typos grow with the length, so a short
 * truth like "Motte" doesn't block a good lie like "Ratte".
 */
export function tooCloseToTruth(lie: string, truths: string[]): boolean {
  const x = normalize(lie);
  if (!x) return false;
  return truths.some(t => {
    const y = normalize(t);
    if (!y) return false;
    if (x === y) return true;
    const len = Math.min(x.length, y.length);
    const allowed = len >= 8 ? 2 : len >= 5 ? 1 : 0;
    return allowed > 0 && levenshtein(x, y) <= allowed;
  });
}

/** Trim, collapse whitespace, cap the length */
export function cleanText(text: unknown, max: number): string {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
