# Motion

People open these pages many times a day, so motion is short and has a reason. No animation library. Values live in client/src/styles/motion.css and motion-home.css. The timings in docs/design/ are history.

## App pages
| What | Class | Timing |
|---|---|---|
| Sections rise and fade (8px), once when a page opens | rv-rise, rv-stagger-1..4 | 320ms; delays 0, 40, 90, 130ms |
| Budget bars grow | rv-bar, rv-vbar | 700ms |
| Chat message slides in | rv-msg | 260ms |
| Waiting dots, only while a request is pending | rv-dot-1..3 | 1.2s loop |
| Dialog on phones rises as a sheet | rv-dialog | 360ms, drawer curve |
| Dialog from 640px | rv-dialog | 200ms, from 97% |
| Menu opens from its button | rv-pop | 150ms |
| Press on any button | :active | to 97%, 140ms |
Curves: --ease-out cubic-bezier(0.23, 1, 0.32, 1), --ease-drawer cubic-bezier(0.32, 0.72, 0, 1).

## Home page
| What | Class | Timing |
|---|---|---|
| Hero text rises (14px) | rv-rise, rv-stagger-1..3 | 700ms; delays 0, 70, 130ms |
| The bill prints, once | rv-print | 1100ms after 250ms |
| The app answers | rv-recorded | 500ms after 1250ms |
| Feature preview switches | #feature-preview.is-switching | text swaps at 160ms |
| Phone menu slides in from the left | #public-nav-drawer | 280ms |

## Rules
- Entrances play once per page, never on a data refresh or while typing. Nothing animates because of a key press.
- Animate transform, opacity or clip-path only. Never from scale(0). Never ease-in.
- New messages animate once, so their keys must be stable.
- Home rules are scoped to .rv-home. Its rise keyframes are named rv-home-rise-fade, because keyframe names are global.
- Hover styles apply only with a real pointer (hoverOnlyWhenSupported).
- prefers-reduced-motion turns movement off.

## Check (every UI chunk)
tests/motion.spec.js compares the declared animations with the tables above, and expects none with reduced motion.
