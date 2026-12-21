import { GameError, defineGame } from '@games/shared';
import {
  DEFAULT_ROUNDS,
  LIMITS,
  MIN_ACTIVE,
  ROUND_TYPES,
  TIMER_SCALES,
  type RoundConfig,
  type SpruchAction,
  type SpruchConfig,
  type SpruchState,
  type SpruchView,
  type TimerScale,
} from '../shared/types';
import { createState, needsAction, onAction, onPlayerChange, setServices, start } from './engine';
import { setupShowServices } from './services';
import { createMusic } from './music';
import { PACKS, packInfo, promptsOf } from './packs';
import { viewFor } from './view';

/*
 * Spruchreif – a party show of round types (herd, duel, bluff, most likely).
 * Rules: engine.ts, what each seat sees: view.ts, prompts: packs/*.json.
 */

/** Prompt ids each room already played (across "play again"); kept in the restart handoff */
const played = new Map<string, Set<string>>();

const DEFAULT_CONFIG: SpruchConfig = {
  packs: ['standard'],
  rounds: DEFAULT_ROUNDS,
  timerScale: 1,
  screenMode: 'screen',
  adult: false,
  herdOddOneOut: false,
  duelWhoWroteIt: true,
  narrator: true,
};

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.max(min, Math.min(max, v));
}

export function validateConfig(raw: unknown): { config: SpruchConfig } | { error: string } {
  const c = (raw ?? {}) as Partial<SpruchConfig>;
  const adult = c.adult === true;
  const known = new Set(PACKS.map(p => p.id));
  const packs = [...new Set(Array.isArray(c.packs) ? c.packs.map(String) : DEFAULT_CONFIG.packs)].filter(id => known.has(id));
  if (packs.length === 0) return { error: 'spruchreif.no_packs' };
  if (!adult && packs.some(id => PACKS.find(p => p.id === id)!.ageRating >= 18)) return { error: 'spruchreif.adult_needed' };
  const rounds: RoundConfig[] = (Array.isArray(c.rounds) ? c.rounds : DEFAULT_CONFIG.rounds)
    .filter((r): r is RoundConfig => !!r && ROUND_TYPES.includes((r as RoundConfig).type))
    .slice(0, LIMITS.rounds.max)
    .map(r => {
      const lim = r.type === 'duel' ? LIMITS.duelPasses : LIMITS.prompts;
      const multiplier = (LIMITS.multipliers as readonly number[]).includes(r.multiplier) ? r.multiplier : 1;
      return { type: r.type, prompts: clamp(r.prompts, lim.min, lim.max, lim.min), multiplier };
    });
  if (rounds.length < LIMITS.rounds.min) return { error: 'spruchreif.no_rounds' };
  return {
    config: {
      packs,
      rounds,
      timerScale: TIMER_SCALES.includes(c.timerScale as TimerScale) ? (c.timerScale as TimerScale) : 1,
      screenMode: c.screenMode === 'phones' ? 'phones' : 'screen',
      adult,
      herdOddOneOut: c.herdOddOneOut === true,
      duelWhoWroteIt: c.duelWhoWroteIt !== false,
      narrator: c.narrator !== false,
    },
  };
}

export default defineGame<SpruchState, SpruchAction, SpruchConfig, SpruchView>({
  id: 'spruchreif',
  meta: { minPlayers: MIN_ACTIVE, maxPlayers: 20, tv: true },
  defaultConfig: DEFAULT_CONFIG,
  validateConfig,

  setup(seats, config, ctx) {
    const all = promptsOf(config.packs);
    const seen = played.get(ctx.room) ?? new Set<string>();
    const { state, recycled } = createState(seats, config, all, seen, ctx.random);
    // A type that ran out starts over: forget what was played of it
    for (const type of recycled) for (const id of [...seen]) if (id.split(':')[1] === type) seen.delete(id);
    played.set(ctx.room, seen);
    if (recycled.length) ctx.log('prompts', `reusing prompts of ${recycled.join(', ')}`);
    ctx.log('game', `packs ${config.packs.join(', ')} · ${state.rounds.map(r => `${r.type}×${r.prompts}`).join(' → ')} · ${config.screenMode}`);
    return state;
  },

  settingsRequest(_config, request) {
    if ((request as { type?: unknown })?.type === 'packs') return PACKS.map(packInfo);
    throw new GameError('not_allowed');
  },

  server: {
    init(api) {
      const voice = setupShowServices(setServices);
      if (voice) {
        api.route('get', '/voice/:file', (req, res) => {
          const clip = voice.read(req.params.file);
          if (!clip) return res.status(404).json({ error: 'not_found' });
          res.send(clip.body, clip.type, 30 * 24 * 3600);
        });
      }
      const music = createMusic();
      if (music) {
        api.route('get', '/music/:file', (req, res) => {
          const f = music.read(req.params.file);
          if (!f) return res.status(404).json({ error: 'not_found' });
          res.send(f.body, f.type, f.maxAge);
        });
      }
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

  start,

  onAction(state, by, action, ctx) {
    const next = onAction(state, by, action, ctx);
    // Remember drawn prompts for this room (no repeats on "play again")
    const seen = played.get(ctx.room) ?? new Set<string>();
    for (const id of next.used) seen.add(id);
    played.set(ctx.room, seen);
    return next;
  },

  onPlayerChange,
  viewFor,
  needsAction,

  result(state) {
    if (state.phase !== 'over') return null;
    const score = (id: string) => state.scores[id] ?? 0;
    const ranked = [...state.players].sort((a, b) => score(b.id) - score(a.id));
    return {
      ranking: ranked.map(p => ({ id: p.id, place: 1 + ranked.filter(o => score(o.id) > score(p.id)).length, score: score(p.id) })),
    };
  },
});
