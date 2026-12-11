// Per-IP fixed-window rate limiter for Cloudflare Workers routes.
// Uses an injectable Map store and clock for deterministic tests, with a module-level
// fallback Map that evicts expired entries when size exceeds 1000.

export interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
  store?: Map<string, RateLimitEntry>;
  now?: () => number;
}

export type RateLimiter = (request: Request) => RateLimitResult;

export const DEFAULT_RATE_LIMIT = 10;
export const DEFAULT_WINDOW_MS = 60_000;
const MAX_STORE_SIZE = 1000;

const defaultStore = new Map<string, RateLimitEntry>();

/** Clears the module-level rate limit store (intended for tests). */
export function resetRateLimitStore(): void {
  defaultStore.clear();
}

/** Extracts client IP: CF-Connecting-IP -> first X-Forwarded-For -> "unknown". */
export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get("CF-Connecting-IP")?.trim();
  if (cfIp) return cfIp;

  const xff = request.headers.get("X-Forwarded-For");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

function evictExpired(store: Map<string, RateLimitEntry>, nowMs: number): void {
  for (const [key, entry] of store) {
    if (entry.resetAt <= nowMs) {
      store.delete(key);
    }
  }
}

export function checkRateLimit(request: Request, options: RateLimitOptions = {}): RateLimitResult {
  const limit = options.limit ?? DEFAULT_RATE_LIMIT;
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  if (limit <= 0) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil(windowMs / 1000)),
    };
  }
  const store = options.store ?? defaultStore;
  const nowMs = (options.now ?? Date.now)();

  if (store.size >= MAX_STORE_SIZE) {
    evictExpired(store, nowMs);
    if (store.size >= MAX_STORE_SIZE) {
      const oldest = store.keys().next().value;
      if (oldest !== undefined) store.delete(oldest);
    }
  }

  const ip = extractClientIp(request);
  const existing = store.get(ip);

  if (!existing || existing.resetAt <= nowMs) {
    const resetAt = nowMs + windowMs;
    store.set(ip, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSec: 0,
    };
  }

  if (existing.count >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSec: 0,
  };
}

export function createRateLimiter(options: RateLimitOptions = {}): RateLimiter {
  const store = options.store ?? new Map<string, RateLimitEntry>();
  return (request: Request) => checkRateLimit(request, { ...options, store });
}
