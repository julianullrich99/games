import { VARIANTS, explainSteps } from '../shared/explain';
import { ROUND_TYPES } from '../shared/types';
import { fixedLines, type Line } from './lines';

/** Every sentence of every explanation variant, once */
export function explainLines(): Line[] {
  const texts = new Set(ROUND_TYPES.flatMap(type => VARIANTS.flatMap(v => explainSteps(type, v).map(s => s.spoken))));
  return [...texts].map(text => ({ text, mood: 'explain' }));
}

/**
 * Everything the voice generator makes (scripts/gen-voice.mjs --game schwindel). Words, topics
 * and terms are only shown: the TV has them in huge letters anyway.
 */
export function voiceLines(): Line[] {
  return [...explainLines(), ...fixedLines()];
}
