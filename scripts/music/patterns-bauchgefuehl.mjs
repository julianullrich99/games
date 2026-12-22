// Bauchgefühl show music, composed with Strudel patterns (dev-time only, see README.md).
//   node render.mjs --game bauchgefuehl
// One cycle = one bar; the stems of a track are played in sync by games/bauchgefuehl/client/sound.ts:
//   base – bass, organ, mallets · rhythm – drums and claps · urgency – fades in as the timer runs out
// Everything is in C, like the show's effects, so stamps and fanfares fit on top.
// The hook says the title: "BAUCH – ge – FÜHL" (long, short, long), C5 A4 E5. All tunes are original.

import { stack } from '@strudel/core';
import { mini } from '@strudel/mini';
import { midi } from './patterns.mjs';

const one = x => [].concat(x);
const bars = list => mini(one(list).length === 1 ? one(list)[0] : '<' + one(list).map(b => `[${b}]`).join(' ') + '>');
const rep = (x, n) => Array.from({ length: n }, () => x);
const ch = (...n) => `[${n.join(',')}]`;
const tune = (list, inst, shift = 0) => bars(list).fmap(n => ({ ...inst, note: midi(n) + shift }));
const hits = (list, inst) => bars(list).fmap(v => ({ ...inst, gain: (inst.gain ?? 1) * (v === 'x' ? 1 : Number(v)) }));
/** Lazy sixteenths: every second one comes late (share of an eighth) */
const swing = (pat, amount) => pat.swingBy(amount, 8);
const _ = rep('~', 16).join(' ');

// ── Instruments ─────────────────────────────────────────────────────────────

// The rubber band: a round note that bends up into its pitch, with a filter that says "bwow"
const RUBBER = { s: 'triangle', penv: -3, pattack: 0.045, pdecay: 0.01, psustain: 0, cutoff: 520, resonance: 6, lpenv: 2.4, lpattack: 0.03, lpdecay: 0.14, lpsustain: 0.1, attack: 0.006, decay: 0.24, sustain: 0.5, release: 0.05, gain: 1.35, orbit: 1 };
const GROWL = { s: 'sawtooth', cutoff: 320, resonance: 8, lpenv: 3.2, lpattack: 0.01, lpdecay: 0.12, lpsustain: 0.05, attack: 0.004, decay: 0.2, sustain: 0.4, release: 0.04, gain: 0.55, orbit: 1 };
const ORGAN = { s: 'sine', fmi: 0.9, fmh: 2, attack: 0.006, decay: 0.05, sustain: 0.8, release: 0.04, vib: 6, vibmod: 0.08, gain: 0.3, pan: 0.36, room: 0.12, roomsize: 2, orbit: 2 };
const ORGAN_LONG = { ...ORGAN, attack: 0.05, release: 0.2, gain: 0.17 };
const MARIMBA = { s: 'sine', fmi: 1.7, fmh: 4, fmdecay: 0.035, fmsustain: 0, attack: 0.002, decay: 0.3, sustain: 0, gain: 0.85, pan: 0.6, room: 0.2, roomsize: 3, orbit: 2 };
const WOOD = { ...MARIMBA, fmh: 3, decay: 0.16, gain: 0.5, pan: 0.3 };
const VIBES = { s: 'sine', fmi: 0.6, fmh: 4, fmdecay: 0.1, fmsustain: 0, attack: 0.002, decay: 1.2, sustain: 0, release: 0.4, gain: 0.55, room: 0.35, roomsize: 3, orbit: 2 };
const GLOCK = { s: 'sine', fmi: 1.1, fmh: 3.5, fmdecay: 0.05, fmsustain: 0, decay: 0.6, sustain: 0, gain: 0.28, pan: 0.7, room: 0.35, roomsize: 3, orbit: 2 };
const CLAV = { s: 'pulse', pw: 0.2, cutoff: 2400, lpenv: 1.4, lpdecay: 0.05, hcutoff: 300, decay: 0.09, sustain: 0.03, release: 0.03, gain: 0.34, pan: 0.68, orbit: 1 };
const BRASS = { s: 'supersaw', unison: 5, detune: 0.13, spread: 0.7, cutoff: 1500, lpenv: 2, lpattack: 0.02, lpdecay: 0.18, lpsustain: 0.4, attack: 0.012, decay: 0.12, sustain: 0.5, release: 0.07, gain: 0.36, room: 0.18, roomsize: 2, orbit: 2 };
const DRONE = { s: 'supersaw', unison: 5, detune: 0.18, spread: 0.9, cutoff: 480, attack: 0.5, sustain: 1, release: 0.9, gain: 0.26, room: 0.4, roomsize: 4, orbit: 2 };
const PIZZ = { s: 'triangle', cutoff: 1700, attack: 0.003, decay: 0.13, sustain: 0, release: 0.04, gain: 0.8, pan: 0.4, orbit: 1 };

