import type { GameAudio } from '@games/shared';
import { audioContext, createGameAudio, onMutedChange } from './audio';
import { musicVolume, onMusicChange, setGameMusic } from './music';
import { roomClient } from './socket/roomClient';

/** One audio helper for every game on this device */
export const gameAudio: GameAudio = {
  ...createGameAudio(roomClient.log),
  context: audioContext,
  ownMusic: setGameMusic,
  musicVolume,
  onChange(fn) {
    const offMusic = onMusicChange(fn);
    const offMute = onMutedChange(() => fn());
    return () => { offMusic(); offMute(); };
  },
};
