#!/usr/bin/env node
/*
 * Paper props for the selfie filters (platform/client/src/selfie), made with the own FLUX.2 server
 * (see gen-art.mjs). Run once by hand; the WebP files are committed.
 *
 *   IMG_KEY_FILE=... node scripts/art-masks.mjs [--force] [only-these-names...]
 *
 * Each prop stands alone on a plain green screen (blue for green things), which is keyed out:
 * white beards, holes and the shadows on the background come out clean. The rainbow wig has every
 * colour, so it stands on white, removed from the edges and the points in `white` (percent).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = process.env.IMG_URL ?? 'https://img.falcondev.cloud/v1/images/generations';
const KEY = process.env.IMG_KEY ?? (process.env.IMG_KEY_FILE ? readFileSync(process.env.IMG_KEY_FILE, 'utf8').trim() : '');
const RAW = process.env.ART_RAW ?? '/tmp/mask-art-raw';
const OUT = new URL('../platform/client/public/art/masks/', import.meta.url).pathname;
if (!KEY) throw new Error('IMG_KEY or IMG_KEY_FILE missing');

const STYLE = 'Handmade paper craft prop, layered cut coloured paper with visible fibre texture and small soft shadows between the layers, playful, saturated colours, crisp edges, seen exactly from the front, perfectly symmetrical and level, one single object centered with a wide empty margin, isolated on a flat uniform pure $KEY background that fills the whole picture, no face, no person, no mannequin, no text';
const S = '1024x1024', W = '1536x768';
const JOBS = [
  ['sunglasses', W, 'Oversized cool black sunglasses with thick glossy frames, opaque dark lenses with a light diagonal shine, front only, no temples'],
  ['partyglasses', W, 'Funny oversized party glasses: two big pink star shaped frames side by side joined by a small bridge, opaque orange lenses, front only, no temples'],
  ['moustache', W, 'A big curly dark brown handlebar moustache'],
  ['fedora', S, 'A brown detective fedora hat with a wide brim and a red band, seen from the front'],
  ['wig', S, 'A huge round rainbow coloured curly clown wig, only the hair, arch shaped, with a big empty plain white opening for the face at the bottom center', { white: [[50, 80]] }],
  ['clownnose', S, 'A shiny round red ball'],
  ['catears', W, 'A hairband with two big orange tabby cat ears, pink inside, the band is a thin flat arch'],
  ['catnose', W, 'A tiny pink triangular cat nose in the middle with six wide-spread whiskers made of thick black paper strips, three on the left and three on the right, nothing else, no cat head, no ears'],
  ['dogear', W, 'A pair of long floppy brown dog ears, one on the far left and one on the far right, hanging down, with a wide empty gap between them', { left: 0.36 }],
  ['dognose', S, 'Only the snout of a dog without head and without eyes: a big black shiny nose on top of two round light brown cheeks, a long pink tongue hanging out below'],
  ['crown', W, 'A golden royal crown with red and purple paper jewels'],
  ['piratehat', W, 'A black pirate captain tricorn hat with a golden edge and a white skull emblem'],
  ['eyepatch', S, 'A single round black eye patch disc with a small white skull on it'],
  ['antennae', S, 'Two wobbly green alien antennae with glowing yellow balls at the tips, spreading apart like a V from a thin green hairband', { key: 'blue' }],
  ['santahat', S, 'A red Santa Claus hat with a wide white fluffy brim along the bottom edge, the tip bends to the right side and ends in a white pompom'],
  ['beard', S, 'A white paper moustache with curled ends, and hanging directly below the moustache a big wavy white Santa Claus beard, nothing above the moustache, the moustache is the topmost part, no head, no hair, no eyebrows, no nose'],
  ['wizardhat', S, 'A tall pointed midnight blue wizard hat with golden stars and moons and a wide brim'],
  ['heromask', W, 'A bright red superhero domino eye mask with two almond shaped eye holes cut out'],
  ['flowers', W, 'A flower crown made only of big pink, yellow, orange and white paper blossoms close together, without any leaves, a wide slightly curved arch'],
  ['monocle', S, 'A round golden monocle ring without glass, empty inside, with a golden chain hanging down on the right side'],
];

mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), force = args.includes('--force'), only = args.filter(a => a !== '--force');
for (const [name, size, prompt, opt = {}] of JOBS) {
  if (only.length && !only.includes(name)) continue;
  const raw = join(RAW, `${name}.png`);
  if (force || !existsSync(raw)) {
    const res = await fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: `${prompt}. ${STYLE.replace('$KEY', opt.white ? 'white' : opt.key === 'blue' ? 'chroma key blue (#0000ff)' : 'chroma key green (#00ff00)')}.`, size }),
    });
    if (!res.ok) { console.error(name, res.status, (await res.text()).slice(0, 200)); continue; }
    writeFileSync(raw, Buffer.from((await res.json()).data[0].b64_json, 'base64'));
  }
  const [w, h] = size.split('x').map(Number);
  const target = [...(opt.white ? [] : ['-size', `${w}x${h}`, '-depth', '8', 'rgba:-']), '-trim', '+repage', '-resize', '512x512>', '-quality', '86', join(OUT, `${name}.webp`)];
  if (opt.white) {
    const points = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], ...opt.white.map(([x, y]) => [Math.round(x * w / 100), Math.round(y * h / 100)])];
    execFileSync('convert', [raw, '-alpha', 'set', '-fuzz', '9%', '-fill', 'none',
      ...points.flatMap(([x, y]) => ['-draw', `color ${x},${y} floodfill`]),
      // Take the light rim off the cut edge
      '-channel', 'A', '-morphology', 'Erode', 'Disk:1.5', '-blur', '0x0.8', '+channel', ...target]);
  } else {
    const px = execFileSync('convert', [raw, '-resize', `${w}x${h}!`, '-depth', '8', 'rgba:-'], { maxBuffer: 1 << 28 });
    const k = opt.key === 'blue' ? 2 : 1, others = [0, 1, 2].filter(c => c !== k);
    for (let i = 0; i < px.length; i += 4) {
      const most = Math.max(px[i + others[0]], px[i + others[1]]), spill = px[i + k] - most;
      // The more the key colour stands out (relative to the brightness: shadows too), the more see-through
      const share = spill / Math.max(40, px[i + k]);
      px[i + 3] = Math.round(255 * Math.min(1, Math.max(0, 1 - (share - 0.12) / 0.3)));
      if (spill > 0) px[i + k] = most;
    }
    // `left`: only that share of the picture (one ear of the pair; the filter mirrors it)
    if (opt.left) for (let i = 0; i < px.length; i += 4) if ((i / 4) % w > w * opt.left) px[i + 3] = 0;
    execFileSync('convert', target, { input: px });
  }
  console.log(name);
}
console.log('done');