const KICK = { s: 'sbd', decay: 0.36, penv: 28, gain: 1, orbit: 1 };
const CLAP = { s: 'white', bandf: 1350, bandq: 1.1, attack: 0.003, decay: 0.14, sustain: 0, gain: 0.95, room: 0.22, roomsize: 2, orbit: 2 };
const SLAP = { ...CLAP, bandf: 1900, decay: 0.06, gain: 0.55 };
const SNAP = { s: 'white', bandf: 2700, bandq: 2.2, decay: 0.045, sustain: 0, gain: 0.8, room: 0.3, roomsize: 2, orbit: 2 };
const HAT = { s: 'white', hcutoff: 8500, decay: 0.028, sustain: 0, gain: 0.26, orbit: 1 };
const OHAT = { s: 'white', hcutoff: 7500, decay: 0.18, sustain: 0, gain: 0.2, orbit: 1 };
const SHAKER = { s: 'white', hcutoff: 5200, cutoff: 12000, attack: 0.012, decay: 0.045, sustain: 0, gain: 0.26, orbit: 1 };
const BONGO_HI = { s: 'sine', note: midi('a4'), penv: 5, pdecay: 0.03, decay: 0.09, sustain: 0, gain: 0.5, orbit: 1 };
const BONGO_LO = { ...BONGO_HI, note: midi('e4'), decay: 0.14 };
const TOM = { s: 'sine', penv: 8, pdecay: 0.07, decay: 0.3, sustain: 0, gain: 0.8, orbit: 1 };
const BLOCK = { s: 'sine', note: midi('g6'), fmi: 1, fmh: 1.5, decay: 0.03, sustain: 0, gain: 0.5, orbit: 1 };
const BLOCK_LO = { ...BLOCK, note: midi('d6') };
const HEART = { s: 'sine', penv: 6, pdecay: 0.05, decay: 0.26, sustain: 0, gain: 1.2, orbit: 1 };
const CRASH = { s: 'white', hcutoff: 5000, decay: 1.1, sustain: 0, gain: 0.2, orbit: 1 };

const eighths = rep('0.45 ~ 1 ~', 4).join(' ');
const sixteenths = rep('1 0.4 0.7 0.4', 4).join(' ');
const back = '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~';

// ── The hook ────────────────────────────────────────────────────────────────

const H1 = 'c5 ~ ~ a4 ~ ~ e5 ~ ~ ~ d5 ~ c5 ~ ~ ~';
const H2 = 'c5 ~ ~ a4 ~ ~ g4 ~ ~ ~ a4 ~ ~ ~ ~ ~';
const H3 = 'c5 ~ ~ a4 ~ ~ f5 ~ ~ ~ e5 ~ c5 ~ d5 ~';
const H4 = 'eb5 ~ d5 ~ c5 ~ a4 ~ g4 ~ ~ ~ ~ ~ ~ ~';
const H4_UP = 'd5 ~ ~ e5 ~ ~ g5 ~ ~ ~ ~ ~ a5 ~ b5 ~';

