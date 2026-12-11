// POST /api/intake — the book form's slot request. Validates, forwards the normalized lead to n8n and
// answers with the reference the browser needs; it books nothing itself. Order is the contract: method →
// content type → declared size → capped read → JSON object → honeypot → field shape → visit → env →
// deliver → reply. Money in the reply comes from lib/serviceSheet.ts, never from the request. Nothing here
// logs; visitor PII never reaches a log line or an error string. The transport guards and the n8n forward
// live in lib/portalApi.ts, shared with the other portal routes.
// Enforced by: lib/intake.test.ts, lib/portalApi.test.ts.
import type { APIRoute } from "astro";
import { findService } from "../../../lib/serviceSheet";
import {
  LID,
  UTM_100,
  UTM_150,
  safeCalendarUrl,
  validateField,
} from "../../../lib/intakeRules";
import {
  DEFAULT_DEPS,
  forward,
  httpsBaseOrNull,
  idempotencyKey,
  portalConfig,
  readBody,
  reply,
  runtimeEnv,
  type PortalDeps,
  type PortalEnv,
} from "../../../lib/portalApi";
import { checkRateLimit, type RateLimiter } from "../../../lib/rateLimit";

export { MAX_BODY_BYTES } from "../../../lib/portalApi";
export type IntakeEnv = PortalEnv;
export interface IntakeDeps extends PortalDeps {
  rateLimiter: RateLimiter;
}

export const prerender = false;

const WIDGET_BASE = "https://api.leadconnectorhq.com/widget/booking/";

const SLUG_ENV: Record<string, keyof IntakeEnv> = {
  hygiene_recall: "GHL_CAL_SLUG_HYGIENE",
  new_patient_exam: "GHL_CAL_SLUG_NEW_PATIENT",
  invisalign_consult: "GHL_CAL_SLUG_CONSULT",
  implant_consult: "GHL_CAL_SLUG_CONSULT",
  emergency_visit: "GHL_CAL_SLUG_EMERGENCY",
};

