// Renders the Strudel patterns in patterns.mjs to seamless MP3 loops for Spruchreif.
// Dev-time only: Strudel/superdough (AGPL) run in headless Chromium and never ship;
// only the rendered audio in games/spruchreif/music/ does. See README.md.
//
//   cd scripts/music && npm install && node render.mjs [--game <id>] [--preview <dir>] [track ...]
//   --game <id>: patterns-<id>.mjs -> games/<id>/music (default: Spruchreif)
//
// Each stem is rendered for two loop lengths; the second loop already carries the tails
// of the first, so it loops seamlessly. The file holds that loop with PAD seconds of
// wrap-around audio before and after, so a decoder's start delay can't open a gap. The
// manifest says where the loop starts inside the decoded file (measured in Chromium).

import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { Mp3Encoder } from '@breezystack/lamejs';
import { mkdirSync, writeFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';

const HERE = dirname(fileURLToPath(import.meta.url));
const SR = 44100;
const PAD = 0.25;
const KBPS = { base: 96, rhythm: 80, urgency: 64 };
const STEREO = { base: true, rhythm: false, urgency: false };
const TARGET_RMS = 0.12; // all stems of a track together
const PEAK = 0.95;

const args = process.argv.slice(2);
const pi = args.indexOf('--preview');
const previewDir = pi >= 0 ? resolve(args[pi + 1]) : null;
if (pi >= 0) args.splice(pi, 2);
// --game ID: patterns-ID.mjs → games/ID/music (default: Spruchreif, patterns.mjs)
const gi = args.indexOf('--game');
const GAME = gi >= 0 ? args.splice(gi, 2)[1] : 'spruchreif';
if (!/^[a-z0-9-]+$/.test(GAME)) throw new Error(`bad --game ${GAME}`);
const PATTERNS = GAME === 'spruchreif' ? './patterns.mjs' : `./patterns-${GAME}.mjs`;
const OUT = resolve(HERE, `../../games/${GAME}/music`);

function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const root = join(homedir(), '.cache/ms-playwright');
  for (const d of existsSync(root) ? readdirSync(root).sort().reverse() : []) {
    const p = join(root, d, 'chrome-headless-shell-linux64/chrome-headless-shell');
    if (d.startsWith('chromium_headless_shell') && existsSync(p)) return p;
  }
  return undefined; // let playwright-core find its own
}

const ENTRY = `
import { TRACKS } from '${PATTERNS}';
import { setAudioContext, registerSynthSounds, initAudio, superdough, resetGlobalEffects, setSuperdoughAudioController } from 'superdough';

const b64 = f32 => { const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

window.info = () => Object.fromEntries(Object.entries(TRACKS).map(([id, f]) => { const t = f(); return [id, { bpm: t.bpm, bars: t.bars, stems: Object.keys(t.stems) }]; }));

window.renderStem = async (id, stem, sr, pad) => {
  const t = TRACKS[id]();
  const loop = Math.round(t.bars * 240 / t.bpm * sr);           // samples per loop
  const cps = t.bars / (loop / sr);                               // cycles (bars) per second, sample-exact
  const ctx = new OfflineAudioContext(2, loop * 2, sr);
  setAudioContext(ctx);
  resetGlobalEffects();
  setSuperdoughAudioController(null); // rebuilt for the new context
  registerSynthSounds();
  await initAudio({});
  const haps = t.stems[stem].queryArc(0, t.bars * 2).filter(h => h.hasOnset());
  for (const h of haps) await superdough(h.value, h.whole.begin.valueOf() / cps, h.duration.valueOf() / cps, cps, h.whole.begin.valueOf());
  const buf = await ctx.startRendering();
  const p = Math.round(pad * sr);
  return [0, 1].map(c => {
    const d = buf.getChannelData(c), out = new Float32Array(loop + 2 * p);
    out.set(d.subarray(loop - p, loop * 2), 0);            // pad + loop 2
    out.set(d.subarray(loop, loop + p), loop + p);         // wrap: start of loop 2 again
    return b64(out);
  }).concat([loop, haps.length]);
};

// Where does the original sample 0 land in the decoded file?
window.findDelay = async (mp3, ref, sr) => {
  const ctx = new OfflineAudioContext(1, sr, sr);
  const buf = await ctx.decodeAudioData(unb64(mp3).buffer);
  const d = buf.getChannelData(0);
  const r = new Float32Array(unb64(ref).buffer);
  // normalised cross-correlation over ~0.7 s
  let best = -2, bestLag = 0;
  const from = 3000, n = Math.min(30000, r.length - from);
  let rr = 0;
  for (let i = from; i < from + n; i++) rr += r[i] * r[i];
  for (let lag = 0; lag < 4000; lag++) {
    let s = 0, dd = 0;
    for (let i = from; i < from + n; i++) { const v = d[i + lag] ?? 0; s += v * r[i]; dd += v * v; }
    const c = s / Math.sqrt(rr * dd + 1e-12);
    if (c > best) { best = c; bestLag = lag; }
  }
  return { lag: bestLag, corr: best, decodedLength: buf.length, rate: buf.sampleRate };
};
`;

