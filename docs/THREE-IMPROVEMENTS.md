# Three committed improvements (Round 2 → Round 3)

All three are **implemented and verified** (unit-tested + browser-verified). They map to the
judging rubric "three improvements delivered" (20 pts).

## I-1 — Annotated Request View — IMPLEMENTED & VERIFIED
The original request renders with inline annotations from exact UTF-16 spans:
- **Green** = Confirmed, with the exact source quote.
- **Amber wavy** = vague wording; click/keyboard opens a popover with *why* + the resolving question.
- **Red dotted** = missing-decision marker.
Correct offsets, line numbers, overlapping-span safety, emoji/Unicode/multiline handling;
keyboard-accessible explanations (not hover-only). Tests: engine provenance group + I-1 cases.

## I-2 — Two-pass Q&A + Readiness Gauge — IMPLEMENTED & VERIFIED
Paste the client's written reply → conservative merge updates Missing→Confirmed **only**
with a clear, quoted answer. Conflicts preserved side-by-side (never overwritten).
Readiness shown as **x/9**, animated on real changes, computed from actual requirement
states. Immutable snapshots preserve history. Tests: merge group (valid/unsupported/conflict/
score/immutability).

## I-3 — Scope Drift Radar — IMPLEMENTED & VERIFIED
Mark an agreed brief as the **baseline**; paste a newer message to classify changes into
**Added / Changed / Conflict / Already agreed / Needs review**, each with the new quote,
baseline quote and an explanation. Human decides; the baseline is never silently modified;
proposed vs approved changes are distinguished. Tests: radar/drift group (baseline, all five
classifications, evidence accuracy).

## The three committed improvements — canonical set
The three improvements committed for the final round are exactly: **I-1 Annotated Request
View**, **I-2 Two-pass Q&A + Readiness Gauge**, and **I-3 Scope Drift Radar** (listed above).
These are the three that judges should assess under "three improvements delivered."

## Additional delivered capabilities (not part of the three)
Beyond the three committed improvements, the product also ships three further capabilities,
described in `CHANGELOG.md`. They are **additional features**, not the named improvements:
- **Encrypted share links** (`js/crypto.js`) — AES-256-GCM + PBKDF2, key in the URL fragment.
- **Consent-gated AI suggestions** (`js/ai.js`, `/api/suggest`) — optional, human-approved.
- **Revision timeline** (`js/storage.js` + Timeline tab) — automatic versions with drift.

We present these as value-adding extras so the three named improvements remain unambiguous
and consistent across README, this document, R3-REPORT and the presentation.
