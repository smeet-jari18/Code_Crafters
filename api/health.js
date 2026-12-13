/* ==========================================================================
   BriefReady — Read-Only Health Check Endpoint (Vercel Serverless Function)
   Returns runtime status & architecture metadata. Zero storage, zero cookies,
   zero user data — all client briefs remain strictly local in the browser.
   ========================================================================== */

'use strict';

module.exports = function handler(req, res) {
  var method = (req && req.method ? String(req.method) : 'GET').toUpperCase();

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (method !== 'GET' && method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed. Read-only endpoint.' }));
    return;
  }

  var payload = {
    ok: true,
    service: 'briefready',
    version: '1.3.0',
    mode: 'local-first',
    storage: 'none',
    persistence: 'client-side (browser localStorage only)',
    readOnly: true,
    healthCheckExternalCalls: false,
    optionalAiSuggestion: 'available only when AI_SUGGEST_ENABLED + a provider key are set, and the user consents',
    timestamp: new Date().toISOString()
  };

  res.statusCode = 200;
  if (method === 'HEAD') {
    res.end();
    return;
  }
  res.end(JSON.stringify(payload));
};
