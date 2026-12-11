// Shared transport for the public portal routes (intake, pay, review, unsubscribe). Owns the request
// guards (method → media type → declared size → capped read → parse), the JSON reply shape, the
// idempotency key, the https/base configuration check and the one-retry n8n forward. PII never reaches a
// log line or an error string; callers own their error body shape.
// Enforced by: lib/portalApi.test.ts (and lib/intake.test.ts through POST /api/intake).
import { IDEMPOTENCY_KEY } from "./intakeRules";

/** Payload cap from contract §2 (enforced on Content-Length and on the actual stream). */
export const MAX_BODY_BYTES = 4096;
const DOWNSTREAM_TIMEOUT_MS = 8000;
const RETRY_DELAY_MS = 400;
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const WORKERS_ENV_MODULE = "cloudflare:workers";

/** Runtime secrets/bindings. All optional so a zero-env build/test is a 503, not a crash. */
export interface PortalEnv {
  BOOKING_SECRET?: string | undefined;
  N8N_WEBHOOK_BASE_URL?: string | undefined;
  GHL_CALENDAR_BASE_URL?: string | undefined;
  GHL_CAL_SLUG_HYGIENE?: string | undefined;
  GHL_CAL_SLUG_NEW_PATIENT?: string | undefined;
  GHL_CAL_SLUG_CONSULT?: string | undefined;
  GHL_CAL_SLUG_EMERGENCY?: string | undefined;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Injected so tests never touch global fetch, clock or timers. */
export interface PortalDeps {
  fetch: FetchLike;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
}

export const DEFAULT_DEPS: PortalDeps = {
  fetch: (url, init) => fetch(url, init),
  now: () => new Date(),
  sleep: (ms) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, ms);
    return promise;
  },
};

