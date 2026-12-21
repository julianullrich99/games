import { GameError, defineGame, type PlayerId, type Viewer } from '@games/shared';
import {
  CARDS_TO_WIN,
  COOP,
  TURN_SECONDS_OPTIONS,
  type Card,
  type EntityView,
  type GameMode,
  type HitsterAction,
  type HitsterConfig,
  type HitsterState,
  type HitsterView,
  type PreviewTrack,
  type SettingsRequest,
  type TurnView,
} from '../shared/types';
import { createRules, createState, emptyStats, entityOfPlayer, isOnTurn, result, type Services } from './engine';
import { SpotifyClient } from './spotify/client';
import { fetchEmbedPreviewUrl, isValidSpotifyTrackId } from './spotify/embedPreview';
import { OriginalYears } from './spotify/originalYears';
import * as audio from './audio';

/*
 * Hitster as a plugin. Spotify (Client Credentials, never sent to a client) builds the deck from
 * public embed pages and search; MusicBrainz moves years back to the original release.
 * Without SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET the deck comes from built-in mock tracks
 * (no audio) — enough for development.
 */

const MODES: GameMode[] = ['original', 'pro', 'expert', 'cooperative'];
const STARTING_YEARS_DEADLINE_MS = 8_000;

const clientId = process.env.SPOTIFY_CLIENT_ID ?? '';
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET ?? '';
const mock = !clientId || !clientSecret || process.env.TEST_MODE === 'true';
if (mock) console.warn('[hitster] SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET not set — mock tracks without audio');
const spotify = new SpotifyClient(clientId, clientSecret, mock);
const contact = process.env.MUSICBRAINZ_CONTACT?.trim();
const originalYears = new OriginalYears(`GamesPlatform-Hitster/1.0${contact ? ` ( ${contact} )` : ''}`, fetch, undefined, !mock);

const services: Services = {
  async streamUrl(card) {
    if (card.streamUrl) return card.streamUrl;
    if (mock || !isValidSpotifyTrackId(card.trackId)) return null;
    return fetchEmbedPreviewUrl(card.trackId);
  },
  originalYear: card => originalYears.lookup(card, true),
  yearChecked: card => originalYears.known(card) !== undefined,
  speaker: audio.speaker,
  play: audio.play,
  verify: audio.verify,
  pause: audio.pause,
};

const rules = createRules(services);

async function fetchDeck(source: string): Promise<Card[]> {
  try {
    return source ? await spotify.getTracksForLabel(source) : await spotify.getRandomTracks(60);
  } catch (err) {
    throw new GameError('hitster.deck_failed', { reason: err instanceof Error ? err.message : String(err) });
  }
}

/*
 * Decks loaded ahead (lobby: game picked / settings changed), per room. Start takes the prepared
 * deck, so the round begins right away; its first cards' years are already being checked.
 */
const PREPARED_TTL_MS = 15 * 60 * 1000;
const prepared = new Map<string, { source: string; at: number; deck: Promise<Card[]> }>();

function prepareDeck(room: string, source: string, log: (m: string) => void): void {
  const cur = prepared.get(room);
  if (cur && cur.source === source && Date.now() - cur.at < PREPARED_TTL_MS) return;
  const started = Date.now();
  const deck = fetchDeck(source).then(cards => {
    log(`deck "${source || 'mixed'}" ready ahead: ${cards.length} cards in ${Date.now() - started}ms`);
    // Starting cards first (one per player), then the rest in draw order
    originalYears.warm(cards);
    return cards;
  });
  deck.catch(() => { if (prepared.get(room)?.deck === deck) prepared.delete(room); });
  prepared.set(room, { source, at: Date.now(), deck });
}

async function loadDeck(room: string, source: string): Promise<Card[]> {
  const cur = prepared.get(room);
  prepared.delete(room);
  if (cur && cur.source === source && Date.now() - cur.at < PREPARED_TTL_MS) {
    try { return await cur.deck; } catch { /* fetch again below */ }
  }
  return fetchDeck(source);
}

