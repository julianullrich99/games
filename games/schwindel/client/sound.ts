import type { GameAudio } from '@games/shared';

/*
 * Schwindel's sound: a smoky jazz trio as rendered loops (games/schwindel/music, made by
 * scripts/music), Ronny's voice clips, and effects synthesized with WebAudio. The mood decides
 * which loop and stems play. While players talk aloud in the room it is nearly silent.
 *
 *   level ─ musicBus ─ duck ─┐
 *   sfxBus ──────────────────┼─ master → destination
 *   voiceBus ────────────────┘
 *
 * The music ducks under Ronny and under big effects.
 */

export type Mood = 'lounge' | 'calm' | 'sneak' | 'low' | 'tension' | 'hold' | 'swing';
export type Sfx =
  | 'wipe' | 'title' | 'case' | 'step' | 'spot' | 'clock' | 'gong' | 'drumroll' | 'hit' | 'stamp' | 'bigStamp' | 'caught'
  | 'escaped' | 'card' | 'wrong' | 'right' | 'flip' | 'points' | 'place' | 'champion' | 'done' | 'typewriter';
export type UiSound = 'tap' | 'send' | 'turn' | 'tick' | 'tickLast' | 'peek';

const VOICE_KEY = 'schwindel_voice_volume';
/** A line that waited longer than this for the one before it is old news */
const VOICE_STALE_MS = 6000;
const MUSIC_GAIN = 0.5;
const SFX_GAIN = 0.6;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

