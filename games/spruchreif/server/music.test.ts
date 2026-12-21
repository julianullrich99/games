import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMusic } from './music';

describe('show music files', () => {
  it('serves only the manifest and the stems it names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'music-'));
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ tracks: { herd: { stems: { base: { file: 'herd-base.mp3' } } } } }));
    writeFileSync(join(dir, 'herd-base.mp3'), 'mp3');
    writeFileSync(join(dir, 'other.mp3'), 'mp3');
    const music = createMusic(dir)!;
    expect(music.read('herd-base.mp3')?.type).toBe('audio/mpeg');
    expect(music.read('manifest.json')?.type).toBe('application/json');
    expect(music.read('other.mp3')).toBeNull();
    expect(music.read('../manifest.json')).toBeNull();
  });

  it('is off without a manifest', () => {
    expect(createMusic(mkdtempSync(join(tmpdir(), 'music-')))).toBeNull();
  });
});
