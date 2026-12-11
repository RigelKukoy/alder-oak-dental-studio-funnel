import { describe, expect, it } from "vitest";
import { offersFor, parseReviveQuery, reviveCalendarUrl } from "./revive";

const BASE = "https://api.leadconnectorhq.com/widget/booking/alder-oak";

function parse(qs: string) {
  return parseReviveQuery(new URLSearchParams(qs));
}

describe("parseReviveQuery", () => {
  it("maps every valid param", () => {
    const out = parse("seg=unaccepted_plan&first_name=Dana&email=dana%40example.com");
    expect(out.seg).toBe("unaccepted_plan");
    expect(out.firstName).toBe("Dana");
    expect(out.email).toBe("dana@example.com");
    expect(out).not.toHaveProperty("lid");
    expect(out).not.toHaveProperty("utm");
  });

  it("treats a missing or blank query as all-null", () => {
    expect(parse("")).toEqual({ seg: null, firstName: null, email: null });
    expect(parse("seg=&first_name=&email=").seg).toBeNull();
    expect(parse("seg=&first_name=&email=").firstName).toBeNull();
    expect(parse("seg=&first_name=&email=").email).toBeNull();
  });

  it("drops an out-of-enum segment", () => {
    expect(parse("seg=unknown").seg).toBeNull();
    expect(parse("seg=UNACCEPTED_PLAN").seg).toBeNull();
    expect(parse("seg=stale_inquiry").seg).toBe("stale_inquiry");
  });

  it("accepts names within the charset and length, trims, drops the rest", () => {
    expect(parse("first_name=%20Dana%20").firstName).toBe("Dana");
    expect(parse("first_name=Mary-Jane").firstName).toBe("Mary-Jane");
    expect(parse("first_name=O%27Brien").firstName).toBe("O'Brien");
    expect(parse("first_name=Ana%20Maria").firstName).toBe("Ana Maria");
    expect(parse("first_name=" + "a".repeat(50)).firstName).toBe("a".repeat(50));
    expect(parse("first_name=" + "a".repeat(51)).firstName).toBeNull();
    expect(parse("first_name=Dana2").firstName).toBeNull();
    expect(parse("first_name=%22%3E%3Cscript%3E").firstName).toBeNull();
    expect(parse("first_name=%20%20").firstName).toBeNull();
  });

  it("accepts a valid email up to 254 chars and drops invalid or oversized values", () => {
    expect(parse("email=Dana%40Example.com").email).toBe("Dana@Example.com");
    expect(parse("email=dana%2Btag%40example.co.uk").email).toBe("dana+tag@example.co.uk");
    expect(parse("email=dana%40example").email).toBeNull();
    expect(parse("email=not-an-email").email).toBeNull();
    const local = "a".repeat(70);
    const domain = "b".repeat(180) + ".com";
    expect(local.length + 1 + domain.length).toBeGreaterThan(254);
    expect(parse(`email=${encodeURIComponent(`${local}@${domain}`)}`).email).toBeNull();
  });
});

describe("offersFor", () => {
  const keys = (seg: Parameters<typeof offersFor>[0]) => offersFor(seg).map((s) => s.key);

  it("maps each segment to the sheet's services", () => {
    expect(keys("overdue_recall")).toEqual(["hygiene_recall"]);
    expect(keys("stale_inquiry")).toEqual(["new_patient_exam"]);
    expect(keys("direct_intake")).toEqual(["emergency_visit"]);
    expect(keys("unaccepted_plan")).toEqual(["invisalign_consult", "implant_consult"]);
  });

  it("returns every service when the segment is absent", () => {
    expect(keys(null)).toEqual([
      "hygiene_recall",
      "new_patient_exam",
      "invisalign_consult",
      "implant_consult",
      "emergency_visit",
    ]);
  });

  it("returns the sheet object so price and deposit stay authoritative", () => {
    const [offer] = offersFor("stale_inquiry");
    expect(offer?.price).toEqual({ kind: "fixed", display: "$149", amountCents: 14900 });
    expect(offer?.deposit).toEqual({ required: true, display: "$25", amountCents: 2500 });
  });
});

describe("reviveCalendarUrl", () => {
  it("is null when the base env is unset, empty or not https", () => {
    expect(reviveCalendarUrl({}, { firstName: "Dana", email: "dana@example.com" })).toBeNull();
    expect(reviveCalendarUrl({ GHL_CALENDAR_BASE_URL: "" }, { firstName: null, email: null })).toBeNull();
    expect(
      reviveCalendarUrl(
        { GHL_CALENDAR_BASE_URL: "http://api.leadconnectorhq.com/widget/booking/x" },
        { firstName: "Dana", email: null },
      ),
    ).toBeNull();
  });

  it("is null for an https base on a host outside the allowlist", () => {
    expect(
      reviveCalendarUrl(
        { GHL_CALENDAR_BASE_URL: "https://evil.example/widget/booking/x" },
        { firstName: "Dana", email: "dana@example.com" },
      ),
    ).toBeNull();
  });

  it("appends URL-encoded prefill params", () => {
    const url = reviveCalendarUrl(
      { GHL_CALENDAR_BASE_URL: BASE },
      { firstName: "Dana", email: "dana+tag@example.com" },
    );
    expect(url).toBe(`${BASE}?first_name=Dana&email=dana%2Btag%40example.com`);
  });

  it("uses & when the base already carries a query and omits absent prefill", () => {
    expect(
      reviveCalendarUrl(
        { GHL_CALENDAR_BASE_URL: `${BASE}?x=1` },
        { firstName: "Mary-Jane", email: null },
      ),
    ).toBe(`${BASE}?x=1&first_name=Mary-Jane`);
    expect(reviveCalendarUrl({ GHL_CALENDAR_BASE_URL: BASE }, { firstName: null, email: null })).toBe(BASE);
  });

  it("rejects a bare /widget/booking/ base URL with no calendar ID", () => {
    expect(
      reviveCalendarUrl(
        { GHL_CALENDAR_BASE_URL: "https://api.leadconnectorhq.com/widget/booking/" },
        { firstName: "Dana", email: "dana@example.com" },
      ),
    ).toBeNull();
  });

  it("prefers the service-specific GHL_CAL_SLUG_* over the shared base URL", () => {
    const env = {
      GHL_CALENDAR_BASE_URL: "https://api.leadconnectorhq.com/widget/booking/",
      GHL_CAL_SLUG_HYGIENE: "9WvjVsW2FpW4l0H5f1XE",
      GHL_CAL_SLUG_CONSULT: "DkEb04lZHulD5bIn83Hr",
    };
    expect(
      reviveCalendarUrl(env, { firstName: "Dana", email: "dana@example.com" }, "hygiene_recall"),
    ).toBe("https://api.leadconnectorhq.com/widget/booking/9WvjVsW2FpW4l0H5f1XE?first_name=Dana&email=dana%40example.com");
    expect(
      reviveCalendarUrl(env, { firstName: null, email: null }, "implant_consult"),
    ).toBe("https://api.leadconnectorhq.com/widget/booking/DkEb04lZHulD5bIn83Hr");
  });

  it("drops the prefill rather than emitting an invalid target", () => {
    expect(
      reviveCalendarUrl(
        { GHL_CALENDAR_BASE_URL: "https://api.leadconnectorhq.com/widget/booking/x" },
        { firstName: '"><script>', email: "nope" },
      ),
    ).toBe("https://api.leadconnectorhq.com/widget/booking/x");
  });
});
