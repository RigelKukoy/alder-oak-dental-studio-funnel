import { describe, expect, it, vi, type Mock } from "vitest";
import { handleUnsubscribe, type UnsubscribeEnv } from "../app/pages/api/unsubscribe";
import { MAX_BODY_BYTES } from "./portalApi";
import { validEmail, validToken } from "./unsubscribe";

type FetchMock = Mock<(url: string, init: RequestInit) => Promise<Response>>;
type SleepMock = Mock<(ms: number) => Promise<void>>;

const URL_ = "https://alder-oak.example/api/unsubscribe";
const ENV: UnsubscribeEnv = {
  BOOKING_SECRET: "test-secret",
  N8N_WEBHOOK_BASE_URL: "https://n8n.example",
};

function jsonPost(payload: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(payload),
  });
}

function formPost(body: string, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
    body,
  });
}

function okFetch(): FetchMock {
  return vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
}

function failingFetch(status: number): FetchMock {
  return vi.fn(async () => new Response("nope", { status }));
}

async function call(request: Request, options: { env?: UnsubscribeEnv; fetch?: FetchMock; sleep?: SleepMock } = {}) {
  const fetchMock: FetchMock = options.fetch ?? okFetch();
  const sleep: SleepMock = options.sleep ?? vi.fn(async (_ms: number) => {});
  const res = await handleUnsubscribe(request, options.env ?? ENV, {
    fetch: fetchMock,
    now: () => new Date("2026-12-05T12:00:00.000Z"),
    sleep,
  });
  const text = await res.text();
  const body = text === "" ? null : (JSON.parse(text) as Record<string, unknown>);
  return { res, body, text, fetch: fetchMock, sleep };
}

function forwarded(fetchMock: FetchMock, index = 0): { url: string; init: RequestInit } {
  const callRecord = fetchMock.mock.calls[index];
  if (callRecord === undefined) throw new Error(`no fetch call at ${index}`);
  return { url: callRecord[0], init: callRecord[1] };
}

function forwardedPayload(fetchMock: FetchMock, index = 0): Record<string, unknown> {
  return JSON.parse(String(forwarded(fetchMock, index).init.body)) as Record<string, unknown>;
}

