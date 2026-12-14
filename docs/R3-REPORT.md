# BriefReady — Round 3 report (Code Sprinters)

**Live:** https://briefready-r3-final.vercel.app · **Repo:** https://github.com/smeet-jari18/Code_Crafters · **Health:** /api/health

## Problem → solution (recap)
Freelancers receive vague client messages ("build a modern website quickly") that omit scope, deadline, budget, content ownership and the definition of done. BriefReady turns **one pasted message** into an evidenced draft brief: every Confirmed point quotes the client verbatim, vague wording is flagged (never interpreted), and undecided items say "To be confirmed" — with prioritised questions to ask. Local-first and deterministic; the only optional outbound call is the consent-gated AI suggestion proxy.

## The three committed improvements (delivered) — I-1, I-2, I-3
1. **I-1 — Annotated Request View.** The original request is rendered with inline annotations from exact UTF-16 spans: green = Confirmed with the exact source quote; amber wavy = vague wording with a keyboard/hover popover explaining why and the resolving question; red dotted = missing-decision marker. Correct offsets, line numbers, overlap safety, emoji/Unicode/multiline handling. *(js/analyzer.js provenance + js/app.js annotated view)*
2. **I-2 — Two-pass Q&A + Readiness Gauge.** Paste the client's written reply → conservative merge updates Missing→Confirmed **only** with a clear, quoted answer; conflicts preserved side-by-side (never overwritten); readiness shown as **x/9**, animated on real changes and computed from actual requirement states; immutable snapshots preserve history. *(js/analyzer.js merge + readiness; js/app.js merge UI)*
3. **I-3 — Scope Drift Radar.** Mark an agreed brief as the **baseline**, paste a newer message, and the tool classifies changes as **Added / Changed / Conflict / Already agreed / Needs review** — each with the new quote, baseline quote and explanation. The human decides; the baseline is never silently modified. *(js/analyzer.js drift compare + js/app.js radar)*

These three — **I-1, I-2, I-3** — are the committed improvements to assess under "three improvements delivered." See `THREE-IMPROVEMENTS.md`.

## Additional delivered capabilities (not the three named improvements)
Beyond I-1/I-2/I-3, the product ships three further features (value-adding extras, listed in `CHANGELOG.md`):
- **Encrypted share links** (`js/crypto.js`) — AES-256-GCM + PBKDF2, key in the URL fragment only.
- **Consent-gated AI suggestions** (`js/ai.js`, `/api/suggest`) — optional, human-approved, offline fallback.
- **Revision timeline** (`js/storage.js` + Timeline tab) — automatic versions with drift + trend.

## Testing & reliability

*Automated tests (150 unit/endpoint checks) and manual browser verification are reported separately below; neither is conflated with the other.*
- **150/150 automated checks** (`node --test tests/briefready.test.js`) across 16 groups: input, UTF-16 span provenance, 9 dimensions, negation/exclusions, determinism, merge+snapshots, storage, share codec, radar/security/PWA/perf, encrypted links, AI fallback + consent, timeline, the /api/suggest endpoint, and privacy hardening (share-link expiry, seal/unseal, encrypted backups, at-rest vault).
- Perf budget enforced in tests: median < 15 ms, p95 < 40 ms (100 runs), 50k-char input < 150 ms.
- Manual browser matrix + Lighthouse: see docs/USER-TESTING.md (record real numbers there before submission).

## Privacy, security, accessibility, responsible design
- No third-party requests for analysis/storage (self-hosted fonts; CSP `default-src 'self'`, `connect-src 'self'`). The **optional** AI suggestion mode sends a small excerpt (title, requirement values, questions, deliverables — never the full original message) to an external provider via `/api/suggest`, only after explicit user consent and only when a server key is configured. No accounts, analytics or database. Health endpoint is read-only and stores nothing.
- XSS-safe rendering (escaped DOM APIs, payload-tested); encrypted sharing is authenticated (AES-GCM); input capped at 50k with visible counter.
- Human oversight: nothing auto-filled; every upgrade cites the client's written answer; AI suggestions are proposals only, badged and user-approved.
- A11y: keyboard navigation, skip link, aria-live results, ≥4.5:1 contrast, reduced-motion support.

## Known limitations
- Rule engine covers English patterns; unrecognized phrasing → Unclear/Needs review (never guessed).
- Local data is encrypted at rest only when the user turns on the vault (Settings → Local data encryption); with it off, projects sit in plain localStorage. Encrypted passphrase-protected backups are available either way.
- Encrypted links are longer; very large briefs fall back to "Copy as Markdown". Links can be retired by expiry (24h / 7d / 30d — expired links show a notice and never reveal the brief), but a leaked unexpired link is still readable until it expires (no server-side kill switch).
- Offline works after the first successful visit (service-worker cache).

## Roadmap after the event
Multi-user workspaces, per-domain templates + acceptance-criteria library, i18n, encrypted links with rotating passphrases, drift analytics across projects, integrations (email/chat import; Notion/Docs export) — details in README.

## Contributions (Rules 14/15)
Shivansh Gupta (PM) · Smeet Jariwala (Frontend) · Prafull Mayank Singh (Engine) · Prince Rana (QA) · Omkar Solat (DevOps) · Abhay Parihar (Docs & Demo). Per-member statements in the submission forms and README table.
