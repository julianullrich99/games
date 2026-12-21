import { describe, expect, it } from 'vitest';
import { RateLimiter, TokenBucket, clientIp } from './limits';

describe('limits', () => {
  it('token bucket allows a burst, then refills over time', () => {
    let now = 0;
    const bucket = new TokenBucket(3, 2, () => now);
    expect([bucket.take(), bucket.take(), bucket.take(), bucket.take()]).toEqual([true, true, true, false]);
    now = 500; // one token back
    expect([bucket.take(), bucket.take()]).toEqual([true, false]);
  });

  it('rate limiter counts per key within the window', () => {
    let now = 0;
    const limit = new RateLimiter(2, 1000, () => now);
    expect([limit.take('a'), limit.take('a'), limit.take('a'), limit.take('b')]).toEqual([true, true, false, true]);
    now = 1000;
    expect(limit.take('a')).toBe(true);
  });

  it('takes the first forwarded address, else the socket address', () => {
    expect(clientIp('1.2.3.4, 10.0.0.1', '10.0.0.1')).toBe('1.2.3.4');
    expect(clientIp(['5.6.7.8'], '10.0.0.1')).toBe('5.6.7.8');
    expect(clientIp(undefined, '10.0.0.1')).toBe('10.0.0.1');
  });
});
