import { describe, expect, it, vi, type Mock } from "vitest";
import { handleReview, MAX_BODY_BYTES, type ReviewEnv } from "../app/pages/api/review";

type FetchMock = Mock<(url: string, init: RequestInit) => Promise<Response>>;
type SleepMock = Mock<(ms: number) => Promise<void>>;

const URL_ = "https://alder-oak.example/api/review";
const NOW = new Date("2026-12-04T15:00:00.000Z");
const NOW_ISO = NOW.toISOString();
const KEY = "550e8400-e29b-41d4-a716-446655440000";
const LID = "aod_9f4c2a1b";

/** n8n + secret configured. */
const ENV: ReviewEnv = {
  BOOKING_SECRET: "test-secret",
  N8N_WEBHOOK_BASE_URL: "https://n8n.example",
};

function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { lid: LID, rating: 5, comment: "Painless cleaning, warm team.", ...overrides };
}

function post(payload: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": KEY, ...headers },
    body: JSON.stringify(payload),
  });
}

function okFetch(): FetchMock {
  return vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
}

async function call(
  request: Request,
  options: { env?: ReviewEnv; fetch?: FetchMock; sleep?: SleepMock } = {},
) {
  const fetchMock: FetchMock = options.fetch ?? okFetch();
  const sleep: SleepMock = options.sleep ?? vi.fn(async (_ms: number) => {});
  const res = await handleReview(request, options.env ?? ENV, {
    fetch: fetchMock,
    now: () => NOW,
    sleep,
  });
  const json = (await res.json()) as Record<string, unknown>;
  return { res, body: json, fetch: fetchMock, sleep };
}

function forwarded(fetchMock: FetchMock): { url: string; init: RequestInit; payload: Record<string, unknown> } {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, init, payload: JSON.parse(String(init.body)) as Record<string, unknown> };
}

