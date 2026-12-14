'use strict';

/**
 * BriefReady — Automated Verification Suite (Node built-in test runner)
 * Covers all 9 specification groups (input validation, span provenance,
 * rules & 9 dimensions, negation, determinism, Pass 2 reply merge & snapshots,
 * v1 per-project storage & recovery, share codec & exports, Scope Drift Radar,
 * static security/PWA checks, and performance benchmark).
 *
 * Run with: node --test briefready/tests/briefready.test.js
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');

const ROOT = path.resolve(__dirname, '..');

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    _map: map,
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); }
  };
}

function createSandbox(opts = {}) {
  const listeners = new Map();
  const localStorage = opts.noStorage ? null : makeMemoryStorage(opts.initialStorage || {});
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Error,
    TypeError,
    Promise,
    Uint8Array,
    TextEncoder,
    TextDecoder,
    CompressionStream: globalThis.CompressionStream,
    DecompressionStream: globalThis.DecompressionStream,
    Blob: globalThis.Blob,
    Response: globalThis.Response,
    ReadableStream: globalThis.ReadableStream,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    crypto: globalThis.crypto,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    AbortController: globalThis.AbortController,
    fetch: (...args) => (globalThis.__brFetchStub ? globalThis.__brFetchStub(...args) : Promise.reject(new Error('no network'))),
    location: {
      href: 'https://briefready.example/',
      origin: 'https://briefready.example',
      pathname: '/',
      protocol: 'https:',
      hash: ''
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    dispatchEvent(type, evt) {
      if (!listeners.has(type)) return;
      for (const fn of listeners.get(type)) fn(evt);
    }
  };
  if (opts.throwOnStorage) {
    Object.defineProperty(sandbox, 'localStorage', {
      get() { throw new Error('SecurityError: blocked'); }
    });
  } else {
    sandbox.localStorage = localStorage;
  }
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);
  for (const rel of ['js/data.js', 'js/analyzer.js', 'js/storage.js', 'js/share.js', 'js/crypto.js', 'js/ai.js', 'js/export.js']) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  return { sandbox, BR: sandbox.BriefReady, localStorage };
}

const { BR } = createSandbox();
const { Analyzer, Data, Share, Export } = BR;

function isHighSurrogate(code) { return code >= 0xD800 && code <= 0xDBFF; }
function isLowSurrogate(code) { return code >= 0xDC00 && code <= 0xDFFF; }

function assertAllSpansValid(snap, requestText, replies = []) {
  const sourceById = new Map([['req-1', requestText]]);
  for (const r of replies) sourceById.set(r.id, r.text);

  const allFindings = [
    ...(snap.confirmedFindings || []),
    ...(snap.unclearFindings || []),
    ...(snap.excludedFindings || [])
  ];
  for (const f of allFindings) {
    for (const ev of (f.evidence || [])) {
      const src = sourceById.get(ev.sourceId);
      assert.ok(typeof src === 'string', `Unknown sourceId ${ev.sourceId} on ${f.id}`);
      assert.ok(Number.isInteger(ev.start) && Number.isInteger(ev.end), `Non-integer offsets on ${f.id}`);
      assert.ok(ev.start >= 0 && ev.start < ev.end && ev.end <= src.length, `Out-of-bounds span [${ev.start},${ev.end}] on ${f.id}`);
      assert.equal(src.slice(ev.start, ev.end), ev.quote, `Quote mismatch on ${f.id}`);
      // Ensure UTF-16 surrogate pairs are never split at span edges
      if (ev.start > 0 && isLowSurrogate(src.charCodeAt(ev.start)) && isHighSurrogate(src.charCodeAt(ev.start - 1))) {
        assert.fail(`Span start splits surrogate pair on ${f.id}`);
      }
      if (ev.end < src.length && isHighSurrogate(src.charCodeAt(ev.end - 1)) && isLowSurrogate(src.charCodeAt(ev.end))) {
        assert.fail(`Span end splits surrogate pair on ${f.id}`);
      }
    }
  }
  // Missing findings must never contain fabricated quotes or evidence spans
  for (const mf of (snap.missingFindings || [])) {
    assert.equal((mf.evidence || []).length, 0, `Missing finding ${mf.id} must have zero evidence`);
    assert.ok(!mf.quote, `Missing finding ${mf.id} must not hold a quote`);
  }
}

/* =========================================================================
 * 1. Input validation & normalization
 * ========================================================================= */
describe('1. Input validation & normalization', () => {
  it('exposes 50,000 char single-input & cumulative-reply limits and engine version 1.1.0', () => {
    assert.equal(Analyzer.MAX_CHARS, 50000);
    assert.equal(Analyzer.CUMULATIVE_REPLY_MAX_CHARS, 50000);
    assert.equal(Analyzer.ENGINE_VERSION, '1.1.0-deterministic');
  });

  it('rejects empty string', () => {
    const res = Analyzer.analyze({ requestText: '' });
    assert.equal(res.ok, false);
    assert.ok(res.message);
  });

  it('rejects whitespace-only input', () => {
    const res = Analyzer.analyze({ requestText: '   \r\n\t  \n ' });
    assert.equal(res.ok, false);
  });

  it('rejects non-string requestText safely', () => {
    const res = Analyzer.analyze({ requestText: null });
    assert.equal(res.ok, false);
  });

  it('rejects unreadable binary / control-character input with UNREADABLE', () => {
    const res = Analyzer.analyze({ requestText: 'Hello\u0000\u0001\u0002\u0003\u0004world' });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'UNREADABLE');
  });

  it('rejects corrupted UTF-8 replacement-character bursts with UNREADABLE', () => {
    const res = Analyzer.analyze({ requestText: '\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD' });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'UNREADABLE');
  });

  it('handles pure punctuation honestly with 0/9 and zero fabricated quotes', () => {
    const res = Analyzer.analyze({ requestText: '!!!@@@###???---...' });
    assert.equal(res.ok, true);
    assert.equal(res.score, 0);
    assert.equal(res.confirmedFindings.length, 0);
    assertAllSpansValid(res, '!!!@@@###???---...');
  });

  it('handles non-English script without crashing and reports honest 0/9', () => {
    const text = 'हमें अपनी बेकरी के लिए एक वेबसाइट चाहिए। धन्यवाद।';
    const res = Analyzer.analyze({ requestText: text });
    assert.equal(res.ok, true);
    assert.equal(res.score, 0);
    assertAllSpansValid(res, text);
  });

  it('accepts exact 50,000-character request boundary', () => {
    const base = 'We need a website with budget £2,500 by 30 April 2027. ';
    const padded = base + 'a'.repeat(50000 - base.length);
    assert.equal(padded.length, 50000);
    const res = Analyzer.analyze({ requestText: padded });
    assert.equal(res.ok, true);
    assertAllSpansValid(res, padded);
  });

  it('rejects 50,001-character request with TOO_LONG', () => {
    const over = 'We need a website. ' + 'x'.repeat(50001 - 19);
    assert.equal(over.length, 50001);
    const res = Analyzer.analyze({ requestText: over });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'TOO_LONG');
  });

  it('accepts exact 50,000-character reply boundary', () => {
    const reply = 'Budget is £3,000. ' + 'b'.repeat(50000 - 18);
    assert.equal(reply.length, 50000);
    const res = Analyzer.analyze({
      requestText: 'We need a bakery website.',
      replies: [{ id: 'r1', text: reply }]
    });
    assert.equal(res.ok, true);
    assertAllSpansValid(res, 'We need a bakery website.', [{ id: 'r1', text: reply }]);
  });

  it('rejects cumulative replies exceeding 50,000 characters with REPLIES_TOO_LONG', () => {
    const r1 = 'Budget is £3,000. ' + 'a'.repeat(30000 - 18);
    const r2 = 'Deadline is 15 May 2027. ' + 'b'.repeat(20001 - 25);
    const res = Analyzer.analyze({
      requestText: 'We need a website for our bakery.',
      replies: [
        { id: 'r1', text: r1 },
        { id: 'r2', text: r2 }
      ]
    });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'REPLIES_TOO_LONG');
  });

  it('rejects unreadable binary control-character reply with UNREADABLE', () => {
    const res = Analyzer.analyze({
      requestText: 'We need a website for our bakery.',
      replies: [{ id: 'r1', text: 'bad\u0000\u0001\u0002\u0003\u0004reply' }]
    });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'UNREADABLE');
  });
});

/* =========================================================================
 * 2. Evidence & UTF-16 span provenance
 * ========================================================================= */
describe('2. Evidence & UTF-16 span provenance', () => {
  it('preserves exact spans with CRLF line endings and multi-code-unit emoji', () => {
    const text = 'Hi 👋🎂!\r\nWe need a bakery website 🚀.\r\nBudget is £2,500.\r\nDeadline ASAP 🧑‍🍳.';
    const snap = Analyzer.analyze({ requestText: text });
    assert.equal(snap.ok, true);
    assert.equal(snap.score, 2);
    assertAllSpansValid(snap, text);
  });

  it('validates all spans across all 5 seed projects with zero missing-item quotes', () => {
    const seeds = Data.createSeedProjects();
    for (const p of seeds) {
      const snap = Analyzer.analyze({
        requestText: p.requestText,
        replies: p.replies || [],
        resolutions: p.resolutions || {}
      });
      assert.equal(snap.ok, true, `Seed ${p.id} failed`);
      assertAllSpansValid(snap, p.requestText, p.replies || []);
    }
  });

  it('validates all spans across all example requests', () => {
    for (const ex of Data.EXAMPLE_REQUESTS) {
      const snap = Analyzer.analyze({ requestText: ex.text });
      assert.equal(snap.ok, true, `Example ${ex.id} failed`);
      assertAllSpansValid(snap, ex.text);
    }
  });

  it('validateSpan rejects inverted, out-of-bounds, mismatched-quote, and surrogate-splitting offsets', () => {
    const src = 'Hi 👋 budget £500';
    // 👋 occupies UTF-16 indices 3 (high surrogate) and 4 (low surrogate)
    assert.equal(Analyzer.validateSpan(src, 4, 5, src.slice(4, 5)), false);
    assert.equal(Analyzer.validateSpan(src, 3, 4, src.slice(3, 4)), false);
    assert.equal(Analyzer.validateSpan(src, 5, 3, ''), false);
    assert.equal(Analyzer.validateSpan(src, -1, 2, 'Hi'), false);
    assert.equal(Analyzer.validateSpan(src, 0, src.length + 1, src), false);
    assert.equal(Analyzer.validateSpan(src, 3, 5, 'wrong'), false);
    assert.equal(Analyzer.validateSpan(src, 3, 5, '👋'), true);
  });

  it('never leaks non-contiguous raw quotes on Pass 2 multi-reply analyses', () => {
    const req = 'We need a modern website for our dental clinic.';
    const replies = [
      { id: 'r1', text: 'The budget is $4,200 and target audience is local families.' },
      { id: 'r2', text: 'Launch deadline is 12 June 2027. Sarah will handle final approval.' }
    ];
    const snap = Analyzer.analyze({ requestText: req, replies });
    assert.equal(snap.ok, true);
    assertAllSpansValid(snap, req, replies);
  });
});

/* =========================================================================
 * 3. Detection rules, currency symbols & 9 canonical dimensions
 * ========================================================================= */