// ── calm: Ronny explains, everyone ponders. Tiptoe funk with an organ ───────
// Base alone carries the explanation; the rhythm joins when the timer starts.

function calm() {
  const bass = [
    'c2 ~ ~ ~ ~ ~ c3 ~ ~ ~ g2 ~ a2 ~ ~ ~', 'c2 ~ ~ ~ ~ ~ c3 ~ ~ ~ bb2 ~ g2 ~ e2 ~',
    'f2 ~ ~ ~ ~ ~ f3 ~ ~ ~ c3 ~ d3 ~ ~ ~', 'f2 ~ ~ ~ ~ ~ eb3 ~ ~ ~ c3 ~ a2 ~ f2 ~',
    'a1 ~ ~ ~ ~ ~ a2 ~ ~ ~ e2 ~ g2 ~ ~ ~', 'd2 ~ ~ ~ ~ ~ d3 ~ ~ ~ a2 ~ c3 ~ ~ ~',
    'd2 ~ ~ ~ ~ ~ a2 ~ ~ ~ d3 ~ c3 ~ a2 ~', 'g1 ~ ~ ~ ~ ~ g2 ~ ~ ~ a2 ~ b2 ~ ~ ~',
  ];
  const C = ch('bb3', 'e4', 'g4'), F = ch('a3', 'eb4', 'g4'), Am = ch('g3', 'c4', 'e4'), D = ch('f#3', 'c4', 'e4'), Dm = ch('f3', 'c4', 'e4'), G = ch('f3', 'c4', 'd4');
  const organ = [C, C, F, F, Am, D, Dm, G].map((c, i) => (i % 2 ? `~ ~ ~ ~ ${c} ~ ~ ~ ~ ~ ${c} ~ ~ ~ ~ ~` : `~ ~ ~ ~ ${c} ~ ~ ${c} ~ ~ ~ ~ ~ ~ ~ ~`));
  const mallet = [
    _, _, _, _, _, _, _, 'g4 ~ a4 ~ b4 ~ d5 ~ ~ ~ ~ ~ ~ ~ ~ ~',
    H1, H2, H3, H4, 'c5 ~ ~ e5 ~ ~ a5 ~ ~ ~ g5 ~ e5 ~ ~ ~', 'f#5 ~ ~ e5 ~ ~ d5 ~ ~ ~ ~ ~ ~ ~ ~ ~', 'f5 ~ ~ e5 ~ ~ d5 ~ ~ ~ c5 ~ a4 ~ ~ ~', _,
  ];
  const vibes = [
    'g5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ ~ ~ ~ ~ e5 ~ ~ ~ ~ ~ ~ ~', 'a5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ ~ ~ ~ ~ eb5 ~ ~ ~ ~ ~ ~ ~',
    'e5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', '~ ~ ~ ~ ~ ~ ~ ~ f#5 ~ ~ ~ ~ ~ ~ ~', 'a5 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', _, ...rep(_, 7), '~ ~ ~ ~ d5 ~ ~ ~ f5 ~ ~ ~ g5 ~ ~ ~',
  ];
  const base = stack(tune(bass, RUBBER), tune(organ, ORGAN), tune(mallet, MARIMBA), tune(vibes, VIBES), hits('~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~', { ...SNAP, gain: 0.4 }));
  const rhythm = stack(
    hits(['x ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ 0.6 ~ ~ ~ x ~ ~ ~ ~ ~'], KICK),
    hits([back, back, back, '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ ~ 0.5'], CLAP),
    hits(sixteenths, SHAKER),
    hits(['~ ~ ~ 0.7 ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~', '~ ~ ~ 0.7 ~ ~ ~ ~ ~ x ~ x ~ ~ ~ ~'], BONGO_HI),
    hits('~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ x ~', BONGO_LO),
  );
  const urgency = stack(
    hits(rep('x 0.5', 8).join(' '), HAT),
    hits('x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', BLOCK), hits('~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~', BLOCK_LO),
    tune(['c4', 'c4', 'c4', 'c4', 'a3', 'a3', 'd4', 'g3'].map(n => rep(`${n} ${n}`, 8).join(' ')), { ...PIZZ, gain: 0.5 }, 12),
    hits('~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x x', SLAP),
  );
  return { bpm: 104, bars: 16, stems: { base: swing(base, 0.24), rhythm: swing(rhythm, 0.24), urgency: swing(urgency, 0.24) } };
}

