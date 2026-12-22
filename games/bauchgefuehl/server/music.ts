import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * The show music: pre-rendered loops in games/bauchgefuehl/music (see scripts/music).
 * Only files named in its manifest are served; without them the client plays its own small groove.
 */
export interface Music {
  read(file: string): { body: Buffer; type: string; maxAge: number } | null;
}

export function createMusic(dir = process.env.BAUCHGEFUEHL_MUSIC_DIR ?? resolve('games/bauchgefuehl/music')): Music | null {
  const path = join(dir, 'manifest.json');
  if (!existsSync(path)) return null;
  let files: Set<string>;
  try {
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as { tracks: Record<string, { stems: Record<string, { file: string }> }> };
    files = new Set(Object.values(manifest.tracks).flatMap(t => Object.values(t.stems).map(s => s.file)));
  } catch {
    return null;
  }
  return {
    read(file) {
      const json = file === 'manifest.json';
      if (!json && !files.has(file)) return null;
      try {
        // Stem URLs carry a content version (?v=), so they can be cached for long
        return { body: readFileSync(join(dir, file)), type: json ? 'application/json' : 'audio/mpeg', maxAge: json ? 300 : 30 * 24 * 3600 };
      } catch {
        return null;
      }
    },
  };
}
