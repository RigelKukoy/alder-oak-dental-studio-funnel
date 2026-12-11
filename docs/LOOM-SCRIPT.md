# 2-Minute Loom Walkthrough Script — Alder & Oak Dental Studio

**Format:** 4-Part Consultant Walkthrough (Business Problem → What Breaks → Architecture & Fix → Live Proof + Audit-First Close)  
**Target Runtime:** 2:00

---

### 0:00–0:15 — 1. The Business Problem
> *[Screen: Live site `/book` Step 1]*  
> "Hi, I'm [Name] — I fix broken lead management, CRM routing, and follow-up systems. Across dental industry benchmarks, 40 to 50% of diagnosed treatment plans go unscheduled and 10 to 15% of visits end in no-shows — mostly because front-desk staff don't have time to chase every recall and deposit manually."

### 0:15–0:30 — 2. What Breaks in Typical Setups
> *[Screen: Quick cut to GHL Workflows list]*  
> "When clinics bolt GoHighLevel onto a website, the same things break: workflows trigger each other in loops, duplicate form submits pollute the pipeline, missed webhooks leave stages stuck, and opt-outs don't stop every campaign."

### 0:30–0:45 — 3. The Architecture & Fix
> *[Screen: Mermaid diagram in `CASE-STUDY.md`]*  
> "Here's how I built a clean demo for Alder & Oak Dental Studio. Cloudflare Workers handles the fast booking wizard and HMAC-signed deposit links, n8n acts as the decision engine with a write-ahead ledger, and GoHighLevel handles the pipeline, native calendars, and email delivery — with a 15-minute reconciler so a dropped webhook never leaves a patient stuck."

### 0:45–1:40 — 4. Live Proof Walkthrough
- **0:45–1:00 — Live Site (`/book`):**  
  > *[Show `/book` Step 1 → Review & Confirm with Notes box]*  
  > "On the site, a patient picks a service, fills out their details, and adds a note. Every price and deposit rule comes from one shared JSON sheet so the site and automations never disagree."
- **1:00–1:15 — n8n WF3 & `dental_revenue_ledger`:**  
  > *[Cut to n8n WF3 canvas → `dental_revenue_ledger`]*  
  > "WF3 deduplicates on `Idempotency-Key`, scores no-show risk, writes to `dental_revenue_ledger` first, and attaches a structured `[Booking Note]` directly to the GHL contact."
- **1:15–1:40 — GoHighLevel CRM, Loop-Safe Workflows & Email:**  
  > *[Cut to GHL Pipeline → `GHL-WF1` canvas → Synthetic Contact Detail → Email Template]*  
  > "Inside GoHighLevel, high-risk leads land in `Risk-Flagged` with a signed deposit link. `GHL-WF1` swaps `send:*` tags to `sent:*` so it never loops, `GHL-WF3` catches any `STOP` reply and syncs DND back to n8n, and everything stays clean on a synthetic test contact."

### 1:40–2:00 — Audit-First Close
> *[Screen: `CASE-STUDY.md` / repo overview]*  
> "The live demo, sanitized n8n exports, and full case study are linked below. If your team already has a GHL or n8n setup that feels messy — duplicate records, leaky follow-ups, or workflows nobody wants to touch — I can audit it first, map out what to simplify, and clean it up."
