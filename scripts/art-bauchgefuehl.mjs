#!/usr/bin/env node
/*
 * Bauchgefühl's illustrations in the „Riso-Druck“ look, made with the own FLUX.2 server and
 * written as WebP into platform/client/public/art. Run once by hand; the files are committed.
 *
 *   IMG_KEY_FILE=/path/to/key node scripts/art-bauchgefuehl.mjs [only-these-names...]
 *
 * The GPU server takes one request at a time and is shared: every request waits for a lock
 * (flock on $IMG_LOCK). Raw PNGs go to $ART_RAW so a rerun skips what is already there.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = process.env.IMG_URL ?? 'https://img.falcondev.cloud/v1/images/generations';
const KEY = process.env.IMG_KEY ?? (process.env.IMG_KEY_FILE ? readFileSync(process.env.IMG_KEY_FILE, 'utf8').trim() : '');
const LOCK = process.env.IMG_LOCK ?? '/tmp/claude-1000/img.lock';
const RAW = process.env.ART_RAW ?? '/tmp/bauchgefuehl-art-raw';
const OUT = new URL('../platform/client/public/art/', import.meta.url).pathname;
if (!KEY) throw new Error('IMG_KEY or IMG_KEY_FILE missing');

const STYLE = 'risograph print illustration, two or three spot colors only: fluorescent pink, medium blue and sunny yellow overprinted on off-white paper, '
  + 'visible grain and halftone dots, slightly misregistered color layers, multiply blending where colors overlap, organic blob shapes, '
  + 'simple bold flat shapes, playful indie zine poster style, no outlines, no text, no letters, no numbers';

/** Cut to the subject on plain paper; the client prints it with multiply, so the paper disappears */
const SCENE = ['-level', '0%,92%', '-gravity', 'center', '-resize', '960x540^', '-extent', '960x540', '-quality', '74'];

const JOBS = [
  {
    name: 'games/bauchgefuehl',
    out: ['-gravity', 'center', '-crop', '864x864+0+0', '+repage', '-resize', '256x256', '-quality', '80'],
    prompt: `${STYLE}. Game icon: a big friendly smiling belly-shaped blob with a heart inside, centered, filling the middle of the picture, plain off-white paper around.`,
  },
  {
    name: 'bauchgefuehl/bg',
    out: ['-resize', '1600x900^', '-gravity', 'center', '-extent', '1600x900', '-quality', '62'],
    prompt: `${STYLE}. Abstract background poster: large soft organic blobs and wavy shapes in pink, blue and yellow around the edges and corners, some small dots and squiggles, lots of empty off-white paper in the middle, calm and airy.`,
  },
  {
    name: 'bauchgefuehl/scale',
    out: SCENE,
    prompt: `${STYLE}. A long horizontal ribbon stretched between two round blob characters pulling at both ends, one pink and laughing on the left, one blue and scared on the right, a small yellow flag planted on the ribbon, centered on plain off-white paper.`,
  },
  {
    name: 'bauchgefuehl/who',
    out: SCENE,
    prompt: `${STYLE}. A shy round pink blob character in the middle hiding a secret behind its back, three curious blue and yellow blob characters around it leaning in with magnifying glasses, centered on plain off-white paper.`,
  },
  {
    name: 'bauchgefuehl/blitz',
    out: SCENE,
    prompt: `${STYLE}. A huge yellow lightning bolt in the middle, a big crowd of tiny round pink blob characters running to the left, a few tiny blue blob characters running to the right, energetic, centered on plain off-white paper.`,
  },
  {
    name: 'bauchgefuehl/rank',
    out: SCENE,
    prompt: `${STYLE}. A wobbly tower of five flat rounded slabs stacked like pancakes, colors pink blue yellow pink blue, a happy round pink blob character with a smiling face sits on top waving, a small blue blob character with a smiling face pushes the lowest slab, centered on plain off-white paper.`,
  },
  {
    name: 'bauchgefuehl/finale',
    out: SCENE,
    prompt: `${STYLE}. A happy round pink blob character lifting a big yellow trophy above its head, blue and yellow confetti shapes and stars bursting around it, centered on plain off-white paper.`,
  },
  {
    name: 'bauchgefuehl/solo',
    out: SCENE,
    prompt: `${STYLE}. A round pink blob character with big eyes and a proud smiling face wearing a yellow crown stands in the middle on a small blue pedestal, two small blue blob characters with faces left and right look up at it, centered on plain off-white paper.`,
  },
];

mkdirSync(RAW, { recursive: true });
const only = process.argv.slice(2);
for (const job of JOBS) {
  if (only.length && !only.some(o => job.name.includes(o))) continue;
  const raw = join(RAW, `${job.name.replace('/', '_')}.png`);
  if (!existsSync(raw)) {
    const t0 = Date.now();
    const body = join(RAW, 'request.json');
    const res = join(RAW, 'response.json');
    writeFileSync(body, JSON.stringify({ prompt: job.prompt, size: '1536x864' }));
    // The key goes through a header file, never the command line (ps would show it)
    const header = join(RAW, 'auth.txt');
    writeFileSync(header, `Authorization: Bearer ${KEY}\n`, { mode: 0o600 });
    try {
      execFileSync('flock', [LOCK, 'curl', '-sS', '--max-time', '300', '-H', `@${header}`, '-H', 'Content-Type: application/json', '--data-binary', `@${body}`, '-o', res, API]);
    } finally {
      unlinkSync(header);
    }
    const json = JSON.parse(readFileSync(res, 'utf8'));
    if (!json.data?.[0]?.b64_json) { console.error(job.name, JSON.stringify(json).slice(0, 200)); continue; }
    writeFileSync(raw, Buffer.from(json.data[0].b64_json, 'base64'));
    console.log(job.name, `${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const target = join(OUT, `${job.name}.webp`);
  mkdirSync(join(target, '..'), { recursive: true });
  execFileSync('convert', [raw, ...job.out, target]);
}
console.log('done');