export function reply(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

/** Reads at most `max` bytes; null when the stream is longer. */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<string | null> {
  if (body === null) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

export type PortalBodyKind = "json" | "form";
export type ReadBodyError =
  | "method_not_allowed"
  | "unsupported_media_type"
  | "payload_too_large"
  | "invalid_json"
  | "invalid_form";

export type ReadBodyResult =
  | { ok: true; kind: PortalBodyKind; data: Record<string, unknown> }
  | {
      ok: false;
      status: 405 | 415 | 413 | 400;
      error: ReadBodyError;
    };

/**
 * The transport gate: POST only, accepted media type, declared length, capped stream read, then parse.
 * JSON must be a plain object (arrays and null are rejected); urlencoded forms reject duplicate keys
 * rather than silently keeping the last value. Callers build their own error body from the result.
 */
export async function readBody(
  request: Request,
  options: { accept: readonly PortalBodyKind[] },
): Promise<ReadBodyResult> {
  if (request.method !== "POST") return { ok: false, status: 405, error: "method_not_allowed" };

  const mediaType = (request.headers.get("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase();
  const kind: PortalBodyKind | null =
    mediaType === "application/json"
      ? "json"
      : mediaType === "application/x-www-form-urlencoded"
        ? "form"
        : null;
  if (kind === null || !options.accept.includes(kind)) {
    return { ok: false, status: 415, error: "unsupported_media_type" };
  }

  // Declared length is checked before reading; an unparseable one fails closed. The capped read below is
  // the real bound, since the header can be absent or understated.
  const declared = request.headers.get("Content-Length");
  if (declared !== null && (!/^\d+$/.test(declared.trim()) || Number(declared) > MAX_BODY_BYTES)) {
    return { ok: false, status: 413, error: "payload_too_large" };
  }
  const raw = await readCapped(request.body, MAX_BODY_BYTES);
  if (raw === null) return { ok: false, status: 413, error: "payload_too_large" };

  if (kind === "form") {
    const params = new URLSearchParams(raw);
    const keys = [...params.keys()];
    if (new Set(keys).size !== keys.length) return { ok: false, status: 400, error: "invalid_form" };
    const data: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const [key, value] of params) data[key] = value;
    return { ok: true, kind: "form", data };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, status: 400, error: "invalid_json" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: "invalid_json" };
  }
  return { ok: true, kind: "json", data: parsed as Record<string, unknown> };
}

/** Valid UUIDv4 header, or a fresh one. */
export function idempotencyKey(request: Request): string {
  const header = request.headers.get("Idempotency-Key");
  return header !== null && IDEMPOTENCY_KEY.test(header) ? header : crypto.randomUUID();
}

/** https-only base URL; anything empty, malformed or cleartext → null. */
export function httpsBaseOrNull(raw: string | undefined): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    return new URL(raw).protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}

export interface PortalConfig {
  secret: string;
  base: string;
}

/** Secret plus an https webhook base, or null so the route answers 503 instead of posting blindly. */
export function portalConfig(env: PortalEnv): PortalConfig | null {
  const secret = typeof env.BOOKING_SECRET === "string" ? env.BOOKING_SECRET : "";
  const rawBase = typeof env.N8N_WEBHOOK_BASE_URL === "string" ? env.N8N_WEBHOOK_BASE_URL.trim() : undefined;
  const base = httpsBaseOrNull(rawBase);
  return secret === "" || base === null ? null : { secret, base };
}

export interface ForwardOptions {
  base: string;
  secret: string;
  path: string;
  payload: unknown;
  key: string;
  deps?: Partial<PortalDeps>;
}

/**
 * A delivered 2xx reply: `body` is its parsed JSON, or null when the body was absent, oversized,
 * unreadable or not JSON. A failed delivery is `{ ok: false }` — the caller keeps its own error shape.
 */
export type ForwardResult = { ok: true; body: unknown } | { ok: false };

/** Cap on the reply body read; a larger reply still counts as delivered, just without a body. */
const FORWARD_REPLY_MAX_BYTES = 4096;

/** 2xx reply body, or null. A read/parse failure must never undo a delivery n8n already accepted. */
async function readReply(res: Response): Promise<unknown> {
  try {
    const raw = await readCapped(res.body, FORWARD_REPLY_MAX_BYTES);
    return raw === null || raw === "" ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * POSTs the payload to `base + path` with the secret and idempotency key. One retry after 400ms only
 * when the attempt might not have been processed — network error/timeout or 502/503/504 — with the same
 * serialized body and key so the retry stays idempotent downstream.
 */
export async function forward({ base, secret, path, payload, key, deps = {} }: ForwardOptions): Promise<ForwardResult> {
  const { fetch: doFetch, sleep } = { ...DEFAULT_DEPS, ...deps };
  const endpoint = `${base.replace(/\/+$/, "")}${path}`;
  const serialized = JSON.stringify(payload);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "X-Booking-Secret": secret,
    "Idempotency-Key": key,
    "ngrok-skip-browser-warning": "1",
  };
  const send = () =>
    doFetch(endpoint, {
      method: "POST",
      headers,
      body: serialized,
      signal: AbortSignal.timeout(DOWNSTREAM_TIMEOUT_MS),
    });

  const deliver = async (res: Response): Promise<ForwardResult> => ({ ok: true, body: await readReply(res) });

  const retry = async (): Promise<ForwardResult> => {
    await sleep(RETRY_DELAY_MS);
    try {
      const res = await send();
      return res.ok ? await deliver(res) : { ok: false };
    } catch {
      return { ok: false };
    }
  };

  try {
    const res = await send();
    return res.ok ? await deliver(res) : RETRYABLE_STATUS.has(res.status) ? await retry() : { ok: false };
  } catch {
    return await retry();
  }
}

// Runtime env comes from the Workers module (Astro v6+ removed Astro.locals.runtime.env). A static import
// is impossible here: `cloudflare:workers` does not exist in the node prerender build nor under vitest, and
// a top-level import breaks both (see astro PR #16335, which made the adapter itself import it lazily).
export async function runtimeEnv(): Promise<PortalEnv> {
  try {
    // Platform-specific module: only resolvable inside the Workers runtime.
    const mod = (await import(/* @vite-ignore */ WORKERS_ENV_MODULE)) as { env?: PortalEnv };
    return mod.env ?? {};
  } catch {
    // Non-Workers runtime (plain Node preview): fail closed like an unconfigured deployment.
    return {};
  }
}
