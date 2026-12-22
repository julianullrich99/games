import { GameError, type GameServerApi, type PlayerId } from '@games/shared';
import type { AudioMode, AudioStatus, Card, Lang, SpotifyDevice } from '../shared/types';
import { SpotifyConnect, SpotifyConnectError, type SavedLogin } from './spotify/connect';
import { connectResultHtml, parseLang, type ConnectPageMessage } from './spotify/connectPage';
import { songKey } from './spotify/labels';

/*
 * Full songs via Spotify Connect, per room. Tokens live only here (and sealed in the restart
 * handoff); game state only learns the device name of a turn. The TV screen may get a short-lived
 * access token for its in-browser player (Web Playback SDK) — the approved exception.
 */

export interface RoomAudio {
  mode: AudioMode;
  account: string | null;
  linkedBy: PlayerId | null;
  deviceId: string | null;
  deviceName: string | null;
  /** Device the room's TV registered (it becomes the device unless another was picked) */
  tvDeviceId: string | null;
}

export type Verdict = 'ok' | 'other' | 'not_playing' | 'unknown';

const CHECK_DELAYS_MS = [1500, 1500];
/** Device id meaning "the TV screen's player" (before it has started) */
const TV_DEVICE = 'tv-screen';

const clientId = process.env.SPOTIFY_CLIENT_ID ?? '';
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET ?? '';
export const connect = new SpotifyConnect(clientId, clientSecret);
const connectEnabled = connect.configured && process.env.TEST_MODE !== 'true';

const rooms = new Map<string, RoomAudio>();
let api: GameServerApi | null = null;

function get(room: string): RoomAudio {
  let a = rooms.get(room);
  if (!a) {
    a = { mode: 'previews', account: null, linkedBy: null, deviceId: null, deviceName: null, tvDeviceId: null };
    rooms.set(room, a);
  }
  return a;
}

const log = (room: string, area: string, msg: string) => (api ? api.log(room, area, msg) : console.log(`[${room}] ${area}: ${msg}`));

/** The running turn should pick up the change right away */
function retune(room: string): void {
  api?.dispatch(room, { type: 'audio_changed' });
}

function canManage(room: string, player: PlayerId | 'tv', admin: boolean): boolean {
  if (player === 'tv') return false;
  const a = get(room);
  return admin || a.linkedBy === player;
}

export function status(room: string, player: PlayerId | 'tv', admin: boolean, lang: Lang): AudioStatus {
  const a = get(room);
  const manage = canManage(room, player, admin);
  const mayLink = player !== 'tv' && (manage || !a.account);
  return {
    configured: connectEnabled,
    mode: a.account ? a.mode : 'previews',
    account: a.account,
    // Spotify without a device yet: waiting for the TV screen's player (picked in the lobby)
    deviceId: a.deviceId ?? (a.account && a.mode === 'spotify' ? TV_DEVICE : null),
    deviceName: a.deviceName ?? (a.account && a.mode === 'spotify' ? 'TV-Bildschirm' : null),
    canManage: manage,
    loginUrl: connectEnabled && mayLink
      ? `/api/games/hitster/spotify/login?room=${encodeURIComponent(room)}&player=${encodeURIComponent(player)}&lang=${lang}`
      : null,
  };
}

/** Device for this turn's full song, or null (previews) */
export function speaker(room: string): { deviceId: string; deviceName: string } | null {
  const a = rooms.get(room);
  if (!a || a.mode !== 'spotify' || !a.account || !a.deviceId || !connect.isLinked(room)) return null;
  return { deviceId: a.deviceId, deviceName: a.deviceName ?? 'Spotify' };
}

/*
 * Per room, every play and every pause takes the next sequence number, so a slow play request
 * or playback check can tell that something newer came in meanwhile.
 */
const playbackSeq = new Map<string, { seq: number; last: 'play' | 'pause' }>();

function bump(room: string, op: 'play' | 'pause'): number {
  const seq = (playbackSeq.get(room)?.seq ?? 0) + 1;
  playbackSeq.set(room, { seq, last: op });
  return seq;
}

const current = (room: string) => playbackSeq.get(room)?.seq ?? 0;

