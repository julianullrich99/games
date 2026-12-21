import type { GameAudio } from '@games/shared';

/*
 * Spruchreif's sound: a retro TV-show funk band, generated with WebAudio (no audio files).
 * Everything is built on the show motif C–F–A–G (short, short, LONG, short).
 *
 *   musicBus ─┬─ track (base | rhythm | urgency layer gains) ─┐
 *             └─ echo (twang / whistle tails)                  ├─ master → destination
 *   sfxBus ──────────────────────────────────────────────────┘
 *
 * Round tracks loop with three layers: base always, rhythm while players type / vote,
 * urgency for the last 10 seconds. Track changes crossfade (1.5 s) on the next bar. Jingles
 * duck the music by 6 dB; a paused game drops it by 12 dB. The moderator's voice (clips from
 * the server) plays one line after another and pushes the music further down while it talks.
 * Real recordings can replace this later: same track / jingle ids.
 */

export type TrackId = 'herd' | 'duel' | 'bluff' | 'finale' | 'reveal' | 'results';
export type JingleId =
  | 'title' | 'round_intro' | 'all_in' | 'time_up' | 'reveal_whoosh' | 'reveal_hit' | 'truth' | 'fooled'
  | 'herd_win' | 'herd_alone' | 'duel_win' | 'jackpot' | 'crown' | 'winner';
export type UiSound = 'submit' | 'vote' | 'tick' | 'tick_last' | 'laugh';

const SFX_KEY = 'spruchreif_sfx_volume';
const VOICE_KEY = 'spruchreif_voice_volume';
const VOICE_GAIN = 1;
/** A line that waited longer than this for the one before it is old news */
const VOICE_STALE_MS = 6000;
const MUSIC_GAIN = 0.32;
const SFX_GAIN = 0.55;
const LOOKAHEAD_S = 0.25;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// The motif: notes and lengths in 16ths
const MOTIF = [60, 65, 69, 67];
const MOTIF_MINOR = [57, 62, 65, 64];
const MOTIF_LEN = [2, 2, 4, 2];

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

// ── Tracks ──────────────────────────────────────────────────────────────────

interface Step {
  /** 16th within the bar (0–15) */
  pos: number;
  bar: number;
  t: number;
  /** Length of a 16th in s */
  d: number;
  k: Kit;
  base: AudioNode;
  rhythm: AudioNode;
  urgency: AudioNode;
}

interface TrackDef {
  bpm: number;
  swing?: number;
  /** Has rhythm / urgency layers (round tracks) */
  layers: boolean;
  play(s: Step): void;
}

/** Plays a motif (transposed, in an instrument) starting at s.t */
function motif(s: Step, notes: number[], shift: number, play: (n: number, t: number, dur: number) => void): void {
  let at = 0;
  notes.forEach((n, i) => {
    play(n + shift, s.t + at * s.d, MOTIF_LEN[i] * s.d * 0.9);
    at += MOTIF_LEN[i];
  });
}

function urgency(s: Step, root: number): void {
  s.k.hat(s.t, s.urgency, s.pos % 2 ? 0.035 : 0.05);
  if (s.pos === 6 || s.pos === 14) s.k.brass([root + 12, root + 16, root + 19], s.t, s.d * 1.5, s.urgency, 0.08);
  if (s.pos === 0) s.k.riser(root + 12, s.t, s.d * 16, s.urgency);
}

const F = 53; // F3
const D = 50; // D3

