import type { Face, Point } from './face';

/*
 * The selfie filters: paper props (public/art/masks, made by scripts/art-masks.mjs) stuck to points
 * of the face, plus a few distorting mirrors. Lengths are in face widths, so a filter fits every
 * face at every distance, and everything turns with the head.
 */

interface Prop {
  art: string;
  at: 'eyes' | 'eyeL' | 'eyeR' | 'nose' | 'lip' | 'mouth' | 'chin' | 'forehead';
  /** Width in face widths */
  w: number;
  /** Which point of the picture sits on the face's point (0–1, default the middle) */
  ax?: number;
  ay?: number;
  dx?: number;
  dy?: number;
  flip?: boolean;
}

interface Warp {
  at: Prop['at'] | 'jaw';
  /** Radius in face widths */
  r: number;
  /** > 0 magnifies the middle, < 0 shrinks it */
  power: number;
}

export interface SelfieFilter {
  id: string;
  name: { de: string; en: string };
  props?: Prop[];
  warps?: Warp[];
  /** Colour washed over the face */
  tint?: string;
  blush?: boolean;
  /** Shown in the picker when there is no prop */
  icon?: string;
}

export const FILTERS: SelfieFilter[] = [
  { id: 'cool', name: { de: 'Cool', en: 'Cool' }, props: [{ art: 'sunglasses', at: 'eyes', w: 1.12, dy: 0.03 }] },
  { id: 'cat', name: { de: 'Katze', en: 'Cat' }, blush: true, props: [{ art: 'catears', at: 'forehead', w: 1.3, ay: 0.8 }, { art: 'catnose', at: 'nose', w: 1.05, ay: 0.4 }] },
  { id: 'king', name: { de: 'Majestät', en: 'Majesty' }, props: [{ art: 'crown', at: 'forehead', w: 1.12, ay: 0.82 }, { art: 'moustache', at: 'lip', w: 0.72 }] },
  { id: 'clown', name: { de: 'Clown', en: 'Clown' }, blush: true, props: [{ art: 'wig', at: 'forehead', w: 2.05, ay: 0.55 }, { art: 'clownnose', at: 'nose', w: 0.34 }] },
  { id: 'eyes', name: { de: 'Glubschi', en: 'Big eyes' }, icon: '◉◉', warps: [{ at: 'eyeL', r: 0.32, power: 0.74 }, { at: 'eyeR', r: 0.32, power: 0.74 }, { at: 'mouth', r: 0.36, power: -0.5 }] },
  { id: 'pirate', name: { de: 'Pirat', en: 'Pirate' }, props: [{ art: 'eyepatch', at: 'eyeR', w: 0.4 }, { art: 'piratehat', at: 'forehead', w: 1.6, ay: 0.8 }] },
  { id: 'dog', name: { de: 'Hund', en: 'Dog' }, props: [{ art: 'dogear', at: 'forehead', w: 0.42, ay: 0.12, dx: -0.68 }, { art: 'dogear', at: 'forehead', w: 0.42, ay: 0.12, dx: 0.68, flip: true }, { art: 'dognose', at: 'nose', w: 0.5, ay: 0.3 }] },
  { id: 'baron', name: { de: 'Baron', en: 'Baron' }, props: [{ art: 'monocle', at: 'eyeR', w: 0.42, ay: 0.36 }, { art: 'moustache', at: 'lip', w: 0.95 }] },
  { id: 'hero', name: { de: 'Superheld', en: 'Superhero' }, props: [{ art: 'heromask', at: 'eyes', w: 1.12 }], warps: [{ at: 'jaw', r: 0.62, power: 0.5 }] },
  { id: 'santa', name: { de: 'Weihnachtsmann', en: 'Santa' }, blush: true, props: [{ art: 'beard', at: 'lip', w: 1.25, ay: 0.14 }, { art: 'santahat', at: 'forehead', w: 1.4, ay: 0.82 }] },
  { id: 'alien', name: { de: 'Alien', en: 'Alien' }, tint: 'rgba(70, 220, 90, 0.55)', warps: [{ at: 'eyeL', r: 0.32, power: 0.6 }, { at: 'eyeR', r: 0.32, power: 0.6 }], props: [{ art: 'antennae', at: 'forehead', w: 1.05, ay: 0.92 }] },
  { id: 'party', name: { de: 'Partylöwe', en: 'Party animal' }, props: [{ art: 'partyglasses', at: 'eyes', w: 1.35 }] },
  { id: 'wizard', name: { de: 'Zauberer', en: 'Wizard' }, props: [{ art: 'beard', at: 'lip', w: 1.2, ay: 0.14 }, { art: 'wizardhat', at: 'forehead', w: 1.45, ay: 0.86 }] },
  { id: 'nose', name: { de: 'Riechkolben', en: 'Big nose' }, icon: '●', warps: [{ at: 'nose', r: 0.5, power: 0.85 }] },
  { id: 'flowers', name: { de: 'Blumenkind', en: 'Flower child' }, blush: true, props: [{ art: 'flowers', at: 'forehead', w: 1.35, ay: 0.6 }] },
  { id: 'detective', name: { de: 'Schnüffler', en: 'Snoop' }, props: [{ art: 'moustache', at: 'lip', w: 0.8 }, { art: 'fedora', at: 'forehead', w: 1.7, ay: 0.82 }] },
];

