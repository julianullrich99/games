#!/usr/bin/env node
/*
 * Schwindel's film-noir illustrations, made with the own FLUX.2 server (see gen-art.mjs).
 * Run once by hand; the WebP files are committed.
 *
 *   IMG_KEY_FILE=... node scripts/art-schwindel.mjs [--force] [only-these-names...]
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
const RAW = process.env.ART_RAW ?? '/tmp/schwindel-art-raw';
const ART = new URL('../games/schwindel/client/art/', import.meta.url).pathname;
const ICONS = new URL('../platform/client/public/art/games/', import.meta.url).pathname;
if (!KEY) throw new Error('IMG_KEY or IMG_KEY_FILE missing');

const STYLE = 'Film noir graphic novel illustration, bold painterly ink shapes, deep midnight blue and black palette with warm amber lamp light and one crimson red accent, dramatic hard light, long shadows, venetian blind shadow stripes, drifting smoke haze, subtle film grain, no text, no letters, no writing, no signs';
const wide = (w, q) => ['-resize', `${w}x`, '-quality', String(q)];

const JOBS = [
  ['city', '1536x864', wide(1600, 72), 'Rainy 1940s city skyline at night seen from a rooftop, wet roofs in the foreground, two searchlight beams crossing in the cloudy sky, a small silhouette of a detective with fedora and trench coat on the far left edge, large empty dark sky in the middle, moody and cinematic.'],
  ['office', '1536x864', wide(1600, 72), 'Empty 1940s private detective office at night, wide shot, large window with venetian blinds on the left throwing striped light across a bare dark wall, old wooden desk with a lit green banker lamp and a black telephone at the bottom right, a hat on a coat stand, the big wall in the middle is empty and dark, no people.'],
  ['room', '1536x864', wide(1600, 72), 'Empty police interrogation room, wide symmetrical shot, one single metal lamp hanging from the ceiling in the center throwing a strong cone of light down on a bare wooden table with one empty chair, dark concrete walls, smoke in the light cone, no people.'],
  ['clueless', '1536x864', wide(1000, 74), 'Police lineup: five comical characters in trench coats and hats standing side by side against a dark wall in hard spotlight, four of them look sly and confident, the one in the middle is totally clueless, shrugging with raised hands, wide eyes and an embarrassed crooked grin, humorous.'],
  ['lies', '1536x864', wide(1000, 74), 'Humorous: a sweating wooden puppet man with an extremely long wooden nose, wearing a suit and tie, sits under a glaring interrogation lamp connected to an old lie detector machine with paper strip and needles, nervous innocent smile.'],
  ['expert', '1536x864', wide(1000, 74), 'Humorous: a shady fake professor with a crooked glued-on moustache, thick round glasses and a too large lab coat lectures from a wooden lectern with a raised finger and a deadly serious face, behind his back he hides a small rubber duck and a sausage, theatrical spotlight.'],
  ['stage', '1536x864', wide(1600, 72), 'Empty 1940s jazz club stage, heavy crimson red velvet curtain, three spotlights from above crossing in the smoke, dark blue shadows at the sides, polished wooden stage floor, large empty middle, glamorous, no people, no instruments.'],
  // One picture per step of Ronny's explanations
  ['x-secret', '1536x864', wide(900, 72), 'Top view of a round dark table in a smoky back room, five hands of shady characters in coat sleeves each hold a small glowing screen, four screens glow warm amber, one single screen glows crimson red and its hand trembles, no symbols on the screens.'],
  ['x-speak', '1536x864', wide(900, 72), 'A nervous man in trench coat and hat stands alone in a bright spotlight and speaks loudly with one hand at his mouth, a big empty comic speech balloon made of smoke next to him, dark silhouettes of listeners in hats in the foreground.'],
  ['x-mask', '1536x864', wide(900, 72), 'Humorous close-up: a sweating nervous man in a fedora hides his worried face behind a calm smiling white theater mask that he holds in his hand, half shadow.'],
  ['x-point', '1536x864', wide(900, 72), 'Humorous: many hands with coat sleeves from all sides point their index fingers at one shocked man in a hat in the middle who raises both hands, hard spotlight.'],
  ['x-loot', '1536x864', wide(900, 72), 'An open old leather suitcase on a dark table full of shining gold coins, warm golden glow from inside lights the smoke, a sly fox in a fedora and trench coat leans over it with a grin.'],
  ['x-type', '1536x864', wide(900, 72), 'Close-up of an old black typewriter in lamp light with a completely blank sheet of paper, two hands in suit sleeves typing frantically, sweat drops, cigarette smoke, more blank crumpled paper balls around.'],
  ['x-cards', '1536x864', wide(900, 72), 'Humorous: a man in a suit fans out exactly three large blank playing cards towards the viewer: the left card is plain white, the middle card is plain white, only the right card is plain crimson red. He grins guiltily behind the cards, one bead of sweat, lamp light. Two white cards and one single red card, completely blank.'],
  ['x-seat', '1536x864', wide(900, 72), 'Humorous: a nervous sweating man in a suit sits on a chair under a glaring hanging interrogation lamp, behind a dark window the silhouettes of a curious crowd in hats watch him.'],
  ['x-experts', '1536x864', wide(900, 72), 'Humorous: two shady crooks disguised as professors, both with crooked glued-on beards, thick glasses and white lab coats, stand back to back with folded arms and pompous serious faces in a spotlight.'],
  ['x-talk', '1536x864', wide(900, 72), 'Humorous: a fake professor with a crooked glued-on moustache speaks deadly seriously into a big vintage microphone, next to him a huge pocket stopwatch without numbers hangs in the smoky spotlight.'],
  ['x-suitcase', '1536x864', wide(900, 72), 'Humorous: a man in a trench coat opens one side of his coat like a black market dealer, inside the coat hang a rubber duck, a toy giraffe, a sausage and an alarm clock, sly look to the side, lantern light.'],
  ['x-search', '1536x864', wide(900, 72), 'A sly fox detective in fedora and trench coat inspects an open suitcase at a customs desk with a big magnifying glass, inside the suitcase a toy giraffe, a rubber duck and a cactus, dramatic lamp light.'],
  ['ronny', '768x768', ['-gravity', 'center', '-resize', '420x420', '-quality', '80'], 'Portrait bust of a charming sly fox in a detective fedora and trench coat with a loosened red tie, he speaks into a chrome vintage microphone with an open grinning mouth and looks straight at the viewer, one raised eyebrow, isolated on a pure solid black background, no smoke.'],
  ['icon', '768x768', ['-gravity', 'center', '-crop', '80%x80%+0+0', '+repage', '-resize', '256x256', '-quality', '82'], 'Game icon: a sly winking fox in a detective fedora and trench coat holding a magnifying glass in front of one eye, crossed fingers behind the back, bold and simple, centered, filling the frame, crimson red background edge to edge.'],
];

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter(a => !a.startsWith('--'));
mkdirSync(RAW, { recursive: true });
mkdirSync(ART, { recursive: true });
for (const [name, size, out, subject] of JOBS) {
  if (only.length && !only.includes(name)) continue;
  const png = join(RAW, `${name}.png`);
  if (force || !existsSync(png)) {
    const body = join(RAW, `${name}.json`);
    writeFileSync(body, JSON.stringify({ prompt: `${STYLE}. ${subject}`, size }));
    // The key goes in through stdin (curl config), so it never shows up in the process list
    const res = execFileSync('flock', [LOCK, 'curl', '-sS', '--fail', '-m', '240', '-K', '-', '-X', 'POST', API, '-H', 'content-type: application/json', '--data-binary', `@${body}`],
      { input: `header = "Authorization: Bearer ${KEY}"\n`, maxBuffer: 64 * 1024 * 1024 });
    writeFileSync(png, Buffer.from(JSON.parse(res.toString()).data[0].b64_json, 'base64'));
  }
  const target = name === 'icon' ? join(ICONS, 'schwindel.webp') : join(ART, `${name}.webp`);
  execFileSync('convert', [png, ...out, target]);
  console.log('ok', name);
}
