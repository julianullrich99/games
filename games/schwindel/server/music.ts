import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type MusicFile = { body: Buffer; type: string; maxAge: number };

/** The rendered loops (scripts/music --game schwindel). Only files named in the manifest are served; none: silence. */
export function createMusic(dir: string): ((file: string) => MusicFile | null) | null {
  const path = join(dir, 'manifest.json');
  if (!existsSync(path)) return null;
  let files: Set<string>;
  try {
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as { tracks: Record<string, { stems: Record<string, { file: string }> }> };
    files = new Set(Object.values(manifest.tracks).flatMap(t => Object.values(t.stems).map(s => s.file)));
  } catch {
    return null;
  }
  return file => {
    const json = file === 'manifest.json';
    if (!json && !files.has(file)) return null;
    try {
      // Stem URLs carry a content version (?v=), so they can be cached for long
      return { body: readFileSync(join(dir, file)), type: json ? 'application/json' : 'audio/mpeg', maxAge: json ? 300 : 30 * 24 * 3600 };
    } catch {
      return null;
    }
  };
}
