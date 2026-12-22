import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../shared/types';

/* No real Spotify: the room's Connect client is a mock */
const fake = vi.hoisted(() => ({
  play: vi.fn(async (..._args: unknown[]) => {}),
  pause: vi.fn(async (..._args: unknown[]) => {}),
  nowPlaying: vi.fn(),
}));

vi.mock('./spotify/connect', () => ({
  SpotifyConnectError: class extends Error { code = 'other'; },
  SpotifyConnect: class {
    configured = true;
    play = fake.play;
    pause = fake.pause;
    nowPlaying = fake.nowPlaying;
    importLink = () => true;
    exportLink = () => 'sealed';
    isLinked = () => true;
    unlink = () => {};
  },
}));

const audio = await import('./audio');

const card: Card = { trackId: 'orig', title: 'Giorgio', artist: 'Daft Punk, Giorgio Moroder', releaseYear: 2013, previewUrl: '', albumArt: '' };
const playing = (over: Partial<{ trackId: string | null; linkedFromId: string | null; title: string | null; artists: string[]; isPlaying: boolean }>) => ({
  trackId: 'orig', linkedFromId: null, title: 'Giorgio', artists: ['Daft Punk'], deviceId: 'd1', isPlaying: true, ...over,
});

let n = 0;
function linkedRoom(): string {
  const room = `R${++n}`;
  audio.restoreRuntime({ [room]: { mode: 'spotify', account: 'julian', linkedBy: 'p1', deviceId: 'd1', deviceName: 'TV', tvDeviceId: 'd1', link: 'sealed' } });
  return room;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  fake.play.mockClear();
  fake.pause.mockClear();
  fake.nowPlaying.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('hitster audio (Spotify Connect)', () => {
  it('the same song under another id counts: linked_from, or title + one artist', async () => {
    const room = linkedRoom();
    for (const now of [
      playing({ trackId: 'single', linkedFromId: 'orig' }),
      playing({ trackId: 'album', title: 'Giorgio - Remastered', artists: ['Giorgio Moroder'] }),
      playing({ trackId: 'local', title: 'Giorgio (Deutsche Version) [Live]', artists: ['giorgio moroder'] }),
    ]) {
      fake.nowPlaying.mockResolvedValueOnce(now);
      const verdict = audio.verify(room, card);
      await vi.advanceTimersByTimeAsync(1500);
      expect(await verdict).toBe('ok');
    }
  });

  it('another song → "other", right song paused → "not_playing" (after both checks)', async () => {
    const room = linkedRoom();
    fake.nowPlaying.mockResolvedValue(playing({ trackId: 'x', title: 'Other', artists: ['Someone'] }));
    let verdict = audio.verify(room, card);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await verdict).toBe('other');
    expect(fake.nowPlaying).toHaveBeenCalledTimes(2);

    fake.nowPlaying.mockResolvedValue(playing({ isPlaying: false }));
    verdict = audio.verify(room, card);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await verdict).toBe('not_playing');
  });

  it('a newer play or pause supersedes a running check (no further Spotify requests)', async () => {
    const room = linkedRoom();
    const verdict = audio.verify(room, card);
    await audio.pause(room);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await verdict).toBe('unknown');
    expect(fake.nowPlaying).not.toHaveBeenCalled();
  });

  it('a pause sent while a play was on its way is sent again after it', async () => {
    const room = linkedRoom();
    let finish!: () => void;
    fake.play.mockImplementationOnce(() => new Promise<void>(r => { finish = r; }));
    const played = audio.play(room, 'd1', card);
    await audio.pause(room);
    expect(fake.pause).toHaveBeenCalledTimes(1);
    finish();
    await played;
    expect(fake.pause).toHaveBeenCalledTimes(2);
  });

  it('a failed play (e.g. 404: device gone) rejects so the turn falls back to previews', async () => {
    const room = linkedRoom();
    fake.play.mockRejectedValueOnce(new Error('Spotify play failed (404)'));
    await expect(audio.play(room, 'd1', card)).rejects.toThrow('404');
  });

  it('restart handoff keeps the room device and the sealed login', () => {
    const room = linkedRoom();
    expect(audio.speaker(room)).toEqual({ deviceId: 'd1', deviceName: 'TV' });
    expect(audio.saveRuntime()[room]).toMatchObject({ deviceId: 'd1', tvDeviceId: 'd1', link: 'sealed' });
  });
});