// ── blitz: quick, breathless, claps everywhere ──────────────────────────────

function blitz() {
  const B = {
    c: 'c2 ~ c3 ~ c2 ~ ~ g2 ~ bb2 ~ g2 c3 ~ bb2 g2', f: 'f2 ~ f3 ~ f2 ~ ~ c3 ~ eb3 ~ c3 f3 ~ eb3 c3',
    ab: 'ab1 ~ ab2 ~ ab1 ~ ~ eb2 ~ gb2 ~ eb2 ab2 ~ gb2 eb2', g: 'g1 ~ g2 ~ g1 ~ ~ d2 ~ f2 ~ d2 g2 ~ a2 b2',
  };
  const V = { c: ch('bb3', 'eb4', 'g4'), f: ch('a3', 'eb4', 'g4'), ab: ch('c4', 'eb4', 'gb4'), g: ch('b3', 'f4', 'a4') };
  const prog = ['c', 'c', 'f', 'f', 'c', 'c', 'ab', 'g'];
  const clav = prog.map(p => `~ ~ ${V[p]} ~ ~ ${V[p]} ~ ${V[p]} ~ ~ ${V[p]} ~ ~ ${V[p]} ~ ~`);
  const run = [
    'c5 ~ c5 eb5 ~ c5 ~ g4 ~ ~ bb4 ~ c5 ~ ~ ~', _, 'f5 ~ f5 g5 ~ f5 ~ eb5 ~ ~ c5 ~ eb5 ~ ~ ~', _,
    'c5 ~ c5 eb5 ~ c5 ~ g5 ~ ~ f5 ~ eb5 ~ c5 ~', _, 'eb5 ~ ~ gb5 ~ ~ ab5 ~ ~ gb5 ~ ~ eb5 ~ ~ ~', 'd5 ~ f5 ~ g5 ~ b5 ~ ~ ~ ~ ~ ~ ~ ~ ~',
  ];
  const reply = [_, '~ ~ g5 g5 ~ eb5 ~ c5 ~ ~ ~ ~ ~ ~ ~ ~', _, '~ ~ a5 a5 ~ g5 ~ eb5 ~ ~ ~ ~ ~ ~ ~ ~', _, '~ ~ g5 g5 ~ bb5 ~ c6 ~ ~ ~ ~ ~ ~ ~ ~', _, '~ ~ ~ ~ ~ ~ ~ ~ g5 a5 b5 c6 d6 ~ ~ ~'];
  const stabs = prog.map((p, i) => (i % 4 === 3 ? `~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ${V[p]} ~ ${V[p]} ~ ~ ~` : _));
  const base = stack(
    tune(prog.map(p => B[p]), RUBBER), tune(prog.map(p => B[p]), GROWL),
    tune(clav, CLAV), tune([...run, ...rep(_, 8)], MARIMBA), tune([...reply, ...rep(_, 8)], WOOD),
    tune([...rep(_, 8), ...run], { ...ORGAN, gain: 0.42, pan: 0.42 }), tune([...rep(_, 8), ...reply], MARIMBA), tune([...rep(_, 8), ...run], { ...WOOD, pan: 0.62 }, 12),
    tune([...rep(_, 8), ...stabs], BRASS),
  );
  const rhythm = stack(
    hits(['x ~ ~ ~ ~ ~ x ~ x ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~ ~ ~'], KICK),
    hits([back, '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ x ~', back, '~ ~ ~ ~ x ~ ~ 0.6 ~ 0.6 ~ ~ x ~ x x'], CLAP),
    hits(eighths, HAT), hits(sixteenths, SHAKER), hits('~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~', OHAT),
    hits('~ ~ ~ x ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~', BONGO_HI), hits('~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~ ~', BONGO_LO),
  );
  const urgency = stack(
    hits(rep('x', 16).join(' '), HAT),
    hits(rep('x ~', 8).join(' '), BLOCK),
    hits('~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~', SLAP),
    tune(prog.map(p => { const v = V[p]; return `${v} ~ ~ ${v} ~ ~ ${v} ~ ~ ~ ~ ~ ~ ~ ~ ~`; }), { ...BRASS, gain: 0.26 }, 12),
    tune(['g2 ~ ~ ~ g2 ~ ~ ~ g2 ~ g2 ~ g2 g2 g2 g2'], { ...TOM, gain: 0.5 }),
  );
  return { bpm: 132, bars: 16, stems: { base, rhythm, urgency } };
}