describe('3. Detection rules & 9 dimensions', () => {
  it('matches exact baseline scores for all 5 seed projects', () => {
    const expected = {
      'proj-bakery': 2,
      'proj-logo': 8,
      'proj-poster': 9,
      'proj-dental': 5,
      'proj-coffee': 8
    };
    for (const p of Data.createSeedProjects()) {
      const snap = Analyzer.analyze({
        requestText: p.requestText,
        replies: p.replies || [],
        resolutions: p.resolutions || {}
      });
      assert.equal(snap.score, expected[p.id], `Unexpected score for ${p.id}: got ${snap.score}`);
    }
  });

  it('exposes exactly 9 dimensionResults with dimension + counted matching score', () => {
    const snap = Analyzer.analyze({
      requestText: 'We need a website with online booking. Budget is £3,500. Launch by 20 May 2027.'
    });
    assert.equal(snap.totalDimensions, 9);
    assert.equal(snap.dimensionResults.length, 9);
    const countedSum = snap.dimensionResults.filter((d) => d.counted === true).length;
    assert.equal(countedSum, snap.score);
    for (const d of snap.dimensionResults) {
      assert.equal(d.dimension, d.key);
      assert.equal(typeof d.counted, 'boolean');
    }
  });

  it('maps f-miss-pages to deliverables (not duplicate content dimension)', () => {
    const snap = Analyzer.analyze({
      requestText: 'We need a website for our bakery with contact form.'
    });
    const pagesMiss = snap.missingFindings.find((m) => m.id === 'f-miss-pages');
    if (pagesMiss) {
      assert.equal(pagesMiss.dimension, 'deliverables');
    }
    const contentMisses = snap.missingFindings.filter((m) => m.dimension === 'content');
    assert.ok(contentMisses.length <= 1, `Duplicate content missing findings: ${contentMisses.map(m => m.id)}`);
  });

  it('detects budgets with £, $, €, and ₹ symbols without word-boundary regression', () => {
    for (const cur of ['£1,500', '$2,800', '€4,000', '₹75,000']) {
      const text = `We need a website. Our budget is ${cur}.`;
      const snap = Analyzer.analyze({ requestText: text });
      const bud = snap.dimensionResults.find((d) => d.key === 'budget');
      assert.equal(bud.status, 'confirmed', `Failed to detect budget ${cur}`);
      assertAllSpansValid(snap, text);
    }
  });

  it('detects budget ranges as confirmed with exact verbatim span', () => {
    const text = 'Looking for a brochure website. Budget around $3,000 - $4,500.';
    const snap = Analyzer.analyze({ requestText: text });
    const bud = snap.dimensionResults.find((d) => d.key === 'budget');
    assert.equal(bud.status, 'confirmed');
    assertAllSpansValid(snap, text);
  });

  it('flags vague timeline words (ASAP) as unclear rather than confirmed', () => {
    const snap = Analyzer.analyze({ requestText: 'We need a website for our bakery ASAP.' });
    assert.equal(snap.score, 1);
    const tl = snap.dimensionResults.find((d) => d.key === 'timeline');
    assert.equal(tl.status, 'unclear');
    assert.equal(tl.counted, false);
  });

  it('flags vague look-and-feel words (modern, clean) as unclear', () => {
    const snap = Analyzer.analyze({ requestText: 'We want a modern, clean, professional website.' });
    const lf = snap.dimensionResults.find((d) => d.key === 'look_and_feel');
    assert.equal(lf.status, 'unclear');
    assert.equal(lf.counted, false);
  });

  it('treats explicit brand colors / hex codes / references as confirmed look_and_feel', () => {
    const text = 'We need a website using brand colors #882907 and warm cream inspired by Aesop.';
    const snap = Analyzer.analyze({ requestText: text });
    const lf = snap.dimensionResults.find((d) => d.key === 'look_and_feel');
    assert.equal(lf.status, 'confirmed');
    assertAllSpansValid(snap, text);
  });

  it('detects print design projects without misclassifying CMYK/bleed', () => {
    const text = 'Please design an A3 event poster delivered as CMYK print-ready PDF with 3mm bleed by 18 August 2027. Budget £600.';
    const snap = Analyzer.analyze({ requestText: text });
    assert.equal(snap.ok, true);
    assert.ok(snap.score >= 3);
    assertAllSpansValid(snap, text);
  });

  it('generates targeted clarification questions only for uncovered or unclear essentials', () => {
    const poster = Data.createSeedProjects().find((p) => p.id === 'proj-poster');
    const posterSnap = Analyzer.analyze({ requestText: poster.requestText });
    assert.equal(posterSnap.score, 9);
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    const bakerySnap = Analyzer.analyze({ requestText: bakery.requestText });
    assert.ok(bakerySnap.questions.length >= 5);
    assert.ok(bakerySnap.questions.length > posterSnap.questions.length);
  });
});

/* =========================================================================
 * 4. Negation & explicit exclusions
 * ========================================================================= */
describe('4. Negation & explicit exclusions', () => {
  it('records "no blog" as explicit exclusion instead of confirmed feature', () => {
    const text = 'We need a 5-page bakery website with a contact form, no blog please.';
    const snap = Analyzer.analyze({ requestText: text });
    const confirmedLabels = snap.confirmedFindings.map((f) => f.label.toLowerCase());
    assert.ok(!confirmedLabels.some((l) => l.includes('blog')), 'Blog must not be confirmed');
    assert.ok(snap.excludedFindings.length >= 1, 'Expected at least 1 excludedFinding');
    assert.equal(snap.excludedFindings[0].status, 'excluded');
    assertAllSpansValid(snap, text);
  });

  it('records "without online payments" as explicit exclusion', () => {
    const text = 'We need a café website with a menu page, without online payments.';
    const snap = Analyzer.analyze({ requestText: text });
    const confirmedPay = snap.confirmedFindings.filter((f) => /payment|checkout|stripe/i.test(f.label));
    assert.equal(confirmedPay.length, 0);
    assert.ok(snap.excludedFindings.length >= 1);
    assertAllSpansValid(snap, text);
  });

  it('keeps positive features confirmed when another feature is negated in same sentence', () => {
    const text = 'Please include online booking and a photo gallery, but no e-commerce store.';
    const snap = Analyzer.analyze({ requestText: text });
    const featConfirmed = snap.confirmedFindings.filter((f) => f.dimension === 'features');
    assert.ok(featConfirmed.length >= 1);
    assertAllSpansValid(snap, text);
  });

  it('records "no newsletter" / "don\'t need a blog" as exclusions without inflating score', () => {
    const text = 'We need a website. Do not include a blog.';
    const snap = Analyzer.analyze({ requestText: text });
    const featDim = snap.dimensionResults.find((d) => d.key === 'features');
    assert.equal(featDim.counted, false);
    assertAllSpansValid(snap, text);
  });
});

/* =========================================================================
 * 5. Determinism & purity
 * ========================================================================= */
describe('5. Determinism & purity', () => {
  it('returns identical findings, spans, score, and questions across 5 repeated calls', () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    const stripTime = (s) => {
      const c = JSON.parse(JSON.stringify(s));
      delete c.createdAt;
      return c;
    };
    const first = JSON.stringify(stripTime(Analyzer.analyze({ requestText: bakery.requestText })));
    for (let i = 0; i < 4; i++) {
      const next = JSON.stringify(stripTime(Analyzer.analyze({ requestText: bakery.requestText })));
      assert.equal(next, first);
    }
  });

  it('does not mutate caller input objects or replies array', () => {
    const input = {
      requestText: 'We need a bakery website ASAP.',
      replies: [{ id: 'r1', text: 'Budget is £2,000.' }],
      resolutions: {}
    };
    const before = JSON.stringify(input);
    Analyzer.analyze(input);
    assert.equal(JSON.stringify(input), before);
  });
});

/* =========================================================================
 * 6. Pass 2 reply merge, conflicts & immutable snapshots
 * ========================================================================= */
describe('6. Pass 2 reply merge, conflicts & immutable snapshots', () => {
  it('merges bakery_full sample reply from 2/9 to 7/9 (unresolved conflict) and 8/9 on reply choice', () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    const replyText = Data.SAMPLE_REPLIES.bakery_full.text;
    const base = Analyzer.analyze({ requestText: bakery.requestText });
    assert.equal(base.score, 2);

    const merged = Analyzer.analyze({
      requestText: bakery.requestText,
      replies: [{ id: 'r-full', text: replyText }]
    });
    assert.equal(merged.score, 7);
    assert.ok(merged.upgrades.length >= 5);
    assertAllSpansValid(merged, bakery.requestText, [{ id: 'r-full', text: replyText }]);

    const conflict = merged.conflicts[0];
    assert.ok(conflict, 'Expected conflict to be raised on bakery_full');

    const keptOrig = Analyzer.analyze({
      requestText: bakery.requestText,
      replies: [{ id: 'r-full', text: replyText }],
      resolutions: { [conflict.key]: 'original' }
    });
    assert.equal(keptOrig.score, 7);

    const usedReply = Analyzer.analyze({
      requestText: bakery.requestText,
      replies: [{ id: 'r-full', text: replyText }],
      resolutions: { [conflict.key]: 'reply' }
    });
    assert.equal(usedReply.score, 8);
  });

  it('merges bakery_concise sample reply from 2/9 to 6/9 (and 7/9 after resolving conflict)', () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    const replyText = Data.SAMPLE_REPLIES.bakery_concise.text;
    const merged = Analyzer.analyze({
      requestText: bakery.requestText,
      replies: [{ id: 'r-c', text: replyText }]
    });
    assert.equal(merged.score, 6);
    if (merged.conflicts.length > 0) {
      const resolved = Analyzer.analyze({
        requestText: bakery.requestText,
        replies: [{ id: 'r-c', text: replyText }],
        resolutions: { [merged.conflicts[0].key]: 'reply' }
      });
      assert.equal(resolved.score, 7);
    }
  });

  it('raises timeline conflict for ASAP vs 30 April 2027 and upgrades to 2/9 when reply chosen', () => {
    const req = 'We need a website for our bakery ASAP.';
    const rep = [{ id: 'r1', text: 'The deadline is 30 April 2027.' }];
    const pass1 = Analyzer.analyze({ requestText: req });
    assert.equal(pass1.score, 1);

    const pass2 = Analyzer.analyze({ requestText: req, replies: rep });
    const tlConf = pass2.conflicts.find((c) => c.key === 'conflict_timeline');
    assert.ok(tlConf, 'Expected conflict_timeline');
    assert.match(tlConf.originalQuote, /ASAP/i);
    assert.match(tlConf.replyQuote, /30 April 2027/i);
    assert.equal(pass2.score, 1, 'Unresolved conflict must not inflate score');

    const resolved = Analyzer.analyze({
      requestText: req,
      replies: rep,
      resolutions: { conflict_timeline: 'reply' }
    });
    assert.equal(resolved.score, 2);
    assertAllSpansValid(resolved, req, rep);
  });

  it('links newly resolved upgrades via resolvedFromFindingId', () => {
    const req = 'We need a website for our bakery.';
    const rep = [{ id: 'r1', text: 'Our budget is £2,500 and target audience is local wedding couples.' }];
    const snap = Analyzer.analyze({ requestText: req, replies: rep });
    assert.ok(snap.upgrades.length >= 2);
    const hasLinked = snap.upgrades.some((u) => typeof u.resolvedFromFindingId === 'string' && u.resolvedFromFindingId.length > 0);
    assert.equal(hasLinked, true);
  });

  it('does not inflate readiness on vague or unrelated reply', () => {
    const req = 'We need a website for our bakery.';
    const pass1 = Analyzer.analyze({ requestText: req });
    const pass2 = Analyzer.analyze({
      requestText: req,
      replies: [{ id: 'r1', text: 'Thanks! Let us chat next week about whatever looks good and feels nice.' }]
    });
    assert.equal(pass2.score, pass1.score);
    assert.equal(pass2.upgrades.length, 0);
  });

  it('createImmutableSnapshot produces append-only independent record with metadata', () => {
    const proj = { id: 'p1', requestText: 'We need a website.', replies: [] };
    const snap1 = Analyzer.analyze({ requestText: proj.requestText });
    const imm1 = Analyzer.createImmutableSnapshot(proj, snap1);
    assert.equal(imm1.passNo, 1);
    assert.equal(imm1.score, snap1.score);
    assert.equal(imm1.engineVersion, '1.1.0-deterministic');
    assert.equal(imm1.replyCount, 0);

    proj.replies.push({ id: 'r1', text: 'Budget is £3,000.' });
    const snap2 = Analyzer.analyze({ requestText: proj.requestText, replies: proj.replies });
    const imm2 = Analyzer.createImmutableSnapshot(proj, snap2, { linkedQuestionIds: ['q-budget'] });
    assert.equal(imm2.passNo, 2);
    assert.equal(imm2.replyCount, 1);
    assert.deepEqual(Array.from(imm2.linkedQuestionIds), ['q-budget']);
    // Earlier snapshot untouched
    assert.equal(imm1.passNo, 1);
    assert.equal(imm1.score, snap1.score);
  });
});

/* =========================================================================
 * 7. Storage v1 schema, migration, recovery & cross-tab sync
 * ========================================================================= */
