import { describe, expect, it, vi, type Mock } from "vitest";
import { handlePay, MAX_BODY_BYTES, type PayEnv } from "../app/pages/api/pay";
import { PAY_LINK_MAX_TTL_S, signPayLink } from "./payLink";

type FetchMock = Mock<(url: string, init: RequestInit) => Promise<Response>>;
type SleepMock = Mock<(ms: number) => Promise<void>>;

const URL_ = "https://alder-oak.example/api/pay";
const NOW = new Date("2026-12-05T15:00:00.000Z");
const NOW_ISO = NOW.toISOString();
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY = "550e8400-e29b-41d4-a716-446655440000";
const LID = "aod_9f4c2a1b";
const NOW_S = Math.floor(NOW.getTime() / 1000);
const EXP = String(NOW_S + 3600);

const ENV: PayEnv = {
  BOOKING_SECRET: "test-secret",
  N8N_WEBHOOK_BASE_URL: "https://n8n.example",
};

/** A link signed with ENV's secret over the final lid/service_key/exp, unless `sig` is overridden. */
async function body(overrides: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const fields: Record<string, unknown> = {
    lid: LID,
    service_key: "new_patient_exam",
    action: "paid",
    exp: EXP,
    ...overrides,
  };
  if (!("sig" in overrides)) {
    fields.sig = await signPayLink("test-secret", {
      lid: String(fields.lid).trim(),
      service_key: String(fields.service_key),
      exp: String(fields.exp),
    });
  }
  return fields;
}

async function post(payload: unknown, headers: Record<string, string> = {}): Promise<Request> {
  return new Request(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": KEY, ...headers },
    body: JSON.stringify(await payload),
  });
}

function okFetch(): FetchMock {
  return vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
}

