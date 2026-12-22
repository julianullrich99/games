/** Avatars a player can pick (shown on a coloured circle) */
export const AVATARS = [
  '🦊', '🐼', '🐸', '🐙', '🦁', '🐯', '🐨', '🐵', '🦄', '🐲', '🐧', '🦉',
  '🐢', '🦋', '🐝', '🐳', '🦖', '🐰', '🐻', '🐷', '🐮', '🦔', '🦩', '🐌',
  '👽', '🤖', '👻', '🎃', '🌵', '🍄', '🍕', '🌈', '⭐', '🔥', '🎸', '🎩',
];

/**
 * Illustration per avatar (same order as AVATARS): /art/avatars/<slug>.webp, drawn by
 * scripts/gen-art.mjs. The emoji stays the stored value, so saved picks keep working.
 */
const ART_SLUGS = [
  'fox', 'panda', 'frog', 'octopus', 'lion', 'tiger', 'koala', 'monkey', 'unicorn', 'dragon', 'penguin', 'owl',
  'turtle', 'butterfly', 'bee', 'whale', 'dino', 'rabbit', 'bear', 'pig', 'cow', 'hedgehog', 'flamingo', 'snail',
  'alien', 'robot', 'ghost', 'pumpkin', 'cactus', 'mushroom', 'pizza', 'rainbow', 'star', 'fire', 'guitar', 'tophat',
];

/** A player's own selfie: the server gives every upload a new random id (never taken from a client) */
const SELFIE = /^selfie:([a-f0-9]{24})$/;
/** Start of the only picture format a selfie can have */
export const SELFIE_DATA = 'data:image/jpeg;base64,';
/** The picture itself, decoded; its data URL has to fit into one socket message (64 KB) */
export const MAX_SELFIE_BYTES = 40_000;

export const isSelfie = (avatar: string | null | undefined): boolean => !!avatar && SELFIE.test(avatar);

/** URL of the avatar's picture, or null (unknown avatar: show the emoji or initial) */
export function avatarArt(avatar: string | null | undefined): string | null {
  const selfie = avatar && SELFIE.exec(avatar);
  if (selfie) return `/api/selfies/${selfie[1]}`;
  // On the own device, before it is uploaded
  if (avatar?.startsWith(SELFIE_DATA)) return avatar;
  const i = avatar ? AVATARS.indexOf(avatar) : -1;
  return i >= 0 && ART_SLUGS[i] ? `/art/avatars/${ART_SLUGS[i]}.webp` : null;
}

export function isAvatar(value: unknown): value is string {
  return typeof value === 'string' && AVATARS.includes(value);
}

/** Stable default for a name (players who never picked one) */
export function defaultAvatar(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return AVATARS[h % AVATARS.length];
}