// ── reveal: a heartbeat under a held breath, tiptoeing mallets ──────────────

function reveal() {
  const base = stack(
    tune([ch('c3', 'g3', 'bb3', 'eb4'), ch('c3', 'ab3', 'd4'), ch('c3', 'a3', 'eb4'), ch('b2', 'f3', 'ab3', 'd4')].flatMap(c => [c, c]), DRONE),
    tune([
      'c4 ~ ~ ~ ~ ~ eb4 ~ ~ ~ ~ ~ g4 ~ ~ ~', '~ ~ f#4 ~ ~ ~ g4 ~ ~ ~ ~ ~ ~ ~ ~ ~', 'c4 ~ ~ ~ ~ ~ d4 ~ ~ ~ ~ ~ ab4 ~ ~ ~', '~ ~ g4 ~ ~ ~ f4 ~ ~ ~ ~ ~ ~ ~ ~ ~',
      'c4 ~ ~ ~ ~ ~ eb4 ~ ~ ~ ~ ~ a4 ~ ~ ~', '~ ~ ab4 ~ ~ ~ a4 ~ ~ ~ ~ ~ c5 ~ ~ ~', 'd5 ~ ~ ~ ~ ~ b4 ~ ~ ~ ~ ~ ab4 ~ ~ ~', 'f4 ~ ~ ~ g4 ~ ~ ~ ab4 ~ ~ ~ b4 ~ ~ ~',
    ], PIZZ, 12),
    tune(['~ ~ ~ ~ ~ ~ ~ ~ g5 ~ ~ ~ ~ ~ ~ ~', _, '~ ~ ~ ~ ~ ~ ~ ~ ab5 ~ ~ ~ ~ ~ ~ ~', _, '~ ~ ~ ~ ~ ~ ~ ~ a5 ~ ~ ~ ~ ~ ~ ~', _, '~ ~ ~ ~ ~ ~ ~ ~ b5 ~ ~ ~ ~ ~ ~ ~', _], VIBES),
    tune('c2 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~', { ...RUBBER, gain: 0.8, decay: 0.7 }),
  );
  const rhythm = stack(
    tune('c2 ~ ~ c2 ~ ~ ~ ~ c2 ~ ~ c2 ~ ~ ~ ~', HEART),
    hits('~ ~ 0.5 ~ ~ ~ 1 ~ ~ ~ 0.5 ~ ~ ~ 1 ~', SHAKER),
    hits(['~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ x ~ ~ ~'], { ...SNAP, gain: 0.5 }),
    hits([...rep(_, 7), '~ ~ ~ ~ 0.3 ~ 0.4 ~ 0.5 0.5 0.6 0.6 0.7 0.8 0.9 1'], { ...BONGO_LO, gain: 0.4 }),
  );
  return { bpm: 100, bars: 8, stems: { base, rhythm } };
}

