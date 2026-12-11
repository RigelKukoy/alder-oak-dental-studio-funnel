import { describe, expect, it, vi, type Mock } from "vitest";
import {
  MAX_BODY_BYTES,
  forward,
  httpsBaseOrNull,
  idempotencyKey,
  portalConfig,
  readBody,
  reply,
} from "./portalApi";

type FetchMock = Mock<(url: string, init: RequestInit) => Promise<Response>>;
type SleepMock = Mock<(ms: number) => Promise<void>>;

const URL_ = "https://alder-oak.example/api/test";
const KEY = "550e8400-e29b-41d4-a716-446655440000";
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonRequest(payload: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(payload),
  });
}

function formRequest(raw: string): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" },
    body: raw,
  });
}

function streamRequest(method: string, chunks: string[]): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk));
      c.close();
    },
  });
  return new Request(URL_, {
    method,
    headers: { "Content-Type": "application/json" },
    body: stream,
    duplex: "half",
  } as RequestInit);
}

describe("readBody — transport guards", () => {
  it("rejects a non-POST method with 405 and never reads the body", async () => {
    const request = new Request(URL_, { method: "PUT", headers: { "Content-Type": "application/json" } });
    // Any access to `body` (the only way to start a read) explodes; a 405 must not touch it.
    Object.defineProperty(request, "body", {
      get() {
        throw new Error("body must not be read");
      },
    });

    const result = await readBody(request, { accept: ["json"] });

    expect(result).toEqual({ ok: false, status: 405, error: "method_not_allowed" });
  });

  it("rejects a non-accepted media type with 415", async () => {
    const request = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });

    expect(await readBody(request, { accept: ["json"] })).toEqual({
      ok: false,
      status: 415,
      error: "unsupported_media_type",
    });
  });

  it("rejects a declared Content-Length over the cap before reading", async () => {
    const request = jsonRequest({ a: 1 }, { "Content-Length": String(MAX_BODY_BYTES + 1) });

    expect(await readBody(request, { accept: ["json"] })).toEqual({
      ok: false,
      status: 413,
      error: "payload_too_large",
    });
  });

  it("rejects a non-numeric declared Content-Length (fail closed)", async () => {
    const request = jsonRequest({ a: 1 }, { "Content-Length": "12x" });

    expect((await readBody(request, { accept: ["json"] })).ok).toBe(false);
    expect(await readBody(jsonRequest({ a: 1 }, { "Content-Length": "12x" }), { accept: ["json"] })).toMatchObject({
      status: 413,
    });
  });

  it("rejects a streamed body over the cap when no Content-Length is declared", async () => {
    const request = streamRequest("POST", ["x".repeat(MAX_BODY_BYTES + 1)]);
    request.headers.delete("Content-Length");

    expect(await readBody(request, { accept: ["json"] })).toEqual({
      ok: false,
      status: 413,
      error: "payload_too_large",
    });
  });

  it("counts bytes, not characters: 4097 bytes of multibyte content is over the cap", async () => {
    const raw = `${"x".repeat(4094)}\u20ac`; // 4094 + 3 = 4097 UTF-8 bytes
    const request = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: raw,
    });
    request.headers.delete("Content-Length");

    expect(new TextEncoder().encode(raw).byteLength).toBe(4097);
    expect(await readBody(request, { accept: ["json"] })).toEqual({
      ok: false,
      status: 413,
      error: "payload_too_large",
    });
  });

  it("rejects an array body with 400 invalid_json", async () => {
    expect(await readBody(jsonRequest([1, 2]), { accept: ["json"] })).toEqual({
      ok: false,
      status: 400,
      error: "invalid_json",
    });
  });

  it("rejects a null body with 400 invalid_json", async () => {
    expect(await readBody(jsonRequest(null), { accept: ["json"] })).toEqual({
      ok: false,
      status: 400,
      error: "invalid_json",
    });
  });

  it("rejects malformed JSON with 400 invalid_json", async () => {
    const request = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });

    expect(await readBody(request, { accept: ["json"] })).toEqual({
      ok: false,
      status: 400,
      error: "invalid_json",
    });
  });

  it("parses a JSON object into a record", async () => {
    const result = await readBody(jsonRequest({ name: "Dana", consent: true }), { accept: ["json"] });

    expect(result).toEqual({ ok: true, kind: "json", data: { name: "Dana", consent: true } });
  });

  it("parses urlencoded form data into string values", async () => {
    const result = await readBody(formRequest("name=Dana+Reyes&email=dana%40example.com"), { accept: ["form"] });

    expect(result).toEqual({ ok: true, kind: "form", data: { name: "Dana Reyes", email: "dana@example.com" } });
  });

  it("rejects a duplicated form key with 400 invalid_form", async () => {
    expect(await readBody(formRequest("tag=a&tag=b"), { accept: ["form"] })).toEqual({
      ok: false,
      status: 400,
      error: "invalid_form",
    });
  });

  it("rejects a form body when only json is accepted", async () => {
    expect(await readBody(formRequest("name=Dana"), { accept: ["json"] })).toEqual({
      ok: false,
      status: 415,
      error: "unsupported_media_type",
    });
  });
});

