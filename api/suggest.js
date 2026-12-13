/* ==========================================================================
   BriefReady — /api/suggest (Vercel serverless function)
   OPTIONAL AI-suggestion proxy. Only called after explicit user consent.
   Keeps the client CSP at connect-src 'self' and provider keys server-side.
   Stores nothing; returns 501 when disabled/unconfigured so the client uses
   its deterministic offline fallback.

   Hardening:
     - explicit allowlist of suggestion kinds
     - strict per-field validation + length limits + body-size cap (string AND
       already-parsed object bodies, checked on the serialized UTF-8 payload)
     - context schema aligned with the client: flat fields, nested `fields`
       (dimension values) and `deliverables` are all sanitized on an allowlist
     - upstream request timeout held until the response BODY is consumed
     - consistent error handling that never leaks secrets
     - server-side enable/disable flag (AI_SUGGEST_ENABLED)

   SECURITY NOTE — client consent is NOT authentication. The UI consent gate only
   governs the app; the public endpoint can still be called directly. Until real
   protections are configured, KEEP THE FEATURE OFF in production:
     - Vercel Firewall / WAF (or a managed gateway) rate limit on /api/suggest
     - provider-side spending limits
     - AI_SUGGEST_ENABLED=0 as the emergency kill switch
   A process-local limiter would NOT be shared across serverless instances and is
   intentionally not used (it would be misleading). The Origin check below is
   defense-in-depth only — it is NOT a substitute for edge rate limiting.
   Keys must live in server env only — never in source.

   Env vars:
     AI_SUGGEST_ENABLED = '1' | 'true' to allow (default: disabled if no key)
     GOOGLE_AI_API_KEY / GEMINI_API_KEY (preferred), ANTHROPIC_API_KEY, or OPENAI_API_KEY
     GEMINI_MODEL (optional, default gemini-3.5-flash-lite; gemini-2.0-flash was retired Jun 2026)
     AI_TIMEOUT_MS (optional, default 15000)
   ========================================================================== */

'use strict';

const MAX_BODY_BYTES = 32 * 1024;
const MAX_KIND_CHARS = 24;
const UPSTREAM_TIMEOUT_MS = 15000;

// Flat string fields: key -> max chars
const FIELD_LIMITS = {
  title: 160,
  question: 400,
  budget: 80,
  timeline: 120,
  overview: 600,
  look_and_feel: 160,
  hosting: 160,
  approval: 160,
  audience: 200
};
const ALLOWED_KINDS = new Set([
  'overview', 'audience', 'look_and_feel', 'timeline', 'budget',
  'hosting', 'approval', 'question'
]);
const MAX_DELIVERABLES = 12;
const MAX_DELIVERABLE_CHARS = 80;
const MAX_DELIVERABLES_CHARS = 400;

function json(res, status, obj) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.status(status).end(JSON.stringify(obj));
}

function cleanStr(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function utf8Bytes(str) {
  return typeof TextEncoder === 'function' ? new TextEncoder().encode(str).length : Buffer.byteLength(str, 'utf8');
}

/* Build a small, allowlisted context. Accepts flat fields, a nested `fields`
   object ({budget: {value}} or {budget: 'str'}) and a `deliverables` array.
   Never forwards arbitrary keys or the raw client message. */
function sanitizeContext(raw) {
  const ctx = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  // flat string fields
  for (const key of Object.keys(FIELD_LIMITS)) {
    if (typeof ctx[key] === 'string') {
      const s = cleanStr(ctx[key], FIELD_LIMITS[key]).trim();
      if (s) out[key] = s;
    }
  }
  // nested fields object (dimension values)
  if (ctx.fields && typeof ctx.fields === 'object' && !Array.isArray(ctx.fields)) {
    for (const key of Object.keys(FIELD_LIMITS)) {
      const fv = ctx.fields[key];
      const val = typeof fv === 'string' ? fv : (fv && typeof fv === 'object' ? fv.value : null);
      if (typeof val === 'string') {
        const s = cleanStr(val, FIELD_LIMITS[key]).trim();
        if (s && !out[key]) out[key] = s;
      }
    }
  }
  // deliverables: array of strings or {title|label}
  if (Array.isArray(ctx.deliverables)) {
    const labels = ctx.deliverables.slice(0, MAX_DELIVERABLES).map(function (d) {
      if (typeof d === 'string') return cleanStr(d, MAX_DELIVERABLE_CHARS).trim();
      if (d && typeof d === 'object') return cleanStr(d.title || d.label || '', MAX_DELIVERABLE_CHARS).trim();
      return '';
    }).filter(Boolean);
    if (labels.length) out.deliverables = labels.join('; ').slice(0, MAX_DELIVERABLES_CHARS);
  }
  return out;
}

function isEnabled() {
  const flag = String(process.env.AI_SUGGEST_ENABLED || '').toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes';
}

function hasKey() {
  return Boolean(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY ||
    process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY);
}

/* POST JSON with a timeout held until the response BODY is fully consumed.
   Returns {ok, status, data}. Throws AbortError on timeout (body or headers). */
async function postJson(url, options, timeoutMs) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const r = await fetch(url, Object.assign({}, options, controller ? { signal: controller.signal } : {}));
    const data = await r.json(); // body read stays under the same abort timer
    return { ok: r.ok, status: r.status, data };
  } finally {
    if (timer) clearTimeout(timer); // only cleared after body is consumed
  }
}

