import type { GameAudio } from '@games/shared';

/*
 * Spruchreif's sound: a TV-show funk band.
 * Music: loops composed in Strudel and rendered to MP3 stems (scripts/music; only the audio
 * ships), served from /api/games/spruchreif/music and loaded only on the music device.
 * Jingles and UI sounds are generated with WebAudio. Everything is built on the show hook
 * F–F–A–C ("da-da-DAA-DAA").
 *
 *   musicBus ─┬─ track (base | rhythm | urgency stem gains) ─┐
 *             └─ echo (jingle tails)                          ├─ master → destination
 *   sfxBus ──────────────────────────────────────────────────┘
 *
 * Round tracks loop with three stems: base always, rhythm while players type / vote,
 * urgency for the last 10 seconds. Track changes crossfade (1.5 s) on the next bar. Jingles
 * duck the music by 6 dB; a paused game drops it by 12 dB. The moderator's voice (clips from
 * the server) plays one line after another and pushes the music further down while it talks.
 * Without the music files the show is just quiet between jingles.
 */

export type TrackId = 'herd' | 'duel' | 'bluff' | 'finale' | 'reveal' | 'results';
export type JingleId =
  | 'title' | 'round_intro' | 'all_in' | 'time_up' | 'reveal_whoosh' | 'reveal_hit' | 'truth' | 'fooled'
  | 'herd_win' | 'herd_alone' | 'duel_win' | 'jackpot' | 'crown' | 'winner'
  | 'count' | 'overtake' | 'lead' | 'vs';
export type UiSound = 'submit' | 'vote' | 'tick' | 'tick_last' | 'laugh';

