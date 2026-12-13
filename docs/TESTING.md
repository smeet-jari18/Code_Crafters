# Testing

## Automated (verified — `node --test tests/briefready.test.js`)
**139 passing checks** across 15 groups. Coverage by category:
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

Run: `node --test tests/briefready.test.js` (or `npm test`). Node's built-in runner; no dependencies.

## Browser verification (REAL — headless Chromium)
- 14 routes load; zero console/page errors.
- AI consent modal appears **before** any server call; decline → offline suggestion.
- Worst horizontal overflow **0 px** across 14 routes × 6 widths (320–1366px).
- Timeline: cancel → no version; confirm → v2 (exact text/source/drift); second reply → v3; reload → persisted.
- Dark theme + `prefers-reduced-motion` verified.

## Not yet run (honest)
- **Lighthouse** — not measured in this environment (no CLI). Do not claim a score.
- **5-person usability sessions** — pending real sessions; USER-TESTING.md labels these "NOT YET RUN".
- Real-device Chrome/Firefox/Safari/Edge, full screen-reader pass, clipboard-denied, print-preview — manual matrix pending.