const SYSTEM_PROMPT =
  'You are a writing assistant for freelance project briefs. Propose ONE short, professional wording suggestion ' +
  'for the requested part of a draft brief. Never invent requirements, numbers or facts — only restate and polish ' +
  'what the context contains; if a detail is missing, phrase it as an open question or "To be confirmed". ' +
  'Reply with the suggestion text only. No preamble, no markdown.';

function buildUserPrompt(kind, context) {
  const parts = ['Requested part: ' + kind];
  for (const key of Object.keys(context)) {
    parts.push(key + ': ' + context[key]);
  }
  return parts.join('\n').slice(0, 4000);
}

/* Map an upstream HTTP status to an actionable hint (no secret/body leakage). */
function hintFor(status) {
  if (status === 401 || status === 403) return 'HTTP ' + status + ' — check the provider API key.';
  if (status === 404) return 'HTTP 404 — check the model name (GEMINI_MODEL).';
  if (status === 429) return 'HTTP 429 — provider quota/rate limit exceeded.';
  return 'Upstream HTTP ' + status + ' — check the provider key and model.';
}

/* ---- safe upstream diagnostics (server-side only) ----
   Logs the upstream HTTP status, Google's structured error code/status, a
   SANITIZED message and the model. NEVER logs keys, auth headers or the full
   client request. Long token-like strings are redacted. */
function sanitizeMsg(s, max) {
  if (typeof s !== 'string') return '';
  return s.slice(0, max || 160).replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]');
}
function logUpstreamDiag(info) {
  try { console.warn('[ai-suggest]', JSON.stringify(info)); } catch (e) { /* never throw on logging */ }
}
function googleErrInfo(data) {
  const e = data && data.error ? data.error : null;
  return {
    googleCode: e && typeof e.code === 'number' ? e.code : undefined,
    googleStatus: e && typeof e.status === 'string' ? sanitizeMsg(e.status, 40) : undefined,
    message: sanitizeMsg(e && e.message, 160)
  };
}
/* Extract answer text from a GenerateContent response. Newer Gemini 3.x
   models can return multiple parts (incl. 'thought' parts); concatenate the
   non-thought text parts. */
function extractGeminiText(data) {
  const parts = data && data.candidates && data.candidates[0] &&
    data.candidates[0].content && data.candidates[0].content.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(function (pt) { return pt && typeof pt.text === 'string' && !pt.thought; })
    .map(function (pt) { return pt.text.trim(); })
    .filter(Boolean)
    .join(' ')
    .slice(0, 1200);
}

