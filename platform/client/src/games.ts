import type { AnyClientGame } from '@games/shared';
import bauchgefuehl from '@games/bauchgefuehl/client';
import estimate from '@games/estimate/client';
import hitster from '@games/hitster/client';
import spruchreif from '@games/spruchreif/client';
import schwindel from '@games/schwindel/client';

/** Every game's client part. Adding a game = one import + one entry (and the same on the server). */
export const clientGames: AnyClientGame[] = [estimate, hitster, spruchreif, bauchgefuehl, schwindel];

export const clientGame = (id: string): AnyClientGame | undefined => clientGames.find(g => g.id === id);
