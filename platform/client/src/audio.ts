import type { GameAudio, SoundEffect } from '@games/shared';

/*
 * Sound for all games on this device.
 *
 * Browsers (iOS Safari above all) only play audio without a fresh user gesture on an element
 * or AudioContext that was already started from a gesture. Game audio starts from timers
 * (server-synced cues), so the first tap/click/key anywhere unlocks one shared <audio> element
 * and one AudioContext, which every game then reuses. (Ported from hitster-online.)
 *
 * Mute is per device and remembered: with a TV playing the sound, phones can stay quiet.
 */

const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=';
const MUTE_KEY = 'games_muted';

const element: HTMLAudioElement | null = typeof Audio !== 'undefined' ? new Audio() : null;
if (element) element.preload = 'auto';

let context: AudioContext | null = null;
let unlocked = false;
let playTimer: ReturnType<typeof setTimeout> | null = null;

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}
let muted = readMuted();
if (element) element.muted = muted;

function getContext(): AudioContext | null {
  if (context) return context;
  const AC = typeof window !== 'undefined'
    ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    : undefined;
  if (!AC) return null;
  context = new AC();
  return context;
}

function unlock(): void {
  void getContext()?.resume();
  if (unlocked || !element) return;
  // A real track is already loaded: the game's own play() covers the unlock
  if (element.getAttribute('src') && element.getAttribute('src') !== SILENT_WAV) return;
  element.src = SILENT_WAV;
  void element.play().then(() => {
    unlocked = true;
    if (element.getAttribute('src') === SILENT_WAV) {
      element.pause();
      element.removeAttribute('src');
    }
  }).catch(() => { /* not a qualifying gesture: next one */ });
}

/** Call once at startup */
export function installAudioUnlock(): void {
  if (typeof window === 'undefined') return;
  const handler = () => {
    unlock();
    if (unlocked && context?.state === 'running') {
      for (const ev of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(ev, handler, true);
    }
  };
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, handler, true);
}

const muteListeners = new Set<(muted: boolean) => void>();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  if (element) element.muted = next;
  try { localStorage.setItem(MUTE_KEY, next ? '1' : '0'); } catch { /* storage blocked */ }
  muteListeners.forEach(fn => fn(next));
}

export function onMutedChange(fn: (muted: boolean) => void): () => void {
  muteListeners.add(fn);
  return () => { muteListeners.delete(fn); };
}

/** Notes (Hz) and spacing for the built-in effects */
const EFFECTS: Record<SoundEffect, { notes: number[]; step: number; type: OscillatorType; length: number }> = {
  chime: { notes: [523.25, 659.25, 783.99], step: 0.12, type: 'sine', length: 0.5 },
  success: { notes: [659.25, 880], step: 0.1, type: 'triangle', length: 0.35 },
  fail: { notes: [311.13, 233.08], step: 0.16, type: 'sawtooth', length: 0.3 },
  tick: { notes: [1200], step: 0, type: 'square', length: 0.05 },
  fanfare: { notes: [523.25, 659.25, 783.99, 1046.5], step: 0.14, type: 'triangle', length: 0.6 },
};

export function createGameAudio(log: (area: string, message: string) => void): Pick<GameAudio, 'play' | 'stop' | 'effect' | 'muted'> {
  return {
    play(url, { delayMs = 0, offsetS = 0 } = {}) {
      if (!element) return;
      if (playTimer) clearTimeout(playTimer);
      element.src = url;
      element.load();
      const plannedAt = Date.now() + Math.max(0, delayMs);
      playTimer = setTimeout(() => {
        playTimer = null;
        try { element.currentTime = offsetS; } catch { /* not seekable yet */ }
        element.play().then(() => {
          // Diagnostics only: how late this device started against the synced start
          const late = Date.now() - plannedAt;
          if (late > 300) log('audio', `playing ${late}ms after the planned start${muted ? ' (this device is muted)' : ''}`);
        }).catch(err => {
          const name = (err as Error).name;
          if (name === 'NotAllowedError') log('audio', 'BLOCKED by the browser (autoplay) — waiting for a tap');
          else if (name === 'AbortError') return; // replaced by the next play
          else log('audio', `UNAVAILABLE (${element.error ? `media error ${element.error.code}` : `${name}: ${(err as Error).message}`})`);
        });
      }, Math.max(0, delayMs));
    },
    stop() {
      if (playTimer) clearTimeout(playTimer);
      playTimer = null;
      element?.pause();
    },
    effect(kind, delayMs = 0) {
      if (muted) return;
      const ctx = getContext();
      if (!ctx || ctx.state !== 'running') return;
      const fx = EFFECTS[kind];
      const start = ctx.currentTime + Math.max(0, delayMs) / 1000;
      fx.notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = start + i * fx.step;
        osc.type = fx.type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.2, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + fx.length);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + fx.length + 0.05);
      });
    },
    muted: isMuted,
  };
}

/** The shared, gesture-unlocked AudioContext (background music, effects) */
export function audioContext(): AudioContext | null {
  return getContext();
}

const playingListeners = new Set<(playing: boolean) => void>();
let gamePlaying = false;
function setGamePlaying(next: boolean): void {
  if (next === gamePlaying) return;
  gamePlaying = next;
  playingListeners.forEach(fn => fn(next));
}
if (element) {
  element.addEventListener('playing', () => setGamePlaying(element.getAttribute('src') !== SILENT_WAV));
  for (const ev of ['pause', 'ended', 'emptied', 'error']) element.addEventListener(ev, () => setGamePlaying(false));
}

/** A game's own audio (e.g. a song preview) is playing: background music steps back */
export function isGameAudioPlaying(): boolean {
  return gamePlaying;
}
export function onGameAudioChange(fn: (playing: boolean) => void): () => void {
  playingListeners.add(fn);
  return () => { playingListeners.delete(fn); };
}
