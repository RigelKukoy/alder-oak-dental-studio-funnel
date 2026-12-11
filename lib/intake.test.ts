import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { handleIntake, MAX_BODY_BYTES, type IntakeEnv } from "../app/pages/api/intake";
import { createRateLimiter, resetRateLimitStore, type RateLimiter } from "./rateLimit";

type FetchMock = Mock<(url: string, init: RequestInit) => Promise<Response>>;
type SleepMock = Mock<(ms: number) => Promise<void>>;

const URL_ = "https://alder-oak.example/api/intake";
// 2026-12-04T15:00Z = Dec 4, 07:00 in America/Los_Angeles.
const NOW = new Date("2026-12-04T15:00:00.000Z");
const NOW_ISO = NOW.toISOString();
const LID_RE = /^aod_[0-9a-f]{8}$/;
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY = "550e8400-e29b-41d4-a716-446655440000";

/** n8n + secret configured; no GHL calendar env (calendarUrl stays null). */
const ENV: IntakeEnv = {
  BOOKING_SECRET: "test-secret",
  N8N_WEBHOOK_BASE_URL: "https://n8n.example",
};

function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Dana Reyes",
    phone: "(503) 555-0123",
    email: "dana@example.com",
    booking_for_other: false,
    service_key: "new_patient_exam",
    preferred_date: "2026-12-12", // Saturday inside the window
    time_window: "weekday_morning",
    message: "Mild sensitivity on upper left molar.",
    consent: true,
    company: "",
    ...overrides,
  };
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

beforeEach(() => {
  resetRateLimitStore();
});

async function call(
  request: Request,
  options: { env?: IntakeEnv; fetch?: FetchMock; sleep?: SleepMock; rateLimiter?: RateLimiter } = {},
) {
  const fetchMock: FetchMock = options.fetch ?? okFetch();
  const sleep: SleepMock = options.sleep ?? vi.fn(async (_ms: number) => {});
  const res = await handleIntake(request, options.env ?? ENV, {
    fetch: fetchMock,
    now: () => NOW,
    sleep,
    rateLimiter: options.rateLimiter,
  });
  const json = (await res.json()) as Record<string, unknown>;
  return { res, body: json, fetch: fetchMock, sleep };
}

function forwardedBody(fetchMock: FetchMock): Record<string, unknown> {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

describe("POST /api/intake — transport guards", () => {
  it("rejects non-POST with 405, Allow: POST and the contract body", async () => {
    const { res, body: json, fetch } = await call(new Request(URL_, { method: "GET" }));
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(json).toEqual({ status: "invalid", error: "method_not_allowed", lid: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON content type with 415", async () => {
    const { res, body: json } = await call(
      new Request(URL_, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "name=x",
      }),
    );
    expect(res.status).toBe(415);
    expect(json).toEqual({ status: "invalid", error: "unsupported_media_type", lid: null });
  });

  it("accepts application/json with a charset parameter", async () => {
    const { res } = await call(post(body(), { "Content-Type": "application/json; charset=utf-8" }));
    expect(res.status).toBe(200);
  });

  it("rejects a declared Content-Length over 4096 before reading", async () => {
    const { res, body: json } = await call(post(body(), { "Content-Length": String(MAX_BODY_BYTES + 1) }));
    expect(MAX_BODY_BYTES).toBe(4096);
    expect(res.status).toBe(413);
    expect(json).toEqual({ status: "invalid", error: "payload_too_large", lid: null });
  });

  it("rejects a garbage Content-Length (fail closed)", async () => {
    const { res } = await call(post(body(), { "Content-Length": "abc" }));
    expect(res.status).toBe(413);
  });

  it("rejects an actual body over 4096 bytes even with no Content-Length", async () => {
    const big = JSON.stringify({ ...body(), message: "x".repeat(MAX_BODY_BYTES) });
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
    const { res, body: json } = await call(req);
    expect(res.status).toBe(413);
    expect(json).toEqual({ status: "invalid", error: "payload_too_large", lid: null });
  });

  it("counts bytes, not characters (multi-byte body over the cap)", async () => {
    const req = post(body({ message: "€".repeat(1400) }));
    req.headers.delete("Content-Length");
    const { res } = await call(req);
    expect(res.status).toBe(413);
  });

  it("rejects malformed JSON with 400", async () => {
    const req = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{nope",
    });
    const { res, body: json } = await call(req);
    expect(res.status).toBe(400);
    expect(json).toEqual({ status: "invalid", error: "invalid_json", lid: null });
  });

  it.each([["[]"], ["null"], ['"str"'], ["42"]])("rejects non-object JSON %s with 400", async (raw) => {
    const req = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: raw,
    });
    const { res, body: json } = await call(req);
    expect(res.status).toBe(400);
    expect(json).toEqual({ status: "invalid", error: "invalid_json", lid: null });
  });

  it("sets no-store on every response", async () => {
    const { res } = await call(post(body({ name: "" })));
    expect(res.status).toBe(422);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
  });
});