export async function play(room: string, deviceId: string, card: Card): Promise<void> {
  const seq = bump(room, 'play');
  const started = Date.now();
  const device = get(room).deviceName ?? deviceId;
  log(room, 'spotify', `play "${card.title}" – ${card.artist} on ${device} …`);
  try {
    await connect.play(room, deviceId, card.trackId);
  } catch (err) {
    // 404: the device is gone (e.g. the TV page was reloaded)
    log(room, 'spotify', `play FAILED after ${Date.now() - started}ms on ${device}: ${err instanceof Error ? err.message : err}`);
    throw err;
  }
  log(room, 'spotify', `play accepted after ${Date.now() - started}ms`);
  const now = playbackSeq.get(room);
  if (now && now.seq !== seq) {
    log(room, 'spotify', 'play superseded by a newer audio change');
    // A pause sent while this play was on its way may have reached Spotify first
    if (now.last === 'pause') await pause(room).catch(() => {});
  }
}

export async function pause(room: string): Promise<void> {
  const a = rooms.get(room);
  if (!a?.account) return;
  bump(room, 'pause');
  log(room, 'spotify', `pause on ${a.deviceName ?? 'device'}`);
  await connect.pause(room, a.deviceId ?? undefined);
}

/** Title core: no "(…)", "[…]" or " - Remastered" parts, letters and digits only */
function titleCore(title: string): string {
  return title.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/\s[-–—]\s/)[0]!
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function isSameSong(title: string, artists: string[], card: Card): boolean {
  const cardArtists = card.artist.split(',').map(x => x.trim());
  if (artists.some(a => cardArtists.some(c => songKey(title, a) === songKey(card.title, c)))) return true;
  // Same artist and the same title apart from extras ("Song (English title)", "Song - Live")
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const sameArtist = artists.some(a => cardArtists.some(c => norm(a) === norm(c)));
  const a = titleCore(title), b = titleCore(card.title);
  return sameArtist && a.length >= 2 && b.length >= 2 && (a === b || a.startsWith(b) || b.startsWith(a));
}

/**
 * Spotify can accept play and still play nothing (song not available in the country, device
 * asleep, autoplay blocked). Check what the account really plays ~1.5 s and ~3 s later.
 * 'other': another song or none (this song can't play) · 'not_playing': the song is loaded but
 * paused (the device is the problem) · 'unknown': could not ask.
 */
export async function verify(room: string, card: Card): Promise<Verdict> {
  let verdict: Verdict = 'unknown';
  const seq = current(room);
  for (const [i, delay] of CHECK_DELAYS_MS.entries()) {
    await new Promise(r => setTimeout(r, delay));
    // A newer play or pause: this check is moot (and Spotify requests are scarce)
    if (current(room) !== seq) return 'unknown';
    let now: Awaited<ReturnType<typeof connect.nowPlaying>>;
    try {
      now = await connect.nowPlaying(room);
    } catch (err) {
      log(room, 'spotify', `check ${i + 1}: could not read playback (${err instanceof Error ? err.message : err}) — leaving it`);
      return 'unknown';
    }
    if (current(room) !== seq) return 'unknown';
    // The same song often has several ids (single, album, re-release)
    const isTurnSong = now.trackId === card.trackId || now.linkedFromId === card.trackId
      || (now.title !== null && isSameSong(now.title, now.artists, card));
    const reported = now.trackId
      ? `"${now.title}" – ${now.artists.join(', ')} (${now.trackId}${now.linkedFromId ? `, from ${now.linkedFromId}` : ''})`
      : 'no track';
    verdict = isTurnSong && now.isPlaying ? 'ok' : isTurnSong ? 'not_playing' : 'other';
    log(room, 'spotify', `check ${i + 1}/${CHECK_DELAYS_MS.length}: ${reported} ${now.isPlaying ? 'playing' : 'paused'} → ${verdict}`);
    if (verdict === 'ok') return verdict;
  }
  return verdict;
}

// ── Settings requests ───────────────────────────────────────────────────────