class Band {
  private noiseBuf: AudioBuffer;
  constructor(readonly ctx: AudioContext, readonly room: AudioNode) {
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, len);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  env(t: number, peak: number, attack: number, decay: number, dest: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }
  osc(type: OscillatorType, freq: number, t: number, stop: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(stop + 0.05);
    return o;
  }
  noise(t: number, dur: number, dest: AudioNode): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.connect(dest);
    s.start(t, Math.random() * 0.8);
    s.stop(t + dur + 0.05);
  }
  filter(type: BiquadFilterType, freq: number, dest: AudioNode, q = 1): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(dest);
    return f;
  }
  vibrato(o: OscillatorNode, t: number, dur: number, cents: number, rate = 5.2): void {
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    lfo.frequency.value = rate;
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(cents, t + Math.min(0.4, dur));
    lfo.connect(depth).connect(o.detune);
    lfo.start(t);
    lfo.stop(t + dur + 0.2);
  }

  vibes(n: number, t: number, dest: AudioNode, vel = 0.08, decay = 2): void {
    const g = this.env(t, vel, 0.004, decay, dest);
    g.connect(this.room);
    this.osc('sine', hz(n), t, t + decay, g);
    this.osc('sine', hz(n) * 4, t, t + 0.5, this.env(t, vel * 0.18, 0.002, 0.4, dest));
  }
  /** Harmon-muted trumpet */
  trumpet(n: number, t: number, dur: number, dest: AudioNode, vel = 0.1, slide = 0): void {
    const f = this.filter('bandpass', 1500, dest, 2.2);
    f.connect(this.room);
    const g = this.env(t, vel, 0.05, dur, f);
    const o = this.osc('sawtooth', hz(n + slide), t, t + dur, g);
    if (slide) o.frequency.exponentialRampToValueAtTime(hz(n), t + 0.12);
    this.vibrato(o, t, dur, 14);
  }
  brass(notes: number[], t: number, dur: number, dest: AudioNode, vel = 0.16): void {
    for (const n of notes) {
      const f = this.filter('lowpass', 800, dest, 1.5);
      f.frequency.setValueAtTime(700, t);
      f.frequency.linearRampToValueAtTime(3400, t + 0.06);
      f.frequency.exponentialRampToValueAtTime(900, t + dur);
      const g = this.env(t, vel / notes.length ** 0.5, 0.02, dur, f);
      g.connect(this.room);
      this.osc('sawtooth', hz(n), t, t + dur, g, -8);
      this.osc('sawtooth', hz(n), t, t + dur, g, 8);
    }
  }
  kick(t: number, dest: AudioNode, vel = 0.5, low = 42): void {
    const o = this.osc('sine', 130, t, t + 0.4, this.env(t, vel, 0.002, 0.32, dest));
    o.frequency.exponentialRampToValueAtTime(low, t + 0.12);
  }
  snare(t: number, dest: AudioNode, vel = 0.16): void {
    this.noise(t, 0.16, this.env(t, vel, 0.001, 0.13, this.filter('bandpass', 2000, dest, 0.7)));
    this.osc('triangle', 190, t, t + 0.1, this.env(t, vel * 0.5, 0.001, 0.07, dest));
  }
  roll(t: number, dur: number, dest: AudioNode, vel = 0.12): void {
    for (let x = 0; x < dur; x += 0.042) this.snare(t + x, dest, vel * (0.25 + (0.75 * x) / dur));
  }
  cymbal(t: number, dest: AudioNode, vel = 0.12, dur = 1.8): void {
    const g = this.env(t, vel, 0.002, dur, this.filter('highpass', 4500, dest));
    g.connect(this.room);
    this.noise(t, dur, g);
  }
  tick(t: number, dest: AudioNode, high: boolean, vel = 0.08): void {
    this.osc('sine', high ? 2100 : 1500, t, t + 0.05, this.env(t, vel, 0.001, 0.035, dest));
  }
  /** The stamp: a dull blow, a wooden table, paper */
  thud(t: number, dest: AudioNode, vel = 0.8): void {
    this.kick(t, dest, vel, 36);
    this.noise(t, 0.09, this.env(t, vel * 0.5, 0.001, 0.08, this.filter('lowpass', 900, dest)));
    this.osc('triangle', 210, t, t + 0.12, this.env(t, vel * 0.25, 0.001, 0.09, dest));
  }
  whoosh(t: number, dest: AudioNode, vel = 0.12, dur = 0.5): void {
    const f = this.filter('bandpass', 400, dest, 1.2);
    f.frequency.setValueAtTime(350, t);
    f.frequency.exponentialRampToValueAtTime(3800, t + dur * 0.7);
    this.noise(t, dur, this.env(t, vel, dur * 0.55, dur * 0.4, f));
  }
  gong(t: number, dest: AudioNode, vel = 0.2): void {
    for (const [m, v] of [[1, 1], [1.48, 0.6], [2.12, 0.5], [2.9, 0.3]]) this.osc('sine', 220 * m, t, t + 2.4, this.env(t, vel * v, 0.004, 2.2 / m, dest));
    this.noise(t, 0.05, this.env(t, vel * 0.5, 0.001, 0.05, this.filter('bandpass', 1800, dest)));
  }
  key(t: number, dest: AudioNode, vel = 0.12): void {
    this.noise(t, 0.03, this.env(t, vel, 0.001, 0.025, this.filter('bandpass', 2600, dest, 1.5)));
    this.osc('square', 240, t, t + 0.03, this.env(t, vel * 0.3, 0.001, 0.02, dest));
  }
  bell(t: number, dest: AudioNode, vel = 0.12, n = 84): void {
    const g = this.env(t, vel, 0.002, 1.1, dest);
    g.connect(this.room);
    this.osc('sine', hz(n), t, t + 1.2, g);
    this.osc('sine', hz(n) * 2.76, t, t + 0.6, this.env(t, vel * 0.35, 0.001, 0.5, dest));
  }
}

// ── The music: rendered loops ───────────────────────────────────────────────
// Composed in Strudel, rendered by scripts/music (--game schwindel); only the audio ships. Stems
// of a track play in sync; which of them are heard depends on the moment.

const MUSIC_URL = '/api/games/schwindel/music/';
type TrackId = 'lounge' | 'sneak' | 'tension' | 'reveal' | 'finale';
type Layer = 'base' | 'rhythm' | 'urgency';
const LAYERS: Layer[] = ['base', 'rhythm', 'urgency'];
const FADE_S = 0.6;
/** Decoded audio is big: keep only a few tracks of it */
const KEEP_DECODED = 3;

/** `level`: while players speak aloud the music is a mere hint of a bass far away */
const MOODS: Record<Mood, { track: TrackId; rhythm: boolean; level: number }> = {
  lounge: { track: 'lounge', rhythm: true, level: 1 },
  calm: { track: 'lounge', rhythm: false, level: 0.8 },
  sneak: { track: 'sneak', rhythm: true, level: 0.9 },
  low: { track: 'sneak', rhythm: false, level: 0.1 },
  tension: { track: 'tension', rhythm: true, level: 1 },
  hold: { track: 'reveal', rhythm: true, level: 1 },
  swing: { track: 'finale', rhythm: true, level: 1 },
};