const TRACKS: Record<TrackId, TrackDef> = {
  // Herdentrieb: country-funk hoedown, whistled motif, tuba boom-chick, cowbell gag
  herd: {
    bpm: 112,
    layers: true,
    play(s) {
      const roots = [F, F, F + 5, F, F + 7, F + 5, F, F + 7];
      const r = roots[s.bar % 8];
      const third = 4;
      if (s.pos % 8 === 0) s.k.tuba(r - 12, s.t, s.d * 3, s.base);
      if (s.pos % 8 === 4) s.k.tuba(r - 5, s.t, s.d * 3, s.base);
      if (s.pos % 4 === 2) s.k.pluck(r + 12, s.t, s.base, 0.035, 0.1);
      if (s.pos % 4 === 2) s.k.pluck(r + 12 + third, s.t, s.base, 0.03, 0.1);
      // Banjo roll
      const roll = [0, 7, 12, 16, 12, 7];
      s.k.pluck(r + 12 + roll[(s.bar * 16 + s.pos) % roll.length], s.t, s.base, 0.018, 0.08);
      if (s.bar % 8 === 0 && s.pos === 0) motif(s, MOTIF, 12, (n, t, dur) => s.k.whistle(n, t, dur, s.base));
      if (s.bar % 8 === 4 && s.pos === 0) motif(s, [69, 67, 65, 60], 12, (n, t, dur) => s.k.whistle(n, t, dur, s.base, 0.05));
      // rhythm
      if (s.pos === 0 || s.pos === 8) s.k.kick(s.t, s.rhythm, 0.45);
      if (s.pos === 4 || s.pos === 12) s.k.snare(s.t, s.rhythm, 0.16);
      s.k.shaker(s.t, s.rhythm, s.pos % 2 ? 0.015 : 0.025);
      if (s.bar % 8 === 7 && (s.pos === 10 || s.pos === 12)) s.k.cowbell(s.t, s.rhythm);
      if (s.pos === 12) s.k.clap(s.t, s.rhythm, 0.07);
      urgency(s, r);
    },
  },
  // Duell: spaghetti-western funk, twang guitar motif, distant whistle
  duel: {
    bpm: 96,
    layers: true,
    play(s) {
      const roots = [D, D, D - 2, D - 5, D, D, D - 2, D - 5];
      const r = roots[s.bar % 8];
      if (s.pos === 0 || s.pos === 6) s.k.bass(r - 12, s.t, s.d * 3, s.base, 0.26);
      if (s.pos === 8) s.k.bass(r - 5, s.t, s.d * 2, s.base, 0.22);
      if (s.pos === 14) s.k.bass(r, s.t, s.d * 2, s.base, 0.2);
      if (s.pos === 0 && s.bar % 2 === 0) s.k.pad([r + 12, r + 15, r + 19], s.t, s.d * 32, s.base, 0.03);
      if (s.bar % 4 === 0 && s.pos === 0) motif(s, MOTIF_MINOR, 0, (n, t, dur) => s.k.twang(n, t, dur, s.base));
      if (s.bar % 8 === 6 && s.pos === 0) s.k.whistle(81, s.t, s.d * 10, s.base, 0.05, 76);
      // rhythm
      if (s.pos === 0 || s.pos === 10) s.k.kick(s.t, s.rhythm, 0.45);
      if (s.pos === 4 || s.pos === 12) s.k.rim(s.t, s.rhythm);
      if (s.pos % 2 === 0) s.k.hat(s.t, s.rhythm, 0.03);
      if (s.pos === 12 && s.bar % 2 === 1) s.k.snare(s.t, s.rhythm, 0.12);
      urgency(s, r);
    },
  },
  // Bluff: sneaky spy jazz with swing, walking bass, muted trumpet motif
  bluff: {
    bpm: 88,
    swing: 0.62,
    layers: true,
    play(s) {
      const chords = [[D, 53, 57, 60], [D + 5, 58, 62, 65], [D + 7, 61, 64, 67], [D, 53, 57, 60]];
      const c = chords[s.bar % 4];
      const walk = [c[0], c[0] + 3, c[0] + 7, c[0] + 10 - 12 + 12];
      if (s.pos % 4 === 0) s.k.bass(walk[s.pos / 4] - 12, s.t, s.d * 3.5, s.base, 0.2);
      if (s.pos === 6 || (s.pos === 14 && s.bar % 2)) s.k.pluck(c[1 + (s.bar % 3)] + 12, s.t, s.base, 0.035, 0.12, 'triangle');
      if (s.bar % 8 === 0 && s.pos === 0) motif(s, MOTIF_MINOR, 12, (n, t, dur) => s.k.mutedTrumpet(n, t, dur, s.base));
      if (s.bar % 8 === 4 && s.pos === 0) motif(s, [65, 64, 62, 57], 12, (n, t, dur) => s.k.mutedTrumpet(n, t, dur, s.base, 0.07));
      if (s.bar % 4 === 3 && s.pos === 10) s.k.vibes(c[3] + 12, s.t, s.base, 0.05);
      // rhythm
      if (s.pos === 4 || s.pos === 12) s.k.snap(s.t, s.rhythm);
      if (s.pos % 4 === 0 || s.pos % 8 === 6) s.k.ride(s.t, s.rhythm, 0.025);
      if (s.pos === 0) s.k.kick(s.t, s.rhythm, 0.25);
      if (s.pos === 4 || s.pos === 12) s.k.brush(s.t, s.rhythm);
      urgency(s, c[0]);
    },
  },
  // Finale: big-band show funk, brass tutti motif, four on the floor
  finale: {
    bpm: 124,
    layers: true,
    play(s) {
      const roots = [F, D, F + 5 - 12, F + 7 - 12];
      const r = roots[s.bar % 4];
      if (s.pos % 2 === 0) s.k.bass((s.pos % 4 === 0 ? r : r + 12) - 12, s.t, s.d * 1.6, s.base, 0.22, s.pos % 8 === 4);
      if (s.pos === 0 || s.pos === 10) s.k.ep([r + 12, r + 16, r + 19, r + 23], s.t, s.d * 3, s.base, 0.07);
      if (s.bar % 4 === 0 && s.pos === 0) {
        motif(s, MOTIF, 0, (n, t, dur) => s.k.brass([n, n - 5, n + 12], t, dur, s.base, 0.11));
      }
      if (s.bar % 4 === 2 && (s.pos === 12 || s.pos === 14)) s.k.brass([r + 12, r + 16, r + 19], s.t, s.d * 1.2, s.base, 0.07);
      // rhythm
      if (s.pos % 4 === 0) s.k.kick(s.t, s.rhythm, 0.5);
      if (s.pos === 4 || s.pos === 12) { s.k.snare(s.t, s.rhythm, 0.18); s.k.clap(s.t, s.rhythm, 0.06); }
      if (s.pos % 4 === 2) s.k.hat(s.t, s.rhythm, 0.05, true);
      urgency(s, r);
    },
  },
  // Under reveals: low drone, soft pulse, a glockenspiel note now and then
  reveal: {
    bpm: 90,
    layers: false,
    play(s) {
      if (s.pos === 0 && s.bar % 4 === 0) s.k.pad([D - 12, D - 5], s.t, s.d * 64, s.base, 0.06);
      if (s.pos % 4 === 0) s.k.kick(s.t, s.base, 0.14);
      const pent = [62, 65, 67, 69, 72, 74];
      if (s.pos % 4 === 2 && Math.random() < 0.18) s.k.glock(pent[Math.floor(Math.random() * pent.length)] + 12, s.t, s.base, 0.035);
    },
  },
  // Final standings: relaxed lounge funk (after the winner fanfare)
  results: {
    bpm: 116,
    layers: false,
    play(s) {
      const chords = [[F, 57, 60, 64], [D, 53, 57, 60], [D + 5, 58, 62, 65], [F + 7 - 12, 52, 55, 58]];
      const c = chords[s.bar % 4];
      if (s.pos === 0 || s.pos === 7) s.k.ep(c.slice(1).map(n => n + 12), s.t, s.d * 4, s.base, 0.07);
      if (s.pos === 0 || s.pos === 6 || s.pos === 10) s.k.bass(c[0] - 12, s.t, s.d * 2.5, s.base, 0.2);
      if (s.pos % 4 === 2) s.k.brush(s.t, s.base, 0.03);
      if (s.pos === 4 || s.pos === 12) s.k.snap(s.t, s.base, 0.06);
      if (s.bar % 8 === 0 && s.pos === 0) motif(s, MOTIF, 12, (n, t) => s.k.vibes(n, t, s.base, 0.05));
    },
  },
};

