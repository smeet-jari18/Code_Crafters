# Changelog

## v1.3.1 — Privacy hardening (14 Dec 2026)
- **At-rest vault encryption (Settings → Local data encryption):** projects sealed with AES-256-GCM (PBKDF2-SHA256, 250k iterations) — localStorage holds only a sealed blob (no plaintext keys/titles/request text on disk). Passphrase never persisted; reload shows an unlock modal; wrong passphrase reveals nothing; turning it off restores plaintext explicitly.
- **Share-link expiry / revocation (Share dialog):** every link can expire in 24h / 7d / 30d (or never). An expired link shows "This link has expired" and never reveals the brief; on encrypted links the expiry sits inside the authenticated ciphertext (tamper-proof).
- **Encrypted backups (Settings):** download all projects as a passphrase-protected file; restore round-trips and rejects wrong passphrases / non-backup files.
- **Tests: 150 passing** (16 groups) — new group 16 covers expiry round-trips, seal/unseal (wrong passphrase + tampered blob), backup parse, and vault behaviour (no plaintext on disk, locked sessions, disable restores plaintext, passphrase never persisted). All new flows also verified in headless Chromium (18 + 7 scripted checks, zero console errors). Service-worker cache **v12**.

## v1.3.0 — Round 3 final (timeline correctness + polish, 13 Dec 2026)
- **Timeline lifecycle (P0):** every confirmed client reply now automatically becomes the next revision (v1 = original request). Versions store the exact raw reply, source type, reply ID, timestamp, score/budget/deadline metadata and drift records. Idempotent by reply ID (no duplicate versions); cancelling a merge creates no version.
- **Drift comparison (P0):** revision drift computed against the structured **pre-merge** snapshot (specs), not a plain string — unchanged requirements are never falsely marked "Added", real budget/date changes are detected, and both previous & new quotes are preserved. A previous state is not labelled "agreed/verified".
- **Timeline CSS rebuilt (P0):** clean `.timeline-*` component system (card/rail/marker/meta/status/message/drift), proper padding, `--terracotta` token (removed undefined `--primary`), chips use `flex: 0 0 auto` + wrap, blanket `overflow-wrap`/`overflow: hidden` patches removed. Responsive header + drift; vertical rail; latest version highlighted.
- **Timeline UX (P1):** readiness sparkline + version-labelled trend (missing = "—"), full-message expand, all drift records shown, professional empty state with Reply-tab link.
- **Score explanation (P1):** merged screen explains what improved / what's unresolved / what's still open + a "readiness ≠ project success" disclaimer.
- **Core promise** surfaced at entry; version metadata synchronised (1.3.0); service-worker cache **v11**.
- **Tests at release: 139 passing** (15 groups) — incl. Gemini integration (model/parsing/diagnostics) and timeline lifecycle / drift / migration / idempotency coverage. Verified in headless Chromium at 320–1366px with zero horizontal overflow; dark theme + reduced-motion confirmed.
