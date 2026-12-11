// Pure client+server validation rules for the public intake form.
// Mirrors contract §0/§1 verbatim; shared later by POST /api/intake (W3).
// No DOM, no fetch, no side effects.
import { SERVICE_KEYS } from "./serviceSheet";

export const TIME_WINDOWS = ["weekday_morning", "weekday_afternoon", "saturday_morning"] as const;
export type TimeWindow = (typeof TIME_WINDOWS)[number];
export const TIME_WINDOW_LABELS: Record<TimeWindow, string> = {
  weekday_morning: "Weekday morning",
  weekday_afternoon: "Weekday afternoon",
  saturday_morning: "Saturday morning",
};

export const PATIENT_RELATIONSHIPS = ["child", "spouse", "parent", "other"] as const;
export type PatientRelationship = (typeof PATIENT_RELATIONSHIPS)[number];
export const PATIENT_RELATIONSHIP_LABELS: Record<PatientRelationship, string> = {
  child: "Child",
  spouse: "Spouse",
  parent: "Parent",
  other: "Other",
};

export const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
export const PHONE_CHARS = /^[0-9+().\-\s]{10,25}$/;
export const UTM_100 = /^[a-zA-Z0-9._\-]{1,100}$/;
export const UTM_150 = /^[a-zA-Z0-9._\-]{1,150}$/;
export const LID = /^aod_[a-z0-9]{6,12}$/;
export const IDEMPOTENCY_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const ALLOWED_CALENDAR_HOSTS = ["api.leadconnectorhq.com"];

