import { mkdtempSync, existsSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { MAX_AGE_MS, readHandoff, throttledWriter, writeHandoff } from './handoff';

const file = () => join(mkdtempSync(join(tmpdir(), 'handoff-')), 'handoff.json');

describe('state file', () => {
  it('round-trips rooms and runtime, and keeps the file (a crash right after start loses nothing)', () => {
    const path = file();
    writeHandoff(path, [], { hitster: { links: 1 } }, 1000);
    expect(readHandoff(path, 2000)).toEqual({ rooms: [], runtime: { hitster: { links: 1 } } });
    expect(existsSync(path)).toBe(true);
  });

  it('ignores stale, unknown or broken files', () => {
    const stale = file();
    writeHandoff(stale, [], {}, 0);
    expect(readHandoff(stale, MAX_AGE_MS + 1)).toBeNull();
    const future = file();
    writeFileSync(future, JSON.stringify({ version: 99, savedAt: 1000, rooms: [] }));
    expect(readHandoff(future, 2000)).toBeNull();
    const broken = file();
    writeFileSync(broken, '{nope');
    expect(readHandoff(broken)).toBeNull();
    expect(readHandoff(file())).toBeNull();
  });

  it('reads version 1 files (rooms only)', () => {
    const path = file();
    writeFileSync(path, JSON.stringify({ version: 1, savedAt: 1000, rooms: [] }));
    expect(readHandoff(path, 2000)).toEqual({ rooms: [], runtime: {} });
  });

  it('writes at most once per delay, and flush writes at once', () => {
    vi.useFakeTimers();
    try {
      const write = vi.fn();
      const writer = throttledWriter(write, 1000, () => {});
      writer.soon();
      writer.soon();
      writer.soon();
      expect(write).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(write).toHaveBeenCalledTimes(1);
      writer.soon();
      writer.flush();
      expect(write).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(5000);
      expect(write).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a failed write and keeps going', () => {
    const errors: unknown[] = [];
    const writer = throttledWriter(() => { throw new Error('disk full'); }, 1000, err => errors.push(err));
    writer.flush();
    expect(errors).toHaveLength(1);
  });
});
