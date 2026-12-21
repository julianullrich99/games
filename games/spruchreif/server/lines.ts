import type { RoundType } from '../shared/types';

/*
 * Fixed moderator lines (German, like the packs). The character: a show host who has done this
 * for twenty years, dry and a little bored, never mean. The AI writes the comments on results;
 * these cover what is always the same, and stand in when the AI is off or too slow.
 */

export const ROUND_INTRO: Record<RoundType, string[]> = {
  herd: [
    'Herdentrieb. Schreibt, was alle schreiben. Originalität wird heute ausnahmsweise bestraft.',
    'Herdentrieb. Denkt wie die anderen. Ich weiß, das fällt manchen hier leichter als anderen.',
    'Herdentrieb. Punkte gibt es nur für die größte Gruppe. Also: Gehirn aus, Herde an.',
  ],
  duel: [
    'Punchline-Duell. Ihr bekommt je zwei Aufgaben und schreibt die lustigste Antwort. Die anderen entscheiden. Gnadenlos.',
    'Punchline-Duell. Zwei Antworten treten gegeneinander an. Ich lese vor, ihr stimmt ab, und ich tue so, als hätte ich gelacht.',
    'Punchline-Duell. Jetzt zählt nur eins: lustiger sein als der Gegner. Die Messlatte liegt, ehrlich gesagt, niedrig.',
  ],
  bluff: [
    'Bluff-Quiz. Erfindet eine Antwort, die echt klingt. Wer andere reinlegt, kassiert. Wer die Wahrheit findet, auch.',
    'Bluff-Quiz. Eine dieser Antworten ist wahr. Der Rest ist gelogen. Von euch. Ich bin stolz und besorgt zugleich.',
    'Bluff-Quiz. Lügt überzeugend. Ich frage nicht, wo ihr das gelernt habt.',
  ],
  mostLikely: [
    'Das Finale. Wer würde am ehesten? Jetzt wird es persönlich. Und die Punkte zählen doppelt.',
    'Finale. Ihr stimmt über einander ab. Freundschaften, die das überleben, waren echt.',
    'Das Finale: Wer würde am ehesten. Seid ehrlich. Oder wenigstens gemein, das ist lustiger.',
  ],
};

export const WELCOME_FALLBACK = [
  'Guten Abend und willkommen bei Spruchreif. Ich bin euer Moderator. Ich habe mir das nicht ausgesucht, ihr anscheinend schon.',
  'Willkommen bei Spruchreif, der Show, bei der niemand gewinnt außer der, der gewinnt. Fangen wir an, bevor ich es mir anders überlege.',
];

/** Read-out of a fill-in-the-gap prompt: a gap inside the sentence becomes "Dings", one at the end a pause */
export function spokenGap(text: string): string {
  const gap = /_{2,}|…|\.\.\./g;
  return text
    .replace(new RegExp(`\\s*(?:${gap.source})[\\s.?!:]*$`), '\u0000')
    .replace(gap, ' Dings ')
    .replace('\u0000', ' ...')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Anna", "Anna und Ben", "Anna, Ben und Cleo" */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
}
