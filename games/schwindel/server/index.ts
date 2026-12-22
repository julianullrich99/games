import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { GameError, defineGame } from '@games/shared';
import { LIMITS, MIN_ACTIVE, ROUND_TYPES, type RoundType, type SwAction, type SwConfig, type SwState, type SwView } from '../shared/types';
import { createState, needsAction, onAction, onPlayerChange, ranking, setVoice, start } from './engine';
import { PACKS, packInfo } from './packs';
import { createMusic } from './music';
import { viewFor } from './view';
import { createVoice } from './voice';

/*
 * Schwindel – bluffing in film noir: clueless, two truths and a lie, the fake expert.
 * Rules: engine.ts, what each seat sees: view.ts, content: packs/*.json, Ronny: lines.ts and
 * shared/explain.ts.
 */

/** Words, topics and terms each room already had (across "play again"); kept in the restart handoff */
const played = new Map<string, Set<string>>();

const DEFAULT_CONFIG: SwConfig = { packs: ['standard'], rounds: 6, types: [...ROUND_TYPES], screenMode: 'screen', narrator: true };

export function validateConfig(raw: unknown): { config: SwConfig } | { error: string } {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<SwConfig>;
  const packs = PACKS.map(p => p.id).filter(id => (Array.isArray(c.packs) ? c.packs : DEFAULT_CONFIG.packs).includes(id));
  if (!packs.length) return { error: 'schwindel.no_packs' };
  const types = ROUND_TYPES.filter((t: RoundType) => (Array.isArray(c.types) ? c.types : DEFAULT_CONFIG.types).includes(t));
  if (!types.length) return { error: 'schwindel.no_types' };
  const n = typeof c.rounds === 'number' && Number.isFinite(c.rounds) ? Math.round(c.rounds) : DEFAULT_CONFIG.rounds;
  return {
    config: {
      packs,
      rounds: Math.max(LIMITS.rounds.min, Math.min(LIMITS.rounds.max, n)),
      types,
      screenMode: c.screenMode === 'phones' ? 'phones' : 'screen',
      narrator: c.narrator !== false,
    },
  };
}

function remember(room: string, state: SwState): void {
  // Once a kind of content runs out, the engine takes anything; the list never grows past the packs
  played.set(room, new Set(state.used));
}

export default defineGame<SwState, SwAction, SwConfig, SwView>({
  id: 'schwindel',
  meta: { minPlayers: MIN_ACTIVE, maxPlayers: 20, tv: true },
  defaultConfig: DEFAULT_CONFIG,
  validateConfig,

  setup(seats, config, ctx) {
    ctx.log('game', `packs ${config.packs.join(', ')} · ${config.rounds} rounds · ${config.screenMode}`);
    return createState(seats, config, played.get(ctx.room) ?? new Set(), ctx.random);
  },

  settingsRequest(_config, request) {
    if ((request as { type?: unknown })?.type === 'packs') return PACKS.map(packInfo);
    throw new GameError('not_allowed');
  },

  server: {
    init(api) {
      const dir = [process.env.SCHWINDEL_VOICE_DIR, resolve('games/schwindel/voice')].find(d => d && existsSync(d));
      const voice = dir ? createVoice(dir, m => console.log(`[schwindel] voice: ${m}`)) : null;
      setVoice(voice);
      const music = createMusic(process.env.SCHWINDEL_MUSIC_DIR ?? resolve('games/schwindel/music'));
      if (music) {
        api.route('get', '/music/:file', (req, res) => {
          const f = music(req.params.file);
          if (!f) return res.status(404).json({ error: 'not_found' });
          res.send(f.body, f.type, f.maxAge);
        });
      }
      console.log(`[schwindel] moderator ${voice ? `${voice.size} clips` : 'silent (no voice clips)'}`);
      if (!voice) return;
      api.route('get', '/voice/:file', (req, res) => {
        const clip = voice.read(req.params.file);
        if (!clip) return res.status(404).json({ error: 'not_found' });
        res.send(clip.body, clip.type, 30 * 24 * 3600);
      });
    },
    saveRuntime: () => Object.fromEntries([...played].map(([room, ids]) => [room, [...ids]])),
    restoreRuntime(data) {
      if (!data || typeof data !== 'object') return;
      for (const [room, ids] of Object.entries(data as Record<string, unknown>)) {
        if (Array.isArray(ids)) played.set(room, new Set(ids.map(String)));
      }
    },
    roomDeleted(room) {
      played.delete(room);
    },
  },

  start(state, ctx) {
    return start(state, ctx);
  },
  onAction(state, by, action, ctx) {
    const next = onAction(state, by, action, ctx);
    if (next.phase === 'roundIntro') remember(ctx.room, next);
    return next;
  },
  onPlayerChange,
  viewFor,
  needsAction,
  result: state => (state.phase === 'over' ? { ranking: ranking(state) } : null),
});