/** Starting cards are face up right away: fix their years first (with a deadline). */
async function correctStartingCards(cards: Card[], count: number, log: (m: string) => void): Promise<Card[]> {
  const head = cards.slice(0, count);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>(r => { timer = setTimeout(r, STARTING_YEARS_DEADLINE_MS); });
  await Promise.race([Promise.all(head.map(c => originalYears.lookup(c, true))), deadline]);
  clearTimeout(timer);
  const fixed = head.map(c => {
    const year = originalYears.known(c);
    if (year === undefined || year === null || year >= c.releaseYear) return c;
    log(`"${c.title}" – ${c.artist}: ${c.releaseYear} → ${year} (MusicBrainz)`);
    return OriginalYears.corrected(c, year);
  });
  return [...fixed, ...cards.slice(count)];
}

function viewTurn(state: HitsterState, viewer: Viewer): TurnView | null {
  const turn = state.turn;
  if (!turn) return null;
  const flipped = turn.phase === 'flip';
  const onTurn = viewer !== 'tv' && viewer !== 'spectator' && isOnTurn(state, viewer);
  return {
    seq: turn.seq,
    activeId: turn.activeId,
    entityId: state.config.mode === 'cooperative' ? COOP : turn.activeId,
    phase: turn.phase,
    streamUrl: flipped ? undefined : turn.streamUrl,
    playAt: turn.playAt,
    audioSeq: turn.audioSeq,
    speaker: turn.speaker,
    deadline: turn.deadline,
    position: turn.position,
    challengeEnds: turn.challengeEnds,
    challengers: turn.challengers,
    named: turn.named,
    albumArt: !flipped && onTurn ? turn.card?.albumArt : undefined,
    card: flipped && turn.card ? turn.card : undefined,
    guess: flipped ? turn.guess : undefined,
    result: turn.result,
    nextAt: turn.nextAt,
  };
}

