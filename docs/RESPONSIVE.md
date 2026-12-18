# Responsive rules (mandatory for everything)

Every page, state, modal, chart, table and message must work at any width from 320px to 1920px, portrait and landscape. A chunk with UI is not done until this passes.

## Layout
- Mobile first. Use the design breakpoints: sm 640, md 768, lg 1024, xl 1280.
- Below 1024px: top bar with Settings, and a bottom tab bar that respects the safe area and steps aside while the keyboard is open. 1024px up: fixed 256px sidebar.
- No horizontal page scroll. Only chip rows may scroll sideways inside their own box.
- Content max width as in the design; centred on large screens.
- Tables become cards below lg. Grids drop to one or two columns.
- Dialogs: a bottom sheet below sm, at most 92% of the height, scroll inside, close button always reachable.
- Use min-h-dvh, safe-area insets, and keep the Add expense input visible when the phone keyboard opens.

## Touch and text
- Touch targets at least 44 by 44px on touch devices. Keep the drawn size and enlarge the hit area (padding or an invisible ::after) under @media (pointer: coarse). The exported markup has smaller buttons, so check this.
- Inputs use 16px text to avoid zoom on iOS.
- Long shop names, large amounts (₹10,00,000) and long emails wrap or truncate with a full value available.
- Zoom to 200% stays usable.

## Media
Images scale within their box; receipts are never cropped in the viewer. Charts resize and keep readable labels; reduce labels on narrow screens.

## Required test (npm run test:responsive, set up in C01)
Playwright visits every route at 320, 375, 768, 1024, 1280 and 1440px and fails if document scrollWidth exceeds the width, if the main action is off screen, or if a visible control has a touch target under 44px at 320 and 375. Add each new route and open state (menu, modal, search chips) to it. Also check manually on one real phone before C12 is done.
