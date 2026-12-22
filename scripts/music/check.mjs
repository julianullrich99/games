// Measures the rendered loops of a game as a browser decodes them: loudness, peaks, clipping, seams.
//   node check.mjs [--game <id>]     (exit code 1 if something is off)
//
// seam:  the player jumps from the loop's end back to its start. The file goes on for 0.25 s after
//        the end with the same music, so both places should sound the same: the difference between
//        them at the jump is the click, in dB. MP3 is lossy, so it is never quite zero.
// sealed: the same after the client's 6 ms blend towards the audio before the start (see seal() in
//        games/bauchgefuehl/client/sound.ts); this one has to be below -60 dB.
// match: how alike the 0.2 s after both places are (1 = the same).
import { chromium } from 'playwright-core';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const gi = process.argv.indexOf('--game');
const DIR = resolve(dirname(fileURLToPath(import.meta.url)), `../../games/${gi > 0 ? process.argv[gi + 1] : 'spruchreif'}/music`);
const root = join(homedir(), '.cache/ms-playwright');
const chrome = process.env.CHROME ?? (existsSync(root) ? readdirSync(root).sort().reverse() : [])
  .map(d => join(root, d, 'chrome-headless-shell-linux64/chrome-headless-shell')).find(existsSync);

const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8'));
const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage();
let bad = 0, bytes = 0;
const db = v => (20 * Math.log10(Math.max(v, 1e-6))).toFixed(1);

for (const [id, t] of Object.entries(manifest.tracks)) {
  const stems = Object.entries(t.stems).map(([layer, s]) => {
    const data = readFileSync(join(DIR, s.file));
    bytes += data.length;
    return { layer, start: s.start, data: data.toString('base64') };
  });
  const r = await page.evaluate(async ({ stems, loop }) => {
    const SR = 44100, n = Math.round(loop * SR);
    const out = [], sums = {};
    const stat = ch => {
      let sq = 0, peak = 0, clipped = 0;
      for (const c of ch) for (let i = 0; i < n; i++) { const v = Math.abs(c[i]); sq += v * v; if (v > peak) peak = v; if (v >= 0.999) clipped++; }
      return { rms: Math.sqrt(sq / (n * ch.length)), peak, clipped };
    };
    const sum = [new Float32Array(n), new Float32Array(n)];
    for (const s of stems) {
      const bytes = Uint8Array.from(atob(s.data), c => c.charCodeAt(0));
      const buf = await new OfflineAudioContext(2, SR, SR).decodeAudioData(bytes.buffer);
      const at = Math.round(s.start * SR);
      const all = [0, 1].map(c => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)));
      const ch = all.map(d => d.subarray(at, at + n));
      let step = 0, sealed = 0, dot = 0, a2 = 0, b2 = 0;
      for (const d of all) {
        step = Math.max(step, Math.abs(d[at] - d[at + n]));
        const B = Math.round(0.006 * SR), last = d[at + n - 1] + (d[at - 1] - d[at + n - 1]) * ((B - 1) / B);
        sealed = Math.max(sealed, Math.abs(last - d[at - 1]));
        for (let i = 0; i < 8000; i++) { const a = d[at + i], b = d[at + n + i]; dot += a * b; a2 += a * a; b2 += b * b; }
      }
      out.push({ layer: s.layer, ...stat(ch), seam: step, sealed, match: a2 > 1e-4 ? dot / Math.sqrt(a2 * b2) : 1 });
      for (const c of [0, 1]) for (let i = 0; i < n; i++) sum[c][i] += ch[c][i];
      if (s.layer !== 'base') sums[`up to ${s.layer}`] = stat(sum);
    }
    return { out, sums };
  }, { stems, loop: t.loop });
  console.log(`${id}: ${t.bpm} bpm, ${t.bars} bars, ${t.loop.toFixed(1)} s`);
  for (const s of r.out) {
    const ok = s.sealed < 0.001 && s.match > 0.95 && !s.clipped;
    if (!ok) bad++;
    console.log(`  ${s.layer.padEnd(8)} rms ${db(s.rms)} dB  peak ${db(s.peak)} dB  clipped ${s.clipped}  seam ${db(s.seam)} dB  sealed ${db(s.sealed)} dB  match ${s.match.toFixed(3)}  ${ok ? 'ok' : 'CHECK'}`);
  }
  for (const [name, s] of Object.entries(r.sums)) {
    if (s.clipped) bad++;
    console.log(`  mix ${name}: rms ${db(s.rms)} dB  peak ${db(s.peak)} dB  clipped ${s.clipped}`);
  }
}
console.log(`total ${(bytes / 1e6).toFixed(2)} MB${bad ? `, ${bad} to check` : ', all fine'}`);
await browser.close();
process.exitCode = bad ? 1 : 0;
