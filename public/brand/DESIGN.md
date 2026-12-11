---
name: Alder & Oak Dental Studio
description: Calm editorial light system for a Pearl District dental studio that prints every price.
colors:
  pine: "#20513c"
  deep-pine: "#16382a"
  pale-sage: "#a9cbb4"
  terracotta: "#a3471f"
  studio-ink: "#151a17"
  sage-mist: "#eef2ef"
  raised-white: "#ffffff"
  mist-chip: "#e1e8e3"
  muted-sage: "#4c5a52"
  dark-card: "#131a15"
  cream-on-dark: "#eef2ef"
  hairline-mist: "#d2dbd5"
  placeholder-mist: "#dce3de"
  field-edge: "#6b7a70"
  success-pine: "#2c6e49"
  success-wash: "#e0efe3"
  warning-amber: "#92580a"
  warning-wash: "#f9ecd4"
typography:
  display:
    fontFamily: "Erode, Georgia, Times New Roman, serif"
    fontSize: "clamp(44px, 5.4vw, 88px)"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Erode, Georgia, Times New Roman, serif"
    fontSize: "clamp(32px, 3.6vw, 56px)"
    fontWeight: 500
    lineHeight: 1.06
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Erode, Georgia, Times New Roman, serif"
    fontSize: "23px"
    fontWeight: 500
    lineHeight: 1.2
  body:
    fontFamily: "Satoshi, system-ui, Segoe UI, Arial, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Satoshi, system-ui, Segoe UI, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.1em"
rounded:
  card: "36px"
  media: "24px"
  pill: "999px"
spacing:
  2xs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "64px"
  header-gap: "56px"
  section: "140px"
components:
  button-primary:
    backgroundColor: "{colors.pine}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    padding: "15px 28px"
  button-light:
    backgroundColor: "{colors.raised-white}"
    textColor: "{colors.deep-pine}"
    rounded: "{rounded.pill}"
    padding: "15px 28px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.cream-on-dark}"
    rounded: "{rounded.pill}"
    padding: "15px 28px"
  input-pill:
    backgroundColor: "{colors.raised-white}"
    textColor: "{colors.studio-ink}"
    rounded: "{rounded.pill}"
    padding: "18px 24px"
  chip:
    backgroundColor: "{colors.mist-chip}"
    textColor: "{colors.deep-pine}"
    rounded: "{rounded.pill}"
    padding: "5px 12px"
  card-service:
    backgroundColor: "{colors.raised-white}"
    textColor: "{colors.studio-ink}"
    rounded: "{rounded.card}"
    padding: "26px"
---

# Design System: Alder & Oak Dental Studio

## Overview

**Creative North Star: "The Calm Ledger"**

A quiet editorial surface that behaves like a printed price sheet: sage-mist ground (`#eef2ef`), pure-white flat cards (`#ffffff`), ink serif headlines (`#151a17`), pine reserved strictly for price and action (`#20513c`), and warm terracotta (`#a3471f`) for crisp editorial accents. Nothing shouts; the numbers do the talking. Density is airy: one idea per band, 1px hairline dividers instead of heavy boxes, and a single dark card (`#131a15`) per page as a change of temperature.

**Key Characteristics:**
- Editorial light: sage-mist ground (`#eef2ef`), pure-white flat cards (`#ffffff`), hairline dividers (`#d2dbd5`), zero drop shadows.
- Price-first hierarchy: Studio Pine (`#20513c`) marks price, links, and primary booking actions.
- High-contrast warm accent: Terracotta (`#a3471f`, 5.2:1 on ground) accents rules, small-caps highlights, and the wordmark ampersand.
- Serif voice, sans body: ITF Erode headlines at tight tracking paired with ITF Satoshi prose at 17px/1.6.
- Brand mark: Geometric capital **A** with a single upward-arc crossbar stacked over lowercase `alder & oak` (`public/brand/alder-oak-{logo,mark,wordmark}-{brand,black,white}.svg`).

## Colors

Sage-mist neutrals carry the page; Studio Pine carries price and action; Terracotta adds warm editorial punctuation; Pale Sage decorates without speaking.

