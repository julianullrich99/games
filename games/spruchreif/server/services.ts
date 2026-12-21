import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { NarrationClip, NarrationLine } from '../shared/types';
import { createAi } from './ai';
import { ROUND_INTRO, WELCOME_FALLBACK } from './lines';
import type { ShowServices } from './engine';
import { createVoice, openAiEngine, piperEngine, type Engine, type Voice } from './voice';

/*
 * Wires the show's outside helpers from the environment (all optional):
 *   ANTHROPIC_API_KEY   Claude: moderator comments, herd jury, stand-in lies
 *   TTS_URL             speech server: OpenAI-style (…/v1, e.g. Chatterbox) or Piper's HTTP server
 *   TTS_KEY, TTS_VOICE  its key and voice; TTS_OPTIONS: JSON added to each request
 *   TTS_FALLBACK_URL    Piper's HTTP server, speaks when the first one is down
 * Without a speech server there is no moderator voice; without the key the moderator only
 * reads fixed lines and the herd / bluff use the plain rules.
 */

const log = (message: string) => console.log(`[spruchreif] ${message}`);
const env = (name: string) => process.env[name]?.trim() || undefined;

function engineFor(url: string, primary: boolean): Engine {
  if (/\/v1\/?$/.test(url)) {
    let extra: Record<string, unknown> | undefined;
    try { extra = env('TTS_OPTIONS') ? JSON.parse(env('TTS_OPTIONS')!) : undefined; } catch { log('TTS_OPTIONS is not JSON, ignored'); }
    return openAiEngine({ url, key: env('TTS_KEY'), voice: env('TTS_VOICE') ?? 'deutsch', extra });
  }
  return piperEngine({ url, voice: primary ? env('TTS_VOICE') : undefined, speaker: primary ? env('TTS_SPEAKER') : undefined });
}

export function setupShowServices(apply: (services: ShowServices) => void): Voice | null {
  const key = env('ANTHROPIC_API_KEY');
  const ai = key ? createAi(key, m => log(`ai: ${m}`)) : null;

  const urls = [env('TTS_URL'), env('TTS_FALLBACK_URL')].filter((u): u is string => !!u);
  const state = process.env.HANDOFF_FILE ? dirname(process.env.HANDOFF_FILE) : tmpdir();
  const voice = urls.length
    ? createVoice({ engines: urls.map((u, i) => engineFor(u, i === 0)), cacheDir: join(state, 'spruchreif-voice'), log: m => log(`voice: ${m}`) })
    : null;

  async function textOf(line: NarrationLine, adult: boolean): Promise<string> {
    if ('text' in line) return line.text;
    let text = line.fallback;
    if (ai) {
      try {
        text = await ai.line(line.react, line.facts, adult);
      } catch (err) {
        log(`ai line '${line.react}' failed: ${(err as Error).message}`);
      }
    }
    if (!text) throw new Error('nothing to say');
    return line.then ? `${text} ${line.then}` : text;
  }

  const narrate = voice
    ? async (line: NarrationLine, adult: boolean): Promise<NarrationClip> => {
      const text = await textOf(line, adult);
      return { ...(await voice.speak(text)), text };
    }
    : null;

  apply({ ai, narrate });
  // Round intros are fixed: made once, so they play the moment the round starts
  if (voice) setTimeout(() => void voice.warm([...Object.values(ROUND_INTRO).flat(), ...WELCOME_FALLBACK]), 2000);
  log(`moderator ${voice ? `voice ${urls.map(u => new URL(u).host).join(' → ')}` : 'off (no TTS_URL)'}, ai ${ai ? 'on' : 'off (no ANTHROPIC_API_KEY)'}`);
  return voice;
}