describe("POST /api/intake — field validation", () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ["name", { name: "   " }],
    ["name", { name: 42 }],
    ["name", { name: "n".repeat(101) }],
    ["phone", { phone: "call me" }],
    ["phone", { phone: "555-01" }],
    ["phone", { phone: ["5035550123"] }],
    ["email", { email: "dana.example.com" }],
    ["email", { email: "dana@example" }],
    ["email", { email: `${"a".repeat(250)}@x.com` }],
    ["service_key", { service_key: undefined }],
    ["service_key", { service_key: 42 }],
    ["preferred_date", { preferred_date: "2026-12-06" }], // Sunday
    ["preferred_date", { preferred_date: "2026-12-01" }], // past
    ["preferred_date", { preferred_date: "2027-03-05" }], // +91 days
    ["preferred_date", { preferred_date: "12/12/2026" }],
    ["time_window", { time_window: "evening" }],
    ["time_window", { time_window: null }],
    ["message", { message: 7 }],
    ["message", { message: "m".repeat(1001) }],
    ["consent", { consent: "true" }],
    ["consent", { consent: false }],
    ["consent", { consent: undefined }],
    ["booking_for_other", { booking_for_other: "yes" }],
  ];

  it.each(cases)("rejects bad %s with 422 invalid_field", async (field, patch) => {
    const { res, body: json, fetch } = await call(post(body(patch)));
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", error: "invalid_field", field, lid: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports the first failing field in contract table order", async () => {
    const { body: json } = await call(post(body({ name: "", email: "bad", consent: false })));
    expect(json).toEqual({ status: "invalid", error: "invalid_field", field: "name", lid: null });
  });

  it("accepts a valid body with no zip (ZIP is not a public-form field)", async () => {
    const payload = body();
    delete (payload as Record<string, unknown>).zip;
    const { res } = await call(post(payload));
    expect(res.status).toBe(200);
  });

  it("rejects the retired visit/day/window keys via missing service_key", async () => {
    const payload = body();
    delete (payload as Record<string, unknown>).service_key;
    const { res, body: json } = await call(
      post({ ...payload, visit: "new_patient_exam", day: "Tuesday", window: "Weekday morning" }),
    );
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", error: "invalid_field", field: "service_key", lid: null });
  });

  it("declines a string key that is not on the service sheet", async () => {
    const { res, body: json, fetch } = await call(post(body({ service_key: "sedation" })));
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", error: "visit_not_offered", field: "service_key", lid: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("declines the old kebab-case key", async () => {
    const { body: json } = await call(post(body({ service_key: "hygiene" })));
    expect(json).toEqual({ status: "invalid", error: "visit_not_offered", field: "service_key", lid: null });
  });

  it("does not treat inherited object keys as service keys", async () => {
    const { body: json } = await call(post(body({ service_key: "constructor" })));
    expect(json).toEqual({ status: "invalid", error: "visit_not_offered", field: "service_key", lid: null });
  });

  it("requires patient_name only while booking for someone else", async () => {
    const off = await call(post(body({ booking_for_other: false, patient_name: "" })));
    expect(off.res.status).toBe(200);

    const missing = await call(post(body({ booking_for_other: true, patient_name: "" })));
    expect(missing.body).toEqual({ status: "invalid", error: "invalid_field", field: "patient_name", lid: null });

    const ok = await call(post(body({ booking_for_other: true, patient_name: "Leo Reyes" })));
    expect(ok.res.status).toBe(200);
  });

  it("validates patient_relationship only while booking for someone else", async () => {
    const bad = await call(post(body({ booking_for_other: true, patient_name: "Leo Reyes", patient_relationship: "cousin" })));
    expect(bad.body).toEqual({
      status: "invalid",
      error: "invalid_field",
      field: "patient_relationship",
      lid: null,
    });

    const blank = await call(post(body({ booking_for_other: true, patient_name: "Leo", patient_relationship: "" })));
    expect(blank.res.status).toBe(200);
  });
});