// ── finale: the last round, everything counts double ────────────────────────

function finale() {
  const B = {
    c: 'c2 ~ ~ c3 ~ ~ c2 ~ eb2 ~ e2 ~ g2 ~ a2 ~', a: 'a1 ~ ~ a2 ~ ~ a1 ~ c2 ~ c#2 ~ e2 ~ g2 ~',
    d: 'd2 ~ ~ d3 ~ ~ d2 ~ f2 ~ f#2 ~ a2 ~ c3 ~', g: 'g1 ~ ~ g2 ~ ~ g1 ~ bb1 ~ b1 ~ d2 ~ f2 ~',
  };
  const V = { c: ch('bb3', 'e4', 'a4'), a: ch('g3', 'c#4', 'f#4'), d: ch('c4', 'f#4', 'b4'), g: ch('b3', 'f4', 'a4') };
  const prog = ['c', 'c', 'a', 'a', 'd', 'g', 'c', 'g'];
  const lead = [
    'c5 ~ ~ a4 ~ ~ e5 ~ ~ ~ d5 ~ c5 ~ a4 ~', _, 'c#5 ~ ~ a4 ~ ~ g5 ~ ~ ~ e5 ~ c#5 ~ a4 ~', _,
    'd5 ~ ~ a4 ~ ~ f#5 ~ ~ ~ e5 ~ d5 ~ ~ ~', 'd5 ~ ~ b4 ~ ~ f5 ~ ~ ~ d5 ~ b4 ~ ~ ~', 'c5 ~ ~ a4 ~ ~ e5 ~ ~ ~ g5 ~ ~ ~ ~ ~', 'g5 ~ ~ f5 ~ ~ d5 ~ b4 ~ ~ ~ ~ ~ ~ ~',
  ];
  const echo = [_, '~ ~ ~ ~ e5 ~ g5 ~ a5 ~ ~ ~ ~ ~ ~ ~', _, '~ ~ ~ ~ e5 ~ g5 ~ a5 ~ bb5 ~ a5 ~ ~ ~', _, _, _, '~ ~ ~ ~ ~ ~ ~ ~ ~ ~ g5 a5 b5 ~ ~ ~'];
  const base = stack(
    tune(prog.map(p => B[p]), RUBBER), tune(prog.map(p => B[p]), GROWL),
    tune(prog.map(p => `~ ~ ~ ~ ${V[p]} ~ ~ ${V[p]} ~ ~ ~ ~ ${V[p]} ~ ~ ~`), { ...ORGAN, gain: 0.34 }),
    tune([...lead, ...rep(_, 8)], { ...ORGAN, gain: 0.5, pan: 0.5 }), tune([...lead, ...lead], MARIMBA),
    tune([...rep(_, 8), ...lead], { ...BRASS, gain: 0.42 }), tune([...echo, ...echo], GLOCK, 12), tune([...echo, ...echo], WOOD),
    tune(prog.map((p, i) => (i % 2 ? `~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ${V[p]} ~` : _)), BRASS),
  );
  const fill = '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x 0.6 0.8 x';
  const rhythm = stack(
    hits('x ~ ~ ~ x ~ ~ ~ x ~ ~ ~ x ~ ~ ~', KICK), hits([...rep(back, 7), fill], CLAP),
    hits(eighths, OHAT), hits(sixteenths, SHAKER),
    hits(['x', ...rep('~', 7)], CRASH),
    tune([...rep(_, 7), '~ ~ ~ ~ ~ ~ ~ ~ c3 ~ c3 ~ g2 ~ e2 ~'], TOM),
  );
  const urgency = stack(
    hits(rep('x 0.6', 8).join(' '), HAT), hits(rep('x ~', 8).join(' '), BLOCK), hits(rep('~ ~ x ~', 4).join(' '), SLAP),
    tune(prog.map(p => { const v = V[p]; return `${v} ~ ~ ${v} ~ ~ ${v} ~ ~ ${v} ~ ~ ${v} ~ ~ ~`; }), { ...BRASS, gain: 0.27 }, 12),
    tune('c3 ~ ~ ~ c3 ~ ~ ~ c3 ~ c3 ~ c3 c3 c3 c3', { ...TOM, gain: 0.5 }),
  );
  return { bpm: 122, bars: 16, stems: { base, rhythm, urgency } };
}