// ── Engine ──────────────────────────────────────────────────────────────────

interface Playing {
  id: TrackId;
  def: TrackDef;
  out: GainNode;
  base: GainNode;
  rhythm: GainNode;
  urgency: GainNode;
  start: number;
  next16: number;
  step: number;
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
  private timer: ReturnType<typeof setInterval> | null = null;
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
      setTimeout(() => this.stopScheduler(), 2000);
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
    const kit = this.graph();
    if (!kit || !this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const current = this.tracks.find(p => p.stopAt === null);
    if (current?.id === id) return;
    let at = now + 0.05;
    if (current) {
      const bar = (60 / current.def.bpm) * 4;
      const n = Math.ceil((now + 0.05 - current.start) / bar);
      at = Math.min(current.start + n * bar, now + bar);
      current.stopAt = at + 1.5;
      current.out.gain.setValueAtTime(current.out.gain.value, at);
      current.out.gain.linearRampToValueAtTime(0.0001, at + 1.5);
    }
    if (id) {
      const out = this.ctx.createGain();
      out.gain.setValueAtTime(0.0001, now);
      out.gain.setValueAtTime(0.0001, at);
      out.gain.linearRampToValueAtTime(1, at + (current ? 1.5 : 0.4));
      out.connect(this.musicBus);
      const layer = (on: boolean) => {
        const g = this.ctx!.createGain();
        g.gain.value = on ? 1 : 0;
        g.connect(out);
        return g;
      };
      const def = TRACKS[id];
      this.tracks.push({
        id, def, out,
        base: layer(true),
        rhythm: layer(!def.layers || this.layers.rhythm),
        urgency: layer(def.layers && this.layers.urgency),
        start: at, next16: at, step: 0, stopAt: null,
      });
    }
    if (!this.timer) this.timer = setInterval(() => this.schedule(), 60);
  }

