# Case Study: Stopping Patient No-Shows, Broken Follow-Ups, and CRM Drift in a Dental Clinic

**Project:** Alder & Oak Dental Studio — Portfolio Demo (GHL + n8n + Cloudflare Workers)  
**Live Demo:** [alder-oak-dental.rigelworks.workers.dev](https://alder-oak-dental.rigelworks.workers.dev)  
**Scope:** Custom booking wizard, deterministic no-show risk scoring, signed deposit links, loop-safe GoHighLevel workflows, and a 15-minute reconciliation state machine.

> **Demo Note:** Alder & Oak Dental Studio is a fictional Portland dental practice built as a working portfolio system. Every test run and metric below comes from a 200-patient synthetic dataset and live end-to-end tests against real GoHighLevel, n8n, and Cloudflare Workers infrastructure—not a live clinic's patient data.

---

## 1. The Business Problem

Most dental practices do not struggle to get patients in the door once. They lose revenue in the quiet gaps between visits. Across general dentistry benchmarks (ADA Health Policy Institute and practice-management surveys):

- **40%–50% of diagnosed treatment plans go unaccepted or deferred** (average case acceptance sits around 50%–60%, compared to 70%–75% at well-managed clinics) because nobody has time for structured follow-up after the consult.
- **10%–15% of scheduled appointments end in no-shows or short-notice cancellations** (roughly 80% of dentists in ADA HPI surveys cite empty chairs from no-shows/cancellations as their #1 capacity bottleneck), especially among new patients booking more than a week out or patients with prior missed visits.
- **Overdue hygiene recalls and stale web inquiries** go cold while front-desk staff juggle phones, insurance, and walk-ins.
- **Disconnected booking and CRM tools** force staff to copy notes manually, guess which patients already paid or opted out, and clean up duplicate contacts.

If a clinic wants to close those gaps without hiring another full-time coordinator, the booking flow, CRM, and follow-up engine have to stay in sync automatically.

---

## 2. What Breaks in Typical Setups

When clinics or agencies bolt GoHighLevel onto a website and a few automations, the same five failure modes show up almost every time:

1. **Workflow loops inside GHL:** Workflows trigger on `Contact Updated` or re-enter on the same tag, firing duplicate emails to the same patient or fighting each other over pipeline stages.
2. **Pricing drift and AI hallucinations:** Copy-pasted prices in email templates or LLM-generated outreach drift out of sync with the clinic's actual fee schedule.
3. **Duplicate records on form retries:** A patient double-clicks "Confirm" on mobile or retries after a slow network response, creating duplicate contacts, duplicate opportunities, and double-booked follow-ups.
4. **Silent webhook drops:** If a CRM webhook fails or a server restarts, a booked appointment never updates the pipeline stage—and nobody notices until the patient gets a "please book your visit" chaser the next day.
5. **Leaky opt-outs:** A patient replies `STOP` or clicks unsubscribe, but a separate campaign or workflow keeps emailing them because opt-out state isn't enforced in one place.

---

## 3. The Architecture & Fix

I split responsibilities cleanly so each tool only does what it is good at: **Cloudflare Workers** owns the fast patient-facing booking and portal routes, **n8n** owns the decision logic and write-ahead ledger, and **GoHighLevel** owns the CRM pipeline, native calendars, and LC Email delivery.

```mermaid
flowchart LR
  A["Patient on /book<br/>(Astro + Cloudflare Workers)"] -->|"POST /api/intake<br/>X-Booking-Secret + Idempotency-Key"| B["n8n WF3: Intake & Risk Scorer<br/>(SubQ Snap wf3-intake.v2)"]
  A -.->|"GET /service-sheet.json"| S["Single Fee & Deposit<br/>Source of Truth"]
  B -->|"Write-Ahead Ledger"| L[("n8n Data Table<br/>dental_revenue_ledger")]
  B -->|"Upsert + Risk Score +<br/>[Booking Note]"| G["GoHighLevel CRM<br/>Patient Revenue Pipeline"]
  B -->|"High Risk -> Signed /pay Link"| E["GHL-WF1: LC Email Dispatcher<br/>(send:* -> sent:*)"]
  G -->|"Premium Webhook<br/>(Booked / Replied / Opt-Out)"| W6["n8n WF6: GHL Event Receiver"]
  W4["n8n WF4: 15-Min Poller<br/>& State Machine"] -->|"Repairs Missed Events<br/>+ No-Show Rescue / Chasers"| G
  W6 --> L
  W4 --> L
  P["Patient Portal<br/>/pay, /plan, /review, /unsubscribe"] -->|"HMAC-Verified Events"| W5["n8n WF2 & WF5<br/>Unsubscribe & Portal Router"]
  W5 --> L
  W5 --> G
```

### Key Engineering Guardrails

- **Single source of truth for pricing (`/service-sheet.json`):** Both the website and n8n read service fees and deposit rules from the same JSON sheet. Before any reactivation message goes out, WF1 runs a deterministic price validator and drops any row that doesn't match.
- **Deterministic no-show risk scoring + signed `/pay` links:** WF3 scores every intake based on service type, lead time, and history. High-risk bookings move to `Risk-Flagged` with a deposit requirement and an HMAC-SHA256 signed `/pay` link (verified on Cloudflare Workers so tampered or expired links are rejected cleanly). WF3 also writes a structured `[Booking Note — aod_...]` directly to the GHL Contact Note so the front desk has full context in one place.
- **Zero-duplicate intake (`Idempotency-Key`):** Retrying the same booking request returns the original `lead_id` without creating a second ledger row, contact, or opportunity.
- **Push + pull reconciliation (no missed webhooks):** GHL Premium Webhooks notify n8n WF6 immediately when a patient books, replies, or opts out. Every 15 minutes, WF4 polls GHL calendars and conversations through the same `AOD-Apply-GHL-Event` sub-workflow to repair anything a dropped webhook missed.
- **Loop-safe GHL hygiene:** 25 custom fields, 26 closed-vocabulary tags, 4 GHL Native Calendars, and 5 modular workflows (`GHL-WF1`–`GHL-WF5`). `GHL-WF1` swaps `send:*` tags to `sent:*` after dispatch, `GHL-WF2` halts outreach on any customer reply, and `GHL-WF3` enforces an FCC 7-word DND safety net (`stop`, `unsubscribe`, `cancel`, `end`, `quit`, `revoke`, `opt out`) that syncs back to n8n.

### Synthetic Verification Results

To test the system end to end without touching real patient data, I built a 200-patient synthetic CSV containing edge cases (15 opted-out, 15 out-of-area ZIPs, 10 already-booked, 10 repeat no-shows, 10 already-paid, and 140 eligible leads across English and Spanish).

- **Synthetic Pilot-50 Reactivation Run:** Processed 50 eligible synthetic leads in 2m33s—50/50 reconciled in `dental_revenue_ledger`, 50/50 upserted cleanly in GHL with additive tags, 0 price mismatches, and all 60 ineligible edge-case rows filtered out before touching GHL.
- **Full End-to-End Acceptance:** Verified intake scoring, duplicate `Idempotency-Key` suppression, tampered `/pay` link rejection (`422`), opt-out enforcement across both `/unsubscribe` and GHL DND replies, and live prefilled GHL Native Calendar booking.

---

## 4. Live Proof

### Booking Wizard (Live Site)
| Step 1 — Service Selection | Review & Confirm (with Notes) |
| :---: | :---: |
| ![Live Site Book Step 1](assets/site-book-step1.png) | ![Live Site Book Review](assets/site-book-review.png) |

### n8n Orchestration & Ledger
**WF3 — Intake, Risk Scoring & GHL Contact Note (`wf3-intake.v2`):**
![n8n WF3 Canvas](assets/n8n-wf3-canvas.png)

**`dental_revenue_ledger` Data Table (Write-Ahead Source of Truth):**
![n8n Dental Revenue Ledger](assets/n8n-ledger-table.png)

### GoHighLevel CRM, Workflows & Email Template
**7-Stage `Patient Revenue Pipeline`:**
![GHL Pipeline](assets/ghl-pipeline.png)

**Modular Workflows (`GHL-WF1`–`GHL-WF5`) & Loop-Safe Tag Hygiene (`send:*` → `sent:*`):**
| Workflows List | Inside `GHL-WF1` Canvas |
| :---: | :---: |
| ![GHL Workflows List](assets/ghl-workflows-list.png) | ![GHL Workflow Canvas](assets/ghl-workflow-canvas.png) |

**Synthetic Contact Detail (Custom Fields + `[Booking Note]`):**
![GHL Contact Detail](assets/ghl-contact-detail.png)

**GHL Native Calendars & Branded LC Email Template:**
| Native Calendars | LC Email Template Preview |
| :---: | :---: |
| ![GHL Calendars](assets/ghl-calendars.png) | ![GHL Email Template](assets/ghl-email-template.png) |

---

## What I'd Do Differently in a Production Rollout

Building this as a portfolio demo surfaced a few shortcuts I would tighten before handing it to a real clinic:

1. **Dedicated sending domain from day one:** In the trial sandbox, LC Email ran on the shared `mg.msgsndr.biz` sender, which lands in spam. A real clinic needs authenticated SPF/DKIM/DMARC on a dedicated subdomain (e.g., `care.clinicdomain.com`) before sending a single recall email.
2. **Managed n8n host instead of local Docker + ngrok:** Local Docker behind a static ngrok domain works fine for a demo, but production should run on a small dedicated VPS with TLS, automated backups, and uptime monitoring so WF4's 15-minute reconciler never goes dark.
3. **Externalize the HMAC signing key:** To keep the demo self-contained, `AOD-Sign-PayLink` holds the signing key inside the workflow node (redacted in sanitized exports). In production, that key belongs in an environment secret or KMS so key rotation never requires editing a workflow.
4. **HIPAA BAA & real PMS integration:** A real US dental clinic would require a signed BAA across the CRM/hosting stack and a read-only sync from Open Dental or Dentrix instead of a CSV export.