### Primary
- **Studio Pine (`#20513c`)**: Book CTAs, submit pill, price figures, links, focused states, and primary logo lockups on light grounds. White text on it passes 4.5:1.

### Secondary
- **Deep Pine (`#16382a`)**: Large bands, dark-brand panels, and hover states.
- **Terracotta (`#a3471f`)**: Warm editorial accent for hairline rules, small-caps kickers, and the ampersand. Passes 5.2:1 on `#eef2ef` ground; never used as text on pine.
- **Pale Sage (`#a9cbb4`)**: Decorative dots, ribs, chips, and subtle accents. Never body text on light ground.

### Neutral
- **Sage Mist (`#eef2ef`)**: Page ground (`color.ground.alabaster`) and cream text on dark surfaces.
- **Raised White (`#ffffff`)**: Clinician, service, and quote cards; flat, zero shadow.
- **Mist Chip (`#e1e8e3`)**: Meta chips and single-site badges.
- **Studio Ink (`#151a17`)**: Headlines, body text, and dark logo lockups.
- **Muted Sage (`#4c5a52`)**: Secondary prose, ledes, and deposit lines (4.5:1 on ground, white, and chip).
- **Dark Card (`#131a15`)**: The single 36px dark change-of-temperature band (FAQ / footer).
- **Hairline Mist (`#d2dbd5`)**: 1px structural dividers and card borders.
- **Field Edge (`#6b7a70`)**: Form input borders (3:1 non-text contrast).

### Status
- **Success Pine (`#2c6e49`)** on **Success Wash (`#e0efe3`)**: Inline `role="status"` confirmations.
- **Warning Amber (`#92580a`)** on **Warning Wash (`#f9ecd4`)**: Declined visit/ZIP messages.

## Typography

- **Display / Headline / Title**: `Erode` (500/600, Georgia fallback). Confident editorial serif that reads like a practice nameplate.
- **Body / Label**: `Satoshi` (400/500/700, system-ui fallback). Plain-spoken grotesk that reads like a receptionist explaining the bill clearly.
- **Scale**: Display `clamp(44px, 5.4vw, 88px)` at `1.02` / `-0.015em`; Headline `clamp(32px, 3.6vw, 56px)` at `1.06`; Title `23px` at `1.2`; Body `17px` at `1.6`; Label `14px` uppercase/tracked at `0.1em`.

## Layout

- Airy vertical rhythm: `140px` desktop section padding (`space.section`), `56px` section header-to-content gap (`space.header-gap`).
- One idea per band; hairline dividers separate ledger rows instead of nested cards.

## Elevation & Depth

- Strictly flat tonal layering: `Sage Mist (#eef2ef)` ground -> `Raised White (#ffffff)` cards -> `Dark Card (#131a15)` focal band. Zero drop shadows.

## Shapes

- Cards: `36px` radius (`rounded.card`)
- Media frames: `24px` radius (`rounded.media`)
- Buttons, inputs, chips: `999px` pill (`rounded.pill`)

## Components

- **Primary Button**: `#20513c` fill, `#ffffff` text, `999px` pill, `15px 28px` padding.
- **Light Button**: `#ffffff` fill, `#16382a` text, `999px` pill, `15px 28px` padding.
- **Service / Ledger Card**: `#ffffff` fill, `#151a17` ink, `36px` radius, `26px` padding, 1px `#d2dbd5` hairline border.
- **Logo System**: Stacked arched-A mark + lowercase `alder & oak` (`alder-oak-logo-*.svg`), standalone arched-A mark (`alder-oak-mark-*.svg`), and standalone wordmark (`alder-oak-wordmark-*.svg`) in `#20513c`, `#151a17`, and `#ffffff`.

## Do's and Don'ts

- **Do** keep pine (`#20513c`) focused on prices, links, booking actions, and primary brand marks.
- **Do** use pure white (`#ffffff`) cards on the `#eef2ef` sage-mist ground with 1px `#d2dbd5` hairlines.
- **Don't** add drop shadows, gradients inside the logo, or pale sage (`#a9cbb4`) as body text on light backgrounds.
- **Don't** pair terracotta (`#a3471f`) text directly on pine (`#20513c`).
