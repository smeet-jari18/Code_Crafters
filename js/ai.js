/* ==========================================================================
   BriefReady — Human-in-the-loop AI suggestion mode (Improvement R3-2)
   Suggests *wording* for brief sections / questions. Suggestions are never
   facts: they are labeled "AI suggestion" and only enter the brief when the
   user explicitly accepts them (as user-edited text).
   Two modes:
     - 'ai'      : POST /api/suggest (same-origin serverless proxy; needs a
                   server-side API key — see api/suggest.js)
     - 'fallback': deterministic, rule-based phrasing when no AI is available
   The rule engine stays the source of truth for Confirmed/Unclear/Missing.
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};
  var FETCH_TIMEOUT_MS = 20000;

  /* ---------- deterministic fallback phrasing ---------- */

  function fieldValue(ctx, key, fallback) {
    if (ctx && ctx.fields && ctx.fields[key] && ctx.fields[key].value && ctx.fields[key].value !== 'To be confirmed') {
      return ctx.fields[key].value;
    }
    return fallback;
  }

  function fallbackSuggestion(kind, ctx) {
    var title = (ctx && ctx.title) ? ctx.title : 'this project';
    if (kind === 'overview') {
      var deliverables = (ctx && ctx.deliverables && ctx.deliverables.length)
        ? ctx.deliverables.map(function (d) { return d.title ? d.title.toLowerCase() : d; }).join(', ')
        : 'the agreed deliverables';
      return 'This brief covers ' + deliverables + ' for ' + title + ', based on the client’s written messages. ' +
        'Confirmed points quote the source directly; open decisions are marked “To be confirmed” pending written answers.';
    }
    if (kind === 'audience') {
      return 'Audience and success goal: ' + fieldValue(ctx, 'audience', 'to be confirmed with the client (who is this built for, and what outcome defines success?)') + '.';
    }
    if (kind === 'look_and_feel') {
      return 'Visual direction: ' + fieldValue(ctx, 'look_and_feel', 'to be confirmed — ask the client for two reference sites or brand guidance') + '.';
    }
    if (kind === 'timeline') {
      return 'Timeline: ' + fieldValue(ctx, 'timeline', 'to be confirmed — request a concrete target date rather than relative wording') + '.';
    }
    if (kind === 'budget') {
      return 'Budget: ' + fieldValue(ctx, 'budget', 'to be confirmed — a written range prevents later scope disputes') + '.';
    }
    if (kind === 'hosting') {
      return 'Hosting and platform: ' + fieldValue(ctx, 'hosting', 'to be confirmed — confirm domain ownership and hosting preferences') + '.';
    }
    if (kind === 'approval') {
      return 'Approval and “done”: ' + fieldValue(ctx, 'approval', 'to be confirmed — confirm who signs off and how many revision rounds are included') + '.';
    }
    if (kind === 'question') {
      var q = (ctx && ctx.question) ? ctx.question : 'Could you clarify this point in writing?';
      return 'To keep the brief accurate, ' + q.charAt(0).toLowerCase() + q.slice(1).replace(/\?*$/, '?');
    }
    return 'Suggested wording is unavailable for this section.';
  }

  /* ---------- consent: server-backed AI is opt-in and revocable ---------- */
  function getConsent() {
    try { return global.localStorage.getItem('briefready:ai-consent'); } catch (e) { return null; }
  }
  function setConsent(v) {
    try {
      if (v == null) global.localStorage.removeItem('briefready:ai-consent');
      else global.localStorage.setItem('briefready:ai-consent', String(v));
    } catch (e) {}
  }

  /* ---------- AI mode (same-origin proxy) ---------- */

  function aiSuggestion(kind, ctx) {
    // Defense-in-depth: the server path is never used without explicit consent.
    if (getConsent() !== 'granted') return Promise.resolve({ ok: false });
    var controller = typeof global.AbortController === 'function' ? new global.AbortController() : null;
    // timeout stays active until the response BODY is consumed (see done()).
    var timeoutMs = global.__brAiTimeoutMs || FETCH_TIMEOUT_MS;
    var timer = controller ? global.setTimeout(function () { controller.abort(); }, timeoutMs) : null;
    function done(v) { if (timer) global.clearTimeout(timer); return v; }
    return global.fetch('/api/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: kind, context: ctx || {} }),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) return done({ ok: false });
      // keep the abort timer alive until res.json() settles
      return res.json().then(
        function (data) { return done(data); },
        function () { return done({ ok: false }); }
      );
    }).catch(function () {
      return done({ ok: false });
    });
  }

  /* Public: suggest(kind, ctx) → Promise<{ok:true, mode:'ai'|'fallback', text}> */
  function suggest(kind, ctx) {
    return aiSuggestion(kind, ctx).then(function (res) {
      if (res && res.ok && res.mode === 'ai' && typeof res.text === 'string' && res.text.trim()) {
        return { ok: true, mode: 'ai', text: res.text.trim().slice(0, 1200) };
      }
      return { ok: true, mode: 'fallback', text: fallbackSuggestion(kind, ctx) };
    }).catch(function () {
      return { ok: true, mode: 'fallback', text: fallbackSuggestion(kind, ctx) };
    });
  }

  NS.AI = {
    suggest: suggest,
    fallbackSuggestion: fallbackSuggestion,
    getConsent: getConsent,
    setConsent: setConsent
  };
})(typeof window !== 'undefined' ? window : globalThis);
