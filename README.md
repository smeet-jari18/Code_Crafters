# BriefReady

> **Curated client clarity, preserved verbatim.**

**Live Demo:** [https://briefready-r3-final.vercel.app/](https://code-crafters-alpha-ruby.vercel.app/) · **Health Endpoint:** [`/api/health`](https://code-crafters-alpha-ruby.vercel.app/api/health)

**Version:** `1.3.0` · **Stack:** Pure Vanilla HTML / CSS / JS (Zero Build Step, Zero Frameworks) · **Architecture:** Local-First PWA (no third-party requests for analysis; optional consent-gated AI proxy) · **Tests:** `139 / 139` Passing (`node --test`) · **Hosting:** Vercel Static + read-only `/api/health` + optional consent-gated `/api/suggest`

**BriefReady** turns messy, ambiguous client messages (chats, emails, intake notes) into **evidenced draft briefs**, **verbatim exclusion lists**, **prioritized clarification questions**, **merged Pass 2 updates**, **full-state serverless share links**, and **Scope Drift Radar** checks — **100% locally inside the user's browser** (0 remote database, zero third-party CDNs, zero AI guesswork). **Privacy model:** core analysis and storage are local-first; with the optional AI feature disabled, the app makes **no third-party AI requests**; when the optional AI is enabled _and_ you grant consent, a limited allowlisted excerpt (title, requirement values, questions, deliverables — never the full message) is sent via `/api/suggest` to the external AI provider.

---

## Live Links & 30-Second Judge Walkthrough

| Resource                                  | Live URL                                                                                                                   | Status                                                                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Production Web App**                    | [https://briefready-r3-final.vercel.app/](https://briefready-r3-final.vercel.app/)                                         | Static SPA · Strict CSP · `0` third-party requests (analysis/storage; optional AI sends a limited excerpt only when enabled + consented) |
| **Read-Only Health API (`GET` / `HEAD`)** | [https://briefready-r3-final.vercel.app/api/health](https://briefready-r3-final.vercel.app/api/health)                     | `200 OK` JSON · `no-store` · `POST` → `405`                                                                                              |
| **PWA Manifest**                          | [https://briefready-r3-final.vercel.app/manifest.webmanifest](https://briefready-r3-final.vercel.app/manifest.webmanifest) | Offline app-shell (`briefready-shell-v11`)                                                                                               |

**Try it in 30 seconds:**

1. Open **[https://briefready-r3-final.vercel.app/](https://briefready-r3-final.vercel.app/)** → note the **`DEMO ONLY — no real accounts`** badge and tap any team role (`Smeet Jariwala` selected by default) → click **`Sign in & open dashboard →`**.
2. Click **`Bakery website`** example (or append _"No blog needed. No mobile app."_) → click **`Analyse request →`**.
3. Open **Brief** tab → check **`Explicitly NOT included`** + right-side Outline counter.
4. Open **Reply** tab → choose the full sample reply → click **Merge** to see the score jump (`2/9 → 7/9` or `8/9`).
5. Click **`Copy share link`** and open the `#br1....` URL in an **Incognito window** → verify it re-merges locally with the upgraded score and **`incl. client answers (merged)`** chip (zero backend storage!).
6. Open **Settings** → try **Dark** espresso theme & **Ambient background** (`Everywhere` / `Sign-in` / `Off`).

## What's new in Round 3 (v1.3.0)

**The three committed improvements (judged under "three improvements delivered"):**

1. **I-1 — Annotated Request View.** The original request is rendered with inline annotations from exact UTF-16 spans: green = Confirmed with the exact source quote; amber wavy = vague wording with a keyboard/hover popover explaining why and the resolving question; red dotted = missing-decision marker.
2. **I-2 — Two-pass Q&A + Readiness Gauge.** Paste the client's written reply → a conservative merge updates Missing→Confirmed **only** with a clear, quoted answer; conflicts are preserved side-by-side; readiness is shown as **x/9**, animated on real changes and computed from actual requirement states; immutable snapshots keep history.
3. **I-3 — Scope Drift Radar.** Mark an agreed brief as the **baseline**, paste a newer message, and changes are classified **Added / Changed / Conflict / Already agreed / Needs review** — each with both quotes. The human decides; the baseline is never silently modified.

**Also shipped (additional capabilities — not the three named improvements):** encrypted share links (AES-256-GCM), consent-gated AI suggestions with offline fallback, and a revision timeline. See `CHANGELOG.md` and `docs/THREE-IMPROVEMENTS.md`.

---

## Table of Contents

1. [Live Links & 30-Second Judge Walkthrough](#live-links--30-second-judge-walkthrough)
2. [Why BriefReady?](#why-briefready)
3. [Key Features](#key-features)
4. [System Architecture Diagram](#system-architecture-diagram)
5. [End-to-End Workflow Diagram](#end-to-end-workflow-diagram)
6. [Full-State Share Link Flow (Sequence Diagram)](#full-state-share-link-flow-sequence-diagram)
7. [Entity-Relationship (ER) Diagram](#entity-relationship-er-diagram)
8. [9 Brief Readiness Dimensions](#9-brief-readiness-dimensions)
9. [Demo Accounts & Team](#demo-accounts--team)
10. [Application Routes](#application-routes)
11. [API Reference (`/api/health` & `/api/suggest`)](#api-reference-apihealth-apisuggest)
12. [Security, Privacy & CSP](#security-privacy--csp)
13. [Project Structure](#project-structure)
14. [Getting Started & Running Tests](#getting-started--running-tests)
15. [Deployment (Vercel)](#deployment-vercel)
16. [Credits & Licenses](#credits--licenses)

---

## Why BriefReady?

Creative studios, agencies, product managers, and freelancers routinely lose hours to vague requests like _"We need a modern website ASAP, flexible budget."_ Requirements either get **silently guessed** or spark mid-project **scope creep** disputes.

BriefReady enforces three strict rules:

- **Quote what's confirmed** — Every extracted specification carries the client's exact UTF-16 span quote and line number (`Line N` / `Reply N`).
- **Flag what's unclear & explicitly excluded** — Subjective terms (`ASAP`, `modern`, `premium`, `flexible`) are flagged automatically, and negations (`no blog`, `don't include SEO`) are routed into an **`Explicitly NOT included`** section instead of false positives.
- **Keep manual edits separate from client words** — User edits are marked `[User-edited]`, never masquerading as client quotes.

---

## Key Features

| Category                                                    | Capability                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Deterministic Engine (`js/analyzer.js`)**                 | Pure, reproducible rule-based NLP across 9 dimensions (`0/9`–`9/9` score), UTF-16 evidence provenance, negation detection, and vague-word highlighting — zero external API calls.                                                                                                                                                                                                                                                       |
| **Pass 2 Reply Merge**                                      | Paste one or more client replies (`Reply 1…N`) and re-run merge without silently overwriting conflicts; resolve timeline/budget/scope conflicts explicitly.                                                                                                                                                                                                                                                                             |
| **Explicitly NOT Included**                                 | Dedicated `#sec-not-included` brief section (with matching outline counter entry & dashed crimson cards in Light/Dark modes) listing negated items with verbatim quotes.                                                                                                                                                                                                                                                                |
| **Prioritized Questions**                                   | Generates copy-ready client clarification messages grouped by priority (`P1` blocks scope/schedule → `P2` aligns effort/assets → `P3` style/platform/sign-off).                                                                                                                                                                                                                                                                         |
| **Full-State Share Links (`js/share.js` + `js/crypto.js`)** | Encodes compressed full brief state (`request` up to `50,000` chars, `replies`, `edits`, `exclusions`, optional `resolutions`) directly into `#br1.<payload>` URL fragments **client-side** (max `8,000` URL chars) — the link is never stored by any server. Read-only recipients re-run merge locally via `Share.hydratePayload()` and see upgraded scores (`Ready 7/9 (was 2/9)`) plus the **`incl. client answers (merged)`** chip. |
| **Scope Drift Radar**                                       | Compares any new mid-project client message against a locked **Agreed Baseline** to spot added features, timeline compression, or budget/platform shifts.                                                                                                                                                                                                                                                                               |
| **Exports & Print PDF (`js/export.js`)**                    | Clean plain-text, Markdown (`## Explicit exclusions`), JSON local backup/restore, and dedicated A4 print layout (`css/print.css`).                                                                                                                                                                                                                                                                                                      |
| **Editorial Stationery UI + Ambient Video**                 | Self-hosted **Bodoni Moda**, **Gelasio**, and **Raleway** variable `.woff2` fonts (SIL OFL 1.1), Light parchment & Dark espresso themes, WCAG-friendly contrast, `prefers-reduced-motion` support, and a seamless sunlit olive-branch ambient video backdrop (`Everywhere` default, configurable to `Sign-in` or `Off` in Settings).                                                                                                    |
| **Offline-Ready PWA (`sw.js`)**                             | Versioned app-shell cache (`briefready-shell-v11`) precaching HTML, CSS, JS, and all 5 `.woff2` fonts; bypasses HTTP `206 Partial Content` `<video>` range requests safely.                                                                                                                                                                                                                                                             |
| **Local-first, no third-party calls (AI off)**              | Strict `vercel.json` CSP (`font-src 'self'`, `media-src 'self'`, `connect-src 'self'`). With optional AI disabled, `0` third-party network calls; with it enabled + consented, only `/api/suggest` contacts the AI provider.                                                                                                                                                                                                            |
| **Demo-Only Role Sign-In**                                  | Clearly badged **`DEMO ONLY — no real accounts`** with `"Demo account directory"` and `"Demo credentials stay on this device."` copy.                                                                                                                                                                                                                                                                                                   |

---

## System Architecture Diagram

```mermaid
flowchart LR
    subgraph Browser["User Browser (Local-First; 0 External Requests for Analysis & Storage)"]
        UI["UI Shell & Hash Router<br/>index.html · js/app.js · js/icons.js"]
        CSS["Editorial Stationery Styles<br/>css/styles.css · css/print.css · css/fonts.css"]
        FONTS["Self-Hosted OFL Fonts<br/>5 x fonts/*.woff2 (223 KB)"]
        VIDEO["Ambient Video Backdrop<br/>ambient-bg.webm / .mp4 + poster"]

        subgraph Core["Pure JS Domain Modules"]
            DATA["js/data.js<br/>Demo Accounts & Seeds"]
            ENG["js/analyzer.js<br/>Pass 1/2 Engine & Radar"]
            EXP["js/export.js<br/>Text / Markdown / Print"]
            SHR["js/share.js + js/crypto.js<br/>#br1. Codec & #br2. Encryption"]
            STG["js/storage.js<br/>v1 Persistence Adapter"]
        end

        SW["Service Worker<br/>sw.js (briefready-shell-v11)<br/>Range-Safe Video Bypass"]
        LS[("Browser localStorage<br/>briefready:v1:*<br/>(+ In-Memory Fallback)")]
        URLFRAG["URL Fragment<br/>#br1.{base64url}<br/>(Never Sent to Server)"]
    end

    subgraph Edge["Vercel Edge / Hosting (Stateless, Zero Storage)"]
        STATIC["Static File Hosting<br/>Strict CSP & Immutable Asset Headers"]
        HEALTH["api/health.js<br/>GET/HEAD 200 · else 405"]
        SUGGEST["api/suggest.js (optional)<br/>consent-gated AI proxy · off by default"]
    end

    subgraph External["External AI Provider (OPTIONAL — only after user consent)"]
        AIPROV["Google AI / Anthropic / OpenAI<br/>receives limited excerpt only"]
    end
    SUGGEST -. "limited context (title, requirement values, questions, deliverables)" .-> AIPROV

    STATIC -- "HTTPS initial load" --> SW
    SW <--> UI
    UI --> CSS
    CSS --> FONTS
    UI --> VIDEO
    UI <--> DATA
    UI <--> ENG
    UI --> EXP
    UI <--> SHR
    UI <--> STG
    STG <--> LS
    SHR <--> URLFRAG
    HEALTH -. "Optional uptime probe<br/>(no user data, no-store)" .-> Edge
```

---

## End-to-End Workflow Diagram

The diagram below traces the complete lifecycle of a client request — from demo role sign-in through Pass 1 analysis, Pass 2 reply merging, brief approval, full-state sharing, and post-kickoff Scope Drift Radar scanning.

```mermaid
flowchart TD
    START(["Open BriefReady"]) --> CHECK_HASH{"URL starts with<br/>#br1. ?"}

    %% Read-only shared route
    CHECK_HASH -- "Yes" --> DEC["Share.decode(hash)<br/>Size & prototype-pollution checks"]
    DEC --> HYD["Share.hydratePayload(payload, Analyzer)<br/>Re-run local Pass 1 + Pass 2 merge"]
    HYD --> SHARED["Render Read-Only Shared View<br/>Upgraded Score · 'incl. client answers (merged)'<br/>#shared-not-included · Print / Copy"]

    %% Normal app route
    CHECK_HASH -- "No" --> AUTH{"Local demo<br/>session exists?"}
    AUTH -- "No" --> SIGNIN["#/signin — Sign in by role<br/>'DEMO ONLY — no real accounts'<br/>Select team member (autofill locally)"]
    SIGNIN --> MIG["Save briefready_session_v1<br/>(Auto-migrate legacy demo names)"]
    MIG --> TOUR{"Welcome tour<br/>seen?"}
    TOUR -- "No" --> WEL["#/welcome — 3-Step Onboarding<br/>Quote · Flag · Ask"]
    WEL --> NEWREQ
    TOUR -- "Yes" --> NEWREQ
    AUTH -- "Yes" --> NEWREQ["#/new — Paste or Upload .txt<br/>Client Message (up to 50,000 chars)"]

    %% Pass 1 Analysis
    NEWREQ --> VAL["Validate & Normalize<br/>Reject binary control / U+FFFD bursts"]
    VAL --> P1["Pass 1: Analyzer.analyze()<br/>Deterministic Rule Extraction"]

    P1 --> CONF["Confirmed Findings<br/>Exact UTF-16 quote + Line N"]
    P1 --> UNCL["Unclear / Vague Terms<br/>ASAP · modern · flexible · premium"]
    P1 --> EXCL["Negation Detection<br/>'no blog' · 'don't include SEO'"]
    P1 --> MISS["Missing Dimensions<br/>Out of 9 Essentials"]

    CONF & UNCL & EXCL & MISS --> SCORE["Compute Readiness Score (X / 9)<br/>Save per-project key in localStorage"]

    %% Project Workspace Tabs
    SCORE --> WS["Project Workspace Tabs<br/>#/project/:id/:tab"]
    WS --> T_REQ["Request Tab<br/>Inline highlights + margin tags"]
    WS --> T_FIND["Findings Tab<br/>Filter & pin verified evidence"]
    WS --> T_Q["Questions Tab<br/>Prioritized P1 / P2 / P3 checklist<br/>Copy client message"]
    WS --> T_BRIEF["Draft Brief Tab<br/>A4 layout · Inline manual edits<br/>#sec-not-included + Outline"]
    WS --> T_CHK["Deliverables Checklist Tab<br/>Confirm & add custom items"]

    %% Pass 2 Client Reply Loop
    T_Q -- "Send questions to client" --> REPLY["#/project/:id/reply<br/>Paste Client Reply (up to 30 replies)"]
    REPLY --> P2["Pass 2: Analyzer.analyze()<br/>Merge Request + All Replies"]
    P2 --> CONFL{"Conflicting values<br/>detected?"}
    CONFL -- "Yes" --> RES["#/project/:id/merged<br/>Side-by-side Conflict Resolver<br/>(Keep original / Accept reply)"]
    RES --> T_BRIEF
    CONFL -- "No" --> UPGRADE["Upgraded Score & Reply Badges<br/>(Reply 1, Reply 2...)"]
    UPGRADE --> T_BRIEF

    %% Outputs & Drift Radar
    T_BRIEF --> OUT_EXP["Export Brief<br/>Plain Text · Markdown · Print/PDF · JSON"]
    T_BRIEF --> OUT_SHR["Generate Full-State Share Link<br/>#br1.{compressed} (≤ 8,000 chars)"]
    T_BRIEF --> LOCK["Lock Agreed Baseline<br/>Stamp: DRAFT → AGREED"]

    LOCK --> RADAR["#/radar — Scope Drift Radar<br/>Paste new mid-project client message"]
    RADAR --> SCAN["Compare vs Agreed Baseline<br/>Added Features · Deadline Shift · Budget Drift"]
    SCAN --> REPORT["#/radar/scan — Drift Report<br/>Evidenced Impact & Client Reply Draft"]
```

<details>
<summary><strong>Offline / Plain-Text Workflow Quick View (for viewers without Mermaid)</strong></summary>

```text
[Client Message / .txt] (<= 50k chars)
          |
          v
[Pass 1: Deterministic Analyzer (js/analyzer.js)]
   |-- Confirmed findings   (exact quote + Line N)
   |-- Vague / unclear tags (ASAP, modern, flexible, premium)
   |-- Negated exclusions   ("no blog", "no SEO" -> Explicitly NOT included)
   '-- Missing essentials   (out of 9 dimensions -> Readiness X/9)
          |
          v
[Prioritized Questions (P1 / P2 / P3)] ---> Send to client
          |
          v (Client replies back)
[Pass 2: Reply Merge & Conflict Resolver]
   |-- Re-scores readiness (e.g. 2/9 -> 7/9 or 8/9)
   '-- Tags every answer with Reply N provenance (no silent overwrites)
          |
          v
[Evidenced A4 Draft Brief + #sec-not-included + Checklist]
   |---> Plain Text / Markdown / Print PDF / JSON Backup
   |---> Full-State #br1. Share Link (re-merges locally in recipient browser)
   '---> Lock Agreed Baseline ---> [Scope Drift Radar] (detects new creep)
```

</details>

---

## Full-State Share Link Flow (Sequence Diagram)

Share links **never** transmit client briefs to any backend server. Browsers omit URL fragments (`#...`) from HTTP requests automatically.

```mermaid
sequenceDiagram
    actor Sender as Sender (Team Member)
    participant SApp as Sender Browser<br/>(js/app.js + js/share.js + js/crypto.js + js/ai.js)
    participant ShareUrl as Share URL<br/>code-crafters-alpha-ruby.vercel.app/#br1.{data}
    participant RApp as Recipient Browser<br/>(Incognito / Zero localStorage)
    actor Client as Recipient (Client / Judge)

    Sender->>SApp: Click "Copy share link"
    SApp->>SApp: Share.buildPayload(project, snapshot, checklist)<br/>Caps request ≤ 50k, replies ≤ 30 / 50k total
    SApp->>SApp: Sanitize edits, exclusions & resolutions<br/>(Prototype-pollution guard)
    SApp->>SApp: Deflate / UTF-8 encode -> Base64URL<br/>Enforce total URL ≤ 8,000 chars
    SApp-->>Sender: Copy #br1.{payload} to clipboard

    Sender->>Client: Send URL via chat / email
    Client->>ShareUrl: Open link in browser
    Note over ShareUrl,RApp: HTTP GET fetches static shell only —<br/>#br1. fragment stays strictly in browser!
    ShareUrl->>RApp: hash = "#br1.{payload}"
    RApp->>RApp: Share.decode(hash)<br/>Enforce MAX_DECODED_BYTES ≤ 128,000
    RApp->>RApp: Share.hydratePayload(payload, Analyzer)<br/>Re-run Analyzer.analyze(request + replies)
    RApp-->>Client: Render Read-Only Brief:<br/>Ready X/9 (was Y/9) · incl. client answers (merged)<br/>User-edited tags · #shared-not-included
```

---

## Entity-Relationship (ER) Diagram

> **Honest Persistence Note:** BriefReady has **no remote SQL/NoSQL database**. Every persisted record below is stored **client-side in browser `localStorage`** (with an automatic in-memory fallback when storage is blocked, e.g., sandboxed iframes). Derived analysis entities (`ANALYSIS_SNAPSHOT`, `FINDING`, `EVIDENCE_SPAN`, `CONFLICT`) are computed deterministically on the fly from `PROJECT.requestText` + `CLIENT_REPLY[]`.

```mermaid
erDiagram
    DEMO_ACCOUNT {
        string id PK "smeet | prince | shivansh | omkar | prafull"
        string role "Design Lead, PM, Producer, Freelancer, Client"
        string name "Full display name"
        string firstName "Greeting / sender name"
        string initials "Unique 2-letter avatar (SJ, PR, SG, OS, PS)"
        string workspace "Studio / organization label"
        string email UK "Local demo email (no real auth)"
        string focus "Dashboard focus description"
        string statusPill "Role-specific greeting pill label"
        string statusIcon "Inline SVG icon key"
    }

    USER_SESSION {
        string storageKey PK "briefready_session_v1"
        string accountId FK "References DEMO_ACCOUNT.id"
        string role "Active role label (editable)"
        string name "Active name (editable)"
        string firstName "First token of name"
        string initials "Avatar initials"
        string workspace "Active workspace"
        string email "Active demo email"
    }

    USER_SETTINGS {
        string storageKey PK "briefready_settings_v1"
        string theme "light | dark | system"
        string ambientVideo "everywhere | signin | off"
        boolean reduceMotion "Pauses video & animations"
        int textSize "Base reading size in px (default 17)"
        boolean welcomeSeen "Stored in briefready_welcome_seen_v1"
    }

    STORAGE_INDEX {
        string storageKey PK "briefready:v1:index"
        int schemaVersion "1 (refuses unknown future versions)"
        int rev "Cross-tab revision counter"
        string_array projectIds "Ordered list of persisted PROJECT.id"
        datetime updatedAt "Last mutation timestamp"
    }

    PROJECT {
        string id PK "briefready:v1:project:{id}"
        string title "Brief title"
        string subtitle "Short summary line"
        string clientName "Client organization name"
        string sourceLabel "e.g. Client inquiry · Message"
        string requestText "Raw Pass 1 text (max 50,000 chars)"
        string statusOverride "null | agreed"
        string_array pinnedFindings "Pinned FINDING.id values"
        string_array addedQuestions "Added question keys"
        string_array excludedQuestionIds "Dismissed question IDs"
        string_array customQuestions "User-authored questions"
        json resolutions "Map: conflictKey -> chosen resolution"
        json checklistOverrides "Map: itemId -> confirmed boolean"
        datetime createdAt "ISO-8601 timestamp"
        datetime updatedAt "ISO-8601 timestamp"
    }

    CLIENT_REPLY {
        string id PK "e.g. r1, r2 (max 30 per project)"
        string projectId FK "Parent PROJECT.id"
        string label "e.g. Client reply 1"
        string text "Raw reply text (50,000 chars total cap)"
        datetime receivedAt "Optional ISO-8601 timestamp"
    }

    DRAFT_EDITS {
        string projectId PK,FK "Embedded in PROJECT.draftEdits"
        string overview "Manual overview override"
        string audience "Manual audience override"
        string look_and_feel "Manual visual direction override"
        string timeline "Manual launch date override"
        string budget "Manual budget range override"
        string hosting "Manual platform/hosting override"
        string approval "Manual sign-off owner override"
    }

    EDIT_HISTORY_ENTRY {
        int seq PK "Undo/redo stack index"
        string projectId FK "Embedded in editHistory / editFuture"
        string field "One of 7 ALLOWED_EDIT_KEYS"
        string prevValue "Value before edit"
        string nextValue "Value after edit"
        datetime editedAt "ISO-8601 timestamp"
    }

    CUSTOM_CHECKLIST_ITEM {
        string id PK "Embedded in PROJECT.customChecklistItems"
        string projectId FK "Parent PROJECT.id"
        string label "Deliverable description"
        boolean confirmed "Sign-off status"
    }

    AGREED_BASELINE {
        string projectId PK,FK "Embedded in PROJECT.agreedBaseline"
        string title "Locked baseline title"
        datetime agreedAt "ISO-8601 lock timestamp"
        string agreedDateLabel "e.g. 12 Nov"
        int score "Baseline readiness score (0..9)"
        boolean verified "Verified baseline flag"
        boolean isSampleBaseline "True for pre-staged Bakery demo"
        json specs "pages, features, timeline, budget, style, hosting, approval, audience"
        json summaryItems "Key-value display cards"
    }

    RADAR_SCAN {
        string storageKey PK "briefready_last_radar_v1"
        string projectId FK "Scanned PROJECT.id"
        string messageText "New client message evaluated"
        string severity "none | low | medium | high"
        json driftItems "Added scope, deadline shifts, budget changes"
        datetime scannedAt "ISO-8601 timestamp"
    }

    ANALYSIS_SNAPSHOT {
        string projectId FK "Derived in memory (not persisted)"
        boolean ok "False only on unreadable binary input"
        int score "Confirmed dimensions count (0..9)"
        int totalDimensions "9"
        json dimensionResults "Status per 9 dimensions"
    }

    FINDING {
        string id PK "e.g. f-conf-1, f-excl-1 (derived)"
        string dimension "One of 9 dimension keys"
        string topicKey "Normalized topic identifier"
        string label "Human-readable extracted label"
        string normalizedValue "Canonical comparison key"
        string status "confirmed | unclear | excluded | missing"
        string priority "P1 | P2 | P3 (when unclear/missing)"
    }

    EVIDENCE_SPAN {
        string findingId FK "Parent derived FINDING.id"
        string sourceType "request | reply"
        string sourceId "Originating reply id or 'request'"
        int start "UTF-16 start offset"
        int end "UTF-16 end offset"
        int line "1-based line number"
        string quote "Exact verbatim substring"
    }

    SHARE_PAYLOAD {
        string hash PK "#br1.{base64url} (URL fragment, ≤ 8,000 chars)"
        int v "Codec version (1)"
        string id FK "Source PROJECT.id"
        string title "Brief title (≤ 90 chars)"
        string stamp "DRAFT | AGREED"
        int score "Score at encode time (re-computed on hydrate)"
        string request "Full requestText (≤ 50,000 chars)"
        json replies "Sanitized CLIENT_REPLY[] (≤ 30)"
        json edits "Sanitized DRAFT_EDITS (7 allowed keys)"
        json exclusions "Sanitized verbatim excluded findings"
        json resolutions "Optional conflict resolutions map"
        json checklist "Up to 14 checklist items"
    }

    DEMO_ACCOUNT ||--o| USER_SESSION : "autofills locally"
    STORAGE_INDEX ||--o{ PROJECT : "indexes via projectIds"
    PROJECT ||--o{ CLIENT_REPLY : "merges (0..30)"
    PROJECT ||--|| DRAFT_EDITS : "stores manual overrides"
    PROJECT ||--o{ EDIT_HISTORY_ENTRY : "tracks undo/redo"
    PROJECT ||--o{ CUSTOM_CHECKLIST_ITEM : "includes"
    PROJECT ||--o| AGREED_BASELINE : "locks baseline"
    AGREED_BASELINE ||--o{ RADAR_SCAN : "compared against"
    PROJECT ||--|| ANALYSIS_SNAPSHOT : "derives deterministically"
    ANALYSIS_SNAPSHOT ||--o{ FINDING : "contains"
    FINDING ||--|{ EVIDENCE_SPAN : "backed by verbatim quotes"
    PROJECT ||--o{ SHARE_PAYLOAD : "serializes into #br1. URL"
```

<details>
<summary><strong>Offline / Plain-Text ER Map &amp; <code>localStorage</code> Key Inventory</strong></summary>

```text
[DEMO_ACCOUNT] (5 static team profiles in js/data.js)
       | 1..0..1
       v
[USER_SESSION]           key: briefready_session_v1
[USER_SETTINGS]          key: briefready_settings_v1
[WELCOME_FLAG]           key: briefready_welcome_seen_v1
[RADAR_SCAN]             key: briefready_last_radar_v1

[STORAGE_INDEX]          key: briefready:v1:index  (rev counter + projectIds[])
       | 1..N
       v
[PROJECT]                key: briefready:v1:project:<id>
  |-- 1..N  [CLIENT_REPLY]           (embedded replies[], max 30 / 50k chars)
  |-- 1..1  [DRAFT_EDITS]            (embedded draftEdits: 7 whitelisted fields)
  |-- 1..N  [EDIT_HISTORY_ENTRY]     (embedded editHistory[] & editFuture[])
  |-- 1..N  [CUSTOM_CHECKLIST_ITEM]  (embedded customChecklistItems[])
  |-- 1..0..1 [AGREED_BASELINE]      (embedded agreedBaseline -> used by RADAR_SCAN)
  |-- 1..1  [ANALYSIS_SNAPSHOT]      (ephemeral in-memory)
  |           '-- 1..N [FINDING] --> 1..N [EVIDENCE_SPAN] (verbatim UTF-16 quotes)
  '-- 1..N  [SHARE_PAYLOAD]          (ephemeral URL fragment #br1.<base64url>)
```

</details>

### `localStorage` Key Inventory

| Key                          | Purpose                                                          | Resilience Feature                                                                                        |
| ---------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `briefready:v1:index`        | Project ID registry, `schemaVersion: 1`, cross-tab `rev` counter | Refuses overwriting newer future schema versions; triggers cross-tab conflict banner                      |
| `briefready:v1:project:<id>` | Individual per-project JSON document                             | Isolates corruption; backs up unparseable raw JSON for recovery export                                    |
| `briefready_projects_v1`     | Legacy monolithic key                                            | Auto-migrated cleanly to per-project `v1` keys on startup                                                 |
| `briefready_session_v1`      | Active local demo profile                                        | Auto-upgrades legacy placeholder/old demo names to current team names while preserving custom-typed names |
| `briefready_settings_v1`     | `theme`, `ambientVideo`, `reduceMotion`, `textSize`              | Defaults: `light`, `everywhere`, `false`, `17`                                                            |
| `briefready_welcome_seen_v1` | Tracks completion of 3-step onboarding tour                      | Re-openable anytime from the account menu                                                                 |
| `briefready_last_radar_v1`   | Most recent Scope Drift Radar scan snapshot                      | Restorable across reloads                                                                                 |

---

## 9 Brief Readiness Dimensions

Every request is evaluated deterministically out of **9 essential dimensions**:

| #   | Dimension Key   | Label                | Default Priority | Impact                                       |
| --- | --------------- | -------------------- | ---------------- | -------------------------------------------- |
| 1   | `deliverables`  | Deliverables         | `P1`             | Blocks scope                                 |
| 2   | `features`      | Features             | `P1`             | Blocks scope                                 |
| 3   | `timeline`      | Timeline             | `P1`             | Blocks schedule                              |
| 4   | `audience`      | Audience and goal    | `P2`             | Defines audience                             |
| 5   | `content`       | Content and assets   | `P2`             | Clarifies assets                             |
| 6   | `budget`        | Budget               | `P2`             | Aligns effort                                |
| 7   | `look_and_feel` | Look and feel        | `P3`             | Visual direction                             |
| 8   | `hosting`       | Hosting and platform | `P3`             | Platform setup                               |
| 9   | `approval`      | Approval and “done”  | `P3`             | Defines sign-off _(supports 1–3 word names)_ |

---

## Demo Accounts & Team

> **Badge shown in UI:** `DEMO ONLY — no real accounts` · All demo credentials stay strictly on your device (default demo passcode: `briefready-demo-2026`). No passwords or user profiles are ever sent to a server.

| #   | Role                        | Team Member              | Avatar | Workspace          | Demo Email                   |
| --- | --------------------------- | ------------------------ | ------ | ------------------ | ---------------------------- |
| 1   | **Design Lead** _(default)_ | **Smeet Jariwala**       | `SJ`   | Studio North       | `smeet@studionorth.co`       |
| 2   | **Product Manager**         | **Prince Rana**          | `PR`   | Kestrel Labs       | `prince@kestrellabs.io`      |
| 3   | **Agency Producer**         | **Shivansh Gupta**       | `SG`   | Forma Works        | `shivansh@formaworks.com`    |
| 4   | **Solo Freelancer**         | **Omkar Solat**          | `OS`   | Independent        | `omkar@omkarcreative.design` |
| 5   | **Client**                  | **Prafull Mayank Singh** | `PS`   | Crumb & Co. Bakery | `prafull@crumbandco.com`     |

---

## Application Routes

BriefReady uses client-side hash routing so every route works on static hosting, offline PWAs, and `file://`:

| Hash Route                 | View                                                                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#/signin`                 | Role-based demo sign-in directory (`DEMO ONLY — no real accounts`)                                                                                         |
| `#/welcome`                | 3-step onboarding walkthrough (_Quote · Flag · Ask_)                                                                                                       |
| `#/new`                    | New client request composer (paste / `.txt` upload / 3 clickable examples)                                                                                 |
| `#/history`                | All saved local briefs with search, status chips & delete confirmation                                                                                     |
| `#/project/:id/request`    | Highlighted original request with inline margin annotations                                                                                                |
| `#/project/:id/findings`   | Filterable findings list (Confirmed / Unclear / Missing / Excluded)                                                                                        |
| `#/project/:id/questions`  | Prioritized `P1`/`P2`/`P3` clarification questions + copyable email draft                                                                                  |
| `#/project/:id/brief`      | A4 draft brief with inline editable fields, **`#sec-not-included`**, and outline                                                                           |
| `#/project/:id/checklist`  | Deliverables confirmation checklist + custom item creation                                                                                                 |
| `#/project/:id/reply`      | Pass 2 client reply intake + sample reply presets                                                                                                          |
| `#/project/:id/merged`     | Side-by-side Pass 1 vs Pass 2 merge summary & conflict resolver                                                                                            |
| `#/radar` & `#/radar/scan` | Scope Drift Radar baseline comparison & drift report                                                                                                       |
| `#/settings`               | Theme (`Light`/`System`/`Dark`), Ambient video (`Everywhere`/`Sign-in`/`Off`), Reduce motion, Text size, Privacy, JSON Backup/Restore, PWA Install & About |
| `#/states`                 | Interactive system-states preview (offline banner, empty/error demos)                                                                                      |
| `#/shared/:id`             | Local project read-only share preview                                                                                                                      |
| `#br1.<payload>`           | **Portable full-state shared brief link** (re-merges locally in any browser)                                                                               |

---

## API Reference (`/api/health`, `/api/suggest`)

BriefReady ships two **stateless** Vercel serverless functions: `api/health.js` (read-only deployment health) and `api/suggest.js` (optional, consent-gated AI-suggestion proxy — **off by default**, requires `AI_SUGGEST_ENABLED` + a provider key). Neither stores user data — zero database, zero cookies.

### `/api/suggest` (optional AI-suggestion proxy)

- **Purpose:** polishes wording for a brief section/question **after explicit user consent**. Off by default.
- **Method:** `POST` (all other methods → `405`). Requires `AI_SUGGEST_ENABLED=1` **and** a provider key; otherwise `501` and the app uses its deterministic offline fallback.
- **Body (JSON):** `{ kind, context }` — `kind` allowlisted (overview, audience, look_and_feel, timeline, budget, hosting, approval, question); `context` accepts flat fields, nested `fields` and `deliverables`, all sanitized to a strict allowlist. The **full client message is never sent** — only title / requirement values / questions / deliverables. 32 KB body cap; per-field length caps; upstream timeout.
- **Security:** keys are server-side only. **Client consent is not authentication** — the public endpoint can be called directly. Until **Vercel Firewall / edge rate limiting** and **provider spending limits** are configured, keep it off (`AI_SUGGEST_ENABLED=0` kill switch). A same-origin Origin check exists as defense-in-depth only; it is **not** a substitute for rate limiting (which is not currently configured).
- **Response:** `{ ok, mode: 'ai', provider, text }` on success; `{ ok:false, mode:'fallback' }` on error/timeout so the client falls back offline.

### `/api/health` (read-only)

- **Live Endpoint:** [https://code-crafters-alpha-ruby.vercel.app/api/health](https://code-crafters-alpha-ruby.vercel.app/api/health)
- **Allowed Methods:** `GET`, `HEAD`
- **Cache Header:** `Cache-Control: no-store, max-age=0`
- **Quick Check:**
  ```bash
  curl -i https://code-crafters-alpha-ruby.vercel.app/api/health
  # Disallowed method check -> 405 Method Not Allowed (Allow: GET, HEAD)
  curl -i -X POST https://code-crafters-alpha-ruby.vercel.app/api/health
  ```
- **Response (`200 OK`):**

```json
{
  "ok": true,
  "service": "briefready",
  "version": "1.3.0",
  "mode": "local-first",
  "storage": "none",
  "persistence": "client-side (browser localStorage only)",
  "readOnly": true,
  "externalRequests": false,
  "timestamp": "2026-12-08T15:30:00.000Z"
}
```

- **Disallowed Methods (`POST`, `PUT`, `DELETE`, `PATCH`):** Returns `405 Method Not Allowed` with `Allow: GET, HEAD`.

---

## Configure the optional AI mode (deployer steps)

The app is fully functional **without** any key (deterministic offline suggestions). To enable real AI suggestions:

1. Get an API key from **Google AI Studio** (https://aistudio.google.com/apikey).
2. On Vercel → Project → **Settings → Environment Variables** → add:
   - `GOOGLE_AI_API_KEY` = _your key_ (Production + Preview + Development)
   - _(optional)_ `GEMINI_MODEL` = `gemini-3.5-flash-lite` (default; `gemini-2.0-flash` was retired Jun 2026)
3. Redeploy. Verify: `curl -X POST https://<project>.vercel.app/api/suggest -H "Content-Type: application/json" -d '{"kind":"overview","context":{"title":"test"}}'` → `{"ok":true,"mode":"ai",...}`.
4. No key? The same call returns `501` and the app transparently switches to its **offline fallback** mode (banner-labelled). The key lives only in Vercel's server env — never in the browser, never in the repo.

## Security, Privacy & CSP

Configured directly in `vercel.json`:

- **Content-Security-Policy:**
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  font-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self';
  worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self';
  form-action 'none'; frame-ancestors 'self'
  ```
- **Additional Headers:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, strict `Permissions-Policy` (`camera=(), microphone=(), geolocation=(), payment=(), usb=()`).
- **Cache Controls:** Immutable 1-year caching for `/fonts/(.*)` and `/assets/(.*)`; `no-store` for `/api/(.*)` and `/sw.js`.
- **XSS & Payload Safety:** All dynamic strings are HTML-escaped before insertion; `js/share.js` strips `__proto__` / `constructor` / `prototype` keys and enforces hard bounds:
  - `MAX_URL_LENGTH = 8,000` chars
  - `MAX_REQUEST_CHARS = 50,000` chars
  - `MAX_REPLIES_TOTAL_CHARS = 50,000` chars (`MAX_REPLIES_COUNT = 30`)
  - `MAX_DECODED_BYTES = 128,000` bytes

---

## Project Structure

```text
briefready-video/
├── index.html                           # Single-page shell with inline favicons & ambient <video>
├── manifest.webmanifest                 # PWA manifest metadata
├── sw.js                                # Service worker (briefready-shell-v11, range-safe video bypass)
├── vercel.json                          # Strict CSP, immutable font/asset headers, /api no-store
├── README.md                            # Project documentation, workflow & ER diagrams
├── api/
│   └── health.js                        # Read-only Vercel serverless health endpoint (200 / 405)
├── assets/
│   ├── ambient-bg.webm                  # Seamless VP9 ambient olive-branch video (159 KB)
│   ├── ambient-bg.mp4                   # Seamless H.264 fallback video (694 KB)
│   └── ambient-bg-poster.jpg            # Instant first-paint poster frame (26 KB)
├── css/
│   ├── fonts.css                        # Local @font-face declarations (zero external URLs)
│   ├── styles.css                       # Editorial Stationery design system, Light/Dark & animations
│   └── print.css                        # Clean A4 print / Save PDF stylesheet (hides ambient video)
├── fonts/                               # Self-hosted SIL OFL 1.1 latin variable WOFF2 fonts (223 KB)
│   ├── bodoni-moda-latin-normal.woff2
│   ├── bodoni-moda-latin-italic.woff2
│   ├── gelasio-latin-normal.woff2
│   ├── gelasio-latin-italic.woff2
│   └── raleway-latin-normal.woff2
├── js/
│   ├── icons.js                         # Inline SVG icon library
│   ├── data.js                          # 5 team demo accounts, onboarding steps, examples & seeds
│   ├── analyzer.js                      # Deterministic 9-dimension analyzer, negation & Drift Radar
│   ├── storage.js                       # v1 per-project localStorage adapter + corruption recovery
│   ├── share.js                         # #br1. full-state URL codec & local merge hydrator
│   ├── export.js                        # Plain text, Markdown, JSON backup & print formatters
│   └── app.js                           # Hash router, UI views, modals, drawers & video controller
└── tests/
    └── briefready.test.js               # 87 automated tests across 9 suites (Node native test runner)
```

---

## Getting Started & Running Tests

No `npm install` or bundler is required — requires only **Node.js `>= 18`** (for running the native test suite or serving locally).

### 1. Run Locally (with Range `206` video & `/api/health`)

```bash
cd briefready-video
npx vercel dev
```

Or serve purely as static files with Python (without `/api/health`):

```bash
cd briefready-video
python3 -m http.server 4175
# Open http://localhost:4175
```

### 2. Run the Automated Test Suite (`87 / 87`)

```bash
node --test tests/briefready.test.js
```

**Test Suites Covered (9 Suites · 87 Tests):**

1. Input validation & normalization
2. Evidence & UTF-16 span provenance
3. Detection rules & 9 dimensions
4. Negation & explicit exclusions
5. Determinism & purity
6. Pass 2 reply merge, conflicts & immutable snapshots
7. Storage v1 per-project persistence & recovery
8. Share URL-fragment codec & exports
9. Scope Drift Radar, security, PWA, demo accounts, `api/health.js` / `api/suggest.js`, self-hosted fonts & performance

### 3. Syntax Check All JS Files

```bash
for f in js/*.js api/*.js sw.js tests/*.js; do node --check "$f" || exit 1; done
```

---

## Deployment (Vercel)

- **Live Production Deployment:** [https://briefready-r3-final.vercel.app/](https://briefready-r3-final.vercel.app/)

To deploy or update your own instance:

1. Push the `briefready-video/` directory to your GitHub repository (or run `npx vercel --prod` directly inside `briefready-video/`).
2. **Framework Preset:** `Other` (no build command needed; output directory is `.`).
3. Verify after deploy:
   - Open [`/`](https://briefready-r3-final.vercel.app/) → confirm `DEMO ONLY — no real accounts` badge, all 5 team demo names (`Smeet Jariwala`, `Prince Rana`, `Shivansh Gupta`, `Omkar Solat`, `Prafull Mayank Singh`), self-hosted fonts, ambient `.webm`/`.mp4` (`206 Partial Content`), and `0` third-party calls in DevTools Network tab (with optional AI suggestions off).
   - Open [`/api/health`](https://briefready-r3-final.vercel.app/api/health) → confirm `200 OK` JSON with `"mode": "local-first"`, `"storage": "none"`, and `Cache-Control: no-store, max-age=0`.
   - Test a merged brief share link (`#br1....`) in an **Incognito** window → confirm upgraded score and **`incl. client answers (merged)`** chip render locally.

---

## Credits & Licenses

- **Team:** Prafull Mayank Singh · Smeet Jariwala · Prince Rana · Shivansh Gupta · Omkar Solat ·
- **Typography (Self-Hosted):**
  - _Bodoni Moda_ — Indestructible Type (SIL Open Font License 1.1)
  - _Gelasio_ — Eben Sorkin (SIL Open Font License 1.1)
  - _Raleway_ — The League of Moveable Type (SIL Open Font License 1.1)
- **Icons:** Custom inline SVGs (`js/icons.js`, zero external icon font calls)
