import type { GameAudio } from '@games/shared';

/*
 * Bauchgefühl's sound: a small print shop with a band in it.
 * Music: loops rendered to MP3 stems by scripts/music/patterns-bauchgefuehl.mjs. Base always plays,
 * rhythm joins when a timer starts, urgency fades in as it runs out. Tracks change on the next bar.
 * If a file can't be loaded, a small groove made with WebAudio (playStep) stands in.
 * The effects are made with WebAudio, in C like the music, and tied to what the screen does.
 *
 *   musicBus → duck → master → destination      (Ronny pushes the music down)
 *   sfxBus ───────────┘
 *   voiceBus ─────────┘
 *
 * Music plays on the TV only; phones make their own small sounds.
 */

/** Arrangements of the groove; null = silence */
export type Mood = 'title' | 'explain' | 'play' | 'blitz' | 'finale' | 'suspense' | 'party';
export type Sfx =
  | 'title' | 'wipe' | 'round' | 'stamp' | 'flag' | 'search' | 'open' | 'bull' | 'hit' | 'miss' | 'run' | 'tug' | 'flip'
  | 'print' | 'first' | 'points' | 'overtake' | 'allDone' | 'timeUp' | 'award' | 'podium' | 'drumroll' | 'winner' | 'react'
  | 'tick' | 'tickLast' | 'tap' | 'lock' | 'pick' | 'drop';

const VOICE_GAIN = 1;
/** A line that waited longer than this for the one before it is old news */
const VOICE_STALE_MS = 6000;
const MUSIC_GAIN = 0.6;
const SFX_GAIN = 0.5;
const MUSIC_URL = '/api/games/bauchgefuehl/music/';
const FADE_S = 0.9;
/** Decoded tracks kept in memory (one is about 20 MB of PCM) */
const KEEP_DECODED = 3;

type TrackId = 'calm' | 'blitz' | 'reveal' | 'finale' | 'party';
type Layer = 'base' | 'rhythm' | 'urgency';
const LAYERS: Layer[] = ['base', 'rhythm', 'urgency'];
/** Explaining and guessing are one track: the drums join when the timer starts */
const TRACK: Record<Mood, { id: TrackId; rhythm: boolean }> = {
  title: { id: 'party', rhythm: true },
  explain: { id: 'calm', rhythm: false },
  play: { id: 'calm', rhythm: true },
  blitz: { id: 'blitz', rhythm: true },
  finale: { id: 'finale', rhythm: true },
  suspense: { id: 'reveal', rhythm: true },
  party: { id: 'party', rhythm: true },
};
/** The first question (or its explanation) comes soon after the opening: load in this order */
const PREFETCH: TrackId[] = ['party', 'calm', 'blitz', 'reveal', 'finale'];

interface Manifest {
  tracks: Partial<Record<TrackId, { bars: number; loop: number; stems: Partial<Record<Layer, { file: string; start: number; v?: string }>> }>>;
}
interface LoadedTrack { id: TrackId; bar: number; loop: number; stems: Array<{ layer: Layer; buffer: AudioBuffer; start: number }> }
interface Playing { id: TrackId; out: GainNode; gains: Record<Layer, GainNode>; sources: AudioBufferSourceNode[]; start: number; bar: number }

/** How far the music goes down while Ronny talks */
const DUCKED = 0.28;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ── Instruments ─────────────────────────────────────────────────────────────

class Kit {
  private noiseBuf: AudioBuffer | null = null;
  constructor(readonly ctx: AudioContext, readonly echo: AudioNode) {}

  private noise(): AudioBuffer {
    if (!this.noiseBuf) {
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noiseBuf;
  }

  private env(t: number, peak: number, attack: number, decay: number, dest: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, stop: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(stop + 0.05);
    return o;
  }

  private noiseSrc(t: number, dur: number, dest: AudioNode): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise();
    s.connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
    return s;
  }

