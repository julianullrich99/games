import type { AnyClientGame } from '@games/shared';
import estimate from '@games/estimate/client';
import hitster from '@games/hitster/client';

/** Every game's client part. Adding a game = one import + one entry (and the same on the server). */
export const clientGames: AnyClientGame[] = [estimate, hitster];

export const clientGame = (id: string): AnyClientGame | undefined => clientGames.find(g => g.id === id);
