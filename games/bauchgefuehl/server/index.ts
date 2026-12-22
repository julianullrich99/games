import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { GameError, defineGame } from '@games/shared';
import { LIMITS, MIN_PLAYERS, ROUND_TYPES, TEMPOS, type BgAction, type BgConfig, type BgState, type BgView, type RoundType, type Tempo } from '../shared/types';
import { createState, needsAction, onAction, onPlayerChange, setVoice, start } from './engine';
import { createMusic } from './music';
import { PACKS, itemsOf, packInfo } from './packs';
import { viewFor } from './view';
import { createVoice } from './voice';

/*
 * Bauchgefühl – a party show about how well people know each other.
 * Rules and flow: engine.ts, numbers: shared/scoring.ts, what each seat sees: view.ts,
 * what Ronny says: lines.ts and shared/explain.ts, questions: packs/*.json.
 */

/** Questions each room already had (across "play again"); kept in the restart handoff */
const played = new Map<string, Set<string>>();

const DEFAULT_CONFIG: BgConfig = { packs: ['standard'], rounds: 8, types: [...ROUND_TYPES], tempo: 'normal', narrator: true };

export function validateConfig(raw: unknown): { config: BgConfig } | { error: string } {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<BgConfig>;
  const packs = PACKS.map(p => p.id).filter(id => (Array.isArray(c.packs) ? c.packs : DEFAULT_CONFIG.packs).includes(id));
  if (!packs.length) return { error: 'bauchgefuehl.no_packs' };
  const types = ROUND_TYPES.filter((t: RoundType) => (Array.isArray(c.types) ? c.types : ROUND_TYPES).includes(t));
  if (!types.length) return { error: 'bauchgefuehl.no_types' };
  const rounds = typeof c.rounds === 'number' && Number.isFinite(c.rounds) ? Math.round(c.rounds) : DEFAULT_CONFIG.rounds;
  return {
    config: {
      packs,
      types,
      rounds: Math.max(LIMITS.rounds.min, Math.min(LIMITS.rounds.max, rounds)),
      tempo: TEMPOS.includes(c.tempo as Tempo) ? (c.tempo as Tempo) : 'normal',
      narrator: c.narrator !== false,
    },
  };
}

function remember(room: string, ids: string[]): void {
  const seen = played.get(room) ?? new Set<string>();
  for (const id of ids) seen.add(id);
  played.set(room, seen);
}

const log = (message: string) => console.log(`[bauchgefuehl] ${message}`);

export default defineGame<BgState, BgAction, BgConfig, BgView>({
  id: 'bauchgefuehl',
  meta: { minPlayers: MIN_PLAYERS, maxPlayers: 20, tv: true },
  defaultConfig: DEFAULT_CONFIG,
  validateConfig,

  setup(seats, config, ctx) {
    const seen = played.get(ctx.room) ?? new Set<string>();
    const { state, recycled } = createState(seats, config, itemsOf(config.packs), seen, ctx.random);
    // A type that ran out starts over: forget what was played of it
    for (const type of recycled) for (const id of [...seen]) if (id.split(':')[1] === type) seen.delete(id);
    ctx.log('game', `packs ${config.packs.join(', ')} · ${state.plan.join(' → ')} · ${config.tempo}${recycled.length ? ` · reusing ${recycled.join(', ')}` : ''}`);
    return state;
  },

  settingsRequest(_config, request) {
    if ((request as { type?: unknown } | null)?.type === 'packs') return PACKS.map(packInfo);
    throw new GameError('not_allowed');
  },

  server: {
    init(api) {
      // Loops rendered by scripts/music; without them the TV plays its small built-in groove
      const music = createMusic();
      log(music ? 'music ready' : 'no music files');
      if (music) {
        api.route('get', '/music/:file', (req, res) => {
          const file = music.read(req.params.file);
          if (!file) return res.status(404).json({ error: 'not_found' });
          res.send(file.body, file.type, file.maxAge);
        });
      }
      // Clips made by scripts/gen-voice.mjs; without them Ronny is silent and the show runs on the clock
      const dir = [process.env.BAUCHGEFUEHL_VOICE_DIR, resolve('games/bauchgefuehl/voice')].find(d => d && existsSync(d));
      const voice = dir ? createVoice(dir, m => log(`voice: ${m}`)) : null;
      setVoice(voice);
      log(voice ? `Ronny has ${voice.size} clips` : 'Ronny is silent (no voice clips)');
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
      for (const [room, ids] of Object.entries(data as Record<string, unknown>)) if (Array.isArray(ids)) played.set(room, new Set(ids.map(String)));
    },
    roomDeleted: room => { played.delete(room); },
  },

  start(state, ctx) {
    return start(state, ctx);
  },
  onAction(state, by, action, ctx) {
    const next = onAction(state, by, action, ctx);
    remember(ctx.room, next.used);
    return next;
  },
  onPlayerChange,
  viewFor,
  needsAction,

  result(state) {
    if (state.phase !== 'over') return null;
    const score = (id: string) => state.scores[id] ?? 0;
    const ranked = [...state.players].sort((a, b) => score(b.id) - score(a.id));
    return { ranking: ranked.map(p => ({ id: p.id, place: 1 + ranked.filter(o => score(o.id) > score(p.id)).length, score: score(p.id) })) };
  },
});
