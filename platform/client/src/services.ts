import { createGameAudio } from './audio';
import { roomClient } from './socket/roomClient';

/** One audio helper for every game on this device */
export const gameAudio = createGameAudio(roomClient.log);
