import { randomBytes } from 'node:crypto';
import { MAX_SELFIE_BYTES, SELFIE_DATA } from '@games/shared';

/** A player's picture: lives and dies with the player in the room, never written anywhere else */
export interface Selfie {
  /** Random and new per upload, so the picture's URL can't be guessed and can be cached */
  id: string;
  /** The JPEG, base64 */
  data: string;
}

const MAX_SIDE = 640;

/** Checks an uploaded data URL: really a small JPEG, nothing else */
export function readSelfie(value: unknown): Selfie | null {
  if (typeof value !== 'string' || !value.startsWith(SELFIE_DATA)) return null;
  const data = value.slice(SELFIE_DATA.length);
  if (data.length > Math.ceil(MAX_SELFIE_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  const size = jpegSize(Buffer.from(data, 'base64'));
  if (!size || size.width < 32 || size.height < 32 || size.width > MAX_SIDE || size.height > MAX_SIDE) return null;
  return { id: randomBytes(12).toString('hex'), data };
}

/** Width and height from the JPEG's frame header, null when it isn't one */
function jpegSize(b: Buffer): { width: number; height: number } | null {
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    // Start of frame, all kinds (C4, C8 and CC are something else)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    if (marker === 0xda) return null;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
