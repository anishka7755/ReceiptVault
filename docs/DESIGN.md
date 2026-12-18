# Design: Forest Night, refined

The refinement below is the current design (owner request, 2026-12-18). The exported HTML in docs/design/ is where it started: use it for structure and copy, and this section where they differ.

## Refinement
| Part | Rule |
|---|---|
| Identity | Forest green (#164430, lightened on the owner's request), calm off-white, white cards. Tokens are in client/tailwind.config.js |
| Lime | Only for the one main action, the current selection on dark, and the mark. Never a large block |
| Type | Source Serif 4 (font-display) for page titles, home headings and the logo. Figtree for everything else, including money |
| Cards | White, thin border, shadow-card. shadow-raised only for the statement, dialogs and the home receipt |
| Ornament | One: the torn receipt edge and perforated line (rv-torn, rv-perforation), only on a receipt or the statement |
| Logo | components/Logo.jsx, and client/public/favicon.svg |
| Navigation | Desktop: 256px sidebar. Below 1024px: top bar with Settings, and a bottom tab bar (Home, Expenses, Add, Review, Analytics) |
| Dashboard | One dark statement (spent, left to spend, with receipt) beside Quick add, then suggestions, budgets, recent entries |
| All expenses | Dates sit beside the title (components/PillSelect.jsx). Search, category and status are always visible |
| Dialogs | components/Modal.jsx for all of them: a sheet from the bottom on phones, centred from 640px |
| Switches | Real switches, not On and Paused pills |
| Icons | client/src/assets/icons.woff2 holds only the icons in use. After adding one, run scripts/subset-icons.py |
| Focus | Visible ring everywhere: green on light, lime inside .on-dark |
Avoid: small labels above headings, gradient text, glass effects, rows of identical icon cards, and coloured bars on one side of a box.

## Source files (HTML only, in priority order)
The design is the HTML. There are no design images, and none should be added.
1. design/screens/<name>.NofM.html: the markup, classes, copy, styles and scripts of each screen. Files are split for size: read all parts of a screen in order; joined they form one HTML page. To see them rendered run `npm run design:preview` (scripts/design-preview.mjs) and open design-preview/<name>.html.
2. design/motion.css and motion-home.css (see MOTION.md).
3. design/tailwind.config.js: exact colour, type, spacing and radius tokens.
4. design/forest_night.md: design system notes. If it differs from the markup, the markup wins. It mentions components/ files that do not exist; ignore that.

Screens: public_home, sign_in_sign_up, dashboard, add_expense, review, all_expenses, budgets_trends, settings.

## How to build
- Tailwind CSS 3.4 with that config, plus @tailwindcss/forms and @tailwindcss/container-queries. Add content paths. No Tailwind CDN.
- Self-host Figtree (@fontsource/figtree 400-700) and icons (material-symbols, outlined). No Google Fonts requests.
- Convert markup to React components, keeping class lists unchanged. Reuse one component for repeated parts (sidebar, top bar, cards, badges, bars).
- Replace the inline demo scripts with React state. Keep their behaviour and timings. Never use innerHTML with user data.
- Sample numbers, names, dates and selected filter values are placeholders (the date filter defaults to all dates). Render live data. Never ship sample data to a real account; new users see empty states.
- Keep the custom CSS from motion.css and motion-home.css.

## Motion
Mandatory and specified in MOTION.md with design/motion.css and motion-home.css.

## Approved differences from the exported design (already applied in screens/)
The export had wording that contradicted how the product works.
| Change | Reason |
|---|---|
| Footer "Personal portfolio project. Use made-up data only." removed | Owner may launch; never say this on the site |
| "Made-up data" and "Demo" labels now "Example" | Same; examples stay labelled |
| "Verified" now "Logged"; "permanent proof" now "saved proof" | Proof is stored, never verified or guaranteed |
| "Missing receipt", "Needs receipt" now "Missing date", "No receipt" | Receipts are optional; no receipt does not mean review |
| Review card: "Attach receipt" now "Choose date" | Matches the reason |
| Sidebar "Missing receipt proof" now "Entries that need you"; "alerts" now "data" | No alerts feature |
| FAQ and call-to-action: removed "no receipt needed" and "under a minute" | No such option; no unmeasured claim |
| Home page only: small "Made with ❤️ by Anishka" (class rv-credit) at the bottom of the footer: right corner from 640px, centred under ReceiptVault below it. The ReceiptVault name does not move | Owner request |
| Button "Try it free" now "Try it" | Owner request |
| Home mobile menu opens as a left side drawer with backdrop, not a panel below the top bar | Owner request |
| Search panel open by default, new placeholder | Searching must be easy |
| Settings: "on Home" now "on Dashboard" | Matches the page name |
Any further difference needs the owner's approval first.

The sign-in state is drawn: it is in sign_in_sign_up (hidden until switched).

## Required but not drawn (build with the same tokens and components)
signed-in home bar (Sign out, Go to dashboard); loading skeletons; empty states for new users; form errors; upload failed; waking server; AI unavailable; offline; session expired; edit expense; manage categories; edit budgets; delete-data confirmation (password and typing DELETE); suggestions paused and stopped list; search chips, no results; attach receipt to an existing expense. Ask the owner to look at each new state in the running app before marking the chunk done.

## Matching check (every UI chunk)
Open the running app and the matching design-preview page side by side in a browser at 1280 and 375 px (Playwright may be used to compare classes, sizes and positions; temporary captures stay in test-results and are never added as design files). List every visible difference in PROGRESS.md, fix them, run the MOTION.md check, then ask the owner to confirm. Follow RESPONSIVE.md.
