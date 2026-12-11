# Handoff: Alder & Oak Brand Identity, Brand Kit & Email Templates

## 1. Local Skills Installed (Studio Workspace Only)
Saved exclusively in `C:\Users\Kukoy\studio\.claude\skills\` (not global):
- `logo-design`
- `brandkit`, `image-to-code`, `imagegen-frontend-web`, `imagegen-frontend-mobile` (from `Leonxlnx/imagegen-skills`)

## 2. Logo System & Brand Kit
- **Selected Logo:** Option `0` from the 12-direction explore run — arched geometric **A** + lowercase `alder & oak`.
- **Master Assets (SVGs + transparent PNGs + Brand Kit):**
  - `sites/alder-oak-dental-studio-home/public/brand/`
  - `brands/alder-oak-dental-studio/brand/`
  - Includes: `alder-oak-logo-{brand,black,white}.{svg,png}`, `alder-oak-mark-{brand,black,white}.{svg,png}`, `alder-oak-wordmark-{brand,black,white}.svg`, `alder-oak-brandkit.png`, `brandkit.html`, `DESIGN.md`.
- **Design System (`DESIGN.md`):** Reconciled with `brands/alder-oak-dental-studio/tokens.json` (`#20513c` Studio Pine, `#16382a` Deep Pine, `#a3471f` Terracotta, `#eef2ef` Sage Mist, `#ffffff` Raised White, `#151a17` Studio Ink, `Erode` + `Satoshi`).

## 3. Redesigned Email Templates (4 Core Templates + Synced `.md`)
Located in `sites/alder-oak-dental-studio-home/public/email-templates/`:
- `aod-deposit-nudge.html` / `.md` — placeholders: `{{contact.first_name}}`, `{{contact.pay_link_expires_at}}`, `{{contact.pay_link_url}}`
- `aod-reactivation.html` / `.md` — placeholders: `{{contact.first_name}}`, `{{contact.landing_url}}`
- `aod-noshow-rescue.html` / `.md` — placeholders: `{{contact.first_name}}`
- `aod-treatment-plan.html` / `.md` — placeholders: `{{contact.first_name}}`, `{{contact.plan_link_url}}`

### Locked Design Rules & Invariants
- **Placeholders:** Never rename, remove, or alter any `{{...}}` placeholder.
- **No hyphens/dashes** in visible copy, titles, or hours (`Mon to Fri, 8 AM to 5:30 PM | Sat, 9 AM to 1 PM`).
- **Outer background:** Sage Mist (`#eef2ef`).
- **Hero + Body:** Full-canvas portrait background (`brand/email-hero-v5.webp`) on the 600px container, centered white PNG logo (`brand/alder-oak-logo-white.png`) + `PEARL DISTRICT, PORTLAND` (`Modern, unhurried dental care` removed), floating white rounded body card (`#ffffff`, `border-radius: 20px`), Terracotta (`#a3471f`) pill CTA button.
- **Footer (Option 02 + Option 04):** Detached floating `20px` rounded card (`16px` Sage Mist gap, `1px solid #d2dbd5` border). Left panel (`#20513c`): **Alder & Oak Dental Studio** (`21px` Erode semibold), `Call (503) 555 0194`, hours + address (no "Need to talk to someone?"). Right panel (`#ffffff`): standalone pine **A** mark (`brand/alder-oak-mark-brand.png`).
- **Mobile & Dark Mode:** Responsive `@media (max-width:620px)` with `width="100%"` + `table-layout:fixed`, plus `color-scheme: light only` + `@media (prefers-color-scheme: dark)` + `[data-ogsc]`/`[data-ogsb]` light-mode locks.
- **Self-contained assets in `public/email-templates/brand/`:** ONLY `alder-oak-logo-white.png`, `alder-oak-mark-brand.png`, and `email-hero-v5.webp`.

## 4. Next-Session Items (Optional / Pending)
1. **Production GHL URLs:** Swap relative `brand/...` paths to hosted absolute HTTPS URLs before pasting into GoHighLevel.
2. **Remaining 3 Templates:** Apply the same design system to `aod-deposit-confirmed`, `aod-post-visit-review`, and `aod-referral-invite` if desired.
3. **Real-Device Email QA:** Test in Gmail iOS/Android dark mode (Gmail mobile can still force-invert some solid backgrounds even with `color-scheme: light only`).
