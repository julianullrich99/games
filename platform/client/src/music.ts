import { audioContext, isGameAudioPlaying, isMuted, onGameAudioChange, onMutedChange } from './audio';

/*
 * Background music for the whole platform: a soft lo-fi loop generated with WebAudio
 * (pad chords, bass, a sparse pluck melody, quiet hats). No audio files, no licences.
 *
 * - Steps back (fades out) while a game plays its own audio, e.g. a Hitster song preview.
 * - Respects the device mute.
 * - Per device: on / off / auto. Auto = on for the TV, and on phones only while no TV
 *   watches the room (several phones playing the same loop out of sync sounds bad).
 */

export type MusicPref = 'on' | 'off' | 'auto';
const PREF_KEY = 'games_music';
const VOLUME_KEY = 'games_music_volume';
/** Master gain at volume 1 (the voices themselves are quiet: pads at 0.04–0.05, bass 0.16) */
const MAX_GAIN = 0.5;
const BPM = 78;
const BEAT = 60 / BPM;
const LOOKAHEAD_S = 1.2;

// Fmaj7 – Em7 – Dm7 – Cmaj7 (two bars each), MIDI notes
const CHORDS: number[][] = [
  [53, 57, 60, 64],
  [52, 55, 59, 62],
  [50, 53, 57, 60],
  [48, 52, 55, 59],
];
const BARS_PER_CHORD = 2;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function readPref(): MusicPref {
  try {
    const v = localStorage.getItem(PREF_KEY);
    return v === 'on' || v === 'off' ? v : 'auto';
  } catch { return 'auto'; }
}

let pref: MusicPref = readPref();
let volume = readVolume();
/** Set on the TV: the room's volume (chosen by an admin) wins over the device's */
let volumeOverride: number | null = null;

function readVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    return localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.6;
  } catch { return 0.6; }
}
let autoWanted = true;
let master: GainNode | null = null;
let filter: BiquadFilterNode | null = null;
let noise: AudioBuffer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextBeatTime = 0;
let beat = 0;
let seed = 7;
const listeners = new Set<() => void>();

function rand(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}

function wanted(): boolean {
  return (pref === 'on' || (pref === 'auto' && autoWanted)) && !isMuted();
}

/** A game plays its own music right now */
let gameMusic = false;

function level(): number {
  const v = volumeOverride ?? volume;
  return wanted() && !isGameAudioPlaying() && !gameMusic && v > 0 ? MAX_GAIN * v * v : 0;
}

/** A game has its own music: step back while on */
export function setGameMusic(on: boolean): void {
  if (gameMusic === on) return;
  gameMusic = on;
  update();
}

function ensureGraph(ctx: AudioContext): void {
  if (master) return;
  master = ctx.createGain();
  master.gain.value = 0;
  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  // Soft, but bright enough for phone speakers
  filter.frequency.value = 3200;
  filter.Q.value = 0.4;
  filter.connect(master).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

function tone(ctx: AudioContext, freq: number, start: number, dur: number, opts: { type: OscillatorType; gain: number; attack: number; release: number; detune?: number }): void {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.value = freq;
  if (opts.detune) osc.detune.value = opts.detune;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(opts.gain, start + opts.attack);
  g.gain.setValueAtTime(opts.gain, start + Math.max(opts.attack, dur - opts.release));
  g.gain.linearRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(filter!);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

function hat(ctx: AudioContext, start: number, gain: number): void {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7000;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + 0.06);
  src.connect(hp).connect(g).connect(master!);
  src.start(start);
  src.stop(start + 0.08);
}

/** Schedule one beat (quarter note) */
function scheduleBeat(ctx: AudioContext, time: number): void {
  const beatsPerChord = BARS_PER_CHORD * 4;
  const chord = CHORDS[Math.floor(beat / beatsPerChord) % CHORDS.length];
  const inChord = beat % beatsPerChord;

  // Pad: whole chord, held for the chord's length
  if (inChord === 0) {
    const dur = beatsPerChord * BEAT;
    for (const n of chord) {
      tone(ctx, hz(n), time, dur, { type: 'triangle', gain: 0.05, attack: 1.2, release: 1.4, detune: -6 });
      tone(ctx, hz(n), time, dur, { type: 'sine', gain: 0.04, attack: 1.2, release: 1.4, detune: 7 });
    }
  }
  // Bass on 1 and 3
  if (inChord % 2 === 0) tone(ctx, hz(chord[0] - 12), time, BEAT * 1.6, { type: 'sine', gain: 0.16, attack: 0.02, release: 0.5 });
  // Pluck: an eighth-note melody from the chord, with rests
  for (const half of [0, 0.5]) {
    if (rand() < 0.45) {
      const n = chord[Math.floor(rand() * chord.length)] + 12 + (rand() < 0.25 ? 12 : 0);
      tone(ctx, hz(n), time + half * BEAT, BEAT * 0.9, { type: 'triangle', gain: 0.045, attack: 0.01, release: 0.6 });
    }
  }
  // Soft hats on the off-beats
  hat(ctx, time + BEAT / 2, 0.025);
  beat += 1;
}

function tick(): void {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running' || !master) return;
  if (nextBeatTime < ctx.currentTime) nextBeatTime = ctx.currentTime + 0.1;
  while (nextBeatTime < ctx.currentTime + LOOKAHEAD_S) {
    scheduleBeat(ctx, nextBeatTime);
    nextBeatTime += BEAT;
  }
}

/** Fade to the current target level; start or stop the scheduler */
function update(): void {
  const ctx = audioContext();
  if (!ctx) return;
  const target = level();
  if (target > 0) {
    ensureGraph(ctx);
    if (!timer) timer = setInterval(tick, 250);
  }
  if (master) {
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(target, now + (target > 0 ? (master.gain.value > 0.001 ? 0.3 : 2.5) : 0.6));
  }
  if (target === 0 && timer) {
    // Keep scheduling a little so the fade-out has something to fade
    setTimeout(() => {
      if (level() === 0 && timer) { clearInterval(timer); timer = null; }
    }, 1000);
  }
  listeners.forEach(fn => fn());
}

/** Call once at startup: follows mute, game audio and the first unlocking gesture */
export function installMusic(): void {
  if (typeof window === 'undefined') return;
  onMutedChange(update);
  onGameAudioChange(update);
  const onGesture = () => {
    const ctx = audioContext();
    if (ctx?.state === 'running') {
      update();
      for (const ev of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(ev, onGesture, true);
    } else {
      void ctx?.resume().then(update);
    }
  };
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, onGesture, true);
}

export function musicPref(): MusicPref { return pref; }

/** Music would play now (setting, auto rule, mute) */
export function musicOn(): boolean { return wanted(); }

export function setMusicPref(next: MusicPref): void {
  pref = next;
  try {
    if (next === 'auto') localStorage.removeItem(PREF_KEY); else localStorage.setItem(PREF_KEY, next);
  } catch { /* storage blocked */ }
  update();
}

/** What "auto" means on this screen right now */
export function setMusicAuto(on: boolean): void {
  if (autoWanted === on) return;
  autoWanted = on;
  update();
}

export function musicVolume(): number { return volumeOverride ?? volume; }

/** This device's music volume (0–1) */
export function setMusicVolume(next: number): void {
  volume = Math.min(1, Math.max(0, next));
  try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch { /* storage blocked */ }
  update();
}

/** TV screens follow the room's volume; null = this device's own */
export function setMusicVolumeOverride(next: number | null): void {
  volumeOverride = next;
  update();
}

export function onMusicChange(fn: () => void): () => void {
  // (mute changes call update() too, so listeners hear about them)
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
