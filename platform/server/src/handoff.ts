import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'fs';
import type { Room } from './rooms';

/*
 * State file: rooms survive restarts, updates and crashes.
 *
 * The server writes every room (incl. game state, RNG seed and pending timers) and each game's
 * runtime data (GamePlugin.server.saveRuntime) to one file, shortly after every change and on
 * shutdown. The next server reads it on start and carries on; browsers reconnect by themselves
 * and rejoin their seats. The file holds token hashes and game secrets: mode 600, never served.
 * A file older than MAX_AGE_MS is ignored (empty rooms have long expired by then anyway).
 */

export const HANDOFF_VERSION = 3;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface Handoff {
  version: number;
  savedAt: number;
  rooms: Room[];
  /** gameId → that game's saveRuntime() result */
  runtime: Record<string, unknown>;
}

/** Atomic: write a temp file, then rename it over the old one */
export function writeHandoff(path: string, rooms: Room[], runtime: Record<string, unknown> = {}, now = Date.now()): void {
  const tmp = `${path}.tmp`;
  const handoff: Handoff = { version: HANDOFF_VERSION, savedAt: now, rooms, runtime };
  writeFileSync(tmp, JSON.stringify(handoff), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}

/** Null when missing, stale, from an unknown version or unreadable. The file stays in place. */
export function readHandoff(path: string, now = Date.now()): Pick<Handoff, 'rooms' | 'runtime'> | null {
  if (!existsSync(path)) return null;
  try {
    const handoff = JSON.parse(readFileSync(path, 'utf8')) as Partial<Handoff>;
    if (typeof handoff.version !== 'number' || handoff.version < 1 || handoff.version > HANDOFF_VERSION) return null;
    if (typeof handoff.savedAt !== 'number' || now - handoff.savedAt > MAX_AGE_MS || !Array.isArray(handoff.rooms)) return null;
    return { rooms: handoff.rooms, runtime: handoff.runtime ?? {} };
  } catch {
    return null;
  }
}

/** Writes at most once per delayMs; flush() writes a pending change right away */
export function throttledWriter(write: () => void, delayMs: number, onError: (err: unknown) => void) {
  let timer: NodeJS.Timeout | null = null;
  const run = () => {
    timer = null;
    try { write(); } catch (err) { onError(err); }
  };
  return {
    soon(): void {
      if (!timer) timer = setTimeout(run, delayMs);
    },
    flush(): void {
      if (timer) clearTimeout(timer);
      run();
    },
  };
}
