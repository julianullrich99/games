#!/usr/bin/env node
/*
 * Generates the platform's illustrations with the own FLUX.2 server (OpenAI-style API) and writes
 * them as WebP into platform/client/public/art. Run once by hand; the files are committed.
 *
 *   IMG_KEY=... node scripts/gen-art.mjs [only-these-names...]
 *
 * One request at a time (the GPU server has no queue). Raw PNGs go to $ART_RAW (default /tmp)
 * so a rerun can skip what is already there.
 */
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

const API = process.env.IMG_URL ?? 'https://img.falcondev.cloud/v1/images/generations';
const KEY = process.env.IMG_KEY;
const RAW = process.env.ART_RAW ?? '/tmp/games-art-raw';
const OUT = new URL('../platform/client/public/art/', import.meta.url).pathname;
if (!KEY) throw new Error('IMG_KEY missing');

// Look „Papier“ (docs/design/d-papier-lobby.html): layered paper cut-outs, soft shadows, pastels.
// (The first look, „Showbühne“, used: flat vector cartoon, thick dark navy outlines, bold colors.)
const STYLE = 'layered paper cut-out craft illustration, handmade colored paper with visible fiber texture, soft drop shadows between paper layers, bright airy light, cheerful pastel colors with a few bold accents, no text, no letters';

const BACKGROUNDS = ['sun yellow', 'teal', 'coral pink', 'light purple', 'sky blue', 'mint green', 'orange', 'pink'];

/** Avatar subjects, same order as AVATARS in platform/shared/src/avatars.ts */
const AVATARS = [
  ['fox', 'a fox'], ['panda', 'a panda'], ['frog', 'a frog'], ['octopus', 'an octopus'], ['lion', 'a lion'], ['tiger', 'a tiger'],
  ['koala', 'a koala'], ['monkey', 'a monkey'], ['unicorn', 'a unicorn'], ['dragon', 'a friendly dragon'], ['penguin', 'a penguin'], ['owl', 'an owl'],
  ['turtle', 'a turtle'], ['butterfly', 'a butterfly'], ['bee', 'a bee'], ['whale', 'a whale'], ['dino', 'a t-rex dinosaur'], ['rabbit', 'a rabbit'],
  ['bear', 'a bear'], ['pig', 'a pig'], ['cow', 'a cow'], ['hedgehog', 'a hedgehog'], ['flamingo', 'a flamingo'], ['snail', 'a snail'],
  ['alien', 'a little green alien'], ['robot', 'a round robot'], ['ghost', 'a cute ghost'], ['pumpkin', 'a jack-o-lantern pumpkin'], ['cactus', 'a cactus'], ['mushroom', 'a mushroom'],
  ['pizza', 'a slice of pizza'], ['rainbow', 'a rainbow cloud'], ['star', 'a star'], ['fire', 'a flame'], ['guitar', 'an electric guitar'], ['tophat', 'a magician top hat with a bow tie'],
];