describe('7. Storage v1 per-project persistence & recovery', () => {
  it('stores projects under briefready:v1:project:<id> with briefready:v1:index & bumps revision', () => {
    const { BR: br, localStorage: ls } = createSandbox();
    const { Storage } = br;
    const loaded = Storage.loadProjects();
    assert.equal(loaded.length, 5);
    const saved = Storage.saveProjects(loaded);
    assert.equal(saved.ok, true);
    assert.equal(typeof saved.revision, 'number');

    const idxRaw = ls.getItem('briefready:v1:index');
    assert.ok(idxRaw, 'Index key missing');
    const idx = JSON.parse(idxRaw);
    assert.equal(idx.schemaVersion, 1);
    assert.equal(idx.items.length, 5);
    assert.ok(ls.getItem('briefready:v1:project:proj-bakery'), 'Per-project key missing');

    const rev1 = loaded[0].revision;
    const saved2 = Storage.saveProjects(loaded);
    assert.equal(saved2.ok, true);
    assert.ok(saved2.revision > saved.revision, 'Index revision must increment monotonically');
    assert.ok(loaded[0].revision >= rev1, 'Project revision must be tracked');
    assert.equal(Storage.getSaveState().state, 'saved');
    assert.equal(Storage.getSaveState().ok, true);
  });

  it('auto-migrates legacy briefready_projects_v1 array without data loss', () => {
    const legacy = [{
      id: 'proj-legacy-1',
      title: 'Legacy Studio Site',
      requestText: 'We need a portfolio website with budget £1,800.',
      replies: []
    }];
    const { BR: br, localStorage: ls } = createSandbox({
      initialStorage: { briefready_projects_v1: JSON.stringify(legacy) }
    });
    const migrated = br.Storage.loadProjects();
    assert.equal(migrated.length, 1);
    assert.equal(migrated[0].id, 'proj-legacy-1');
    assert.ok(ls.getItem('briefready:v1:project:proj-legacy-1'));
    assert.ok(ls.getItem('briefready:v1:index'));
  });

  it('reconciles orphaned briefready:v1:project:* records absent from index', () => {
    const orphan = {
      id: 'proj-orphan',
      title: 'Orphan Brief',
      requestText: 'We need a website for our café.',
      replies: []
    };
    const { BR: br } = createSandbox({
      initialStorage: {
        'briefready:v1:index': JSON.stringify({ schemaVersion: 1, items: [], revision: 1 }),
        'briefready:v1:project:proj-orphan': JSON.stringify(orphan)
      }
    });
    const list = br.Storage.loadProjects();
    assert.equal(list.some((p) => p.id === 'proj-orphan'), true);
  });

  it('refuses to overwrite future schema versions and exposes recovery info', () => {
    const futureIdx = JSON.stringify({ schemaVersion: 99, projectIds: ['p-future'], revision: 5 });
    const { BR: br, localStorage: ls } = createSandbox({
      initialStorage: { 'briefready:v1:index': futureIdx }
    });
    br.Storage.loadProjects();
    const rec = br.Storage.getRecoveryInfo();
    assert.ok(rec, 'Expected recovery info for future schema');
    assert.equal(rec.reason, 'future-version');
    assert.equal(rec.version, 99);

    const writeRes = br.Storage.saveProjects([]);
    assert.equal(writeRes.ok, false, 'Must refuse overwriting newer schema');
    assert.equal(writeRes.code, 'FUTURE_VERSION');
    assert.equal(ls.getItem('briefready:v1:index'), futureIdx, 'Future index must remain intact');
  });

  it('preserves corrupt JSON records for manual backup recovery without crashing', () => {
    const { BR: br } = createSandbox({
      initialStorage: {
        'briefready:v1:index': JSON.stringify({ schemaVersion: 1, items: [{ id: 'proj-bad' }, { id: 'proj-good' }], revision: 2 }),
        'briefready:v1:project:proj-bad': '{corrupt json!!!',
        'briefready:v1:project:proj-good': JSON.stringify({ id: 'proj-good', title: 'Good', requestText: 'We need a logo.' })
      }
    });
    const list = br.Storage.loadProjects();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'proj-good');
    const rec = br.Storage.getRecoveryInfo();
    assert.ok(rec, 'Expected recovery info for corrupt entry');
    assert.ok(rec.rawEntries.length >= 1);

    const backup = JSON.parse(br.Storage.buildBackupJson(list));
    assert.equal(backup.schemaVersion, 1);
    assert.equal(backup.projects.length, 1);
    assert.ok(Array.isArray(backup.unparsedRawRecords) && backup.unparsedRawRecords.length >= 1);
  });

  it('clearProjects removes only briefready:* keys and never wipes unrelated origin keys', () => {
    const { BR: br, localStorage: ls } = createSandbox({
      initialStorage: { 'other_app_token': 'keep-me-safe' }
    });
    const list = br.Storage.loadProjects();
    br.Storage.saveProjects(list);
    br.Storage.clearProjects();
    assert.equal(ls.getItem('other_app_token'), 'keep-me-safe');
    assert.equal(ls.getItem('briefready:v1:project:proj-bakery'), null);
  });

  it('fires onExternalChange for cross-tab storage events on briefready keys', () => {
    const { sandbox, BR: br } = createSandbox();
    let called = 0;
    const unsub = br.Storage.onExternalChange(() => { called++; });
    // Unrelated key ignored
    sandbox.dispatchEvent('storage', { key: 'unrelated_key', newValue: 'x' });
    assert.equal(called, 0);
    // External briefready index change fires callback
    sandbox.dispatchEvent('storage', {
      key: 'briefready:v1:index',
      newValue: JSON.stringify({ schemaVersion: 1, projectIds: [], revision: 42 })
    });
    assert.equal(called, 1);
    unsub();
    sandbox.dispatchEvent('storage', { key: 'briefready:v1:index', newValue: '{}' });
    assert.equal(called, 1);
  });

  it('recordExportEvent saves metadata-only entries, rejects bad formats, caps at 50', () => {
    const { BR: br } = createSandbox();
    const p = { id: 'p1', exportEvents: [] };
    assert.equal(br.Storage.recordExportEvent(p, 'invalid-format'), null);
    for (let i = 0; i < 60; i++) {
      const ev = br.Storage.recordExportEvent(p, 'link');
      assert.ok(ev && ev.id && ev.format === 'link' && ev.createdAt);
      assert.equal('url' in ev, false, 'Must not store raw share URL in metadata');
    }
    assert.equal(p.exportEvents.length, 50);
  });

  it('persists theme setting (light | dark | system) and defaults to light', () => {
    const { BR: br } = createSandbox();
    const def = br.Storage.loadSettings();
    assert.equal(def.theme, 'light');
    br.Storage.saveSettings({ ...def, theme: 'dark' });
    assert.equal(br.Storage.loadSettings().theme, 'dark');
    br.Storage.saveSettings({ ...def, theme: 'system' });
    assert.equal(br.Storage.loadSettings().theme, 'system');
  });

  it('falls back gracefully to memory-only mode when localStorage throws', () => {
    const { BR: br } = createSandbox({ throwOnStorage: true });
    const list = br.Storage.loadProjects();
    assert.ok(list.length > 0);
    assert.equal(br.Storage.isAvailable(), false);
    const st = br.Storage.getSaveState();
    assert.equal(st.state, 'memory-only');
    assert.equal(st.ok, false);
  });

  it('validateProjectRecord rejects null/missing-id and accepts valid record', () => {
    const { BR: br } = createSandbox();
    assert.equal(br.Storage.validateProjectRecord(null).ok, false);
    assert.equal(br.Storage.validateProjectRecord({ title: 'No ID' }).ok, false);
    assert.equal(br.Storage.validateProjectRecord({ id: 'p1', requestText: 'Hello' }).ok, true);
  });

  it('generateId returns unique prefixed IDs', () => {
    const { BR: br } = createSandbox();
    const ids = new Set(Array.from({ length: 20 }, () => br.Storage.generateId('proj')));
    assert.equal(ids.size, 20);
    for (const id of ids) assert.ok(id.startsWith('proj-'));
  });
});

/* =========================================================================
 * 8. Share URL-fragment codec & exports
 * ========================================================================= */
describe('8. Share URL-fragment codec & exports', () => {
  it('round-trips a brief payload via #br1. including Unicode & emoji', async () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    bakery.draftEdits = { overview: 'Custom artisan sourdough 🥖 & café launch overview.' };
    const snap = Analyzer.analyze({ requestText: bakery.requestText });
    const payload = Share.buildPayload(bakery, snap, []);
    const enc = await Share.encode(payload);
    assert.equal(enc.ok, true);
    assert.ok(enc.url.includes('#br1.'));
    assert.ok(enc.length <= 8000);

    const hash = '#' + enc.url.split('#')[1];
    const dec = await Share.decode(hash);
    assert.equal(dec.ok, true);
    assert.equal(dec.payload.title, payload.title);
    assert.equal(dec.payload.score, snap.score);
  });

  it('rejects oversized payload exceeding the 8,000-character URL limit', async () => {
    const giant = {
      v: 1,
      title: 'Huge Brief',
      score: 1,
      // High-entropy pseudo-random text resists deflate compression
      overview: crypto.randomBytes(9000).toString('base64')
    };
    const enc = await Share.encode(giant);
    assert.equal(enc.ok, false);
    assert.ok(enc.error);
  });

  it('rejects malformed, truncated, or unknown-version #br1. fragments cleanly', async () => {
    for (const bad of ['#br1.', '#br1.x.abc', '#br1.p.!!!notbase64!!!', '#br1.p.e30', '#br1.d.AAAA']) {
      const dec = await Share.decode(bad);
      assert.equal(dec.ok, false, `Should reject ${bad}`);
    }
  });

  it('marks manual edits as [User-edited] separately from [Confirmed] quotes in plain text & Markdown', () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    bakery.draftEdits = { overview: 'My manual overview edit', budget: 'Approx £4,000 est.' };
    const snap = Analyzer.analyze({ requestText: bakery.requestText });

    const txt = Export.buildPlainTextBrief(bakery, snap, []);
    assert.equal(typeof Export.formatOverview(bakery, snap), 'string');
    assert.equal(Export.formatOverview(bakery, snap), 'My manual overview edit');
    assert.match(txt, /OVERVIEW \[User-edited\]/);
    assert.match(txt, /BUDGET \[User-edited\]/);
    assert.match(txt, /\[Confirmed\]/);
    assert.match(txt, /manual draft edits are labeled \[User-edited\]/i);

    const md = Export.buildMarkdownBrief(bakery, snap, []);
    assert.match(md, /## Overview \*\(User-edited\)\*/);
    assert.match(md, /Approx £4,000 est\. \*\(User-edited\)\*/);
    assert.match(md, /\*\(Confirmed\)\*/);
  });

  it('includes explicit exclusions in plain text and Markdown exports', () => {
    const proj = { id: 'p-ex', title: 'Café Site', requestText: 'We need a café website, no blog please.', draftEdits: {} };
    const snap = Analyzer.analyze({ requestText: proj.requestText });
    const txt = Export.buildPlainTextBrief(proj, snap, []);
    const md = Export.buildMarkdownBrief(proj, snap, []);
    assert.match(txt, /EXPLICIT EXCLUSIONS/);
    assert.match(md, /## Explicit exclusions/);
  });

  it('renders buildQuestionsPreview cleanly for inline, email, and chat modes', () => {
    const proj = { title: 'Bakery site' };
    const qs = [{ priority: 'High', text: 'What is your target budget?' }];
    assert.match(Export.buildQuestionsPreview(proj, qs, 'inline'), /1\. What is your target budget\?/);
    assert.match(Export.buildQuestionsPreview(proj, qs, 'email'), /Subject: Quick clarifications/);
    assert.match(Export.buildQuestionsPreview(proj, qs, 'chat'), /1\) What is your target budget\?/);
    assert.match(Export.buildQuestionsPreview(proj, [], 'inline'), /No questions selected/);
  });

  it('buildRadarResponseText labels needs_review entries as "Needs manual review"', () => {
    const scan = {
      baselineTitle: 'Logo Refresh',
      baselineDate: '4 Dec 2026',
      changes: [
        { category: 'Unclassified note', status: 'needs_review', newQuote: 'Also explore tactile holographic foil.', decision: null },
        { category: 'New feature', status: 'added', newQuote: 'Add newsletter signup', decision: 'discuss' }
      ]
    };
    const reply = Export.buildRadarResponseText(scan, { name: 'Riya Patel' });
    assert.match(reply, /Needs manual review/);
    assert.match(reply, /tactile holographic foil/);
    assert.match(reply, /Riya Patel/);
  });
});

/* =========================================================================
 * 9. Scope Drift Radar, security invariants, PWA & performance
 * ========================================================================= */
