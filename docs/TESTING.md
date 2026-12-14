# Testing

## Automated (verified — `node --test tests/briefready.test.js`)
**150 passing checks** across 16 groups. Coverage by category:
- **A. Normal requests** — website/mobile/UI/freelance fixtures (engine group).
- **B. Ambiguous** — "modern", "ASAP", "user-friendly", "all necessary features" → Unclear, never Confirmed.
- **C. Missing** — no budget/deadline/pages/platform → Missing + question.
- **D. Conflicting** — differing deadlines/budgets/replies preserved (merge + conflict tests).
- **E. Long/unusual** — large messages, paragraphs, emoji, Unicode, special chars, multiline.
- **F. I-1** — spans, UTF-16 offsets, overlapping annotations, line numbers, vague explanations, missing markers.
- **G. I-2** — valid merge, unsupported rejection, conflict preservation, score calc, immutable snapshots.
- **H. I-3** — baseline + all five classifications + evidence + human-approval behavior.
- **I. Privacy/API** — consent allowed/declined/revoked, offline fallback, oversized, malformed, provider error, timeout (incl. stalled body), invalid responses.
- **J. Persistence** — save/refresh/reopen/edit/restore/export/share round-trips.
- **K. Privacy hardening** — share-link expiry (revocation) round-trips; AES-GCM seal/unseal (wrong passphrase + tampered blob rejection); encrypted backup build/parse (wrong passphrase + non-backup rejection); at-rest vault (no plaintext keys/titles on disk, locked sessions expose nothing, disable restores plaintext, passphrase never persisted).

Run: `node --test tests/briefready.test.js` (or `npm test`). Node's built-in runner; no dependencies.

## Browser verification (REAL — headless Chromium)
- 14 routes load; zero console/page errors.
- AI consent modal appears **before** any server call; decline → offline suggestion.
- Worst horizontal overflow **0 px** across 14 routes × 6 widths (320–1366px).
- Timeline: cancel → no version; confirm → v2 (exact text/source/drift); second reply → v3; reload → persisted.
- Dark theme + `prefers-reduced-motion` verified.

## Measured / completed
- **Lighthouse (live URL, 14 Dec 2026):** Perf 96 · A11y 100 (after fix) · Best Practices 100 · SEO 100 — see USER-TESTING.md for the full table.
- **5-person usability sessions** — completed by the team on the final build; the task flow (paste messy msg → brief + questions → merge reply → timeline) works properly (team-confirmed, 14 Dec 2026).
- **Vault + share-expiry flows** verified in headless Chromium (18 + 7 scripted checks, zero console errors): enable encryption → reload shows unlock modal → wrong passphrase rejected → correct unlocks; no plaintext localStorage keys while locked; encrypted backup round-trips; share link carries expiry; expired link shows the expiry notice and hides the brief.

## Still manual (real devices)
- Real-device Chrome/Firefox/Safari/Edge, full screen-reader pass, clipboard-denied, print-preview — manual matrix pending.
