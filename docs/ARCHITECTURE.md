# BriefReady — Architecture

**Status:** describes the implemented, running system (v1.3.0).

## Overview
Local-first, deterministic, zero-runtime-dependency web app (PWA). All analysis and
storage happen in the browser. Two optional stateless Vercel functions exist; neither
stores data.

## Browser
- **HTML/CSS/JavaScript** frontend (no framework, no build step).
- **Deterministic analysis engine** (`js/analyzer.js`): clause segmentation with UTF-16
  spans, 9-dimension extraction, negation→exclusions, pass-2 merge, scope-drift radar.
- **Modules (all present in `js/`):**
  - `app.js` — SPA router, views, DOM rendering (escaped/DOM-API only), modals, toasts.
  - `analyzer.js` — the deterministic engine: clause segmentation with UTF-16 spans,
    9-dimension extraction, negation→exclusions, **readiness score (x/9)**, **two-pass merge**
    (reply reconciliation + conflicts) and **scope-drift** comparison. (The readiness gauge and
    merge logic live here — there are no separate gauge.js/merge.js files.)
  - `ai.js` — consent-gated AI suggestions (server mode + deterministic offline fallback).
  - `crypto.js` — WebCrypto AES-256-GCM encrypted share-link codec (`#br2`) + seal/unseal primitives (vault, backups).
  - `share.js` — `#br1` full-state share codec + hydrate.
  - `storage.js` — versioned `localStorage` persistence + memory fallback + recovery + opt-in at-rest vault (AES-256-GCM sealed blob; passphrase never persisted).
  - `export.js` — copy/clipboard fallback, Markdown download, email text, print sheet.
  - `data.js` — demo accounts, onboarding steps, example requests, seed projects.
  - `icons.js` — inline SVG icon set.
  - `app.js` loads all of the above via classic `<script>` tags (no bundler).
- **Persistence:** `localStorage` (`briefready:v1:*`) with in-memory fallback + recovery. With the opt-in vault enabled, projects are stored only as a sealed `briefready:v1:vault` blob (no plaintext on disk); passphrase-protected backups cover transfer/recovery.
- **Sharing:** brief state encoded into the URL fragment (`#br1.…`, optional `#br2.…`
  encrypted). The fragment is never sent to a server.
- **Service worker** (`sw.js`): versioned same-origin app-shell cache (v12); offline after first visit.

## Vercel
- **Static hosting** of the browser bundle (CSP `default-src 'self'`, `connect-src 'self'`).
- **`/api/health`** — read-only health JSON (200/HEAD 200/405). Stores nothing.
- **`/api/suggest`** — OPTIONAL, consent-gated AI-suggestion proxy (off unless
  `AI_SUGGEST_ENABLED` + a provider key). Allowlisted kinds, strict validation,
  32 KB body cap, upstream timeout. Stores nothing.

## External AI provider (optional)
- Receives ONLY a limited, allowlisted excerpt (title, requirement values, questions,
  deliverables) **after explicit user consent**. Never the full original message, replies
  or history. Suggestions are labelled and human-approved, never auto-inserted.
- **Deployment protections (IMPORTANT — not yet configured):** **no edge-level rate limiting is
  currently in place.** A process-local limiter is intentionally **not** used because serverless
  instances do not share its state (it would give false confidence). Before enabling public AI
  suggestions, configure **Vercel Firewall / WAF rate limiting** and **provider spending limits**.
  Keep **`AI_SUGGEST_ENABLED=0`** until those protections are configured and verified. A
  same-origin Origin/Referer check exists as defense-in-depth only — it is **not** a substitute
  for rate limiting. Do not assume provider spending limits or edge rate limiting are active.

## Data flow
request → analyzer (local) → findings (quoted) → editable brief/checklist/questions →
optional reply merge → optional baseline → drift radar. AI suggestions are an optional,
consent-gated side path that never changes Confirmed/Unclear/Missing on its own.
