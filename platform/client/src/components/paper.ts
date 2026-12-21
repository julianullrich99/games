/** clip-path polygon with deckled (torn paper) edges; stable per seed. `depth` in % of the box. */
export function torn(seed: number, n = 46, depth = 1.4, depthY = depth): string {
  let x = seed;
  const rnd = (d: number) => ((x = (x * 16807) % 2147483647) / 2147483647) * d;
  const pts: string[] = [];
  const h = Math.round(n / 2);
  for (let i = 0; i <= n; i++) pts.push(`${(i * 100) / n}% ${rnd(depthY)}%`);
  for (let i = 0; i <= h; i++) pts.push(`${100 - rnd(depth)}% ${(i * 100) / h}%`);
  for (let i = 0; i <= n; i++) pts.push(`${100 - (i * 100) / n}% ${100 - rnd(depthY)}%`);
  for (let i = 0; i <= h; i++) pts.push(`${rnd(depth)}% ${100 - (i * 100) / h}%`);
  return `polygon(${pts.join(',')})`;
}
