import { mkdtempSync, existsSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { MAX_AGE_MS, takeHandoff, writeHandoff } from './handoff';

const file = () => join(mkdtempSync(join(tmpdir(), 'handoff-')), 'handoff.json');

describe('handoff', () => {
  it('round-trips rooms and runtime, and deletes the file', () => {
    const path = file();
    writeHandoff(path, [], { hitster: { links: 1 } }, 1000);
    expect(takeHandoff(path, 2000)).toEqual({ rooms: [], runtime: { hitster: { links: 1 } } });
    expect(existsSync(path)).toBe(false);
  });

  it('ignores stale, unknown or broken files', () => {
    const stale = file();
    writeHandoff(stale, [], {}, 0);
    expect(takeHandoff(stale, MAX_AGE_MS + 1)).toBeNull();
    const broken = file();
    writeFileSync(broken, '{nope');
    expect(takeHandoff(broken)).toBeNull();
    expect(takeHandoff(file())).toBeNull();
  });

  it('reads version 1 files (rooms only)', () => {
    const path = file();
    writeFileSync(path, JSON.stringify({ version: 1, savedAt: 1000, rooms: [] }));
    expect(takeHandoff(path, 2000)).toEqual({ rooms: [], runtime: {} });
  });
});
