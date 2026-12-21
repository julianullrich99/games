import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createAi } from './ai';
import type { ShowServices } from './engine';
import { createVoice, type Voice } from './voice';

/*
 * Wires the show's outside helpers:
 *   voice               pre-made clips in games/spruchreif/voice/ (scripts/gen-voice.mjs);
 *                       SPRUCHREIF_VOICE_DIR points elsewhere. Without them the moderator is silent.
 *   ANTHROPIC_API_KEY   Claude: herd jury and stand-in lies (optional; plain rules without it)
 */

const log = (message: string) => console.log(`[spruchreif] ${message}`);
const env = (name: string) => process.env[name]?.trim() || undefined;

function voiceDir(): string | null {
  const candidates = [env('SPRUCHREIF_VOICE_DIR'), resolve('games/spruchreif/voice')].filter((d): d is string => !!d);
  return candidates.find(d => existsSync(d)) ?? null;
}

export function setupShowServices(apply: (services: ShowServices) => void): Voice | null {
  const key = env('ANTHROPIC_API_KEY');
  const ai = key ? createAi(key, m => log(`ai: ${m}`)) : null;
  const dir = voiceDir();
  const voice = dir ? createVoice(dir, m => log(`voice: ${m}`)) : null;
  apply({ ai, voice });
  log(`moderator ${voice ? `${voice.size} clips` : 'silent (no voice clips)'}, ai ${ai ? 'on' : 'off (no ANTHROPIC_API_KEY)'}`);
  return voice;
}