  private filter(type: BiquadFilterType, freq: number, dest: AudioNode, q = 1): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(dest);
    return f;
  }

  // Tonal
  bass(n: number, t: number, dur: number, dest: AudioNode, vel = 0.3, slap = false): void {
    const f = this.filter('lowpass', 500, dest, 4);
    f.frequency.setValueAtTime(slap ? 2200 : 900, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 0.15);
    const g = this.env(t, vel, 0.005, Math.max(0.12, dur), f);
    this.osc('sawtooth', hz(n), t, t + dur + 0.2, g);
  }
  brass(notes: number[], t: number, dur: number, dest: AudioNode, vel = 0.12): void {
    for (const n of notes) {
      const f = this.filter('lowpass', 700, dest, 2);
      f.frequency.setValueAtTime(700, t);
      f.frequency.linearRampToValueAtTime(3200, t + 0.05);
      f.frequency.exponentialRampToValueAtTime(1300, t + dur);
      const g = this.env(t, vel / notes.length ** 0.4, 0.025, dur, f);
      this.osc('sawtooth', hz(n), t, t + dur + 0.1, g, -7);
      this.osc('sawtooth', hz(n), t, t + dur + 0.1, g, 7);
    }
  }
  whistle(n: number, t: number, dur: number, dest: AudioNode, vel = 0.07, glideTo?: number): void {
    const g = this.env(t, vel, 0.04, dur, dest);
    g.connect(this.echo);
    const o = this.osc('sine', hz(n), t, t + dur + 0.1, g);
    if (glideTo !== undefined) o.frequency.exponentialRampToValueAtTime(hz(glideTo), t + dur);
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    lfo.frequency.value = 5.5;
    depth.gain.value = hz(n) * 0.012;
    lfo.connect(depth).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
  }
  vibes(n: number, t: number, dest: AudioNode, vel = 0.08, decay = 1.2): void {
    const g = this.env(t, vel, 0.003, decay, dest);
    this.osc('sine', hz(n), t, t + decay + 0.1, g);
    const p = this.env(t, vel * 0.15, 0.002, 0.3, dest);
    this.osc('sine', hz(n) * 4, t, t + 0.4, p);
  }
  glock(n: number, t: number, dest: AudioNode, vel = 0.05): void {
    const g = this.env(t, vel, 0.002, 1.6, dest);
    this.osc('sine', hz(n), t, t + 1.7, g);
    const p = this.env(t, vel * 0.3, 0.002, 0.5, dest);
    this.osc('sine', hz(n) * 2.76, t, t + 0.6, p);
  }
  pluck(n: number, t: number, dest: AudioNode, vel = 0.06, decay = 0.14, type: OscillatorType = 'square'): void {
    const f = this.filter('lowpass', 2500, dest);
    const g = this.env(t, vel, 0.002, decay, f);
    this.osc(type, hz(n), t, t + decay + 0.05, g);
  }
  pad(notes: number[], t: number, dur: number, dest: AudioNode, vel = 0.05): void {
    const f = this.filter('lowpass', 900, dest);
    for (const n of notes) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel / notes.length ** 0.5, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      g.connect(f);
      this.osc('sawtooth', hz(n), t, t + dur, g, -5);
      this.osc('sawtooth', hz(n), t, t + dur, g, 5);
    }
  }

  // Drums
  kick(t: number, dest: AudioNode, vel = 0.5): void {
    const g = this.env(t, vel, 0.002, 0.28, dest);
    const o = this.osc('sine', 150, t, t + 0.35, g);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  }
  snare(t: number, dest: AudioNode, vel = 0.22): void {
    this.noiseSrc(t, 0.18, this.env(t, vel, 0.002, 0.15, this.filter('bandpass', 1900, dest, 0.8)));
    this.osc('triangle', 190, t, t + 0.1, this.env(t, vel * 0.6, 0.002, 0.07, dest));
  }
  hat(t: number, dest: AudioNode, vel = 0.05, open = false): void {
    this.noiseSrc(t, open ? 0.3 : 0.06, this.env(t, vel, 0.001, open ? 0.25 : 0.04, this.filter('highpass', 7000, dest)));
  }
  clap(t: number, dest: AudioNode, vel = 0.14): void {
    const f = this.filter('bandpass', 1200, dest, 1.2);
    for (const dt of [0, 0.011, 0.022]) this.noiseSrc(t + dt, 0.1, this.env(t + dt, vel, 0.001, dt === 0.022 ? 0.12 : 0.01, f));
  }
  shaker(t: number, dest: AudioNode, vel = 0.025): void {
    this.noiseSrc(t, 0.06, this.env(t, vel, 0.01, 0.04, this.filter('highpass', 5500, dest)));
  }
  woodblock(t: number, dest: AudioNode, high = false, vel = 0.18): void {
    this.osc('sine', high ? 1800 : 1250, t, t + 0.08, this.env(t, vel, 0.001, 0.05, dest));
  }
  cymbal(t: number, dest: AudioNode, vel = 0.08, swell = false): void {
    const f = this.filter('highpass', 5000, dest);
    const g = this.ctx.createGain();
    g.connect(f);
    if (swell) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vel, t + 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      this.noiseSrc(t, 0.75, g);
    } else {
      g.gain.setValueAtTime(vel, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      this.noiseSrc(t, 1.7, g);
    }
  }
  whoosh(t: number, dest: AudioNode, vel = 0.08): void {
    const f = this.filter('bandpass', 400, dest, 1.5);
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(4000, t + 0.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    g.connect(f);
    this.noiseSrc(t, 0.55, g);
  }
  roll(t: number, dur: number, dest: AudioNode, vel = 0.12): void {
    for (let x = 0; x < dur; x += 0.045) this.snare(t + x, dest, vel * (0.4 + (0.6 * x) / dur));
  }
}

