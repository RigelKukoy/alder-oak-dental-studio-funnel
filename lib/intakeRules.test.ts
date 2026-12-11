import { describe, expect, it } from "vitest";
import {
  EMAIL,
  FIELD_ERRORS,
  IDEMPOTENCY_KEY,
  LID,
  PHONE_CHARS,
  UTM_100,
  UTM_150,
  bookableDateOffset,
  classify,
  dateBounds,
  isBookableDate,
  safeCalendarUrl,
  stepForField,
  stepsFor,
  todayIn,
  validateAll,
  validateField,
  windowsForDate,
} from "./intakeRules";


const LA = "America/Los_Angeles";
// 2026-12-05T07:30Z = Dec 4, 23:30 in LA (still Dec 4 local)
const DEC4_LATE = new Date("2026-12-05T07:30:00.000Z");
// 2026-12-05T08:30Z = Dec 5, 00:30 in LA (already Dec 5 local)
const DEC5_EARLY = new Date("2026-12-05T08:30:00.000Z");
// 2026-12-04T15:00Z = Dec 4, 07:00 LA — general validation anchor
const DEC4 = new Date("2026-12-04T15:00:00.000Z");

function valid(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Dana Reyes",
    phone: "(503) 555-0123",
    email: "dana@example.com",
    booking_for_other: false,
    patient_name: "",
    patient_relationship: "",
    service_key: "new_patient_exam",
    preferred_date: "2026-12-12",
    time_window: "weekday_morning",
    message: "",
    consent: true,
    ...overrides,
  };
}

