/** Avatars a player can pick (shown on a coloured circle) */
export const AVATARS = [
  '🦊', '🐼', '🐸', '🐙', '🦁', '🐯', '🐨', '🐵', '🦄', '🐲', '🐧', '🦉',
  '🐢', '🦋', '🐝', '🐳', '🦖', '🐰', '🐻', '🐷', '🐮', '🦔', '🦩', '🐌',
  '👽', '🤖', '👻', '🎃', '🌵', '🍄', '🍕', '🌈', '⭐', '🔥', '🎸', '🎩',
];

export function isAvatar(value: unknown): value is string {
  return typeof value === 'string' && AVATARS.includes(value);
}

/** Stable default for a name (players who never picked one) */
export function defaultAvatar(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return AVATARS[h % AVATARS.length];
}
