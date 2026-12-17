export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtUnix: number;
  retryAfterSec: number;
}

interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();
let opCounter = 0;

function pruneStaleBuckets(now: number, windowMs: number) {
  for (const [key, entry] of buckets.entries()) {
    const active = entry.timestamps.filter((ts) => now - ts < windowMs);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      entry.timestamps = active;
    }
  }
}

export function checkSlidingRateLimit(
  bucketKey: string,
  limitPerWindow: number,
  windowMs = 60_000
): RateLimitCheckResult {
  const now = Date.now();
  const limit = Math.max(1, Math.floor(limitPerWindow));

  if (++opCounter % 200 === 0 || buckets.size > 5000) {
    pruneStaleBuckets(now, windowMs);
  }

  let entry = buckets.get(bucketKey);
  if (!entry) {
    entry = { timestamps: [] };
    buckets.set(bucketKey, entry);
  }

  const cutoff = now - windowMs;
  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  const oldestTs = entry.timestamps[0] ?? now;
  const resetAtMs = oldestTs + windowMs;
  const resetAtUnix = Math.ceil(resetAtMs / 1000);
  const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - now) / 1000));

  if (entry.timestamps.length >= limit) {
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAtUnix,
      retryAfterSec,
    };
  }

  entry.timestamps.push(now);
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - entry.timestamps.length),
    resetAtUnix,
    retryAfterSec,
  };
}

export function buildRateLimitHeaders(res?: RateLimitCheckResult | null): Record<string, string> {
  if (!res) return {};
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(res.limit),
    "X-RateLimit-Remaining": String(res.remaining),
    "X-RateLimit-Reset": String(res.resetAtUnix),
  };
  if (!res.allowed) {
    headers["Retry-After"] = String(res.retryAfterSec);
  }
  return headers;
}
