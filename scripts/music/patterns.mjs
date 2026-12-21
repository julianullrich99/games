// Spruchreif show music, composed with Strudel patterns (dev-time only, see README.md).
// One cycle = one bar. Every track is a loop of `bars` bars, split into stems that are
// rendered separately and played in sync by games/spruchreif/client/sound.ts:
//   base     – always on (bass, chords, tune)
//   rhythm   – drums, faded in while players are answering
//   urgency  – faster hats, ticking and stabs for the last seconds
// Every sound is a built-in superdough synth (oscillators and noise), no samples.
// All melodies are original. The shared hook is "da-da-DAA da-DAA" (bars H1/H3)
// in F with a cheeky blue seventh, varied per track.

import { stack } from '@strudel/core';
import { mini } from '@strudel/mini';

// ── Helpers ─────────────────────────────────────────────────────────────────

const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function midi(n) {
  if (typeof n === 'number') return n;
  const m = /^([a-g])(#|b|s)?(-?\d)$/.exec(String(n).toLowerCase());
  if (!m) throw new Error(`bad note ${n}`);
  const acc = m[2] === '#' || m[2] === 's' ? 1 : m[2] === 'b' ? -1 : 0;
  return NOTE[m[1]] + acc + (Number(m[3]) + 1) * 12;
}

/** One mini-notation string per bar; the list repeats when shorter than the loop. */
const bars = list => mini([].concat(list).length === 1 ? [].concat(list)[0] : '<' + [].concat(list).map(b => `[${b}]`).join(' ') + '>');
const rep = (x, n) => Array.from({ length: n }, () => x);
const ch = (...n) => `[${n.join(',')}]`;

/** Pitched part: tokens are notes or chords. */
const tune = (list, inst, shift = 0) => bars(list).fmap(n => ({ ...inst, note: midi(n) + shift }));
/** Unpitched part: tokens are x (full) or a number (velocity). */
const hits = (list, inst) => bars(list).fmap(v => ({ ...inst, gain: (inst.gain ?? 1) * (v === 'x' ? 1 : Number(v)) }));

// ── Instruments (superdough synth parameters) ───────────────────────────────

const KICK = { s: 'sbd', decay: 0.45, penv: 30, gain: 1.1, orbit: 1 };
const SNARE_N = { s: 'white', decay: 0.16, sustain: 0, hcutoff: 1600, cutoff: 9000, gain: 0.55, orbit: 1 };
const SNARE_T = { s: 'triangle', note: midi('e3'), penv: 7, pdecay: 0.04, decay: 0.08, sustain: 0, gain: 0.9, orbit: 1 };
const CLAP = { s: 'white', bandf: 1300, bandq: 1.2, attack: 0.004, decay: 0.15, sustain: 0, gain: 0.8, room: 0.25, roomsize: 2, orbit: 2 };
const HAT = { s: 'white', hcutoff: 8500, decay: 0.03, sustain: 0, gain: 0.32, orbit: 1 };
const OHAT = { s: 'white', hcutoff: 7500, decay: 0.22, sustain: 0, gain: 0.26, orbit: 1 };
const SHAKER = { s: 'white', hcutoff: 5000, cutoff: 12000, attack: 0.012, decay: 0.05, sustain: 0, gain: 0.3, orbit: 1 };
const BELL_A = { s: 'square', note: midi('c#5'), bandf: 800, decay: 0.14, sustain: 0, gain: 0.35, orbit: 1 };
const BELL_B = { s: 'square', note: midi('g#5'), bandf: 800, decay: 0.14, sustain: 0, gain: 0.3, orbit: 1 };
const TOM = { s: 'sine', penv: 8, pdecay: 0.07, decay: 0.32, sustain: 0, gain: 0.9, orbit: 1 };
const RIM = { s: 'square', note: midi('d6'), hcutoff: 1200, decay: 0.018, sustain: 0, gain: 0.35, orbit: 1 };
const SNAP = { s: 'white', bandf: 2600, bandq: 2, decay: 0.05, sustain: 0, gain: 0.7, room: 0.35, roomsize: 2, orbit: 2 };
const BRUSH = { s: 'pink', hcutoff: 1800, cutoff: 6000, attack: 0.02, decay: 0.18, sustain: 0, gain: 0.45, orbit: 1 };
const RIDE = { s: 'white', hcutoff: 6000, bandf: 9000, decay: 0.12, sustain: 0, gain: 0.22, orbit: 1 };
const CRASH = { s: 'white', hcutoff: 4500, decay: 1.4, sustain: 0, gain: 0.3, orbit: 1 };
const TICK = { s: 'sine', note: midi('e7'), decay: 0.025, sustain: 0, gain: 0.45, orbit: 1 };
const TOCK = { ...TICK, note: midi('b6') };
const TIMP = { s: 'sine', penv: 2, pdecay: 0.1, attack: 0.004, decay: 1.1, sustain: 0, gain: 1.1, orbit: 1 };
const ROLL = { s: 'white', hcutoff: 1200, cutoff: 7000, decay: 0.07, sustain: 0, gain: 0.5, orbit: 1 };

const TUBA = { s: 'sawtooth', cutoff: 520, resonance: 2, attack: 0.025, decay: 0.2, sustain: 0.55, release: 0.07, gain: 1.2, orbit: 1 };
const FUNKBASS = { s: 'sawtooth', cutoff: 380, resonance: 7, lpenv: 3.5, lpattack: 0.004, lpdecay: 0.12, lpsustain: 0, decay: 0.22, sustain: 0.45, release: 0.04, gain: 1.15, orbit: 1 };
const SUB = { s: 'sine', attack: 0.005, decay: 0.2, sustain: 0.7, release: 0.05, gain: 0.8, orbit: 1 };
const PIZZ = { s: 'triangle', cutoff: 1500, attack: 0.003, decay: 0.16, sustain: 0, release: 0.05, gain: 1.4, orbit: 1 };
const CHICK = { s: 'triangle', fmi: 1.4, fmh: 3, hcutoff: 350, decay: 0.09, sustain: 0, gain: 0.55, pan: 0.62, orbit: 1 };
const CLAV = { s: 'pulse', pw: 0.22, cutoff: 2600, lpenv: 1.5, lpdecay: 0.06, hcutoff: 280, decay: 0.11, sustain: 0.05, release: 0.03, gain: 0.45, pan: 0.66, orbit: 1 };
const WHISTLE = { s: 'sine', vib: 5.5, vibmod: 0.22, attack: 0.035, decay: 0.1, sustain: 0.85, release: 0.06, gain: 0.55, room: 0.25, roomsize: 3, orbit: 2 };
const KAZOO = { s: 'sawtooth', vowel: 'u', vib: 6, vibmod: 0.3, cutoff: 2600, attack: 0.02, sustain: 0.8, release: 0.05, gain: 0.42, orbit: 2, room: 0.2, roomsize: 3 };
const MARIMBA = { s: 'sine', fmi: 1.6, fmh: 4, fmdecay: 0.04, fmsustain: 0, attack: 0.002, decay: 0.32, sustain: 0, gain: 0.95, room: 0.2, roomsize: 3, orbit: 2 };
const BRASS = { s: 'supersaw', unison: 5, detune: 0.14, spread: 0.7, cutoff: 1500, lpenv: 2.2, lpattack: 0.03, lpdecay: 0.22, lpsustain: 0.45, attack: 0.018, decay: 0.15, sustain: 0.65, release: 0.1, gain: 0.5, room: 0.2, roomsize: 3, orbit: 2 };
const STAB = { ...BRASS, decay: 0.12, sustain: 0.2, release: 0.06, gain: 0.45 };
const LEAD = { s: 'square', cutoff: 2200, lpenv: 1.5, lpdecay: 0.1, lpsustain: 0.6, vib: 5, vibmod: 0.12, attack: 0.01, sustain: 0.7, release: 0.06, gain: 0.32, pan: 0.72, delay: 0.25, delayfeedback: 0.3, orbit: 3 };
const EP = { s: 'sine', fmi: 0.9, fmh: 7, fmdecay: 0.25, fmsustain: 0.05, attack: 0.004, decay: 0.9, sustain: 0.15, release: 0.25, gain: 0.55, room: 0.25, roomsize: 3, orbit: 2 };
const VIBES = { s: 'sine', fmi: 0.6, fmh: 4, fmdecay: 0.1, fmsustain: 0, attack: 0.002, decay: 1.1, sustain: 0, release: 0.4, gain: 0.7, room: 0.35, roomsize: 3, orbit: 2 };
const GLOCK = { s: 'sine', fmi: 1.2, fmh: 3.5, fmdecay: 0.06, fmsustain: 0, decay: 0.7, sustain: 0, gain: 0.45, room: 0.4, roomsize: 4, orbit: 2 };
const MUTE_TPT = { s: 'sawtooth', bandf: 1150, bandq: 2.5, vib: 5, vibmod: 0.1, attack: 0.03, decay: 0.12, sustain: 0.7, release: 0.08, gain: 0.85, room: 0.3, roomsize: 3, orbit: 2 };
const PAD = { s: 'supersaw', unison: 5, detune: 0.2, spread: 0.9, cutoff: 900, attack: 0.25, sustain: 1, release: 0.6, gain: 0.22, room: 0.4, roomsize: 4, orbit: 2 };
const DRONE = { ...PAD, cutoff: 480, attack: 0.6, release: 1, gain: 0.3 };
const STRINGS = { s: 'sawtooth', cutoff: 1100, attack: 0.008, decay: 0.12, sustain: 0.2, release: 0.05, gain: 0.35, orbit: 1 };
const TREM = { s: 'sawtooth', hcutoff: 900, cutoff: 3200, attack: 0.01, decay: 0.05, sustain: 0.3, release: 0.02, gain: 0.12, orbit: 1 };
const RISER = (sec) => ({ s: 'white', cutoff: 250, lpenv: 5.5, lpattack: sec, lpsustain: 1, attack: sec * 0.9, sustain: 1, release: 0.05, gain: 0.26, orbit: 1 });

const EMPTY = rep('~', 16).join(' ');

// ── The theme (F major) ─────────────────────────────────────────────────────

const H1 = 'f4 ~ f4 a4 ~ c5 ~ eb5 d5 ~ c5 ~ a4 c5 ~ ~';
const H2 = 'bb4 ~ ~ a4 ~ g4 ~ f4 ~ ~ g4 ~ a4 ~ ~ ~';
const H3 = 'f4 ~ f4 a4 ~ c5 ~ eb5 d5 ~ c5 ~ f5 ~ d5 ~';
const H4 = 'c5 ~ ~ d5 c5 ~ a4 ~ f4 ~ ~ ~ ~ ~ ~ ~';
const B1 = 'a4 ~ a4 ~ d5 ~ c5 a4 ~ ~ f4 ~ g4 ~ a4 ~';
const B2 = 'bb4 ~ bb4 ~ d5 ~ f5 ~ ~ ~ d5 ~ bb4 ~ ~ ~';
const B3 = 'g4 ~ a4 bb4 ~ d5 ~ c5 ~ bb4 ~ a4 ~ g4 ~ ~';
const B4 = 'c5 ~ e5 ~ g5 ~ ~ e5 ~ c5 ~ bb4 ~ g4 ~ ~';
const B4_RUN = 'c5 ~ e5 ~ g5 ~ ~ e5 [c5 d5] [e5 f5] [g5 a5] [bb5 c6] ~ ~ ~ ~';
const THEME = [H1, H2, H3, H4, B1, B2, B3, B4];

// F7 | Bb7 | F7 | C7 | Dm7 | Bbmaj7 | Gm7 | C7
const CHORDS_F = [ch('a3', 'c4', 'eb4'), ch('ab3', 'd4', 'f4'), ch('a3', 'c4', 'f4'), ch('bb3', 'e4', 'g4'), ch('c4', 'f4', 'a4'), ch('a3', 'd4', 'f4'), ch('bb3', 'd4', 'f4'), ch('bb3', 'e4', 'g4')];

// ── herd: bouncy, silly oom-pah funk ────────────────────────────────────────

function herd() {
  const bass = [
    'f2 ~ ~ ~ c3 ~ ~ ~ f2 ~ ~ ~ c3 ~ a2 ~', 'bb1 ~ ~ ~ f2 ~ ~ ~ bb1 ~ ~ ~ f2 ~ d2 ~',
    'f2 ~ ~ ~ c3 ~ ~ ~ f2 ~ ~ ~ c3 ~ a2 ~', 'c2 ~ ~ ~ g2 ~ ~ ~ c2 ~ ~ ~ g2 ~ e2 ~',
    'd2 ~ ~ ~ a2 ~ ~ ~ d2 ~ ~ ~ a2 ~ f2 ~', 'bb1 ~ ~ ~ f2 ~ ~ ~ bb1 ~ ~ ~ f2 ~ bb1 ~',
    'g1 ~ ~ ~ d2 ~ ~ ~ g1 ~ ~ ~ d2 ~ bb1 ~', 'c2 ~ ~ ~ g2 ~ ~ ~ c2 ~ e2 ~ g2 ~ e2 ~',
  ];
  const chick = CHORDS_F.map(c => `~ ~ ~ ~ ${c} ~ ~ ${c} ~ ~ ~ ~ ${c} ~ ~ ~`);
  const whistle = [H1, H2, H3, H4, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, 'c5 ~ ~ ~ ~ ~ ~ ~ [c5 d5] [e5 f5] [g5 a5] [bb5 c6] ~ ~ ~ ~'];
  const marimba = [EMPTY, EMPTY, EMPTY, EMPTY, B1, B2, B3, B4, H1, H2, H3, H4, B1, B2, B3, EMPTY];
  const kazoo = [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, H1, H2, H3, H4, EMPTY, EMPTY, EMPTY, EMPTY];
  const marimbaLow = [...rep(EMPTY, 12), 'a3 ~ ~ ~ d4 ~ ~ ~ f4 ~ ~ ~ ~ ~ ~ ~', 'bb3 ~ ~ ~ d4 ~ ~ ~ f4 ~ ~ ~ ~ ~ ~ ~', 'g3 ~ ~ ~ bb3 ~ ~ ~ d4 ~ ~ ~ ~ ~ ~ ~', EMPTY];
  const base = stack(
    tune(bass, TUBA),
    tune(chick, CHICK),
    tune(whistle, WHISTLE, 12),
    tune(marimba, MARIMBA, 12),
    tune(kazoo, KAZOO),
    tune(marimbaLow, MARIMBA, 12),
  );
  const fill = '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~ x ~ x x';
  const rhythm = stack(
    hits([...rep('x ~ ~ ~ ~ ~ ~ ~ x ~ ~ x ~ ~ ~ ~', 7), 'x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~'], KICK),
    hits('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', SNARE_N),
    hits('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', SNARE_T),
    hits('~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', CLAP),
    hits(rep('0.5 0.25 1 0.25', 4).join(' '), SHAKER),
    hits([...rep(EMPTY, 7), fill], BELL_A),
    hits([...rep(EMPTY, 7), fill], BELL_B),
    tune([...rep(EMPTY, 15), '~ ~ ~ ~ ~ ~ ~ ~ c3 ~ c3 ~ g2 ~ e2 ~'], TOM),
  );
  const urgency = stack(
    hits(rep('1 0.5 0.75 0.5', 4).join(' '), HAT),
    hits('x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', TICK),
    hits('~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~', TOCK),
    tune(CHORDS_F.map(c => `~ ~ ~ ~ ~ ~ ${c} ~ ~ ~ ~ ~ ~ ~ ${c} ~`), STAB, 12),
    hits('x/4', RISER(4 * 240 / 116)),
  );
  return { bpm: 116, bars: 16, stems: { base, rhythm, urgency } };
}

// ── duel: competitive funk, call and answer panned left/right ───────────────

function duel() {
  const prog = ['dm', 'dm', 'g', 'g', 'dm', 'dm', 'bb', 'a'];
  const BASS = {
    dm: 'd2 ~ ~ d3 ~ ~ d2 ~ c3 ~ d2 ~ ~ a2 c3 ~',
    g: 'g1 ~ ~ g2 ~ ~ g1 ~ f2 ~ g1 ~ ~ d2 f2 ~',
    bb: 'bb1 ~ ~ bb2 ~ ~ bb1 ~ a2 ~ bb1 ~ ~ f2 a2 ~',
    a: 'a1 ~ ~ a2 ~ ~ a1 ~ g2 ~ a1 ~ c#2 ~ e2 g2',
  };
  const VOICE = { dm: ch('f3', 'a3', 'c4'), g: ch('f3', 'b3', 'd4'), bb: ch('f3', 'a3', 'd4'), a: ch('g3', 'c#4', 'e4') };
  const clav = prog.map(p => { const c = VOICE[p]; return `~ ~ ${c} ~ ~ ${c} ~ ~ ~ ~ ${c} ~ ~ ${c} ~ ${c}`; });
  const call = [
    'd4 ~ d4 f4 ~ a4 ~ c5 b4 ~ a4 ~ ~ ~ ~ ~', EMPTY,
    'g4 ~ g4 b4 ~ d5 ~ f5 e5 ~ d5 ~ ~ ~ ~ ~', EMPTY,
    'd4 ~ d4 f4 ~ a4 ~ c5 b4 ~ a4 ~ f4 a4 ~ ~', EMPTY,
    'bb4 ~ ~ a4 ~ g4 ~ f4 ~ ~ g4 ~ a4 ~ ~ ~', 'a4 ~ c#5 ~ e5 ~ g5 ~ ~ ~ e5 ~ c#5 ~ a4 ~',
  ];
  const answer = [
    EMPTY, 'c5 ~ c5 d5 ~ f5 ~ e5 d5 ~ c5 ~ a4 ~ ~ ~',
    EMPTY, 'f5 ~ f5 g5 ~ a5 ~ g5 f5 ~ d5 ~ b4 ~ ~ ~',
    EMPTY, 'c5 ~ d5 ~ f5 ~ a5 ~ g5 f5 ~ d5 ~ c5 ~ ~',
    'bb4 ~ ~ a4 ~ g4 ~ f4 ~ ~ g4 ~ a4 ~ ~ ~', 'a4 ~ c#5 ~ e5 ~ g5 ~ ~ ~ e5 ~ c#5 ~ a4 ~',
  ];
  // second half: both players at once, an octave apart
  const both = [
    'd4 ~ d4 f4 ~ a4 ~ c5 b4 ~ a4 ~ f4 a4 ~ ~', 'c5 ~ c5 d5 ~ f5 ~ e5 d5 ~ c5 ~ a4 ~ ~ ~',
    'g4 ~ g4 b4 ~ d5 ~ f5 e5 ~ d5 ~ b4 d5 ~ ~', 'f5 ~ f5 g5 ~ a5 ~ g5 f5 ~ d5 ~ b4 ~ ~ ~',
    'd4 ~ d4 f4 ~ a4 ~ c5 b4 ~ a4 ~ f4 a4 ~ ~', 'c5 ~ d5 ~ f5 ~ a5 ~ g5 f5 ~ d5 ~ c5 ~ ~',
    'bb4 ~ ~ a4 ~ g4 ~ f4 ~ ~ g4 ~ a4 ~ ~ ~', 'a4 ~ c#5 e5 g5 ~ a5 ~ ~ ~ ~ ~ ~ ~ ~ ~',
  ];
  const base = stack(
    tune(prog.map(p => BASS[p]), FUNKBASS),
    tune(clav, CLAV),
    tune([...call, ...rep(EMPTY, 8)], { ...BRASS, pan: 0.28 }),
    tune([...answer, ...rep(EMPTY, 8)], LEAD),
    tune([...rep(EMPTY, 8), ...both], { ...BRASS, pan: 0.35 }),
    tune([...rep(EMPTY, 8), ...both], { ...LEAD, pan: 0.65 }, 12),
    tune(prog.map(p => ({ dm: ch('d3', 'a3'), g: ch('g2', 'd3'), bb: ch('bb2', 'f3'), a: ch('a2', 'e3') })[p]), { ...PAD, gain: 0.14 }),
  );
  const ghost = '~ ~ ~ ~ x ~ ~ 0.22 ~ 0.18 ~ ~ x ~ ~ 0.25';
  const fill = '~ ~ ~ ~ x ~ ~ 0.22 ~ 0.18 ~ ~ x 0.6 0.8 1';
  const rhythm = stack(
    hits('x ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~ ~ ~', KICK),
    hits([...rep(ghost, 7), fill], SNARE_N),
    hits('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', SNARE_T),
    hits(rep('1 0.35 0.65 0.35', 4).join(' '), HAT),
    hits(['~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~', EMPTY], OHAT),
    tune([...rep(EMPTY, 7), '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ a2 ~ e2 ~'], TOM),
  );
  const urgency = stack(
    hits(rep('x 0.7 x 0.7', 4).join(' '), { ...HAT, gain: 0.4 }),
    hits('~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~', OHAT),
    hits('x ~ x ~ x ~ x ~ x ~ x ~ x ~ x ~', TICK),
    tune(prog.map(p => { const c = VOICE[p]; return `${c} ~ ~ ${c} ~ ~ ${c} ~ ~ ~ ~ ~ ~ ~ ~ ~`; }), STAB, 12),
    tune(['d2 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', EMPTY, 'g1 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', EMPTY], TIMP),
    hits('x/4', RISER(4 * 240 / 112)),
  );
  return { bpm: 112, bars: 16, stems: { base, rhythm, urgency } };
}

// ── bluff: sneaky spy swing (12 steps per bar = swung eighths) ──────────────

function bluff() {
  const E12 = rep('~', 12).join(' ');
  const bass = [
    'e2 ~ ~ ~ ~ e2 g2 ~ ~ f#2 ~ f2',
    'e2 ~ ~ b1 ~ ~ e2 ~ g2 a2 ~ a#2',
    'c3 ~ ~ g2 ~ ~ c3 ~ ~ b2 ~ bb2',
    'b1 ~ ~ f#2 ~ ~ a2 ~ ~ d#2 ~ f#2',
    'e2 ~ ~ ~ ~ e2 g2 ~ ~ f#2 ~ f2',
    'e2 ~ ~ b1 ~ ~ e2 ~ g2 a2 ~ a#2',
    'a1 ~ ~ e2 ~ ~ a2 ~ ~ c3 ~ b2',
    'b1 ~ ~ f#2 ~ ~ a2 ~ ~ d#3 ~ b2',
  ];
  const CH = [ch('e3', 'g3', 'b3', 'd#4'), ch('e3', 'g3', 'b3', 'd4'), ch('e3', 'g3', 'b3', 'c4'), ch('d#3', 'f#3', 'a3', 'b3'),
    ch('e3', 'g3', 'b3', 'd#4'), ch('e3', 'g3', 'b3', 'd4'), ch('c4', 'e4', 'g3', 'a3'), ch('d#3', 'f#3', 'a3', 'b3')];
  const comp = CH.map(c => `~ ~ ~ ~ ~ ${c} ~ ~ ~ ~ ~ ${c}`);
  const mel = [
    'e4 ~ e4 g4 ~ ~ bb4 ~ ~ b4 ~ ~',
    '~ ~ ~ ~ ~ g4 a4 ~ g4 e4 ~ ~',
    'e4 ~ e4 g4 ~ ~ c5 ~ ~ b4 ~ ~',
    'a4 ~ ~ f#4 ~ ~ d#4 ~ ~ ~ ~ ~',
    'e4 ~ e4 g4 ~ ~ bb4 ~ ~ b4 ~ ~',
    '~ ~ ~ ~ ~ d5 e5 ~ d5 b4 ~ ~',
    'c5 ~ ~ a4 ~ ~ e4 ~ f4 e4 ~ ~',
    'd#4 ~ ~ f#4 ~ ~ a4 ~ ~ b4 ~ ~',
  ];
  const tiptoe = [E12, 'b4 ~ ~ ~ ~ ~ b4 ~ ~ ~ ~ ~', E12, 'b4 ~ ~ c5 ~ ~ b4 ~ ~ ~ ~ ~', E12, 'e5 ~ ~ ~ ~ ~ e5 ~ ~ ~ ~ ~', E12, 'f#4 ~ ~ g4 ~ ~ a4 ~ ~ ~ ~ ~'];
  const base = stack(
    tune(bass, PIZZ),
    tune(comp, { ...EP, gain: 0.42 }),
    tune([...mel, ...rep(E12, 8)], MUTE_TPT),
    tune([...rep(E12, 8), ...mel], VIBES, 12),
    tune([...rep(E12, 8), ...tiptoe], { ...PIZZ, gain: 0.8, pan: 0.7 }),
  );
  const rhythm = stack(
    hits(['x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~'], { ...KICK, gain: 0.8 }),
    hits('x ~ ~ x ~ x x ~ ~ x ~ x', RIDE),
    hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', SNAP),
    hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', BRUSH),
    hits([...rep(E12, 3), '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x'], RIM),
  );
  const urgency = stack(
    hits('x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~', TICK),
    hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', TOCK),
    hits(rep('x', 12).join(' '), { ...HAT, gain: 0.22 }),
    tune([rep('b5', 12).join(' '), rep('c6', 12).join(' ')], TREM),
    tune([rep('e4', 12).join(' '), rep('f4', 12).join(' ')], TREM),
    hits('x/4', RISER(4 * 240 / 100)),
  );
  return { bpm: 100, bars: 16, stems: { base, rhythm, urgency } };
}

// ── finale: big, triumphant show band ───────────────────────────────────────

function finale() {
  const ROOTS = ['f', 'bb', 'f', 'c', 'd', 'bb', 'g', 'c'];
  const pump = ROOTS.map(r => { const lo = `${r}1`, hi = `${r}2`; return rep(`${lo} ${hi}`, 8).join(' '); });
  const padCh = [ch('f3', 'a3', 'c4', 'f4'), ch('f3', 'bb3', 'd4', 'f4'), ch('f3', 'a3', 'c4', 'f4'), ch('e3', 'g3', 'c4', 'e4'),
    ch('f3', 'a3', 'd4', 'f4'), ch('f3', 'bb3', 'd4', 'f4'), ch('d3', 'g3', 'bb3', 'd4'), ch('e3', 'g3', 'bb3', 'c4')];
  const melA = [...THEME];
  const melB = [H1, H2, H3, H4, B1, B2, B3, B4_RUN];
  const base = stack(
    tune(pump, { ...FUNKBASS, cutoff: 600, lpenv: 2, decay: 0.12, sustain: 0.3, gain: 1 }),
    tune(padCh, PAD),
    tune([...melA, ...melB], { ...BRASS, gain: 0.55 }),
    tune([...melA, ...melB], { ...BRASS, gain: 0.35, pan: 0.3 }, -12),
    tune([...rep(EMPTY, 8), ...melB], GLOCK, 12),
    tune(padCh.map(c => `~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ${c} ~`), STAB, 12),
  );
  const fill = '~ ~ ~ ~ ~ ~ ~ ~ c3 c3 a2 a2 f2 f2 c2 c2';
  const rhythm = stack(
    hits('x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', KICK),
    hits([...rep('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', 7), '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~'], SNARE_N),
    hits('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', CLAP),
    hits(rep('~ ~ x ~', 4).join(' '), OHAT),
    hits(rep('0.6 0.3 ~ 0.3', 4).join(' '), HAT),
    tune([...rep(EMPTY, 7), fill], TOM),
    hits(['x', ...rep('~', 7)], CRASH),
  );
  const roll = (from, to) => Array.from({ length: 16 }, (_, i) => (from + ((to - from) * i) / 15).toFixed(2)).join(' ');
  const urgency = stack(
    hits(rep('x 0.6 0.8 0.6', 4).join(' '), { ...HAT, gain: 0.4 }),
    hits(['~', '~', '~', roll(0.2, 1)], SNARE_N),
    tune(padCh.map(c => `~ ~ ~ ~ ~ ~ ${c} ~ ~ ~ ~ ~ ~ ~ ${c} ~`), STAB, 12),
    hits('x/4', RISER(4 * 240 / 126)),
  );
  return { bpm: 126, bars: 16, stems: { base, rhythm, urgency } };
}

// ── reveal: tension bed, timpani and swelling roll ──────────────────────────

function reveal() {
  const pulse = n => rep(n, 8).join(' ');
  const base = stack(
    tune(rep(ch('d2', 'a2'), 8), DRONE),
    tune([pulse('d3'), pulse('d3'), pulse('eb3'), pulse('eb3'), pulse('e3'), pulse('e3'), pulse('f3'), pulse('f#3')], STRINGS),
    tune([pulse('a3'), pulse('a3'), pulse('bb3'), pulse('bb3'), pulse('b3'), pulse('b3'), pulse('c4'), pulse('c#4')], { ...STRINGS, gain: 0.22, pan: 0.7 }),
    tune([EMPTY, '~ ~ ~ ~ ~ ~ ~ ~ d6 ~ f6 ~ a6 ~ ~ ~', EMPTY, EMPTY, EMPTY, '~ ~ ~ ~ ~ ~ ~ ~ a6 ~ c7 ~ eb7 ~ ~ ~', EMPTY, EMPTY], GLOCK),
  );
  const swell = (a, b) => Array.from({ length: 32 }, (_, i) => (a + ((b - a) * i) / 31).toFixed(2)).join(' ');
  const rhythm = stack(
    tune(['d2 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', EMPTY, 'd2 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', EMPTY, 'd2 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', EMPTY, 'd2 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ a1 ~ a1 ~'], TIMP),
    hits([swell(0.05, 0.3), swell(0.3, 0.7), swell(0.08, 0.35), swell(0.35, 0.8), swell(0.05, 0.3), swell(0.3, 0.7), swell(0.1, 0.45), swell(0.45, 1)], ROLL),
    hits('x ~ ~ x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', { ...KICK, gain: 0.55 }),
  );
  return { bpm: 96, bars: 8, stems: { base, rhythm } };
}

// ── results: celebration funk ───────────────────────────────────────────────

function results() {
  const bass = [
    'f2 ~ ~ f3 ~ ~ f2 ~ ~ ~ f2 ~ c3 ~ eb3 ~', 'bb1 ~ ~ bb2 ~ ~ bb1 ~ ~ ~ bb1 ~ f2 ~ ab2 ~',
    'f2 ~ ~ f3 ~ ~ f2 ~ ~ ~ f2 ~ c3 ~ eb3 ~', 'c2 ~ ~ c3 ~ ~ c2 ~ ~ ~ c2 ~ g2 ~ bb2 ~',
    'd2 ~ ~ d3 ~ ~ d2 ~ ~ ~ d2 ~ a2 ~ c3 ~', 'bb1 ~ ~ bb2 ~ ~ bb1 ~ ~ ~ bb1 ~ f2 ~ a2 ~',
    'g1 ~ ~ g2 ~ ~ g1 ~ ~ ~ g1 ~ d2 ~ f2 ~', 'c2 ~ ~ c3 ~ ~ c2 ~ ~ ~ c2 ~ e2 ~ g2 ~',
  ];
  const ep = CHORDS_F.map(c => `${c} ~ ~ ~ ~ ~ ~ ${c} ~ ~ ${c} ~ ~ ~ ~ ~`);
  const counter = ['~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ f5 ~ g5 ~', 'a5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ f5 ~ g5 ~', 'a5 ~ c6 ~ ~ ~ a5 ~ ~ ~ ~ ~ g5 ~ e5 ~', 'f5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~',
    'd5 ~ f5 ~ a5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', 'd5 ~ f5 ~ bb5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', 'bb5 ~ a5 ~ g5 ~ f5 ~ ~ ~ ~ ~ ~ ~ ~ ~', 'e5 ~ g5 ~ c6 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~'];
  const base = stack(
    tune(bass, FUNKBASS),
    tune(ep, EP),
    tune([...THEME, ...rep(EMPTY, 8)], BRASS),
    tune([...rep(EMPTY, 8), ...counter], VIBES),
    tune([...rep(EMPTY, 8), H1, H2, H3, H4, B1, B2, B3, B4_RUN], { ...WHISTLE, gain: 0.4 }, 12),
  );
  const rhythm = stack(
    hits('x ~ ~ ~ ~ ~ ~ x ~ ~ x ~ ~ ~ ~ ~', KICK),
    hits('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', SNARE_N),
    hits('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', CLAP),
    hits(rep('0.6 0.3 1 0.3', 4).join(' '), SHAKER),
    hits(rep('~ ~ x ~', 4).join(' '), { ...OHAT, gain: 0.16 }),
    hits([...rep(EMPTY, 7), '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~ x ~ x x'], BELL_A),
    hits([...rep(EMPTY, 7), '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~ x ~ x x'], BELL_B),
  );
  return { bpm: 120, bars: 16, stems: { base, rhythm } };
}

export const TRACKS = { herd, duel, bluff, finale, reveal, results };