module.exports = async function handler(req, res) {
  if (!req || req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { ok: false, error: 'Method not allowed.' });
  }

  // Defense-in-depth (NOT a substitute for edge rate limiting): reject obvious
  // cross-origin browser calls. Requests with no Origin/Referer (curl, server) pass.
  try {
    const headers = req.headers || {};
    const origin = headers.origin || headers.Origin;
    const referer = headers.referer || headers.Referer;
    const host = headers.host || headers.Host;
    const src = origin || referer;
    if (src && host) {
      let srcHost = '';
      try { srcHost = new URL(src).host; } catch (e) { srcHost = ''; }
      if (srcHost && srcHost !== host) {
        return json(res, 403, { ok: false, error: 'Cross-origin request rejected.' });
      }
    }
  } catch (e) { /* fail-open on header parsing edge cases; rate limit is the real control */ }

  if (!isEnabled() || !hasKey()) {
    return json(res, 501, { ok: false, mode: 'fallback', error: 'AI suggestions are disabled on this deployment.' });
  }

  // Enforce body-size cap for BOTH string and already-parsed object bodies.
  if (typeof req.body === 'string' && utf8Bytes(req.body) > MAX_BODY_BYTES) {
    return json(res, 413, { ok: false, error: 'Request too large.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { return json(res, 400, { ok: false, error: 'Invalid JSON.' }); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json(res, 400, { ok: false, error: 'Invalid request body.' });
  }
  // object-body size check on the serialized payload (bypass guard)
  try {
    if (utf8Bytes(JSON.stringify(body)) > MAX_BODY_BYTES) {
      return json(res, 413, { ok: false, error: 'Request too large.' });
    }
  } catch (e) {
    return json(res, 400, { ok: false, error: 'Invalid request body.' });
  }

  // kind allowlist
  const kind = typeof body.kind === 'string' ? cleanStr(body.kind, MAX_KIND_CHARS).toLowerCase().trim() : '';
  if (!ALLOWED_KINDS.has(kind)) {
    return json(res, 400, { ok: false, error: 'Unsupported suggestion kind.' });
  }

  // context structure must be an object (not array/primitive)
  if (body.context != null && (typeof body.context !== 'object' || Array.isArray(body.context))) {
    return json(res, 400, { ok: false, error: 'Invalid context structure.' });
  }
  const context = sanitizeContext(body.context);

  const userPrompt = buildUserPrompt(kind, context);
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS) || UPSTREAM_TIMEOUT_MS;

  const googleKey = process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  try {
    if (googleKey) {
      // gemini-2.0-flash was retired (June 1, 2026). Use a current, stable,
      // billing-not-required model. Override with GEMINI_MODEL (e.g. gemini-3.8-flash
      // for higher-quality prose).
      const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      let r;
      try {
        r = await postJson('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': googleKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { maxOutputTokens: 512 }
          })
        }, timeoutMs);
      } catch (e) {
        const aborted = e && (e.name === 'AbortError' || e.code === 'ABORT_ERR');
        logUpstreamDiag(Object.assign({ provider: 'google', model, timedOut: aborted }, aborted ? {} : googleErrInfo(null)));
        throw e;
      }
      if (!r.ok) {
        logUpstreamDiag(Object.assign({ provider: 'google', model, upstreamStatus: r.status, timedOut: false }, googleErrInfo(r.data)));
        return json(res, 502, { ok: false, mode: 'fallback', error: 'Upstream AI error.', hint: hintFor(r.status) });
      }
      const text = extractGeminiText(r.data);
      if (!text) {
        logUpstreamDiag({ provider: 'google', model, upstreamStatus: r.status, timedOut: false, note: 'no text part in response' });
        return json(res, 502, { ok: false, mode: 'fallback', error: 'Empty AI response.' });
      }
      return json(res, 200, { ok: true, mode: 'ai', provider: 'google', model: model, text: text });
    }

    if (anthropicKey) {
      const r = await postJson('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 300, system: SYSTEM_PROMPT, messages: [{ role: 'user', content: userPrompt }] })
      }, timeoutMs);
      if (!r.ok) return json(res, 502, { ok: false, mode: 'fallback', error: 'Upstream AI error.' });
      const text = r.data && r.data.content && r.data.content[0] && r.data.content[0].text ? r.data.content[0].text.trim().slice(0, 1200) : '';
      if (!text) return json(res, 502, { ok: false, mode: 'fallback', error: 'Empty AI response.' });
      return json(res, 200, { ok: true, mode: 'ai', provider: 'anthropic', text: text });
    }

    const r = await postJson('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + openaiKey },
      body: JSON.stringify({ model: 'gpt-4o-mini', max_tokens: 300, messages: [ { role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: userPrompt } ] })
    }, timeoutMs);
    if (!r.ok) return json(res, 502, { ok: false, mode: 'fallback', error: 'Upstream AI error.' });
    const text = r.data && r.data.choices && r.data.choices[0] && r.data.choices[0].message && r.data.choices[0].message.content
      ? r.data.choices[0].message.content.trim().slice(0, 1200) : '';
    if (!text) return json(res, 502, { ok: false, mode: 'fallback', error: 'Empty AI response.' });
    return json(res, 200, { ok: true, mode: 'ai', provider: 'openai', text: text });
  } catch (e) {
    const aborted = e && (e.name === 'AbortError' || e.code === 'ABORT_ERR');
    return json(res, aborted ? 504 : 502, { ok: false, mode: 'fallback', error: aborted ? 'Upstream AI timed out.' : 'AI request failed.' });
  }
};

module.exports._internal = { ALLOWED_KINDS, sanitizeContext, isEnabled, hasKey, MAX_BODY_BYTES, FIELD_LIMITS, utf8Bytes, extractGeminiText, sanitizeMsg, googleErrInfo };