export type AudioRequest =
  | { type: 'audio'; lang?: Lang }
  | { type: 'audio_mode'; mode: AudioMode }
  | { type: 'audio_devices' }
  | { type: 'audio_device'; id: string; name: string }
  | { type: 'audio_unlink' }
  | { type: 'audio_restore'; link: string }
  | { type: 'player_token' }
  | { type: 'tv_ready'; deviceId: string; deviceName: string };

export async function handle(req: AudioRequest, room: string, player: PlayerId | 'tv', admin: boolean): Promise<unknown> {
  const a = get(room);
  const manage = () => { if (!canManage(room, player, admin)) throw new GameError('hitster.audio_not_allowed'); };
  switch (req.type) {
    case 'audio':
      return status(room, player, admin, req.lang === 'en' ? 'en' : 'de');
    case 'audio_mode': {
      manage();
      const mode: AudioMode = req.mode === 'spotify' ? 'spotify' : 'previews';
      if (mode === 'spotify' && !a.account) throw new GameError('hitster.spotify_not_linked');
      if (a.mode === mode) return null;
      a.mode = mode;
      log(room, 'audio', `mode → ${mode}`);
      if (mode === 'previews') void pause(room);
      retune(room);
      return null;
    }
    case 'audio_devices': {
      manage();
      try {
        const devices = await connect.listDevices(room) satisfies SpotifyDevice[];
        log(room, 'audio', `devices: ${devices.map(d => `${d.name} (${d.type}${d.isActive ? ', active' : ''})`).join(', ') || 'none'}`);
        // The TV screen's own player only starts with the game: offer it already in the lobby
        if (!devices.some(d => d.id === a.tvDeviceId)) {
          devices.unshift({ id: TV_DEVICE, name: 'TV-Bildschirm', type: 'TV', isActive: a.deviceId === null && a.mode === 'spotify' });
        }
        return devices;
      } catch (err) {
        throw new GameError('hitster.spotify_failed', { reason: err instanceof Error ? err.message : String(err) });
      }
    }
    case 'audio_device': {
      manage();
      if (!a.account) throw new GameError('hitster.spotify_not_linked');
      if (req.id === TV_DEVICE) {
        // The TV's player once it is there (tv_ready follows a room without a device)
        a.deviceId = a.tvDeviceId;
        a.deviceName = a.tvDeviceId ? 'TV' : null;
      } else {
        a.deviceId = String(req.id).slice(0, 100);
        a.deviceName = String(req.name).slice(0, 100);
      }
      a.mode = 'spotify';
      log(room, 'audio', `device → ${a.deviceName}`);
      retune(room);
      return null;
    }
    case 'audio_unlink': {
      manage();
      await pause(room).catch(() => {});
      connect.unlink(room);
      log(room, 'audio', `Spotify ${a.account} unlinked`);
      rooms.set(room, { mode: 'previews', account: null, linkedBy: null, deviceId: null, deviceName: null, tvDeviceId: null });
      retune(room);
      return null;
    }
    case 'audio_restore': {
      if (player === 'tv' || (a.account && !canManage(room, player, admin))) throw new GameError('hitster.audio_not_allowed');
      if (!connectEnabled) throw new GameError('hitster.spotify_not_configured');
      try {
        const saved = await connect.restoreLogin(room, String(req.link));
        link(room, saved.accountName, player);
        log(room, 'audio', `Spotify ${saved.accountName} linked (remembered login)`);
        return saved satisfies SavedLogin;
      } catch (err) {
        if (err instanceof SpotifyConnectError && err.code === 'expired') throw new GameError('hitster.spotify_login_expired');
        throw new GameError('hitster.spotify_failed', { reason: err instanceof Error ? err.message : String(err) });
      }
    }
    case 'player_token': {
      if (player !== 'tv') throw new GameError('hitster.audio_not_allowed');
      if (!a.account) return { ok: false, reason: 'not_linked' };
      try {
        return { ok: true, ...(await connect.playerToken(room)) };
      } catch (err) {
        return { ok: false, reason: err instanceof SpotifyConnectError && err.code === 'missing_scope' ? 'missing_scope' : 'failed' };
      }
    }
    case 'tv_ready': {
      if (player !== 'tv' || !a.account) return null;
      const id = String(req.deviceId).slice(0, 100);
      // The TV becomes the device unless someone picked another one
      const follow = !a.deviceId || a.deviceId === a.tvDeviceId;
      a.tvDeviceId = id;
      log(room, 'tv', `Spotify player ready (${req.deviceName})${follow ? ' → room device' : ''}`);
      if (follow) {
        a.deviceId = id;
        a.deviceName = String(req.deviceName).slice(0, 100);
        retune(room);
      }
      return null;
    }
    default:
      throw new GameError('hitster.bad_request');
  }
}