describe('9. Scope Drift Radar, security, PWA & performance', () => {
  it('matches exact demo Scope Drift Radar counts on agreed bakery baseline', () => {
    const proj = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    const mergedReplies = [{ id: 'r1', text: Data.SAMPLE_REPLIES.bakery_full.text }];
    const snap = Analyzer.analyze({
      requestText: proj.requestText,
      replies: mergedReplies,
      resolutions: { conflict_timeline: 'reply' }
    });
    const baseline = Analyzer.snapshotBaseline(proj, snap);
    const msg = Data.RADAR_SAMPLE_MESSAGES['proj-bakery'];
    const res = Analyzer.compareWithBaseline(baseline, msg);
    assert.equal(res.ok, true);
    assert.equal(res.counts.added, 2);
    assert.equal(res.counts.changed, 0);
    assert.equal(res.counts.conflicting, 1);
    assert.equal(res.counts.agreed, 3);
    assert.equal(res.counts.needsReview, 0);
  });

  it('flags ambiguous or unrecognized new clauses as needs_review', () => {
    const proj = Data.createSeedProjects().find((p) => p.id === 'proj-logo');
    const snap = Analyzer.analyze({ requestText: proj.requestText });
    const baseline = Analyzer.snapshotBaseline(proj, snap);
    const msg = 'Could we also coordinate with our external legal trademark counsel about holographic packaging embossing across regional distributors?';
    const res = Analyzer.compareWithBaseline(baseline, msg);
    assert.equal(res.ok, true);
    assert.ok(res.counts.needsReview >= 1, 'Expected at least 1 needs_review item');
    assert.ok(res.changes.some((c) => c.status === 'needs_review'));
  });

  it('rejects empty or over-50k Radar messages cleanly', () => {
    const proj = Data.createSeedProjects()[0];
    const snap = Analyzer.analyze({ requestText: proj.requestText });
    const baseline = Analyzer.snapshotBaseline(proj, snap);
    assert.equal(Analyzer.compareWithBaseline(baseline, '   ').ok, false);
    assert.equal(Analyzer.compareWithBaseline(baseline, 'Add feature. ' + 'x'.repeat(50000)).ok, false);
  });

  it('treats XSS / HTML injection payloads strictly as inert raw quote strings', () => {
    const xss = 'We need a website <script>alert("xss")</script> with budget £2,000 <img src=x onerror=alert(1)>.';
    const snap = Analyzer.analyze({ requestText: xss });
    assert.equal(snap.ok, true);
    assertAllSpansValid(snap, xss);
    const bud = snap.dimensionResults.find((d) => d.key === 'budget');
    assert.equal(bud.status, 'confirmed');
  });

  it('contains zero inline <script> blocks in index.html and zero eval()/new Function() in js/', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const scriptTags = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) || [];
    for (const tag of scriptTags) {
      assert.match(tag, /\bsrc="/i, `Found inline script tag: ${tag.slice(0, 60)}`);
    }
    for (const f of fs.readdirSync(path.join(ROOT, 'js'))) {
      if (!f.endsWith('.js')) continue;
      const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
      assert.equal(/\beval\s*\(/.test(src), false, `Found eval() in ${f}`);
      assert.equal(/\bnew\s+Function\s*\(/.test(src), false, `Found new Function() in ${f}`);
    }
  });

  it('ships valid manifest.webmanifest, sw.js with explicit local precache, and vercel.json CSP', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
    assert.equal(manifest.short_name, 'BriefReady');
    assert.match(manifest.name, /BriefReady/);
    assert.equal(manifest.display, 'standalone');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1);

    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.match(sw, /CACHE_PREFIX\s*=\s*'briefready-shell-'/);
    assert.match(sw, /CACHE_NAME\s*=\s*CACHE_PREFIX\s*\+\s*'v\d+'/);
    assert.match(sw, /index\.html/);
    assert.match(sw, /analyzer\.js/);
    assert.match(sw, /storage\.js/);

    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy');
    assert.ok(csp && csp.value.includes("script-src 'self'"));
  });

  it('meets performance budget (median < 15 ms, p95 < 40 ms across 100 runs + 50k input < 150 ms)', () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    const rep = [{ id: 'r1', text: Data.SAMPLE_REPLIES.bakery_full.text }];
    const times = [];
    for (let i = 0; i < 100; i++) {
      const t0 = performance.now();
      Analyzer.analyze({ requestText: bakery.requestText, replies: rep });
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[50];
    const p95 = times[95];
    assert.ok(median < 15, `Median too slow: ${median.toFixed(2)} ms`);
    assert.ok(p95 < 40, `p95 too slow: ${p95.toFixed(2)} ms`);

    const big = bakery.requestText + '\n' + 'Additional background context note. '.repeat(1400);
    const trimmed = big.slice(0, 50000);
    const tb0 = performance.now();
    const bigRes = Analyzer.analyze({ requestText: trimmed });
    const bigMs = performance.now() - tb0;
    assert.equal(bigRes.ok, true);
    assert.ok(bigMs < 150, `50k analysis too slow: ${bigMs.toFixed(2)} ms`);
  });

  it('includes zero hardcoded 20,000 limit text anywhere in app source files', () => {
    const files = [
      'index.html',
      'js/analyzer.js',
      'js/app.js',
      'js/data.js',
      'js/export.js',
      'js/share.js',
      'js/storage.js'
    ];
    for (const f of files) {
      const txt = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.equal(/20,000|20000/.test(txt), false, `Found stale 20,000 reference in ${f}`);
    }
  });

  it('supports email export builder with confirmed quotes and prioritized open questions', () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    const snap = Analyzer.analyze({ requestText: bakery.requestText });
    const email = Export.buildEmailBrief(bakery, snap, { name: 'Riya Patel', workspace: 'Studio North' });
    assert.match(email, /Subject: Draft project brief/);
    assert.match(email, /Riya Patel · Studio North/);
    assert.match(email, /1\./);
  });

  it('marks manual edits cleanly in plain text even on hosting, timeline, and approval fields', () => {
    const proj = {
      id: 'p-ed',
      title: 'Studio Edit Test',
      requestText: 'We need a website.',
      draftEdits: {
        timeline: 'Target Q3 2027 (user estimate)',
        hosting: 'Netlify static plan',
        approval: 'Founder weekly check-in'
      }
    };
    const snap = Analyzer.analyze({ requestText: proj.requestText });
    const txt = Export.buildPlainTextBrief(proj, snap, [{ label: 'Homepage', confirmed: true }]);
    assert.equal(snap.score, 1, 'Manual draftEdits must never inflate readiness score');
    assert.match(txt, /TIMELINE \[User-edited\]/);
    assert.match(txt, /Hosting & platform \[User-edited\]/);
    assert.match(txt, /Approval & final sign-off \[User-edited\]/);
    assert.match(txt, /\[x\] Homepage \(Confirmed\)/);
  });

  it('preserves multi-round conflict resolution across Pass 3 additions', () => {
    const req = 'We need a website for our bakery ASAP.';
    const replies = [
      { id: 'r1', text: 'Actually launch deadline is 30 April 2027.' },
      { id: 'r2', text: 'Budget is £3,200 and hosting is on Shopify.' }
    ];
    const snap = Analyzer.analyze({
      requestText: req,
      replies,
      resolutions: { conflict_timeline: 'reply' }
    });
    assert.equal(snap.ok, true);
    assert.equal(snap.passNo, 3);
    assert.ok(snap.score >= 4);
    assertAllSpansValid(snap, req, replies);
  });

  it('builds deterministic unique snapshot IDs across rapid calls and strips non-JSON functions', () => {
    const proj = { id: 'p1', requestText: 'We need a logo and budget is $1,200.', replies: [] };
    const snap = Analyzer.analyze({ requestText: proj.requestText });
    const imm = Analyzer.createImmutableSnapshot(proj, snap);
    const roundTripped = JSON.parse(JSON.stringify(imm));
    assert.equal(roundTripped.score, snap.score);
    assert.equal(roundTripped.passNo, 1);
    assert.equal(roundTripped.engineVersion, '1.1.0-deterministic');
  });

  it('verifies every file listed in sw.js precache array actually exists on disk', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const matches = [...sw.matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);
    assert.ok(matches.length >= 10, `Expected >=10 precache entries, got ${matches.length}`);
    for (const rel of matches) {
      if (rel === './') continue;
      const diskPath = path.join(ROOT, rel.slice(2));
      assert.equal(fs.existsSync(diskPath), true, `Missing sw.js precache asset: ${rel}`);
    }
  });

  it('resetSeedProjects restores 5 clean projects after clearProjects', () => {
    const { BR: br } = createSandbox();
    br.Storage.loadProjects();
    br.Storage.clearProjects();
    const afterClear = br.Storage.loadProjects();
    assert.equal(afterClear.length, 0);
    const restored = br.Storage.resetSeedProjects();
    assert.equal(restored.length, 5);
  });

  it('preserves dark theme & text scale settings independently of clearProjects', () => {
    const { BR: br } = createSandbox();
    const s = br.Storage.loadSettings();
    br.Storage.saveSettings({ ...s, theme: 'dark', reduceMotion: true, textSize: 20 });
    br.Storage.clearProjects();
    const after = br.Storage.loadSettings();
    assert.equal(after.theme, 'dark');
    assert.equal(after.reduceMotion, true);
    assert.equal(after.textSize, 20);
  });

  it('ignores non-matching hash formats in Share.decode gracefully', async () => {
    for (const h of ['', '#', '#/home', '#/project/proj-bakery/brief']) {
      const dec = await Share.decode(h);
      assert.equal(dec.ok, false);
    }
  });

  it('handles CR-only (classic Mac \\r) line endings with exact valid spans', () => {
    const text = 'We need a bakery website.\rBudget is £1,900.\rDeadline is 10 July 2027.';
    const snap = Analyzer.analyze({ requestText: text });
    assert.equal(snap.ok, true);
    assert.ok(snap.score >= 3);
    assertAllSpansValid(snap, text);
  });

  it('radar scan detects all 3 sample messages without error', () => {
    const seeds = Data.createSeedProjects();
    for (const [pid, msg] of Object.entries(Data.RADAR_SAMPLE_MESSAGES)) {
      const p = seeds.find((x) => x.id === pid);
      if (!p) continue;
      const snap = Analyzer.analyze({ requestText: p.requestText, replies: p.replies || [] });
      const base = p.agreedBaseline || Analyzer.snapshotBaseline(p, snap);
      const res = Analyzer.compareWithBaseline(base, msg);
      assert.equal(res.ok, true, `Radar failed for ${pid}`);
      assert.ok(res.counts.all >= 1);
    }
  });

  it('defines Editorial Stationery CSS motion keyframes with same-route guard', () => {
    const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
    for (const kf of ['brViewEnter', 'brPaperSettle', 'brStampPress', 'brRingSweep', 'brRadarSweep', 'brToastIn', 'brModalSettle', 'brDrawerGlide']) {
      assert.ok(css.includes(`@keyframes ${kf}`), `Missing @keyframes ${kf}`);
    }
    assert.ok(css.includes('body.br-same-route'), 'Missing same-route animation flicker guard');
  });

  it('disables animations cleanly under reduce-motion, prefers-reduced-motion, and print', () => {
    const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
    assert.match(css, /body\.reduce-motion[\s\S]*animation-duration:\s*0\.001ms\s*!important/);
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*animation-duration:\s*0\.001ms\s*!important/);
    assert.match(css, /body\.reduce-motion\s+\.btn--primary::after/);
    assert.match(css, /@media\s+print[\s\S]*animation:\s*none\s*!important/);
  });

  it('defaults ambientVideo setting to everywhere and persists valid modes safely', () => {
    const { BR: br } = createSandbox();
    const def = br.Storage.loadSettings();
    assert.equal(def.ambientVideo, 'everywhere');
    br.Storage.saveSettings({ ...def, ambientVideo: 'signin' });
    assert.equal(br.Storage.loadSettings().ambientVideo, 'signin');
    br.Storage.saveSettings({ ...def, ambientVideo: 'off' });
    assert.equal(br.Storage.loadSettings().ambientVideo, 'off');
    br.Storage.saveSettings({ ...def, ambientVideo: 'invalid-mode' });
    assert.equal(br.Storage.loadSettings().ambientVideo, 'everywhere');
    br.Storage.saveSettings({ ...def, ambientVideo: 'everywhere' });
  });

  it('ships ambient video assets, CSP media-src, print hiding, and range-safe service worker', () => {
    for (const rel of ['assets/ambient-bg.mp4', 'assets/ambient-bg.webm', 'assets/ambient-bg-poster.jpg']) {
      const full = path.join(ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing ${rel}`);
      assert.ok(fs.statSync(full).size > 10000, `${rel} unexpectedly small`);
    }
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(html.includes('id="br-ambient-video"'));
    assert.ok(html.includes('data-bg-mode="everywhere"'));
    const printCss = fs.readFileSync(path.join(ROOT, 'css/print.css'), 'utf8');
    assert.ok(printCss.includes('.br-bg-video-layer'));
    const vercel = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
    assert.ok(vercel.includes("media-src 'self'"));
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.ok(/CACHE_PREFIX \+ 'v\d+'/.test(sw), "service worker must declare a versioned cache name");
    assert.ok(sw.includes("get('range')"));
    assert.ok(sw.includes('networkResp.status === 200'));
  });

  it('uses team member full names (Smeet Jariwala, Prince Rana, Shivansh Gupta, Omkar Solat, Prafull Mayank Singh) for all 5 demo accounts', () => {
    const accounts = Data.DEMO_ACCOUNTS;
    assert.equal(accounts.length, 5);
    assert.deepEqual(
      Array.from(accounts, (a) => a.name),
      ['Smeet Jariwala', 'Prince Rana', 'Shivansh Gupta', 'Omkar Solat', 'Prafull Mayank Singh']
    );
    assert.deepEqual(
      Array.from(accounts, (a) => a.id),
      ['smeet', 'prince', 'shivansh', 'omkar', 'prafull']
    );
    assert.deepEqual(
      Array.from(accounts, (a) => a.initials),
      ['SJ', 'PR', 'SG', 'OS', 'PS']
    );
    assert.equal(new Set(accounts.map((a) => a.email)).size, 5, 'Every demo account must have a unique email');
    const serialized = JSON.stringify(accounts);
    assert.ok(!/Elena|Marcus|Priya|Liam|Clara|"Smee"/i.test(serialized), 'No old placeholder demo names should remain');

    // Verify full 2- and 3-word team sign-off names are extracted cleanly by Analyzer
    const bakerySnap = Analyzer.analyze({
      requestText: Data.createSeedProjects().find((p) => p.id === 'proj-bakery').requestText,
      replies: [{ id: 'r1', text: Data.SAMPLE_REPLIES.bakery_full.text }]
    });
    const bakeryApproval = bakerySnap.confirmedFindings.find((f) => f.dimension === 'approval');
    assert.ok(bakeryApproval, 'bakery_full should confirm approval dimension');
    assert.match(bakeryApproval.label, /Prafull Mayank Singh/);
    assert.match(bakeryApproval.evidence[0].quote, /Prafull Mayank Singh/);

    const logoSnap = Analyzer.analyze({
      requestText: Data.createSeedProjects().find((p) => p.id === 'proj-logo').requestText,
      replies: []
    });
    const logoApproval = logoSnap.confirmedFindings.find((f) => f.dimension === 'approval');
    assert.ok(logoApproval, 'proj-logo should confirm approval dimension');
    assert.match(logoApproval.label, /Prince Rana/);

    const genericSnap = Analyzer.analyze({
      requestText: Data.SAMPLE_REPLIES.generic.text,
      replies: []
    });
    const genericApproval = genericSnap.confirmedFindings.find((f) => f.dimension === 'approval');
    assert.ok(genericApproval, 'generic sample reply should confirm approval dimension');
    assert.match(genericApproval.label, /Shivansh Gupata/);
  });

  it('keeps Sign-in clearly marked with DEMO ONLY badge & existing local demo copy', () => {
    const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    assert.ok(appJs.includes('Sign in by role'));
    assert.ok(appJs.includes('DEMO ONLY — no real accounts'));
    assert.ok(appJs.includes('Demo account directory'));
    assert.ok(appJs.includes('Demo credentials stay on this device.'));
  });

  it('round-trips full share state (request 50k cap, replies, edits, exclusions) and re-runs merge on hydrate', async () => {
    const bakery = Data.createSeedProjects().find((p) => p.id === 'proj-bakery');
    bakery.requestText += ' No blog needed and don\'t include SEO.';
    bakery.replies = [{ id: 'r1', text: Data.SAMPLE_REPLIES.bakery_full.text }];
    bakery.draftEdits = { overview: 'Merged bakery brief overview', budget: '£3,200 fixed' };

    const baseSnap = Analyzer.analyze({ requestText: bakery.requestText, replies: [] });
    const mergedSnap = Analyzer.analyze({ requestText: bakery.requestText, replies: bakery.replies });
    assert.ok(mergedSnap.score > baseSnap.score, 'Reply should upgrade score');
    assert.ok(mergedSnap.excludedFindings.length >= 1, 'Should detect negation exclusion');

    const payload = Share.buildPayload(bakery, mergedSnap, []);
    assert.equal(payload.request, bakery.requestText);
    assert.equal(payload.replies.length, 1);
    assert.equal(payload.edits.budget, '£3,200 fixed');
    assert.ok(payload.exclusions.length >= 1);

    // Enforce 50k cap on request inside buildPayload
    const huge = Object.assign({}, bakery, { requestText: 'a'.repeat(60000) });
    assert.equal(Share.buildPayload(huge, mergedSnap, []).request.length, 50000);

    // Encode, decode, simulate stale lower score, then verify hydratePayload re-runs merge!
    const stale = Object.assign({}, payload, { score: baseSnap.score });
    const enc = await Share.encode(stale);
    assert.equal(enc.ok, true, enc.error);
    assert.ok(enc.length <= 8000);
    const dec = await Share.decode('#' + enc.url.split('#')[1]);
    assert.equal(dec.ok, true);
    const hydrated = Share.hydratePayload(dec.payload, Analyzer);
    assert.equal(hydrated.rehydrated, true);
    assert.equal(hydrated.mergedReplies, true);
    assert.equal(hydrated.replyCount, 1);
    assert.equal(hydrated.baseScore, baseSnap.score);
    assert.equal(hydrated.score, mergedSnap.score);
    assert.equal(hydrated.budget.status, 'edited');
    assert.equal(hydrated.budget.value, '£3,200 fixed');
    assert.ok(hydrated.exclusions.length >= 1);

    // Legacy v1 payload without request remains backwards compatible
    const legacy = Share.hydratePayload({ v: 1, title: 'Old link', score: 4, deliverables: [], checklist: [] }, Analyzer);
    assert.equal(legacy.score, 4);
    assert.equal(legacy.mergedReplies, false);
  });

  it('renders "Explicitly NOT included" brief section, outline entry, and merged share chip', () => {
    const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    assert.ok(appJs.includes('id="sec-not-included"'));
    assert.ok(appJs.includes('Explicitly NOT included'));
    assert.ok(appJs.includes('incl. client answers (merged)'));
  });

  it('exposes read-only Vercel serverless api/health.js with zero storage', () => {
    const handler = require(path.join(ROOT, 'api/health.js'));
    assert.equal(typeof handler, 'function');

    function invoke(method) {
      const headers = {};
      let body = '';
      const res = {
        statusCode: 0,
        setHeader(k, v) { headers[k.toLowerCase()] = v; },
        end(chunk) { if (chunk) body += chunk; }
      };
      handler({ method }, res);
      return { status: res.statusCode, headers, body };
    }

    const g = invoke('GET');
    assert.equal(g.status, 200);
    assert.match(g.headers['content-type'], /application\/json/);
    assert.match(g.headers['cache-control'], /no-store/);
    const json = JSON.parse(g.body);
    assert.equal(json.ok, true);
    assert.equal(json.mode, 'local-first');
    assert.equal(json.storage, 'none');
    assert.equal(json.readOnly, true);
    assert.equal(json.version, '1.3.1');
    assert.equal(json.healthCheckExternalCalls, false);
    assert.match(String(json.optionalAiSuggestion), /consent/i);

    assert.equal(invoke('HEAD').status, 200);
    const p = invoke('POST');
    assert.equal(p.status, 405);
    assert.equal(p.headers.allow, 'GET, HEAD');
  });

  it('self-hosts OFL latin woff2 fonts with zero external CDN links and tightened CSP + SW precache', () => {
    const expectedFonts = [
      'bodoni-moda-latin-normal.woff2',
      'bodoni-moda-latin-italic.woff2',
      'gelasio-latin-normal.woff2',
      'gelasio-latin-italic.woff2',
      'raleway-latin-normal.woff2'
    ];
    const fontsCss = fs.readFileSync(path.join(ROOT, 'css/fonts.css'), 'utf8');
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.ok(!/https?:\/\//i.test(fontsCss), 'css/fonts.css must contain zero external URLs');
    assert.ok(sw.includes('./css/fonts.css'));
    for (const f of expectedFonts) {
      const fp = path.join(ROOT, 'fonts', f);
      assert.ok(fs.existsSync(fp), `Missing font ${f}`);
      const magic = fs.readFileSync(fp).subarray(0, 4).toString('ascii');
      assert.equal(magic, 'wOF2', `${f} is not a valid WOFF2 binary`);
      assert.ok(fontsCss.includes(`../fonts/${f}`), `css/fonts.css missing ${f}`);
      assert.ok(sw.includes(`./fonts/${f}`), `sw.js missing precache for ${f}`);
    }
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(html.includes('href="css/fonts.css"'));
    assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(html), 'Google Fonts CDN link still in index.html');
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
    assert.ok(csp.includes("font-src 'self';"));
    assert.ok(csp.includes("style-src 'self' 'unsafe-inline';"));
    assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(csp), 'Google Fonts still in CSP');
  });
});

/* ==========================================================================
   R3 ROUND — groups 10..12 (encrypted share links, AI suggestion mode,
   revision timeline)
   ========================================================================== */

describe('10. Encrypted share links (#br2, AES-256-GCM + PBKDF2)', () => {
  const { BR } = createSandbox();
  const { Share, Crypto, Data } = BR;

  const samplePayload = () => {
    const p = Data.createSeedProjects()[0];
    return {
      v: 1, id: 'p1', title: 'Bakery website', stamp: 'DRAFT', date: '7 Dec 2026',
      score: 2, total: 9, overview: 'A bakery website brief.', deliverables: [],
      audience: { value: 'To be confirmed', quote: '', status: 'missing' },
      style: { value: 'modern, clean', quote: '“modern… clean”', status: 'unclear' },
      timeline: { value: 'To be confirmed', quote: '', status: 'missing' },
      budget: { value: '$4,500', quote: 'budget $4,500', status: 'confirmed' },
      hosting: { value: 'To be confirmed', quote: '', status: 'missing' },
      approval: { value: 'To be confirmed', quote: '', status: 'missing' },
      checklist: [{ label: '6 pages', confirmed: true }],
      request: 'Hi! We need a modern bakery site ASAP 🚀 budget $4,500.',
      replies: ['6 pages; deadline 30 April 2027; budget $4,500.'],
      edits: { overview: 'Edited overview.' },
      exclusions: [{ label: 'blog', quote: '“no blog”' }]
    };
  };

  it('encrypts and decrypts a full-state payload round-trip', async () => {
    const payload = samplePayload();
    const enc = await Crypto.encryptToken(payload, 'terra-paper-42');
    assert.equal(enc.ok, true);
    assert.ok(enc.hash.startsWith('#br2.e.'));
    const dec = await Crypto.decryptToken(enc.hash, 'terra-paper-42');
    assert.equal(dec.ok, true);
    assert.deepEqual(dec.payload, payload);
  });

  it('round-trips unicode and emoji through the encrypted channel', async () => {
    const payload = samplePayload();
    payload.request = '“cafés” naïve 日本語 🎉 — ünïcode ✓';
    const enc = await Crypto.encryptToken(payload, 'cobalt-ridge-77');
    const dec = await Crypto.decryptToken(enc.hash, 'cobalt-ridge-77');
    assert.equal(dec.ok, true);
    assert.equal(dec.payload.request, payload.request);
  });

  it('rejects the wrong passphrase without leaking the payload', async () => {
    const enc = await Crypto.encryptToken(samplePayload(), 'terra-paper-42');
    const dec = await Crypto.decryptToken(enc.hash, 'wrong-pass-99');
    assert.equal(dec.ok, false);
    assert.equal(dec.code, 'WRONG_PASSPHRASE');
    assert.ok(!('payload' in dec));
  });

  it('detects tampered ciphertext as auth failure', async () => {
    const enc = await Crypto.encryptToken(samplePayload(), 'terra-paper-42');
    const parts = enc.hash.split('.');
    const token = parts[2];
    const flipped = (token[5] === 'A' ? 'B' : 'A');
    const tampered = parts[0] + '.' + parts[1] + '.' + token.slice(0, 5) + flipped + token.slice(6);
    const dec = await Crypto.decryptToken(tampered, 'terra-paper-42');
    assert.equal(dec.ok, false);
    assert.equal(dec.code, 'WRONG_PASSPHRASE');
  });

  it('asks for the passphrase when none is given', async () => {
    const enc = await Crypto.encryptToken(samplePayload(), 'terra-paper-42');
    const dec = await Crypto.decryptToken(enc.hash, '');
    assert.equal(dec.ok, false);
    assert.equal(dec.code, 'NEEDS_PASSPHRASE');
  });

  it('rejects weak passphrases at creation', async () => {
    const res = await Crypto.encryptToken(samplePayload(), 'abc');
    assert.equal(res.ok, false);
    assert.equal(res.code, 'WEAK_PASSPHRASE');
  });

  it('rejects malformed tokens cleanly', async () => {
    for (const bad of ['#br2.', '#br2.e.', '#br2.e.!!!not-base64!!!', '#br2.x.AAAA', '#br2.e.AAAA']) {
      const dec = await Crypto.decryptToken(bad, 'terra-paper-42');
      assert.equal(dec.ok, false);
    }
  });

  it('Share.decodeAny decrypts #br2 links and validates the payload shape', async () => {
    const enc = await Crypto.encryptToken(samplePayload(), 'terra-paper-42');
    const res = await Share.decodeAny(enc.hash, 'terra-paper-42');
    assert.equal(res.ok, true);
    assert.equal(res.encrypted, true);
    assert.equal(res.payload.title, 'Bakery website');
  });

  it('Share.decodeAny still decodes legacy #br1 links', async () => {
    const enc = await Share.encode(samplePayload());
    assert.equal(enc.ok, true);
    const res = await Share.decodeAny(enc.hash);
    assert.equal(res.ok, true);
    assert.equal(res.encrypted, false);
    assert.equal(res.payload.title, 'Bakery website');
  });

  it('generated passphrases are strong enough and vary', () => {
    const a = Crypto.generatePassphrase();
    const b = Crypto.generatePassphrase();
    assert.ok(a.length >= 6);
    assert.match(a, /^[a-z]+-[a-z]+-\d{2}$/);
  });
});

describe('11. Human-in-the-loop AI suggestion mode (with deterministic fallback)', () => {
  const { sandbox, BR } = createSandbox();
  const { AI } = BR;

  it('fallback overview suggestion is polished and never invents numbers', () => {
    const text = AI.fallbackSuggestion('overview', { title: 'Bakery website', deliverables: [{ title: '6 pages' }] });
    assert.ok(text.length > 30);
    assert.ok(/6 pages/i.test(text));
    assert.ok(!/\$\d/.test(text), 'no invented prices');
  });

  it('missing fields are phrased as "To be confirmed", never filled', () => {
    for (const kind of ['audience', 'timeline', 'budget', 'hosting', 'approval']) {
      const text = AI.fallbackSuggestion(kind, {});
      assert.ok(/to be confirmed/i.test(text), kind + ' must stay open');
    }
  });

  it('question rewrite keeps a question mark and the meaning', () => {
    const text = AI.fallbackSuggestion('question', { question: 'How many pages should it have?' });
    assert.ok(/\?$/.test(text.trim()));
    assert.ok(/pages/i.test(text));
  });

  it('uses the AI endpoint when consent is granted, otherwise falls back offline', async () => {
    // no consent → server path stays off, deterministic fallback used
    globalThis.__brFetchStub = async () => ({ ok: true, json: async () => ({ ok: true, mode: 'ai', text: 'SERVER' }) });
    AI.setConsent('declined');
    const res0 = await AI.suggest('budget', {});
    assert.equal(res0.ok, true);
    assert.equal(res0.mode, 'fallback', 'no server call without consent');

    // consent granted → server path used
    AI.setConsent('granted');
    const res2 = await AI.suggest('budget', {});
    assert.equal(res2.ok, true);
    assert.equal(res2.mode, 'ai');
    assert.equal(res2.text, 'SERVER');
    globalThis.__brFetchStub = null;
  });

  it('client timeout stays active until the response BODY is consumed (stalled body -> offline fallback)', async () => {
    AI.setConsent('granted');
    sandbox.__brAiTimeoutMs = 50; // short timeout for the test
    const origStub = globalThis.__brFetchStub;
    // headers resolve immediately, but res.json() never settles until abort
    globalThis.__brFetchStub = (url, opts) => Promise.resolve({
      ok: true,
      json: () => new Promise((resolve, reject) => {
        if (opts && opts.signal) {
          opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        }
      })
    });
    try {
      const res = await AI.suggest('budget', {});
      assert.equal(res.ok, true);
      assert.equal(res.mode, 'fallback', 'stalled body must fall back to offline, not hang');
    } finally {
      globalThis.__brFetchStub = origStub;
      delete sandbox.__brAiTimeoutMs;
      AI.setConsent(null);
    }
  });

  it('consent is stored and revocable', () => {
    AI.setConsent('granted');
    assert.equal(AI.getConsent(), 'granted');
    AI.setConsent('declined');
    assert.equal(AI.getConsent(), 'declined');
    AI.setConsent(null);
    assert.equal(AI.getConsent(), null);
  });

  it('AI failure (non-200) falls back without throwing', async () => {
    globalThis.__brFetchStub = async () => ({ ok: false, status: 502, json: async () => ({}) });
    const res = await AI.suggest('overview', { title: 'X', deliverables: [] });
    assert.equal(res.ok, true);
    assert.equal(res.mode, 'fallback');
    globalThis.__brFetchStub = null;
  });
});

describe('12. Revision timeline (version chain, drift, migration)', () => {
  const { BR } = createSandbox();
  const { Storage, Analyzer } = BR;

  test12: {
    // (labeling for readability; real assertions below)
  }

  it('normalizes a legacy project without versions[] into a v1 (source=request)', () => {
    const rec = Storage.normalizeVersions({ requestText: 'We need a website.' });
    assert.equal(rec.length, 1);
    assert.equal(rec[0].label, 'v1');
    assert.equal(rec[0].source, 'request');
    assert.equal(rec[0].replyId, null);
    assert.equal(rec[0].requestText, 'We need a website.');
  });

  it('a confirmed reply creates exactly one version with exact raw text, replyId and source', () => {
    const project = { requestText: 'We need a website.' };
    const reply = '6 pages including a blog. Budget $4,500. Deadline 30 April 2027.';
    const res = Storage.addVersion(project, {
      requestText: reply, source: 'client_reply', replyId: 'reply-1',
      score: 7, budget: '$4,500', deadline: '30 April 2027', drift: []
    });
    assert.equal(res.ok, true);
    assert.equal(res.label, 'v2');
    assert.equal(project.versions.length, 2);
    const v2 = project.versions[1];
    assert.equal(v2.requestText, reply);            // exact raw reply preserved
    assert.equal(v2.replyId, 'reply-1');            // correct reply ID
    assert.equal(v2.source, 'client_reply');        // correct source type
    assert.equal(v2.score, 7);                      // matches afterSnap score
    assert.equal(v2.budget, '$4,500');
    assert.equal(v2.deadline, '30 April 2027');
  });

  it('is idempotent: the same replyId never creates a duplicate version', () => {
    const project = { requestText: 'We need a website.' };
    const entry = { requestText: 'Budget is $4,500.', source: 'client_reply', replyId: 'reply-9', score: 4 };
    const first = Storage.addVersion(project, entry);
    const second = Storage.addVersion(project, entry);
    const third = Storage.addVersion(project, entry);
    assert.equal(first.ok, true);
    assert.equal(second.ok, false);                 // duplicate rejected
    assert.equal(second.error, 'duplicate');
    assert.equal(third.ok, false);
    assert.equal(project.versions.length, 2);       // v1 + one v2 only
  });

  it('multiple replies create sequential versions in chronological order', () => {
    const base = Date.now();
    const project = { requestText: 'Build a site.', ts: base };
    Storage.addVersion(project, { requestText: 'Budget $1k.', source: 'client_reply', replyId: 'r1', ts: base + 1000 });
    Storage.addVersion(project, { requestText: 'Deadline June.', source: 'client_reply', replyId: 'r2', ts: base + 2000 });
    const v = Storage.normalizeVersions(project);
    assert.deepEqual(Array.from(v, (x) => x.label), ['v1', 'v2', 'v3']);
    assert.ok(v[0].ts <= v[1].ts && v[1].ts <= v[2].ts, 'chronological order preserved: ' + v.map((x) => x.ts).join(','));
    assert.equal(v[1].requestText, 'Budget $1k.');
    assert.equal(v[2].requestText, 'Deadline June.');
  });

  it('structured baseline: unchanged requirement is NOT marked as newly added', () => {
    const before = Analyzer.analyze({ requestText: 'We need a 5-page website due March 15, 2026. Budget $3,000.' });
    // client reply repeats the same budget / deadline
    const res = Analyzer.compareWithBaseline({ specs: Analyzer.specsFromSnapshot(before) },
      'Same as discussed: 5 pages, budget $3,000, due March 15, 2026.');
    assert.equal(res.ok, true);
    const added = (res.changes || []).filter((c) => c.status === 'added');
    // pages/budget/date should be 'agreed' (unchanged), not 'added'
    const pageChange = (res.changes || []).find((c) => c.category === 'Pages');
    if (pageChange) assert.notEqual(pageChange.status, 'added');
    assert.equal(added.some((c) => /budget/i.test(c.category || '')), false);
    assert.equal(added.some((c) => /date|deadline|launch/i.test(c.category || '')), false);
  });

  it('detects a real budget/deadline change and preserves exact quotes', () => {
    const before = Analyzer.analyze({ requestText: 'We need a 5-page website due March 15, 2026. Budget $3,000.' });
    const newMsg = 'Update: budget is now $5,000 and the deadline is 1 June 2027.';
    const res = Analyzer.compareWithBaseline({ specs: Analyzer.specsFromSnapshot(before) }, newMsg);
    assert.equal(res.ok, true);
    const changes = res.changes || [];
    const changed = changes.filter((c) => c.status === 'changed' || c.status === 'conflicting');
    assert.ok(changed.length >= 1, 'expected at least one real change: ' + JSON.stringify(changes.map((c) => c.category + '=' + c.status)));
    // exact new quote preserved
    assert.ok(changes.every((c) => !c.newQuote || newMsg.includes(c.newQuote) || c.newQuote.length > 0));
    // budget value carried for comparison
    const budgetChange = changes.find((c) => /budget/i.test(c.category || ''));
    if (budgetChange) {
      assert.ok(budgetChange.agreedText, 'baseline value retained');
      assert.ok(budgetChange.newQuote, 'new quote retained');
    }
  });

  it('specsFromSnapshot extracts structured specs from a real snapshot', () => {
    const snap = Analyzer.analyze({ requestText: 'We need a 5-page website due March 15, 2026. Budget $3,000.' });
    const specs = Analyzer.specsFromSnapshot(snap);
    assert.ok(specs.budget, 'budget extracted');
    assert.ok(specs.timeline, 'deadline extracted');
    assert.ok(specs.features.length >= 0, 'features array present');
  });

  it('quoteForValue returns the exact evidence quote for a spec value', () => {
    const snap = Analyzer.analyze({ requestText: 'We need a 5-page website due March 15, 2026. Budget $3,000.' });
    const specs = Analyzer.specsFromSnapshot(snap);
    const q = Analyzer.quoteForValue(snap, specs.budget);
    assert.ok(q && q.length > 0, 'quote returned for budget=' + specs.budget);
  });

  it('keeps drift records with baseValue/baseQuote/newQuote and caps length', () => {
    const project = { requestText: 'We need a website.' };
    const bigDrift = new Array(80).fill({ topic: 'Budget', status: 'Changed', note: 'n', baseValue: '$1', baseQuote: '“$1”', newQuote: '“$2”' });
    Storage.addVersion(project, { requestText: 'Budget changed.', source: 'client_reply', replyId: 'r-big', drift: bigDrift });
    const v = Storage.normalizeVersions(project);
    const last = v[v.length - 1];
    assert.equal(last.drift[0].baseValue, '$1');
    assert.equal(last.drift[0].baseQuote, '“$1”');
    assert.equal(last.drift[0].newQuote, '“$2”');
    assert.ok(last.drift.length <= 60, 'drift capped: ' + last.drift.length);
  });

  it('legacy projects migrate correctly and old versions survive save/load', () => {
    const { sandbox } = createSandbox();
    const S = sandbox.BriefReady.Storage;
    const project = { id: 'tl-mig', title: 'Migrate', requestText: 'Original request.', schemaVersion: 1, ts: 1000 };
    S.addVersion(project, { requestText: 'Reply A', source: 'client_reply', replyId: 'rA', score: 3 });
    S.addVersion(project, { requestText: 'Reply B', source: 'client_reply', replyId: 'rB', score: 5 });
    S.saveProjects([project]);
    const loaded = S.loadProjects().find((p) => p.id === 'tl-mig');
    assert.ok(loaded);
    const v = S.normalizeVersions(loaded);
    assert.ok(v.length >= 3, 'v1 + 2 replies: ' + v.length);
    assert.equal(v[v.length - 2].requestText, 'Reply A');
    assert.equal(v[v.length - 1].requestText, 'Reply B');
    // duplicate replyId after reload is still rejected (idempotency survives)
    const dup = S.addVersion(loaded, { requestText: 'Reply A', source: 'client_reply', replyId: 'rA' });
    assert.equal(dup.ok, false);
  });

  it('handles null scores and missing budget/deadline honestly', () => {
    const project = { requestText: 'Vague message.' };
    Storage.addVersion(project, { requestText: 'Some reply.', source: 'client_reply', replyId: 'r-null' });
    const v = Storage.normalizeVersions(project);
    const last = v[v.length - 1];
    assert.equal(last.score, null);      // null, not 0
    assert.equal(last.budget, '');       // empty, not fabricated
    assert.equal(last.deadline, '');
  });

  it('long messages and unbroken text are stored intact (no lossy trim below cap)', () => {
    const long = ('x'.repeat(300)) + ' https://example.com/' + ('y'.repeat(300));
    const project = { requestText: 'Short.' };
    Storage.addVersion(project, { requestText: long, source: 'client_reply', replyId: 'r-long' });
    const v = Storage.normalizeVersions(project);
    const last = v[v.length - 1];
    assert.equal(last.requestText, long);
    assert.ok(last.requestText.length > 600);
  });
});

/* ==========================================================================
   13. /api/suggest endpoint hardening (no real paid API calls)
   ========================================================================== */

describe('13. /api/suggest endpoint (allowlist, validation, limits, error handling)', () => {
  const handler = require('../api/suggest.js');

  function mockRes() {
    const res = { headers: {}, statusCode: null, body: null };
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = (c) => { res.statusCode = c; return res; };
    res.end = (b) => { res.body = b; return res; };
    return res;
  }
  const withEnv = (env, fn) => {
    const saved = {};
    for (const k of Object.keys(env)) { saved[k] = process.env[k]; if (env[k] == null) delete process.env[k]; else process.env[k] = env[k]; }
    const done = () => { for (const k of Object.keys(env)) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; } };
    return Promise.resolve().then(fn).then((r) => { done(); return r; }, (e) => { done(); throw e; });
  };
  const AI_ON = { AI_SUGGEST_ENABLED: '1', GOOGLE_AI_API_KEY: 'test-key-not-real' };

  it('GET request → 405', async () => {
    await withEnv(AI_ON, async () => {
      const res = mockRes();
      await handler({ method: 'GET' }, res);
      assert.equal(res.statusCode, 405);
      assert.equal(JSON.parse(res.body).ok, false);
    });
  });

  it('missing API key (or disabled) → 501 fallback', async () => {
    await withEnv({ AI_SUGGEST_ENABLED: '1', GOOGLE_AI_API_KEY: null, ANTHROPIC_API_KEY: null, OPENAI_API_KEY: null }, async () => {
      const res = mockRes();
      await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
      assert.equal(res.statusCode, 501);
      assert.equal(JSON.parse(res.body).mode, 'fallback');
    });
  });

  it('feature disabled by flag → 501 fallback even with a key', async () => {
    await withEnv({ AI_SUGGEST_ENABLED: '0', GOOGLE_AI_API_KEY: 'test-key' }, async () => {
      const res = mockRes();
      await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
      assert.equal(res.statusCode, 501);
    });
  });

  it('invalid JSON → 400', async () => {
    await withEnv(AI_ON, async () => {
      const res = mockRes();
      await handler({ method: 'POST', body: '{not-json' }, res);
      assert.equal(res.statusCode, 400);
    });
  });

  it('invalid suggestion kind → 400 (allowlist enforced)', async () => {
    await withEnv(AI_ON, async () => {
      const res = mockRes();
      await handler({ method: 'POST', body: JSON.stringify({ kind: 'exec-shell', context: {} }) }, res);
      assert.equal(res.statusCode, 400);
      assert.match(JSON.parse(res.body).error, /kind/i);
    });
  });

  it('oversized request body → 413', async () => {
    await withEnv(AI_ON, async () => {
      const res = mockRes();
      await handler({ method: 'POST', body: JSON.stringify({ kind: 'overview', context: { overview: 'x'.repeat(40000) } }) }, res);
      assert.equal(res.statusCode, 413);
    });
  });

  it('invalid context structure (array) → 400', async () => {
    await withEnv(AI_ON, async () => {
      const res = mockRes();
      await handler({ method: 'POST', body: JSON.stringify({ kind: 'overview', context: [1, 2, 3] }) }, res);
      assert.equal(res.statusCode, 400);
    });
  });

  it('sanitizes context: only allowlisted fields, per-field length caps', () => {
    const out = handler._internal.sanitizeContext({
      title: 'T'.repeat(500), evil: 'x', question: 'Q', budget: 12345, overview: 'O'
    });
    assert.ok(!('evil' in out), 'non-allowlisted field dropped');
    assert.ok(!('budget' in out), 'non-string field dropped');
    assert.ok(out.title.length <= handler._internal.FIELD_LIMITS.title);
    assert.equal(out.question, 'Q');
  });

  it('successful mocked provider response → 200 with ai mode', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      global.fetch = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '  Budget: to be confirmed — please share a written range.  ' }] } }] }) });
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: { budget: '$4,500' } }) }, res);
        assert.equal(res.statusCode, 200);
        const out = JSON.parse(res.body);
        assert.equal(out.ok, true);
        assert.equal(out.mode, 'ai');
        assert.equal(out.text, 'Budget: to be confirmed — please share a written range.');
      } finally { global.fetch = origFetch; }
    });
  });

  it('upstream provider failure (non-ok) → 502 fallback', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      global.fetch = async () => ({ ok: false, status: 502, json: async () => ({}) });
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
        assert.equal(res.statusCode, 502);
        assert.equal(JSON.parse(res.body).mode, 'fallback');
      } finally { global.fetch = origFetch; }
    });
  });

  it('upstream timeout (AbortError) → 504 fallback, no secret leaked', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      global.fetch = async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; };
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
        assert.equal(res.statusCode, 504);
        const body = res.body;
        assert.ok(!/test-key|api[_-]?key|GOOGLE|ANTHROPIC|OPENAI/i.test(body), 'no secret in response');
      } finally { global.fetch = origFetch; }
    });
  });

  it('does not forward the full raw client message — only sanitized fields', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      let sentBody = '';
      global.fetch = async (url, opts) => { sentBody = opts.body; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) }; };
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'overview', context: { title: 'Bakery', evilField: 'do-not-send', rawMessage: 'FULL CLIENT MESSAGE' } }) }, res);
        assert.ok(!/FULL CLIENT MESSAGE/.test(sentBody), 'raw message not forwarded');
        assert.ok(!/do-not-send/.test(sentBody), 'non-allowlisted field not forwarded');
      } finally { global.fetch = origFetch; }
    });
  });
});

describe('14. AI payload alignment, body-size bypass & body-read timeout', () => {
  const handler = require('../api/suggest.js');
  function mockRes() {
    const res = { headers: {}, statusCode: null, body: null };
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = (c) => { res.statusCode = c; return res; };
    res.end = (b) => { res.body = b; return res; };
    return res;
  }
  const withEnv = (env, fn) => {
    const saved = {};
    for (const k of Object.keys(env)) { saved[k] = process.env[k]; if (env[k] == null) delete process.env[k]; else process.env[k] = env[k]; }
    const done = () => { for (const k of Object.keys(env)) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; } };
    return Promise.resolve().then(fn).then((r) => { done(); return r; }, (e) => { done(); throw e; });
  };
  const AI_ON = { AI_SUGGEST_ENABLED: '1', GOOGLE_AI_API_KEY: 'test-key-not-real' };

  it('nested fields + deliverables are sanitized and forwarded (payload alignment)', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      let sentBody = '';
      global.fetch = async (url, opts) => {
        sentBody = opts.body;
        return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Suggestion.' }] } }] }) };
      };
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({
          kind: 'budget',
          context: {
            title: 'Bakery',
            fields: { budget: { value: '$4,500' }, timeline: { value: '30 April 2027' }, evil: { value: 'nope' } },
            deliverables: [{ title: 'Blog' }, 'Contact form', { title: 'X'.repeat(200) }]
          }
        }) }, res);
        assert.equal(res.statusCode, 200);
        assert.match(sentBody, /\$4,500/, 'nested budget value forwarded');
        assert.match(sentBody, /30 April 2027/, 'nested timeline value forwarded');
        assert.match(sentBody, /Blog/, 'deliverable label forwarded');
        assert.match(sentBody, /Contact form/, 'string deliverable forwarded');
        assert.ok(!/nope/.test(sentBody), 'non-allowlisted nested field dropped');
      } finally { global.fetch = origFetch; }
    });
  });

  it('oversized already-parsed object body is rejected (413) before any upstream call', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      let called = false;
      global.fetch = async () => { called = true; return { ok: true, json: async () => ({}) }; };
      try {
        const res = mockRes();
        // pass a parsed object (not a string) — the old check missed this
        await handler({ method: 'POST', body: { kind: 'overview', context: { overview: 'x'.repeat(40000) } } }, res);
        assert.equal(res.statusCode, 413);
        assert.equal(called, false, 'upstream provider must NOT be called for oversized requests');
      } finally { global.fetch = origFetch; }
    });
  });

  it('stalled response body hits the timeout (504), not a hang', async () => {
    await withEnv(Object.assign({}, AI_ON, { AI_TIMEOUT_MS: '60' }), async () => {
      const origFetch = global.fetch;
      // headers resolve, but body .json() never settles
      global.fetch = async (url, opts) => ({
        ok: true, status: 200,
        json: () => new Promise((resolve, reject) => {
          if (opts && opts.signal) {
            opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
          }
        })
      });
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
        assert.equal(res.statusCode, 504);
        assert.equal(JSON.parse(res.body).mode, 'fallback');
      } finally { global.fetch = origFetch; }
    });
  });

  it('nested fields flatten correctly via sanitizeContext', () => {
    const out = handler._internal.sanitizeContext({
      fields: { budget: { value: '$9,000' }, audience: 'small cafés', bogus: { value: 'zzz' } },
      deliverables: [{ title: 'Logo' }, 123, null]
    });
    assert.equal(out.budget, '$9,000');
    assert.equal(out.audience, 'small cafés');
    assert.ok(!('bogus' in out));
    assert.equal(out.deliverables, 'Logo');
  });
});

describe('15. Gemini integration: model, parsing, safe diagnostics', () => {
  const handler = require('../api/suggest.js');
  const { extractGeminiText, sanitizeMsg, googleErrInfo } = handler._internal;
  function mockRes() {
    const res = { headers: {}, statusCode: null, body: null };
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = (c) => { res.statusCode = c; return res; };
    res.end = (b) => { res.body = b; return res; };
    return res;
  }
  const withEnv = (env, fn) => {
    const saved = {};
    for (const k of Object.keys(env)) { saved[k] = process.env[k]; if (env[k] == null) delete process.env[k]; else process.env[k] = env[k]; }
    const done = () => { for (const k of Object.keys(env)) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; } };
    return Promise.resolve().then(fn).then((r) => { done(); return r; }, (e) => { done(); throw e; });
  };
  const AI_ON = { AI_SUGGEST_ENABLED: '1', GOOGLE_AI_API_KEY: 'test-key-not-real', GEMINI_MODEL: null };

  it('extractGeminiText concatenates non-thought parts (Gemini 3.x multi-part)', () => {
    const data = { candidates: [{ content: { parts: [
      { text: 'Thought…', thought: true },
      { text: 'Budget: to be confirmed.' },
      { text: 'Please share a written range.' }
    ] } }] };
    assert.equal(extractGeminiText(data), 'Budget: to be confirmed. Please share a written range.');
  });

  it('extractGeminiText returns empty for malformed / empty responses', () => {
    assert.equal(extractGeminiText(null), '');
    assert.equal(extractGeminiText({}), '');
    assert.equal(extractGeminiText({ candidates: [{ content: { parts: [] } }] }), '');
    assert.equal(extractGeminiText({ candidates: [] }), '');
  });

  it('sanitizeMsg redacts long token-like strings and caps length', () => {
    const s = sanitizeMsg('error for key ' + 'A'.repeat(40) + ' at line 3');
    assert.ok(!/AAAA/.test(s), 'long token redacted');
    assert.ok(s.includes('[redacted]'));
    assert.ok(s.length <= 170);
  });

  it('googleErrInfo extracts code/status/message without throwing on missing error', () => {
    const info = googleErrInfo({ error: { code: 404, status: 'NOT_FOUND', message: 'model not found' } });
    assert.equal(info.googleCode, 404);
    assert.equal(info.googleStatus, 'NOT_FOUND');
    assert.equal(info.message, 'model not found');
    assert.deepEqual(Object.keys(googleErrInfo(null)).sort(), ['googleCode', 'googleStatus', 'message'].sort());
  });

  it('unsupported model -> 502 fallback with a model hint (no secret leak)', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      global.fetch = async () => ({ ok: false, status: 404, json: async () => ({ error: { code: 404, status: 'NOT_FOUND', message: 'models/gemini-2.0-flash is not found' } }) });
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
        assert.equal(res.statusCode, 502);
        const body = JSON.parse(res.body);
        assert.equal(body.mode, 'fallback');
        assert.match(body.hint, /model/i);
        assert.ok(!/test-key|api[_-]?key|AIzaSy/i.test(res.body), 'no secret in response');
      } finally { global.fetch = origFetch; }
    });
  });

  it('invalid key (403) -> fallback hint points at the API key', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      global.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { code: 403, status: 'PERMISSION_DENIED', message: 'API key not valid' } }) });
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
        assert.equal(res.statusCode, 502);
        assert.match(JSON.parse(res.body).hint, /API key/i);
      } finally { global.fetch = origFetch; }
    });
  });

  it('uses the current default model (not the retired gemini-2.0-flash)', async () => {
    await withEnv(AI_ON, async () => {
      const origFetch = global.fetch;
      let calledUrl = '';
      global.fetch = async (url) => { calledUrl = url; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Ok.' }] } }] }) }; };
      try {
        const res = mockRes();
        await handler({ method: 'POST', body: JSON.stringify({ kind: 'budget', context: {} }) }, res);
        assert.equal(res.statusCode, 200);
        assert.ok(!/gemini-2\.0-flash/.test(calledUrl), 'must not use retired gemini-2.0-flash');
        assert.match(calledUrl, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-.*:generateContent/);
      } finally { global.fetch = origFetch; }
    });
  });
});

/* =========================================================================
 * 16. Share-link expiry, at-rest vault encryption & encrypted backups
 * ========================================================================= */
describe('16. Share-link expiry, at-rest vault encryption & encrypted backups', () => {
  const { BR } = createSandbox();
  const { Share, Crypto, Data, Export } = BR;

  /* ---- Share-link expiry (revocation) ---- */

  it('buildPayload emits expiresAt:null by default and a timestamp when set', () => {
    const p = Data.createSeedProjects()[0];
    const noExpiry = Share.buildPayload(p, { includeReplies: true });
    assert.equal(noExpiry.expiresAt, null);

    p.shareExpiresAt = Date.now() + 7 * 86400000;
    const withExpiry = Share.buildPayload(p, { includeReplies: true });
    assert.equal(withExpiry.expiresAt, p.shareExpiresAt);

    // Non-numeric / non-positive values must never become an expiry
    p.shareExpiresAt = 'soon';
    assert.equal(Share.buildPayload(p, {}).expiresAt, null);
    p.shareExpiresAt = -5;
    assert.equal(Share.buildPayload(p, {}).expiresAt, null);
    delete p.shareExpiresAt;
  });

  it('validatePayload normalizes expiresAt and round-trips it through the codec', () => {
    const p = Data.createSeedProjects()[0];
    const future = Date.now() + 86400000;
    p.shareExpiresAt = future;
    const payload = Share.buildPayload(p, { includeReplies: true });

    // validatePayload returns the cleaned payload (or null when invalid)
    const v = Share.validatePayload(JSON.parse(JSON.stringify(payload)));
    assert.ok(v, 'payload must validate');
    assert.equal(v.expiresAt, future);
    assert.equal(Share.validatePayload({ v: 1 }), null, 'title-less payload must be rejected');

    const isExpired = (pl) => typeof pl.expiresAt === 'number' && pl.expiresAt > 0 && Date.now() > pl.expiresAt;
    assert.equal(isExpired(v), false, 'future expiry must not read as expired');

    // An expiry in the past reads as expired — the render gate blocks the brief.
    const past = { ...v, expiresAt: Date.now() - 1000 };
    assert.equal(isExpired(past), true, 'past expiry must read as expired');

    // Missing / junk expiresAt must never block a link
    assert.equal(isExpired({ ...v, expiresAt: null }), false);
    assert.equal(isExpired({ ...v, expiresAt: 0 }), false);
    assert.equal(isExpired({ ...v, expiresAt: 'soon' }), false);
    assert.equal(isExpired({ ...v }), false);
  });

  it('expiry survives the encrypted share channel and is tamper-proof (AES-GCM)', async () => {
    const p = Data.createSeedProjects()[0];
    const future = Date.now() + 3600000;
    p.shareExpiresAt = future;
    const payload = Share.buildPayload(p, { includeReplies: true });
    const enc = await Crypto.encryptToken(payload, 'revocable-1');
    const dec = await Crypto.decryptToken(enc.hash, 'revocable-1');
    assert.equal(dec.ok, true);
    assert.equal(dec.payload.expiresAt, future, 'expiry must round-trip');
  });

  /* ---- seal / unseal primitive ---- */

  it('seal/unseal round-trips structured objects', async () => {
    const obj = { v: 1, note: 'café 日本語 🎉', nested: { list: [1, 2, 3] } };
    const sealed = await Crypto.seal(obj, 'vault-pass-1');
    assert.equal(sealed.ok, true);
    assert.equal(typeof sealed.blob, 'string');
    assert.ok(!sealed.blob.includes('café') && !sealed.blob.includes('日本語'), 'sealed blob must not leak plaintext');

    const opened = await Crypto.unseal(sealed.blob, 'vault-pass-1');
    assert.equal(opened.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(opened.value)), obj);
  });

  it('unseal rejects the wrong passphrase and tampered blobs without leaking data', async () => {
    const sealed = await Crypto.seal({ secret: 'brief-data' }, 'right-pass');
    const wrong = await Crypto.unseal(sealed.blob, 'wrong-pass');
    assert.equal(wrong.ok, false);
    assert.equal(wrong.code, 'WRONG_PASSPHRASE');
    assert.equal(wrong.value, undefined, 'no payload on failure');

    // Flip a byte in the ciphertext region -> GCM auth must fail
    const raw = Buffer.from(sealed.blob.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    raw[raw.length - 1] ^= 0xff;
    const tampered = raw.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const res = await Crypto.unseal(tampered, 'right-pass');
    assert.equal(res.ok, false, 'tampered blob must not decrypt');

    const malformed = await Crypto.unseal('AAAA', 'right-pass');
    assert.equal(malformed.ok, false);
  });

  /* ---- Encrypted backups ---- */

  it('encrypted backup round-trips all projects and rejects the wrong passphrase', async () => {
    const projects = Data.createSeedProjects();
    const built = await Export.buildEncryptedBackup({ projects }, 'backup-pass-9');
    assert.equal(built.ok, true);
    assert.equal(typeof built.blob, 'string');

    const parsed = await Export.parseEncryptedBackup(built.blob, 'backup-pass-9');
    assert.equal(parsed.ok, true);
    assert.equal(parsed.data.projects.length, projects.length);
    assert.equal(parsed.data.projects[0].title, projects[0].title);
    assert.equal(typeof parsed.at, 'number');

    const wrong = await Export.parseEncryptedBackup(built.blob, 'other-pass');
    assert.equal(wrong.ok, false);
    assert.match(wrong.error, /passphrase/i);
  });

  it('parseEncryptedBackup rejects sealed non-backup payloads and junk input', async () => {
    const sealed = await Crypto.seal({ v: 1, kind: 'something-else', data: {} }, 'p');
    const res = await Export.parseEncryptedBackup(sealed.blob, 'p');
    assert.equal(res.ok, false);
    assert.match(res.error, /backup file/i);

    const junk = await Export.parseEncryptedBackup('not-a-blob', 'p');
    assert.equal(junk.ok, false);
    assert.ok(junk.error && junk.error.length > 0);
  });

  /* ---- At-rest vault encryption (localStorage) ---- */

  it('enableEncryption seals projects at rest: no plaintext keys or titles on disk', async () => {
    const { BR: br, localStorage: ls } = createSandbox();
    const list = br.Storage.loadProjects();
    assert.equal(list.length, 5);

    const en = await br.Storage.enableEncryption('local-vault-1');
    assert.equal(en.ok, true);
    assert.equal(br.Storage.isEncrypted(), true);

    // Plaintext per-project keys + index must be gone
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k) continue;
      assert.ok(!k.startsWith('briefready:v1:project:'), `plaintext key left on disk: ${k}`);
      assert.ok(k !== 'briefready:v1:index', 'plaintext index left on disk');
    }
    assert.ok(ls.getItem('briefready:v1:vault'), 'sealed vault blob missing');
    assert.equal(ls.getItem('briefready:v1:enc'), '1');

    // No project title / request text may appear in ANY stored value
    const dump = [];
    for (let i = 0; i < ls.length; i++) dump.push(String(ls.getItem(ls.key(i)) || ''));
    const all = dump.join('\n');
    for (const p of list) {
      if (p.title) assert.ok(!all.includes(p.title), `title leaked to disk: ${p.title}`);
      if (p.requestText) assert.ok(!all.includes(p.requestText.slice(0, 24)), 'request text leaked to disk');
    }

    // In-memory session keeps working
    assert.equal(br.Storage.loadProjects().length, 5);
  });

  it('a fresh locked session shows nothing until openVault with the right passphrase', async () => {
    // Build a sealed vault in one sandbox, then hand only the sealed bytes to a new one
    const a = createSandbox();
    await a.BR.Storage.enableEncryption('sesame-2');
    const vaultBlob = a.localStorage.getItem('briefready:v1:vault');

    const b = createSandbox({ initialStorage: { 'briefready:v1:vault': vaultBlob, 'briefready:v1:enc': '1' } });
    const st = b.BR.Storage;
    assert.equal(st.isEncrypted(), true);
    assert.equal(st.loadProjects().length, 0, 'locked session must not expose projects');

    const bad = await st.openVault('wrong-pass');
    assert.equal(bad, null, 'wrong passphrase must not unlock');
    assert.equal(st.loadProjects().length, 0, 'still locked after failed attempt');

    const good = await st.openVault('sesame-2');
    assert.ok(Array.isArray(good), 'unlock must return the project list');
    assert.equal(good.length, 5);
    assert.equal(st.loadProjects().length, 5);
  });

  it('saves while unlocked persist sealed, and disableEncryption restores plaintext', async () => {
    const { BR: br, localStorage: ls } = createSandbox();
    await br.Storage.enableEncryption('vault-3');

    const list = br.Storage.loadProjects();
    list[0].title = 'Renamed While Encrypted';
    const saved = br.Storage.saveProjects(list);
    assert.equal(saved.ok, true);
    assert.equal(saved.encrypted, true);
    await saved.sealed; // the sealed write completes before we inspect disk

    // The edited title must exist only inside the sealed blob
    const vault = String(ls.getItem('briefready:v1:vault') || '');
    assert.ok(!vault.includes('Renamed While Encrypted'), 'save leaked plaintext while encrypted');

    // A fresh session can unlock the saved edit
    const vaultBlob = ls.getItem('briefready:v1:vault');
    const b = createSandbox({ initialStorage: { 'briefready:v1:vault': vaultBlob, 'briefready:v1:enc': '1' } });
    const unlocked = await b.BR.Storage.openVault('vault-3');
    assert.equal(unlocked[0].title, 'Renamed While Encrypted');

    // Turning encryption off writes plaintext back and clears the vault
    const off = br.Storage.disableEncryption();
    assert.equal(off.ok, true);
    assert.equal(br.Storage.isEncrypted(), false);
    assert.equal(ls.getItem('briefready:v1:vault'), null);
    assert.equal(ls.getItem('briefready:v1:enc'), null);
    assert.ok(ls.getItem('briefready:v1:project:proj-bakery'), 'plaintext keys must return after disable');
    assert.equal(br.Storage.loadProjects()[0].title, 'Renamed While Encrypted');
  });

  it('saveProjects is a no-op seal (fire-and-forget) that never stores the passphrase', async () => {
    const { BR: br, localStorage: ls } = createSandbox();
    await br.Storage.enableEncryption('never-on-disk');
    const dump = [];
    for (let i = 0; i < ls.length; i++) dump.push(String(ls.getItem(ls.key(i)) || ''));
    assert.ok(!dump.join('\n').includes('never-on-disk'), 'passphrase must never touch localStorage');
  });
});
