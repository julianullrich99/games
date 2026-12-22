import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NarrationClip } from '../shared/types';

/*
 * Ronny's voice is made ahead of time (scripts/gen-voice.mjs): one MP3 per line in
 * games/bauchgefuehl/voice/, listed in manifest.json by a hash of the text. At show time a
 * line is only looked up: no speech engine, no waiting. A text without a clip stays silent.
 */

export interface ManifestEntry { file: string; ms: number; mood?: string; style?: string }
export type Manifest = Record<string, ManifestEntry>;

export interface Voice {
  /** The clip for exactly this text, or null when it wasn't voiced */
  clip(text: string): NarrationClip | null;
  /** The clip's bytes and type, or null for an unknown name */
  read(file: string): { body: Buffer; type: string } | null;
  /** Number of clips */
  size: number;
}

/** Key of a line in the manifest (whitespace doesn't matter) */
export function voiceKey(text: string): string {
  return createHash('sha1').update(text.replace(/\s+/g, ' ').trim()).digest('hex');
}

export function createVoice(dir: string, log: (message: string) => void = () => {}): Voice | null {
  const path = join(dir, 'manifest.json');
  if (!existsSync(path)) return null;
  let manifest: Manifest;
  try {
    manifest = JSON.parse(readFileSync(path, 'utf8')) as Manifest;
  } catch (err) {
    log(`manifest unreadable: ${(err as Error).message}`);
    return null;
  }
  const files = new Set(Object.values(manifest).map(e => e.file));
  return {
    size: files.size,
    clip(text) {
      const entry = manifest[voiceKey(text)];
      return entry ? { file: entry.file, ms: entry.ms, text } : null;
    },
    read(file) {
      if (!files.has(file)) return null;
      try {
        return { body: readFileSync(join(dir, file)), type: 'audio/mpeg' };
      } catch {
        return null;
      }
    },
  };
}
