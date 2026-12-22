import { FINALE_FACTOR, PER_ROUND, SECONDS, type RoundType, type Tempo } from './types';
import { POINTS, RANK_STEP, SCALE_MAX } from './scoring';

/*
 * How each round works, one card after the other. The TV shows a card exactly while Ronny reads
 * it: same sentence, same moment. Every number comes from the constants. German, like the packs.
 */

export interface ExplainCard {
  icon: string;
  text: string;
}

const WORDS: Record<number, string> = {
  1: 'einen', 2: 'zwei', 3: 'drei', 4: 'vier', 5: 'fünf', 6: 'sechs', 8: 'acht', 12: 'zwölf',
  15: 'fünfzehn', 20: 'zwanzig', 30: 'dreißig', 40: 'vierzig', 45: 'fünfundvierzig', 60: 'sechzig',
};

/** A number as Ronny says it ("einen Punkt", "zwei Punkte") */
export function word(n: number): string {
  const w = WORDS[n];
  if (!w) throw new Error(`no word for ${n}`);
  return w;
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const pts = (n: number) => `${word(n)} ${n === 1 ? 'Punkt' : 'Punkte'}`;

export function explainCards(type: RoundType, tempo: Tempo): ExplainCard[] {
  const s = SECONDS[tempo];
  switch (type) {
    case 'scale':
      return [
        { icon: '🎯', text: 'Irgendwo auf der Skala ist ein Ziel versteckt. Nur einer von euch sieht es auf dem Handy.' },
        { icon: '💬', text: `Der tippt genau ein Wort als Hinweis, in ${word(s.clue)} Sekunden. Zahlen und die Wörter auf der Skala sind verboten.` },
        { icon: '👆', text: `Alle anderen schieben auf dem Handy den Regler dahin, wo sie das Ziel vermuten. Ihr habt ${word(s.scale)} Sekunden.` },
        { icon: '🏆', text: `Volltreffer: ${pts(SCALE_MAX)}. Je weiter daneben, desto weniger. Wer den Hinweis gibt, bekommt den Durchschnitt der anderen.` },
      ];
    case 'who':
      return [
        { icon: '❓', text: 'Es geht um einen von euch. Namen kann ich mir nicht merken, bei mir heißen alle Dings.' },
        { icon: '🤫', text: 'Dings wählt auf dem Handy heimlich eine von vier Antworten. Alle anderen tippen gleichzeitig, welche das ist.' },
        { icon: '⏰', text: `Dafür habt ihr ${word(s.who)} Sekunden.` },
        { icon: '🏆', text: `Richtig getippt: ${pts(POINTS.whoRight)}. Und Dings bekommt ${pts(POINTS.whoSeen)} für jeden, der richtig liegt, höchstens ${word(POINTS.whoSeenMax)}.` },
      ];
    case 'blitz':
      return [
        { icon: '⚡', text: `${cap(word(PER_ROUND.blitz))} Fragen, immer zwei Möglichkeiten. Tippt auf dem Handy auf eine Seite!` },
        { icon: '⏰', text: `Pro Frage habt ihr nur ${word(s.blitz)} Sekunden.` },
        { icon: '🏆', text: `Wer bei der Mehrheit landet, bekommt ${pts(POINTS.blitz)}. Bei Gleichstand bekommen ihn alle.` },
        { icon: '🙃', text: 'Und passt bei der letzten Frage gut auf. Da drehe ich den Spieß um.' },
      ];
    case 'rank':
      return [
        { icon: '📋', text: 'Ihr bekommt eine Frage und fünf Karten. Zieht sie auf dem Handy in eure Reihenfolge, Platz eins nach oben.' },
        { icon: '👆', text: `Oder tippt zwei Karten an, dann tauschen sie. Ihr habt ${word(s.rank)} Sekunden.` },
        { icon: '👥', text: 'Aus allen Listen entsteht die Rangliste der Gruppe. Da wollt ihr möglichst nah ran.' },
        { icon: '🏆', text: `Alles richtig: ${pts(POINTS.rankMax)}. Für je ${word(RANK_STEP)} Plätze daneben geht einer weg.` },
      ];
  }
}

/** The last blitz question */
export const MINORITY_CARD: ExplainCard = {
  icon: '🙃',
  text: 'Stopp! Diesmal gewinnt die Minderheit! Punkten kann nur die kleinere Seite. Und wenn alle dasselbe tippen, gibt es nichts.',
};

/** Second list of a ranking round: one player's order counts. First time in full, then short. */
export const SOLO_CARD: ExplainCard = {
  icon: '👑',
  text: 'Jetzt zählt nur Dings! Dings sortiert nach eigenem Geschmack, ihr anderen sortiert so, wie Dings es tun würde. Dings bekommt den Durchschnitt eurer Punkte.',
};
export const SOLO_AGAIN: ExplainCard = {
  icon: '👑',
  text: 'Und wieder zählt nur eine Liste: die von Dings! Sortiert wie Dings!',
};

export const FINALE_CARD: ExplainCard = {
  icon: '🔥',
  text: `Das Finale! Ab jetzt zählt jeder Punkt ${FINALE_FACTOR === 2 ? 'doppelt' : `mal ${word(FINALE_FACTOR)}`}!`,
};
