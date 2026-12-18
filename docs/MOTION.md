# Motion (part of the design: mandatory)

Motion comes from design/motion.css, design/motion-home.css and the scripts at the end of each screen. A UI chunk is not done if its motion is missing, retimed or replaced. No animation library and no extra effects.

## App pages
| What | Class | Timing |
|---|---|---|
| Sections rise and fade (14px) | rv-rise, rv-stagger-1..4 | 700ms ease-out; delays 0, 150, 300, 450ms |
| Budget and horizontal bars grow | rv-bar | 1600ms cubic-bezier(.2,0,0,1) |
| Vertical bars grow | rv-vbar | 1600ms, same curve |
| Chat message slides in | rv-msg | 350ms ease-out |
| Reading dots | rv-dot-1..3 | 1.2s loop, 200ms apart; only while a request is pending |
| Mobile drawer opens (below 1024px) | #app-sidebar | 200ms; closes immediately, as designed |
| Hover and state changes | transition classes | as in the markup |

## Home page (different timings)
| What | Class | Timing |
|---|---|---|
| Hero rises (18px) | rv-rise, rv-stagger-1..3 | 1050ms; delays 0, 180, 360ms |
| Two cards float (10px) | rv-float-1, rv-float-2 | 4.8s, and 5.6s after 0.8s; loop |
| Feature preview switches | #feature-preview.is-switching | text swaps at 220ms; 340ms fade and move |
| Mobile menu slides in from the left (below 768px) | #public-nav-drawer | 200ms; closes immediately |
| Smooth anchor scrolling | html | native |
| Section reveal | rv-reveal | The export adds is-visible on scroll but defines no starting offset, so nothing visibly moves. Keep as exported unless the owner approves an offset |

## React notes
- Load the home stylesheet scoped so its timings never leak into app pages. Its rise keyframes are named rv-home-rise-fade in code, because keyframe names are global.
- Play entrance motion once when a page opens, not on every data refresh or keystroke (search results must not re-animate while typing).
- New messages animate once; keys must be stable so old ones do not replay.
- Charts drawn with chart.js use the same 1600ms and must respect reduced motion.
- prefers-reduced-motion: reduce turns all of it off (rules are in the CSS).

## Check (every UI chunk)
Playwright test with reducedMotion "no-preference": document.getAnimations() includes the expected animation names with the durations above; with "reduce" it includes none. Then record a short video and ask the owner to watch it before marking done.
