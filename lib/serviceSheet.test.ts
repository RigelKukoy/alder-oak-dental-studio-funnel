import { describe, expect, it } from "vitest";
import { GET, etagFor } from "../app/pages/service-sheet.json";
import { SERVICE_KEYS, SERVICE_SHEET, SERVICES, findService, isServiceZip } from "./serviceSheet";

const FIXTURE = {
  schema: "service-sheet/1",
  brand: {
    name: "Alder & Oak Dental Studio",
    city: "Portland, OR",
    timezone: "America/Los_Angeles",
    phone: "+1-503-555-0194",
    license: "OR-DEN-DEMO-0419",
    demoNotice: "Synthetic demo clinic — non-PHI environment.",
  },
  hours: { mon_fri: "08:00-17:30", sat: "09:00-13:00", sun: "closed" },
  serviceAreaZips: ["97201", "97204", "97205", "97209", "97210", "97214", "97232"],
  services: [
    {
      key: "hygiene_recall",
      label: "6-Month Hygiene & Exam",
      formValue: "hygiene_recall",
      segment: "overdue_recall",
      price: { kind: "fixed", display: "$195", amountCents: 19500 },
      deposit: { required: false, display: "$0", amountCents: 0 },
      tags: ["svc:hygiene_recall", "seg:overdue_recall"],
      cta: "Book Your 6-Month Cleaning",
    },
    {
      key: "new_patient_exam",
      label: "New Patient Exam + 3D X-Ray",
      formValue: "new_patient_exam",
      segment: "stale_inquiry",
      price: { kind: "fixed", display: "$149", amountCents: 14900 },
      deposit: { required: true, display: "$25", amountCents: 2500 },
      tags: ["svc:new_patient_exam", "seg:stale_inquiry"],
      cta: "Claim New Patient Exam",
    },
    {
      key: "invisalign_consult",
      label: "Invisalign Clear Aligner Plan",
      formValue: "invisalign_consult",
      segment: "unaccepted_plan",
      price: { kind: "starting_at", display: "$4,800", amountCents: 480000 },
      consultFee: { display: "$0", amountCents: 0 },
      deposit: { required: true, display: "$50", amountCents: 5000 },
      tags: ["svc:invisalign_consult", "seg:unaccepted_plan", "tier:high_ticket"],
      cta: "Review Your Invisalign Plan",
    },
    {
      key: "implant_consult",
      label: "Dental Implant Consultation",
      formValue: "implant_consult",
      segment: "unaccepted_plan",
      price: { kind: "starting_at", display: "$3,400", amountCents: 340000 },
      consultFee: { display: "$95", amountCents: 9500 },
      deposit: { required: true, display: "$50", amountCents: 5000 },
      tags: ["svc:implant_consult", "seg:unaccepted_plan", "tier:high_ticket"],
      cta: "Review Your Implant Plan",
    },
    {
      key: "emergency_visit",
      label: "Same-Day Emergency Exam",
      formValue: "emergency_visit",
      segment: "direct_intake",
      price: { kind: "fixed", display: "$125", amountCents: 12500 },
      deposit: { required: true, display: "$25", amountCents: 2500 },
      tags: ["svc:emergency_visit", "priority:urgent"],
      cta: "Reserve Same-Day Slot",
    },
  ],
  not_offered: [
    "General Anesthesia / Hospital Oral Surgery",
    "Medicaid / OHP Direct Billing",
    "Pediatric Sedation Dentistry",
  ],
  policies: { maxReschedules: 2, depositRefundCutoffHours: 24, referralCreditCents: 7500 },
} as const;

describe("SERVICE_SHEET contract", () => {
  it("deep-equals the frozen sheet", () => {
    expect(SERVICE_SHEET).toEqual(FIXTURE);
  });

  it("derives SERVICES from the sheet", () => {
    expect(SERVICES).toBe(SERVICE_SHEET.services);
  });

  it("keys are snake_case and formValue === key", () => {
    for (const s of SERVICES) {
      expect(s.key).toMatch(/^[a-z]+(_[a-z]+)*$/);
      expect(s.formValue).toBe(s.key);
    }
    expect(SERVICE_KEYS).toEqual(SERVICES.map((s) => s.key));
  });

  it("all money integers >= 0 and deposit.required === (amountCents > 0)", () => {
    for (const s of SERVICES) {
      const amounts = [
        s.price.amountCents,
        s.deposit.amountCents,
        ...("consultFee" in s ? [s.consultFee.amountCents] : []),
      ];
      for (const a of amounts) {
        expect(Number.isInteger(a)).toBe(true);
        expect(a).toBeGreaterThanOrEqual(0);
      }
      expect(s.deposit.required).toBe(s.deposit.amountCents > 0);
    }
  });

  it("findService / isServiceZip resolve from the sheet", () => {
    expect(findService("implant_consult")?.label).toBe("Dental Implant Consultation");
    expect(findService("nope")).toBeUndefined();
    expect(isServiceZip("97209")).toBe(true);
    expect(isServiceZip("97211")).toBe(false);
  });
});

describe("GET /service-sheet.json", () => {
  it("returns the three headers", async () => {
    const res = await GET();
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=300");
    const body = await res.text();
    const etag = res.headers.get("ETag");
    expect(etag).toBe(`"${await etagFor(body)}"`);
  });

  it("ETag is stable across calls and changes with the body", async () => {
    const a = await etagFor("hello");
    const b = await etagFor("hello");
    expect(a).toBe(b);
    expect(await etagFor("hello")).not.toBe(await etagFor("world"));
  });
});