function link(room: string, account: string, by: PlayerId): void {
  const a = get(room);
  const changed = a.account !== account;
  a.account = account;
  a.linkedBy = by;
  a.mode = 'spotify';
  if (changed) { a.deviceId = a.tvDeviceId; a.deviceName = a.tvDeviceId ? 'TV' : null; }
  retune(room);
}

// ── HTTP: login and callback ────────────────────────────────────────────────

export function init(platform: GameServerApi): void {
  api = platform;
  const page = (res: Parameters<Parameters<GameServerApi['route']>[2]>[1], status: number, lang: Lang, msg: ConnectPageMessage, params?: { name?: string; saved?: SavedLogin }) =>
    res.status(status).html(connectResultHtml(lang, msg, params));

  platform.route('get', '/spotify/login', (req, res) => {
    const room = String(req.query.room ?? '').toUpperCase();
    const player = String(req.query.player ?? '');
    const lang = parseLang(req.query.lang);
    if (!connectEnabled) return page(res, 503, lang, 'not_configured');
    const info = platform.room(room);
    const a = rooms.get(room);
    const inRoom = info?.players.some(p => p.id === player);
    const allowed = inRoom && (!a?.account || info!.admins.includes(player) || a.linkedBy === player);
    if (!allowed) return page(res, 403, lang, 'owner_only');
    res.redirect(connect.beginLogin(room, player, `${req.origin}/api/games/hitster/spotify/callback`, lang));
  });

  platform.route('get', '/spotify/callback', async (req, res) => {
    const login = connect.takeLogin(String(req.query.state ?? ''));
    if (!login) return page(res, 400, 'de', 'expired');
    const { lang } = login;
    if (req.query.error || !req.query.code) return page(res, 400, lang, 'cancelled');
    try {
      const saved = await connect.completeLogin(login, String(req.query.code));
      if (!platform.room(login.roomCode)) {
        connect.unlink(login.roomCode);
        return page(res, 404, lang, 'room_gone', { saved });
      }
      link(login.roomCode, saved.accountName, login.sessionId);
      log(login.roomCode, 'audio', `Spotify ${saved.accountName} linked (login)`);
      page(res, 200, lang, 'connected', { name: saved.accountName, saved });
    } catch (err) {
      console.warn('[hitster] Spotify login failed:', err instanceof Error ? err.message : err);
      const code = err instanceof SpotifyConnectError ? err.code : 'other';
      page(res, 400, lang, code === 'not_premium' || code === 'not_allowed' ? code : 'failed');
    }
  });
}

// ── Restart handoff / cleanup ───────────────────────────────────────────────

export function saveRuntime(): Record<string, RoomAudio & { link: string | null }> {
  const out: Record<string, RoomAudio & { link: string | null }> = {};
  for (const [room, a] of rooms) if (a.account) out[room] = { ...a, link: connect.exportLink(room) };
  return out;
}

export function restoreRuntime(data: unknown): void {
  if (!data || typeof data !== 'object') return;
  for (const [room, raw] of Object.entries(data as Record<string, RoomAudio & { link: string | null }>)) {
    if (!raw?.link || !connect.importLink(room, raw.link)) continue;
    const { link: _link, ...a } = raw;
    rooms.set(room, a);
  }
}

export function roomDeleted(room: string): void {
  const linked = !!rooms.get(room)?.account;
  const done = linked ? pause(room).catch(() => {}) : Promise.resolve();
  rooms.delete(room);
  playbackSeq.delete(room);
  void done.finally(() => connect.unlink(room));
}
