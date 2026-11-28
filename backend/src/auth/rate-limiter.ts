import { Injectable } from '@nestjs/common';

type Bucket = { hits: number[]; windowMs: number };

const SWEEP_EVERY_MS = 10 * 60 * 1000;

/**
 * In-memory sliding-window limiter. Counts every attempt, successful or not.
 * Per process: fine for one Render instance; move to Postgres/Redis if we scale out.
 */
@Injectable()
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private lastSweep = Date.now();

  /** Records an attempt. Returns false when `key` is already at `limit` within `windowMs`. */
  allow(
    key: string,
    limit: number,
    windowMs: number,
    now = Date.now(),
  ): boolean {
    this.maybeSweep(now);

    const bucket = this.buckets.get(key) ?? { hits: [], windowMs };
    bucket.hits = bucket.hits.filter((t) => t > now - windowMs);

    if (bucket.hits.length >= limit) {
      this.buckets.set(key, bucket);
      return false;
    }

    bucket.hits.push(now);
    this.buckets.set(key, bucket);
    return true;
  }

  private maybeSweep(now: number): void {
    if (now - this.lastSweep < SWEEP_EVERY_MS) {
      return;
    }
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      const newest = bucket.hits[bucket.hits.length - 1] ?? 0;
      if (newest <= now - bucket.windowMs) {
        this.buckets.delete(key);
      }
    }
  }
}