async function call(
  request: Request | Promise<Request>,
  options: { env?: PayEnv; fetch?: FetchMock; sleep?: SleepMock } = {},
) {
  const fetchMock: FetchMock = options.fetch ?? okFetch();
  const sleep: SleepMock = options.sleep ?? vi.fn(async (_ms: number) => {});
  const res = await handlePay(await request, options.env ?? ENV, {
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

function header(init: RequestInit, name: string): string | null {
  return new Headers(init.headers).get(name);
}

describe("POST /api/pay — transport guards", () => {
  it("rejects non-POST with 405, Allow: POST, no-store and no downstream call", async () => {
    const { res, body: json, fetch } = await call(new Request(URL_, { method: "GET" }));
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(json).toEqual({ status: "invalid", error: "method_not_allowed" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a urlencoded form with 415", async () => {
    const { res, body: json, fetch } = await call(
      new Request(URL_, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "lid=aod_9f4c2a1b",
      }),
    );
    expect(res.status).toBe(415);
    expect(json).toEqual({ status: "invalid", error: "unsupported_media_type" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a declared body over the 4096-byte cap with 413", async () => {
    const { res, body: json, fetch } = await call(
      post(body(), { "Content-Length": String(MAX_BODY_BYTES + 1) }),
    );
    expect(MAX_BODY_BYTES).toBe(4096);
    expect(res.status).toBe(413);
    expect(json).toEqual({ status: "invalid", error: "payload_too_large" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects arrays and malformed JSON with 400", async () => {
    const array = await call(post([await body()]));
    expect(array.res.status).toBe(400);
    const broken = await call(
      new Request(URL_, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{nope",
      }),
    );
    expect(broken.res.status).toBe(400);
    expect(array.fetch).not.toHaveBeenCalled();
  });
});

describe("POST /api/pay — field validation order", () => {
  it("422s a missing or malformed lid before anything else", async () => {
    for (const lid of [undefined, "", "nope", "aod_ABC$$", 42]) {
      const { res, body: json, fetch } = await call(post(body({ lid })));
      expect(res.status).toBe(422);
      expect(json).toEqual({ status: "invalid", field: "lid" });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("422s an unknown service_key", async () => {
    const { res, body: json, fetch } = await call(post(body({ service_key: "free_cleanings" })));
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", field: "service_key" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("422s a missing or unknown action", async () => {
    for (const action of [undefined, "", "refund", "PAID", 1]) {
      const { res, body: json, fetch } = await call(post(body({ action })));
      expect(res.status).toBe(422);
      expect(json).toEqual({ status: "invalid", field: "action" });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("422s a note over 500 characters, counting after trim", async () => {
    const long = await call(post(body({ action: "dispute", note: "x".repeat(501) })));
    expect(long.res.status).toBe(422);
    expect(long.body).toEqual({ status: "invalid", field: "note" });

    const padded = await call(post(body({ action: "dispute", note: `  ${"x".repeat(501)}  ` })));
    expect(padded.res.status).toBe(422);

    const atLimit = await call(
      post(body({ action: "dispute", note: "x".repeat(500) })),
      { fetch: okFetch() },
    );
    expect(atLimit.res.status).toBe(200);
  });

  it("422s a non-string note", async () => {
    for (const note of [5, true, ["x"], { text: "x" }]) {
      const { res, body: json, fetch } = await call(post(body({ action: "dispute", note })));
      expect(res.status).toBe(422);
      expect(json).toEqual({ status: "invalid", field: "note" });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("422s service_key when action is paid on a service with no deposit", async () => {
    const { res, body: json, fetch } = await call(
      post(body({ service_key: "hygiene_recall", action: "paid" })),
    );
    expect(res.status).toBe(422);
    expect(json).toEqual({ status: "invalid", field: "service_key" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts a dispute on a service with no deposit (amount 0)", async () => {
    const { res, body: json } = await call(
      post(body({ service_key: "hygiene_recall", action: "dispute" })),
    );
    expect(res.status).toBe(200);
    expect(json).toEqual({ status: "ok", lid: LID, action: "dispute", amountCents: 0 });
  });
});

describe("POST /api/pay — money is server-side only", () => {
  it("ignores a client amountCents and forwards/replies the sheet amount", async () => {
    const { res, body: json, fetch } = await call(post(body({ amountCents: 1 })));
    expect(res.status).toBe(200);
    expect(json).toEqual({ status: "ok", lid: LID, action: "paid", amountCents: 2500 });
    expect(forwarded(fetch).payload.amountCents).toBe(2500);
  });

  it("ignores a client amount field too", async () => {
    const { body: json, fetch } = await call(post(body({ amount: 1, deposit_cents: 1 })));
    expect(json.amountCents).toBe(2500);
    expect(forwarded(fetch).payload.amountCents).toBe(2500);
  });
});

describe("POST /api/pay — downstream contract", () => {
  it("posts to /webhook/dental-portal-event with the secret and idempotency headers", async () => {
    const { fetch } = await call(post(body()));
    const { url, init } = forwarded(fetch);
    expect(url).toBe("https://n8n.example/webhook/dental-portal-event");
    expect(init.method).toBe("POST");
    expect(header(init, "X-Booking-Secret")).toBe("test-secret");
    expect(header(init, "Idempotency-Key")).toBe(KEY);
  });

  it("forwards the exact paid payload with note null", async () => {
    const { fetch } = await call(post(body()));
    expect(forwarded(fetch).payload).toEqual({
      lid: LID,
      service_key: "new_patient_exam",
      action: "paid",
      amountCents: 2500,
      note: null,
      idempotency_key: KEY,
      received_at: NOW_ISO,
    });
  });

  it("trims the lid and forwards a trimmed dispute note", async () => {
    const { fetch } = await call(
      post(body({ lid: `  ${LID}  `, action: "dispute", note: "  I was charged twice.  " })),
    );
    const { payload } = forwarded(fetch);
    expect(payload.lid).toBe(LID);
    expect(payload.note).toBe("I was charged twice.");
    expect(payload.action).toBe("dispute");
  });

  it("treats a blank note as null", async () => {
    const { fetch } = await call(post(body({ action: "dispute", note: "   " })));
    expect(forwarded(fetch).payload.note).toBeNull();
  });

  it("allows a note on a paid action and forwards it", async () => {
    const { res, fetch } = await call(post(body({ action: "paid", note: "Paid at front desk." })));
    expect(res.status).toBe(200);
    expect(forwarded(fetch).payload.note).toBe("Paid at front desk.");
  });

  it("generates a fresh UUID key when the header is missing", async () => {
    const req = new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(await body()),
    });
    const { fetch } = await call(req);
    const key = header(forwarded(fetch).init, "Idempotency-Key");
    expect(key).toMatch(UUID_V4_RE);
  });

  it("ignores unknown extra fields", async () => {
    const { fetch } = await call(post(body({ admin: true, stage: "Won" })));
    const { payload } = forwarded(fetch);
    expect(Object.keys(payload).sort()).toEqual(
      ["action", "amountCents", "idempotency_key", "lid", "note", "received_at", "service_key"].sort(),
    );
  });
});

describe("POST /api/pay — availability", () => {
  it("503s before any fetch when the secret or base is missing", async () => {
    for (const env of [{}, { BOOKING_SECRET: "s" }, { N8N_WEBHOOK_BASE_URL: "https://n8n.example" }]) {
      const { res, body: json, fetch } = await call(post(body()), { env });
      expect(res.status).toBe(503);
      expect(json).toEqual({ status: "unavailable" });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("503s before any fetch on a cleartext base", async () => {
    const { res, body: json, fetch } = await call(post(body()), {
      env: { BOOKING_SECRET: "s", N8N_WEBHOOK_BASE_URL: "http://n8n.example" },
    });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("503s after exactly one retry when downstream stays 503", async () => {
    const fetchMock: FetchMock = vi.fn(async () => new Response("{}", { status: 503 }));
    const { res, body: json, sleep } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("503s without retrying on a non-retryable 500", async () => {
    const fetchMock: FetchMock = vi.fn(async () => new Response("{}", { status: 500 }));
    const { res, body: json, fetch: used, sleep } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable" });
    expect(used).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("503s after a network error and a retry", async () => {
    const fetchMock: FetchMock = vi.fn(async () => {
      throw new TypeError("network down");
    });
    const { res, body: json } = await call(post(body()), { fetch: fetchMock });
    expect(res.status).toBe(503);
    expect(json).toEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("POST /api/pay — signed link", () => {
  const sigRefused = { status: "invalid", field: "sig" };

  it("forwards a correctly signed link and never forwards exp or sig", async () => {
    const { res, fetch } = await call(post(body()));
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    const { payload } = forwarded(fetch);
    expect(payload).not.toHaveProperty("sig");
    expect(payload).not.toHaveProperty("exp");
  });

  it("422s sig with zero fetch when lid, service_key or exp was changed after signing", async () => {
    const signed = await body();
    for (const tamper of [
      { lid: "aod_00000001" },
      { service_key: "implant_consult" },
      { exp: String(NOW_S + 3601) },
    ]) {
      const { res, body: json, fetch } = await call(post({ ...signed, ...tamper }));
      expect(res.status).toBe(422);
      expect(json).toEqual(sigRefused);
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("422s sig on an expired link", async () => {
    for (const exp of [String(NOW_S), String(NOW_S - 60)]) {
      const { res, body: json, fetch } = await call(post(body({ exp })));
      expect(res.status).toBe(422);
      expect(json).toEqual(sigRefused);
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("422s sig when exp is more than 45 days out", async () => {
    const tooFar = await call(post(body({ exp: String(NOW_S + PAY_LINK_MAX_TTL_S + 1) })));
    expect(tooFar.res.status).toBe(422);
    expect(tooFar.body).toEqual(sigRefused);
    expect(tooFar.fetch).not.toHaveBeenCalled();
    const edge = await call(post(body({ exp: String(NOW_S + PAY_LINK_MAX_TTL_S) })));
    expect(edge.res.status).toBe(200);
  });

  it("422s sig when exp or sig is missing, non-string or malformed", async () => {
    const signed = await body();
    const variants: Record<string, unknown>[] = [
      { ...signed, sig: undefined },
      { ...signed, exp: undefined },
      { ...signed, sig: 42 },
      { ...signed, exp: Number(EXP) },
      { ...signed, sig: `${String(signed.sig)}=` },
      { ...signed, exp: "soon" },
    ];
    for (const variant of variants) {
      const { res, body: json, fetch } = await call(post(variant));
      expect(res.status).toBe(422);
      expect(json).toEqual(sigRefused);
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("422s sig for a link signed with another secret", async () => {
    const sig = await signPayLink("other-secret", { lid: LID, service_key: "new_patient_exam", exp: EXP });
    const { res, body: json, fetch } = await call(post(body({ sig })));
    expect(res.status).toBe(422);
    expect(json).toEqual(sigRefused);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("checks sig shape after note and before configuration", async () => {
    const noteFirst = await call(post(body({ action: "dispute", note: 5, sig: "bad" })));
    expect(noteFirst.body).toEqual({ status: "invalid", field: "note" });
    const shapeBeforeEnv = await call(post(body({ sig: "bad" })), { env: {} });
    expect(shapeBeforeEnv.res.status).toBe(422);
    expect(shapeBeforeEnv.body).toEqual(sigRefused);
  });

  it("checks configuration before verifying, and verifies before the deposit rule", async () => {
    const forged = { sig: "A".repeat(43) };
    const unconfigured = await call(post(body(forged)), { env: {} });
    expect(unconfigured.res.status).toBe(503);
    const forgedNoDeposit = await call(post(body({ ...forged, service_key: "hygiene_recall" })));
    expect(forgedNoDeposit.body).toEqual(sigRefused);
  });
});
