import type { RoundType } from './types';

/*
 * How each round works, in a few short steps. The TV shows them one by one while the
 * moderator reads them (the spoken explanation is exactly these sentences, in this order).
 * German only, like the packs.
 */
export const ROUND_EXPLAIN: Record<RoundType, string[]> = {
  herd: [
    'Ihr bekommt alle dieselbe Frage.',
    'Tippt auf dem Handy die Antwort, die die meisten anderen auch schreiben.',
    'Wer in der größten Gruppe landet, kassiert Punkte. Einzelgänger gehen leer aus.',
  ],
  duel: [
    'Jeder von euch bekommt Aufgaben aufs Handy und schreibt die lustigste Antwort.',
    'Dann treten immer zwei Antworten gegeneinander an.',
    'Alle anderen stimmen ab, welche lustiger ist. Jede Stimme bringt Punkte.',
    'Holt ihr alle Stimmen, gibt es einen fetten Bonus.',
  ],
  bluff: [
    'Ihr seht eine wahre Tatsache mit einer Lücke.',
    'Erfindet eine Antwort, die so echt klingt, dass andere darauf reinfallen.',
    'Danach sucht ihr die echte Antwort zwischen all den Lügen.',
    'Punkte gibt es für die Wahrheit und für jeden, den ihr reinlegt.',
  ],
  mostLikely: [
    'Jetzt wird es persönlich.',
    'Ich frage: Wer von euch würde am ehesten …? Ihr tippt auf einen Namen.',
    'Wer mit der Mehrheit stimmt, bekommt Punkte. Und der Gewählte bekommt einen Titel.',
  ],
};

/** The explanation as the moderator reads it */
export function spokenExplain(type: RoundType): string {
  return ROUND_EXPLAIN[type].join(' ');
}
