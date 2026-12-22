#!/usr/bin/env node
/*
 * Voices every line the Spruchreif moderator can say, ahead of time.
 *
 *   ELEVENLABS_API_KEY=… node scripts/gen-voice.mjs [--sample N] [--dry] [--prune]          (default: ElevenLabs v3, voice "Ronny")
 *   OPENAI_API_KEY=… node scripts/gen-voice.mjs --provider openai [--voice ash] […]          (gpt-4o-mini-tts)
 *
 * Texts: the fixed lines (games/spruchreif/server/lines.ts) and every prompt of every pack, as
 * the show reads them. Output: games/spruchreif/voice/<key>.mp3 and manifest.json (key = sha1 of
 * the text, see voice.ts). Lines that already have a clip in the same voice and style are skipped,
 * so a run after editing a pack only makes the new ones.
 *   --sample N   only the first N missing lines (to listen before a full run)
 *   --dry        list what would be made, with a rough cost
 *   --prune      delete clips no line uses any more
 *   --out DIR    write somewhere else (to compare voices)
 *   --game ID    voice another game: games/ID/server/voiceLines.ts exports voiceLines(), clips go to games/ID/voice
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mp3Encoder } from '@breezystack/lamejs';
import { tsImport } from 'tsx/esm/api';

// Keys from the local, gitignored .env (if there is one); the environment wins
try { process.loadEnvFile(new URL("../.env", import.meta.url)); } catch { /* no .env */ }

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
/** --game ID: another game. It exports voiceLines(): { text, mood }[] from games/ID/server/voiceLines.ts */
const GAME = arg('game', 'spruchreif');
if (!/^[a-z0-9-]+$/.test(GAME)) throw new Error(`bad --game ${GAME}`);
const out = arg('out', join(root, `games/${GAME}/voice`));
const flag = name => process.argv.includes(`--${name}`);

const PROVIDER = arg('provider', 'eleven');
const ELEVEN = PROVIDER === 'eleven';
/** ElevenLabs "Ronny – Inviting and Fun" (German, a little Saxon) */
const VOICE = arg('voice', ELEVEN ? 'ONL1Ql05Ii3uXMufXbU7' : 'ash');
const MODEL = ELEVEN ? 'eleven_v3' : 'gpt-4o-mini-tts';
const CONCURRENCY = ELEVEN ? 3 : 4;
/** ElevenLabs v3: an audio tag in front of the text sets the delivery (the voice is lively by itself) */
const TAG = { hype: '[excited]', question: '[mischievously]', explain: '[cheerfully]', drama: '[whispers]', cheer: '[excited]', pity: '[sighs]', tease: '[mischievously]' };
const ELEVEN_SETTINGS = { stability: 0.0, similarity_boost: 0.8, style: 0.6, speed: 1.1 };
/** The API sends raw 24 kHz 16-bit mono PCM; we encode it as a small mono MP3 */
const RATE = 24_000;
const KBPS = 48;

const BASE = 'Du bist der Moderator einer frechen deutschen TV-Spielshow am Samstagabend. '
  + 'Sprich Hochdeutsch, mit viel Energie, Spielfreude und großen Emotionen, wie ein überdrehter Showmaster vor Live-Publikum. '
  + 'Klares Tempo, lebendige Betonung, kleine dramatische Pausen, ein Augenzwinkern in der Stimme. Niemals monoton.';

/** Speaking style per mood (lines.ts) */
const STYLE = {
  hype: 'Begeistert und laut, als würdest du gerade die Show eröffnen. Die Stimme strahlt, die Sätze sprudeln, das Publikum soll mitjubeln.',
  question: 'Lies die Frage gut verständlich und mit verschmitzter Neugier vor, als würdest du sie den Kandidaten genüsslich stellen. Am Ende eine kleine Spannungspause.',
  explain: 'Erkläre die Spielregeln locker, freundlich und gut verständlich, wie ein gut gelaunter Showmaster, der will, dass jeder mitkommt. Etwas ruhiger, aber nie langweilig.',
  drama: 'Baue Spannung auf: langsamer, tiefer, flüsternd-dramatisch, mit langen Pausen, als käme gleich die große Enthüllung.',
  cheer: 'Jubelnd, überschwänglich, applaudierend, als hätte gerade jemand den Hauptpreis gewonnen.',
  pity: 'Gespielt mitleidig und theatralisch enttäuscht, mit einem Seufzer, aber augenzwinkernd und nie gemein.',
  tease: 'Frech, neckend und schelmisch, als würdest du die Kandidaten liebevoll aufziehen.',
};

const { voiceKey } = await tsImport('../games/spruchreif/server/voice.ts', import.meta.url);
// Every text with its mood (a text said in two moods keeps the first)
const wanted = new Map();
if (GAME === 'spruchreif') {
  const { allLines, spokenPrompt } = await tsImport('../games/spruchreif/server/lines.ts', import.meta.url);
  const { promptsOf, PACKS } = await tsImport('../games/spruchreif/server/packs.ts', import.meta.url);
  const { ROUND_TYPES } = await tsImport('../games/spruchreif/shared/types.ts', import.meta.url);

  for (const line of allLines()) if (!wanted.has(voiceKey(line.text))) wanted.set(voiceKey(line.text), line);
  // --packs a,b: only these packs' prompts (the others keep whatever clips they have)
  const onlyPacks = arg('packs', null)?.split(',');
  const prompts = promptsOf(onlyPacks ?? PACKS.map(p => p.id));
  for (const type of ROUND_TYPES) {
    for (const p of prompts[type]) {
      const text = spokenPrompt(type, p.text);
      if (!wanted.has(voiceKey(text))) wanted.set(voiceKey(text), { text, mood: 'question' });
    }
  }
} else {
  const { voiceLines } = await tsImport(`../games/${GAME}/server/voiceLines.ts`, import.meta.url);
  for (const line of voiceLines()) {
    if (!TAG[line.mood]) throw new Error(`unknown mood "${line.mood}" for: ${line.text}`);
    if (!wanted.has(voiceKey(line.text))) wanted.set(voiceKey(line.text), line);
  }
}

