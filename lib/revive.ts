// /revive query contract. The revive link is a GET, so every param below is visitor-controlled:
// each one is validated against the frozen regex/enum and an invalid value is dropped silently
// (treated as absent). Offers and money always come from lib/serviceSheet.ts, never the query.
// No DOM, no fetch, no side effects; the page owns the markup and lib/portalApi owns the env read.
// Enforced by: lib/revive.test.ts.
import { EMAIL, safeCalendarUrl } from "./intakeRules";
import { httpsBaseOrNull } from "./portalApi";
import { SERVICES, type Service } from "./serviceSheet";

/** Contract §0 Segment. */
export const SEGMENTS = ["unaccepted_plan", "overdue_recall", "stale_inquiry", "direct_intake"] as const;
export type Segment = (typeof SEGMENTS)[number];

const SEGMENT_SET: ReadonlySet<string> = new Set(SEGMENTS);

/** Letters, space, apostrophe and hyphen only, 1..50 characters after trim. */
const FIRST_NAME = /^[A-Za-z' -]{1,50}$/;

export interface ReviveQuery {
  seg: Segment | null;
  firstName: string | null;
  email: string | null;
}

/** First value of `name`, or null for absent/blank. */
function text(params: URLSearchParams, name: string): string | null {
  const value = params.get(name);
  return value === null || value === "" ? null : value;
}

export function parseReviveQuery(params: URLSearchParams): ReviveQuery {
  const rawSeg = text(params, "seg");
  const rawName = text(params, "first_name")?.trim() ?? null;
  const rawEmail = text(params, "email")?.trim() ?? null;
  return {
    seg: rawSeg !== null && SEGMENT_SET.has(rawSeg) ? (rawSeg as Segment) : null,
    firstName: rawName !== null && FIRST_NAME.test(rawName) ? rawName : null,
    email: rawEmail !== null && rawEmail.length <= 254 && EMAIL.test(rawEmail) ? rawEmail : null,
  };
}

/** The sheet rows for a segment; no segment (or a dropped one) shows the full short list. */
export function offersFor(seg: Segment | null): readonly Service[] {
  return seg === null ? SERVICES : SERVICES.filter((service) => service.segment === seg);
}

export interface RevivePrefill {
  firstName: string | null;
  email: string | null;
}

export interface ReviveCalendarEnv {
  GHL_CALENDAR_BASE_URL?: string | undefined;
  GHL_CAL_SLUG_HYGIENE?: string | undefined;
  GHL_CAL_SLUG_NEW_PATIENT?: string | undefined;
  GHL_CAL_SLUG_CONSULT?: string | undefined;
  GHL_CAL_SLUG_EMERGENCY?: string | undefined;
}

const WIDGET_BASE = "https://api.leadconnectorhq.com/widget/booking/";

const SLUG_ENV: Record<string, keyof Omit<ReviveCalendarEnv, "GHL_CALENDAR_BASE_URL">> = {
  hygiene_recall: "GHL_CAL_SLUG_HYGIENE",
  new_patient_exam: "GHL_CAL_SLUG_NEW_PATIENT",
  invisalign_consult: "GHL_CAL_SLUG_CONSULT",
  implant_consult: "GHL_CAL_SLUG_CONSULT",
  emergency_visit: "GHL_CAL_SLUG_EMERGENCY",
};

/** True when the base URL already includes a concrete calendar ID/slug after `/widget/booking/`. */
function hasCalendarSegment(url: string): boolean {
  try {
    const { pathname } = new URL(url);
    const trimmed = pathname.replace(/\/+$/, "");
    return trimmed !== "/widget/booking" && trimmed.length > 1;
  } catch {
    return false;
  }
}

/**
 * GHL Native Calendar embed target prefilled with the validated name and email.
 * When `serviceKey` is given, its `GHL_CAL_SLUG_*` calendar ID wins over `GHL_CALENDAR_BASE_URL`.
 * Unset, bare base without a calendar ID, cleartext or off-allowlist base → null so the page
 * renders the call-us fallback instead of a broken frame.
 */
export function reviveCalendarUrl(
  env: ReviveCalendarEnv,
  prefill: RevivePrefill,
  serviceKey?: string,
): string | null {
  const slugKey = serviceKey === undefined ? undefined : SLUG_ENV[serviceKey];
  const slug = slugKey === undefined ? undefined : env[slugKey]?.trim();
  let base: string | null = null;
  if (typeof slug === "string" && slug.length > 0) {
    base = `${WIDGET_BASE}${encodeURIComponent(slug)}`;
  } else {
    const rawBase = httpsBaseOrNull(env.GHL_CALENDAR_BASE_URL);
    base = rawBase !== null && hasCalendarSegment(rawBase) ? rawBase : null;
  }
  if (base === null) return null;
  const { firstName, email } = prefill;
  const pairs: [string, string][] = [];
  if (firstName !== null && FIRST_NAME.test(firstName)) pairs.push(["first_name", firstName]);
  if (email !== null && email.length <= 254 && EMAIL.test(email)) pairs.push(["email", email]);
  if (pairs.length === 0) return safeCalendarUrl(base);
  // encodeURIComponent per value so a "+" in an email stays %2B (URLSearchParams would emit "+").
  const query = pairs.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
  return safeCalendarUrl(`${base}${base.includes("?") ? "&" : "?"}${query}`);
}
