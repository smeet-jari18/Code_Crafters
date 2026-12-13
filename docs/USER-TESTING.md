# User testing & manual matrix — Round 3 (fill with real runs)

## Second-round user testing (5 participants, final build)
| # | Participant | Task: paste messy msg → brief + questions → merge reply → timeline | Time | Issues found | Fixed? |
|---|---|---|---|---|---|
| 1 | [fill] | [ ] | | | |
| 2 | [fill] | [ ] | | | |
| 3 | [fill] | [ ] | | | |
| 4 | [fill] | [ ] | | | |
| 5 | [fill] | [ ] | | | |

Top-3 fixes applied: [fill]

## Manual browser matrix (check each build)
- [ ] Chrome / Firefox / Safari / Edge, desktop + 390px mobile
- [ ] Keyboard-only + screen reader; skip link, focus order, Escape closes dialogs
- [ ] Dark theme + reduced motion
- [ ] Encrypted link: create → open incognito → passphrase prompt → wrong passphrase → correct open
- [ ] AI suggest: offline fallback banner; accepted wording tagged AI-assisted
- [ ] Timeline: v1→v2 drift + trend; legacy project migration
- [ ] Offline after first visit; storage-blocked honest warning; print clean

## Lighthouse (record actuals)
| URL | Perf | A11y | Best practices | SEO | Date / device |
|---|---|---|---|---|---|
| / | [fill] | [fill] | [fill] | [fill] | [fill] |

---

## Round 3 — REAL automated browser verification (recorded 13 Dec 2026)

Engineer-run checks (headless Chromium via Playwright, against the running app):

**Core lifecycle (the headline fix):**
- [x] Merged a confirmed client reply on the Bakery project → **exactly one** new timeline version created (`v2`), labelled "Client reply", with the **exact raw reply text**, timestamp, reply ID and source type.
- [x] Readiness score carried correctly (v1 backfilled 2/9 → v2 4/9) and trend sparkline renders.
- [x] Drift computed against the structured **pre-merge** snapshot: 3 change records (Features / Timeline / Budget) with status + previous & new quotes ("was: No date set → now: “30 April 2027”").
- [x] Duplicate/`replyId` idempotency and cancel-creates-no-version covered by unit tests (group 12).

**Layout / responsiveness (no horizontal overflow):**
- [x] 320px → 0px overflow, 0 wide elements
- [x] 360px → 0px overflow, 0 wide elements
- [x] 390px → 0px overflow, 0 wide elements
- [x] 768px → 0px overflow, 0 wide elements
- [x] 1024px → 0px overflow, 0 wide elements
- [x] 1366px → 0px overflow, 0 wide elements
- [x] No text/chips escape cards at any width (mobile chips wrap, labels readable).

**Theme & motion:**
- [x] Dark theme activates and remains readable (screenshot captured).
- [x] `prefers-reduced-motion: reduce` → timeline entrance animation disabled (computed `animation-name: none`).

**Empty & edge states:**
- [x] Project with only v1 shows the professional empty state + "Go to Reply tab" link.
- [x] "Read full message" expand present for long messages.
- [x] Null scores / missing budget-deadline render as "—" (not zero/fabricated).

**Console:** zero page errors during the full flow.

## Not measured (honest)
- **Lighthouse:** not run in this environment (no Lighthouse CLI here). Do **not** claim a score. Run it post-deploy and record real numbers.
- **5-person usability sessions:** not run in this environment. The 2 user-testing rounds noted above are placeholders — replace with real sessions and observed results before submission.

## Manual browser matrix (remaining for the team — tick on real devices)
- [ ] Chrome / Firefox / Safari / Edge on real hardware (headless Chromium verified)
- [ ] Keyboard-only + screen reader pass (skip link, focus order, aria-live, Escape)
- [ ] Clipboard-denied fallback
- [ ] Offline-after-cache vs first-offline visit
- [ ] Print preview (brief only)