/** `aod_` + 8 lowercase hex from a fresh UUID. */
function mintLid(): string {
  return `aod_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

/** The stored lead id from WF3's duplicate reply, or null when the reply is not a usable dedupe hit. */
function storedLid(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const hit = body as Record<string, unknown>;
  return hit.deduped === true && typeof hit.lid === "string" && LID.test(hit.lid) ? hit.lid : null;
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** 10 digits → +1…; 11 digits starting with 1 → +1…; anything else → +digits. */
function toE164(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length === 10 ? `+1${digits}` : `+${digits}`;
}

/** Split on the first whitespace; contract caps each half at 60 chars. */
function splitName(fullName: string): { first: string; last: string } {
  const at = fullName.search(/\s/);
  if (at === -1) return { first: fullName.slice(0, 60), last: "" };
  return {
    first: fullName.slice(0, at).slice(0, 60),
    last: fullName.slice(at + 1).trim().slice(0, 60),
  };
}

function utmOrNull(value: unknown, pattern: RegExp): string | null {
  return typeof value === "string" && pattern.test(value) ? value : null;
}

function landingUrlOrNull(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 500) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

interface CalendarPrefill {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
}

/** Service slug wins over the shared base URL; unconfigured/non-https/off-allowlist → null. */
function calendarUrl(env: IntakeEnv, serviceKey: string, who: CalendarPrefill): string | null {
  const slugKey = SLUG_ENV[serviceKey];
  const slug = slugKey === undefined ? undefined : env[slugKey];
  const base =
    typeof slug === "string" && slug.length > 0 ? `${WIDGET_BASE}${encodeURIComponent(slug)}` : httpsBaseOrNull(env.GHL_CALENDAR_BASE_URL);
  if (base === null) return null;
  // encodeURIComponent per value so spaces stay %20 (URLSearchParams would emit "+").
  const params = [
    ["first_name", who.first_name],
    ["last_name", who.last_name],
    ["email", who.email],
    ["phone", who.phone],
  ]
    .map(([key, value]) => `${key ?? ""}=${encodeURIComponent(String(value))}`)
    .join("&");
  // Host allowlist is enforced once, in lib/intakeRules.safeCalendarUrl (https + api.leadconnectorhq.com).
  return safeCalendarUrl(`${base}${base.includes("?") ? "&" : "?"}${params}`);
}

interface IntakePayload {
  lid: string;
  idempotency_key: string;
  received_at: string;
  source: "website_intake";
  language: "en";
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  phone: string;
  booking_for_other: boolean;
  patient_name: string | null;
  patient_relationship: string | null;
  service_key: string;
  service_label: string;
  segment: "direct_intake";
  price_cents: number;
  deposit_required: boolean;
  deposit_cents: number;
  preferred_date: string;
  time_window: string;
  message: string;
  consent: true;
  consent_version: "v1-2026-12";
  consent_at: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  referred_by: string | null;
  landing_url: string | null;
}

/**
 * Validates and answers one intake request. Pure of globals: env, fetch, clock and sleep all arrive as
 * arguments so the tests can drive every branch without network or wall time.
 */
export async function handleIntake(
  request: Request,
  env: IntakeEnv = {},
  deps: Partial<IntakeDeps> = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return reply(405, { status: "invalid", error: "method_not_allowed", lid: null }, { Allow: "POST" });
  }

  const limitResult = (deps.rateLimiter ?? checkRateLimit)(request);
  if (!limitResult.allowed) {
    return reply(
      429,
      {
        status: "error",
        code: "rate_limited",
        message: "Too many requests. Please wait a moment and try again.",
      },
      { "Retry-After": String(limitResult.retryAfterSec) },
    );
  }

  const parsed = await readBody(request, { accept: ["json"] });
  if (!parsed.ok) {
    if (parsed.error === "method_not_allowed") {
      return reply(405, { status: "invalid", error: "method_not_allowed", lid: null }, { Allow: "POST" });
    }
    return reply(parsed.status, { status: "invalid", error: parsed.error, lid: null });
  }
  const b = parsed.data;

  // Honeypot first: a success-shaped 200 that reveals nothing, costs no downstream call and needs no env.
  const company = b.company;
  if (company !== undefined && !(typeof company === "string" && company.trim() === "")) {
    return reply(200, { status: "ok", lid: mintLid(), deposit: null, calendarUrl: null });
  }

  const { now: clock = DEFAULT_DEPS.now } = deps;
  const now = clock();
  const invalid = (field: string) => reply(422, { status: "invalid", error: "invalid_field", field, lid: null });

  // First failing field wins, in contract §2.1 table order.
  if (validateField("name", b, now) !== null) return invalid("name");
  if (validateField("phone", b, now) !== null) return invalid("phone");
  if (validateField("email", b, now) !== null) return invalid("email");
  if (b.booking_for_other !== undefined && typeof b.booking_for_other !== "boolean") return invalid("booking_for_other");
  if (validateField("patient_name", b, now) !== null) return invalid("patient_name");
  if (validateField("patient_relationship", b, now) !== null) return invalid("patient_relationship");
  const serviceKey = b.service_key;
  if (typeof serviceKey !== "string") return invalid("service_key");
  const service = findService(serviceKey);
  if (service === undefined) {
    return reply(422, { status: "invalid", error: "visit_not_offered", field: "service_key", lid: null });
  }
  if (validateField("preferred_date", b, now) !== null) return invalid("preferred_date");
  if (validateField("time_window", b, now) !== null) return invalid("time_window");
  if (validateField("message", b, now) !== null) return invalid("message");
  if (validateField("consent", b, now) !== null) return invalid("consent");

  // https-only base: a cleartext or malformed endpoint is a misconfiguration, not a delivery attempt.
  const config = portalConfig(env);
  if (config === null) {
    return reply(503, { status: "unavailable", error: "server_unconfigured", lid: null });
  }

  const fullName = trimmed(b.name);
  const { first, last } = splitName(fullName);
  const email = trimmed(b.email).toLowerCase();
  const phone = toE164(trimmed(b.phone));
  const bookingForOther = b.booking_for_other === true;
  const preferredDate = typeof b.preferred_date === "string" ? b.preferred_date : "";
  const timeWindow = typeof b.time_window === "string" ? b.time_window : "";
  const message = typeof b.message === "string" ? b.message.trim() : "";
  const relationship = bookingForOther ? trimmed(b.patient_relationship) : "";
  const key = idempotencyKey(request);
  const receivedAt = now.toISOString();

  const payload: IntakePayload = {
    lid: mintLid(),
    idempotency_key: key,
    received_at: receivedAt,
    source: "website_intake",
    language: "en",
    first_name: first,
    last_name: last,
    full_name: fullName,
    email,
    phone,
    booking_for_other: bookingForOther,
    patient_name: bookingForOther ? trimmed(b.patient_name) : null,
    patient_relationship: relationship === "" ? null : relationship,
    service_key: service.key as string,
    service_label: service.label,
    segment: "direct_intake",
    price_cents: service.price.amountCents,
    deposit_required: service.deposit.required,
    deposit_cents: service.deposit.amountCents,
    preferred_date: preferredDate,
    time_window: timeWindow,
    message,
    consent: true,
    consent_version: "v1-2026-12",
    consent_at: receivedAt,
    utm_source: utmOrNull(b.utm_source, UTM_100),
    utm_medium: utmOrNull(b.utm_medium, UTM_100),
    utm_campaign: utmOrNull(b.utm_campaign, UTM_150),
    utm_content: utmOrNull(b.utm_content, UTM_150),
    utm_term: utmOrNull(b.utm_term, UTM_150),
    referred_by: utmOrNull(b.ref, LID),
    landing_url: landingUrlOrNull(b.landing_url),
  };

  const delivered = await forward({
    base: config.base,
    secret: config.secret,
    path: "/webhook/dental-intake",
    payload,
    key,
    deps,
  });
  if (!delivered.ok) {
    return reply(503, { status: "unavailable", error: "downstream_unavailable", lid: null });
  }

  return reply(200, {
    status: "ok",
    // A duplicate Idempotency-Key makes WF3 replay the stored lead; answer with that lead's id so the
    // browser resumes the booking instead of creating a second reference.
    lid: storedLid(delivered.body) ?? payload.lid,
    deposit: {
      required: service.deposit.required,
      amountCents: service.deposit.amountCents,
      display: service.deposit.display,
    },
    calendarUrl: calendarUrl(env, service.key as string, {
      first_name: first,
      last_name: last,
      email,
      phone,
    }),
  });
}

export const POST: APIRoute = async ({ request }) => handleIntake(request, await runtimeEnv());

// Every other method gets the handler's 405 (with Allow: POST).
export const ALL: APIRoute = POST;
