# Project 3 — Alder & Oak Dental Studio · n8n Workflow Exports

Sanitized n8n workflow exports: `credentials` stripped, owner metadata (`shared` / `project` / `homeProject` / `meta` / `parentFolder`) removed, booking-secret literal redacted, zero secrets/tokens/owner PII.

Export snapshot: 2026-12-08 · 17 workflows (WF3 and WF4 re-exported from live 2026-12-11 after the SubQ Snap scoring change) · source = live instance `http://127.0.0.1:5678` (public API `GET /api/v1/workflows/{id}`). Every workflow carries `settings.saveDataSuccessExecution = "none"` (D8: success execution data is not persisted).

## Workflows (17 total)

### Main Workflows (WF1–WF6)
| File | Workflow | Purpose |
|---|---|---|
| `wf1-dental-patient-reactivation.sanitized.json` | `Dental-Patient-Reactivation` | CSV hygiene filter, bilingual copy, deterministic price validator, C§6.2 write-ahead ledger, paced GHL upsert + `send:reactivation`, ROI digest |
| `wf2-dental-unsubscribe-handler.sanitized.json` | `Dental-Unsubscribe-Handler` | `POST /webhook/dental-unsubscribe` → ledger `opted_out` + GHL DND (non-enumerating `200`) |
| `wf3-dental-intake-and-risk-scorer.sanitized.json` | `Dental-Intake-And-Risk-Scorer` | `POST /webhook/dental-intake` → idempotency dedupe, service-sheet validation, SubQ Snap 1.3 no-show risk score (6-question weighted rubric, PHI-free booking facts; falls back to the C§5.2 formula on error/timeout), GHL upsert + signed `/pay` link |
| `wf4-dental-noshow-and-plan-state-machine.sanitized.json` | `Dental-NoShow-And-Plan-State-Machine` | 15-min poll reconciliation (calendars + inbound replies via `AOD-Apply-GHL-Event`), no-show rescue, chaser |
| `wf5-dental-review-and-referral-router.sanitized.json` | `Dental-Review-And-Referral-Router` | `POST /webhook/dental-portal-event` → dedupe + branch `paid` / `dispute` / `review` + `$75` referral credit |
| `wf6-dental-ghl-event-receiver.sanitized.json` | `Dental-GHL-Event-Receiver` | `POST /webhook/dental-ghl-event` → GHL Premium Webhook fast path (`appointment_booked`, `customer_replied`) |

### Shared Sub-Workflows (10)
| File | Sub-Workflow | Purpose |
|---|---|---|
| `sub-aod-service-sheet.sanitized.json` | `AOD-ServiceSheet` | Fetches and validates `service-sheet/1` from `SITE_BASE_URL` |
| `sub-aod-ledger-write.sanitized.json` | `AOD-Ledger-Write` | Enforces C§6.2 state transitions on `dental_revenue_ledger` |
| `sub-aod-sign-paylink.sanitized.json` | `AOD-Sign-PayLink` | HMAC-SHA256 signed `/pay` and `/plan` link generator (A1). Node `DeriveLinkKey` ships with the booking-secret literal replaced by `__REDACTED_BOOKING_SECRET__` |
| `sub-aod-ghl-upsert.sanitized.json` | `AOD-GHL-Upsert` | Paced GHL API v2 contact + opportunity upsert + additive tags |
| `sub-aod-apply-ghl-event.sanitized.json` | `AOD-Apply-GHL-Event` | Shared idempotent state transition handler for WF4 + WF6 |
| `sub-aod-send-guarded.sanitized.json` | `AOD-Send-Guarded` | Only send path: I2 contract validation, opt-out gate, ledger write-ahead (`insert_if_absent` → `matched` → `sent`), GHL fields + `send:` tag, failure alert |
| `sub-aod-alert.sanitized.json` | `AOD-Alert` | PII-free alert sink: validates `kind` / `lid`, posts one fixed-template message to `#aod-alerts` via the P3-only `AOD Slack` credential |
| `sub-aod-wf4-chaser.sanitized.json` | `AOD-WF4-Chaser` | Deposit chaser: refreshes the `/pay` link when under 7 days remain, sends `send:deposit_nudge` only through `AOD-Send-Guarded` |
| `sub-aod-wf4-noshow.sanitized.json` | `AOD-WF4-NoShow` | No-show rescue by reschedule count (`send:noshow_rescue` via `AOD-Send-Guarded`), appointment-scoped escalation sentinel + one alert at the policy cap |
| `sub-aod-wf4-sync.sanitized.json` | `AOD-WF4-Sync` | WF4 tick: 20-minute opt-out backstop scan → `AOD-Apply-GHL-Event`, Won poll, referral credit write + referrer tag, `aod_alert_gate` dedupe |

### Global Error Handler (1)
| File | Workflow | Purpose |
|---|---|---|
| `wf-aod-error-alert.sanitized.json` | `AOD-Error-Alert` | Error Trigger sink wired as `settings.errorWorkflow` on every Project 3 workflow; captures workflow name, execution id and normalised failing-node code (never `error.message` / `error.stack`), calls `AOD-Alert` with `kind=workflow_error` |

## Data Tables

| Table | ID | Kind |
|---|---|---|
| `dental_revenue_ledger` | `qu2P9Qc2XLR4jdru` | Contract object (C§6.1) — state machine source of truth |
| `aod_tick_lock` | `RlmnIBGRPNcYV1No` | Internal state — WF4 tick mutual exclusion (`lock_key`, `exec_id`, `at`) |
| `aod_alert_gate` | `us3q4A32UZWNQQg9` | Internal state — WF4-Sync alert dedupe (`gate_key`, `exec_id`, `at`, `payload`) |

The two `aod_*` tables back internal concurrency/dedupe only; they are not contract surface. The exports reference them by ID, so a target instance needs matching tables before those stages run.

## Re-import Checklist
1. Create n8n credentials: `AOD Booking Secret` (`httpHeaderAuth` for `X-Booking-Secret`) and `GHL PIT Auth` (`httpHeaderAuth` for `Authorization: Bearer <PIT>`), then attach them — exports carry no credential bindings.
2. Restore the booking-secret literal in `AOD-Sign-PayLink` → `DeriveLinkKey` (replace `__REDACTED_BOOKING_SECRET__`) with the target instance's secret.
3. Create Data Tables `dental_revenue_ledger` (C§6.1), `aod_tick_lock`, and `aod_alert_gate`; re-check the table IDs referenced in WF4 / `AOD-WF4-Sync` nodes.
4. Import the `sub-aod-*.sanitized.json` sub-workflows first, then `wf*-*.sanitized.json`, and attach credentials.
5. Set `settings.errorWorkflow` to the imported `AOD-Error-Alert` workflow ID, and keep `saveDataSuccessExecution = "none"`.
