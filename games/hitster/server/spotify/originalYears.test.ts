import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Card } from '../../shared/types';
import { OriginalYears, earliestGroupYear, earliestYear } from './originalYears';

function recording(title: string, artist: string, date: string, score = 100) {
  return { score, title, 'first-release-date': date, 'artist-credit': [{ name: artist, artist: { name: artist } }] };
}

function card(title: string, artist: string, releaseYear: number): Card {
  return { trackId: title, title, artist, releaseYear, previewUrl: '', albumArt: '' };
}

/**
 * Fake MusicBrainz: answers per song title, records the order of recording searches.
 * Release-group searches answer from `groups` (none by default), so the recordings are asked.
 */
function fakeMusicBrainz(answers: Record<string, Array<{ status: number; body?: unknown }>>, groups: Record<string, Array<{ status: number; body?: unknown }>> = {}) {
  const asked: string[] = [];
  const askedGroups: string[] = [];
  const fn = (async (input: RequestInfo | URL) => {
    const query = new URL(String(input)).searchParams.get('query') ?? '';
    const group = query.match(/releasegroup:"([^"]*)"/)?.[1];
    if (group !== undefined) {
      askedGroups.push(group);
      const queue = groups[group] ?? [{ status: 200, body: { 'release-groups': [] } }];
      const next = queue.length > 1 ? queue.shift()! : queue[0];
      return new Response(next.body === undefined ? null : JSON.stringify(next.body), { status: next.status });
    }
    const title = query.match(/recording:"([^"]*)"/)?.[1] ?? '';
    asked.push(title);
    const queue = answers[title] ?? [{ status: 200, body: { recordings: [] } }];
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return { fn, asked, askedGroups };
}

const noSleep = async () => {};

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('earliestYear', () => {
  it('takes the earliest first release of the same song by the same artist', () => {
    const body = {
      recordings: [
        recording('Moskau', 'Dschinghis Khan', '2007-05-11'),
        recording('Moskau', 'Dschinghis Khan', '1979-06'),
        recording('Moskau', 'Someone Else', '1950'), // cover by another artist
        recording('Moskau (Live)', 'Dschinghis Khan', '1960'), // live version: another title
        recording('Moskau', 'Dschinghis Khan', '1970', 50), // weak match
      ],
    };
    expect(earliestYear(body, 'Moskau - 2007 Version', 'Dschinghis Khan')).toBe(1979);
  });

  it('matches artists loosely (accents, "&" vs "and", band names with extras)', () => {
    const body = { recordings: [recording('Rama Lama Ding Dong', 'Rocky Sharpe and the Replays', '1978')] };
    expect(earliestYear(body, 'Rama Lama Ding Dong', 'Rocky Sharpe & The Replays')).toBe(1978);
    expect(earliestYear(body, 'Rama Lama Ding Dong', 'Rocky Sharpe')).toBe(1978);
  });

  it('returns null when nothing matches', () => {
    expect(earliestYear({ recordings: [recording('Other', 'X', '1980')] }, 'Song', 'X')).toBeNull();
    expect(earliestYear({}, 'Song', 'X')).toBeNull();
  });
});

describe('earliestGroupYear', () => {
  it('finds the original single among re-releases', () => {
    const body = { 'release-groups': [
      recording('Oh, Pretty Woman', 'Roy Orbison', '1964-08-15'),
      recording('Oh Pretty Woman', 'Roy Orbison', '1999'),
      recording('Oh, Pretty Woman', 'Van Halen', '1982'),
    ] };
    expect(earliestGroupYear(body, 'Oh, Pretty Woman', 'Roy Orbison')).toBe(1964);
  });
});

