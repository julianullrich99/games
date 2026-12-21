import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createVoice, lengthOf, type Engine } from './voice';

const wav = Buffer.alloc(200, 1);
const dir = () => mkdtempSync(join(tmpdir(), 'voice-'));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function engine(id: string, behave: (text: string) => Promise<unknown> = async () => {}) {
  const calls: string[] = [];
  let running = 0;
  let maxRunning = 0;
  const e: Engine = {
    id,
    async synthesize(text) {
      calls.push(text);
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      try {
        await behave(text);
        return { body: wav, ext: 'wav' };
      } finally {
        running -= 1;
      }
    },
  };
  return { e, calls, max: () => maxRunning };
}

describe('voice', () => {
  it('asks each engine one line at a time and caches clips', async () => {
    const a = engine('a', () => sleep(20));
    const voice = createVoice({ engines: [a.e], cacheDir: dir(), log: () => {} });
    const files = (await Promise.all(['eins', 'zwei', 'drei', 'eins'].map(t => voice.speak(t)))).map(c => c.file);
    expect(a.max()).toBe(1);
    expect(a.calls).toEqual(['eins', 'zwei', 'drei']);
    expect(files[0]).toBe(files[3]);
    expect(voice.read(files[0])?.type).toBe('audio/wav');
    await voice.speak('zwei');
    expect(a.calls).toHaveLength(3);
    expect(voice.read('../etc/passwd')).toBeNull();
  });

  it('falls back when the first engine fails, and leaves an unreachable one alone', async () => {
    const a = engine('a', async () => { throw new Error('fetch failed'); });
    const b = engine('b');
    const voice = createVoice({ engines: [a.e, b.e], cacheDir: dir(), log: () => {} });
    await voice.speak('eins');
    await voice.speak('zwei');
    expect(a.calls).toEqual(['eins']);
    expect(b.calls).toEqual(['eins', 'zwei']);
  });

  it('an error answer only costs that line', async () => {
    const a = engine('a', async t => { if (t === 'eins') throw new Error('tts 500'); });
    const b = engine('b');
    const voice = createVoice({ engines: [a.e, b.e], cacheDir: dir(), log: () => {} });
    await voice.speak('eins');
    await voice.speak('zwei');
    expect(a.calls).toEqual(['eins', 'zwei']);
    expect(b.calls).toEqual(['eins']);
  });

  it('reads the play time from the WAV header', () => {
    const rate = 24000;
    const data = Buffer.alloc(rate * 2 * 3); // 3 s, 16 bit mono
    const head = Buffer.alloc(44);
    head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8);
    head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
    head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
    head.write('data', 36); head.writeUInt32LE(data.length, 40);
    expect(lengthOf(Buffer.concat([head, data]), 'x.wav')).toBe(3000);
    // Streamed: unknown size in the header
    head.writeUInt32LE(0xffffffff, 40);
    expect(lengthOf(Buffer.concat([head, data]), 'x.wav')).toBe(3000);
  });
});
