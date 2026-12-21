import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NarrationClip } from '../shared/types';

/*
 * The moderator's voice is made ahead of time (scripts/gen-voice.mjs): one MP3 per line in
 * games/spruchreif/voice/, listed in manifest.json by a hash of the text. At show time a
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

// ── MP3 length (no ffmpeg on the build machine) ─────────────────────────────

const BITRATES: Record<string, number[]> = {
  // [version][layer III] kbit/s by index
  v1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  v2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Play time of an MP3 in ms, by walking its frame headers (layer III) */
export function mp3Ms(body: Buffer): number {
  let at = 0;
  // ID3v2 tag in front
  if (body.length > 10 && body.toString('latin1', 0, 3) === 'ID3') {
    at = 10 + ((body[6] & 0x7f) << 21 | (body[7] & 0x7f) << 14 | (body[8] & 0x7f) << 7 | (body[9] & 0x7f));
  }
  let seconds = 0;
  while (at + 4 <= body.length) {
    const b1 = body[at + 1], b2 = body[at + 2];
    if (body[at] !== 0xff || (b1 & 0xe0) !== 0xe0) { at += 1; continue; }
    const version = (b1 >> 3) & 3; // 3: MPEG1, 2: MPEG2, 0: MPEG2.5
    const layer = (b1 >> 1) & 3; // 1: layer III
    const bitrate = (version === 3 ? BITRATES.v1 : BITRATES.v2)[(b2 >> 4) & 15];
    const rate = RATES[version]?.[(b2 >> 2) & 3];
    if (version === 1 || layer !== 1 || !bitrate || !rate) { at += 1; continue; }
    const samples = version === 3 ? 1152 : 576;
    const padding = (b2 >> 1) & 1;
    const size = Math.floor((samples / 8) * bitrate * 1000 / rate) + padding;
    seconds += samples / rate;
    at += size;
  }
  return Math.round(seconds * 1000);
}