  /** rhythm: players type / vote; urgency: last 10 s of a timer */
  setLayers(rhythm: boolean, urgencyOn: boolean): void {
    this.layers = { rhythm, urgency: urgencyOn };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const p of this.tracks) {
      if (!p.def.layers || p.stopAt !== null) continue;
      p.rhythm.gain.setTargetAtTime(rhythm ? 1 : 0, now, 0.5 / 3);
      p.urgency.gain.setTargetAtTime(urgencyOn ? 1 : 0, now, (urgencyOn ? 0.25 : 0.1) / 3);
    }
  }

  private schedule(): void {
    if (!this.ctx || !this.kit) return;
    const now = this.ctx.currentTime;
    for (const p of this.tracks) {
      const d = 60 / p.def.bpm / 4;
      while (p.next16 < now + LOOKAHEAD_S && (p.stopAt === null || p.next16 < p.stopAt)) {
        const pos = p.step % 16;
        // Swing: the off-beat eighths come late
        const swing = p.def.swing && pos % 4 === 2 ? (p.def.swing - 0.5) * 2 * d : 0;
        if (p.next16 >= now - 0.02) {
          p.def.play({ pos, bar: Math.floor(p.step / 16), t: p.next16 + swing, d, k: this.kit, base: p.base, rhythm: p.rhythm, urgency: p.urgency });
        }
        p.step += 1;
        p.next16 = p.start + p.step * d;
      }
    }
    // Drop faded tracks
    this.tracks = this.tracks.filter(p => {
      if (p.stopAt !== null && now > p.stopAt + 0.5) { p.out.disconnect(); return false; }
      return true;
    });
    if (this.tracks.length === 0) this.stopScheduler();
  }

  private stopScheduler(): void {
    if (this.timer && this.tracks.length === 0) { clearInterval(this.timer); this.timer = null; }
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
    case 'winner':
      k.roll(t, 1, out, 0.12);
      play(MOTIF, 0, (n, at, dur) => k.brass([n, n - 5, n + 12], at + 1.05, dur, out, 0.18));
      play(MOTIF, 4, (n, at, dur) => k.brass([n, n - 5, n + 12], at + 1.05 + 12 * d, dur, out, 0.18));
      k.brass([53, 60, 65, 69, 72], t + 1.05 + 24 * d, 1.4, out, 0.2);
      k.cymbal(t + 1.05 + 24 * d, out, 0.12);
      return 3;
  }
}
