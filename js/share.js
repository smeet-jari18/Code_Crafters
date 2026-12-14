/* ==========================================================================
   BriefReady — Stateless URL-Fragment Share Codec (#br1.<codec>.<base64url>)
   No database. No server calls. Strictly validated plain-text full snapshots
   (request up to 50k chars, replies, manual edits, and explicit exclusions).
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};

  var PREFIX = '#br1.';
  var PREFIX2 = '#br2.';
  var MAX_URL_LENGTH = 8000;
  var MAX_REQUEST_CHARS = 50000;
  var MAX_REPLIES_TOTAL_CHARS = 50000;
  var MAX_REPLIES_COUNT = 30;
  var MAX_DECODED_BYTES = 128000;

  var ALLOWED_EDIT_KEYS = [
    'overview',
    'audience',
    'look_and_feel',
    'timeline',
    'budget',
    'hosting',
    'approval'
  ];

  function bytesToBase64Url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return global.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(str) {
    if (!/^[A-Za-z0-9_-]+$/.test(str)) {
      throw new Error('Malformed base64url token.');
    }
    var padded = str.replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) padded += '=';
    var bin = global.atob(padded);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function supportsDeflate() {
    return typeof global.CompressionStream === 'function' && typeof global.DecompressionStream === 'function';
  }

  function compressBytes(bytes) {
    var cs = new global.CompressionStream('deflate-raw');
    var writer = cs.writable.getWriter();
    writer.write(bytes).catch(function () {});
    writer.close().catch(function () {});
    return new Response(cs.readable).arrayBuffer().then(function (buf) {
      return new Uint8Array(buf);
    });
  }

  function decompressBytes(bytes) {
    var ds = new global.DecompressionStream('deflate-raw');
    var writer = ds.writable.getWriter();
    writer.write(bytes).catch(function () {});
    writer.close().catch(function () {});
    return new Response(ds.readable).arrayBuffer().then(function (buf) {
      if (buf.byteLength > MAX_DECODED_BYTES) {
        throw new Error('Shared payload exceeds safety size limit.');
      }
      return new Uint8Array(buf);
    });
  }

  function sanitizeEdits(rawEdits) {
    var out = {};
    if (!rawEdits || typeof rawEdits !== 'object') return out;
    for (var i = 0; i < ALLOWED_EDIT_KEYS.length; i++) {
      var k = ALLOWED_EDIT_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(rawEdits, k) && typeof rawEdits[k] === 'string') {
        var trimmed = rawEdits[k].trim().slice(0, 500);
        if (trimmed) out[k] = trimmed;
      }
    }
    return out;
  }

  function sanitizeReplies(rawReplies) {
    var out = [];
    if (!Array.isArray(rawReplies)) return out;
    var used = 0;
    for (var i = 0; i < rawReplies.length && out.length < MAX_REPLIES_COUNT; i++) {
      var r = rawReplies[i];
      var txt = '';
      var id = 'reply-' + (out.length + 1);
      var label = '';
      if (typeof r === 'string') {
        txt = r;
      } else if (r && typeof r === 'object' && typeof r.text === 'string') {
        txt = r.text;
        if (typeof r.id === 'string' && r.id.trim()) id = r.id.trim().slice(0, 40);
        if (typeof r.label === 'string' && r.label.trim()) label = r.label.trim().slice(0, 80);
      }
      if (!txt || !txt.trim()) continue;
      var remaining = MAX_REPLIES_TOTAL_CHARS - used;
      if (remaining <= 0) break;
      var sliced = txt.slice(0, remaining);
      used += sliced.length;
      var entry = { id: id, text: sliced };
      if (label) entry.label = label;
      out.push(entry);
    }
    return out;
  }

  function sanitizeExclusions(rawExcl) {
    if (!Array.isArray(rawExcl)) return [];
    return rawExcl.slice(0, 24).map(function (ex) {
      if (!ex || typeof ex !== 'object') return null;
      var label = typeof ex.label === 'string' ? ex.label.trim().slice(0, 120) : '';
      if (!label) return null;
      var quote = '';
      if (typeof ex.quote === 'string') {
        quote = ex.quote.trim().slice(0, 240);
      } else if (Array.isArray(ex.evidence) && ex.evidence[0] && typeof ex.evidence[0].quote === 'string') {
        quote = ex.evidence[0].quote.trim().slice(0, 240);
      }
      var item = { label: label, quote: quote };
      if (typeof ex.dimension === 'string' && ex.dimension.trim()) item.dimension = ex.dimension.trim().slice(0, 40);
      if (typeof ex.topicKey === 'string' && ex.topicKey.trim()) item.topicKey = ex.topicKey.trim().slice(0, 60);
      var line = (typeof ex.line === 'number' && isFinite(ex.line) && ex.line > 0)
        ? Math.floor(ex.line)
        : (Array.isArray(ex.evidence) && ex.evidence[0] && typeof ex.evidence[0].line === 'number' ? Math.floor(ex.evidence[0].line) : 0);
      if (line > 0) item.line = line;
      return item;
    }).filter(Boolean);
  }

  function sanitizeResolutions(rawRes) {
    var out = {};
    if (!rawRes || typeof rawRes !== 'object') return out;
    var keys = Object.keys(rawRes).slice(0, 24);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof rawRes[k] === 'string' && rawRes[k].trim()) {
        out[k.slice(0, 60)] = rawRes[k].trim().slice(0, 80);
      }
    }
    return out;
  }

  function extractDimFromSnap(snapshot, edits, key) {
    var dr = snapshot && Array.isArray(snapshot.dimensionResults)
      ? snapshot.dimensionResults.find(function (d) { return d.key === key; })
      : null;
    var manual = edits && edits[key];
    if (manual && manual.trim()) {
      return { value: manual.trim(), quote: dr && dr.primaryQuote ? dr.primaryQuote : '', status: 'edited' };
    }
    if (dr && dr.status === 'confirmed') {
      return { value: dr.primaryLabel || dr.primaryQuote, quote: dr.primaryQuote || '', status: 'confirmed' };
    }
    if (dr && dr.status === 'unclear') {
      return { value: 'To be confirmed', quote: (dr.unclearQuotes || []).join(', '), status: 'unclear' };
    }
    return { value: 'To be confirmed', quote: '', status: 'missing' };
  }

  function extractDeliverablesFromSnap(snapshot) {
    var deliverables = [];
    if (!snapshot || !Array.isArray(snapshot.confirmedFindings)) return deliverables;
    snapshot.confirmedFindings.forEach(function (f) {
      if (f.dimension === 'deliverables' || f.dimension === 'features' || f.topicKey === 'pages_count') {
        deliverables.push({
          title: String(f.label || '').slice(0, 120),
          quote: f.evidence && f.evidence[0] ? String(f.evidence[0].quote || '').slice(0, 240) : ''
        });
      }
    });
    return deliverables.slice(0, 12);
  }

  function buildPayload(project, snapshot, checklistItems) {
    var edits = sanitizeEdits(project && project.draftEdits);
    var isAgreed = Boolean(project && project.statusOverride === 'agreed');
    var requestText = project && typeof project.requestText === 'string'
      ? project.requestText.slice(0, MAX_REQUEST_CHARS)
      : '';
    var replies = sanitizeReplies(project && project.replies);
    var exclusions = sanitizeExclusions(snapshot && snapshot.excludedFindings);
    var resolutions = sanitizeResolutions(project && project.resolutions);

    var checklist = (checklistItems || []).slice(0, 14).map(function (c) {
      return {
        label: String(c.label || '').slice(0, 80),
        confirmed: Boolean(c.confirmed)
      };
    });

    var payload = {
      v: 1,
      id: String((project && project.id) || '').slice(0, 40),
      title: String((project && project.title) || 'Project brief').slice(0, 90),
      stamp: isAgreed ? 'AGREED' : 'DRAFT',
      expiresAt: (function () {
        var ex = project.shareExpiresAt;
        return (typeof ex === 'number' && ex > 0) ? ex : null;
      })(),
      date: '6 Dec 2026',
      score: snapshot ? snapshot.score : 0,
      total: 9,
      overview: String(edits.overview || (project && project.subtitle ? (project.title + ' — ' + project.subtitle + '.') : ('A ' + String((project && project.title) || 'project').toLowerCase() + ' brief prepared from client messages.'))).slice(0, 400),
      deliverables: extractDeliverablesFromSnap(snapshot).slice(0, 10),
      audience: extractDimFromSnap(snapshot, edits, 'audience'),
      style: extractDimFromSnap(snapshot, edits, 'look_and_feel'),
      timeline: extractDimFromSnap(snapshot, edits, 'timeline'),
      budget: extractDimFromSnap(snapshot, edits, 'budget'),
      hosting: extractDimFromSnap(snapshot, edits, 'hosting'),
      approval: extractDimFromSnap(snapshot, edits, 'approval'),
      checklist: checklist,
      /* Full reproducible client state */
      request: requestText,
      replies: replies,
      edits: edits,
      exclusions: exclusions
    };

    if (Object.keys(resolutions).length > 0) {
      payload.resolutions = resolutions;
    }
    return payload;
  }

  function validatePayload(obj) {
    if (!obj || typeof obj !== 'object' || obj.v !== 1) return null;
    if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
    var cleanStr = function (v, max) {
      return typeof v === 'string' ? v.slice(0, max || 300) : '';
    };
    var cleanDim = function (d) {
      if (!d || typeof d !== 'object') return { value: 'To be confirmed', quote: '', status: 'missing' };
      return {
        value: cleanStr(d.value, 240) || 'To be confirmed',
        quote: cleanStr(d.quote, 260),
        status: ['confirmed', 'unclear', 'missing', 'edited'].indexOf(d.status) !== -1 ? d.status : 'missing'
      };
    };
    var delivs = Array.isArray(obj.deliverables) ? obj.deliverables.slice(0, 16).map(function (item) {
      return {
        title: cleanStr(item && item.title, 120),
        quote: cleanStr(item && item.quote, 240)
      };
    }).filter(function (d) { return d.title; }) : [];

    var checks = Array.isArray(obj.checklist) ? obj.checklist.slice(0, 18).map(function (c) {
      return {
        label: cleanStr(c && c.label, 100),
        confirmed: Boolean(c && c.confirmed)
      };
    }).filter(function (c) { return c.label; }) : [];

    var request = typeof obj.request === 'string' ? obj.request.slice(0, MAX_REQUEST_CHARS) : '';
    var replies = sanitizeReplies(obj.replies);
    var edits = sanitizeEdits(obj.edits);
    var exclusions = sanitizeExclusions(obj.exclusions);
    var resolutions = sanitizeResolutions(obj.resolutions);

    var out = {
      v: 1,
      id: cleanStr(obj.id, 48),
      title: cleanStr(obj.title, 100),
      stamp: obj.stamp === 'AGREED' ? 'AGREED' : 'DRAFT',
      expiresAt: (typeof obj.expiresAt === 'number' && obj.expiresAt > 0) ? Math.floor(obj.expiresAt) : null,
      date: cleanStr(obj.date, 32) || '6 Dec 2026',
      score: Math.max(0, Math.min(9, parseInt(obj.score, 10) || 0)),
      total: 9,
      overview: cleanStr(obj.overview, 500),
      deliverables: delivs,
      audience: cleanDim(obj.audience),
      style: cleanDim(obj.style),
      timeline: cleanDim(obj.timeline),
      budget: cleanDim(obj.budget),
      hosting: cleanDim(obj.hosting),
      approval: cleanDim(obj.approval),
      checklist: checks,
      request: request,
      replies: replies,
      edits: edits,
      exclusions: exclusions
    };
    if (Object.keys(resolutions).length > 0) {
      out.resolutions = resolutions;
    }
    return out;
  }

  /**
   * Re-runs Analyzer merge on full-state shared payloads so the read-only view
   * always shows the freshly merged score, dimensions, exclusions, and edits.
   * Legacy payloads (without `request`) pass through safely unchanged.
   */
  function hydratePayload(payload, analyzer) {
    if (!payload || typeof payload !== 'object') return payload;
    var replies = Array.isArray(payload.replies) ? payload.replies : [];
    var edits = sanitizeEdits(payload.edits);
    var hasRequest = typeof payload.request === 'string' && payload.request.trim().length > 0;
    var hasReplies = replies.length > 0;

    if (!hasRequest || !analyzer || typeof analyzer.analyze !== 'function') {
      return Object.assign({}, payload, {
        edits: edits,
        replies: replies,
        exclusions: sanitizeExclusions(payload.exclusions),
        mergedReplies: hasReplies,
        replyCount: replies.length,
        baseScore: payload.score
      });
    }

    var baseSnap = analyzer.analyze({
      requestText: payload.request,
      replies: [],
      resolutions: {}
    });
    var mergedSnap = analyzer.analyze({
      requestText: payload.request,
      replies: replies,
      resolutions: payload.resolutions || {}
    });

    var freshExclusions = sanitizeExclusions(mergedSnap.excludedFindings);
    var mergedExclusions = freshExclusions.length > 0
      ? freshExclusions
      : sanitizeExclusions(payload.exclusions);

    var freshDelivs = extractDeliverablesFromSnap(mergedSnap);

    // Build updated checklist rows from merged snapshot if present or retain sender labels
    var dimMap = {};
    (mergedSnap.dimensionResults || []).forEach(function (d) {
      dimMap[d.key] = d.status === 'confirmed';
    });
    var freshChecklist = Array.isArray(payload.checklist) && payload.checklist.length > 0
      ? payload.checklist.map(function (c) {
        var lbl = String(c.label || '');
        var low = lbl.toLowerCase();
        var confirmed = Boolean(c.confirmed);
        if (low.indexOf('deliverable') !== -1 || low.indexOf('page') !== -1) confirmed = confirmed || Boolean(dimMap.deliverables);
        else if (low.indexOf('audience') !== -1) confirmed = confirmed || Boolean(dimMap.audience || edits.audience);
        else if (low.indexOf('style') !== -1 || low.indexOf('look') !== -1 || low.indexOf('brand') !== -1) confirmed = confirmed || Boolean(dimMap.look_and_feel || edits.look_and_feel);
        else if (low.indexOf('time') !== -1 || low.indexOf('deadline') !== -1 || low.indexOf('launch') !== -1) confirmed = confirmed || Boolean(dimMap.timeline || edits.timeline);
        else if (low.indexOf('budget') !== -1 || low.indexOf('cost') !== -1) confirmed = confirmed || Boolean(dimMap.budget || edits.budget);
        else if (low.indexOf('host') !== -1 || low.indexOf('domain') !== -1 || low.indexOf('platform') !== -1) confirmed = confirmed || Boolean(dimMap.hosting || edits.hosting);
        else if (low.indexOf('approv') !== -1 || low.indexOf('sign') !== -1) confirmed = confirmed || Boolean(dimMap.approval || edits.approval);
        return { label: lbl, confirmed: confirmed };
      })
      : (mergedSnap.dimensionResults || []).map(function (d) {
        return { label: d.label, confirmed: d.status === 'confirmed' || Boolean(edits[d.key]) };
      });

    return Object.assign({}, payload, {
      score: mergedSnap.score,
      baseScore: baseSnap.score,
      overview: edits.overview || payload.overview,
      overviewEdited: Boolean(edits.overview),
      deliverables: freshDelivs.length > 0 ? freshDelivs : payload.deliverables,
      audience: extractDimFromSnap(mergedSnap, edits, 'audience'),
      style: extractDimFromSnap(mergedSnap, edits, 'look_and_feel'),
      timeline: extractDimFromSnap(mergedSnap, edits, 'timeline'),
      budget: extractDimFromSnap(mergedSnap, edits, 'budget'),
      hosting: extractDimFromSnap(mergedSnap, edits, 'hosting'),
      approval: extractDimFromSnap(mergedSnap, edits, 'approval'),
      checklist: freshChecklist,
      edits: edits,
      replies: replies,
      exclusions: mergedExclusions,
      mergedReplies: hasReplies,
      replyCount: replies.length,
      rehydrated: true
    });
  }

  function encode(payload) {
    var json = JSON.stringify(payload);
    var encoder = new global.TextEncoder();
    var bytes = encoder.encode(json);
    var baseUrl = global.location.href.split('#')[0];

    var makePlain = function () {
      var hash = PREFIX + 'p.' + bytesToBase64Url(bytes);
      var full = baseUrl + hash;
      if (full.length > MAX_URL_LENGTH) {
        return { ok: false, error: 'Share link exceeds the 8,000-character safety limit. Copy as Markdown instead.', length: full.length };
      }
      return { ok: true, hash: hash, url: full, codec: 'p', length: full.length };
    };

    if (supportsDeflate()) {
      return compressBytes(bytes).then(function (compressed) {
        var useDeflate = compressed.length < bytes.length;
        var hash = PREFIX + (useDeflate ? 'd.' + bytesToBase64Url(compressed) : 'p.' + bytesToBase64Url(bytes));
        var full = baseUrl + hash;
        if (full.length > MAX_URL_LENGTH) {
          return { ok: false, error: 'Share link exceeds the 8,000-character safety limit. Copy as Markdown instead.', length: full.length };
        }
        return { ok: true, hash: hash, url: full, codec: useDeflate ? 'd' : 'p', length: full.length };
      }).catch(function () {
        return makePlain();
      });
    }

    return Promise.resolve(makePlain());
  }

  function decode(hash) {
    if (typeof hash !== 'string' || hash.indexOf(PREFIX) !== 0) {
      return Promise.resolve({ ok: false, error: 'Not a BriefReady share link.' });
    }
    if (hash.length > MAX_URL_LENGTH + 200) {
      return Promise.resolve({ ok: false, error: 'Shared link is too long to decode safely.' });
    }
    var rest = hash.slice(PREFIX.length);
    var dotIdx = rest.indexOf('.');
    if (dotIdx !== 1) {
      return Promise.resolve({ ok: false, error: 'Unrecognized share link format.' });
    }
    var codec = rest.charAt(0);
    var token = rest.slice(2);
    if (!token) {
      return Promise.resolve({ ok: false, error: 'Share link payload is empty.' });
    }

    try {
      var rawBytes = base64UrlToBytes(token);
      var bytesPromise;
      if (codec === 'p') {
        if (rawBytes.byteLength > MAX_DECODED_BYTES) {
          return Promise.resolve({ ok: false, error: 'Shared payload exceeds safety size limit.' });
        }
        bytesPromise = Promise.resolve(rawBytes);
      } else if (codec === 'd') {
        if (!supportsDeflate()) {
          return Promise.resolve({ ok: false, error: 'This browser cannot decode compressed share links. Ask the sender to copy the brief as Markdown.' });
        }
        bytesPromise = decompressBytes(rawBytes);
      } else {
        return Promise.resolve({ ok: false, error: 'Unsupported share link version or codec.' });
      }

      return bytesPromise.then(function (decodedBytes) {
        var text = new global.TextDecoder('utf-8', { fatal: true }).decode(decodedBytes);
        var parsed = JSON.parse(text);
        var valid = validatePayload(parsed);
        if (!valid) {
          return { ok: false, error: 'This share link appears damaged or incomplete.' };
        }
        return { ok: true, payload: valid };
      }).catch(function () {
        return { ok: false, error: 'Could not decode this share link. It may have been truncated when copied.' };
      });
    } catch (err) {
      return Promise.resolve({ ok: false, error: 'Malformed share link.' });
    }
  }

  /* Decodes either #br1 (plain) or #br2 (encrypted) links.
     For #br2 without a passphrase, resolves { ok:false, code:'NEEDS_PASSPHRASE' }. */
  function decodeAny(hash, passphrase) {
    if (typeof hash === 'string' && hash.indexOf(PREFIX2) === 0) {
      var C = NS.Crypto;
      if (!C) return Promise.resolve({ ok: false, error: 'Encrypted share links are not supported in this build.' });
      return C.decryptToken(hash, passphrase || '').then(function (res) {
        if (!res.ok) return res;
        var valid = validatePayload(res.payload);
        if (!valid) return { ok: false, code: 'MALFORMED', error: 'This share link appears damaged or incomplete.' };
        return { ok: true, payload: valid, encrypted: true };
      });
    }
    return decode(hash).then(function (res) {
      if (res.ok) res.encrypted = false;
      return res;
    });
  }

  NS.Share = {
    PREFIX: PREFIX,
    MAX_URL_LENGTH: MAX_URL_LENGTH,
    MAX_REQUEST_CHARS: MAX_REQUEST_CHARS,
    buildPayload: buildPayload,
    validatePayload: validatePayload,
    hydratePayload: hydratePayload,
    encode: encode,
    decode: decode,
    decodeAny: decodeAny,
    PREFIX2: PREFIX2
  };
})(window);
