import { chmodSync, existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs';
import type { Room } from './rooms';

/*
 * Restart handoff: running games survive a server update.
 *
 * On SIGTERM the server writes every room (incl. game state, RNG seed and pending timers) and
 * each game's runtime data (GamePlugin.server.saveRuntime) to one file; the next server reads it
 * on start, deletes it at once and carries on. Browsers reconnect by themselves and rejoin their
 * seats. Not storage: a file older than MAX_AGE_MS is a crash leftover and is ignored.
 */

export const HANDOFF_VERSION = 2;
export const MAX_AGE_MS = 10 * 60 * 1000;

export interface Handoff {
  version: number;
  savedAt: number;
  rooms: Room[];
  /** gameId → that game's saveRuntime() result */
  runtime: Record<string, unknown>;
}

export function writeHandoff(path: string, rooms: Room[], runtime: Record<string, unknown> = {}, now = Date.now()): void {
  const tmp = `${path}.tmp`;
  const handoff: Handoff = { version: HANDOFF_VERSION, savedAt: now, rooms, runtime };
  writeFileSync(tmp, JSON.stringify(handoff), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}

/** Read and delete the file. Null when missing, stale, from an unknown version or unreadable. */
export function takeHandoff(path: string, now = Date.now()): Pick<Handoff, 'rooms' | 'runtime'> | null {
  if (!existsSync(path)) return null;
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } finally {
    try { unlinkSync(path); } catch { /* already gone */ }
  }
  try {
    const handoff = JSON.parse(raw) as Partial<Handoff>;
    if ((handoff.version !== 1 && handoff.version !== HANDOFF_VERSION) || typeof handoff.savedAt !== 'number') return null;
    if (now - handoff.savedAt > MAX_AGE_MS || !Array.isArray(handoff.rooms)) return null;
    return { rooms: handoff.rooms, runtime: handoff.runtime ?? {} };
  } catch {
    return null;
  }
}
