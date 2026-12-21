import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameAudio, Lang, TFunction } from '@games/shared';
import type { AudioMode, AudioStatus, SpotifyDevice } from '../shared/types';

/*
 * Spotify Connect on the client: the audio panel (settings + in-game sheet) and the TV screen
 * as a Spotify device (Web Playback SDK). Tokens never reach phones; the TV gets a short-lived
 * playback token only.
 */

type Request = <R = unknown>(request: unknown) => Promise<{ ok: true; data: R } | { ok: false; error: string }>;

/** Same key as server/spotify/connectPage.ts (the login result page writes it) */
const SAVED_LOGIN_KEY = 'games_hitster_spotify_login';

interface SavedLogin { accountName: string; link: string }

function savedLogin(): SavedLogin | null {
  try {
    const raw = localStorage.getItem(SAVED_LOGIN_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<SavedLogin>) : null;
    return parsed && typeof parsed.accountName === 'string' && typeof parsed.link === 'string'
      ? { accountName: parsed.accountName, link: parsed.link }
      : null;
  } catch {
    return null;
  }
}

function forgetLogin(): void {
  try { localStorage.removeItem(SAVED_LOGIN_KEY); } catch { /* storage blocked */ }
}

/** The platform may pass a new function each render; effects must not restart for that */
export function useStable<F extends (...args: never[]) => unknown>(fn: F): F {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback(((...args: Parameters<F>) => ref.current(...args)) as F, []);
}

/** The room's audio set-up, polled (faster while a login tab is open) */
export function useAudioStatus(requestProp: Request, lang: Lang, pollMs = 8000): {
  status: AudioStatus | null; refresh: () => Promise<void>; fast: () => void;
} {
  const request = useStable(requestProp);
  const [status, setStatus] = useState<AudioStatus | null>(null);
  const [fastUntil, setFastUntil] = useState(0);
  const refresh = useCallback(async () => {
    const res = await request<AudioStatus>({ type: 'audio', lang });
    if (res.ok) setStatus(res.data);
  }, [request, lang]);
  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), Date.now() < fastUntil ? 1500 : pollMs);
    return () => clearInterval(id);
  }, [refresh, pollMs, fastUntil]);
  // A login finishing in the other tab: check right when the player comes back
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);
  return { status, refresh, fast: () => setFastUntil(Date.now() + 120_000) };
}

const IconSpeaker = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" />
  </svg>
);

