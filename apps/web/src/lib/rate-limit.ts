import { NextResponse } from "next/server";
import { d1Query, isD1Configured } from "./d1-client";
import { getClientIp } from "./security";

export interface RateLimitPreset {
  readonly limit: number;
  readonly windowSeconds: number;
}

export const RATE_LIMIT_AUTH: RateLimitPreset = {
  limit: 20,
  windowSeconds: 60,
};

export const RATE_LIMIT_SYNC: RateLimitPreset = {
  limit: 30,
  windowSeconds: 60,
};

export const RATE_LIMIT_ADMIN: RateLimitPreset = {
  limit: 60,
  windowSeconds: 60,
};

export const MAX_BUCKETS = 10_000;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

const inMemoryBuckets = new Map<string, number[]>();

export function resetInMemoryRateLimits(): void {
  inMemoryBuckets.clear();
}

export function getInMemoryRateLimitBucketCount(): number {
  return inMemoryBuckets.size;
}

function checkInMemoryRateLimit(
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  nowMs = Date.now()
): RateLimitResult {
  const windowMs = windowSeconds * 1000;
  const cutoffMs = nowMs - windowMs;

  const existing = inMemoryBuckets.get(bucketKey) ?? [];
  const active = existing.filter((ts) => ts > cutoffMs);

  // Refresh LRU order or evict oldest bucket if at capacity
  if (inMemoryBuckets.has(bucketKey)) {
    inMemoryBuckets.delete(bucketKey);
  } else if (inMemoryBuckets.size >= MAX_BUCKETS) {
    const oldestKey = inMemoryBuckets.keys().next().value;
    if (oldestKey !== undefined) {
      inMemoryBuckets.delete(oldestKey);
    }
  }

  if (active.length >= limit) {
    inMemoryBuckets.set(bucketKey, active);
    const oldestActive = active[0] ?? nowMs;
    const resetAt = oldestActive + windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - nowMs) / 1000));
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAt,
      retryAfterSeconds,
    };
  }

  active.push(nowMs);
  inMemoryBuckets.set(bucketKey, active);
  const oldestActive = active[0] ?? nowMs;
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - active.length),
    resetAt: oldestActive + windowMs,
    retryAfterSeconds: 0,
  };
}

export async function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  if (!Number.isInteger(limit) || limit <= 0 || !Number.isInteger(windowSeconds) || windowSeconds <= 0) {
    throw new Error("Rate limit and windowSeconds must be positive integers.");
  }

  if (!isD1Configured()) {
    return checkInMemoryRateLimit(bucketKey, limit, windowSeconds);
  }

  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const expiredThreshold = nowSec - windowSeconds;

  try {
    const result = await d1Query<{ window_start: number; count: number }>(
      `INSERT INTO rate_limits (bucket_key, window_start, count)
       VALUES (?, ?, 1)
       ON CONFLICT(bucket_key) DO UPDATE SET
         count = CASE
           WHEN rate_limits.window_start <= ? THEN 1
           ELSE rate_limits.count + 1
         END,
         window_start = CASE
           WHEN rate_limits.window_start <= ? THEN ?
           ELSE rate_limits.window_start
         END
       RETURNING window_start, count`,
      [bucketKey, nowSec, expiredThreshold, expiredThreshold, nowSec]
    );

    const row = result.results[0];
    if (!row) {
      return checkInMemoryRateLimit(bucketKey, limit, windowSeconds, nowMs);
    }

    const windowStartSec = Number(row.window_start);
    const count = Number(row.count);
    const resetAtSec = windowStartSec + windowSeconds;
    const resetAt = resetAtSec * 1000;

    if (count > limit) {
      const retryAfterSeconds = Math.max(1, resetAtSec - nowSec);
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAt,
        retryAfterSeconds,
      };
    }

    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - count),
      resetAt,
      retryAfterSeconds: 0,
    };
  } catch {
    return checkInMemoryRateLimit(bucketKey, limit, windowSeconds, nowMs);
  }
}

export async function rateLimitAuth(request: Request): Promise<RateLimitResult> {
  const ip = getClientIp(request);
  return checkRateLimit(
    `auth:${ip}`,
    RATE_LIMIT_AUTH.limit,
    RATE_LIMIT_AUTH.windowSeconds
  );
}

export async function rateLimitSync(
  request: Request,
  userSub?: string | null
): Promise<RateLimitResult> {
  const key = userSub && userSub.trim() ? userSub.trim() : getClientIp(request);
  return checkRateLimit(
    `sync:${key}`,
    RATE_LIMIT_SYNC.limit,
    RATE_LIMIT_SYNC.windowSeconds
  );
}

export async function rateLimitAdmin(userSub: string): Promise<RateLimitResult> {
  return checkRateLimit(
    `admin:${userSub}`,
    RATE_LIMIT_ADMIN.limit,
    RATE_LIMIT_ADMIN.windowSeconds
  );
}

export function applyRateLimitHeaders<T extends Response>(
  response: T,
  result: RateLimitResult
): T {
  response.headers.set("X-RateLimit-Limit", String(result.limit));
  response.headers.set("X-RateLimit-Remaining", String(result.remaining));
  response.headers.set("X-RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));
  if (!result.allowed && result.retryAfterSeconds > 0) {
    response.headers.set("Retry-After", String(result.retryAfterSeconds));
  }
  return response;
}

export function rateLimitExceededResponse(result: RateLimitResult): NextResponse {
  const response = NextResponse.json(
    {
      error: "rate_limit_exceeded",
      retryAfterSeconds: result.retryAfterSeconds,
    },
    { status: 429 }
  );
  return applyRateLimitHeaders(response, {
    ...result,
    allowed: false,
    remaining: 0,
  });
}