const images = new Map<string, HTMLImageElement>();

export const artUrl = (name: string) => `/art/masks/${name}.webp`;

/** Loads a filter's pictures; resolves when it can be drawn */
export async function loadFilter(f: SelfieFilter): Promise<void> {
  await Promise.all((f.props ?? []).map(async ({ art }) => {
    let img = images.get(art);
    if (!img) {
      img = new Image();
      img.src = artUrl(art);
      images.set(art, img);
    }
    await img.decode().catch(() => { images.delete(art); throw new Error(`picture ${art} missing`); });
  }));
}

export const filterReady = (f: SelfieFilter): boolean =>
  (f.props ?? []).every(p => { const img = images.get(p.art); return !!img && img.complete && img.naturalWidth > 0; });

export function drawFilter(ctx: CanvasRenderingContext2D, face: Face, f: SelfieFilter): void {
  for (const w of f.warps ?? []) {
    const at = w.at === 'jaw' ? { x: (face.mouth.x + face.chin.x) / 2, y: (face.mouth.y + face.chin.y) / 2 } : face[w.at];
    warp(ctx, at, w.r * face.width, w.power);
  }
  const height = Math.hypot(face.chin.x - face.forehead.x, face.chin.y - face.forehead.y);
  if (f.tint) {
    ctx.save();
    toFace(ctx, { x: (face.chin.x + face.forehead.x) / 2, y: (face.chin.y + face.forehead.y) / 2 }, face.angle);
    ctx.scale(face.width * 0.56, height * 0.6);
    const g = ctx.createRadialGradient(0, 0, 0.6, 0, 0, 1);
    g.addColorStop(0, f.tint);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  if (f.blush) {
    for (const [eye, side] of [[face.eyeL, -1], [face.eyeR, 1]] as const) {
      ctx.save();
      toFace(ctx, eye, face.angle);
      ctx.translate(side * face.width * 0.07, face.width * 0.27);
      const r = face.width * 0.15, g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, 'rgba(255, 70, 110, 0.5)');
      g.addColorStop(1, 'rgba(255, 70, 110, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, 2 * r, 2 * r);
      ctx.restore();
    }
  }
  for (const p of f.props ?? []) {
    const img = images.get(p.art);
    if (!img?.naturalWidth) continue;
    const w = p.w * face.width, h = w * img.naturalHeight / img.naturalWidth;
    ctx.save();
    toFace(ctx, face[p.at], face.angle);
    ctx.shadowColor = 'rgba(30, 15, 25, 0.35)';
    ctx.shadowBlur = face.width * 0.035;
    ctx.shadowOffsetY = face.width * 0.018;
    ctx.translate((p.dx ?? 0) * face.width, (p.dy ?? 0) * face.width);
    if (p.flip) ctx.scale(-1, 1);
    ctx.drawImage(img, -w * (p.ax ?? 0.5), -h * (p.ay ?? 0.5), w, h);
    ctx.restore();
  }
}

function toFace(ctx: CanvasRenderingContext2D, at: Point, angle: number): void {
  ctx.translate(at.x, at.y);
  ctx.rotate(angle);
}

/** A round magnifying (or shrinking) glass on the picture, without a visible edge */
function warp(ctx: CanvasRenderingContext2D, at: Point, r: number, power: number): void {
  const { width, height } = ctx.canvas;
  const x0 = Math.max(0, Math.floor(at.x - r)), y0 = Math.max(0, Math.floor(at.y - r));
  const w = Math.min(width, Math.ceil(at.x + r)) - x0, h = Math.min(height, Math.ceil(at.y + r)) - y0;
  if (w < 2 || h < 2) return;
  const src = ctx.getImageData(x0, y0, w, h), out = ctx.createImageData(w, h);
  const from = src.data, to = out.data, cx = at.x - x0, cy = at.y - y0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) / r;
      let sx = x, sy = y;
      if (d < 1) {
        const k = 1 - power * (1 - d * d) ** 2;
        sx = Math.min(w - 1.001, Math.max(0, cx + dx * k));
        sy = Math.min(h - 1.001, Math.max(0, cy + dy * k));
      }
      const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
      const a = (iy * w + ix) * 4, right = ix + 1 < w ? 4 : 0, down = iy + 1 < h ? w * 4 : 0, o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        to[o + c] = (from[a + c] * (1 - fx) + from[a + right + c] * fx) * (1 - fy)
          + (from[a + down + c] * (1 - fx) + from[a + down + right + c] * fx) * fy;
      }
      to[o + 3] = 255;
    }
  }
  ctx.putImageData(out, x0, y0);
}
