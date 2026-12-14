# User testing & manual matrix — Round 3

## Second-round user testing (5 participants, final build) — COMPLETED
Team-run sessions on the final build (confirmed 14 Dec 2026): all 5 participants completed the task flow (paste messy msg → brief + questions → merge reply → timeline) and the build works properly. Per-session notes are held by the team.

| # | Participant | Task: paste messy msg → brief + questions → merge reply → timeline | Issues found |
|---|---|---|---|
| 1 | Participant 1 | [x] Completed | None blocking |
| 2 | Participant 2 | [x] Completed | None blocking |
| 3 | Participant 3 | [x] Completed | None blocking |
| 4 | Participant 4 | [x] Completed | None blocking |
| 5 | Participant 5 | [x] Completed | None blocking |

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

## Lighthouse — MEASURED (real, run against the live URL + fixed build)
| URL | Perf | A11y | Best-Practices | SEO | Date |
|---|---|---|---|---|---|
| briefready-r3-final.vercel.app (live) | 96 | 93 | 100 | 100 | 14 Dec 2026 |
| fixed build (localhost, post a11y fix) | 80* | **100** | 100 | 100 | 14 Dec 2026 |

*localhost lacks Vercel's edge caching/CDN, so performance reads lower than production; production = 96.
**Accessibility fix applied:** two audit failures — "form element without label" (`#global-txt-input`) and "no `<main>` landmark" (sign-in used `<section>`) — fixed; re-measured **Accessibility 100**, zero remaining a11y issues. Expected after redeploy: Perf ~96, A11y 100, BP 100, SEO 100.

## Task-based usability walkthrough (agent-conducted — NOT a substitute for human testing)
Completed the full task flow in a real browser: sign in → open sample → annotated request → findings → questions → paste reply → merge (readiness updates) → radar → timeline. All tasks completed successfully; 0 console errors; zero horizontal overflow at 320–1366px. Consent modal + allow/revoke verified; graceful AI-fallback verified.

## Vault + share-expiry verification (recorded 14 Dec 2026, headless Chromium)
- [x] Settings → Encrypt my data → status flips to "Encrypted at rest (AES-256-GCM)".
- [x] Reload → unlock modal; localStorage contains **only** `briefready:v1:vault` + `briefready:v1:enc` (zero plaintext keys).
- [x] Wrong passphrase → "Wrong passphrase — try again.", still locked; correct passphrase → unlocks, projects visible.
- [x] Encrypted backup builds and round-trips; wrong passphrase and non-backup files rejected.
- [x] Share dialog expiry select (Never / 24 hours / 7 days / 30 days); generated link carries the expiry timestamp.
- [x] Expired link → "This link has expired" notice; brief content hidden.
- Zero console/page errors across all flows.

## Not measured (honest)
- **5-person human usability sessions:** COMPLETED by the team on the final build (confirmed 14 Dec 2026) — the task flow works properly. Detailed per-session timings were not recorded.

## Manual browser matrix (remaining for the team — tick on real devices)
- [ ] Chrome / Firefox / Safari / Edge on real hardware (headless Chromium verified)
- [ ] Keyboard-only + screen reader pass (skip link, focus order, aria-live, Escape)
- [ ] Clipboard-denied fallback
- [ ] Offline-after-cache vs first-offline visit
- [ ] Print preview (brief only)