// ── The groove ──────────────────────────────────────────────────────────────

const BPM: Record<Mood, number> = { title: 116, explain: 100, play: 112, blitz: 132, finale: 126, suspense: 100, party: 124 };

/** Four bars, C – Am – Dm – G: bass root, chord */
const CHORDS: Array<{ root: number; notes: number[] }> = [
  { root: 36, notes: [60, 64, 67, 69] },
  { root: 33, notes: [57, 60, 64, 67] },
  { root: 38, notes: [57, 62, 65, 69] },
  { root: 31, notes: [59, 62, 65, 69] },
];
/** Marimba tune, 16 steps a bar; 0 = rest. The second time round it answers differently. */
const TUNE: number[][] = [
  [76, 0, 0, 79, 0, 0, 76, 0, 72, 0, 74, 0, 76, 0, 0, 0],
  [72, 0, 0, 76, 0, 0, 72, 0, 69, 0, 72, 0, 74, 0, 0, 0],
  [74, 0, 0, 77, 0, 0, 74, 0, 69, 0, 72, 0, 74, 0, 77, 0],
  [79, 0, 77, 0, 74, 0, 71, 0, 74, 0, 0, 0, 0, 0, 0, 0],
  [76, 0, 0, 79, 0, 0, 84, 0, 79, 0, 76, 0, 79, 0, 0, 0],
  [81, 0, 0, 79, 0, 0, 76, 0, 72, 0, 76, 0, 72, 0, 0, 0],
  [77, 0, 77, 0, 74, 0, 77, 0, 81, 0, 0, 77, 0, 0, 74, 0],
  [79, 0, 0, 0, 83, 0, 0, 0, 79, 0, 77, 0, 74, 0, 71, 0],
];
const BASS = [1, 0, 0, 1, 0, 0, 1.5, 0, 1, 0, 0, 0.5, 0, 0, 1.25, 0];

