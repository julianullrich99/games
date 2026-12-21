import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROUND_TYPES } from '../shared/types';
import { allLines, spokenGap, spokenPrompt } from './lines';
import { promptsOf, PACKS } from './packs';
import { createVoice, mp3Ms, voiceKey, type Manifest } from './voice';

/** A fake MPEG-1 layer III stream: `frames` frames of 128 kbit/s at 44.1 kHz (26.12 ms each) */
function mp3(frames: number): Buffer {
  const size = Math.floor((1152 / 8) * 128_000 / 44100); // 417, no padding
  const frame = Buffer.alloc(size);
  frame.set([0xff, 0xfb, 0x90, 0x64]);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

describe('voice library', () => {
  it('finds clips by text, whitespace aside, and serves only listed files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'voice-'));
    const manifest: Manifest = { [voiceKey('Hallo Welt')]: { file: 'a.mp3', ms: 1200 } };
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
    writeFileSync(join(dir, 'a.mp3'), mp3(3));
    writeFileSync(join(dir, 'secret.txt'), 'no');
    const voice = createVoice(dir)!;
    expect(voice.clip('  Hallo   Welt ')).toEqual({ file: 'a.mp3', ms: 1200, text: '  Hallo   Welt ' });
    expect(voice.clip('Tschüss')).toBeNull();
    expect(voice.read('a.mp3')?.type).toBe('audio/mpeg');
    expect(voice.read('secret.txt')).toBeNull();
    expect(voice.read('../manifest.json')).toBeNull();
  });

  it('is off without a manifest', () => {
    expect(createVoice(mkdtempSync(join(tmpdir(), 'voice-')))).toBeNull();
  });

  it('measures MP3s by their frames', () => {
    expect(mp3Ms(mp3(100))).toBe(2612);
    // An ID3 tag in front is skipped
    const id3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 20]), Buffer.alloc(20), mp3(10)]);
    expect(mp3Ms(id3)).toBe(261);
  });
});

describe('spoken texts', () => {
  it('reads gaps and placeholders', () => {
    expect(spokenGap('Das ___ ist rot.')).toBe('Das Dings ist rot.');
    expect(spokenGap('Am Ende steht ___.')).toBe('Am Ende steht ...');
    expect(spokenPrompt('herd', 'Was bestellt {player} im Restaurant?')).toBe('Was bestellt Dings im Restaurant?');
    expect(spokenPrompt('mostLikely', 'im Lotto gewinnen')).toBe('Wer würde am ehesten im Lotto gewinnen?');
  });

  // Once the clips are made, every line the show can say has one
  const dir = join(__dirname, '..', 'voice');
  it.runIf(existsSync(join(dir, 'manifest.json')))('every fixed line and every prompt is voiced', () => {
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
    const prompts = promptsOf(PACKS.map(p => p.id));
    const texts = [
      ...allLines().map(l => l.text),
      ...ROUND_TYPES.flatMap(type => prompts[type].map(p => spokenPrompt(type, p.text))),
    ];
    const missing = texts.filter(t => !manifest[voiceKey(t)]);
    expect(missing).toEqual([]);
    for (const entry of Object.values(manifest)) expect(existsSync(join(dir, entry.file))).toBe(true);
  });
});
