# Privacy & Security

## Privacy
- **Local-first:** all analysis and storage happen in the browser (`localStorage`,
  `briefready:v1:*`). No accounts, no analytics, no cookies.
- **Optional AI suggestions:** only after explicit user consent (first-use modal + a
  Settings → Privacy control to allow/revoke). When enabled, a limited, **allowlisted**
  excerpt (project title, requirement values, questions, deliverables) is sent to an external
  AI provider via `/api/suggest`. The **full original client message, replies, brief edits and
  history are never sent.** Revoking consent immediately stops further AI requests; the
  deterministic analyzer keeps working offline.
- **Share links** encode the brief in the URL fragment. Optional AES-256-GCM encryption
  (passphrase stays in the link/your head). Every link can be given an **expiry (24h / 7d /
  30d)** — an expired link shows "This link has expired" and never reveals the brief; on
  encrypted links the expiry is inside the authenticated ciphertext, so it cannot be tampered
  with. A leaked unexpired link is still readable until it expires (no server-side kill switch).
- **At-rest encryption (opt-in vault):** Settings → Local data encryption seals all projects
  with AES-256-GCM (PBKDF2-SHA256, 250k iterations) so localStorage holds **only a sealed
  blob — no plaintext keys, titles or request text on disk**. The passphrase is never stored;
  after a reload the app stays locked until it is re-entered (wrong passphrase reveals
  nothing). With the vault off, projects sit in plain localStorage — the status is shown
  honestly in Settings either way.
- **Encrypted backups:** Settings → Download backup exports all projects as a
  passphrase-protected file (survives clearing browser data); Restore reads it back and
  rejects wrong passphrases or non-backup files.

## Security
- **CSP** `default-src 'self'; connect-src 'self'`; `nosniff`, `no-referrer`, Permissions-Policy.
- **XSS-safe rendering:** all user text via escaped DOM APIs; injection payloads tested inert.
- **Input limits:** 50k-char request cap; 32 KB API body cap (string and parsed-object bodies).
- **API validation:** suggestion-kind allowlist, strict field validation + per-field length caps,
  context must be an object; malformed input → 400; oversized → 413.
- **Secrets:** provider keys live only in server env; never in frontend or source. Errors never
  leak secrets. Timeout covers header + body read (stalled bodies → 504).
- **Public endpoint protection (IMPORTANT):** client-side consent is **not** server-side
  authentication — `/api/suggest` can be called directly, bypassing the UI. Before enabling it in
  production, configure real protections:
  - **Vercel Firewall / WAF (or managed gateway) rate limiting** on `/api/suggest`.
  - **Provider-side spending limits.**
  - **`AI_SUGGEST_ENABLED=0` as the emergency kill-switch** — leave the feature **disabled** until
    the above are configured and verified.
  - A same-origin **Origin/Referer check** exists as defense-in-depth only; it is **not** a
    substitute for rate limiting.
  - A process-local limiter would not be shared across serverless instances and is intentionally
    **not** used (it would give false confidence).
  - **Rate limiting is NOT currently configured** at the edge — do not claim otherwise. Until it
    is, the recommended production posture is `AI_SUGGEST_ENABLED=0` (offline suggestions only).
