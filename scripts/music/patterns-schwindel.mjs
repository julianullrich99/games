// Schwindel's film-noir music, composed with Strudel patterns (dev-time only, see README.md).
//   node render.mjs --game schwindel [--preview <dir>] [track ...]
// A small jazz trio plus muted trumpet in D minor. One cycle = one bar of 12 steps (four beats of
// triplets), so swung eighths sit on steps 1 and 3 of a beat. Only built-in superdough synths.
// All melodies are original. Tracks and stems (played by games/schwindel/client/sound.ts):
//   lounge  – calm: walking bass, vibes, muted trumpet | rhythm: brushes and ride
//   sneak   – thinking and writing: tiptoe bass, pizzicato | rhythm: snaps | urgency: ticking
//   tension – voting: ostinato, low strings | rhythm: toms and brushes | urgency: clock, stabs
//   reveal  – suspense: heartbeat, tremolo | rhythm: swelling roll
//   finale  – big band swing for the ceremony | rhythm: full kit

import { stack } from '@strudel/core';
import { mini } from '@strudel/mini';

const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function midi(n) {
  const m = /^([a-g])(#|b)?(-?\d)$/.exec(String(n));
  if (!m) throw new Error(`bad note ${n}`);
  return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}
const bars = list => mini(list.length === 1 ? list[0] : '<' + list.map(b => `[${b}]`).join(' ') + '>');
const rep = (x, n) => Array.from({ length: n }, () => x);
const tune = (list, inst, shift = 0) => bars([].concat(list)).fmap(n => ({ ...inst, note: midi(n) + shift }));
const hits = (list, inst) => bars([].concat(list)).fmap(v => ({ ...inst, gain: (inst.gain ?? 1) * (v === 'x' ? 1 : Number(v)) }));
/** Four quarters, the last one with an optional swung pickup */
const walk = line => line.split(' ').map(q => { const [a, b] = q.split('/'); return `${a} ~ ${b ?? '~'}`; }).join(' ');
const ch = (...n) => `[${n.join(',')}]`;
const REST = rep('~', 12).join(' ');

// ── Players ─────────────────────────────────────────────────────────────────

const BASS = { s: 'triangle', fmi: 0.7, fmh: 1, fmdecay: 0.08, fmsustain: 0.1, cutoff: 900, attack: 0.006, decay: 0.42, sustain: 0.12, release: 0.08, gain: 1.35, orbit: 1 };
const TIPTOE = { ...BASS, decay: 0.16, sustain: 0, gain: 1.4 };
const PIZZ = { s: 'triangle', cutoff: 1700, attack: 0.003, decay: 0.15, sustain: 0, release: 0.04, gain: 0.75, room: 0.25, roomsize: 3, orbit: 2 };
const VIBES = { s: 'sine', fmi: 0.6, fmh: 4, fmdecay: 0.1, fmsustain: 0, attack: 0.003, decay: 1.3, sustain: 0, release: 0.4, gain: 0.36, room: 0.4, roomsize: 4, orbit: 2 };
const TRUMPET = { s: 'sawtooth', bandf: 1250, bandq: 2.4, vib: 5, vibmod: 0.13, attack: 0.035, decay: 0.15, sustain: 0.75, release: 0.12, gain: 0.72, room: 0.45, roomsize: 5, orbit: 3 };
const STRINGS = { s: 'supersaw', unison: 5, detune: 0.18, spread: 0.9, cutoff: 800, attack: 0.35, sustain: 1, release: 0.8, gain: 0.2, room: 0.4, roomsize: 4, orbit: 2 };
const TREM = { s: 'sawtooth', hcutoff: 500, cutoff: 2400, attack: 0.01, decay: 0.06, sustain: 0.3, release: 0.02, gain: 0.13, room: 0.3, roomsize: 4, orbit: 2 };
const BRASS = { s: 'supersaw', unison: 5, detune: 0.13, spread: 0.7, cutoff: 1500, lpenv: 2.1, lpattack: 0.03, lpdecay: 0.22, lpsustain: 0.45, attack: 0.018, decay: 0.16, sustain: 0.6, release: 0.1, gain: 0.42, room: 0.25, roomsize: 3, orbit: 3 };
const KICK = { s: 'sbd', decay: 0.35, penv: 26, gain: 0.7, orbit: 1 };
const HEART = { s: 'sine', penv: 3, pdecay: 0.08, attack: 0.004, decay: 0.42, sustain: 0, gain: 1.2, orbit: 1 };
const BRUSH = { s: 'pink', hcutoff: 1700, cutoff: 6500, attack: 0.012, decay: 0.16, sustain: 0, gain: 0.5, orbit: 1 };
const SWISH = { s: 'pink', hcutoff: 2400, cutoff: 6000, attack: 0.16, decay: 0.22, sustain: 0, gain: 0.24, orbit: 1 };
const RIDE = { s: 'white', hcutoff: 6500, bandf: 9000, decay: 0.16, sustain: 0, gain: 0.2, orbit: 1 };
const PEDAL = { s: 'white', hcutoff: 7000, decay: 0.035, sustain: 0, gain: 0.26, orbit: 1 };
const SNARE = { s: 'white', decay: 0.13, sustain: 0, hcutoff: 1500, cutoff: 8000, gain: 0.5, orbit: 1 };
const CRASH = { s: 'white', hcutoff: 4500, decay: 1.3, sustain: 0, gain: 0.26, orbit: 1 };
const SNAP = { s: 'white', bandf: 2500, bandq: 2, decay: 0.05, sustain: 0, gain: 0.85, room: 0.4, roomsize: 3, orbit: 2 };
const TOM = { s: 'sine', penv: 7, pdecay: 0.06, decay: 0.28, sustain: 0, gain: 0.8, orbit: 1 };
const TICK = { s: 'sine', note: midi('e7'), decay: 0.025, sustain: 0, gain: 0.4, orbit: 1 };
const TOCK = { ...TICK, note: midi('b6') };
const ROLL = { s: 'white', hcutoff: 1200, cutoff: 7000, decay: 0.06, sustain: 0, gain: 0.42, orbit: 1 };

const RIDE_BEAT = '1 ~ ~ 0.8 ~ 0.6 1 ~ ~ 0.8 ~ 0.6';

// ── The tune: sixteen bars in D minor ───────────────────────────────────────

const WALK = [
  'd2 f2 a2 g#2', 'g2 bb2 d3 bb2', 'a2 g2 e2 c#2', 'd2 a2 f2 d2/c#2',
  'd2 e2 f2 a2', 'bb2 a2 g#2 g2', 'a2 c#3 e3 c#3', 'd3 a2 f2 e2/eb2',
  'g2 bb2 d3 f3', 'e3 d3 bb2 g2', 'a2 f2 d2 e2', 'f2 a2 g2 f2',
  'e2 g2 bb2 d3', 'a2 e2 c#2 e2', 'd2 f2 bb2 a2', 'a2 g2 e2 c#2/c#2',
].map(walk);
const DM = ch('f3', 'a3', 'c4', 'e4'), GM = ch('f3', 'bb3', 'd4', 'a4'), A7 = ch('g3', 'c#4', 'f4', 'bb4'), BB = ch('ab3', 'd4', 'g4', 'c5'), EO = ch('g3', 'bb3', 'd4', 'e4');
const CHORDS = [DM, GM, A7, DM, DM, BB, A7, DM, GM, GM, DM, DM, EO, A7, DM, A7];
const COMP_A = c => `~ ~ ~ ~ ~ ${c} ~ ~ ~ ~ ~ ~`;
const COMP_B = c => `${c} ~ ~ ~ ~ ~ ~ ~ ${c} ~ ~ ~`;

const MELODY = [
  '~ ~ ~ ~ ~ a4 d5@2 e5 f5@3', 'd5@5 ~ ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ ~ g4 bb4@2 a4 e5@3', 'd5@2 a4@4 ~ ~ ~ ~ ~ ~',
  '~ ~ ~ f5@2 e5 d5@2 c5 a4@3', 'ab4@5 g4 f4@3 ~ ~ ~', '~ ~ e4 g4@2 bb4 c#5@2 e5 g5@3', 'f5@2 e5 d5@5 ~ ~ ~ ~',
];

function lounge() {
  const reply = ['~ ~ ~ ~ ~ ~ d5 ~ f5 a5 ~ ~', '~ ~ ~ ~ ~ ~ g5 ~ e5 d5 ~ ~', '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', '~ ~ a5 ~ ~ f5 ~ ~ d5 ~ ~ ~', '~ ~ ~ e5 ~ g5 bb5 ~ ~ ~ ~ ~', '~ ~ ~ c#5 ~ e5 bb5 ~ g5 ~ ~ ~', 'a5 ~ ~ ~ ~ ~ f5 ~ ~ ~ ~ ~', '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~'];
  const base = stack(
    tune(WALK, BASS),
    tune(CHORDS.map((c, i) => (i % 2 ? COMP_B(c) : COMP_A(c))), { ...VIBES, gain: 0.2 }),
    tune([...MELODY, ...rep(REST, 8)], TRUMPET),
    tune([...rep(REST, 8), ...reply], VIBES),
  );
  const rhythm = stack(
    hits(RIDE_BEAT, RIDE),
    hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', PEDAL),
    hits('x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~', SWISH),
    hits([...rep('~ ~ ~ 0.8 ~ ~ ~ ~ ~ 0.8 ~ 0.3', 7), '~ ~ ~ 0.8 ~ ~ 0.4 0.5 0.6 0.8 ~ 0.6'], BRUSH),
    hits('0.7 ~ ~ ~ ~ ~ 0.5 ~ ~ ~ ~ ~', KICK),
  );
  return { bpm: 96, bars: 16, stems: { base, rhythm } };
}

function sneak() {
  const line = [
    'd2 ~ ~ ~ ~ f2 ~ ~ a2 ~ ~ ~', 'g#2 ~ ~ ~ ~ g2 ~ ~ ~ ~ ~ ~', 'd2 ~ ~ ~ ~ f2 ~ ~ a2 ~ ~ ~', 'bb2 ~ a2 ~ ~ ~ ~ ~ ~ c#2 ~ ~',
    'g2 ~ ~ ~ ~ bb2 ~ ~ d3 ~ ~ ~', 'c#3 ~ ~ ~ ~ c3 ~ ~ ~ ~ ~ ~', 'd2 ~ ~ ~ ~ f2 ~ ~ e2 ~ ~ ~', 'a2 ~ g2 ~ ~ e2 ~ ~ c#2 ~ ~ ~',
  ];
  const answer = [
    REST, '~ ~ ~ ~ ~ ~ ~ ~ d5 f5 ~ d5', REST, '~ ~ ~ ~ ~ ~ e5 ~ bb4 a4 ~ ~',
    REST, '~ ~ ~ ~ ~ ~ ~ ~ g5 bb5 ~ g5', '~ ~ ~ a5 ~ ~ ~ ~ f5 ~ ~ ~', '~ ~ ~ ~ ~ ~ c#5 ~ e5 a5 ~ ~',
  ];
  const wink = [...rep(REST, 9), '~ ~ ~ ~ ~ ~ ab4 ~ ~ g4@3', REST, REST, REST, '~ ~ ~ ~ ~ ~ c5 ~ ~ bb4@3', 'a4@4 ~ ~ ~ ~ ~ ~ ~ ~', REST];
  const base = stack(tune(line, TIPTOE), tune(answer, PIZZ), tune([DM, REST, DM, REST, GM, REST, DM, A7].map(c => (c === REST ? REST : `${c} ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~`)), { ...VIBES, gain: 0.16 }), tune(wink, { ...TRUMPET, gain: 0.5 }));
  const rhythm = stack(
    hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', SNAP),
    hits('0.5 ~ ~ 0.3 ~ 0.3 0.5 ~ ~ 0.3 ~ 0.3', RIDE),
    hits('0.6 ~ ~ ~ ~ ~ ~ ~ 0.4 ~ ~ ~', KICK),
    hits([...rep(REST, 7), '~ ~ ~ ~ ~ ~ 0.3 0.4 0.5 0.7 ~ 0.9'], BRUSH),
  );
  const urgency = stack(
    hits('x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~', TICK), hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', TOCK),
    hits('0.5 0.3 0.4 0.5 0.3 0.4 0.5 0.3 0.4 0.5 0.3 0.4', PEDAL),
    tune(['~ ~ ~ ~ ~ [d5,g#5] ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ ~ [c#5,g5] ~ ~ ~ ~ ~ ~'], { ...BRASS, decay: 0.1, sustain: 0.2, gain: 0.26 }),
  );
  return { bpm: 104, bars: 16, stems: { base, rhythm, urgency } };
}

function tension() {
  const ost = ['d2 ~ d2 d2 ~ d2 d2 ~ d2 eb2 ~ d2', 'd2 ~ d2 d2 ~ d2 f2 ~ e2 eb2 ~ c#2'];
  const high = ['bb1 ~ bb1 bb1 ~ bb1 bb1 ~ bb1 b1 ~ bb1', 'a1 ~ a1 a1 ~ a1 c#2 ~ c2 b1 ~ a1'];
  const pads = [ch('d3', 'a3', 'f4'), ch('d3', 'g#3', 'f4'), ch('d3', 'g3', 'e4'), ch('c#3', 'g3', 'e4'), ch('d3', 'f3', 'bb3'), ch('e3', 'g3', 'bb3'), ch('c#3', 'g3', 'bb3'), ch('c#3', 'e3', 'a3')];
  const calls = [REST, '~ ~ ~ ~ ~ ~ ~ ~ ~ a4 ~ g#4', 'a4@6 ~ ~ ~ ~ ~ ~', REST, REST, '~ ~ ~ ~ ~ ~ ~ ~ ~ d5 ~ c#5', 'bb4@4 a4@6 ~ ~', REST];
  const base = stack(tune([...ost, ...ost, ...high, ...high], { ...TIPTOE, gain: 1.2 }), tune(pads.map(p => `${p}@12`), STRINGS), tune(calls, { ...TRUMPET, gain: 0.55 }), tune([...rep(REST, 3), '~ ~ ~ ~ ~ ~ e5 ~ g5 bb5 ~ ~', REST, REST, REST, '~ ~ ~ ~ ~ ~ c#5 ~ e5 g5 ~ ~'], VIBES));
  const rhythm = stack(
    hits('x ~ ~ ~ ~ ~ 0.7 ~ 0.5 ~ ~ ~', KICK),
    tune(['~ ~ ~ ~ ~ ~ ~ ~ ~ d2 ~ a1', '~ ~ ~ ~ ~ ~ d2 d2 c2 a1 ~ a1'], TOM),
    hits('~ ~ ~ 0.8 ~ 0.3 ~ ~ 0.3 0.8 ~ ~', BRUSH), hits(RIDE_BEAT, { ...RIDE, gain: 0.15 }),
  );
  const urgency = stack(
    hits('x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~', TICK), hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', TOCK),
    hits('0.6 0.3 0.5 0.6 0.3 0.5 0.6 0.3 0.5 0.6 0.3 0.5', PEDAL),
    tune(['~ ~ ~ [g#4,d5] ~ ~ ~ ~ [a4,eb5] ~ ~ ~'], { ...BRASS, decay: 0.1, sustain: 0.2, gain: 0.28 }),
  );
  return { bpm: 112, bars: 16, stems: { base, rhythm, urgency } };
}

function reveal() {
  const trem = p => rep(p, 12).join(' ');
  const base = stack(
    tune('d1 ~ d1 ~ ~ ~ d1 ~ d1 ~ ~ ~', HEART, 12),
    tune([ch('d4', 'g#4'), ch('d4', 'a4'), ch('eb4', 'a4'), ch('eb4', 'bb4'), ch('e4', 'bb4'), ch('e4', 'b4'), ch('f4', 'b4'), ch('c#4', 'g4')].map(trem), TREM),
    tune(['d2@12', 'd2@12', 'eb2@12', 'eb2@12', 'e2@12', 'e2@12', 'f2@12', 'c#2@12'], { ...STRINGS, cutoff: 500, gain: 0.32 }),
  );
  const swell = (a, b) => Array.from({ length: 36 }, (_, i) => (a + ((b - a) * i) / 35).toFixed(2)).join(' ');
  const rhythm = hits([swell(0.05, 0.25), swell(0.25, 0.6), swell(0.08, 0.3), swell(0.3, 0.7), swell(0.1, 0.35), swell(0.35, 0.75), swell(0.12, 0.45), swell(0.45, 0.95)], ROLL);
  return { bpm: 88, bars: 8, stems: { base, rhythm } };
}

function finale() {
  const riff = [
    '~ ~ d4 f4 ~ a4 ~ ~ d5 ~ ~ ~', 'c5 ~ a4 ~ ~ f4 ~ ~ ~ ~ ~ ~', '~ ~ d4 g4 ~ bb4 ~ ~ d5 ~ ~ ~', 'c#5 ~ bb4 ~ ~ g4 ~ ~ e4 ~ ~ ~',
    '~ ~ d4 f4 ~ a4 ~ ~ f5 ~ ~ ~', 'e5 ~ d5 ~ ~ c5 ~ ~ a4 ~ ~ ~', 'bb4 ~ ~ a4 ~ g4 ~ ~ e4 ~ ~ ~', 'f4 ~ d4 ~ ~ d4 ~ ~ ~ ~ ~ ~',
  ];
  const shout = c => `${c}@2 ~ ~ ~ ${c} ~ ~ ~ ~ ~ ~`;
  const solo = ['f5@3 d5@2 a4 ~ ~ d5 f5@3', 'e5@4 ~ c5 a4@3 ~ ~ ~', 'd5@3 bb4@2 g4 ~ ~ bb4 d5@3', 'c#5@2 e5 g5@4 ~ ~ ~ ~ ~', 'a5@4 f5@2 d5@3 ~ ~ ~', 'g5@3 e5@2 bb4 ~ ~ ~ ~ ~ ~', 'a4@2 c#5 e5@2 g5 bb5@3 a5@3', 'd5@6 ~ ~ ~ ~ ~ ~'];
  const chords = [DM, DM, GM, A7, DM, GM, A7, DM];
  const base = stack(
    tune([...WALK.slice(0, 4), ...WALK.slice(4, 8), ...WALK.slice(0, 4), ...WALK.slice(12, 16)], { ...BASS, decay: 0.3 }),
    tune([...riff, ...rep(REST, 8)], BRASS), tune([...riff, ...rep(REST, 8)], { ...BRASS, gain: 0.2 }, 12),
    tune([...rep(REST, 8), ...solo], { ...TRUMPET, gain: 0.8 }),
    tune([...rep(REST, 8), ...chords.map(shout)], { ...BRASS, gain: 0.2 }),
    tune(chords.map(COMP_A), { ...VIBES, gain: 0.18 }),
  );
  const rhythm = stack(
    hits(RIDE_BEAT, { ...RIDE, gain: 0.3 }), hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~', PEDAL),
    hits('0.8 ~ ~ 0.5 ~ ~ 0.8 ~ ~ 0.5 ~ ~', KICK),
    hits([...rep('~ ~ ~ 0.8 ~ ~ ~ ~ 0.4 0.8 ~ ~', 7), '~ ~ 0.4 0.8 ~ 0.5 0.6 0.7 0.8 1 ~ 1'], SNARE),
    hits(['x ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', ...rep(REST, 7)], CRASH),
  );
  return { bpm: 152, bars: 16, stems: { base, rhythm } };
}

export const TRACKS = { lounge, sneak, tension, reveal, finale };