describe("portalConfig", () => {
  it("returns null when the secret is missing", () => {
    expect(portalConfig({ N8N_WEBHOOK_BASE_URL: "https://n8n.example" })).toBeNull();
  });

  it("returns null when the secret is empty", () => {
    expect(portalConfig({ BOOKING_SECRET: "", N8N_WEBHOOK_BASE_URL: "https://n8n.example" })).toBeNull();
  });

  it("returns null when the base URL is missing", () => {
    expect(portalConfig({ BOOKING_SECRET: "s" })).toBeNull();
  });

  it("returns null for an http:// base URL", () => {
    expect(portalConfig({ BOOKING_SECRET: "s", N8N_WEBHOOK_BASE_URL: "http://n8n.example" })).toBeNull();
  });

  it("returns null for a malformed base URL", () => {
    expect(portalConfig({ BOOKING_SECRET: "s", N8N_WEBHOOK_BASE_URL: "not a url" })).toBeNull();
  });

  it("trims and returns an https base URL with the secret", () => {
    expect(portalConfig({ BOOKING_SECRET: "s", N8N_WEBHOOK_BASE_URL: "  https://n8n.example  " })).toEqual({
      secret: "s",
      base: "https://n8n.example",
    });
  });
});

describe("httpsBaseOrNull", () => {
  it("accepts https and rejects everything else", () => {
    expect(httpsBaseOrNull("https://n8n.example")).toBe("https://n8n.example");
    expect(httpsBaseOrNull("http://n8n.example")).toBeNull();
    expect(httpsBaseOrNull("")).toBeNull();
    expect(httpsBaseOrNull(undefined)).toBeNull();
    expect(httpsBaseOrNull("nonsense")).toBeNull();
  });
});

describe("idempotencyKey", () => {
  it("echoes a valid UUIDv4 header", () => {
    expect(idempotencyKey(jsonRequest({}, { "Idempotency-Key": KEY }))).toBe(KEY);
  });

  it("mints a fresh UUIDv4 when the header is absent or invalid", () => {
    const absent = idempotencyKey(jsonRequest({}));
    const invalid = idempotencyKey(jsonRequest({}, { "Idempotency-Key": "not-a-uuid" }));
    expect(absent).toMatch(UUID_V4_RE);
    expect(invalid).toMatch(UUID_V4_RE);
    expect(absent).not.toBe(invalid);
  });
});

describe("reply", () => {
  it("serializes JSON with no-store and merges extra headers", async () => {
    const res = reply(405, { status: "invalid" }, { Allow: "POST" });

    expect(res.status).toBe(405);
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Allow")).toBe("POST");
    expect(await res.json()).toEqual({ status: "invalid" });
  });
});