const SFX_KEY = 'spruchreif_sfx_volume';
const VOICE_KEY = 'spruchreif_voice_volume';
const VOICE_GAIN = 1;
/** A line that waited longer than this for the one before it is old news */
const VOICE_STALE_MS = 6000;
/** Rendered loops sit at about −18 dBFS RMS, the voice clips at about −16 */
const MUSIC_GAIN = 0.6;
const SFX_GAIN = 0.55;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// The hook of the theme (as in the music): notes and lengths in 16ths
const MOTIF = [65, 65, 69, 72];
const MOTIF_MINOR = [62, 62, 65, 69];
const MOTIF_LEN = [2, 1, 2, 4];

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
  ep(notes: number[], t: number, dur: number, dest: AudioNode, vel = 0.12): void {
    for (const n of notes) {
      const g = this.env(t, vel / notes.length ** 0.5, 0.006, dur + 0.4, dest);
      this.osc('sine', hz(n), t, t + dur + 0.5, g);
      const bell = this.env(t, vel * 0.25 / notes.length ** 0.5, 0.003, 0.35, dest);
      this.osc('sine', hz(n) * 4, t, t + 0.4, bell);
    }
  }
  bass(n: number, t: number, dur: number, dest: AudioNode, vel = 0.3, slap = false): void {
    const f = this.filter('lowpass', 500, dest, 4);
    f.frequency.setValueAtTime(slap ? 2200 : 900, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 0.15);
    const g = this.env(t, vel, 0.005, Math.max(0.12, dur), f);
    this.osc('sawtooth', hz(n), t, t + dur + 0.2, g);
  }
  tuba(n: number, t: number, dur: number, dest: AudioNode, vel = 0.28): void {
    const f = this.filter('lowpass', 420, dest, 1);
    const g = this.env(t, vel, 0.03, dur, f);
    this.osc('square', hz(n), t, t + dur + 0.1, g);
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
  twang(n: number, t: number, dur: number, dest: AudioNode, vel = 0.12): void {
    const f = this.filter('lowpass', 4000, dest, 3);
    f.frequency.setValueAtTime(4500, t);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.35);
    f.connect(this.echo);
    const g = this.env(t, vel, 0.003, dur + 0.3, f);
    this.osc('sawtooth', hz(n), t, t + dur + 0.4, g);
    this.osc('square', hz(n) * 2, t, t + dur + 0.4, g, 4);
  }
  mutedTrumpet(n: number, t: number, dur: number, dest: AudioNode, vel = 0.09): void {
    const f = this.filter('bandpass', 1300, dest, 2.5);
    const g = this.env(t, vel, 0.03, dur, f);
    const o = this.osc('sawtooth', hz(n), t, t + dur + 0.1, g);
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    lfo.frequency.value = 5;
    depth.gain.value = 4;
    lfo.connect(depth).connect(o.detune);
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
  /** A tone sliding up (urgency layer, one bar long) */
  riser(n: number, t: number, dur: number, dest: AudioNode, vel = 0.03): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + dur * 0.9);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    g.connect(dest);
    const o = this.osc('triangle', hz(n), t, t + dur, g);
    o.frequency.exponentialRampToValueAtTime(hz(n + 12), t + dur);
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
  rim(t: number, dest: AudioNode, vel = 0.12): void {
    this.osc('square', 1700, t, t + 0.04, this.env(t, vel, 0.001, 0.025, this.filter('bandpass', 1700, dest, 3)));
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
  snap(t: number, dest: AudioNode, vel = 0.1): void {
    this.noiseSrc(t, 0.04, this.env(t, vel, 0.001, 0.03, this.filter('bandpass', 2800, dest, 2)));
  }
  brush(t: number, dest: AudioNode, vel = 0.04): void {
    this.noiseSrc(t, 0.2, this.env(t, vel, 0.03, 0.15, this.filter('bandpass', 3000, dest, 0.5)));
  }
  ride(t: number, dest: AudioNode, vel = 0.03): void {
    this.noiseSrc(t, 0.35, this.env(t, vel, 0.001, 0.3, this.filter('highpass', 8000, dest)));
    this.osc('sine', 3400, t, t + 0.3, this.env(t, vel * 0.3, 0.001, 0.25, dest));
  }
  cowbell(t: number, dest: AudioNode, vel = 0.06): void {
    const f = this.filter('bandpass', 800, dest, 2);
    const g = this.env(t, vel, 0.001, 0.3, f);
    this.osc('square', 560, t, t + 0.35, g);
    this.osc('square', 845, t, t + 0.35, g);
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

// ── Music ───────────────────────────────────────────────────────────────────
// Composed in Strudel and rendered to MP3 loops by scripts/music (only the audio ships).

type Layer = 'base' | 'rhythm' | 'urgency';
const LAYERS: Layer[] = ['base', 'rhythm', 'urgency'];
const MUSIC_URL = '/api/games/spruchreif/music/';
/** Round tracks follow setLayers(); the others play every stem they have */
const LAYERED: Record<TrackId, boolean> = { herd: true, duel: true, bluff: true, finale: true, reveal: false, results: false };
const FADE_S = 1.5;
/** Decoded tracks kept in memory (a stem is a few MB of PCM) */
const KEEP_DECODED = 2;

interface Manifest {
  tracks: Partial<Record<TrackId, {
    bpm: number;
    bars: number;
    /** Loop length in s */
    loop: number;
    /** start: where the loop begins inside the decoded file, in s; v: content version */
    stems: Partial<Record<Layer, { file: string; start: number; v?: string }>>;
  }>>;
}

interface LoadedTrack {
  id: TrackId;
  bar: number;
  loop: number;
  stems: Array<{ layer: Layer; buffer: AudioBuffer; start: number }>;
}

interface Playing {
  id: TrackId;
  layered: boolean;
  out: GainNode;
  gains: Record<Layer, GainNode>;
  sources: AudioBufferSourceNode[];
  /** Context time of the loop start */
  start: number;
  bar: number;
  stopAt: number | null;
}

function readVolume(key: string, fallback: number): number {
  try {
    const v = localStorage.getItem(key);
    return v !== null && Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : fallback;
  } catch { return fallback; }
}

function storeVolume(key: string, v: number): void {
  try { localStorage.setItem(key, String(v)); } catch { /* storage blocked */ }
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
  private voiceVolume = readVolume(VOICE_KEY, 1);
  private tracks: Playing[] = [];
  private manifest: Promise<Manifest | null> | null = null;
  private files = new Map<string, Promise<ArrayBuffer | null>>();
  private decoded = new Map<TrackId, Promise<LoadedTrack | null>>();
  private switchSeq = 0;
  private layers = { rhythm: false, urgency: false };
  private wantTrack: TrackId | null = null;
  private music = false;
  private paused = false;
  private hidden = false;
  private sfxVolume = readVolume(SFX_KEY, 0.8);
  private offChange: (() => void) | null = null;
  /** Phones go quiet in a hidden tab; the big screen doesn't */
  private muteWhenHidden = true;

  constructor(private audio: GameAudio) {}

  /** Start following the device's mute / volume; call from an effect */
  attach(muteWhenHidden: boolean): () => void {
    this.muteWhenHidden = muteWhenHidden;
    this.offChange = this.audio.onChange(() => this.levels());
    const onVis = () => { this.hidden = document.hidden; this.levels(); };
    document.addEventListener('visibilitychange', onVis);
    this.audio.ownMusic(true);
    return () => {
      this.offChange?.();
      document.removeEventListener('visibilitychange', onVis);
      this.audio.ownMusic(false);
      this.hush();
      this.setTrack(null);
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
    // Echo for twang / whistle tails
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.29;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(this.musicBus);
    this.kit = new Kit(ctx, delay);
    this.levels();
    return this.kit;
  }

  private levels(): void {
    if (!this.ctx || !this.master || !this.musicBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const silent = this.audio.muted() || (this.hidden && this.muteWhenHidden);
    this.master.gain.setTargetAtTime(silent ? 0 : 1, now, 0.05);
    const mv = this.audio.musicVolume();
    this.musicBus.gain.setTargetAtTime(MUSIC_GAIN * mv * mv * (this.paused ? 0.25 : 1), now, 0.1);
    this.sfxBus.gain.setTargetAtTime(SFX_GAIN * this.sfxVolume * this.sfxVolume, now, 0.05);
    this.voiceBus?.gain.setTargetAtTime(VOICE_GAIN * this.voiceVolume * this.voiceVolume * (this.paused ? 0 : 1), now, 0.05);
  }

  /** This device plays the show's music and jingles (TV, or the chosen phone) */
  setMusic(on: boolean): void {
    if (this.music === on) return;
    this.music = on;
    if (!on) this.hush();
    this.setTrack(on ? this.wantTrack : null, true);
  }

  effectsVolume(): number { return this.sfxVolume; }

  setEffectsVolume(v: number): void {
    this.sfxVolume = Math.min(1, Math.max(0, v));
    storeVolume(SFX_KEY, this.sfxVolume);
    this.levels();
  }

  voiceLevel(): number { return this.voiceVolume; }

  setVoiceLevel(v: number): void {
    this.voiceVolume = Math.min(1, Math.max(0, v));
    storeVolume(VOICE_KEY, this.voiceVolume);
    this.levels();
  }

  /** A moderator line (music device only): after the one that is talking, music ducked */
  say(url: string, delayMs = 0, text = ''): boolean {
    if (!this.music || !this.graph() || !this.ctx) return false;
    const ctx = this.ctx;
    const clip = fetch(url)
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(buf => ctx.decodeAudioData(buf))
      .catch(() => null);
    this.voiceQueue.push({ clip, at: Date.now() + Math.max(0, delayMs), text });
    if (!this.speaking && this.voiceQueue.length === 1) void this.nextLine();
    return true;
  }

  /** Who listens to what the moderator says right now (subtitles, the mouth); null = silent */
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

  /** Stop talking (game left / device no longer plays the show) */
  hush(): void {
    this.voiceQueue = [];
    try { this.speaking?.stop(); } catch { /* not started */ }
    this.speaking = null;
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
    this.duck.gain.setTargetAtTime(0.3, t - 0.02, 0.08);
    src.start(t);
    this.speaking = src;
    this.talk(item.text, Math.max(0, wait));
    src.onended = () => {
      if (this.speaking !== src) return;
      this.speaking = null;
      if (!this.voiceQueue.length) this.talk(null, 300);
      if (this.duck && this.ctx && !this.voiceQueue.length) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime + 0.2, 0.3);
      void this.nextLine();
    };
  }

  setPaused(on: boolean): void {
    if (this.paused === on) return;
    this.paused = on;
    this.levels();
  }

  /** Crossfade to a track (on the next bar of the running one), or fade out with null */
  setTrack(id: TrackId | null, force = false): void {
    if (!force && id === this.wantTrack) return;
    this.wantTrack = id;
    if (!this.music && id !== null) return;
    if (!this.graph()) return;
    const seq = ++this.switchSeq;
    if (id === null) return this.switchTo(null);
    void this.loadTrack(id).then(track => {
      // Still wanted? A missing track fades the old one out (silence, not an error)
      if (seq !== this.switchSeq || !this.music) return;
      this.switchTo(track);
      this.prefetch();
    });
  }

  private switchTo(track: LoadedTrack | null): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const current = this.tracks.find(p => p.stopAt === null);
    if ((current?.id ?? null) === (track?.id ?? null)) return;
    let at = now + 0.05;
    if (current) {
      const n = Math.ceil((now + 0.05 - current.start) / current.bar);
      at = Math.min(current.start + n * current.bar, now + current.bar);
      const end = at + FADE_S;
      current.stopAt = end;
      current.out.gain.cancelScheduledValues(now);
      current.out.gain.setValueAtTime(current.out.gain.value, now);
      current.out.gain.setValueAtTime(current.out.gain.value, at);
      current.out.gain.linearRampToValueAtTime(0.0001, end);
      for (const src of current.sources) src.stop(end + 0.05);
      setTimeout(() => {
        current.out.disconnect();
        this.tracks = this.tracks.filter(p => p !== current);
      }, (end - now) * 1000 + 300);
    }
    if (!track) return;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.setValueAtTime(0.0001, at);
    out.gain.linearRampToValueAtTime(1, at + (current ? FADE_S : 0.4));
    out.connect(this.musicBus);
    const layered = LAYERED[track.id];
    const on: Record<Layer, boolean> = { base: true, rhythm: !layered || this.layers.rhythm, urgency: layered && this.layers.urgency };
    const gains = Object.fromEntries(LAYERS.map(l => {
      const g = ctx.createGain();
      g.gain.value = on[l] ? 1 : 0;
      g.connect(out);
      return [l, g];
    })) as Record<Layer, GainNode>;
    // All stems start together and loop on the same length, so they stay in sync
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
    this.tracks.push({ id: track.id, layered, out, gains, sources, start: at, bar: track.bar, stopAt: null });
  }

  private getManifest(): Promise<Manifest | null> {
    this.manifest ??= fetch(MUSIC_URL + 'manifest.json')
      .then(r => (r.ok ? (r.json() as Promise<Manifest>) : null))
      .catch(() => null)
      .then(m => {
        if (!m) this.manifest = null; // try again on the next track change
        return m;
      });
    return this.manifest;
  }

  private fetchFile(url: string): Promise<ArrayBuffer | null> {
    let p = this.files.get(url);
    if (!p) {
      p = fetch(url)
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
        .then(buf => {
          if (!buf) this.files.delete(url);
          return buf;
        });
      this.files.set(url, p);
    }
    return p;
  }

  private stemUrl(stem: { file: string; v?: string }): string {
    return MUSIC_URL + encodeURIComponent(stem.file) + (stem.v ? `?v=${stem.v}` : '');
  }

  /** Fetch and decode a track's stems (null if anything is missing) */
  private loadTrack(id: TrackId): Promise<LoadedTrack | null> {
    let p = this.decoded.get(id);
    if (!p) {
      const ctx = this.ctx;
      p = (async (): Promise<LoadedTrack | null> => {
        const m = await this.getManifest();
        const info = m?.tracks[id];
        if (!ctx || !info) return null;
        const stems = await Promise.all(LAYERS.map(async layer => {
          const stem = info.stems[layer];
          if (!stem) return null;
          const raw = await this.fetchFile(this.stemUrl(stem));
          // decodeAudioData takes the buffer over: keep the cached copy intact
          const buffer = raw ? await ctx.decodeAudioData(raw.slice(0)).catch(() => null) : null;
          return buffer ? { layer, buffer, start: stem.start } : undefined;
        }));
        if (stems.includes(undefined) || !stems.some(Boolean)) return null;
        return { id, bar: info.loop / info.bars, loop: info.loop, stems: stems.filter((x): x is NonNullable<typeof x> => !!x) };
      })().catch(() => null);
      this.decoded.set(id, p);
      void p.then(t => { if (!t && this.decoded.get(id) === p) this.decoded.delete(id); });
      // Forget the decoded audio of tracks not heard lately (the compressed files stay cached)
      while (this.decoded.size > KEEP_DECODED) {
        const old = [...this.decoded.keys()].find(k => k !== id && !this.tracks.some(t => t.id === k));
        if (!old) break;
        this.decoded.delete(old);
      }
    } else {
      // Most recently used goes last
      this.decoded.delete(id);
      this.decoded.set(id, p);
    }
    return p;
  }

  /** Download the other tracks' files in the background (small; decoding waits until needed) */
  private prefetch(): void {
    void this.getManifest().then(m => {
      for (const t of Object.values(m?.tracks ?? {})) {
        for (const stem of Object.values(t?.stems ?? {})) if (stem) void this.fetchFile(this.stemUrl(stem));
      }
    });
  }

  /** rhythm: players type / vote; urgency: last 10 s of a timer */
  setLayers(rhythm: boolean, urgencyOn: boolean): void {
    this.layers = { rhythm, urgency: urgencyOn };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const p of this.tracks) {
      if (!p.layered || p.stopAt !== null) continue;
      p.gains.rhythm.gain.setTargetAtTime(rhythm ? 1 : 0, now, 0.5 / 3);
      p.gains.urgency.gain.setTargetAtTime(urgencyOn ? 1 : 0, now, (urgencyOn ? 0.25 : 0.1) / 3);
    }
  }

  /** A show jingle (music device only); ducks the music for its length */
  jingle(id: JingleId): void {
    if (!this.music) return;
    const kit = this.graph();
    if (!kit || !this.ctx || !this.sfxBus || !this.duck) return;
    const t = this.ctx.currentTime + 0.03;
    const len = playJingle(kit, id, t, this.sfxBus);
    this.duck.gain.cancelScheduledValues(t);
    const rest = this.speaking ? 0.3 : 1;
    this.duck.gain.setTargetAtTime(Math.min(0.5, rest), t, 0.03);
    this.duck.gain.setTargetAtTime(rest, t + len, 0.2);
  }

  /** Small sounds of this phone (submit, vote, ticks); every device */
  ui(id: UiSound): void {
    const kit = this.graph();
    if (!kit || !this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime + 0.01;
    const out = this.sfxBus;
    switch (id) {
      case 'submit':
        kit.woodblock(t, out, false, 0.08);
        kit.vibes(84, t + 0.05, out, 0.06, 0.4);
        break;
      case 'vote': {
        kit.pluck(79, t, out, 0.08, 0.08, 'sine');
        break;
      }
      case 'tick': kit.woodblock(t, out, false, 0.12); break;
      case 'tick_last': kit.woodblock(t, out, true, 0.16); break;
      case 'laugh': kit.whistle(72, t, 0.22, out, 0.06, 84); break;
    }
  }
}

function playJingle(k: Kit, id: JingleId, t: number, out: AudioNode): number {
  const d = 60 / 110 / 4; // 16th at 110 BPM
  const play = (notes: number[], shift: number, fn: (n: number, at: number, dur: number) => void, speed = 1) => {
    let at = 0;
    notes.forEach((n, i) => { fn(n + shift, t + at * d * speed, MOTIF_LEN[i] * d * speed * 0.9); at += MOTIF_LEN[i]; });
  };
  switch (id) {
    case 'title': {
      play(MOTIF, 0, (n, at, dur) => k.brass([n, n - 5, n + 12], at, dur, out, 0.16));
      play(MOTIF, 4, (n, at, dur) => k.brass([n, n - 5, n + 12], at + 12 * d, dur, out, 0.16));
      k.roll(t + 24 * d, 6 * d, out, 0.1);
      k.brass([53, 60, 65, 69, 72], t + 30 * d, 1.2, out, 0.2);
      k.kick(t + 30 * d, out, 0.6);
      k.cymbal(t + 30 * d, out, 0.1);
      return 30 * d + 1.2;
    }
    case 'round_intro': {
      k.roll(t, 0.6, out, 0.08);
      play(MOTIF, 0, (n, at, dur) => k.brass([n, n + 12], at + 0.65, dur, out, 0.13));
      k.cymbal(t + 0.65 + 8 * d, out, 0.06);
      return 0.65 + 10 * d + 0.4;
    }
    case 'all_in':
      play(MOTIF, 12, (n, at) => k.vibes(n, at, out, 0.09, 0.6), 0.6);
      return 0.9;
    case 'time_up':
      k.pluck(76, t, out, 0.1, 0.25, 'triangle');
      k.pluck(79, t + 0.12, out, 0.1, 0.5, 'triangle');
      k.brass([65, 69], t + 0.3, 0.35, out, 0.08);
      return 0.9;
    case 'reveal_whoosh':
      k.whoosh(t, out);
      k.cymbal(t, out, 0.05, true);
      return 0.5;
    case 'reveal_hit':
      k.brass([50, 57, 62, 65], t, 0.35, out, 0.12);
      k.kick(t, out, 0.4);
      return 0.6;
    case 'truth':
      play(MOTIF, 0, (n, at, dur) => k.brass([n, n + 4, n + 7, n + 12], at, dur, out, 0.16));
      k.cymbal(t + 8 * d, out, 0.08);
      return 1.5;
    case 'fooled':
      k.brass([58], t, 0.3, out, 0.12);
      k.brass([57], t + 0.32, 0.3, out, 0.12);
      k.brass([56], t + 0.64, 0.55, out, 0.12);
      return 1.2;
    case 'herd_win':
      k.tuba(41, t, 0.25, out, 0.3);
      k.tuba(46, t + 0.28, 0.6, out, 0.3);
      k.cowbell(t + 0.3, out, 0.09);
      k.cowbell(t + 0.6, out, 0.09);
      return 1.2;
    case 'herd_alone':
      k.whistle(72, t, 0.35, out, 0.07);
      k.whistle(74, t + 0.4, 0.4, out, 0.07, 79);
      return 0.8;
    case 'duel_win':
      play(MOTIF_MINOR, 12, (n, at, dur) => k.twang(n, at, dur, out, 0.14));
      return 1;
    case 'jackpot':
      play(MOTIF, 0, (n, at, dur) => k.brass([n, n + 4, n + 7, n + 12], at, dur, out, 0.17));
      k.cymbal(t + 8 * d, out, 0.1);
      // Synth applause: noise flutter
      for (let x = 0; x < 1.4; x += 0.035) k.clap(t + 0.5 + x + Math.random() * 0.02, out, 0.03 * (1 - x / 1.6));
      return 2;
    case 'crown':
      k.roll(t, 0.8, out, 0.1);
      play(MOTIF, 0, (n, at, dur) => k.brass([n, n + 12], at + 0.85, dur, out, 0.15));
      k.cymbal(t + 0.85 + 8 * d, out, 0.08);
      return 2;
    case 'count':
      for (let i = 0; i < 12; i++) k.vibes(72 + i, t + i * 0.09, out, 0.035, 0.18);
      return 1.1;
    case 'overtake':
      k.whoosh(t, out);
      k.vibes(77, t + 0.25, out, 0.06, 0.3);
      k.vibes(84, t + 0.4, out, 0.06, 0.5);
      return 0.7;
    case 'lead':
      play(MOTIF, 12, (n, at) => k.vibes(n, at, out, 0.08, 0.6), 0.7);
      k.cymbal(t + 0.55, out, 0.04);
      return 1;
    case 'vs':
      k.kick(t, out, 0.35);
      k.cymbal(t, out, 0.04, true);
      return 0.3;
    case 'winner':
      k.roll(t, 1, out, 0.12);
      play(MOTIF, 0, (n, at, dur) => k.brass([n, n - 5, n + 12], at + 1.05, dur, out, 0.18));
      play(MOTIF, 4, (n, at, dur) => k.brass([n, n - 5, n + 12], at + 1.05 + 12 * d, dur, out, 0.18));
      k.brass([53, 60, 65, 69, 72], t + 1.05 + 24 * d, 1.4, out, 0.2);
      k.cymbal(t + 1.05 + 24 * d, out, 0.12);
      return 3;
  }
}