/** One sixteenth of an arrangement; `intense` = the last seconds of a timer */
function playStep(k: Kit, mood: Mood, step: number, t: number, len: number, out: AudioNode, intense: boolean): void {
  const s = step % 16;
  const bar = Math.floor(step / 16);
  const chord = CHORDS[bar % 4];
  const tune = TUNE[bar % 8][s];
  const swing = s % 2 ? len * 0.16 : 0;
  t += swing;
  const bass = () => {
    const b = BASS[s];
    if (b) k.bass(chord.root + (b === 1.5 ? 12 : b === 1.25 ? 7 : b === 0.5 ? 5 : 0), t, len * 1.6, out, 0.24);
  };
  if (mood === 'suspense') {
    // A heartbeat, and a chord that waits
    if (s === 0 || s === 3) k.kick(t, out, s ? 0.22 : 0.34);
    if (s === 0 && bar % 2 === 0) k.pad([48, 55, 58, 63], t, len * 32, out, 0.07);
    if (s % 4 === 2) k.shaker(t, out, 0.02);
    if (s === 10) k.vibes([75, 74, 72, 70][bar % 4], t, out, 0.04, 1.6);
    return;
  }
  if (mood === 'explain') {
    if (s % 8 === 0) k.pluck(chord.root + 12, t, out, 0.11, 0.3, 'triangle');
    if (s % 8 === 4) for (const n of chord.notes.slice(1)) k.pluck(n, t, out, 0.028, 0.12, 'triangle');
    if (s % 4 === 2) k.shaker(t, out, 0.02);
    if (bar % 2 === 1 && tune && s >= 8) k.vibes(tune, t, out, 0.03, 0.5);
    return;
  }
  bass();
  if (s % 8 === 4) k.clap(t, out, mood === 'play' ? 0.07 : 0.11);
  if (s % 8 === 0 || (mood !== 'play' && s === 10)) k.kick(t, out, 0.4);
  if (s % 2 === 0) k.hat(t, out, s % 4 === 2 ? 0.035 : 0.016, false);
  if (intense || mood === 'blitz') k.shaker(t, out, 0.03);
  if (s % 8 === 3 || s === 14) for (const n of chord.notes) k.pluck(n, t, out, 0.022, 0.09, 'square');
  const sings = mood !== 'play' || bar % 8 >= 4;
  if (tune && sings) {
    k.vibes(tune, t, out, mood === 'party' || mood === 'title' ? 0.075 : 0.05, 0.35);
    if (mood === 'party' || mood === 'title') k.pluck(tune - 12, t, out, 0.03, 0.12, 'square');
  }
  if (intense && s % 4 === 0) k.woodblock(t, out, s === 0, 0.06);
}

/**
 * MP3 is lossy: the end of a loop and its start don't meet to the last bit. The file has the same
 * music before the start, so the last 6 ms blend into that and the jump back is silent.
 */
function seal(buffer: AudioBuffer, start: number, loop: number): AudioBuffer {
  const from = Math.round(start * buffer.sampleRate), end = Math.round((start + loop) * buffer.sampleRate);
  const n = Math.round(0.006 * buffer.sampleRate);
  if (from < n || end > buffer.length) return buffer;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < n; i++) d[end - n + i] += (d[from - n + i] - d[end - n + i]) * (i / n);
  }
  return buffer;
}

export class ShowSound {
  private ctx: AudioContext | null = null;
  private kit: Kit | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private duck: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private voiceQueue: Array<{ clip: Promise<AudioBuffer | null>; at: number; text: string }> = [];
  private talkListeners = new Set<(text: string | null) => void>();
  private talkTimer: ReturnType<typeof setTimeout> | null = null;
  private speaking: AudioBufferSourceNode | null = null;
  private loop: ReturnType<typeof setInterval> | null = null;
  /** The arrangement playing now, each on its own gain so a change can fade */
  private band: { mood: Mood; out: GainNode; next: number; step: number } | null = null;
  private mood: Mood | null = null;
  private tension = 0;
  private playing: Playing | null = null;
  private wanted: TrackId | null = null;
  /** The wanted track could not be loaded: the built-in groove plays */
  private standIn = false;
  private manifest: Promise<Manifest | null> | null = null;
  private files = new Map<string, Promise<ArrayBuffer | null>>();
  private decoded = new Map<TrackId, Promise<LoadedTrack | null>>();
  private paused = false;
  private hidden = false;

  /** `role` phone: no music and no Ronny, and quiet in a hidden tab */
  constructor(private audio: GameAudio, private role: 'tv' | 'phone') {}