interface Manifest { tracks: Partial<Record<TrackId, { bars: number; loop: number; stems: Partial<Record<Layer, { file: string; start: number; v?: string }>> }>> }
interface Loaded { id: TrackId; bar: number; loop: number; stems: Array<{ layer: Layer; buffer: AudioBuffer; start: number }> }
interface Playing { id: TrackId; out: GainNode; gains: Record<Layer, GainNode>; sources: AudioBufferSourceNode[]; start: number; bar: number }

function readVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOICE_KEY) ?? 1);
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
  } catch { return 1; }
}

export class NoirSound {
  private ctx: AudioContext | null = null;
  private band: Band | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private duck!: GainNode;
  private sfxBus!: GainNode;
  private voiceBus!: GainNode;
  /** How loud the moment wants the music (nearly silent while players speak) */
  private levelBus!: GainNode;
  private playing: Playing | null = null;
  private manifest: Promise<Manifest | null> | null = null;
  private files = new Map<string, Promise<ArrayBuffer | null>>();
  private decoded = new Map<TrackId, Promise<Loaded | null>>();
  private switchSeq = 0;
  private urgent = false;
  private wanted: Mood | null = null;
  private plays = false;
  private paused = false;
  private hidden = false;
  private phone = false;
  private voiceVolume = readVolume();
  private queue: Array<{ clip: Promise<AudioBuffer | null>; at: number; text: string }> = [];
  private speaking: AudioBufferSourceNode | null = null;
  private talkListeners = new Set<(text: string | null) => void>();
  private talkTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private audio: GameAudio) {}

  attach(phone: boolean): () => void {
    this.phone = phone;
    const off = this.audio.onChange(() => this.levels());
    const vis = () => { this.hidden = document.hidden; this.levels(); };
    document.addEventListener('visibilitychange', vis);
    this.audio.ownMusic(true);
    return () => {
      off();
      document.removeEventListener('visibilitychange', vis);
      this.hush();
      this.switchSeq += 1;
      this.fadeOut();
      this.wanted = null;
      this.audio.ownMusic(false);
    };
  }

  private graph(): Band | null {
    if (this.band) return this.band;
    const ctx = this.audio.context();
    if (!ctx) return null;
    this.ctx = ctx;
    const gain = (to: AudioNode) => { const g = ctx.createGain(); g.connect(to); return g; };
    this.master = gain(ctx.destination);
    this.duck = gain(this.master);
    this.musicBus = gain(this.duck);
    this.levelBus = gain(this.musicBus);
    this.sfxBus = gain(this.master);
    this.voiceBus = gain(this.master);
    // A dark back alley: short feedback echo
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.23;
    const fb = ctx.createGain();
    fb.gain.value = 0.36;
    const dark = ctx.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 2200;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    delay.connect(dark).connect(fb).connect(delay);
    dark.connect(wet).connect(this.duck);
    this.band = new Band(ctx, delay);
    this.levels();
    return this.band;
  }

  private levels(): void {
    if (!this.ctx || !this.band) return;
    const now = this.ctx.currentTime;
    const silent = this.audio.muted() || (this.hidden && this.phone);
    const mv = this.audio.musicVolume();
    this.master.gain.setTargetAtTime(silent ? 0 : 1, now, 0.05);
    this.musicBus.gain.setTargetAtTime(MUSIC_GAIN * mv * mv * (this.paused ? 0.2 : 1), now, 0.15);
    this.sfxBus.gain.setTargetAtTime(SFX_GAIN, now, 0.05);
    this.voiceBus.gain.setTargetAtTime(this.voiceVolume ** 2, now, 0.05);
  }

  /** This device plays the show (the TV, or the chosen phone) */
  setPlays(on: boolean): void {
    if (this.plays === on) return;
    this.plays = on;
    if (on) this.update();
    else { this.hush(); this.switchSeq += 1; this.fadeOut(); }
  }
  setPaused(on: boolean): void {
    this.paused = on;
    this.levels();
  }
  voiceLevel(): number { return this.voiceVolume; }
  setVoiceLevel(v: number): void {
    this.voiceVolume = Math.min(1, Math.max(0, v));
    try { localStorage.setItem(VOICE_KEY, String(this.voiceVolume)); } catch { /* storage blocked */ }
    this.levels();
  }

  // ── Music ─────────────────────────────────────────────────────────────────

  setMood(mood: Mood): void {
    this.wanted = mood;
    this.update();
  }
  /** The last seconds of a clock: ticking joins in */
  setUrgent(on: boolean): void {
    if (this.urgent === on) return;
    this.urgent = on;
    this.update();
  }

  private update(): void {
    if (!this.plays || !this.wanted) return;
    const want = MOODS[this.wanted];
    if (!this.graph() || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.levelBus.gain.setTargetAtTime(want.level, now, want.level < 0.3 ? 0.35 : 0.2);
    if (this.playing?.id === want.track) {
      this.playing.gains.rhythm.gain.setTargetAtTime(want.rhythm ? 1 : 0, now, 0.2);
      this.playing.gains.urgency.gain.setTargetAtTime(this.urgent ? 1 : 0, now, 0.08);
      return;
    }
    const seq = ++this.switchSeq;
    void this.load(want.track).then(track => {
      if (seq !== this.switchSeq || !this.plays) return;
      this.switchTo(track);
      this.prefetch();
    });
  }

  private fadeOut(at?: number): void {
    const p = this.playing;
    this.playing = null;
    if (!p || !this.ctx) return;
    const from = at ?? this.ctx.currentTime;
    p.out.gain.setValueAtTime(p.out.gain.value, from);
    p.out.gain.linearRampToValueAtTime(0.0001, from + FADE_S);
    for (const src of p.sources) src.stop(from + FADE_S + 0.05);
    setTimeout(() => p.out.disconnect(), (from - this.ctx.currentTime + FADE_S) * 1000 + 400);
  }

  /** On the next beat of the running track; a missing one just fades to silence */
  private switchTo(track: Loaded | null): void {
    if (!this.ctx || !this.wanted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    let at = now + 0.05;
    if (this.playing) {
      const beat = this.playing.bar / 4;
      at = this.playing.start + Math.ceil((at - this.playing.start) / beat) * beat;
    }
    this.fadeOut(at);
    if (!track) return;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.setValueAtTime(0.0001, at);
    out.gain.linearRampToValueAtTime(1, at + FADE_S * 0.6);
    out.connect(this.levelBus);
    const on: Record<Layer, boolean> = { base: true, rhythm: MOODS[this.wanted].rhythm, urgency: this.urgent };
    const gains = Object.fromEntries(LAYERS.map(l => {
      const g = ctx.createGain();
      g.gain.value = on[l] ? 1 : 0;
      g.connect(out);
      return [l, g];
    })) as Record<Layer, GainNode>;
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
      .then(m => { if (!m) this.manifest = null; return m; });
    return this.manifest;
  }

  private file(stem: { file: string; v?: string }): Promise<ArrayBuffer | null> {
    const url = `${MUSIC_URL}${encodeURIComponent(stem.file)}${stem.v ? `?v=${stem.v}` : ''}`;
    let p = this.files.get(url);
    if (!p) {
      p = fetch(url).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null).then(buf => { if (!buf) this.files.delete(url); return buf; });
      this.files.set(url, p);
    }
    return p;
  }

  private load(id: TrackId): Promise<Loaded | null> {
    const have = this.decoded.get(id);
    if (have) {
      // Most recently used goes last
      this.decoded.delete(id);
      this.decoded.set(id, have);
      return have;
    }
    const ctx = this.ctx;
    const p = (async (): Promise<Loaded | null> => {
      const info = (await this.getManifest())?.tracks[id];
      if (!ctx || !info) return null;
      const stems: Loaded['stems'] = [];
      for (const layer of LAYERS) {
        const stem = info.stems[layer];
        if (!stem) continue;
        const raw = await this.file(stem);
        if (!raw) return null;
        // decodeAudioData takes the buffer over: keep the cached copy intact
        stems.push({ layer, buffer: await ctx.decodeAudioData(raw.slice(0)), start: stem.start });
      }
      return { id, bar: info.loop / info.bars, loop: info.loop, stems };
    })().catch(() => null);
    this.decoded.set(id, p);
    void p.then(t => { if (!t && this.decoded.get(id) === p) this.decoded.delete(id); });
    for (const old of [...this.decoded.keys()]) {
      if (this.decoded.size <= KEEP_DECODED) break;
      if (old !== id && old !== this.playing?.id) this.decoded.delete(old);
    }
    return p;
  }

  /** The other tracks' files (small), so a change of mood never waits for the network */
  private prefetch(): void {
    void this.getManifest().then(m => {
      for (const t of Object.values(m?.tracks ?? {})) for (const stem of Object.values(t?.stems ?? {})) if (stem) void this.file(stem);
    });
  }

  // ── Effects ───────────────────────────────────────────────────────────────

  private dip(t: number, len: number): void {
    const rest = this.speaking ? 0.28 : 1;
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(Math.min(0.35, rest), t, 0.03);
    this.duck.gain.setTargetAtTime(rest, t + len, 0.25);
  }

  /** Show effects: only where the show plays */
  sfx(id: Sfx, delayMs = 0): void {
    if (!this.plays) return;
    const b = this.graph();
    if (!b || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.02 + delayMs / 1000;
    const o = this.sfxBus;
    switch (id) {
      case 'wipe': b.whoosh(t, o, 0.1, 0.45); for (let i = 0; i < 6; i++) b.key(t + i * 0.045, o, 0.05); break;
      case 'title':
        this.dip(t, 2);
        b.thud(t, o, 0.7);
        b.brass([50, 57, 62, 65], t, 0.9, o, 0.26);
        b.brass([49, 55, 61, 64, 67], t + 0.55, 1.9, o, 0.3);
        b.cymbal(t + 0.55, o, 0.12, 2.4);
        break;
      case 'case': this.dip(t, 0.9); b.thud(t + 0.35, o, 0.9); b.brass([50, 56, 62, 65], t + 0.36, 1.1, o, 0.2); break;
      case 'step': b.key(t, o, 0.14); b.key(t + 0.07, o, 0.12); b.bell(t + 0.16, o, 0.05, 86); break;
      case 'typewriter': for (let i = 0; i < 9; i++) b.key(t + i * 0.075 + Math.random() * 0.02, o, 0.09); break;
      case 'spot': b.thud(t, o, 0.35); b.noise(t, 0.12, b.env(t, 0.08, 0.001, 0.1, b.filter('highpass', 3000, o))); break;
      case 'clock': b.bell(t, o, 0.09, 81); b.bell(t + 0.14, o, 0.09, 88); break;
      case 'gong': b.gong(t, o, 0.22); break;
      case 'drumroll': this.dip(t, 2.2); b.roll(t, 2, o, 0.13); break;
      case 'hit': this.dip(t, 0.8); b.thud(t, o, 0.9); b.brass([44, 50, 56, 59], t, 1.2, o, 0.24); break;
      case 'stamp': b.whoosh(t, o, 0.08, 0.14); b.thud(t + 0.14, o, 0.75); break;
      case 'bigStamp': this.dip(t, 1); b.whoosh(t, o, 0.14, 0.2); b.thud(t + 0.2, o, 1); b.cymbal(t + 0.2, o, 0.12, 1.4); b.brass([49, 55, 61, 64], t + 0.22, 1, o, 0.24); break;
      case 'caught':
        this.dip(t, 1.5);
        b.thud(t, o, 1);
        // The cell door
        for (const m of [1, 1.41, 2.27, 3.1]) b.osc('square', 310 * m, t + 0.18, t + 0.8, b.env(t + 0.18, 0.035, 0.001, 0.5, o));
        b.brass([62, 65, 69], t + 0.5, 0.18, o, 0.2);
        b.brass([64, 67, 71], t + 0.68, 0.18, o, 0.2);
        b.brass([62, 66, 69, 74], t + 0.86, 1.3, o, 0.28);
        break;
      case 'escaped':
        this.dip(t, 1.8);
        // The trumpet laughs
        [74, 73, 72, 71].forEach((n, i) => b.trumpet(n, t + i * 0.3, i === 3 ? 1.1 : 0.26, o, 0.26, 1));
        break;
      case 'card': b.whoosh(t, o, 0.07, 0.16); b.key(t + 0.14, o, 0.1); break;
      case 'flip': b.whoosh(t, o, 0.06, 0.12); b.key(t + 0.1, o, 0.12); break;
      case 'right': b.vibes(77, t, o, 0.2, 0.5); b.vibes(81, t + 0.1, o, 0.2, 0.5); b.vibes(86, t + 0.2, o, 0.2, 1); break;
      case 'wrong': b.brass([50, 56], t, 0.25, o, 0.16); b.brass([49, 55], t + 0.28, 0.6, o, 0.16); break;
      case 'points': for (let i = 0; i < 10; i++) b.tick(t + i * 0.06, o, i % 2 === 0, 0.07); b.vibes(81, t + 0.65, o, 0.12, 0.9); break;
      case 'place': this.dip(t, 1.2); b.roll(t, 0.6, o, 0.1); b.thud(t + 0.65, o, 0.9); b.brass([57, 62, 65], t + 0.66, 1, o, 0.24); break;
      case 'champion':
        this.dip(t, 3);
        b.roll(t, 0.85, o, 0.16);
        [[62, 65, 69], [64, 67, 72], [65, 69, 74]].forEach((c, i) => b.brass(c, t + 0.9 + i * 0.2, 0.18, o, 0.26));
        b.brass([50, 62, 66, 69, 74, 78], t + 1.5, 2.6, o, 0.4);
        b.cymbal(t + 1.5, o, 0.2, 3);
        b.thud(t + 1.5, o, 1);
        break;
      case 'done': b.bell(t, o, 0.1, 86); b.bell(t + 0.1, o, 0.1, 90); break;
    }
  }

  /** Small sounds of this phone */
  ui(id: UiSound): void {
    const b = this.graph();
    if (!b || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01;
    const o = this.sfxBus;
    if (id === 'tap') b.key(t, o, 0.1);
    else if (id === 'peek') b.whoosh(t, o, 0.05, 0.15);
    else if (id === 'send') { b.whoosh(t, o, 0.05, 0.12); b.thud(t + 0.1, o, 0.4); }
    else if (id === 'turn') { b.bell(t, o, 0.12, 81); b.bell(t + 0.15, o, 0.12, 86); }
    else b.tick(t, o, id === 'tickLast', id === 'tickLast' ? 0.16 : 0.1);
  }

  // ── Ronny ─────────────────────────────────────────────────────────────────

  /** Plays after the line that is talking; false when this device doesn't play the show */
  say(url: string, delayMs: number, text: string): boolean {
    if (!this.plays || !this.graph() || !this.ctx || this.ctx.state !== 'running') return false;
    const ctx = this.ctx;
    const clip = fetch(url)
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(buf => ctx.decodeAudioData(buf))
      .catch(() => null);
    this.queue.push({ clip, at: Date.now() + delayMs, text });
    if (!this.speaking && this.queue.length === 1) void this.nextLine();
    return true;
  }

  onTalk(fn: (text: string | null) => void): () => void {
    this.talkListeners.add(fn);
    return () => { this.talkListeners.delete(fn); };
  }
  private talk(text: string | null, afterMs = 0): void {
    if (this.talkTimer) clearTimeout(this.talkTimer);
    this.talkTimer = setTimeout(() => { for (const fn of this.talkListeners) fn(text); }, Math.max(0, afterMs));
  }

  hush(): void {
    this.queue = [];
    const src = this.speaking;
    this.speaking = null;
    try { src?.stop(); } catch { /* not started */ }
    if (this.ctx && this.duck) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.2);
    this.talk(null);
  }

  private async nextLine(): Promise<void> {
    const item = this.queue[0];
    if (!item) return;
    const buffer = await item.clip;
    if (this.queue[0] !== item) return; // hushed meanwhile
    this.queue.shift();
    const wait = item.at - Date.now();
    if (!buffer || !this.ctx || -wait > VOICE_STALE_MS) {
      if (!this.queue.length) this.talk(null);
      return void this.nextLine();
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.voiceBus);
    const t = this.ctx.currentTime + Math.max(0.02, wait / 1000);
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(0.28, Math.max(this.ctx.currentTime, t - 0.05), 0.08);
    src.start(t);
    this.speaking = src;
    this.talk(item.text, Math.max(0, wait));
    src.onended = () => {
      if (this.speaking !== src) return;
      this.speaking = null;
      if (!this.queue.length) {
        this.talk(null, 250);
        if (this.ctx) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime + 0.1, 0.3);
      }
      void this.nextLine();
    };
  }
}
