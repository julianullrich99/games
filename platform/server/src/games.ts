import type { AnyGamePlugin, GameListing } from '@games/shared';
import estimate from '@games/estimate/server';

/** Every game on this server. Adding a game = one import + one entry. */
const ALL: AnyGamePlugin[] = [estimate];

export const games = new Map(ALL.map(g => [g.id, g]));

export const gameListings: GameListing[] = ALL.map(g => ({
  id: g.id,
  minPlayers: g.meta.minPlayers,
  maxPlayers: g.meta.maxPlayers,
  tv: g.meta.tv,
}));