  /** Start following the device's mute / volume; call from an effect */
  attach(): () => void {
    const off = this.audio.onChange(() => this.levels());
    const onVis = () => { this.hidden = document.hidden; this.levels(); };
    document.addEventListener('visibilitychange', onVis);
    this.audio.ownMusic(true);
    if (this.role === 'tv') this.loop = setInterval(() => this.pump(), 90);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVis);
      this.audio.ownMusic(false);
      if (this.loop) clearInterval(this.loop);
      this.loop = null;
      this.stopBand();
      this.wanted = null;
      this.switchTo(null);
      this.hush();
    };
  }

  private graph(): Kit | null {
    if (this.kit) return this.kit;
    const ctx = this.audio.context();
    if (!ctx) return null;
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.duck = ctx.createGain();
    this.musicBus.connect(this.duck).connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.voiceBus = ctx.createGain();
    this.voiceBus.connect(this.master);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.27;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(this.sfxBus);
    this.kit = new Kit(ctx, delay);
    this.levels();
    return this.kit;
  }

  private levels(): void {
    if (!this.ctx || !this.master || !this.musicBus || !this.sfxBus || !this.voiceBus) return;
    const now = this.ctx.currentTime;
    const silent = this.audio.muted() || (this.hidden && this.role === 'phone');
    this.master.gain.setTargetAtTime(silent ? 0 : 1, now, 0.05);
    const v = this.audio.musicVolume();
    this.musicBus.gain.setTargetAtTime(MUSIC_GAIN * v * v * (this.paused ? 0.2 : 1), now, 0.1);
    this.sfxBus.gain.setTargetAtTime(SFX_GAIN, now, 0.05);
    this.voiceBus.gain.setTargetAtTime(this.paused ? 0 : VOICE_GAIN, now, 0.05);
  }

  // ── Music ────────────────────────────────────────────────────────────────

  setMood(mood: Mood | null): void {
    this.mood = mood;
    this.mix();
  }

  /** 0 = all the time in the world, 1 = the last seconds */
  setTension(v: number): void {
    if (Math.abs(v - this.tension) < 0.02 && v !== 0 && v !== 1) return;
    if (v === this.tension) return;
    this.tension = v;
    this.mix();
  }

  private level(layer: Layer): number {
    if (layer === 'base') return 1;
    if (layer === 'rhythm') return !this.mood || TRACK[this.mood].rhythm ? 1 : 0;
    return this.tension * 1.8; // the stem is mixed low; at the end it should push
  }

  private mix(): void {
    const p = this.playing;
    if (!p || !this.ctx || !this.mood || TRACK[this.mood].id !== p.id) return; // a track on its way out keeps its mix
    for (const l of LAYERS) p.gains[l].gain.setTargetAtTime(this.level(l), this.ctx.currentTime, l === 'rhythm' && !this.level(l) ? 0.5 : 0.12);
  }

  /** Follow the mood with the rendered tracks */
  private follow(): void {
    const id = this.mood ? TRACK[this.mood].id : null;
    if (id === this.wanted) return;
    this.wanted = id;
    if (!id) { this.standIn = false; this.switchTo(null); return; }
    void this.load(id).then(track => {
      if (this.wanted !== id) return;
      this.standIn = !track;
      this.switchTo(track);
      if (track) for (const next of PREFETCH) void this.fetchStems(next);
    });
  }

  /** Crossfade on the next bar of what is playing */
  private switchTo(track: LoadedTrack | null): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const old = this.playing;
    if (old && old.id === track?.id) return;
    const now = ctx.currentTime;
    let at = now + 0.05;
    if (old && old.start > now + 0.02) {
      // Skipped ahead before it was heard: take its place
      at = old.start;
      for (const src of old.sources) src.stop();
      old.out.disconnect();
    } else if (old) {
      at = Math.max(at, old.start + Math.ceil((at - old.start) / old.bar) * old.bar);
      const end = at + FADE_S;
      old.out.gain.setValueAtTime(1, at);
      old.out.gain.linearRampToValueAtTime(0, end);
      for (const src of old.sources) src.stop(end + 0.05);
      setTimeout(() => old.out.disconnect(), (end - now) * 1000 + 300);
    }
    this.playing = null;
    if (!track) return;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(1, at + (old ? 0.12 : 0.3));
    out.connect(this.musicBus);
    const gains = Object.fromEntries(LAYERS.map(l => {
      const g = ctx.createGain();
      g.gain.value = this.level(l);
      g.connect(out);
      return [l, g];
    })) as Record<Layer, GainNode>;
    // All stems start together and have the same length, so they stay in step
    const sources = track.stems.map(stem => {
      const src = ctx.createBufferSource();
      src.buffer = stem.buffer;
      src.loop = true;
      src.loopStart = stem.start;
      src.loopEnd = stem.start + track.loop;
      src.connect(gains[stem.layer]);
      src.start(at, stem.start);
      return src;
    });
    this.playing = { id: track.id, out, gains, sources, start: at, bar: track.bar };
  }

  private getManifest(): Promise<Manifest | null> {
    this.manifest ??= fetch(`${MUSIC_URL}manifest.json`)
      .then(r => (r.ok ? (r.json() as Promise<Manifest>) : null))
      .catch(() => null)
      .then(m => {
        if (!m) this.manifest = null; // try again with the next track
        return m;
      });
    return this.manifest;
  }

  /** The compressed files of a track (kept, they are small) */
  private async fetchStems(id: TrackId): Promise<Array<{ layer: Layer; start: number; data: ArrayBuffer }> | null> {
    const info = (await this.getManifest())?.tracks[id];
    if (!info) return null;
    const stems = await Promise.all(LAYERS.filter(l => info.stems[l]).map(async layer => {
      const stem = info.stems[layer]!;
      const url = `${MUSIC_URL}${encodeURIComponent(stem.file)}${stem.v ? `?v=${stem.v}` : ''}`;
      let file = this.files.get(url);
      if (!file) {
        file = fetch(url).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null).then(data => {
          if (!data) this.files.delete(url);
          return data;
        });
        this.files.set(url, file);
      }
      const data = await file;
      return data ? { layer, start: stem.start, data } : null;
    }));
    return stems.some(x => !x) ? null : (stems as Array<{ layer: Layer; start: number; data: ArrayBuffer }>);
  }

  private load(id: TrackId): Promise<LoadedTrack | null> {
    const known = this.decoded.get(id);
    if (known) {
      this.decoded.delete(id); // most recently used goes last
      this.decoded.set(id, known);
      return known;
    }
    const ctx = this.ctx;
    const track = (async (): Promise<LoadedTrack | null> => {
      const info = (await this.getManifest())?.tracks[id];
      const files = await this.fetchStems(id);
      if (!ctx || !info || !files) return null;
      // decodeAudioData takes the buffer over: hand it a copy
      const stems = await Promise.all(files.map(async f => ({ layer: f.layer, start: f.start, buffer: seal(await ctx.decodeAudioData(f.data.slice(0)), f.start, info.loop) })));
      return { id, loop: info.loop, bar: info.loop / info.bars, stems };
    })().catch(() => null);
    this.decoded.set(id, track);
    void track.then(t => { if (!t && this.decoded.get(id) === track) this.decoded.delete(id); });
    while (this.decoded.size > KEEP_DECODED) this.decoded.delete(this.decoded.keys().next().value!);
    return track;
  }

  setPaused(on: boolean): void {
    if (this.paused === on) return;
    this.paused = on;
    this.levels();
  }

  private stopBand(fade = 0.5): void {
    const b = this.band;
    if (!b || !this.ctx) return;
    this.band = null;
    b.out.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
    setTimeout(() => b.out.disconnect(), fade * 1000 + 2500);
  }

  /** Starts the rendered music once sound is unlocked; without it, schedules the next moments of the groove (every 90 ms) */
  private pump(): void {
    const kit = this.graph();
    if (!kit || !this.ctx || !this.musicBus || this.ctx.state !== 'running') return;
    this.follow();
    const now = this.ctx.currentTime;
    if (this.band && !this.standIn) this.stopBand();
    if (!this.standIn) return;
    if (this.band && this.band.mood !== this.mood) this.stopBand();
    if (!this.mood) return;
    if (!this.band) {
      const out = this.ctx.createGain();
      out.gain.setValueAtTime(0.0001, now);
      out.gain.setTargetAtTime(1, now, 0.15);
      out.connect(this.musicBus);
      this.band = { mood: this.mood, out, next: now + 0.08, step: 0 };
    }
    const b = this.band;
    const len = 60 / (BPM[b.mood] * (this.tension > 0.4 ? 1.12 : 1)) / 4;
    // After a sleep of the tab: don't catch up on what was missed
    if (b.next < now - 0.2) b.next = now + 0.05;
    while (b.next < now + 0.32) {
      playStep(kit, b.mood, b.step, b.next, len, b.out, this.tension > 0.4);
      b.step += 1;
      b.next += len;
    }
  }

  // ── Ronny ────────────────────────────────────────────────────────────────

  /** A line of Ronny's: after the one that is running, the music ducked. False: this device can't. */
  say(url: string, delayMs = 0, text = ''): boolean {
    if (this.role !== 'tv' || !this.graph() || !this.ctx || this.ctx.state !== 'running' || this.audio.muted()) return false;
    const ctx = this.ctx;
    const clip = fetch(url)
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(buf => ctx.decodeAudioData(buf))
      .catch(() => null);
    this.voiceQueue.push({ clip, at: Date.now() + Math.max(0, delayMs), text });
    if (!this.speaking && this.voiceQueue.length === 1) void this.nextLine();
    return true;
  }

  /** Who listens to what Ronny says right now (subtitles, the mouth); null = silent */
  onTalk(fn: (text: string | null) => void): () => void {
    this.talkListeners.add(fn);
    return () => { this.talkListeners.delete(fn); };
  }

  private talk(text: string | null, afterMs = 0): void {
    if (this.talkTimer) clearTimeout(this.talkTimer);
    this.talkTimer = setTimeout(() => {
      this.talkTimer = null;
      for (const fn of this.talkListeners) fn(text);
    }, Math.max(0, afterMs));
  }

  /** Stop talking (host skipped, paused, or the game was left) */
  hush(): void {
    this.voiceQueue = [];
    const src = this.speaking;
    this.speaking = null;
    try { src?.stop(); } catch { /* not started */ }
    if (this.duck && this.ctx) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.2);
    this.talk(null);
  }

  private async nextLine(): Promise<void> {
    const item = this.voiceQueue[0];
    if (!item) return;
    const buffer = await item.clip;
    if (this.voiceQueue[0] !== item) return; // hushed meanwhile
    this.voiceQueue.shift();
    const wait = item.at - Date.now();
    if (!buffer || !this.ctx || !this.voiceBus || !this.duck || -wait > VOICE_STALE_MS) {
      if (!this.voiceQueue.length) this.talk(null);
      return void this.nextLine();
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.voiceBus);
    const t = this.ctx.currentTime + Math.max(0.02, wait / 1000);
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(DUCKED, t - 0.02, 0.08);
    src.start(t);
    this.speaking = src;
    this.talk(item.text, Math.max(0, wait));
    src.onended = () => {
      if (this.speaking !== src) return;
      this.speaking = null;
      if (!this.voiceQueue.length) {
        this.talk(null, 300);
        if (this.duck && this.ctx) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime + 0.2, 0.3);
      }
      void this.nextLine();
    };
  }

  // ── Effects ──────────────────────────────────────────────────────────────

  /** `n`: the n-th of a row (flags, stamps): each a step higher */
  sfx(id: Sfx, n = 0, delayMs = 0): void {
    const kit = this.graph();
    if (!kit || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
    playSfx(kit, id, this.ctx.currentTime + 0.01 + delayMs / 1000, this.sfxBus, n);
  }
}

const SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88];

function playSfx(k: Kit, id: Sfx, t: number, out: AudioNode, n: number): void {
  const step = SCALE[Math.min(SCALE.length - 1, n)];
  const thump = (at: number, vel = 0.7) => { k.kick(at, out, vel); k.clap(at, out, vel * 0.25); };
  switch (id) {
    case 'title':
      [60, 64, 67, 72].forEach((note, i) => { thump(t + i * 0.16, 0.5); k.brass([note, note + 7], t + i * 0.16, 0.14, out, 0.12); });
      k.roll(t + 0.64, 0.5, out, 0.1);
      k.brass([60, 64, 67, 72, 76], t + 1.18, 1.3, out, 0.22);
      thump(t + 1.18);
      k.cymbal(t + 1.18, out, 0.1);
      return;
    case 'wipe': k.whoosh(t, out, 0.13); k.whoosh(t + 0.12, out, 0.08); return;
    case 'round':
      k.brass([60, 64, 67], t, 0.12, out, 0.14);
      k.brass([60, 64, 67], t + 0.16, 0.12, out, 0.14);
      k.brass([64, 67, 72], t + 0.32, 0.6, out, 0.18);
      thump(t + 0.32, 0.6);
      return;
    case 'stamp': thump(t, 0.8); k.woodblock(t, out, false, 0.12); return;
    case 'flag': k.woodblock(t, out, true, 0.1); k.vibes(step, t, out, 0.07, 0.3); return;
    case 'search':
      k.roll(t, 1.35, out, 0.07);
      k.whistle(67, t, 0.6, out, 0.035, 79);
      k.whistle(79, t + 0.65, 0.6, out, 0.035, 67);
      return;
    case 'open':
      thump(t, 0.9);
      k.cymbal(t, out, 0.12);
      k.brass([60, 67, 72, 76], t, 0.7, out, 0.16);
      return;
    case 'bull':
      [72, 76, 79, 84, 88].forEach((note, i) => k.glock(note, t + i * 0.07, out, 0.08));
      k.brass([67, 72, 76, 79], t + 0.3, 0.8, out, 0.15);
      return;
    case 'hit': k.brass([67, 72, 76], t, 0.35, out, 0.13); k.glock(84, t + 0.06, out, 0.06); return;
    case 'miss':
      [64, 63, 62].forEach((note, i) => k.brass([note, note - 5], t + i * 0.2, 0.16, out, 0.09));
      k.brass([61, 55], t + 0.6, 0.7, out, 0.1);
      return;
    case 'run': for (let i = 0; i < 9; i++) k.woodblock(t + i * 0.075, out, i % 2 === 0, 0.07); return;
    case 'tug': k.whistle(60, t, 0.35, out, 0.06, 72); thump(t + 0.38, 0.7); return;
    case 'flip': [0, 0.09, 0.18, 0.27].forEach((d, i) => k.pluck(84 - i * 7, t + d, out, 0.1, 0.1)); thump(t + 0.42, 0.9); k.brass([54, 58, 61], t + 0.42, 0.7, out, 0.16); return;
    case 'print': k.brass([48], t, 0.05, out, 0.03); k.whoosh(t, out, 0.12); thump(t + 0.42, 0.6); k.vibes(step, t + 0.42, out, 0.09, 0.5); return;
    case 'first':
      k.whoosh(t, out, 0.12);
      thump(t + 0.42, 0.9);
      k.brass([60, 64, 67, 72], t + 0.42, 0.9, out, 0.18);
      [76, 79, 84].forEach((note, i) => k.glock(note, t + 0.5 + i * 0.08, out, 0.07));
      return;
    case 'points': k.woodblock(t, out, false, 0.08); k.vibes(step + 5, t, out, 0.06, 0.3); return;
    case 'overtake': k.whistle(67, t, 0.3, out, 0.06, 79); k.vibes(79, t + 0.3, out, 0.08, 0.5); k.vibes(84, t + 0.4, out, 0.08, 0.6); return;
    case 'allDone': [72, 76, 79].forEach((note, i) => k.vibes(note, t + i * 0.08, out, 0.1, 0.5)); k.clap(t + 0.24, out, 0.1); return;
    case 'timeUp': k.brass([55, 58], t, 0.18, out, 0.13); k.brass([51, 55], t + 0.22, 0.5, out, 0.15); return;
    case 'award': thump(t, 0.6); k.glock(step + 12, t + 0.03, out, 0.09); return;
    case 'podium': k.bass(36, t, 0.5, out, 0.3); thump(t + 0.35, 0.8); k.brass([60, 64, 67], t + 0.35, 0.6, out, 0.14); return;
    case 'drumroll': k.roll(t, 3, out, 0.13); return;
    case 'winner': {
      const notes = [60, 60, 60, 64, 67, 64, 67, 72];
      const at = [0, 0.14, 0.28, 0.42, 0.62, 0.82, 0.96, 1.16];
      notes.forEach((note, i) => k.brass([note, note + 4, note + 7], t + at[i], i === 7 ? 1.8 : 0.13, out, 0.18));
      thump(t + 1.16, 1);
      k.cymbal(t, out, 0.12);
      k.cymbal(t + 1.16, out, 0.14);
      for (let i = 0; i < 14; i++) k.clap(t + 1.3 + i * 0.11 + Math.random() * 0.06, out, 0.05);
      [84, 88, 91, 96].forEach((note, i) => k.glock(note, t + 1.3 + i * 0.1, out, 0.07));
      return;
    }
    case 'react': k.pluck(76 + (n % 5) * 2, t, out, 0.09, 0.08, 'sine'); return;
    case 'tick': k.woodblock(t, out, false, 0.13); return;
    case 'tickLast': k.woodblock(t, out, true, 0.2); return;
    case 'tap': k.pluck(76, t, out, 0.09, 0.06, 'sine'); return;
    case 'pick': k.pluck(72, t, out, 0.1, 0.07, 'sine'); k.pluck(79, t + 0.05, out, 0.08, 0.08, 'sine'); return;
    case 'drop': k.woodblock(t, out, false, 0.1); return;
    case 'lock': thump(t, 0.35); k.vibes(79, t + 0.03, out, 0.08, 0.4); return;
  }
}
