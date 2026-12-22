import type { AnyGamePlugin, GameListing } from '@games/shared';
import bauchgefuehl from '@games/bauchgefuehl/server';
import estimate from '@games/estimate/server';
import hitster from '@games/hitster/server';
import spruchreif from '@games/spruchreif/server';
import schwindel from '@games/schwindel/server';

/** Every game on this server. Adding a game = one import + one entry. */
const ALL: AnyGamePlugin[] = [estimate, hitster, spruchreif, bauchgefuehl, schwindel];

export const games = new Map(ALL.map(g => [g.id, g]));

export const gameListings: GameListing[] = ALL.map(g => ({
  id: g.id,
  minPlayers: g.meta.minPlayers,
  maxPlayers: g.meta.maxPlayers,
  tv: g.meta.tv,
  teams: g.meta.teams ?? false,
}));