/** Connect Spotify, pick the mode and the device. `readOnly`: shows the state only. */
export function AudioPanel({ request: requestProp, t, lang, readOnly = false }: { request: Request; t: TFunction; lang: Lang; readOnly?: boolean }) {
  const request = useStable(requestProp);
  const { status, refresh, fast } = useAudioStatus(request, lang);
  const [devices, setDevices] = useState<SpotifyDevice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [loading, setLoading] = useState<'idle' | 'busy' | 'done'>('idle');
  const saved = savedLogin();
  const manage = !!status?.canManage && !readOnly;

  const call = async (req: unknown, after?: () => void) => {
    setBusy(true);
    const res = await request(req);
    setBusy(false);
    if (!res.ok) { setError(res.error); return false; }
    setError(null);
    after?.();
    await refresh();
    return true;
  };

  const loadDevices = useCallback(async () => {
    setLoading('busy');
    const res = await request<SpotifyDevice[]>({ type: 'audio_devices' });
    if (res.ok) { setDevices(res.data); setError(null); } else setError(res.error);
    // Same list as before is easy to miss: say that it was looked up
    setLoading('done');
    setTimeout(() => setLoading(l => (l === 'done' ? 'idle' : l)), 2000);
  }, [request]);

  const linked = !!status?.account;
  useEffect(() => {
    if (linked && status?.canManage && !readOnly) void loadDevices();
    if (linked) setWaiting(false);
  }, [linked, status?.canManage, readOnly, loadDevices]);

  if (!status) return null;
  if (!status.configured) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm">{t('audio_previews')}</p>
        <p className="text-xs hx-muted">{t('spotify_not_set_up')}</p>
      </div>
    );
  }

  const choice = (on: boolean) => ({ background: on ? 'rgba(255,79,163,0.14)' : 'var(--surface-2)', boxShadow: on ? 'inset 0 0 0 2px var(--pink)' : undefined });
  const setMode = (mode: AudioMode) => void call({ type: 'audio_mode', mode });

  return (
    <div className="flex flex-col gap-3">
      {error && <div className="rounded-xl px-3 py-2 text-sm" style={{ background: 'rgba(255,107,107,0.15)', color: '#ff9b9b' }}>{error}</div>}

      {!linked ? (
        <>
          <p className="text-sm">{t('audio_spotify')}</p>
          <p className="text-xs hx-muted">{t('audio_spotify_hint')}</p>
          {status.loginUrl && !readOnly && (
            <div className="flex flex-wrap gap-2">
              {saved && (
                <button type="button" className="hx-btn hx-btn-primary" disabled={busy}
                  onClick={() => void call({ type: 'audio_restore', link: saved.link }).then(ok => { if (!ok) forgetLogin(); })}>
                  {t('spotify_use_saved', { name: saved.accountName })}
                </button>
              )}
              <a className={`hx-btn ${saved ? 'hx-btn-secondary' : 'hx-btn-primary'}`} href={status.loginUrl} target="_blank" rel="noopener"
                onClick={() => { setWaiting(true); fast(); }}>
                {t('spotify_connect')}
              </a>
            </div>
          )}
          {waiting && <p className="text-xs hx-muted">{t('spotify_connecting')}</p>}
          <p className="text-xs hx-muted">{t('audio_hint')}</p>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">{t('spotify_linked', { name: status.account ?? '' })}</span>
            {manage && <button type="button" className="text-sm font-semibold hx-pink" style={{ minHeight: 36 }} disabled={busy} onClick={() => void call({ type: 'audio_unlink' }, () => setDevices(null))}>{t('spotify_unlink')}</button>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['spotify', 'previews'] as AudioMode[]).map(m => (
              <button key={m} type="button" disabled={!manage || busy} aria-pressed={status.mode === m}
                className="rounded-xl px-3 py-2 text-sm font-semibold disabled:cursor-default" style={{ ...choice(status.mode === m), minHeight: 44 }}
                onClick={() => setMode(m)}>
                {t(`audio_mode_${m}`)}
              </button>
            ))}
          </div>
          {status.mode === 'spotify' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{t('spotify_devices')}</span>
                {manage && (
                  <button type="button" className="text-sm font-semibold hx-pink disabled:opacity-60" style={{ minHeight: 36 }} disabled={loading === 'busy'} onClick={() => void loadDevices()}>
                    {loading === 'busy' ? t('spotify_refreshing') : loading === 'done' ? t('spotify_refreshed') : t('spotify_refresh')}
                  </button>
                )}
              </div>
              {!manage && <p className="flex items-center gap-2 text-sm"><IconSpeaker /> {status.deviceName ?? '–'}</p>}
              {manage && devices && devices.length === 0 && <p className="text-xs hx-muted">{t('spotify_no_devices')}</p>}
              {manage && devices?.map(d => (
                <button key={d.id} type="button" disabled={busy} className="flex items-center gap-3 rounded-xl px-3 py-2 text-left text-sm"
                  style={{ ...choice(status.deviceId === d.id), minHeight: 44 }}
                  onClick={() => void call({ type: 'audio_device', id: d.id, name: d.name })}>
                  <IconSpeaker /> <span className="min-w-0 flex-1 truncate">{d.name}</span>
                  <span className="text-xs hx-muted">{d.type}</span>
                </button>
              ))}
              {manage && devices && devices.length > 0 && <p className="text-xs hx-muted">{t('spotify_device_missing')}</p>}
            </div>
          )}
          {!manage && <p className="text-xs hx-muted">{t('spotify_only_admin')}</p>}
        </>
      )}
    </div>
  );
}

// ── TV screen as a Spotify device (Web Playback SDK) ────────────────────────

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';

interface SdkError { message: string }
interface SdkState {
  paused: boolean;
  track_window?: { current_track?: { id?: string | null; name?: string; artists?: Array<{ name?: string }> } | null };
}
interface SpotifySdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  activateElement(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  addListener(event: 'ready' | 'not_ready', cb: (data: { device_id: string }) => void): boolean;
  addListener(event: 'initialization_error' | 'authentication_error' | 'account_error' | 'playback_error', cb: (err: SdkError) => void): boolean;
  addListener(event: 'player_state_changed', cb: (state: SdkState | null) => void): boolean;
  addListener(event: 'autoplay_failed', cb: () => void): boolean;
}
interface SpotifySdk {
  Player: new (options: { name: string; getOAuthToken: (cb: (token: string) => void) => void; volume?: number }) => SpotifySdkPlayer;
}
declare global {
  interface Window {
    Spotify?: SpotifySdk;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

let sdkPromise: Promise<SpotifySdk> | null = null;

function loadSdk(): Promise<SpotifySdk> {
  if (window.Spotify) return Promise.resolve(window.Spotify);
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      window.onSpotifyWebPlaybackSDKReady = () => (window.Spotify ? resolve(window.Spotify) : reject(new Error('sdk')));
      const script = document.createElement('script');
      script.src = SDK_URL;
      script.async = true;
      script.onerror = () => { sdkPromise = null; reject(new Error('sdk')); };
      document.head.appendChild(script);
    });
  }
  return sdkPromise;
}

