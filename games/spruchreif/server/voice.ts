import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * Text-to-speech over HTTP, so the engine behind it can change without touching the game.
 * Two APIs are understood:
 *   openai  POST <url>/audio/speech  {"input", "voice", "model"}  (e.g. Chatterbox on a GPU server)
 *   piper   POST <url>/synthesize    {"text", "voice"?, "speaker"?}  (Piper's own HTTP server, CPU)
 * Engines are tried in order: the second one speaks when the first fails. An engine that
 * can't be reached is skipped for a minute, so lines don't wait for its timeout one after another.
 * Each engine gets one request at a time (Chatterbox fails parallel ones, Piper queues them);
 * a line that waited too long is dropped: the moment it was for has passed.
 * Every clip is stored by a hash of engine + text: a prompt or fixed line is synthesized once.
 */

export interface Engine {
  /** Part of the cache key: change it when the voice changes */
  id: string;
  synthesize(text: string): Promise<{ body: Buffer; ext: 'wav' | 'mp3' }>;
}

export interface Voice {
  /** File name of the clip (in the cache dir) and its length */
  speak(text: string): Promise<{ file: string; ms: number }>;
  /** Synthesize fixed lines ahead of time (one after another, never dropped as stale) */
  warm(texts: string[]): Promise<void>;
  /** The clip's bytes and type, or null for an unknown / malformed name */
  read(file: string): { body: Buffer; type: string } | null;
}

const FILE = /^[a-f0-9]{40}\.(wav|mp3)$/;
const MAX_AGE_DAYS = 60;
const TIMEOUT_MS = 15_000;
const BENCH_MS = 60_000;
/** A line still waiting for its turn after this is old news */
const STALE_MS = 10_000;

class Stale extends Error {}

async function audioOf(res: Response, what: string): Promise<{ body: Buffer; ext: 'wav' | 'mp3' }> {
  if (!res.ok) throw new Error(`${what} ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length < 100) throw new Error(`${what}: empty audio`);
  return { body, ext: (res.headers.get('content-type') ?? '').includes('mpeg') ? 'mp3' : 'wav' };
}

/** OpenAI-style speech API (Chatterbox and others); `extra` goes into the body (e.g. exaggeration) */
export function openAiEngine(opts: { url: string; key?: string; voice: string; extra?: Record<string, unknown> }): Engine {
  const base = opts.url.replace(/\/+$/, '');
  return {
    id: `openai:${base}:${opts.voice}:${JSON.stringify(opts.extra ?? {})}`,
    async synthesize(text) {
      const res = await fetch(`${base}/audio/speech`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(opts.key ? { authorization: `Bearer ${opts.key}` } : {}) },
        body: JSON.stringify({ model: 'tts', voice: opts.voice, input: text, response_format: 'wav', ...opts.extra }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return audioOf(res, 'tts');
    },
  };
}

export function piperEngine(opts: { url: string; voice?: string; speaker?: string }): Engine {
  const base = opts.url.replace(/\/+$/, '');
  return {
    id: `piper:${opts.voice ?? ''}:${opts.speaker ?? ''}`,
    async synthesize(text) {
      const res = await fetch(`${base}/synthesize`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, ...(opts.voice ? { voice: opts.voice } : {}), ...(opts.speaker ? { speaker: opts.speaker } : {}) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return audioOf(res, 'piper');
    },
  };
}

export function createVoice(opts: { engines: Engine[]; cacheDir: string; log: (message: string) => void }): Voice {
  mkdirSync(opts.cacheDir, { recursive: true });
  prune(opts.cacheDir, opts.log);
  const pending = new Map<string, Promise<string>>();
  const benched = new Map<Engine, number>();
  const queues = new Map<Engine, Promise<unknown>>();

  /** One request per engine at a time */
  function inTurn<T>(engine: Engine, job: () => Promise<T>, patient = false): Promise<T> {
    const queued = Date.now();
    const run = (queues.get(engine) ?? Promise.resolve()).then(() => {
      if (!patient && Date.now() - queued > STALE_MS) throw new Stale('stale');
      return job();
    });
    queues.set(engine, run.catch(() => undefined));
    return run;
  }

  const hashOf = (engine: Engine, text: string) => createHash('sha1').update(JSON.stringify([engine.id, text])).digest('hex');

  function cached(hash: string): string | null {
    for (const ext of ['wav', 'mp3']) {
      const path = join(opts.cacheDir, `${hash}.${ext}`);
      if (!existsSync(path)) continue;
      try { utimesSync(path, new Date(), new Date()); } catch { /* only for pruning */ }
      return `${hash}.${ext}`;
    }
    return null;
  }

  async function synthesize(text: string, patient = false): Promise<string> {
    let lastError: Error | null = null;
    for (const [i, engine] of opts.engines.entries()) {
      const hash = hashOf(engine, text);
      const hit = cached(hash);
      if (hit) return hit;
      if ((benched.get(engine) ?? 0) > Date.now()) continue;
      const started = Date.now();
      try {
        const { body, ext } = await inTurn(engine, () => engine.synthesize(text), patient);
        const file = `${hash}.${ext}`;
        writeFileSync(join(opts.cacheDir, file), body);
        opts.log(`${i ? 'fallback ' : ''}${text.length} chars in ${Date.now() - started} ms`);
        return file;
      } catch (err) {
        if (err instanceof Stale) throw err;
        lastError = err as Error;
        // Unreachable or too slow: leave it alone for a while. An error answer only costs this line.
        if (!/^(tts|piper)\b/.test(lastError.message)) benched.set(engine, Date.now() + BENCH_MS);
        opts.log(`engine ${i + 1} failed after ${Date.now() - started} ms: ${lastError.message}`);
      }
    }
    throw lastError ?? new Error('no speech engine available');
  }

  return {
    async speak(text) {
      let job = pending.get(text);
      if (!job) {
        job = synthesize(text).finally(() => pending.delete(text));
        pending.set(text, job);
      }
      const file = await job;
      return { file, ms: lengthOf(readFileSync(join(opts.cacheDir, file)), file) };
    },
    async warm(texts) {
      let made = 0;
      for (const text of texts) {
        // Only for the first engine: the fallback is for emergencies
        if (cached(hashOf(opts.engines[0], text))) continue;
        try {
          await synthesize(text, true);
          made += 1;
        } catch {
          return; // engine down: the lines are made when they are needed
        }
      }
      if (made) opts.log(`warmed ${made} fixed lines`);
    },
    read(file) {
      if (!FILE.test(file)) return null;
      try {
        return { body: readFileSync(join(opts.cacheDir, file)), type: file.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav' };
      } catch {
        return null;
      }
    },
  };
}

/** Play time of a clip: from the WAV header, roughly from the size for MP3 */
export function lengthOf(body: Buffer, file: string): number {
  if (file.endsWith('.wav') && body.length > 44 && body.toString('ascii', 0, 4) === 'RIFF') {
    let byteRate = 0;
    for (let at = 12; at + 8 <= body.length;) {
      const id = body.toString('ascii', at, at + 4);
      const size = body.readUInt32LE(at + 4);
      if (id === 'fmt ') byteRate = body.readUInt32LE(at + 16);
      // Streamed WAVs may say 0 or 0xFFFFFFFF here: use what is there
      if (id === 'data' && byteRate) return Math.round((Math.min(size || Infinity, body.length - at - 8) / byteRate) * 1000);
      at += 8 + size + (size % 2);
    }
  }
  return Math.round(body.length / 16); // ~128 kbit/s
}

/** Drop clips nobody needed for a long time (the cache would otherwise only grow) */
function prune(dir: string, log: (message: string) => void): void {
  const cutoff = Date.now() - MAX_AGE_DAYS * 86_400_000;
  let n = 0;
  for (const name of readdirSync(dir)) {
    if (!FILE.test(name)) continue;
    try {
      if (statSync(join(dir, name)).mtimeMs < cutoff) { unlinkSync(join(dir, name)); n++; }
    } catch { /* gone already */ }
  }
  if (n) log(`pruned ${n} old clips`);
}