const BUSINESS_TZ = "America/Los_Angeles";
const DAY_MS = 86_400_000;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function fmtUtc(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** YYYY-MM-DD for `now` in `tz` (business timezone, never the visitor clock). */
export function todayIn(tz: string, now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Bookable range: local today through today + 90 calendar days. */
export function dateBounds(now: Date, tz: string = BUSINESS_TZ): { min: string; max: string } {
  const min = todayIn(tz, now);
  const parts = min.split("-").map(Number);
  const max = fmtUtc(Date.UTC(parts[0] ?? 0, (parts[1] ?? 1) - 1, parts[2] ?? 1) + 90 * DAY_MS);
  return { min, max };
}

/** Bookable YYYY-MM-DD at `today + days` in `tz`, bumping Sunday (+1 day to Monday). */
export function bookableDateOffset(days: number, now: Date, tz: string = BUSINESS_TZ): string {
  const base = todayIn(tz, now);
  const parts = base.split("-").map(Number);
  let ms = Date.UTC(parts[0] ?? 0, (parts[1] ?? 1) - 1, parts[2] ?? 1) + days * DAY_MS;
  if (new Date(ms).getUTCDay() === 0) ms += DAY_MS;
  return fmtUtc(ms);
}

/** Shape + real calendar date + [min, max] + not Sunday (weekday from Y-M-D parts). */
export function isBookableDate(value: string, now: Date, tz: string = BUSINESS_TZ): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split("-").map(Number);
  const y = parts[0] ?? Number.NaN;
  const mo = parts[1] ?? Number.NaN;
  const d = parts[2] ?? Number.NaN;
  if (!Number.isInteger(y) || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return false;
  const { min, max } = dateBounds(now, tz);
  if (value < min || value > max) return false;
  return t.getUTCDay() !== 0;
}

export const FIELD_ERRORS = {
  name: "Enter your full name.",
  phone: "Enter a valid 10-digit phone number.",
  email: "Enter a valid email address.",
  patient_name: "Enter the patient's full name.",
  patient_relationship: "Choose a valid relationship.",
  service_key: "Choose a visit from our printed price list.",
  preferred_date: "Pick an open date within the next 90 days (Mon–Sat).",
  time_window: "Choose a preferred time window.",
  message: "Notes must be 1,000 characters or fewer.",
  consent: "Tick the consent box so we can confirm your visit.",
} as const;
export type IntakeField = keyof typeof FIELD_ERRORS;

const TIME_WINDOW_SET: ReadonlySet<string> = new Set(TIME_WINDOWS);
const RELATIONSHIP_SET: ReadonlySet<string> = new Set(PATIENT_RELATIONSHIPS);
const SERVICE_KEY_SET: ReadonlySet<string> = new Set(SERVICE_KEYS as readonly string[]);

function isStr(v: unknown): v is string {
  return typeof v === "string";
}

/** Single-field check; patient fields only apply when booking_for_other === true. */
export function validateField(name: string, values: Record<string, unknown>, now: Date): string | null {
  switch (name) {
    case "name": {
      const v = values.name;
      if (!isStr(v) || v.trim().length < 1 || v.trim().length > 100) return FIELD_ERRORS.name;
      return null;
    }
    case "phone": {
      const v = values.phone;
      if (!isStr(v) || !PHONE_CHARS.test(v) || v.length > 25) return FIELD_ERRORS.phone;
      const digits = v.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) return FIELD_ERRORS.phone;
      return null;
    }
    case "email": {
      const v = values.email;
      if (!isStr(v)) return FIELD_ERRORS.email;
      const t = v.trim();
      if (t.length < 1 || t.length > 254 || !EMAIL.test(t)) return FIELD_ERRORS.email;
      return null;
    }
    case "patient_name": {
      if (values.booking_for_other !== true) return null;
      const v = values.patient_name;
      if (!isStr(v) || v.trim().length < 1 || v.trim().length > 100) return FIELD_ERRORS.patient_name;
      return null;
    }
    case "patient_relationship": {
      if (values.booking_for_other !== true) return null;
      const v = values.patient_relationship;
      if (v === undefined || v === null || v === "") return null;
      if (!isStr(v) || !RELATIONSHIP_SET.has(v)) return FIELD_ERRORS.patient_relationship;
      return null;
    }
    case "service_key": {
      const v = values.service_key;
      if (!isStr(v) || !SERVICE_KEY_SET.has(v)) return FIELD_ERRORS.service_key;
      return null;
    }
    case "preferred_date": {
      const v = values.preferred_date;
      if (!isStr(v) || !isBookableDate(v, now)) return FIELD_ERRORS.preferred_date;
      return null;
    }
    case "time_window": {
      const v = values.time_window;
      if (!isStr(v) || !TIME_WINDOW_SET.has(v)) return FIELD_ERRORS.time_window;
      return null;
    }
    case "message": {
      const v = values.message;
      if (v === undefined || v === null || v === "") return null;
      if (!isStr(v) || v.trim().length > 1000) return FIELD_ERRORS.message;
      return null;
    }
    case "consent": {
      if (values.consent !== true) return FIELD_ERRORS.consent;
      return null;
    }
    default:
      return null;
  }
}

export interface WizardStep {
  id: "visit" | "who" | "patient" | "contact" | "review";
  fields: readonly string[];
}

const VISIT_FIELDS = ["service_key"] as const;
const WHO_FIELDS = ["booking_for_other"] as const;
const PATIENT_FIELDS = ["patient_name", "patient_relationship"] as const;
const CONTACT_FIELDS = ["name", "phone", "email"] as const;
const REVIEW_FIELDS = ["preferred_date", "time_window", "message", "consent"] as const;

/** Onboarding plan: visit first, contact before review, review before submit. The patient step exists only
 * when the visit is for someone else; switching to Me removes it and its fields from the plan. */
export function stepsFor(bookingForOther: boolean): WizardStep[] {
  const steps: WizardStep[] = [
    { id: "visit", fields: [...VISIT_FIELDS] },
    { id: "who", fields: [...WHO_FIELDS] },
  ];
  if (bookingForOther) steps.push({ id: "patient", fields: [...PATIENT_FIELDS] });
  steps.push(
    { id: "contact", fields: [...CONTACT_FIELDS] },
    { id: "review", fields: [...REVIEW_FIELDS] },
  );
  return steps;
}

/** Owning 1-based step for a contract field on the current path; patient fields point at the who
 * step when that path has no patient step, and unknown fields fall back to step 1. */
export function stepForField(field: string, bookingForOther = false): number {
  const offset = bookingForOther ? 1 : 0;
  switch (field) {
    case "service_key":
      return 1;
    case "booking_for_other":
      return 2;
    case "patient_name":
    case "patient_relationship":
      return bookingForOther ? 3 : 2;
    case "name":
    case "phone":
    case "email":
      return 3 + offset;
    case "preferred_date":
    case "time_window":
    case "message":
    case "consent":
      return 4 + offset;
    default:
      return 1;
  }
}

/** Time windows the business runs on a calendar date: Saturday-only, Mon–Fri pair, else []. */
export function windowsForDate(value: string): TimeWindow[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return [];
  const parts = value.split("-").map(Number);
  const y = parts[0] ?? Number.NaN;
  const mo = parts[1] ?? Number.NaN;
  const d = parts[2] ?? Number.NaN;
  if (!Number.isInteger(y) || mo < 1 || mo > 12 || d < 1 || d > 31) return [];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return [];
  const dow = t.getUTCDay();
  if (dow === 0) return [];
  if (dow === 6) return ["saturday_morning"];
  return ["weekday_morning", "weekday_afternoon"];
}

const DOM_ORDER: readonly string[] = [
  "service_key",
  "booking_for_other",
  "patient_name",
  "patient_relationship",
  "name",
  "phone",
  "email",
  "preferred_date",
  "time_window",
  "message",
  "consent",
];

export interface FieldError {
  field: string;
  message: string;
}

/** All failures in visit→contact review order; patient fields skipped when the toggle is off. */
export function validateAll(values: Record<string, unknown>, now: Date): FieldError[] {
  const out: FieldError[] = [];
  for (const field of DOM_ORDER) {
    const message = validateField(field, values, now);
    if (message !== null) out.push({ field, message });
  }
  return out;
}
export interface SuccessDeposit {
  required: boolean;
  amountCents: number;
  display: string;
}

export type UiState =
  | { kind: "success"; lid: string; deposit: SuccessDeposit | null; calendarUrl: string | null }
  | { kind: "invalid"; field: string }
  | { kind: "declined"; field: "service_key" }
  | { kind: "recoverable" };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function shapeDeposit(v: unknown): SuccessDeposit | null {
  if (!isRecord(v)) return null;
  if (typeof v.required !== "boolean") return null;
  if (typeof v.amountCents !== "number" || !Number.isInteger(v.amountCents)) return null;
  if (typeof v.display !== "string" || v.display.length === 0) return null;
  return { required: v.required, amountCents: v.amountCents, display: v.display };
}

/** Allowlisted embed/link target; anything else falls back to the call-us copy. */
export function safeCalendarUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (!(ALLOWED_CALENDAR_HOSTS as readonly string[]).includes(url.hostname)) return null;
  return raw;
}

/** Pure (status, body) → UI state mapping; see contract §2.2. */
export function classify(status: number, body: unknown): UiState {
  if (status === 200 && isRecord(body) && body.status === "ok" && isStr(body.lid) && LID.test(body.lid)) {
    return {
      kind: "success",
      lid: body.lid,
      deposit: shapeDeposit(body.deposit),
      calendarUrl: safeCalendarUrl(body.calendarUrl),
    };
  }
  if (status === 422 && isRecord(body)) {
    if (body.error === "visit_not_offered") return { kind: "declined", field: "service_key" };
    if (body.error === "invalid_field" && isStr(body.field) && body.field.length > 0) {
      return { kind: "invalid", field: body.field };
    }
  }
  return { kind: "recoverable" };
}