describe("forward", () => {
  function deps(fetchMock: FetchMock): { fetch: FetchMock; sleep: SleepMock } {
    return { fetch: fetchMock, sleep: vi.fn(async (_ms: number) => {}) };
  }

  it("posts once and returns true on 200", async () => {
    const fetchMock: FetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    const d = deps(fetchMock);

    const result = await forward({
      base: "https://n8n.example",
      secret: "s",
      path: "/webhook/x",
      payload: { a: 1 },
      key: KEY,
      deps: d,
    });

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(d.sleep).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://n8n.example/webhook/x");
  });

  it("retries once after 400ms on 502 and returns true when the second attempt is 200", async () => {
    const fetchMock: FetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const d = deps(fetchMock);

    const result = await forward({
      base: "https://n8n.example/",
      secret: "s",
      path: "/webhook/x",
      payload: { a: 1 },
      key: KEY,
      deps: d,
    });

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(d.sleep).toHaveBeenCalledTimes(1);
    expect(d.sleep).toHaveBeenCalledWith(400);
  });

  it("does not retry a 500: one call, false", async () => {
    const fetchMock: FetchMock = vi.fn(async () => new Response(null, { status: 500 }));
    const d = deps(fetchMock);

    const result = await forward({
      base: "https://n8n.example",
      secret: "s",
      path: "/webhook/x",
      payload: { a: 1 },
      key: KEY,
      deps: d,
    });

    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(d.sleep).not.toHaveBeenCalled();
  });

  it("retries a network error once and fails closed: two calls, false", async () => {
    const fetchMock: FetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const d = deps(fetchMock);

    const result = await forward({
      base: "https://n8n.example",
      secret: "s",
      path: "/webhook/x",
      payload: { a: 1 },
      key: KEY,
      deps: d,
    });

    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(d.sleep).toHaveBeenCalledWith(400);
  });

  it("carries the secret and key headers and serializes the body once, identically across attempts", async () => {
    const fetchMock: FetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 504 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const d = deps(fetchMock);
    const payload = { name: "Dana", nested: { ok: true }, note: "caf\u00e9" };

    await forward({
      base: "https://n8n.example",
      secret: "shh",
      path: "/webhook/x",
      payload,
      key: KEY,
      deps: d,
    });

    const first = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const second = fetchMock.mock.calls[1]?.[1] as RequestInit;
    const headers = first.headers as Record<string, string>;

    expect(headers["Content-Type"]).toBe("application/json; charset=utf-8");
    expect(headers["X-Booking-Secret"]).toBe("shh");
    expect(headers["Idempotency-Key"]).toBe(KEY);
    expect(first.body).toBe(JSON.stringify(payload));
    expect(second.body).toBe(first.body);
    expect(second.headers).toEqual(first.headers);
    expect(first.signal).toBeInstanceOf(AbortSignal);
  });

  function forwardWith(fetchMock: FetchMock): Promise<{ ok: true; body: unknown } | { ok: false }> {
    return forward({
      base: "https://n8n.example",
      secret: "s",
      path: "/webhook/x",
      payload: { a: 1 },
      key: KEY,
      deps: deps(fetchMock),
    });
  }

  it("returns the parsed JSON body of a 200 reply", async () => {
    const fetchMock: FetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: true, deduped: true, lid: "aod_1a2b3c4d" }), { status: 200 }),
    );

    expect(await forwardWith(fetchMock)).toEqual({
      ok: true,
      body: { ok: true, deduped: true, lid: "aod_1a2b3c4d" },
    });
  });

  it("returns body null for an empty 200 reply and still delivers", async () => {
    const fetchMock: FetchMock = vi.fn(async () => new Response(null, { status: 200 }));

    expect(await forwardWith(fetchMock)).toEqual({ ok: true, body: null });
  });

  it("returns body null for a non-JSON 200 reply and still delivers", async () => {
    const fetchMock: FetchMock = vi.fn(async () => new Response("<html>ok</html>", { status: 200 }));

    expect(await forwardWith(fetchMock)).toEqual({ ok: true, body: null });
  });

  it("returns body null for an oversized 200 reply and still delivers", async () => {
    const fetchMock: FetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: true, pad: "x".repeat(5000) }), { status: 200 }),
    );

    expect(await forwardWith(fetchMock)).toEqual({ ok: true, body: null });
  });

  it("returns the body of the attempt that finally succeeds after a retry", async () => {
    const fetchMock: FetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, deduped: true }), { status: 200 }));

    expect(await forwardWith(fetchMock)).toEqual({ ok: true, body: { ok: true, deduped: true } });
  });
});