describe("POST /api/review — transport guards", () => {
  it("rejects non-POST with 405, Allow: POST, no-store and zero fetch", async () => {
    const { res, body: json, fetch } = await call(new Request(URL_, { method: "GET" }));
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(json).toEqual({ status: "invalid", error: "method_not_allowed" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON content type with 415 and zero fetch", async () => {
    const { res, body: json, fetch } = await call(
      new Request(URL_, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "lid=aod_9f4c2a1b&rating=5",
      }),
    );
    expect(res.status).toBe(415);
    expect(json).toEqual({ status: "invalid", error: "unsupported_media_type" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a declared Content-Length over 4096 before reading", async () => {
    const { res, body: json, fetch } = await call(post(body(), { "Content-Length": String(MAX_BODY_BYTES + 1) }));
    expect(MAX_BODY_BYTES).toBe(4096);
    expect(res.status).toBe(413);
    expect(json).toEqual({ status: "invalid", error: "payload_too_large" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an actual body over 4096 bytes even with no Content-Length", async () => {
    const big = JSON.stringify(body({ comment: "x".repeat(MAX_BODY_BYTES) }));
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(big));
        c.close();
      },
    });
    const req = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    const { res, fetch } = await call(req);
    expect(res.status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON with 400 and zero fetch", async () => {
    const req = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });
    const { res, body: json, fetch } = await call(req);
    expect(res.status).toBe(400);
    expect(json).toEqual({ status: "invalid", error: "invalid_json" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("POST /api/review — field validation", () => {
  it("rejects a missing lid with 422 field lid", async () => {
    const { res, body: json, fetch } = await call(post(body({ lid: undefined })));
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", field: "lid" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a malformed lid (uppercase, short, wrong prefix)", async () => {
    for (const lid of ["aod_ABC123", "aod_9f4c", "lead_9f4c2a1b", 42, null]) {
      const { res, body: json, fetch } = await call(post(body({ lid })));
      expect(res.status).toBe(422);
      expect(json).toEqual({ status: "invalid", field: "lid" });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("rejects a missing rating with 422 field rating", async () => {
    const { res, body: json } = await call(post(body({ rating: undefined })));
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", field: "rating" });
  });

  it("rejects out-of-range, fractional and string ratings", async () => {
    for (const rating of [0, 6, 4.5, "5", -1, Number.NaN, null, true]) {
      const { res, body: json, fetch } = await call(post(body({ rating })));
      expect(res.status).toBe(422);
      expect(json).toEqual({ status: "invalid", field: "rating" });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("accepts both rating boundaries", async () => {
    for (const rating of [1, 5]) {
      const { res } = await call(post(body({ rating })));
      expect(res.status).toBe(200);
    }
  });

  it("rejects a comment over 1000 characters after trim", async () => {
    const { res, body: json, fetch } = await call(post(body({ comment: "x".repeat(1001) })));
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", field: "comment" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts exactly 1000 characters and counts after trim", async () => {
    const exact = await call(post(body({ comment: "x".repeat(1000) })));
    expect(exact.res.status).toBe(200);
    const padded = await call(post(body({ comment: `  ${"x".repeat(1000)}  ` })));
    expect(padded.res.status).toBe(200);
  });

  it("rejects a non-string comment", async () => {
    const { res, body: json } = await call(post(body({ comment: 12 })));
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", field: "comment" });
  });

  it("validates before configuration: an invalid field is 422 even with zero env", async () => {
    const { res, fetch } = await call(post(body({ rating: 0 })), { env: {} });
    expect(res.status).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("ignores unknown extra fields", async () => {
    const { res, fetch } = await call(post(body({ service_key: "new_patient_exam", admin: true })));
    expect(res.status).toBe(200);
    const { payload } = forwarded(fetch);
    expect(payload.service_key).toBeUndefined();
    expect(payload.admin).toBeUndefined();
  });
});

describe("POST /api/review — delivery", () => {
  it("answers 503 with zero fetch when the portal env is unconfigured", async () => {
    const { res, body: json, fetch } = await call(post(body()), { env: {} });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 503 when the webhook base is not https", async () => {
    const { res, fetch } = await call(post(body()), {
      env: { BOOKING_SECRET: "test-secret", N8N_WEBHOOK_BASE_URL: "http://n8n.example" },
    });
    expect(res.status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 503 when the downstream rejects the event", async () => {
    const denied: FetchMock = vi.fn(async () => new Response("no", { status: 400 }));
    const { res, body: json } = await call(post(body()), { fetch: denied });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable" });
  });

  it("forwards the review event to /webhook/dental-portal-event with the contract headers", async () => {
    const { fetch } = await call(post(body()));
    const { url, init } = forwarded(fetch);
    expect(url).toBe("https://n8n.example/webhook/dental-portal-event");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json; charset=utf-8");
    expect(headers["X-Booking-Secret"]).toBe("test-secret");
    expect(headers["Idempotency-Key"]).toBe(KEY);
  });

  it("sends the exact payload shape with action review and a null comment when omitted", async () => {
    const { fetch } = await call(post({ lid: LID, rating: 4 }));
    const { payload } = forwarded(fetch);
    expect(payload).toEqual({
      lid: LID,
      action: "review",
      rating: 4,
      comment: null,
      idempotency_key: KEY,
      received_at: NOW_ISO,
    });
  });

  it("trims the comment before forwarding it", async () => {
    const { fetch } = await call(post(body({ comment: "  Great visit.  " })));
    const { payload } = forwarded(fetch);
    expect(payload.comment).toBe("Great visit.");
  });

  it("forwards an empty trimmed comment as null", async () => {
    const { fetch } = await call(post(body({ comment: "   " })));
    const { payload } = forwarded(fetch);
    expect(payload.comment).toBeNull();
  });

  it("replies 200 { status: ok, lid } with no-store", async () => {
    const { res, body: json } = await call(post(body()));
    expect(res.status).toBe(200);
    expect(json).toEqual({ status: "ok", lid: LID });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
  });

  it("keeps the caller's Idempotency-Key on the downstream call", async () => {
    const { fetch } = await call(post(body()));
    const { payload } = forwarded(fetch);
    expect(payload.idempotency_key).toBe(KEY);
  });

  it("mints a UUID key when the header is absent or malformed", async () => {
    const { fetch } = await call(post(body(), { "Idempotency-Key": "not-a-uuid" }));
    const { payload, init } = forwarded(fetch);
    expect(payload.idempotency_key).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(payload.idempotency_key);
  });

  it("retries a retryable downstream failure with the same key and body", async () => {
    let calls = 0;
    const flaky: FetchMock = vi.fn(async () => {
      calls += 1;
      return new Response("busy", { status: calls === 1 ? 502 : 200 });
    });
    const { res, fetch } = await call(post(body()), { fetch: flaky });
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(2);
    const first = fetch.mock.calls[0]?.[1] as RequestInit;
    const second = fetch.mock.calls[1]?.[1] as RequestInit;
    expect(second.body).toBe(first.body);
    expect((second.headers as Record<string, string>)["Idempotency-Key"]).toBe(KEY);
  });
});
