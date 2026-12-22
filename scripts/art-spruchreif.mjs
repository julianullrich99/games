#!/usr/bin/env node
/*
 * Spruchreif's comic illustrations, made with the own FLUX.2 server (see gen-art.mjs).
 * Run once by hand; the WebP files are committed.
 *
 *   IMG_KEY_FILE=... node scripts/art-spruchreif.mjs [--force] [only-these-names...]
 *
 * The GPU server takes one request at a time: every request waits for a lock file ($IMG_LOCK).
 * Raw PNGs stay in $ART_RAW, so a rerun only makes what is missing (--force: make it again).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = process.env.IMG_URL ?? 'https://img.falcondev.cloud/v1/images/generations';
const KEY = process.env.IMG_KEY ?? (process.env.IMG_KEY_FILE ? readFileSync(process.env.IMG_KEY_FILE, 'utf8').trim() : '');
const LOCK = process.env.IMG_LOCK ?? '/tmp/img.lock';
const RAW = process.env.ART_RAW ?? '/tmp/spruchreif-art-raw';
const ART = new URL('../games/spruchreif/client/art/', import.meta.url).pathname;
if (!KEY) throw new Error('IMG_KEY or IMG_KEY_FILE missing');

const COMIC = 'Bold modern comic book illustration for a funny TV game show, thick dark ink outlines, flat saturated colors with halftone dot shading, dynamic composition, expressive cartoon faces, no text, no letters, no numbers, no writing, no speech balloons with text, no logo';
const BACK = 'Bold modern comic book background illustration, flat colors with halftone dot shading, thick dark ink outlines, empty TV game show stage, wide symmetrical shot, the whole middle is a big calm empty area, decoration only along the left and right edges and the bottom, no people, no animals, no text, no letters, no numbers, no writing, no signs, no screens';
const hero = ['-resize', '960x', '-quality', '80'];
const back = ['-resize', '1600x', '-quality', '66'];
const step = ['-resize', '560x', '-quality', '78'];

const JOBS = [
  // One title picture per round type
  ['herd', hero, `${COMIC}. Five fluffy white cartoon sheep stand in a neat row from the side and all look to the right with the same silly blissful grin, in front of them in the middle one single black sheep with fluffy black wool, a grey face, big round surprised eyes and a small red bow tie looks straight at the viewer, simple clean shapes, emerald green background with comic speed rays.`],
  ['duel', hero, `${COMIC}. Two comical cartoon comedians face each other like boxers in a boxing ring, each holds a big microphone like a sword, the microphones clash in the middle with a huge star shaped spark explosion, a lanky man with a big moustache on the left and a stout woman with wild red curls on the right, both grin, deep violet background with comic speed rays.`],
  ['bluff', hero, `${COMIC}. A sly cartoon trickster in a shiny blue suit in side profile facing right, his nose is one single extremely long straight wooden stick pointing to the right with a tiny green leaf at its tip, he grins innocently and holds up one hand with two crossed fingers, royal blue background with comic speed rays.`],
  ['mostLikely', hero, `${COMIC}. Many cartoon hands with colorful sleeves reach in from all sides and point their index fingers at one shocked cartoon man in the middle who points at himself with big round eyes, spotlight from above, hot magenta background with comic speed rays.`],
  // The stage behind the show, one per round type
  ['bg-herd', back, `${BACK}. Deep dark emerald green color scheme: rolling dark green meadow hills with a wooden fence along the bottom edge, dark green stage curtains on the far left and far right, small stage lamps at the top corners, dim night mood.`],
  ['bg-duel', back, `${BACK}. Deep dark violet color scheme: a boxing ring seen from the front with ropes and corner posts along the left, right and bottom edges, two spotlights from the upper corners, dark purple arena, dim mood.`],
  ['bg-bluff', back, `${BACK}. Deep dark royal blue color scheme: a magician's stage with heavy dark blue velvet curtains on the far left and far right, a few playing cards without symbols and a top hat in the lower corners, dim mysterious mood.`],
  ['bg-mostLikely', back, `${BACK}. Deep dark magenta and berry color scheme: a glamorous talk show stage with dark pink curtains on the far left and far right, glowing light bulbs strips at the edges, a plush sofa edge in the lower corners, dim mood.`],
  ['bg-standings', back, `${BACK}. Deep dark midnight indigo and teal color scheme: a big sports arena at night seen from the field, floodlight masts in the upper left and upper right corners, dark crowd silhouettes along the bottom edge, dim mood.`],
  ['bg-over', back, `${BACK}. Warm deep orange and dark red color scheme: a grand award gala stage with golden curtains on the far left and far right, golden stars hanging at the top corners, big golden trophies standing in the lower left and lower right corners, festive warm light.`],
  // One picture per step of the explanations (same order as shared/explain.ts)
  ['x-herd-1', step, `${COMIC}. Four different cartoon people stand in a row, seen from the front, all scratch their heads and look up puzzled at one single giant glowing question mark symbol above them, emerald green background.`],
  ['x-herd-2', step, `${COMIC}. A cartoon woman types on her smartphone and squints sideways at two neighbours who also type on their phones, all three have identical thought clouds showing the same pizza slice, emerald green background.`],
  ['x-herd-3', step, `${COMIC}. A happy group of cartoon sheep jumps under a rain of gold coins, beside them one sad lonely sheep stands under a little rain cloud, emerald green background.`],
  ['x-duel-1', step, `${COMIC}. A cartoon man types wildly on his smartphone with a mischievous laugh, sparks and little lightning bolts fly out of the phone, deep violet background.`],
  ['x-duel-2', step, `${COMIC}. Two big empty white speech bubbles with tiny arms and legs and angry eyes wear boxing gloves and box against each other, deep violet background.`],
  ['x-duel-3', step, `${COMIC}. Three cartoon people in a theater seat row laugh out loud with wide open mouths and happy closed eyes, one slaps his knee, one points forward, one raises an arm, deep violet background.`],
  ['x-duel-4', step, `${COMIC}. A cartoon comedian bursts through a wall of gold coins with both fists raised in triumph, star explosion behind, deep violet background.`],
  ['x-bluff-1', step, `${COMIC}. A thick old open book with completely blank pages, in the middle of the page a jagged hole shines with golden light, a curious cartoon boy with a red cap bends over the book and looks into the hole with big eyes, royal blue background.`],
  ['x-bluff-2', step, `${COMIC}. A cartoon chef in a white hat proudly presents a silver plate with an old brown boot decorated with parsley as if it was a delicious dish, innocent fake smile, royal blue background.`],
  ['x-bluff-3', step, `${COMIC}. A cartoon detective with a big magnifying glass inspects a row of five identical grinning masks, one of the masks glows golden, royal blue background.`],
  ['x-bluff-4', step, `${COMIC}. A cartoon trickster pulls a carpet with a rope and another man slips on it with flying legs, gold coins fly through the air, royal blue background.`],
  ['x-mostLikely-1', step, `${COMIC}. Close-up of a cartoon man blushing deep red with big embarrassed eyes, sweat drops, he pulls at his shirt collar, a bright spotlight on him, hot magenta background.`],
  ['x-mostLikely-2', step, `${COMIC}. A cheeky cartoon grandmother with grey curls on the left and a lanky young man with glasses on the right, each has one arm stretched out and points at the shocked round bald man in a green shirt standing between them, both his hands on his cheeks, hot magenta background with comic speed rays.`],
  ['x-mostLikely-3', step, `${COMIC}. A proud and slightly embarrassed cartoon woman gets a much too big golden crown put on her head and wears a blank sash, confetti, hot magenta background.`],
];

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter(a => !a.startsWith('--'));
mkdirSync(RAW, { recursive: true });
mkdirSync(ART, { recursive: true });
for (const [name, out, prompt] of JOBS) {
  if (only.length && !only.includes(name)) continue;
  const png = join(RAW, `${name}.png`);
  if (force || !existsSync(png)) {
    const body = join(RAW, `${name}.json`);
    writeFileSync(body, JSON.stringify({ prompt, size: '1536x864' }));
    // The key goes in through stdin (curl config), so it never shows up in the process list
    const res = execFileSync('flock', [LOCK, 'curl', '-sS', '--fail', '-m', '240', '-K', '-', '-X', 'POST', API, '-H', 'content-type: application/json', '--data-binary', `@${body}`],
      { input: `header = "Authorization: Bearer ${KEY}"\n`, maxBuffer: 64 * 1024 * 1024 });
    writeFileSync(png, Buffer.from(JSON.parse(res.toString()).data[0].b64_json, 'base64'));
  }
  execFileSync('convert', [png, ...out, join(ART, `${name}.webp`)]);
  console.log('ok', name);
}
