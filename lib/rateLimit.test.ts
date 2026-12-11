import { describe, expect, it, beforeEach } from "vitest";
import {
  checkRateLimit,
  createRateLimiter,
  DEFAULT_RATE_LIMIT,
  DEFAULT_WINDOW_MS,
  extractClientIp,
  resetRateLimitStore,
  type RateLimitEntry,
} from "./rateLimit";

function reqWithHeaders(headers: Record<string, string> = {}): Request {
  return new Request("https://alder-oak.example/api/intake", {
    method: "POST",
    headers,
  });
}

describe("extractClientIp", () => {
  it("prefers CF-Connecting-IP over X-Forwarded-For", () => {
    const req = reqWithHeaders({
      "CF-Connecting-IP": " 203.0.113.10 ",
      "X-Forwarded-For": "198.51.100.1, 198.51.100.2",
    });
    expect(extractClientIp(req)).toBe("203.0.113.10");
  });

  it("falls back to the first IP in X-Forwarded-For", () => {
    const req = reqWithHeaders({
      "X-Forwarded-For": " 198.51.100.42, 10.0.0.1 ",
    });
    expect(extractClientIp(req)).toBe("198.51.100.42");
  });

  it("falls back to 'unknown' when no IP headers are present", () => {
    expect(extractClientIp(reqWithHeaders())).toBe("unknown");
  });
});

describe("checkRateLimit", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("allows up to the default limit (10) per 60s window and blocks the 11th", () => {
    let nowMs = 1_000_000;
    const store = new Map<string, RateLimitEntry>();
    const req = reqWithHeaders({ "CF-Connecting-IP": "203.0.113.5" });

    for (let i = 1; i <= DEFAULT_RATE_LIMIT; i++) {
      const res = checkRateLimit(req, { store, now: () => nowMs });
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(DEFAULT_RATE_LIMIT - i);
      expect(res.retryAfterSec).toBe(0);
    }

    nowMs += 15_000; // 45s remaining in window
    const blocked = checkRateLimit(req, { store, now: () => nowMs });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBe(45);
  });

  it("resets the window after windowMs elapses", () => {
    let nowMs = 5_000;
    const limiter = createRateLimiter({ limit: 2, windowMs: 10_000, now: () => nowMs });
    const req = reqWithHeaders({ "CF-Connecting-IP": "203.0.113.9" });

    expect(limiter(req).allowed).toBe(true);
    expect(limiter(req).allowed).toBe(true);
    expect(limiter(req).allowed).toBe(false);

    nowMs += 10_000;
    const afterReset = limiter(req);
    expect(afterReset.allowed).toBe(true);
    expect(afterReset.remaining).toBe(1);
    expect(afterReset.retryAfterSec).toBe(0);
  });

  it("isolates limits per client IP", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: DEFAULT_WINDOW_MS, now: () => 1_000 });
    const reqA = reqWithHeaders({ "CF-Connecting-IP": "203.0.113.1" });
    const reqB = reqWithHeaders({ "CF-Connecting-IP": "203.0.113.2" });

    expect(limiter(reqA).allowed).toBe(true);
    expect(limiter(reqA).allowed).toBe(false);
    expect(limiter(reqB).allowed).toBe(true);
  });

  it("evicts expired entries when store size exceeds 1000", () => {
    const store = new Map<string, RateLimitEntry>();
    for (let i = 0; i < 1001; i++) {
      store.set(`10.0.${Math.floor(i / 256)}.${i % 256}`, { count: 1, resetAt: 500 });
    }
    expect(store.size).toBe(1001);

    const res = checkRateLimit(reqWithHeaders({ "CF-Connecting-IP": "203.0.113.99" }), {
      store,
      now: () => 1_000,
    });
    expect(res.allowed).toBe(true);
    expect(store.size).toBe(1);
  });

  it("denies immediately without inserting when limit <= 0", () => {
    const store = new Map<string, RateLimitEntry>();
    const req = reqWithHeaders({ "CF-Connecting-IP": "203.0.113.77" });

    for (const limit of [0, -1]) {
      const res = checkRateLimit(req, { limit, windowMs: 30_000, store, now: () => 1_000 });
      expect(res).toEqual({ allowed: false, remaining: 0, retryAfterSec: 30 });
      expect(store.size).toBe(0);
    }
  });

  it("evicts the oldest entry when store hits cap with unexpired entries", () => {
    const store = new Map<string, RateLimitEntry>();
    for (let i = 0; i < 1000; i++) {
      store.set(`10.0.${Math.floor(i / 256)}.${i % 256}`, { count: 1, resetAt: 60_000 });
    }
    expect(store.has("10.0.0.0")).toBe(true);

    const res = checkRateLimit(reqWithHeaders({ "CF-Connecting-IP": "203.0.113.88" }), {
      store,
      now: () => 1_000,
    });
    expect(res.allowed).toBe(true);
    expect(store.size).toBe(1000);
    expect(store.has("10.0.0.0")).toBe(false);
    expect(store.has("203.0.113.88")).toBe(true);
  });
});