// ── party: opening, standings, awards. The hook with the whole band ─────────

function party() {
  const bass = [
    'c2 ~ ~ c3 ~ ~ g2 ~ a2 ~ ~ g2 ~ ~ e2 ~', 'a1 ~ ~ a2 ~ ~ e2 ~ g2 ~ ~ a2 ~ ~ g2 ~', 'f2 ~ ~ f3 ~ ~ c3 ~ d3 ~ ~ c3 ~ ~ a2 ~', 'g1 ~ ~ g2 ~ ~ d2 ~ f2 ~ ~ g2 ~ a2 b2 ~',
  ];
  const V = [ch('g3', 'c4', 'e4'), ch('g3', 'c4', 'e4'), ch('a3', 'c4', 'g4'), ch('a3', 'd4', 'f4')];
  const bridge = ['a5 ~ ~ g5 ~ ~ e5 ~ ~ ~ c5 ~ e5 ~ ~ ~', 'g5 ~ ~ e5 ~ ~ d5 ~ ~ ~ c5 ~ ~ ~ ~ ~', 'a5 ~ ~ g5 ~ ~ f5 ~ ~ ~ c5 ~ f5 ~ ~ ~', 'g5 ~ g5 ~ ~ f5 ~ d5 ~ ~ b4 ~ d5 ~ ~ ~'];
  const lead = [H1, H2, H3, H4_UP, H1, H2, H3, 'd5 ~ e5 ~ d5 ~ b4 ~ g4 ~ ~ ~ ~ ~ ~ ~'];
  const base = stack(
    tune(bass, RUBBER), tune(V.map(c => `~ ~ ~ ~ ${c} ~ ~ ${c} ~ ~ ${c} ~ ${c} ~ ~ ~`), { ...ORGAN, gain: 0.36 }),
    tune(V.map(c => `${c} ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~`), ORGAN_LONG),
    tune([...lead, ...bridge, ...lead.slice(4)], MARIMBA), tune([...rep(_, 4), ...lead.slice(4), ...rep(_, 4), ...lead.slice(4)], { ...BRASS, gain: 0.34 }),
    tune([...rep(_, 8), ...bridge, ...rep(_, 4)], { ...ORGAN, gain: 0.4, pan: 0.5 }), tune([...rep(_, 12), ...lead.slice(4)], GLOCK, 12),
  );
  const rhythm = stack(
    hits(['x ~ ~ ~ ~ ~ x ~ x ~ ~ ~ ~ ~ ~ ~', 'x ~ ~ ~ ~ ~ x ~ ~ ~ x ~ ~ ~ ~ ~'], KICK), hits([back, back, back, '~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ ~ x ~ x x'], CLAP),
    hits(sixteenths, SHAKER), hits(eighths, HAT),
    hits('~ ~ ~ 0.8 ~ ~ ~ ~ ~ x ~ x ~ ~ ~ ~', BONGO_HI), hits('~ ~ ~ ~ ~ ~ ~ x ~ ~ ~ ~ ~ ~ x ~', BONGO_LO),
  );
  return { bpm: 116, bars: 16, stems: { base: swing(base, 0.2), rhythm: swing(rhythm, 0.2) } };
}

export const TRACKS = { calm, blitz, reveal, finale, party };
