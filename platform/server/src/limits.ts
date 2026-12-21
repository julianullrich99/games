/*
 * Small flood guards. The server is on the open internet; these keep one client from eating it
 * without getting in the way of a family playing behind one router.
 */

/** Refills `perSecond` tokens a second up to `burst`; each event takes one */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(private readonly burst: number, private readonly perSecond: number, private readonly now = () => Date.now()) {
    this.tokens = burst;
    this.last = now();
  }

  take(): boolean {
    const t = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((t - this.last) / 1000) * this.perSecond);
    this.last = t;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** At most `max` events per key within a sliding window */
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(private readonly max: number, private readonly windowMs: number, private readonly now = () => Date.now()) {}

  take(key: string): boolean {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter(at => t - at < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(t);
    return true;
  }

  private prune(t: number): void {
    for (const [key, list] of this.hits) {
      if (list.every(at => t - at >= this.windowMs)) this.hits.delete(key);
    }
  }
}

/**
 * The client's address. Behind the reverse proxy the socket address is the proxy, so the first
 * X-Forwarded-For entry counts (Traefik replaces what an untrusted client sends there).
 */
export function clientIp(forwardedFor: string | string[] | undefined, address: string): string {
  const header = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
  const first = header?.split(',')[0]?.trim();
  return first || address || 'unknown';
}