const JOBS = [
  ...AVATARS.map(([name, subject], i) => ({
    name: `avatars/${name}`,
    size: '768x768',
    out: ['-gravity', 'center', '-crop', '84%x84%+0+0', '+repage', '-resize', '192x192', '-quality', '82'],
    prompt: `${STYLE}. Cute happy ${subject} as a paper cut-out game character, head and shoulders, big friendly eyes, centered, filling most of the frame, plain solid ${BACKGROUNDS[i % BACKGROUNDS.length]} paper background edge to edge.`,
  })),
  ...[
    ['estimate', 'a snowy mountain peak with a big yellow measuring tape and a question mark sign'],
    ['hitster', 'a colorful vinyl record player with music notes flying out'],
    ['spruchreif', 'two big speech bubbles and a golden microphone on a little stage'],
  ].map(([id, subject], i) => ({
    name: `games/${id}`,
    size: '768x768',
    out: ['-resize', '256x256', '-quality', '82'],
    prompt: `${STYLE}. Game icon: ${subject}, centered, bold and simple, plain solid ${['sky blue', 'coral pink', 'sun yellow'][i]} paper background edge to edge.`,
  })),
  // Spruchreif: one title card per round type
  ...[
    ['herd', 'a flock of cute sheep all looking the same direction, one sheep looking the other way'],
    ['duel', 'two microphones facing each other like boxers with sparks between them'],
    ['bluff', 'a cheeky smiling theater mask with crossed fingers behind it'],
    ['mostLikely', 'several cartoon hands pointing at one surprised spotlight in the middle'],
  ].map(([id, subject], i) => ({
    name: `spruchreif/${id}`,
    size: '1024x768',
    out: ['-resize', '640x480', '-quality', '80'],
    prompt: `${STYLE}. ${subject}, centered, playful, plain solid ${['mint green', 'coral pink', 'light purple', 'sun yellow'][i]} paper background edge to edge.`,
  })),
  {
    name: 'stage',
    size: '1536x864',
    out: ['-resize', '1600x900^', '-gravity', 'center', '-extent', '1600x900', '-quality', '78'],
    prompt: `${STYLE}. A pop-up paper theatre stage filling the whole picture: scalloped paper curtains in coral and sunflower yellow on both sides, paper bunting garlands along the top, a cream paper floor, paper clouds and stars on a pale sky blue backdrop, lots of empty space in the middle, no people.`,
  },
  // Lobby as an open pop-up book (like RADAU's, but in daylight); `cut` = white background removed
  {
    name: 'book/book',
    size: '1536x864',
    out: ['-resize', '1600x900^', '-gravity', 'center', '-extent', '1600x900', '-quality', '80'],
    prompt: `${STYLE}. Top view of a big open storybook lying flat, filling almost the whole picture: two large blank cream pages with torn deckled edges, under them stacked torn paper layers in coral, peach, sunflower yellow and mint peeking out around the pages, a deep coral red cloth cover. Around the book a dark berry plum paper background with a soft warm spotlight on the book and a few small golden paper stars. Pages completely empty, strong contrast between the bright pages and the dark background.`,
  },
  {
    name: 'book/scene',
    size: '1024x768',
    out: ['-resize', '960x720^', '-gravity', 'center', '-extent', '960x720', '-quality', '80'],
    prompt: `${STYLE}. Vivid saturated colors and strong contrast, warm golden afternoon sun. A paper village square: a deep blue sky with white paper clouds, colorful paper cottages with red and teal roofs and round green paper trees in the background, a festive paper gate with bunting in the middle back, a big empty warm sandstone cobblestone plaza filling the lower two thirds, no people.`,
  },
  {
    name: 'book/ribbon',
    size: '1536x512',
    cut: true,
    out: ['-trim', '+repage', '-resize', '900x', '-quality', '85'],
    prompt: `${STYLE}. A single folded coral red paper banner ribbon with folded ends, seen straight from the front, horizontal, empty, centered on a plain pure white background.`,
  },
];

mkdirSync(RAW, { recursive: true });
const only = process.argv.slice(2);
for (const job of JOBS) {
  if (only.length && !only.some(o => job.name.includes(o))) continue;
  const raw = join(RAW, job.name.replace('/', '_') + '.png');
  if (!existsSync(raw)) {
    const t0 = Date.now();
    const res = await fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: job.prompt, size: job.size }),
    });
    if (!res.ok) { console.error(job.name, res.status, (await res.text()).slice(0, 200)); continue; }
    const body = await res.json();
    writeFileSync(raw, Buffer.from(body.data[0].b64_json, 'base64'));
    console.log(job.name, `${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const target = join(OUT, job.name + '.webp');
  mkdirSync(join(target, '..'), { recursive: true });
  // Cut-outs: remove the white background from the corners inwards
  const cut = job.cut ? ['-alpha', 'set', '-fuzz', '12%', '-fill', 'none', '-draw', 'color 0,0 floodfill', '-draw', 'color 1535,511 floodfill'] : [];
  execFileSync('convert', [raw, ...cut, ...job.out, target]);
}
console.log('done');
