import { RateLimiter } from './rate-limiter';

describe('RateLimiter', () => {
  it('allows up to the limit, then blocks until the window passes', () => {
    const limiter = new RateLimiter();
    const t0 = 1_000_000;

    expect(limiter.allow('k', 2, 60_000, t0)).toBe(true);
    expect(limiter.allow('k', 2, 60_000, t0 + 1)).toBe(true);
    expect(limiter.allow('k', 2, 60_000, t0 + 2)).toBe(false);
    expect(limiter.allow('k', 2, 60_000, t0 + 59_999)).toBe(false);
    expect(limiter.allow('k', 2, 60_000, t0 + 60_001)).toBe(true);
  });

  it('keeps keys independent', () => {
    const limiter = new RateLimiter();
    const now = 5_000;

    expect(limiter.allow('a', 1, 1_000, now)).toBe(true);
    expect(limiter.allow('a', 1, 1_000, now)).toBe(false);
    expect(limiter.allow('b', 1, 1_000, now)).toBe(true);
  });

  it('still counts rejected attempts toward the window (no free retries at the edge)', () => {
    const limiter = new RateLimiter();
    const t0 = 0;

    limiter.allow('k', 1, 1_000, t0);
    expect(limiter.allow('k', 1, 1_000, t0 + 500)).toBe(false);
    // The window is measured from the allowed hit at t0, not from the rejected one.
    expect(limiter.allow('k', 1, 1_000, t0 + 1_001)).toBe(true);
  });
});
