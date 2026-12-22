import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMusic } from './music';

describe('show music files', () => {
  it('serves only the manifest and the stems it names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bg-music-'));
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ tracks: { calm: { stems: { base: { file: 'calm-base.mp3' } } } } }));
    writeFileSync(join(dir, 'calm-base.mp3'), 'mp3');
    writeFileSync(join(dir, 'other.mp3'), 'mp3');
    const music = createMusic(dir)!;
    expect(music.read('calm-base.mp3')?.type).toBe('audio/mpeg');
    expect(music.read('manifest.json')?.type).toBe('application/json');
    expect(music.read('other.mp3')).toBeNull();
    expect(music.read('../manifest.json')).toBeNull();
  });

  it('ships every track the show plays, under 5 MB', () => {
    const dir = 'games/bauchgefuehl/music';
    const { tracks } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as { tracks: Record<string, { stems: Record<string, { file: string }> }> };
    expect(Object.keys(tracks).sort()).toEqual(['blitz', 'calm', 'finale', 'party', 'reveal']);
    const files = Object.values(tracks).flatMap(t => Object.values(t.stems).map(s => join(dir, s.file)));
    expect(files.filter(f => !existsSync(f))).toEqual([]);
    expect(files.reduce((sum, f) => sum + statSync(f).size, 0)).toBeLessThan(5e6);
    for (const id of ['calm', 'blitz', 'finale']) expect(Object.keys(tracks[id].stems)).toEqual(['base', 'rhythm', 'urgency']);
  });

  it('is off without a manifest', () => {
    expect(createMusic(mkdtempSync(join(tmpdir(), 'bg-music-')))).toBeNull();
  });
});