const f32 = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

function toI16(a, g) {
  const o = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = Math.max(-32768, Math.min(32767, Math.round(a[i] * g * 32767)));
  return o;
}

function mp3(chans, kbps, stereo, gain) {
  const L = toI16(stereo ? chans[0] : mix(chans), gain);
  const R = stereo ? toI16(chans[1], gain) : null;
  const enc = new Mp3Encoder(stereo ? 2 : 1, SR, kbps);
  const parts = [];
  for (let i = 0; i < L.length; i += 1152) parts.push(stereo ? enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)) : enc.encodeBuffer(L.subarray(i, i + 1152)));
  parts.push(enc.flush());
  return Buffer.concat(parts.map(p => Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
}

const mix = ch => { const o = new Float32Array(ch[0].length); for (let i = 0; i < o.length; i++) o[i] = (ch[0][i] + ch[1][i]) / 2; return o; };

const bundle = await build({ stdin: { contents: ENTRY, resolveDir: HERE, loader: 'js' }, bundle: true, format: 'iife', write: false, logLevel: 'error' });
const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage();
page.on('pageerror', e => console.error('[page]', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('[console]', m.text()); });
// AudioWorklets need a secure context: serve a blank page from localhost
await page.route('http://localhost/render', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>render</title>' }));
await page.goto('http://localhost/render');
await page.addScriptTag({ content: bundle.outputFiles[0].text });

const info = await page.evaluate(() => window.info());
const ids = args.length ? args : Object.keys(info);
mkdirSync(OUT, { recursive: true });
const manifestPath = join(OUT, 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { tracks: {} };
manifest.pad = PAD;

for (const id of ids) {
  const t = info[id];
  const stems = {};
  let loop = 0;
  for (const stem of t.stems) {
    const [l, r, n, haps] = await page.evaluate(([a, b, c, d]) => window.renderStem(a, b, c, d), [id, stem, SR, PAD]);
    stems[stem] = [f32(l), f32(r)];
    loop = n;
    console.log(`${id}/${stem}: ${haps} notes`);
  }
  // One gain per track keeps the balance between stems
  const len = stems.base[0].length;
  let sq = 0, peak = 0;
  for (let i = 0; i < len; i++) {
    for (const c of [0, 1]) {
      let v = 0;
      for (const s of Object.values(stems)) v += s[c][i];
      sq += v * v; peak = Math.max(peak, Math.abs(v));
    }
  }
  const rms = Math.sqrt(sq / (len * 2));
  const gain = Math.min(TARGET_RMS / rms, PEAK / peak);
  console.log(`${id}: rms ${rms.toFixed(3)} peak ${peak.toFixed(3)} -> gain ${gain.toFixed(2)}${gain === PEAK / peak ? ' (peak-limited)' : ''}`);
  const files = {};
  for (const [stem, ch] of Object.entries(stems)) {
    const data = mp3(ch, KBPS[stem], STEREO[stem], gain);
    const file = `${id}-${stem}.mp3`;
    writeFileSync(join(OUT, file), data);
    const ref = STEREO[stem] ? ch[0] : mix(ch);
    const scaled = new Float32Array(ref.length);
    for (let i = 0; i < ref.length; i++) scaled[i] = ref[i] * gain;
    const { lag, corr, decodedLength } = await page.evaluate(([m, r, s]) => window.findDelay(m, r, s), [data.toString('base64'), b64(scaled.subarray(0, 40000)), SR]);
    files[stem] = { file, start: +((PAD * SR + lag) / SR).toFixed(6), v: createHash('sha1').update(data).digest('hex').slice(0, 10) };
    console.log(`  ${file}: ${(data.length / 1024).toFixed(0)} KB, decoder delay ${lag} samples (match ${corr.toFixed(3)}), decoded ${decodedLength} vs ${len}`);
  }
  manifest.tracks[id] = { bpm: t.bpm, bars: t.bars, loop: +(loop / SR).toFixed(6), stems: files };

  if (previewDir) {
    // ~20 s: base, then rhythm (if any) fades in, then urgency, short fade-out
    mkdirSync(previewDir, { recursive: true });
    const p = Math.round(PAD * SR), n = 20 * SR;
    const out = [new Float32Array(n), new Float32Array(n)];
    const env = (stem, i) => {
      const s = i / SR;
      const fin = stem === 'base' ? 1 : stem === 'rhythm' ? Math.min(1, Math.max(0, (s - 4) / 1.5)) : Math.min(1, Math.max(0, (s - 12) / 1));
      return fin * Math.min(1, (n - i) / (1.5 * SR));
    };
    for (const [stem, ch] of Object.entries(stems)) {
      for (let i = 0; i < n; i++) {
        const k = p + (i % loop), e = env(stem, i) * gain;
        out[0][i] += ch[0][k] * e; out[1][i] += ch[1][k] * e;
      }
    }
    writeFileSync(join(previewDir, `${id}.mp3`), mp3(out, 128, true, 1));
  }
}

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
await browser.close();
console.log('wrote', manifestPath);