describe('OriginalYears', () => {
  it('asks release groups first and only searches recordings when none match', async () => {
    const mb = fakeMusicBrainz(
      { 'Stayin Alive': [{ status: 200, body: { recordings: [recording('Stayin Alive', 'Bee Gees', '2007')] } }] },
      { 'Stayin Alive': [{ status: 200, body: { 'release-groups': [recording("Stayin' Alive", 'Bee Gees', '1977-12'), recording('Stayin Alive (Remastered)', 'Bee Gees', '2020')] } }] },
    );
    const years = new OriginalYears('test', mb.fn, noSleep);
    expect(await years.lookup(card('Stayin Alive - Remastered 2007', 'Bee Gees', 2020), true)).toBe(1977);
    expect(mb.asked).toEqual([]);
    expect(mb.askedGroups).toEqual(['Stayin Alive']);
  });


  it('looks a song up once and serves it from the cache afterwards', async () => {
    const mb = fakeMusicBrainz({ Africa: [{ status: 200, body: { recordings: [recording('Africa', 'Toto', '1982-04')] } }] });
    const years = new OriginalYears('test', mb.fn, noSleep);
    expect(await years.lookup(card('Africa', 'Toto', 2015))).toBe(1982);
    expect(await years.lookup(card('Africa', 'Toto', 2016))).toBe(1982);
    expect(years.known(card('Africa', 'Toto', 2015))).toBe(1982);
    expect(mb.asked).toEqual(['Africa']);
  });

  it('finds the original artist of a remix listed after the remixer', () => {
    const body = { 'release-groups': [
      { score: 100, title: 'Rasputin', 'first-release-date': '1978-08', 'artist-credit': [{ name: 'Boney M.' }] },
      { score: 100, title: 'Rasputin', 'first-release-date': '2021-03', 'artist-credit': [{ name: 'Majestic' }, { name: 'Boney M.' }] },
    ] };
    expect(earliestGroupYear(body, 'Rasputin', 'Majestic, Boney M.')).toBe(1978);
  });

  it('only ever moves a year back', () => {
    const c = card('Song', 'X', 1990);
    expect(OriginalYears.corrected(c, 1975).releaseYear).toBe(1975);
    expect(OriginalYears.corrected(c, 2001)).toBe(c);
    expect(OriginalYears.corrected(c, null)).toBe(c);
  });

  it('retries when MusicBrainz throttles, and does not cache a failed lookup', async () => {
    const mb = fakeMusicBrainz({
      A: [{ status: 503 }, { status: 200, body: { recordings: [recording('A', 'X', '1980')] } }],
      B: [{ status: 500 }, { status: 200, body: { recordings: [recording('B', 'X', '1981')] } }],
    });
    const years = new OriginalYears('test', mb.fn, noSleep);
    expect(await years.lookup(card('A', 'X', 2000))).toBe(1980);
    expect(await years.lookup(card('B', 'X', 2000))).toBeUndefined();
    expect(years.known(card('B', 'X', 2000))).toBeUndefined();
    expect(await years.lookup(card('B', 'X', 2000))).toBe(1981);
  });

  it('urgent lookups (the card in play) go before background ones', async () => {
    const mb = fakeMusicBrainz({});
    const years = new OriginalYears('test', mb.fn, noSleep);
    years.warm([card('Bg1', 'X', 2000), card('Bg2', 'X', 2000), card('Bg3', 'X', 2000)]);
    await years.lookup(card('Now', 'X', 2000), true);
    // Bg1 was already being fetched when the urgent one arrived; Now comes right after it
    expect(mb.asked.slice(0, 2)).toEqual(['Bg1', 'Now']);
  });

  it('hands its cache over to a new server', async () => {
    const mb = fakeMusicBrainz({ Africa: [{ status: 200, body: { recordings: [recording('Africa', 'Toto', '1982')] } }] });
    const years = new OriginalYears('test', mb.fn, noSleep);
    await years.lookup(card('Africa', 'Toto', 2015));
    const next = new OriginalYears('test', fakeMusicBrainz({}).fn, noSleep);
    next.importCache(years.exportCache());
    expect(next.known(card('Africa', 'Toto', 2015))).toBe(1982);
  });

  it('does nothing when disabled (test mode)', async () => {
    const mb = fakeMusicBrainz({});
    const years = new OriginalYears('test', mb.fn, noSleep, false);
    expect(await years.lookup(card('A', 'X', 2000))).toBeNull();
    expect(mb.asked).toEqual([]);
  });

  it('sends the User-Agent with the contact MusicBrainz asks for', async () => {
    let agent = '';
    const fn = (async (_: RequestInfo | URL, init?: RequestInit) => {
      agent = (init?.headers as Record<string, string>)['User-Agent'];
      return new Response(JSON.stringify({ recordings: [] }), { status: 200 });
    }) as typeof fetch;
    await new OriginalYears('HitsterOnline/1.0 ( https://example.org )', fn, noSleep).lookup(card('A', 'X', 2000));
    expect(agent).toBe('HitsterOnline/1.0 ( https://example.org )');
  });
});
