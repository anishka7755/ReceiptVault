# Launch readiness

The product may be launched. Build it to that standard now; never show "portfolio" or "demo project" wording to users. Development and testing still use synthetic data only.

## Built into normal chunks
Private proof images; user isolation; rate limits; secure cookies; delete-my-data; CSV export; responsive and accessible UI; honest copy (no fake testimonials, counts, partners, "verified" or "bank-grade").

## Gate: do NOT invite real users until every item is done
One exception: recruiters opening the portfolio link, with made-up data (01_SPEC_CHANGES L3).
Run these only when the owner says "start launch". Each becomes a chunk (L1...) added to PHASES.md.
| ID | Item | Why |
|---|---|---|
| L1 | Paid AI tier | Gemini unpaid terms (checked 29 Nov 2026): Google may use content to improve products, human reviewers may read it, and it says not to submit personal or sensitive information. Paid services are required to offer apps to users in the EEA, UK and Switzerland. Check the Groq terms too, or disable the fallback |
| L2 | Hosting plans | Vercel Hobby is for non-commercial personal use; commercial use needs a paid plan. Re-check Render, Neon, Cloudinary and browser speech terms and limits; free web services sleep |
| L3 | Privacy policy, terms, consent | Say what is stored, who processes receipts and voice, retention and deletion; get legal review (India DPDP Act and any other market). Add footer links with the owner's design approval |
| L4 | Account safety | Email verification, password reset, login lockout, session list (needs an email service) |
| L5 | Operations | Backups and a restore test, error monitoring, uptime check, abuse and cost limits, support contact, custom domain, name and trademark check, security review |

## Not advice
This list is engineering guidance, not legal advice. Terms change; re-check them at launch time.