mkdirSync(out, { recursive: true });
const manifestPath = join(out, 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
const styleOf = mood => ELEVEN
  ? `${MODEL}:${VOICE}:${KBPS}:${TAG[mood]}:${JSON.stringify(ELEVEN_SETTINGS)}`
  : `${MODEL}:${VOICE}:${KBPS}:${BASE} ${STYLE[mood]}`;
const styleId = mood => voiceKey(styleOf(mood)).slice(0, 10);

const todo = [...wanted].filter(([key, line]) => {
  const e = manifest[key];
  return !e || e.style !== styleId(line.mood) || !existsSync(join(out, e.file));
});
const sample = arg('sample', null);
const jobs = sample ? todo.slice(0, Number(sample)) : todo;
const chars = jobs.reduce((n, [, l]) => n + l.text.length, 0);
// ~15 chars per second of speech, $0.015 per minute of audio (plus a little for the text)
console.log(`${wanted.size} lines, ${todo.length} to make, now ${jobs.length} (${chars} chars, ~${(chars / 15 / 60).toFixed(1)} min, ~$${((chars / 15 / 60) * 0.015 + 0.01).toFixed(2)})`);

if (flag('prune')) {
  const used = new Set([...wanted.keys()]);
  for (const key of Object.keys(manifest)) if (!used.has(key)) delete manifest[key];
  const files = new Set(Object.values(manifest).map(e => e.file));
  let n = 0;
  for (const name of readdirSync(out)) if (name.endsWith('.mp3') && !files.has(name)) { unlinkSync(join(out, name)); n++; }
  console.log(`pruned ${n} clips`);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 1)}\n`);
}
if (flag('dry')) {
  for (const [, l] of jobs.slice(0, 30)) console.log(`  [${l.mood}] ${l.text}`);
  process.exit(0);
}
const KEY_ENV = ELEVEN ? 'ELEVENLABS_API_KEY' : 'OPENAI_API_KEY';
if (jobs.length && !process.env[KEY_ENV]) {
  console.error(`${KEY_ENV} missing`);
  process.exit(1);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function speak(line) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = ELEVEN
        ? await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=pcm_${RATE}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'xi-api-key': process.env.ELEVENLABS_API_KEY },
          body: JSON.stringify({ text: `${TAG[line.mood]} ${line.text}`, model_id: MODEL, language_code: 'de', voice_settings: ELEVEN_SETTINGS }),
          signal: AbortSignal.timeout(90_000),
        })
        : await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
          body: JSON.stringify({ model: MODEL, voice: VOICE, input: line.text, instructions: `${BASE} ${STYLE[line.mood]}`, response_format: 'pcm' }),
          signal: AbortSignal.timeout(60_000),
        });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 200);
        // Client errors other than rate limits won't get better
        if (res.status !== 429 && res.status < 500) throw Object.assign(new Error(`${res.status} ${body}`), { fatal: true });
        throw new Error(`${res.status} ${body}`);
      }
      const pcm = Buffer.from(await res.arrayBuffer());
      if (pcm.length < 2000) throw new Error('empty audio');
      return pcm;
    } catch (err) {
      if (err.fatal || attempt >= 5) throw err;
      const wait = 2000 * 2 ** (attempt - 1);
      console.log(`  retry ${attempt} in ${wait} ms: ${err.message}`);
      await sleep(wait);
    }
  }
}

/** PCM → mono MP3; the length comes from the samples */
function encode(pcm) {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));
  const enc = new Mp3Encoder(1, RATE, KBPS);
  const parts = [];
  for (let i = 0; i < samples.length; i += 1152) parts.push(enc.encodeBuffer(samples.subarray(i, i + 1152)));
  parts.push(enc.flush());
  const body = Buffer.concat(parts.filter(p => p.length).map(p => Buffer.from(p.buffer, p.byteOffset, p.length)));
  return { body, ms: Math.round((samples.length / RATE) * 1000) };
}

let done = 0, failed = 0, saveTimer = null;
const save = () => writeFileSync(manifestPath, `${JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 1)}\n`);
const queue = [...jobs];
async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const [key, line] = job;
    try {
      const { body, ms } = encode(await speak(line));
      // The style is in the name: a new voice gets new URLs (clips are cached for a month)
      const file = `${key}-${styleId(line.mood)}.mp3`;
      writeFileSync(join(out, file), body);
      manifest[key] = { file, ms, mood: line.mood, style: styleId(line.mood) };
      done++;
      if (done % 20 === 0 || sample) console.log(`  ${done}/${jobs.length} ${(manifest[key].ms / 1000).toFixed(1)} s  ${line.text.slice(0, 70)}`);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 500);
    } catch (err) {
      failed++;
      console.log(`  FAILED ${line.text.slice(0, 60)}: ${err.message}`);
      if (err.fatal) { queue.length = 0; }
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
clearTimeout(saveTimer);
save();
const total = Object.values(manifest).reduce((n, e) => n + e.ms, 0);
console.log(`made ${done}, failed ${failed}; library ${Object.keys(manifest).length} clips, ${(total / 60000).toFixed(1)} min`);
process.exit(failed ? 1 : 0);
