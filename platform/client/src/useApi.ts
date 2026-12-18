import { useEffect, useState } from 'react';
import type { GameListing, RoomSummary } from '@games/shared';

let listings: Promise<GameListing[]> | null = null;

/** Server-side facts about the games (players, teams); fetched once */
export function useGameListings(): GameListing[] {
  const [data, setData] = useState<GameListing[]>([]);
  useEffect(() => {
    listings ??= fetch('/api/games').then(r => (r.ok ? r.json() : [])).catch(() => { listings = null; return []; });
    let live = true;
    void listings.then(d => { if (live) setData(d); });
    return () => { live = false; };
  }, []);
  return data;
}

/** Open rooms, refreshed every few seconds while mounted */
export function useOpenRooms(intervalMs = 3000): RoomSummary[] {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => fetch('/api/rooms', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: RoomSummary[] | null) => { if (live && d) setRooms(d); })
      .catch(() => { /* keep the old list */ });
    void load();
    const id = setInterval(() => void load(), intervalMs);
    return () => { live = false; clearInterval(id); };
  }, [intervalMs]);
  return rooms;
}