describe("contract regexes", () => {
  it("accepts valid emails and rejects bad ones", () => {
    expect(EMAIL.test("dana@example.com")).toBe(true);
    expect(EMAIL.test("dana+tag@example.co.uk")).toBe(true);
    expect(EMAIL.test("dana@example")).toBe(false);
    expect(EMAIL.test("dana @example.com")).toBe(false);
    expect(EMAIL.test("")).toBe(false);
  });

  it("accepts phone punctuation and rejects letters", () => {
    expect(PHONE_CHARS.test("(503) 555-0123")).toBe(true);
    expect(PHONE_CHARS.test("+1 503.555.0123")).toBe(true);
    expect(PHONE_CHARS.test("503-ABC-0123")).toBe(false);
  });

  it("enforces UTM lengths", () => {
    expect(UTM_100.test("meta_ads")).toBe(true);
    expect(UTM_100.test("a".repeat(100))).toBe(true);
    expect(UTM_100.test("a".repeat(101))).toBe(false);
    expect(UTM_100.test("has space")).toBe(false);
    expect(UTM_150.test("a".repeat(150))).toBe(true);
    expect(UTM_150.test("a".repeat(151))).toBe(false);
  });

  it("enforces Lid shape", () => {
    expect(LID.test("aod_9f4c2a1b")).toBe(true);
    expect(LID.test("aod_000142")).toBe(true);
    expect(LID.test("aod_ABC123")).toBe(false);
    expect(LID.test("xyz_123456")).toBe(false);
  });

  it("enforces UUID v4 shape", () => {
    expect(IDEMPOTENCY_KEY.test("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(IDEMPOTENCY_KEY.test("550e8400-e29b-11d4-a716-446655440000")).toBe(false);
    expect(IDEMPOTENCY_KEY.test("not-a-uuid")).toBe(false);
  });
});

describe("todayIn / dateBounds use the business timezone, not UTC", () => {
  it("Dec 4 23:30 LA reports Dec 4 even though UTC is Dec 5", () => {
    expect(todayIn(LA, DEC4_LATE)).toBe("2026-12-04");
  });

  it("Dec 5 00:30 LA reports Dec 5", () => {
    expect(todayIn(LA, DEC5_EARLY)).toBe("2026-12-05");
  });

  it("bounds start at local today and end exactly +90 calendar days", () => {
    expect(dateBounds(DEC4_LATE)).toEqual({ min: "2026-12-04", max: "2027-03-04" });
    expect(dateBounds(DEC5_EARLY)).toEqual({ min: "2026-12-05", max: "2027-03-05" });
  });
});

describe("isBookableDate", () => {
  it("accepts today, a mid-range Saturday, and today+90", () => {
    expect(isBookableDate("2026-12-04", DEC4)).toBe(true); // Friday
    expect(isBookableDate("2026-12-12", DEC4)).toBe(true); // Saturday
    expect(isBookableDate("2027-03-04", DEC4)).toBe(true); // +90
  });

  it("rejects past dates, today+91, Sundays, and impossible dates", () => {
    expect(isBookableDate("2026-12-01", DEC4)).toBe(false); // past
    expect(isBookableDate("2027-03-05", DEC4)).toBe(false); // +91
    expect(isBookableDate("2026-12-06", DEC4)).toBe(false); // Sunday
    expect(isBookableDate("2026-02-30", DEC4)).toBe(false); // not a calendar date
    expect(isBookableDate("12/12/2026", DEC4)).toBe(false); // wrong shape
    expect(isBookableDate("", DEC4)).toBe(false);
  });
});

describe("validateField", () => {
  it("accepts the fully valid payload", () => {
    for (const f of ["name", "phone", "email", "service_key", "preferred_date", "time_window", "message", "consent"] as const) {
      expect(validateField(f, valid(), DEC4)).toBeNull();
    }
  });

  it("requires patient_name only when the toggle is on", () => {
    expect(validateField("patient_name", valid(), DEC4)).toBeNull();
    expect(validateField("patient_name", valid({ booking_for_other: true, patient_name: "" }), DEC4)).toBe(
      FIELD_ERRORS.patient_name,
    );
    expect(validateField("patient_name", valid({ booking_for_other: true, patient_name: "Leo Reyes" }), DEC4)).toBeNull();
  });

  it("rejects unknown relationships when on, ignores them when off", () => {
    expect(validateField("patient_relationship", valid({ booking_for_other: true, patient_relationship: "cousin" }), DEC4)).toBe(
      FIELD_ERRORS.patient_relationship,
    );
    expect(validateField("patient_relationship", valid({ booking_for_other: true, patient_relationship: "child" }), DEC4)).toBeNull();
    expect(validateField("patient_relationship", valid({ booking_for_other: true, patient_relationship: "" }), DEC4)).toBeNull();
    expect(validateField("patient_relationship", valid({ booking_for_other: false, patient_relationship: "cousin" }), DEC4)).toBeNull();
  });

  it("rejects the old kebab-case service key", () => {
    expect(validateField("service_key", valid({ service_key: "hygiene" }), DEC4)).toBe(FIELD_ERRORS.service_key);
    expect(validateField("service_key", valid({ service_key: "" }), DEC4)).toBe(FIELD_ERRORS.service_key);
  });

  it("counts phone digits: 9 fails, 10 passes, 16 fails, letters fail", () => {
    expect(validateField("phone", valid({ phone: "503555012" }), DEC4)).toBe(FIELD_ERRORS.phone);
    expect(validateField("phone", valid({ phone: "5035550123" }), DEC4)).toBeNull();
    expect(validateField("phone", valid({ phone: "1".repeat(16) }), DEC4)).toBe(FIELD_ERRORS.phone);
    expect(validateField("phone", valid({ phone: "503-ABC-0123" }), DEC4)).toBe(FIELD_ERRORS.phone);
  });

  it("caps message at 1000 chars and requires consent true", () => {
    expect(validateField("message", valid({ message: "x".repeat(1000) }), DEC4)).toBeNull();
    expect(validateField("message", valid({ message: "x".repeat(1001) }), DEC4)).toBe(FIELD_ERRORS.message);
    expect(validateField("consent", valid({ consent: false }), DEC4)).toBe(FIELD_ERRORS.consent);
  });

  it("accepts only contract TimeWindow values and rejects 'any'", () => {
    expect(validateField("time_window", valid({ time_window: "weekday_morning" }), DEC4)).toBeNull();
    expect(validateField("time_window", valid({ time_window: "weekday_afternoon" }), DEC4)).toBeNull();
    expect(validateField("time_window", valid({ time_window: "saturday_morning" }), DEC4)).toBeNull();
    expect(validateField("time_window", valid({ time_window: "any" }), DEC4)).toBe(FIELD_ERRORS.time_window);
  });

  it("computes bookableDateOffset and bumps Sunday to Monday", () => {
    // DEC4 is Friday 2026-12-04 -> +2 is Sunday 2026-12-06 -> bumps to Monday 2026-12-07
    expect(bookableDateOffset(2, DEC4)).toBe("2026-12-07");
    expect(isBookableDate(bookableDateOffset(2, DEC4), DEC4)).toBe(true);
    // +7 is Friday 2026-12-11
    expect(bookableDateOffset(7, DEC4)).toBe("2026-12-11");
    expect(isBookableDate(bookableDateOffset(7, DEC4), DEC4)).toBe(true);
  });

  it("rejects bad name, email, date, and window", () => {
    expect(validateField("name", valid({ name: "  " }), DEC4)).toBe(FIELD_ERRORS.name);
    expect(validateField("email", valid({ email: "dana@example" }), DEC4)).toBe(FIELD_ERRORS.email);
    expect(validateField("preferred_date", valid({ preferred_date: "2026-12-06" }), DEC4)).toBe(
      FIELD_ERRORS.preferred_date,
    );
    expect(validateField("time_window", valid({ time_window: "evening" }), DEC4)).toBe(FIELD_ERRORS.time_window);
  });
});

describe("validateAll", () => {
  it("returns [] for a valid payload", () => {
    expect(validateAll(valid(), DEC4)).toEqual([]);
  });

  it("reports failures in visit-first order with contract copy", () => {
    const found = validateAll(
      valid({ name: "", email: "bad", consent: false, preferred_date: "2026-12-06" }),
      DEC4,
    );
    expect(found.map((f) => f.field)).toEqual(["name", "email", "preferred_date", "consent"]);
    expect(found[0]?.message).toBe(FIELD_ERRORS.name);
  });

  it("skips patient fields when the toggle is off", () => {
    expect(validateAll(valid({ booking_for_other: false, patient_name: "", patient_relationship: "cousin" }), DEC4)).toEqual([]);
  });
});

describe("classify", () => {
  const LID_OK = "aod_9f4c2a1b";
  const CAL = "https://api.leadconnectorhq.com/widget/booking/x?first_name=A";

  it("maps 200 ok with full shape to success", () => {
    expect(
      classify(200, { status: "ok", lid: LID_OK, deposit: { required: true, amountCents: 2500, display: "$25" }, calendarUrl: CAL }),
    ).toEqual({
      kind: "success",
      lid: LID_OK,
      deposit: { required: true, amountCents: 2500, display: "$25" },
      calendarUrl: CAL,
    });
  });

  it("maps 200 honeypot-shaped ok (null deposit/calendar) to success with nulls", () => {
    expect(classify(200, { status: "ok", lid: LID_OK, deposit: null, calendarUrl: null })).toEqual({
      kind: "success",
      lid: LID_OK,
      deposit: null,
      calendarUrl: null,
    });
  });

  it("nulls malformed deposit/calendarUrl but keeps success", () => {
    expect(
      classify(200, { status: "ok", lid: LID_OK, deposit: { required: true }, calendarUrl: "https://evil.example/x" }),
    ).toEqual({ kind: "success", lid: LID_OK, deposit: null, calendarUrl: null });
  });

  it("maps 200 without status ok to recoverable", () => {
    expect(classify(200, { status: "invalid", error: "invalid_field", field: "email", lid: null })).toEqual({
      kind: "recoverable",
    });
    expect(classify(200, { status: "ok", lid: "nope" })).toEqual({ kind: "recoverable" });
    expect(classify(200, null)).toEqual({ kind: "recoverable" });
  });

  it("maps 422 invalid_field to the named field", () => {
    expect(classify(422, { status: "invalid", error: "invalid_field", field: "email" })).toEqual({
      kind: "invalid",
      field: "email",
    });
  });

  it("maps 422 invalid_field with missing field to recoverable", () => {
    expect(classify(422, { status: "invalid", error: "invalid_field" })).toEqual({ kind: "recoverable" });
  });

  it("maps 422 visit_not_offered to declined on service_key", () => {
    expect(classify(422, { status: "invalid", error: "visit_not_offered", field: "service_key", lid: null })).toEqual({
      kind: "declined",
      field: "service_key",
    });
  });

  it("maps 400/413/415, any 5xx, and unknown statuses to recoverable", () => {
    for (const status of [400, 413, 415, 500, 502, 503, 302, 418]) {
      expect(classify(status, { status: "invalid" })).toEqual({ kind: "recoverable" });
    }
  });

  it("maps non-object and unparseable bodies to recoverable", () => {
    for (const body of [null, undefined, "oops", 42, []]) {
      expect(classify(503, body)).toEqual({ kind: "recoverable" });
      expect(classify(200, body)).toEqual({ kind: "recoverable" });
    }
  });
});

describe("safeCalendarUrl", () => {
  it("accepts the GHL widget host over https", () => {
    expect(safeCalendarUrl("https://api.leadconnectorhq.com/widget/booking/x?first_name=A")).toBe(
      "https://api.leadconnectorhq.com/widget/booking/x?first_name=A",
    );
  });

  it("rejects http, javascript, other hosts, and garbage", () => {
    expect(safeCalendarUrl("http://api.leadconnectorhq.com/widget/booking/x")).toBeNull();
    expect(safeCalendarUrl("javascript:alert(1)")).toBeNull();
    expect(safeCalendarUrl("https://evil.example/x")).toBeNull();
    expect(safeCalendarUrl("not a url")).toBeNull();
    expect(safeCalendarUrl("")).toBeNull();
    expect(safeCalendarUrl(null)).toBeNull();
    expect(safeCalendarUrl(undefined)).toBeNull();
    expect(safeCalendarUrl(42)).toBeNull();
  });
});

describe("windowsForDate", () => {
  it("returns only saturday_morning on Saturday", () => {
    expect(windowsForDate("2026-12-12")).toEqual(["saturday_morning"]); // Saturday
  });

  it("returns weekday windows Monday through Friday", () => {
    expect(windowsForDate("2026-12-04")).toEqual(["weekday_morning", "weekday_afternoon"]); // Friday
    expect(windowsForDate("2026-12-07")).toEqual(["weekday_morning", "weekday_afternoon"]); // Monday
    expect(windowsForDate("2026-12-10")).toEqual(["weekday_morning", "weekday_afternoon"]); // Wednesday
  });

  it("returns [] on Sunday, bad shape, and impossible dates", () => {
    expect(windowsForDate("2026-12-06")).toEqual([]); // Sunday
    expect(windowsForDate("")).toEqual([]);
    expect(windowsForDate("12/12/2026")).toEqual([]);
    expect(windowsForDate("2026-02-30")).toEqual([]);
  });
});

describe("stepForField", () => {
  it("maps every validated field to its owning step on the Me path", () => {
    expect(
      Object.fromEntries(
        [
          "service_key",
          "booking_for_other",
          "patient_name",
          "patient_relationship",
          "preferred_date",
          "time_window",
          "name",
          "phone",
          "email",
          "message",
          "consent",
        ].map((f) => [f, stepForField(f, false)]),
      ),
    ).toEqual({
      service_key: 1,
      booking_for_other: 2,
      patient_name: 2,
      patient_relationship: 2,
      preferred_date: 4,
      time_window: 4,
      name: 3,
      phone: 3,
      email: 3,
      message: 4,
      consent: 4,
    });
  });

  it("moves the patient fields and every later step down one on the Someone else path", () => {
    expect(
      Object.fromEntries(
        [
          "service_key",
          "booking_for_other",
          "patient_name",
          "patient_relationship",
          "preferred_date",
          "time_window",
          "name",
          "phone",
          "email",
          "message",
          "consent",
        ].map((f) => [f, stepForField(f, true)]),
      ),
    ).toEqual({
      service_key: 1,
      booking_for_other: 2,
      patient_name: 3,
      patient_relationship: 3,
      preferred_date: 5,
      time_window: 5,
      name: 4,
      phone: 4,
      email: 4,
      message: 5,
      consent: 5,
    });
  });

  it("falls back to step 1 for unknown fields on both paths", () => {
    expect(stepForField("zip", false)).toBe(1);
    expect(stepForField("zip", true)).toBe(1);
  });
});

describe("stepsFor", () => {
  it("returns the 4-step form plan when this visit is for me", () => {
    expect(stepsFor(false).map((s) => s.id)).toEqual(["visit", "who", "contact", "review"]);
  });

  it("inserts the patient step when this visit is for someone else", () => {
    expect(stepsFor(true).map((s) => s.id)).toEqual([
      "visit",
      "who",
      "patient",
      "contact",
      "review",
    ]);
  });

  it("covers every submitted field exactly once on the Me path", () => {
    const flat = stepsFor(false).flatMap((s) => [...s.fields]);
    expect(flat).toEqual([
      "service_key",
      "booking_for_other",
      "name",
      "phone",
      "email",
      "preferred_date",
      "time_window",
      "message",
      "consent",
    ]);
  });

  it("covers every submitted field exactly once on the Someone else path", () => {
    const flat = stepsFor(true).flatMap((s) => [...s.fields]);
    expect(flat).toEqual([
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
    ]);
  });
});