describe("POST /api/intake — success reply and forwarding", () => {
  it("answers the contract success shape with the sheet deposit and a fresh lid", async () => {
    const { res, body: json } = await call(post(body()));
    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(json.lid).toMatch(LID_RE);
    expect(json.deposit).toEqual({ required: true, amountCents: 2500, display: "$25" });
    expect(json.calendarUrl).toBeNull();
  });

  it("returns the sheet deposit object even when no deposit is required", async () => {
    const { body: json } = await call(post(body({ service_key: "hygiene_recall" })));
    expect(json.deposit).toEqual({ required: false, amountCents: 0, display: "$0" });
  });

  it("mints a distinct lid per request", async () => {
    const a = await call(post(body()));
    const b = await call(post(body()));
    expect(a.body.lid).not.toBe(b.body.lid);
  });

  it("forwards to /webhook/dental-intake with the contract headers and body", async () => {
    const { fetch } = await call(post(body()));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe("https://n8n.example/webhook/dental-intake");
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json; charset=utf-8");
    expect(headers["X-Booking-Secret"]).toBe("test-secret");
    expect(headers["Idempotency-Key"]).toBe(KEY);
  });

  it("strips a trailing slash from the webhook base URL", async () => {
    const { fetch } = await call(post(body()), {
      env: { ...ENV, N8N_WEBHOOK_BASE_URL: "https://n8n.example/" },
    });
    expect(fetch.mock.calls[0]?.[0]).toBe("https://n8n.example/webhook/dental-intake");
  });

  it("forwards every client and server-added field with sheet money", async () => {
    const { body: json, fetch } = await call(
      post(
        body({
          email: "  Dana@Example.COM ",
          name: "  Dana Marie Reyes ",
          booking_for_other: true,
          patient_name: "  Leo Reyes ",
          patient_relationship: "child",
          message: "  Sensitive molar  ",
          utm_source: "meta_ads",
          utm_medium: "cpc",
          utm_campaign: "portland_invisalign_q4",
          utm_content: "video_ad_02",
          utm_term: "invisalign_portland",
          ref: "aod_000142",
          landing_url: "https://alderoak.example/?utm_source=meta_ads",
          // A client must never influence money.
          price_cents: 1,
          deposit_cents: 1,
          deposit_required: false,
        }),
      ),
    );
    expect(forwardedBody(fetch)).toEqual({
      lid: json.lid,
      idempotency_key: KEY,
      received_at: NOW_ISO,
      source: "website_intake",
      language: "en",
      first_name: "Dana",
      last_name: "Marie Reyes",
      full_name: "Dana Marie Reyes",
      email: "dana@example.com",
      phone: "+15035550123",
      booking_for_other: true,
      patient_name: "Leo Reyes",
      patient_relationship: "child",
      service_key: "new_patient_exam",
      service_label: "New Patient Exam + 3D X-Ray",
      segment: "direct_intake",
      price_cents: 14900,
      deposit_required: true,
      deposit_cents: 2500,
      preferred_date: "2026-12-12",
      time_window: "weekday_morning",
      message: "Sensitive molar",
      consent: true,
      consent_version: "v1-2026-12",
      consent_at: NOW_ISO,
      utm_source: "meta_ads",
      utm_medium: "cpc",
      utm_campaign: "portland_invisalign_q4",
      utm_content: "video_ad_02",
      utm_term: "invisalign_portland",
      referred_by: "aod_000142",
      landing_url: "https://alderoak.example/?utm_source=meta_ads",
    });
  });

  it("nulls patient fields ignored by the toggle and defaults message to ''", async () => {
    const payload = body({ booking_for_other: false, patient_name: "Leo Reyes", patient_relationship: "child" });
    delete (payload as Record<string, unknown>).message;
    const { fetch } = await call(post(payload));
    const sent = forwardedBody(fetch);
    expect(sent.patient_name).toBeNull();
    expect(sent.patient_relationship).toBeNull();
    expect(sent.message).toBe("");
  });

  it("silently nulls invalid UTMs, ref and non-https landing_url", async () => {
    const { fetch } = await call(
      post(
        body({
          utm_source: "meta ads!",
          utm_medium: "",
          utm_campaign: "c".repeat(151),
          utm_content: 42,
          utm_term: "t".repeat(151),
          ref: "aod!",
          landing_url: "http://alderoak.example/",
        }),
      ),
    );
    const sent = forwardedBody(fetch);
    expect(sent.utm_source).toBeNull();
    expect(sent.utm_medium).toBeNull();
    expect(sent.utm_campaign).toBeNull();
    expect(sent.utm_content).toBeNull();
    expect(sent.utm_term).toBeNull();
    expect(sent.referred_by).toBeNull();
    expect(sent.landing_url).toBeNull();
  });

  it("nulls a landing_url over 500 chars", async () => {
    const { fetch } = await call(post(body({ landing_url: `https://alderoak.example/${"a".repeat(500)}` })));
    expect(forwardedBody(fetch).landing_url).toBeNull();
  });

  it("keeps a last_name of '' for a single-word name", async () => {
    const { fetch } = await call(post(body({ name: "Dana" })));
    expect(forwardedBody(fetch).last_name).toBe("");
  });

  it("truncates a first_name longer than 60 chars", async () => {
    const { fetch } = await call(post(body({ name: "D".repeat(100) })));
    const sent = forwardedBody(fetch);
    expect(String(sent.first_name).length).toBe(60);
    expect(String(sent.last_name).length).toBe(0);
  });

  it("passes a valid Idempotency-Key through to the body and the header", async () => {
    const { fetch } = await call(post(body()));
    expect(forwardedBody(fetch).idempotency_key).toBe(KEY);
    expect((fetch.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({ "Idempotency-Key": KEY });
  });

  it("generates a UUID v4 when the header is missing or invalid", async () => {
    const missing = post(body());
    missing.headers.delete("Idempotency-Key");
    const a = await call(missing);
    const keyA = forwardedBody(a.fetch).idempotency_key;
    expect(keyA).toMatch(UUID_V4_RE);
    expect((a.fetch.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({ "Idempotency-Key": keyA });

    const invalid = await call(post(body(), { "Idempotency-Key": "not-a-uuid" }));
    const keyB = forwardedBody(invalid.fetch).idempotency_key;
    expect(keyB).toMatch(UUID_V4_RE);
    expect(keyB).not.toBe("not-a-uuid");
  });

  it("normalizes 11-digit and international phone shapes to E.164", async () => {
    const us = await call(post(body({ phone: "+1 (503) 555-0123" })));
    expect(forwardedBody(us.fetch).phone).toBe("+15035550123");
    const intl = await call(post(body({ phone: "+44 20 7946 0958" })));
    expect(forwardedBody(intl.fetch).phone).toBe("+442079460958");
  });
});

describe("POST /api/intake — honeypot", () => {
  it("answers a fake success and never calls n8n, even with empty env", async () => {
    const { res, body: json, fetch } = await call(post(body({ company: "Acme" })), { env: {} });
    expect(res.status).toBe(200);
    expect(json).toEqual({ status: "ok", lid: expect.stringMatching(LID_RE), deposit: null, calendarUrl: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("trips before field validation", async () => {
    const { res, fetch } = await call(post({ company: "Acme" }));
    expect(res.status).toBe(200);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("treats a whitespace-only honeypot as empty", async () => {
    const { res, fetch } = await call(post(body({ company: "  " })));
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/intake — configuration and downstream failures", () => {
  it.each([
    ["BOOKING_SECRET", { N8N_WEBHOOK_BASE_URL: "https://n8n.example" }],
    ["N8N_WEBHOOK_BASE_URL", { BOOKING_SECRET: "test-secret" }],
    ["both", {}],
  ])("answers 503 server_unconfigured when %s is missing", async (_label, env) => {
    const { res, body: json, fetch } = await call(post(body()), { env });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable", error: "server_unconfigured", lid: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 503 server_unconfigured for a non-https N8N_WEBHOOK_BASE_URL and never calls fetch", async () => {
    const { res, body: json, fetch } = await call(post(body()), {
      env: { ...ENV, N8N_WEBHOOK_BASE_URL: "http://x.example" },
    });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable", error: "server_unconfigured", lid: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("still answers 422 before the env check", async () => {
    const { res, body: json } = await call(post(body({ email: "bad" })), { env: {} });
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", error: "invalid_field", field: "email", lid: null });
  });

  it("retries once after 400ms on 503 and answers ok on the second attempt", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const { res, body: json, fetch, sleep } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(400);
    const first = fetch.mock.calls[0]![1] as RequestInit;
    const second = fetch.mock.calls[1]![1] as RequestInit;
    expect(second.body).toBe(first.body);
    expect(second.headers).toEqual(first.headers);
  });

  it.each([502, 503, 504])("retries a %i once with the same key", async (status) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValueOnce(new Response(null, { status }));
    const { res, body: json, fetch, sleep } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable", error: "downstream_unavailable", lid: null });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("does not retry a 4xx: one call, then 503 downstream", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 400 }));
    const { res, body: json, fetch, sleep } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable", error: "downstream_unavailable", lid: null });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not retry a 500", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 500 }));
    const { fetch } = await call(post(body()), { fetch: fetchMock });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("treats a network error as retryable and fails closed after the second failure", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const { res, body: json, fetch, sleep } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable", error: "downstream_unavailable", lid: null });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(400);
  });

  it("treats an aborted (8s timeout) fetch as retryable", async () => {
    const fetchMock = vi.fn(async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    const { res, fetch } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("passes an AbortSignal with the attempt's timeout to fetch", async () => {
    const { fetch } = await call(post(body()));
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("POST /api/intake — calendarUrl", () => {
  const CAL_PREFIX = "https://api.leadconnectorhq.com/widget/booking/";

  it("is null when no GHL env is configured", async () => {
    const { body: json } = await call(post(body()));
    expect(json.calendarUrl).toBeNull();
  });

  it("maps each service to its slug env var and prefills the contact", async () => {
    const env: IntakeEnv = {
      ...ENV,
      GHL_CAL_SLUG_HYGIENE: "hygiene",
      GHL_CAL_SLUG_NEW_PATIENT: "new-patient",
      GHL_CAL_SLUG_CONSULT: "consult",
      GHL_CAL_SLUG_EMERGENCY: "emergency",
    };
    const cases: Array<[string, string]> = [
      ["hygiene_recall", "hygiene"],
      ["new_patient_exam", "new-patient"],
      ["invisalign_consult", "consult"],
      ["implant_consult", "consult"],
      ["emergency_visit", "emergency"],
    ];
    for (const [service, slug] of cases) {
      const { body: json } = await call(post(body({ service_key: service })), { env });
      expect(json.calendarUrl).toBe(
        `${CAL_PREFIX}${slug}?first_name=Dana&last_name=Reyes&email=dana%40example.com&phone=%2B15035550123`,
      );
    }
  });

  it("encodes the slug, spaces in the name, and email/phone delimiters", async () => {
    const { body: json } = await call(post(body({ name: "Dana Marie Reyes", service_key: "invisalign_consult" })), {
      env: { ...ENV, GHL_CAL_SLUG_CONSULT: "a b/c" },
    });
    expect(json.calendarUrl).toBe(
      `${CAL_PREFIX}a%20b%2Fc?first_name=Dana&last_name=Marie%20Reyes&email=dana%40example.com&phone=%2B15035550123`,
    );
  });

  it("falls back to an https GHL_CALENDAR_BASE_URL and appends with &", async () => {
    const { body: json } = await call(post(body()), {
      env: { ...ENV, GHL_CALENDAR_BASE_URL: "https://api.leadconnectorhq.com/widget/booking/base?x=1" },
    });
    expect(json.calendarUrl).toBe(
      "https://api.leadconnectorhq.com/widget/booking/base?x=1&first_name=Dana&last_name=Reyes&email=dana%40example.com&phone=%2B15035550123",
    );
  });

  it("rejects a non-https GHL_CALENDAR_BASE_URL", async () => {
    const { body: json } = await call(post(body()), {
      env: { ...ENV, GHL_CALENDAR_BASE_URL: "http://api.leadconnectorhq.com/widget/booking/base" },
    });
    expect(json.calendarUrl).toBeNull();
  });

  it("rejects an https GHL_CALENDAR_BASE_URL on a non-allowlisted host", async () => {
    const { res, body: json } = await call(post(body()), {
      env: { ...ENV, GHL_CALENDAR_BASE_URL: "https://evil.example/widget/booking/x" },
    });
    expect(res.status).toBe(200);
    expect(json.calendarUrl).toBeNull();
  });

  it("prefers a service slug over the base URL", async () => {
    const { body: json } = await call(post(body()), {
      env: {
        ...ENV,
        GHL_CALENDAR_BASE_URL: "https://api.leadconnectorhq.com/widget/booking/base",
        GHL_CAL_SLUG_NEW_PATIENT: "np",
      },
    });
    expect(String(json.calendarUrl)).toContain("/widget/booking/np?");
  });
});

describe("POST /api/intake — rate limiting", () => {
  it("returns 429 with Retry-After and Cache-Control: no-store when rate limited", async () => {
    let nowMs = 10_000;
    const rateLimiter = createRateLimiter({ limit: 2, windowMs: 60_000, now: () => nowMs });
    const headers = { "CF-Connecting-IP": "203.0.113.77" };

    expect((await call(post(body(), headers), { rateLimiter })).res.status).toBe(200);
    expect((await call(post(body(), headers), { rateLimiter })).res.status).toBe(200);

    nowMs += 10_000;
    const blocked = await call(post(body(), headers), { rateLimiter });
    expect(blocked.res.status).toBe(429);
    expect(blocked.res.headers.get("Retry-After")).toBe("50");
    expect(blocked.res.headers.get("Cache-Control")).toBe("no-store");
    expect(blocked.body).toEqual({
      status: "error",
      code: "rate_limited",
      message: "Too many requests. Please wait a moment and try again.",
    });
    expect(blocked.fetch).not.toHaveBeenCalled();
  });

  it("still returns 405 for non-POST requests before rate limiting", async () => {
    const rateLimiter = createRateLimiter({ limit: 0, windowMs: 60_000, now: () => 1_000 });
    const { res } = await call(new Request(URL_, { method: "GET" }), { rateLimiter });
    expect(res.status).toBe(405);
  });
});

describe("POST /api/intake — n8n deduped reply", () => {
  const STORED_LID = "aod_1a2b3c4d";

  function replyFetch(status: number, raw: string | null): FetchMock {
    return vi.fn(async () => new Response(raw, { status }));
  }

  it("returns the stored lid from a deduped 200 reply instead of the minted one", async () => {
    const { res, body: json, fetch } = await call(post(body()), {
      fetch: replyFetch(200, JSON.stringify({ ok: true, deduped: true, lid: STORED_LID })),
    });

    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(json.lid).toBe(STORED_LID);
    // The reply's money still comes from the sheet, not from n8n.
    expect(json.deposit).toEqual({ required: true, amountCents: 2500, display: "$25" });
    expect(forwardedBody(fetch).lid).not.toBe(STORED_LID);
  });

  it.each([
    ["a path traversal lid", JSON.stringify({ ok: true, deduped: true, lid: "../x" })],
    ["an empty lid", JSON.stringify({ ok: true, deduped: true, lid: "" })],
    ["a numeric lid", JSON.stringify({ ok: true, deduped: true, lid: 42 })],
    ["deduped false", JSON.stringify({ ok: true, deduped: false, lid: STORED_LID })],
  ])("mints a fresh lid for %s", async (_label, raw) => {
    const { res, body: json } = await call(post(body()), { fetch: replyFetch(200, raw) });

    expect(res.status).toBe(200);
    expect(json.lid).toMatch(LID_RE);
    expect(json.lid).not.toBe(STORED_LID);
  });

  it("delivers a 2xx non-JSON reply and mints a fresh lid", async () => {
    const { res, body: json } = await call(post(body()), { fetch: replyFetch(200, "<html>ok</html>") });

    expect(res.status).toBe(200);
    expect(json.lid).toMatch(LID_RE);
  });

  it("delivers an oversized 2xx reply, reads no body and mints a fresh lid", async () => {
    const raw = JSON.stringify({ ok: true, deduped: true, lid: STORED_LID, pad: "x".repeat(5000) });
    const { res, body: json } = await call(post(body()), { fetch: replyFetch(200, raw) });

    expect(res.status).toBe(200);
    expect(json.lid).toMatch(LID_RE);
    expect(json.lid).not.toBe(STORED_LID);
  });

  it("keeps the 503 downstream_unavailable path for a 503 reply (one retry, no lid)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const { res, body: json, sleep } = await call(post(body()), { fetch: fetchMock });

    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable", error: "downstream_unavailable", lid: null });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });
});