export default defineGame<HitsterState, HitsterAction, HitsterConfig, HitsterView>({
  id: 'hitster',
  meta: { minPlayers: 1, maxPlayers: 20, tv: true, teams: true },
  defaultConfig: { source: '', mode: 'original', cardsToWin: CARDS_TO_WIN.default, turnSeconds: 60, tokensEnabled: true },

  validateConfig(raw) {
    const c = (raw ?? {}) as Partial<HitsterConfig>;
    const mode = MODES.includes(c.mode as GameMode) ? (c.mode as GameMode) : 'original';
    const cards = Math.round(Number(c.cardsToWin));
    const cardsToWin = Number.isFinite(cards) ? Math.min(CARDS_TO_WIN.max, Math.max(CARDS_TO_WIN.min, cards)) : CARDS_TO_WIN.default;
    const turnSeconds = (TURN_SECONDS_OPTIONS as readonly (number | null)[]).includes(c.turnSeconds ?? null) ? c.turnSeconds ?? null : 60;
    const source = typeof c.source === 'string' ? c.source.trim().slice(0, 300) : '';
    return { config: { source, mode, cardsToWin, turnSeconds, tokensEnabled: c.tokensEnabled !== false } };
  },

  async setup(players, config, ctx) {
    const teams = config.mode === 'cooperative' ? null : ctx.teams;
    const entities = config.mode === 'cooperative' ? players.length : teams?.length ?? players.length;
    const fetched = await loadDeck(ctx.room, config.source);
    if (fetched.length < entities + 5) throw new GameError('hitster.not_enough_tracks');
    originalYears.warm(fetched);
    const deck = await correctStartingCards(fetched, entities, m => ctx.log('years', m));
    ctx.log('round', `mode ${config.mode}, ${config.cardsToWin} to win, ${config.turnSeconds ?? '∞'}s/turn, deck "${config.source || 'mixed'}" → ${deck.length} cards${mock ? ' (mock)' : ''}`);
    return createState(players, teams, config, deck, ctx.random);
  },

  prepare(config, ctx) {
    prepareDeck(ctx.room, config.source, m => ctx.log('deck', m));
  },

  async settingsRequest(config, request, ctx) {
    const req = request as SettingsRequest | audio.AudioRequest;
    if (req?.type === 'status') return { mock };
    if (req?.type?.startsWith('audio') || req?.type === 'player_token' || req?.type === 'tv_ready') {
      return audio.handle(req as audio.AudioRequest, ctx.room, ctx.player, ctx.admin);
    }
    if (req?.type === 'search') {
      if (!ctx.admin) throw new GameError('not_admin');
      const query = String(req.query ?? '').trim().slice(0, 100);
      if (query.length < 2) return [];
      try {
        const hits = await spotify.findPlaylists(query);
        ctx.log('settings', `playlist search "${query}" → ${hits.length}`);
        return hits;
      } catch (err) {
        throw new GameError('hitster.deck_failed', { reason: err instanceof Error ? err.message : String(err) });
      }
    }
    if (req?.type !== 'preview') throw new GameError('hitster.bad_request');
    if (!ctx.admin) throw new GameError('not_admin');
    const source = String(req.source ?? '').trim().slice(0, 300);
    const cards = await fetchDeck(source);
    originalYears.warm(cards);
    // Same source as the settings: keep it as the prepared deck, start will use it
    if (source === config.source) prepared.set(ctx.room, { source, at: Date.now(), deck: Promise.resolve(cards) });
    const tracks: PreviewTrack[] = cards.slice(0, 100).map(c => {
      const year = originalYears.known(c);
      return {
        title: c.title,
        artist: c.artist,
        year: typeof year === 'number' && year < c.releaseYear ? year : c.releaseYear,
        albumArt: c.albumArt,
        streamUrl: c.streamUrl ?? null,
      };
    });
    ctx.log('settings', `preview "${source || 'mixed'}" → ${tracks.length} tracks`);
    return tracks;
  },

  server: {
    init: audio.init,
    saveRuntime: () => ({ years: originalYears.exportCache(), audio: audio.saveRuntime() }),
    restoreRuntime(data) {
      const d = data as { years?: Array<[string, number | null]>; audio?: unknown } | null;
      if (Array.isArray(d?.years)) originalYears.importCache(d.years);
      audio.restoreRuntime(d?.audio);
    },
    roomDeleted(room) {
      prepared.delete(room);
      audio.roomDeleted(room);
    },
  },

  start: rules.start,
  onAction: rules.onAction,
  onPlayerChange: rules.onPlayerChange,

  viewFor(state, viewer): HitsterView {
    const entities: EntityView[] = Object.values(state.entities).map(e => ({
      id: e.id,
      name: e.name,
      members: e.members,
      cards: state.timelines[e.id] ?? [],
      tokens: state.tokens[e.id] ?? 0,
      offline: e.members.length > 0 && e.members.every(m => state.offline.includes(m)),
      playing: e.id === COOP || state.turnOrder.includes(e.id),
      stats: state.stats?.[e.id] ?? emptyStats(),
    }));
    // Turn order first
    const order = (id: string) => (state.turnOrder.includes(id) ? state.turnOrder.indexOf(id) : 999);
    entities.sort((a, b) => order(a.id) - order(b.id));
    return {
      config: state.config,
      entities,
      turnOrder: state.turnOrder,
      turn: viewTurn(state, viewer),
      deckLeft: state.deck.length,
      log: state.log.slice(-20),
      over: state.over,
      winner: state.winner,
      myEntity: viewer === 'tv' || viewer === 'spectator' ? null : entityOfPlayer(state, viewer as PlayerId),
    };
  },

  needsAction(state, player) {
    const turn = state.turn;
    return !state.over && !!turn && turn.phase === 'place' && isOnTurn(state, player);
  },

  result,
});
