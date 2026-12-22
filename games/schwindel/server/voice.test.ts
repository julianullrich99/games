import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { explainSteps, VARIANTS } from '../shared/explain';
import { ROUND_TYPES } from '../shared/types';
import { fixedLines } from './lines';
import { createMusic } from './music';
import { createVoice, voiceKey, type Manifest } from './voice';
import { voiceLines } from './voiceLines';

const VOICE = join(__dirname, '..', 'voice');
const MUSIC = join(__dirname, '..', 'music');

describe('moderator texts', () => {
  it('no text twice in two moods, none empty', () => {
    const all = voiceLines();
    expect(all.every(l => l.text.trim().length > 5)).toBe(true);
    expect(new Set(all.map(l => l.text)).size).toBe(all.length);
  });

  it('the generator knows every explanation of every variant and every fixed line', () => {
    const texts = new Set(voiceLines().map(l => l.text));
    for (const type of ROUND_TYPES) for (const v of VARIANTS) for (const s of explainSteps(type, v)) expect(texts).toContain(s.spoken);
    for (const l of fixedLines()) expect(texts).toContain(l.text);
  });

  it.runIf(existsSync(join(VOICE, 'manifest.json')))('every line has a clip of a plausible length', () => {
    const manifest = JSON.parse(readFileSync(join(VOICE, 'manifest.json'), 'utf8')) as Manifest;
    const voice = createVoice(VOICE)!;
    for (const { text } of voiceLines()) {
      const clip = manifest[voiceKey(text)];
      expect(clip, text).toBeTruthy();
      expect(voice.read(clip.file), clip.file).toBeTruthy();
      const perChar = clip.ms / text.length;
      expect(perChar, `${clip.ms} ms: ${text}`).toBeGreaterThan(30);
      expect(perChar, `${clip.ms} ms: ${text}`).toBeLessThan(150);
    }
  });
});

describe('music', () => {
  it('serves only what the manifest names, and all of it exists', () => {
    const music = createMusic(MUSIC)!;
    const manifest = JSON.parse(music('manifest.json')!.body.toString()) as { tracks: Record<string, { loop: number; stems: Record<string, { file: string }> }> };
    expect(Object.keys(manifest.tracks).sort()).toEqual(['finale', 'lounge', 'reveal', 'sneak', 'tension']);
    let bytes = 0;
    for (const t of Object.values(manifest.tracks)) for (const s of Object.values(t.stems)) {
      expect(music(s.file)?.type).toBe('audio/mpeg');
      bytes += statSync(join(MUSIC, s.file)).size;
    }
    expect(bytes).toBeLessThan(5_000_000);
    expect(music('../package.json')).toBeNull();
    expect(createMusic(mkdtempSync(join(tmpdir(), 'music-')))).toBeNull();
  });
});
