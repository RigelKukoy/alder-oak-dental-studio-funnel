// Single typed source for the printed price list and the service area. The book form, /service-sheet.json
// and POST /api/intake all read this; brands/alder-oak-dental-studio/copy.md ("services" + "book") is the
// copy it was transcribed from. Money is integer cents.
// Enforced by: lib/serviceSheet.test.ts (frozen sheet, key/zip allowlists, deposit per key) and
// lib/intake.test.ts (visit and ZIP allowlists, deposit per key).

export interface Money {
  display: string;
  amountCents: number;
}

export interface Price extends Money {
  kind: "fixed" | "starting_at";
}

export interface Deposit extends Money {
  required: boolean;
}

export interface Service {
  key: string;
  label: string;
  formValue: string;
  segment: string;
  price: Price;
  consultFee?: Money;
  deposit: Deposit;
  tags: readonly string[];
  cta: string;
}

export interface Brand {
  name: string;
  city: string;
  timezone: string;
  phone: string;
  license: string;
  demoNotice: string;
}

export interface Hours {
  mon_fri: string;
  sat: string;
  sun: string;
}

export interface Policies {
  maxReschedules: number;
  depositRefundCutoffHours: number;
  referralCreditCents: number;
}

export interface ServiceSheet {
  schema: "service-sheet/1";
  brand: Brand;
  hours: Hours;
  serviceAreaZips: readonly string[];
  services: readonly Service[];
  not_offered: readonly string[];
  policies: Policies;
}

export const SERVICE_SHEET = {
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
} as const satisfies ServiceSheet;

export const SERVICES = SERVICE_SHEET.services;

export type ServiceKey = (typeof SERVICES)[number]["key"];

export const SERVICE_KEYS = SERVICES.map((s) => s.key);

export const SERVICE_ZIPS = SERVICE_SHEET.serviceAreaZips;

export function findService(key: unknown) {
  return SERVICES.find((s) => s.key === key);
}

export function isServiceZip(zip: unknown): boolean {
  return typeof zip === "string" && (SERVICE_ZIPS as readonly string[]).includes(zip);
}
