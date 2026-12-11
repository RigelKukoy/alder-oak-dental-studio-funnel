# Alder & Oak Dental Studio — Booking Funnel, No-Show Risk Scoring & Revenue Automation

> **Live Demo:** [alder-oak-dental.rigelworks.workers.dev](https://alder-oak-dental.rigelworks.workers.dev)
>
> **Case Study:** [case-study/alder-oak-case-study.md](case-study/alder-oak-case-study.md): problem, architecture, guardrails and verification
>
> A dental booking funnel on **Astro + Cloudflare Workers**, wired to **17 n8n workflows** (deterministic no-show risk scoring, HMAC-signed deposit links, a write-ahead revenue ledger, a 15-minute reconciliation state machine) and **GoHighLevel** (CRM pipeline, native calendars, LC Email).

> **Demo note:** Alder & Oak is a fictional Portland practice built as a working portfolio system. All data is a 200-patient synthetic dataset; no real patient data (non-PHI).

---

## Why This Exists (The Business Problem)

Dental practices lose revenue in the gaps between visits:
1. **No-shows and late cancellations** leave empty chairs, worst for new patients booking far out or patients with prior misses.
2. **Unaccepted treatment plans and overdue recalls** go cold because nobody has time for structured follow-up.
3. **Disconnected booking and CRM** creates duplicate contacts, wrong prices in outreach, and opt-outs that one campaign honours and another ignores.

**How this build closes those gaps:**
- **Zero-duplicate intake:** every booking carries a UUIDv4 `Idempotency-Key`; retries return the original `lead_id` with no second contact, opportunity or ledger row.
- **AI risk scoring with a deterministic fallback:** WF3 sends PHI-free booking facts (service, lead time, patient type, prior no-shows, deposit status) to SubQ Snap 1.3, which answers a 6-question weighted rubric; the result becomes a 0–100 no-show score with its top 3 reasons. If Snap errors or times out, the original point formula scores the lead, so no booking is ever dropped. High-risk bookings move to `Risk-Flagged` and get an HMAC-SHA256 signed `/pay` deposit link, verified at the edge.
- **One pricing source:** the site and n8n read fees and deposits from the same `/service-sheet.json`; outreach whose price doesn't match is dropped before send.
- **One send path:** every outbound message goes through `AOD-Send-Guarded` (opt-out gate + write-ahead `pending → matched → sent`), so concurrent runs can't double-send and an opt-out is enforced everywhere.
- **No silent webhook drops:** GHL push events (WF6) are backed by a 15-minute poll-and-reconcile state machine (WF4) that repairs anything missed.

---

## Architecture

```mermaid
flowchart LR
  A["Patient on /book<br/>(Astro + Cloudflare Workers)"] -->|"POST /api/intake<br/>X-Booking-Secret + Idempotency-Key"| B["n8n WF3: Intake & Risk Scorer"]
  A -.->|"GET /service-sheet.json"| S["Fee & Deposit<br/>Source of Truth"]
  B -->|"Write-ahead"| L[("n8n Data Table<br/>dental_revenue_ledger")]
  B -->|"Upsert + risk score"| G["GoHighLevel CRM"]
  G -->|"Booked / Replied / Opt-out"| W6["n8n WF6: GHL Event Receiver"]
  W4["n8n WF4: 15-min State Machine"] -->|"Reconcile, no-show rescue, deposit chasers"| G
  W6 --> L
  W4 --> L
  P["Portal: /pay /plan /review /unsubscribe"] -->|"HMAC-verified events"| W5["n8n WF2 & WF5"]
  W5 --> L
  W5 --> G
```

Full walkthrough with screenshots: [case-study/alder-oak-case-study.md](case-study/alder-oak-case-study.md).

---

## n8n Workflows (sanitized)

All 17 exports are in [`n8n/`](n8n/), with a per-workflow table in [`n8n/README.md`](n8n/README.md). Credentials, owner metadata and the booking-secret literal are stripped.

| Workflow | What it does |
|---|---|
| [WF1 Patient Reactivation](n8n/wf1-dental-patient-reactivation.sanitized.json) | 200-patient CSV → hygiene + price guard → DRY_RUN digest or guarded live send → ROI digest |
| [WF2 Unsubscribe Handler](n8n/wf2-dental-unsubscribe-handler.sanitized.json) | Token + email identity proof → GHL DND + ledger opt-out sweep |
| [WF3 Intake & Risk Scorer](n8n/wf3-dental-intake-and-risk-scorer.sanitized.json) | Idempotent intake → SubQ Snap risk score (formula fallback) → signed `/pay` link → GHL upsert → PII-free alert |
| [WF4 No-Show & Plan State Machine](n8n/wf4-dental-noshow-and-plan-state-machine.sanitized.json) | 15-min tick lock → poll calendars/replies → reconcile → no-show rescue, chasers, sync |
| [WF5 Review & Referral Router](n8n/wf5-dental-review-and-referral-router.sanitized.json) | `paid` / `dispute` / `review` portal events with write-ahead error markers |
| [WF6 GHL Event Receiver](n8n/wf6-dental-ghl-event-receiver.sanitized.json) | GHL Premium Webhook fast path into the shared event applier |
| 10 `sub-aod-*` + `wf-aod-error-alert` | Shared ledger writer, guarded sender, GHL upsert, link signer, alert sink, global error handler |

---

## Stack

Astro 7 · TypeScript · Tailwind 4 · Cloudflare Workers · n8n (self-hosted) · GoHighLevel API v2 · Vitest

## Local Development

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in values
npm run dev
npm test
```

This site was generated inside a private studio monorepo; the `prebuild` / `predev` hooks call its `create-site` CLI, which isn't included here. Run `astro dev` / `astro build` directly when working from this repo alone.