describe("POST /api/unsubscribe — JSON success", () => {
  it("forwards exactly {t,e} to the dental-unsubscribe webhook and answers 200 {status:ok}", async () => {
    const { res, body, fetch } = await call(
      jsonPost({ t: "tok_ABC.123~x", e: "Dana@Example.COM", junk: "ignored" }),
    );

    expect(res.status).toBe(200);
    expect(body).toEqual({ status: "ok" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    const { url, init } = forwarded(fetch);
    expect(url).toBe("https://n8n.example/webhook/dental-unsubscribe");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-Booking-Secret"]).toBe("test-secret");
    expect((init.headers as Record<string, string>)["Content-Type"]).toContain("application/json");

    const payload = forwardedPayload(fetch);
    expect(payload).toEqual({ t: "tok_ABC.123~x", e: "dana@example.com" });
    expect(Object.keys(payload).sort()).toEqual(["e", "t"]);
  });

  it("trims both values and lowercases only the email", async () => {
    const { fetch } = await call(jsonPost({ t: "  tok_ABC.123  ", e: "  Dana@Example.COM  " }));
    expect(forwardedPayload(fetch)).toEqual({ t: "tok_ABC.123", e: "dana@example.com" });
  });

  it("accepts a 128-char token and a 254-char email at the boundaries", async () => {
    const t = "a".repeat(128);
    const e = `${"a".repeat(242)}@example.com`; // 254 chars
    expect(e).toHaveLength(254);

    const { res, fetch } = await call(jsonPost({ t, e }));
    expect(res.status).toBe(200);
    expect(forwardedPayload(fetch)).toEqual({ t, e });
  });
});

describe("POST /api/unsubscribe — form success", () => {
  it("answers 303 to /unsubscribe?done=1 with no-store and still forwards once", async () => {
    const { res, body, fetch } = await call(formPost("t=tok_abc&e=Dana%40Example.COM"));

    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/unsubscribe?done=1");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(forwardedPayload(fetch)).toEqual({ t: "tok_abc", e: "dana@example.com" });
  });
});

describe("POST /api/unsubscribe — invalid input", () => {
  const cases: Array<[string, unknown]> = [
    ["missing t", { e: "dana@example.com" }],
    ["missing e", { t: "tok_abc" }],
    ["t not a string", { t: 12, e: "dana@example.com" }],
    ["e not a string", { t: "tok_abc", e: ["dana@example.com"] }],
    ["empty t", { t: "", e: "dana@example.com" }],
    ["empty trimmed t", { t: "   ", e: "dana@example.com" }],
    ["t with a disallowed space", { t: "tok abc", e: "dana@example.com" }],
    ["t with a disallowed slash", { t: "tok/abc", e: "dana@example.com" }],
    ["t over 128 chars", { t: "a".repeat(129), e: "dana@example.com" }],
    ["e without a domain dot", { t: "tok_abc", e: "dana@example" }],
    ["e over 254 chars", { t: "tok_abc", e: `${"a".repeat(243)}@example.com` }],
  ];

  it.each(cases)("JSON: %s → 422 {status:invalid} with no downstream call", async (_name, payload) => {
    const { res, body, fetch } = await call(jsonPost(payload));
    expect(res.status).toBe(422);
    expect(body).toEqual({ status: "invalid" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("JSON arrays and null bodies are rejected as invalid", async () => {
    for (const payload of [[], null]) {
      const { res, body, fetch } = await call(jsonPost(payload));
      expect(res.status).toBe(400);
      expect(body).toEqual({ status: "invalid" });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("form: invalid values redirect 303 to /unsubscribe with no query and no downstream call", async () => {
    const { res, fetch } = await call(formPost("t=&e=dana%40example.com"));
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/unsubscribe");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("form: a duplicated key redirects 303 to /unsubscribe", async () => {
    const { res, fetch } = await call(formPost("t=one&t=two&e=dana%40example.com"));
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/unsubscribe");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("form: a body over the declared cap redirects 303 to /unsubscribe", async () => {
    const { res, fetch } = await call(
      formPost("t=tok_abc&e=dana%40example.com", { "Content-Length": String(MAX_BODY_BYTES + 1) }),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/unsubscribe");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("POST /api/unsubscribe — transport guards", () => {
  it("rejects GET with 405 JSON and Allow: POST", async () => {
    const { res, body, fetch } = await call(new Request(URL_, { method: "GET" }));
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
    expect(body).toEqual({ status: "invalid" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an unsupported media type with 415 JSON", async () => {
    const req = new Request(URL_, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "t=x" });
    const { res, body, fetch } = await call(req);
    expect(res.status).toBe(415);
    expect(body).toEqual({ status: "invalid" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a JSON body over the cap with 413 JSON", async () => {
    const { res, body, fetch } = await call(
      jsonPost({ t: "tok_abc", e: "dana@example.com" }, { "Content-Length": String(MAX_BODY_BYTES + 1) }),
    );
    expect(res.status).toBe(413);
    expect(body).toEqual({ status: "invalid" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("POST /api/unsubscribe — unavailable", () => {
  it("JSON: unconfigured env answers 503 and never calls fetch", async () => {
    const { res, body, fetch } = await call(jsonPost({ t: "tok_abc", e: "dana@example.com" }), { env: {} });
    expect(res.status).toBe(503);
    expect(body).toEqual({ status: "unavailable" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("form: unconfigured env redirects 303 to the error state with the token only", async () => {
    const { res, fetch } = await call(formPost("t=tok_abc&e=dana%2Btest%40example.com"), { env: {} });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/unsubscribe?error=1&t=tok_abc");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("JSON: downstream 503 after one retry answers 503", async () => {
    const fetchMock = failingFetch(503);
    const { res, body } = await call(jsonPost({ t: "tok_abc", e: "dana@example.com" }), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(body).toEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("form: downstream 503 redirects 303 to the error state with the token only", async () => {
    const fetchMock = failingFetch(503);
    const { res } = await call(formPost("t=tok_abc&e=dana%2Btest%40example.com"), { fetch: fetchMock });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/unsubscribe?error=1&t=tok_abc");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("shared unsubscribe validators", () => {
  it("accepts the contract token charset and trims, rejecting everything else", () => {
    expect(validToken("tok_ABC.123~x-y")).toBe(true);
    expect(validToken("  tok_abc  ")).toBe(true);
    expect(validToken("")).toBe(false);
    expect(validToken("   ")).toBe(false);
    expect(validToken("tok abc")).toBe(false);
    expect(validToken("tok/abc")).toBe(false);
    expect(validToken("a".repeat(129))).toBe(false);
    expect(validToken(12)).toBe(false);
  });

  it("accepts a trimmed email up to 254 chars matching the shared rule", () => {
    expect(validEmail(" Dana@Example.COM ")).toBe(true);
    expect(validEmail("dana+tag@example.co.uk")).toBe(true);
    expect(validEmail("dana@example")).toBe(false);
    expect(validEmail(`${"a".repeat(243)}@example.com`)).toBe(false);
    expect(validEmail(null)).toBe(false);
  });
});
