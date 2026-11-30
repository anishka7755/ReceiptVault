---
name: "Forest Night"
description: "A calm, high-contrast personal finance design system pairing deep forest greens with crisp white cards and a focused lime action accent."
---

## Overview

**Forest Night** is the design system for **ReceiptVault**, a personal expense tracker built around keeping receipt proof with every transaction. Designed for first-time users managing household and personal spending in Indian rupees (₹), the interface pairs a grounded dark forest navigation rail with an airy, sunlit sage canvas and crisp white cards.

The visual style is **Calm & Tactile Modernism**: generous whitespace, soft 20px card corners, pill-shaped actions, clear plain-English labels, and zero decorative clutter.

## Colors

The palette anchors navigation in deep forest tones (`#0B2314` and `#163A22`) while keeping working surfaces light (`#F3F8EF` page ground, `#FFFFFF` cards).

- **Lime Accent (`#B8F25A`)**: Strict usage rule — use `#B8F25A` **only** on dark surfaces (`#0B2314` or `#163A22`) for active navigation highlights and badges, or as a pill button fill paired with dark forest text (`#0B2314`). Never use lime as text on white or sage backgrounds.
- **Over-Budget (`#D9622B`)**: Used for progress bars, status indicators, and warnings when a category exceeds its monthly limit. For text on light backgrounds, pair with `over-budget-text` (`#A53C02`) and `over-budget-container` (`#FFEDE7`) for accessible contrast.
- **Review Badge (`#FFE7B0`)**: Warm amber pill fill for unverified or missing-receipt counts, paired with deep brown-amber text (`#3C2F07`).

```yaml
colors:
  sidebar: "#0B2314"
  on-sidebar: "#F3F8EF"
  on-sidebar-muted: "#A8D0AF"
  secondary-dark: "#163A22"
  on-secondary-dark: "#F3F8EF"
  primary: "#163A22"
  on-primary: "#FFFFFF"
  primary-container: "#D1FBD7"
  on-primary-container: "#00210D"
  lime-accent: "#B8F25A"
  on-lime-accent: "#0B2314"
  surface: "#F3F8EF"
  on-surface: "#0B2314"
  on-surface-variant: "#424842"
  surface-container-lowest: "#FFFFFF"
  on-card: "#0B2314"
  surface-container: "#EDF2E9"
  surface-container-high: "#DFE4DB"
  outline: "#C3C8C0"
  outline-variant: "#DFE4DB"
  over-budget: "#D9622B"
  on-over-budget: "#0B2314"
  over-budget-text: "#A53C02"
  over-budget-container: "#FFEDE7"
  on-over-budget-container: "#7E2C00"
  review-badge: "#FFE7B0"
  on-review-badge: "#3C2F07"
  success: "#2A4E34"
  on-success: "#FFFFFF"
  success-container: "#D1FBD7"
  on-success-container: "#00210D"
  hero-green: "#1F6B35"
```

## Typography

**Figtree** is used across all UI roles for its friendly geometric clarity, open counters, and crisp numeral alignment. Page titles are set at `34px` on desktop (`28px` on mobile) and body copy at `16px`. All currency figures (`₹`), percentages, and dates use `tabular-nums` so columns align cleanly.

```yaml
typography:
  display-lg:
    fontFamily: "Figtree"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Figtree"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Figtree"
    fontSize: 34px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.4px
  headline-lg-mobile:
    fontFamily: "Figtree"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  title-lg:
    fontFamily: "Figtree"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Figtree"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Figtree"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Figtree"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Figtree"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Figtree"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Figtree"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Desktop uses a **fixed 280px left sidebar** (`#0B2314`) paired with a fluid main workspace (`#F3F8EF`) bounded to `1120px` max content width with generous `32px` page padding. On mobile (`< 1024px`), the sidebar collapses into a compact **top navigation bar** with a horizontal scrollable or toggleable menu so every destination remains one tap away.

Spacing follows an **8px base scale** (`4px` half-step for micro-alignment). Card internal padding is `24px` (`gutter-lg`), and grid gaps between cards are `24px` (`gutter-lg`) on desktop and `16px` (`gutter-md`) on mobile.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy relies on **tonal contrast and clean 1px hairline borders** (`outline-variant: #DFE4DB`) rather than heavy drop shadows. White cards (`#FFFFFF`) sit directly on the soft sage canvas (`#F3F8EF`) with a subtle `1px` border and `20px` corner radius. Interactive rows use gentle surface tint shifts (`#EDF2E9`) on hover.

## Shapes

Cards use generous `20px` rounded corners (`rounded-xl`). Buttons, status badges, and active navigation items use full pill geometry (`rounded-full`). Inputs and inner list rows use `12px` (`rounded-md`) or `16px` (`rounded-lg`) so nested elements step down naturally from their `20px` card container.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and understated. Hover states and active tab highlights respond within `120ms` (`ease-out`) using color and opacity only. Progress bars and drawer transitions use `220ms` (`cubic-bezier(0.2, 0, 0, 1)`). Nothing loops or animates purely for decoration.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Copy is **clear, descriptive, and welcoming for a first-time user**.

- **Tone**: Helpful, plain-spoken, and reassuring — never technical or promotional.
- **Every page**: Has a clear `34px` title, a one-sentence explanation directly beneath it, and visible labels on all fields, metrics, and statuses.
- **Currency & Numbers**: All amounts in Indian rupees using `₹` and Indian numbering format (`₹1,24,500` or `₹2,450`).
- **Action Labels**: Specific verb phrases (`+ Add expense`, `Upload receipt`, `Mark reviewed`).
- **No clutter**: No fake logos, marketing copy, testimonials, or decorative badges.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
