# GoHighLevel Pre-Trial-Expiry Export Checklist (Alder & Oak Dental Studio)

**Location:** Alder & Oak Dental Studio (`sBOsNPFLtW9D7yanTgLg`)  
**Trial Started:** 2026-12-05 | **Estimated Expiry:** ~2027-01-04  
**Rule:** Complete and verify every item below **before** cancelling or letting the 30-day GHL trial expire. A cancelled sub-account takes its snapshot and logs with it.

---

## 1. Export GHL Snapshot (`Alder & Oak Dental v1`)
- [ ] Switch to **Agency View** → **Account Snapshots**.
- [ ] Click **Create New Snapshot** → select sub-account **Alder & Oak Dental Studio** (`sBOsNPFLtW9D7yanTgLg`).
- [ ] Name it **`Alder & Oak Dental v1`**.
- [ ] Confirm the snapshot includes:
  - 7-stage `Patient Revenue Pipeline` (`aQcqvAVX81F6DrhxCrJ7`)
  - 4 GHL Native Calendars (Hygiene, New Patient, Consult, Emergency)
  - 25 Contact Custom Fields + 26 Closed-Vocabulary Tags
  - 5 Workflows (`GHL-WF1`–`GHL-WF5`)
  - 4 LC Email Templates (`AOD - Reactivation`, `AOD - Deposit Nudge`, `AOD - No-Show Rescue`, `AOD - Treatment Plan Follow-Up`)
- [ ] Generate a **Snapshot Share Link** (or download/archive the link in your local portfolio folder outside GHL).

## 2. Export Contacts CSV
- [ ] Open **Contacts** → **Smart Lists** → **All** inside Location `sBOsNPFLtW9D7yanTgLg`.
- [ ] Select all synthetic test contacts → click **Export Contacts** (include all custom fields, tags, and notes).
- [ ] Save the CSV locally to `project3-alder-oak/exports/ghl-contacts-export.csv` (keep out of public git if any real test emails exist; synthetic `example.com` only for public repos).

## 3. Export `conversations/messages` Delivery Proof
- [ ] Export message delivery logs via GHL API (`GET /conversations/search` + `GET /conversations/{id}/messages` using PIT token) OR capture screenshots of the **Conversations** delivery log showing LC Email delivery status, timestamps, and DND/opt-out events.
- [ ] Save JSON/screenshots locally to `project3-alder-oak/exports/ghl-conversations-export.json` (redact any personal addresses or tokens before committing).

## 4. Final Pre-Cancellation Check
- [ ] Snapshot `Alder & Oak Dental v1` created and share link saved outside GHL.
- [ ] Contacts CSV downloaded and non-empty.
- [ ] Conversations/messages delivery proof saved.
- [ ] All 11 sanitized n8n JSONs verified with **0 secrets** in `project3-alder-oak/exports/` and synced to the site repo (`n8n/`).
- [ ] All real `betterwright` screenshots verified in `docs/screenshots/` and synced to the site repo (`case-study/assets/` and `docs/`).
- [ ] 2-minute Loom recorded using `docs/LOOM-SCRIPT.md`.
