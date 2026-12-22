import { allLines, type Line } from './lines';
import { PACKS, itemsOf, spokenBlitz, spokenRank, spokenWho } from './packs';

/**
 * Everything that needs a clip (scripts/gen-voice.mjs --game bauchgefuehl): the fixed lines and the
 * questions Ronny reads out. The scales are not read out, only shown: he calls the clue giver instead.
 */
export function voiceLines(): Line[] {
  const items = itemsOf(PACKS.map(p => p.id));
  const questions = [...items.who.map(spokenWho), ...items.blitz.map(spokenBlitz), ...items.rank.map(spokenRank)];
  return [...allLines(), ...questions.map((text): Line => ({ text, mood: 'question' }))];
}
