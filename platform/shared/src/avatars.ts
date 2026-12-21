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

/** URL of the avatar's illustration, or null (unknown avatar: show the emoji or initial) */
export function avatarArt(avatar: string | null | undefined): string | null {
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
