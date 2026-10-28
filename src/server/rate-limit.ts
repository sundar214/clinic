import { tooMany } from "./errors";

// In-memory fixed-window limiter. Fine for one app instance; move to Redis
// (or the database) before running more than one instance.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  b.count += 1;
  if (b.count > limit) throw tooMany();
}

export function resetRateLimits() {
  buckets.clear();
}
