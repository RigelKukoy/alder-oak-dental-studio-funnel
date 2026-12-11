# Alder & Oak Dental Studio — On-Brand GHL Email Templates Guide

All 7 HTML email templates in this folder use the exact website design tokens from `app/theme.css`:
- **Colors:** Pine `#16382a`, Brand Primary `#20513c`, Sage `#a9cbb4`, Alabaster `#eef2ef`, Hairline `#d2dbd5`, Ink `#151a17`, Muted `#4c5a52`, Chip `#e1e8e3`, Success `#2c6e49`/`#e0efe3`, Warning `#92580a`/`#f9ecd4`
- **Typography & Shape:** Display `'Erode', Georgia, 'Times New Roman', serif`, Body `'Satoshi', system-ui, 'Segoe UI', Arial, sans-serif`, Pill CTA `999px`

You can double-click any `.html` file in Windows Explorer to preview it in your browser, or open it in Notepad/VS Code to copy the code.

---

## Part A — 4 Saved Templates (`Marketing → Emails → Templates`)

For each template below:
1. Open the template in GHL (`Marketing → Emails → Templates`).
2. Switch to the **Code Editor** (`</>` / HTML view).
3. Select all, paste the file's HTML, and click **Save**.

| # | GHL Template Name | HTML File |
|---|---|---|
| 1 | `AOD - Deposit Nudge` | `aod-deposit-nudge.html` |
| 2 | `AOD - Reactivation` | `aod-reactivation.html` |
| 3 | `AOD - No-Show Rescue` | `aod-noshow-rescue.html` |
| 4 | `AOD - Treatment Plan Follow-Up` | `aod-treatment-plan.html` |

*(Note: `GHL-WF1: LC Email Dispatcher` automatically uses these 4 templates — no workflow edits needed.)*

---

## Part B — 2 Inline Emails (`Automation → Workflows → GHL-WF4`)

Open **`GHL-WF4: Post-Visit Review & Referral Loop`**, click each `Send Email` action, switch the message body to **HTML / Code view**, paste the HTML, and click **Save Action → Save Workflow**:

| # | Branch in `GHL-WF4` | HTML File |
|---|---|---|
| 5 | `Showed` branch (after Wait 2 hours) | `aod-post-visit-review.html` |
| 6 | `Won` branch (after Wait 2 days) | `aod-referral-invite.html` |

---

## Part C — New "You're Confirmed!" Email (Optional 7th Template)

- **HTML File:** `aod-deposit-confirmed.html`
- **Where:** `Automation → Workflows → Create Workflow`
  1. **Trigger:** `Pipeline Stage Changed` → `Patient Revenue Pipeline` → stage `Confirmed`
  2. **If/Else Guard:** `Tags` `does not include` `opted_out`
  3. **Action:** `Send Email`
     - **From Name:** `Alder & Oak Dental Studio`
     - **From Email:** `care@alderandoakdental.com`
     - **Subject:** `You're confirmed — Alder & Oak Dental Studio`
     - **Body:** Switch to HTML / Code view and paste `aod-deposit-confirmed.html`
  4. **Settings:** `Allow re-entry` **OFF**, `Stop on response` **ON** → **Publish**
