import { useSyncExternalStore } from 'react';
import { roomClient, type RoomSnapshot } from './roomClient';

export function useRoom(): RoomSnapshot {
  return useSyncExternalStore(roomClient.subscribe, roomClient.getSnapshot);
}