export type TvPlayerStatus = 'off' | 'starting' | 'ready' | 'unsupported' | 'reconnect' | 'not_premium' | 'failed';

type TokenResult = { ok: true; accessToken: string } | { ok: false; reason: string };

/** Runs Spotify's in-browser player on the TV while the room has a linked account */
export function useSpotifyTvPlayer({ request: requestProp, log: logProp, audio, lang }: {
  request: Request; log: (area: string, msg: string) => void; audio: GameAudio; lang: Lang;
}): { status: TvPlayerStatus; activate: () => void } {
  const request = useStable(requestProp);
  const log = useStable(logProp);
  const { status: audioStatus } = useAudioStatus(request, lang, 10_000);
  const account = audioStatus?.configured ? audioStatus.account : null;
  const [status, setStatus] = useState<TvPlayerStatus>('off');
  const playerRef = useRef<SpotifySdkPlayer | null>(null);

  useEffect(() => {
    if (!account) { setStatus('off'); return; }
    let cancelled = false;
    setStatus('starting');
    const fail = (s: TvPlayerStatus) => {
      if (cancelled) return;
      log('tv', `Spotify player: ${s}`);
      setStatus(s);
    };
    let lastState = '';
    log('tv', 'starting the Spotify player');

    loadSdk()
      .then(sdk => {
        if (cancelled) return;
        const player = new sdk.Player({
          name: 'Spieleabend TV',
          volume: audio.muted() ? 0 : 1,
          getOAuthToken: cb => {
            void request<TokenResult>({ type: 'player_token' }).then(res => {
              if (res.ok && res.data.ok) cb(res.data.accessToken);
              else fail(res.ok && !res.data.ok && res.data.reason === 'missing_scope' ? 'reconnect' : 'failed');
            });
          },
        });
        player.addListener('ready', ({ device_id }) => {
          if (cancelled) return;
          log('tv', `player ready (device ${device_id.slice(0, 8)})`);
          setStatus('ready');
          void request({ type: 'tv_ready', deviceId: device_id, deviceName: 'TV-Bildschirm' });
        });
        player.addListener('not_ready', () => fail('starting'));
        player.addListener('initialization_error', err => { log('tv', `init error: ${err.message}`); fail('unsupported'); });
        player.addListener('authentication_error', err => { log('tv', `auth error: ${err.message}`); fail('reconnect'); });
        player.addListener('account_error', err => { log('tv', `account error: ${err.message}`); fail('not_premium'); });
        player.addListener('playback_error', err => log('tv', `PLAYBACK ERROR: ${err.message}`));
        player.addListener('autoplay_failed', () => log('tv', 'AUTOPLAY BLOCKED – tap the TV page once'));
        player.addListener('player_state_changed', state => {
          const track = state?.track_window?.current_track;
          const summary = state
            ? `${state.paused ? 'paused' : 'playing'} "${track?.name ?? '?'}" – ${(track?.artists ?? []).map(a => a.name).join(', ')}`
            : 'no playback on this TV';
          if (summary === lastState) return;
          lastState = summary;
          log('tv', summary);
        });
        playerRef.current = player;
        void player.connect().then(ok => { if (!ok) fail('failed'); });
      })
      .catch(err => {
        log('tv', `Spotify SDK did not load: ${err instanceof Error ? err.message : String(err)}`);
        fail('failed');
      });

    // Follow the device mute
    let muted = audio.muted();
    const muteId = setInterval(() => {
      if (audio.muted() === muted) return;
      muted = audio.muted();
      void playerRef.current?.setVolume(muted ? 0 : 1);
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(muteId);
      playerRef.current?.disconnect();
      playerRef.current = null;
    };
  }, [account, request, log, audio]);

  /** Must run inside a click/key handler: browsers only let the player sound after a gesture */
  const activate = useCallback(() => { void playerRef.current?.activateElement(); }, []);
  return { status, activate };
}
