/* ==========================================================================
   BriefReady — Pure Deterministic Local Analyzer, Merger & Scope Drift Engine
   Zero remote APIs. Zero fabricated facts. Exact UTF-16 offset provenance.
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};

  var MAX_CHARS = 50000;
  var CUMULATIVE_REPLY_MAX_CHARS = 50000;
  var ENGINE_VERSION = '1.1.0-deterministic';

  var DIMENSIONS = [
    { key: 'deliverables', label: 'Deliverables', shortLabel: 'Deliverables', defaultPriority: 'P1', impact: 'Blocks scope', impactIcon: 'lock', marginTag: 'deliverable?', defaultQuestion: 'What is the primary deliverable you need us to produce?' },
    { key: 'features', label: 'Features', shortLabel: 'Features', defaultPriority: 'P1', impact: 'Blocks scope', impactIcon: 'lock', marginTag: 'features?', defaultQuestion: 'Which core features or interactions must be included in launch?' },
    { key: 'audience', label: 'Audience and goal', shortLabel: 'Audience', defaultPriority: 'P2', impact: 'Defines audience', impactIcon: 'user', marginTag: 'audience?', defaultQuestion: 'Who is the primary audience and what outcome defines success?' },
    { key: 'look_and_feel', label: 'Look and feel', shortLabel: 'Style', defaultPriority: 'P3', impact: 'Visual direction', impactIcon: 'palette', marginTag: 'style?', defaultQuestion: 'Can you share 2 websites or references whose look you admire?' },
    { key: 'content', label: 'Content and assets', shortLabel: 'Content', defaultPriority: 'P2', impact: 'Clarifies assets', impactIcon: 'article', marginTag: 'assets?', defaultQuestion: 'Will you provide product photography, copy, and brand assets?' },
    { key: 'timeline', label: 'Timeline', shortLabel: 'Timeline', defaultPriority: 'P1', impact: 'Blocks schedule', impactIcon: 'schedule', marginTag: 'deadline?', defaultQuestion: 'What is the real target launch date or deadline?' },
    { key: 'budget', label: 'Budget', shortLabel: 'Budget', defaultPriority: 'P2', impact: 'Aligns effort', impactIcon: 'balance', marginTag: 'budget?', defaultQuestion: 'What is your budget range for this project?' },
    { key: 'hosting', label: 'Hosting and platform', shortLabel: 'Hosting', defaultPriority: 'P3', impact: 'Platform setup', impactIcon: 'code', marginTag: 'hosting?', defaultQuestion: 'Do you have a preferred platform, domain registrar, or hosting setup?' },
    { key: 'approval', label: 'Approval and “done”', shortLabel: 'Approval', defaultPriority: 'P3', impact: 'Defines sign-off', impactIcon: 'verified', marginTag: 'sign-off?', defaultQuestion: 'Who will give final sign-off and how many revision rounds are included?' }
  ];

  var DIM_MAP = {};
  DIMENSIONS.forEach(function (d) { DIM_MAP[d.key] = d; });

  /* ---------- Utilities ---------- */

  function computeLineNumber(rawText, index) {
    var line = 1;
    for (var i = 0; i < index && i < rawText.length; i++) {
      if (rawText.charCodeAt(i) === 10) line++;
    }
    return line;
  }

  function isHighSurrogate(code) { return code >= 0xD800 && code <= 0xDBFF; }
  function isLowSurrogate(code) { return code >= 0xDC00 && code <= 0xDFFF; }

  function validateSpan(rawText, start, end, quote) {
    if (typeof rawText !== 'string') return false;
    if (typeof start !== 'number' || typeof end !== 'number') return false;
    if (start < 0 || end <= start || end > rawText.length) return false;
    // Never split a UTF-16 surrogate pair (emoji / astral characters)
    if (start > 0 && isLowSurrogate(rawText.charCodeAt(start)) && isHighSurrogate(rawText.charCodeAt(start - 1))) return false;
    if (end < rawText.length && isHighSurrogate(rawText.charCodeAt(end - 1)) && isLowSurrogate(rawText.charCodeAt(end))) return false;
    return rawText.slice(start, end) === quote;
  }

  function hasNegationBefore(rawText, matchStart) {
    var lookbackStart = Math.max(0, matchStart - 28);
    var prefix = rawText.slice(lookbackStart, matchStart).toLowerCase();
    // Stop at clause boundaries
    var clauseBreak = Math.max(prefix.lastIndexOf('.'), prefix.lastIndexOf('!'), prefix.lastIndexOf('?'), prefix.lastIndexOf(';'));
    if (clauseBreak !== -1) prefix = prefix.slice(clauseBreak + 1);
    return /\b(no|not|without|don['’]t need|do not need|don['’]t want|do not want|don['’]t include|do not include|don['’]t add|do not add|exclude|omit|leave out|skip|never|drop|remove|hold off on|no need for)\s+(?:a\s+|an\s+|any\s+|the\s+)?$/i.test(prefix);
  }

  function makeEvidence(rawText, sourceType, sourceId, start, end) {
    var quote = rawText.slice(start, end);
    if (!validateSpan(rawText, start, end, quote)) {
      throw new Error('Evidence provenance invariant failed for span [' + start + ',' + end + ')');
    }
    return {
      sourceType: sourceType,
      sourceId: sourceId,
      start: start,
      end: end,
      quote: quote,
      line: computeLineNumber(rawText, start)
    };
  }

  function trimMatchBounds(rawText, start, end) {
    while (start < end && /[\s,;:"'“”‘’()[\]]/.test(rawText[start])) start++;
    while (end > start && /[\s.,;:!?"'“”‘’()[\]]/.test(rawText[end - 1])) end--;
    return { start: start, end: end };
  }

  function normalizeTextKey(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function isGarbageOrUnreadable(rawText) {
    if (!rawText) return false;
    var controlCount = 0;
    var replacementCount = 0;
    for (var i = 0; i < rawText.length; i++) {
      var code = rawText.charCodeAt(i);
      if (code === 65533) replacementCount++;
      if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) controlCount++;
    }
    return controlCount > 3 || (replacementCount > 4 && replacementCount / rawText.length > 0.15);
  }

  function extractMatches(rawText, regex, groupIndex) {
    var results = [];
    var flags = regex.flags.indexOf('g') === -1 ? regex.flags + 'g' : regex.flags;
    var re = new RegExp(regex.source, flags);
    var m;
    var guard = 0;
    while ((m = re.exec(rawText)) !== null && guard++ < 250) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      var rawStart = m.index;
      var rawEnd = m.index + m[0].length;
      if (typeof groupIndex === 'number' && m[groupIndex] !== undefined) {
        var subIdx = m[0].indexOf(m[groupIndex]);
        if (subIdx !== -1) {
          rawStart = m.index + subIdx;
          rawEnd = rawStart + m[groupIndex].length;
        }
      }
      var bounds = trimMatchBounds(rawText, rawStart, rawEnd);
      if (bounds.end > bounds.start) {
        results.push({
          start: bounds.start,
          end: bounds.end,
          text: rawText.slice(bounds.start, bounds.end),
          match: m,
          negated: hasNegationBefore(rawText, bounds.start)
        });
      }
    }
    return results;
  }

  /* ---------- Curated Pattern Library ---------- */

  var DELIVERABLE_RULES = [
    { topic: 'deliv_website', label: 'Bakery website', genericLabel: 'Website', re: /\b((?:\d+[\s-]page\s+)?(?:e-?commerce\s+|marketing\s+|portfolio\s+|booking\s+|business\s+|studio\s+|company\s+)?(?:website|web\s*site|microsite|web\s*app|web\s*application|landing\s*page|online\s*store|shopfront)(?:\s+for\s+(?:our|the|a)\s+[a-z][a-z\s&'-]{1,26}?(?=\s+(?:quickly|soon|asap|so|with|that|to|and|by|before|in)\b|[.,!?;]|$))?)/i },
    { topic: 'deliv_app', label: 'Mobile app', re: /\b((?:iOS|Android|mobile)\s+(?:app|application)(?:\s+for\s+[a-z][a-z\s'-]{1,22})?)/i },
    { topic: 'deliv_logo', label: 'Logo / brand refresh', re: /\b((?:refresh\s+(?:our|the)\s+(?:studio\s+)?logo|freshen\s+up\s+(?:our|the)\s+mark|logo\s+refresh|logo\s+redesign|new\s+logo|brand\s+refresh|brand\s+identity|primary\s+mark|wordmark|visual\s+identity))/i },
    { topic: 'deliv_poster', label: 'Print poster', re: /\b((?:A[0-5]\s+)?(?:print\s+)?poster(?:\s+for\s+(?:our\s+|the\s+)?[a-z][a-z\s'-]{1,26}?(?=[.,!?;?]|$))?)/i },
    { topic: 'deliv_packaging', label: 'Product packaging', re: /\b((?:(?:three|two|four|\d+)\s+(?:\d+\s*(?:g|kg|ml|oz)\s+)?(?:coffee\s+)?(?:bags?|boxes?|tins?|pouches?|bottles?|cartons?|labels?)|matte\s+kraft\s+boxes(?:\s+for\s+[^.,;]+)?|packaging\s+system|product\s+packaging|packaging\s+design))/i },
    { topic: 'deliv_booking_sys', label: 'Booking site / portal', re: /\b((?:dental\s+clinic\s+|online\s+|patient\s+|client\s+)?booking\s+(?:system|portal|platform|site|website))/i },
    { topic: 'deliv_collateral', label: 'Design collateral', re: /\b((?:pitch\s*deck|slide\s*deck|brochure|flyer|print\s+menu|menu\s+card|newsletter\s+template|email\s+template|social\s+media\s+kit|dashboard\s+UI|design\s+system|stationery\s+suite))/i }
  ];

  var FEATURE_RULES = [
    { topic: 'feat_cake_order', label: 'Online cake ordering', category: 'E-commerce', re: /\b(order\s+(?:custom\s+)?cakes?\s+online|online\s+cake\s+ordering)/i },
    { topic: 'feat_online_order', label: 'Online ordering', category: 'E-commerce', re: /\b(online\s+(?:pre-?order(?:ing)?(?:\s+form)?|ordering|checkout|shop(?:ping)?\s*cart)|pre-?order\s+form(?:\s+for\s+[a-z\s]{2,20})?|order\s+[a-z]+\s+online)/i },
    { topic: 'feat_payments', label: 'Online payments / gift cards', category: 'Payments', re: /\b(online\s+payments?(?:\s+for\s+gift\s+cards?)?|gift\s+card\s+payments?|accept\s+(?:card|online)\s+payments?|stripe\s+checkout|apple\s+pay|paypal\s+integration|razorpay|upi\s+payments?|payment\s+gateway)/i },
    { topic: 'feat_blog', label: 'Blog / journal', category: 'Content feature', re: /\b((?:add\s+a\s+)?blog(?:\s+section)?|news\s+feed|journal\s+section|editorial\s+articles)/i },
    { topic: 'feat_booking', label: 'Online booking', category: 'Scheduling', re: /\b(book\s+(?:hygienist\s+|appointment\s+|consultation\s+|table\s+)?slots?\s+online|appointment\s+(?:booking|scheduling)|calendar\s+booking|local\s+pickup\s+scheduling|sms\s+reminders?)/i },
    { topic: 'feat_menu', label: 'Menu & hours display', category: 'Core feature', re: /\b(daily\s+menu(?:\s+and\s+location\s+hours)?|seasonal\s+menu(?:\s+showcase)?|location\s+hours|opening\s+hours|store\s+locator|interactive\s+map)/i },
    { topic: 'feat_contact', label: 'Contact / inquiry form', category: 'Core feature', re: /\b(contact\s+form|inquiry\s+form|quote\s+request\s+form|lead\s+capture\s+form|whatsapp\s+button)/i },
    { topic: 'feat_gallery', label: 'Gallery / portfolio', category: 'Media', re: /\b(photo\s+gallery|portfolio\s+grid|case\s+studies|before\s+and\s+after\s+gallery|testimonials?\s+section|reviews?\s+widget)/i },
    { topic: 'feat_auth', label: 'Accounts & login', category: 'Authentication', re: /\b(user\s+(?:accounts?|login|profiles?|portal)|member(?:ship)?\s+area|customer\s+dashboard|admin\s+panel|loyalty\s+program)/i },
    { topic: 'feat_newsletter', label: 'Newsletter signup', category: 'Marketing', re: /\b(newsletter\s+sign[\s-]?up|email\s+subscription|mailing\s+list|mailchimp)/i },
    { topic: 'feat_search', label: 'Search & filters', category: 'Navigation', re: /\b(search\s+bar|product\s+filter(?:s|ing)?|dietary\s+filters?|allergen\s+tags?)/i },
    { topic: 'feat_multilang', label: 'Multilingual support', category: 'Localization', re: /\b(multilingual|bilingual|spanish\s+and\s+english|hindi\s+and\s+english|multiple\s+languages)/i },
    { topic: 'feat_print_specs', label: 'Print & packaging outputs', category: 'Production', re: /\b(packaging\s+and\s+social\s+profiles?|list\s+\d+\s+vendors?|live\s+music\s+times?|qr\s+code(?:\s+to\s+[^.,;]+)?|svg\s+and\s+png(?:\s+exports?)?|barcode\s+placement|nutritional\s+panel)/i },
    { topic: 'feat_seo', label: 'SEO & analytics', category: 'Discovery', re: /\b(seo\s+setup|basic\s+seo|google\s+analytics|schema\s+markup)/i }
  ];

  var PAGES_RE = /\b(\d+\s*(?:pages?|screens?|slides?|views?|templates?|panels?)(?:\s*:\s*[a-z0-9\s,&/+/-]{3,90}?(?=[.!?;\n]|$))?|\b(?:same\s+)?\d+\s+pages?(?:\s+as\s+before)?)/i;

  var EXPLICIT_DATE_RE = /\b((?:by\s+|before\s+|on\s+|launch(?:ing)?\s+(?:by\s+|on\s+)?)?(?:(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{4})?)|(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?)|(?:\d{4}-\d{2}-\d{2})|(?:\d{1,2}\/\d{1,2}\/\d{2,4}))(?:\s+now)?)/i;

  var EXPLICIT_BUDGET_RE = /((?:£|\$|€|₹)\s?\d[\d,]*(?:\.\d+)?(?:\s?[kK])?(?:\s*(?:–|—|-|to)\s*(?:£|\$|€|₹)?\s?\d[\d,]*(?:\.\d+)?(?:\s?[kK])?)?|\b(?:USD|GBP|EUR|INR|AUD|CAD)\s?\d[\d,]*(?:\s?[kK])?(?:\s*(?:–|—|-|to)\s*\d[\d,]*(?:\s?[kK])?)?)/;

  var AUDIENCE_RULES = [
    /\b(?:target\s+|primary\s+)?audience\s+(?:is|are|:)\s*([^.!?\n;]{4,80})/i,
    /\b(?:aimed\s+at|targeting|built\s+for|designed\s+for)\s+([^.!?\n;]{4,70})/i,
    /\b((?:local\s+families|wedding\s+cake\s+buyers|existing\s+patients|new\s+patients|specialty\s+coffee\s+buyers|independent\s+cafes|neighbourhood\s+shoppers|local\s+residents|weekend\s+visitors|young\s+professionals|small\s+business\s+owners)(?:\s+and\s+[a-z\s]{3,32})?)/i,
    /\bgoal\s+(?:is|:)\s*([^.!?\n;]{5,80})/i
  ];

  var STYLE_CONFIRMED_RULES = [
    /\b(clean\s+serif\s+menus?\s+like\s+[A-Z][a-zA-Z\s&'-]{2,30})/i,
    /\b((?:like|similar\s+to|inspired\s+by)\s+(?:[A-Z][a-zA-Z0-9&'-]+(?:\s+[A-Z][a-zA-Z0-9&'-]+){0,3}|https?:\/\/[^\s,]+))/,
    /\b(matte\s+(?:finish|kraft)(?:\s+with\s+(?:gold\s+|copper\s+|debossed\s+)?foil(?:\s+stamp(?:ing)?)?)?)/i,
    /\b(debossed\s+foil(?:\s+only\s+on\s+the\s+lid)?)/i,
    /\b(two[\s-]color\s+(?:risograph|screen\s*print|letterpress)|letterpress\s+on\s+cotton\s+paper|swiss\s+grid\s+layout|brand\s+guidelines?\s+(?:attached|supplied|provided)|hex\s*#[0-9a-f]{3,6}|#[0-9a-f]{6})/i,
    /\b(warm\s+earth\s+tones?\s+and\s+[a-z\s-]+serif(?:\s+headings?)?|high[\s-]contrast\s+serif\s+(?:typography|headings?)|forest\s+green\s+and\s+cream\s+palette|terracotta\s+and\s+cream)/i
  ];

  var CONTENT_CONFIRMED_RULES = [
    /\b((?:we|our\s+team|client)\s+(?:will\s+)?(?:provide|supply|send\s+over|have\s+ready)\s+(?:all\s+|final\s+|the\s+)?(?:product\s+|brand\s+)?(?:photos?|photography|copy|text|images?|vendor\s+list|content|assets?)(?:\s+and\s+[a-z\s]{2,26})?(?:\s+by\s+[A-Za-z0-9\s]{3,20})?)/i,
    /\b((?:all\s+)?(?:copy|photography|photos|images|brand\s+assets?|text|vendor\s+list)\s+(?:is|are)\s+(?:ready|attached|finalized|supplied|confirmed|provided))/i,
    /\b(A[0-5]\s+(?:print\s+)?(?:size|layout)|250g\s+and\s+500g\s+tins)/i
  ];

  var HOSTING_RULES = [
    /\b((?:hosted\s+on|deploy(?:ed)?\s+to|built\s+(?:on|in|with)|using|platform\s*(?:is|:))\s+(?:Shopify|WordPress|Webflow|Squarespace|Wix|Vercel|Netlify|Cloudflare|AWS|GitHub\s+Pages|WooCommerce|Framer|Ghost|static\s+HTML(?:\/CSS)?|our\s+own\s+server))/i,
    /\b(Shopify(?:\s+Plus)?|WordPress|Webflow|Squarespace|Vercel|Netlify|WooCommerce|Cloudflare\s+Pages|GoDaddy|Namecheap|Framer|GitHub\s+Pages|printed\s+(?:locally\s+)?at\s+[A-Z][a-zA-Z\s&'-]{2,28}|CMYK\s+PDF(?:\s+for\s+(?:local\s+)?printer)?|print[\s-]ready\s+PDF(?:\s+with\s+3mm\s+bleed)?(?:\s+for\s+local\s+printer)?)/i,
    /\b(domain\s+(?:is\s+)?(?:registered\s+)?(?:at|with|on)\s+[A-Za-z0-9.-]{2,30}|we\s+own\s+[a-z0-9-]+\.[a-z]{2,8})/i
  ];

  var APPROVAL_RULES = [
    /\b((?:final\s+)?(?:sign[\s-]?off|approval|approver)\s*(?:is\s*(?:with|by)?|:|from|owned\s+by)\s*[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}(?:\s*\([^)]{2,26}\))?)/,
    /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\s+(?:will\s+)?(?:give|handles?|owns?)\s+(?:final\s+)?(?:sign[\s-]?off|approval))/,
    /\b(\d+\s+(?:rounds?\s+of\s+revisions?|revision\s+rounds?))/i,
    /\b(done\s+when\s+[^.!?\n]{5,60})/i
  ];

  var VAGUE_TERMS = [
    { word: /\b(ASAP)\b/i, dim: 'timeline', topic: 'vague_asap', priority: 'P1', reason: 'No date given', impact: 'Blocks schedule', impactIcon: 'schedule', question: "What is the real deadline behind 'ASAP'?" },
    { word: /\b(quickly)\b/i, dim: 'timeline', topic: 'vague_quickly', priority: 'P1', reason: 'Relative speed — no target date', impact: 'Blocks schedule', impactIcon: 'schedule', question: 'What target launch date do you have in mind for delivery?' },
    { word: /\b(soon|urgent(?:ly)?|rush|immediately|right away)\b/i, dim: 'timeline', topic: 'vague_soon', priority: 'P1', reason: 'Relative urgency without calendar date', impact: 'Blocks schedule', impactIcon: 'schedule', question: 'What specific calendar date defines the launch deadline?' },
    { word: /\b(next month|next week|next friday|end of the week|before the holiday(?:s|\s+rush)?|tight window)\b/i, dim: 'timeline', topic: 'vague_relative_date', priority: 'P1', reason: 'Relative timeframe without exact date', impact: 'Blocks schedule', impactIcon: 'schedule', question: 'Which exact calendar date should we treat as the hard deadline?' },
    { word: /\b(flexible)\b/i, dim: 'budget', topic: 'vague_flexible', priority: 'P2', reason: 'Open-ended scope or budget expectation', impact: 'Aligns effort', impactIcon: 'balance', question: 'What is your budget range?' },
    { word: /\b(reasonable|affordable|cheap|open budget|right fit|fair price)\b/i, dim: 'budget', topic: 'vague_budget_word', priority: 'P2', reason: 'No numeric budget band stated', impact: 'Aligns effort', impactIcon: 'balance', question: 'What numeric budget range are you planning for?' },
    { word: /\b(modern)\b/i, dim: 'look_and_feel', topic: 'vague_modern', priority: 'P3', reason: 'No visual references attached', impact: 'Visual direction', impactIcon: 'palette', question: 'Can you share 2 websites whose look you admire?' },
    { word: /\b(premium)\b/i, dim: 'look_and_feel', topic: 'vague_premium', priority: 'P3', reason: 'Subjective aesthetic term — no visual reference', impact: 'Visual direction', impactIcon: 'palette', question: 'Can you share 2 websites whose look you admire?' },
    { word: /\b(timeless|bolder|bold|sleek|fresh|inviting|clean|stunning|elevated|pop|classy|nice|luxury|minimal|simple|professional|eye[\s-]catching)\b/i, dim: 'look_and_feel', topic: 'vague_style', priority: 'P3', reason: 'Subjective visual adjective', impact: 'Visual direction', impactIcon: 'palette', question: 'Could you share 2 visual examples that capture the feel you want?' },
    { word: /\b(later|once [^.,;]+ wraps up|might supply|maybe you can draft|tbd|to be decided|some copy|a few pages|a couple of pages)\b/i, dim: 'content', topic: 'vague_content', priority: 'P2', reason: 'Asset ownership or handoff date unclear', impact: 'Clarifies assets', impactIcon: 'article', question: 'Will you provide final photography and copy, and by what date?' },
    { word: /\b(open to exploring[^.,;]{0,36})\b/i, dim: 'look_and_feel', topic: 'vague_explore', priority: 'P3', reason: 'Exploration breadth not bounded', impact: 'Visual direction', impactIcon: 'palette', question: 'How many creative direction concepts would you like to review?' },
    { word: /\b(easy to edit|some cms|your choice of platform)\b/i, dim: 'hosting', topic: 'vague_platform', priority: 'P3', reason: 'Platform not explicitly chosen', impact: 'Platform setup', impactIcon: 'code', question: 'Which platform or CMS does your team feel comfortable updating?' },
    { word: /\b(the team will review|everyone(?:'s| is) happy|a few rounds)\b/i, dim: 'approval', topic: 'vague_approval', priority: 'P3', reason: 'Single approver or revision cap not named', impact: 'Defines sign-off', impactIcon: 'verified', question: 'Who holds final sign-off, and how many revision rounds should we plan?' }
  ];

  /* ---------- Core Single-Source Extraction ---------- */

  function extractFromSource(rawText, sourceType, sourceId) {
    var items = [];
    var seenSpans = {};

    function overlapsExisting(start, end) {
      for (var k in seenSpans) {
        if (!Object.prototype.hasOwnProperty.call(seenSpans, k)) continue;
        var s = seenSpans[k];
        if (start < s.end && end > s.start) return true;
      }
      return false;
    }

    function pushItem(item, markSpan) {
      if (markSpan !== false && item.evidence && item.evidence[0]) {
        var ev = item.evidence[0];
        seenSpans[ev.start + ':' + ev.end] = { start: ev.start, end: ev.end };
      }
      items.push(item);
    }

    // 1. Deliverables
    DELIVERABLE_RULES.forEach(function (rule) {
      var hits = extractMatches(rawText, rule.re, 1);
      hits.forEach(function (h) {
        if (overlapsExisting(h.start, h.end)) return;
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        if (h.negated) {
          pushItem({
            dimension: 'deliverables',
            topicKey: rule.topic + '_excl',
            title: 'Deliverable',
            label: 'Excluded: ' + h.text,
            category: 'Explicit exclusion',
            status: 'excluded',
            evidence: [ev],
            note: 'Negated in client message — not included in scope.'
          });
          return;
        }
        var displayLabel = h.text.charAt(0).toUpperCase() + h.text.slice(1);
        if (displayLabel.length > 48) displayLabel = rule.genericLabel || rule.label;
        pushItem({
          dimension: 'deliverables',
          topicKey: rule.topic,
          title: 'Deliverable',
          label: displayLabel,
          category: 'Core scope',
          status: 'confirmed',
          evidence: [ev],
          note: ''
        });
      });
    });

    // 2. Features
    FEATURE_RULES.forEach(function (rule) {
      var hits = extractMatches(rawText, rule.re, 1);
      hits.forEach(function (h) {
        if (overlapsExisting(h.start, h.end)) return;
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        if (h.negated) {
          pushItem({
            dimension: 'features',
            topicKey: rule.topic + '_excl',
            title: 'Features',
            label: 'Excluded: ' + rule.label,
            category: 'Explicit exclusion',
            status: 'excluded',
            evidence: [ev],
            note: 'Client explicitly excluded this item.'
          });
          return;
        }
        pushItem({
          dimension: 'features',
          topicKey: rule.topic,
          title: 'Features',
          label: rule.label,
          category: rule.category || 'Feature',
          status: 'confirmed',
          evidence: [ev],
          note: ''
        });
      });
    });

    // 3. Pages / Screens count (maps to content & tracks explicit page topic)
    extractMatches(rawText, PAGES_RE, 1).forEach(function (h) {
      if (h.negated) return;
      var numMatch = h.text.match(/\d+/);
      var countNum = numMatch ? parseInt(numMatch[0], 10) : null;
      var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
      pushItem({
        dimension: 'content',
        topicKey: 'pages_count',
        title: 'Pages',
        label: countNum ? (countNum + ' pages') : h.text,
        normalizedValue: countNum ? (countNum + ' pages') : normalizeTextKey(h.text),
        category: 'Core scope',
        status: 'confirmed',
        evidence: [ev],
        note: ''
      }, !overlapsExisting(h.start, h.end));
    });

    // 4. Explicit Dates (Timeline)
    extractMatches(rawText, EXPLICIT_DATE_RE, 1).forEach(function (h) {
      if (h.negated) return;
      var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
      var cleanDate = h.text.replace(/^(?:by|before|on|launch(?:ing)?(?:\s+(?:by|on))?)\s+/i, '').replace(/\s+now$/i, '').trim();
      pushItem({
        dimension: 'timeline',
        topicKey: 'timeline_date',
        title: 'Timeline',
        label: cleanDate,
        normalizedValue: normalizeTextKey(cleanDate),
        category: 'Timeline',
        status: 'confirmed',
        evidence: [ev],
        note: ''
      }, !overlapsExisting(h.start, h.end));
    });

    // 5. Explicit Budget
    extractMatches(rawText, EXPLICIT_BUDGET_RE, 1).forEach(function (h) {
      if (h.negated) return;
      var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
      pushItem({
        dimension: 'budget',
        topicKey: 'budget_amount',
        title: 'Budget',
        label: h.text,
        normalizedValue: normalizeTextKey(h.text),
        category: 'Commercial',
        status: 'confirmed',
        evidence: [ev],
        note: ''
      }, !overlapsExisting(h.start, h.end));
    });

    // 6. Audience & Goal
    var audienceMatched = false;
    AUDIENCE_RULES.forEach(function (re) {
      extractMatches(rawText, re, 1).forEach(function (h) {
        if (h.negated || overlapsExisting(h.start, h.end)) return;
        // Skip trivial pronouns
        if (h.text.length < 4 || /^(us|you|them|it|me|our bakery|the site)$/i.test(h.text)) return;
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        audienceMatched = true;
        pushItem({
          dimension: 'audience',
          topicKey: 'audience_primary',
          title: 'Audience and goal',
          label: h.text.charAt(0).toUpperCase() + h.text.slice(1),
          normalizedValue: normalizeTextKey(h.text),
          category: 'Strategy',
          status: 'confirmed',
          evidence: [ev],
          note: ''
        });
      });
    });

    // 7. Confirmed Look and Feel (references, palettes, print finishes)
    var hasConfirmedStyle = false;
    STYLE_CONFIRMED_RULES.forEach(function (re) {
      extractMatches(rawText, re, 1).forEach(function (h) {
        if (h.negated || overlapsExisting(h.start, h.end)) return;
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        hasConfirmedStyle = true;
        pushItem({
          dimension: 'look_and_feel',
          topicKey: 'style_reference',
          title: 'Look and feel',
          label: h.text.charAt(0).toUpperCase() + h.text.slice(1),
          normalizedValue: normalizeTextKey(h.text),
          category: 'Visual direction',
          status: 'confirmed',
          evidence: [ev],
          note: ''
        });
      });
    });

    // 8. Confirmed Content & Assets
    CONTENT_CONFIRMED_RULES.forEach(function (re) {
      extractMatches(rawText, re, 1).forEach(function (h) {
        if (h.negated || overlapsExisting(h.start, h.end)) return;
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        pushItem({
          dimension: 'content',
          topicKey: 'content_assets',
          title: 'Content and assets',
          label: h.text.charAt(0).toUpperCase() + h.text.slice(1),
          normalizedValue: normalizeTextKey(h.text),
          category: 'Assets',
          status: 'confirmed',
          evidence: [ev],
          note: ''
        });
      });
    });

    // 9. Hosting & Platform
    HOSTING_RULES.forEach(function (re) {
      extractMatches(rawText, re, 1).forEach(function (h) {
        if (h.negated || overlapsExisting(h.start, h.end)) return;
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        pushItem({
          dimension: 'hosting',
          topicKey: 'hosting_platform',
          title: 'Hosting and platform',
          label: h.text,
          normalizedValue: normalizeTextKey(h.text),
          category: 'Technical',
          status: 'confirmed',
          evidence: [ev],
          note: ''
        });
      });
    });

    // 10. Approval & Done
    APPROVAL_RULES.forEach(function (re) {
      extractMatches(rawText, re, 1).forEach(function (h) {
        if (h.negated || overlapsExisting(h.start, h.end)) return;
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        pushItem({
          dimension: 'approval',
          topicKey: 'approval_owner',
          title: 'Approval and “done”',
          label: h.text.charAt(0).toUpperCase() + h.text.slice(1),
          normalizedValue: normalizeTextKey(h.text),
          category: 'Governance',
          status: 'confirmed',
          evidence: [ev],
          note: ''
        });
      });
    });

    // 11. Vague / Unclear terms (never fabricate; highlight exact word)
    VAGUE_TERMS.forEach(function (vt) {
      extractMatches(rawText, vt.word, 1).forEach(function (h) {
        if (h.negated) return;
        // Skip "clean" if part of already-confirmed "clean serif menus like Tartine Bakery"
        if (overlapsExisting(h.start, h.end)) return;
        // Skip "modern"/"premium" if right inside a confirmed deliverable span check already handled above
        var ev = makeEvidence(rawText, sourceType, sourceId, h.start, h.end);
        pushItem({
          dimension: vt.dim,
          topicKey: vt.topic,
          title: DIM_MAP[vt.dim].label,
          label: h.text,
          category: vt.priority === 'P1' ? 'P1 blocker' : vt.priority,
          priority: vt.priority,
          status: 'unclear',
          evidence: [ev],
          note: vt.reason,
          suggestedQuestion: vt.question,
          impact: vt.impact,
          impactIcon: vt.impactIcon
        });
      });
    });

    void audienceMatched;
    void hasConfirmedStyle;

    return items;
  }

  /* ---------- Build Full Analysis Snapshot ---------- */

  function buildSnapshot(options) {
    var requestText = options.requestText || '';
    var replies = options.replies || [];
    var resolutions = options.resolutions || {}; // { conflictKey: 'original' | 'reply' }
    var passNo = 1 + replies.length;

    if (typeof requestText !== 'string' || requestText.trim().length === 0) {
      return { ok: false, errorCode: 'EMPTY', message: 'Paste a message to start.' };
    }
    if (requestText.length > MAX_CHARS) {
      return {
        ok: false,
        errorCode: 'TOO_LONG',
        message: 'Limit reached. Trim the message or split it into two requests.',
        length: requestText.length,
        max: MAX_CHARS
      };
    }
    if (isGarbageOrUnreadable(requestText)) {
      return {
        ok: false,
        errorCode: 'UNREADABLE',
        message: 'That text could not be read. Remove special formatting and analyse again.'
      };
    }

    var reqItems = extractFromSource(requestText, 'request', 'req-1');
    var replyItems = [];
    var cumulativeReplyChars = 0;
    for (var ri = 0; ri < replies.length; ri++) {
      var rep = replies[ri];
      if (!rep || typeof rep.text !== 'string') continue;
      cumulativeReplyChars += rep.text.length;
      if (cumulativeReplyChars > CUMULATIVE_REPLY_MAX_CHARS) {
        return {
          ok: false,
          errorCode: 'REPLIES_TOO_LONG',
          message: 'Cumulative client replies exceed the 50,000-character limit. Shorten the reply or start a new request.',
          length: cumulativeReplyChars,
          max: CUMULATIVE_REPLY_MAX_CHARS
        };
      }
      if (rep.text.trim()) {
        if (isGarbageOrUnreadable(rep.text)) {
          return {
            ok: false,
            errorCode: 'UNREADABLE',
            message: 'That reply text could not be read. Remove special formatting and try again.'
          };
        }
        var rItems = extractFromSource(rep.text, 'answer', rep.id || ('reply-' + (ri + 1)));
        rItems.forEach(function (it) {
          it.replyNumber = ri + 1;
          replyItems.push(it);
        });
      }
    }

    // Separate confirmed/unclear/excluded and detect conflicts + upgrades
    var allExtracted = reqItems.concat(replyItems);
    var confirmedFindings = [];
    var unclearFindings = [];
    var excludedFindings = [];
    var conflicts = [];
    var upgrades = [];

    // Helper: check if reply confirmed a dimension
    var replyConfirmedByDim = {};
    var reqConfirmedByDim = {};
    var reqUnclearByDim = {};

    reqItems.forEach(function (it) {
      if (it.status === 'confirmed') {
        (reqConfirmedByDim[it.dimension] = reqConfirmedByDim[it.dimension] || []).push(it);
      } else if (it.status === 'unclear') {
        (reqUnclearByDim[it.dimension] = reqUnclearByDim[it.dimension] || []).push(it);
      } else if (it.status === 'excluded') {
        excludedFindings.push(it);
      }
    });

    replyItems.forEach(function (it) {
      if (it.status === 'confirmed') {
        (replyConfirmedByDim[it.dimension] = replyConfirmedByDim[it.dimension] || []).push(it);
      } else if (it.status === 'excluded') {
        excludedFindings.push(it);
      }
    });

    // Track single-valued conflict checks: timeline, budget, pages_count
    var timelineReqUnclear = (reqUnclearByDim.timeline || []);
    var timelineReqConf = (reqConfirmedByDim.timeline || []);
    var timelineRepConf = (replyConfirmedByDim.timeline || []);
    var timelineConflictResolved = resolutions['conflict_timeline'] || null;

    if (timelineRepConf.length > 0 && (timelineReqUnclear.length > 0 || (timelineReqConf.length > 0 && timelineReqConf[0].normalizedValue !== timelineRepConf[0].normalizedValue))) {
      var asapPick = timelineReqUnclear.find(function (u) { return /\basap\b/i.test(u.label); });
      var origItem = timelineReqConf.length > 0 ? timelineReqConf[0] : (asapPick || timelineReqUnclear[0]);
      var repItem = timelineRepConf[timelineRepConf.length - 1];
      var cObj = {
        key: 'conflict_timeline',
        dimension: 'timeline',
        title: 'Timeline',
        originalQuote: origItem.evidence[0].quote,
        replyQuote: repItem.evidence[0].quote,
        originalLabel: origItem.label,
        replyLabel: repItem.label,
        originalEvidence: origItem.evidence[0],
        replyEvidence: repItem.evidence[0],
        resolution: timelineConflictResolved, // null | 'original' | 'reply'
        description: "The first message says '" + origItem.evidence[0].quote + "', the reply says '" + repItem.label + "'."
      };
      conflicts.push(cObj);
    }

    // Check explicit budget conflict (two different explicit amounts)
    var budReqConf = (reqConfirmedByDim.budget || []);
    var budRepConf = (replyConfirmedByDim.budget || []);
    if (budReqConf.length > 0 && budRepConf.length > 0 && budReqConf[0].normalizedValue !== budRepConf[0].normalizedValue) {
      conflicts.push({
        key: 'conflict_budget',
        dimension: 'budget',
        title: 'Budget',
        originalQuote: budReqConf[0].evidence[0].quote,
        replyQuote: budRepConf[0].evidence[0].quote,
        originalLabel: budReqConf[0].label,
        replyLabel: budRepConf[0].label,
        originalEvidence: budReqConf[0].evidence[0],
        replyEvidence: budRepConf[0].evidence[0],
        resolution: resolutions['conflict_budget'] || null,
        description: "The first message says '" + budReqConf[0].label + "', the reply says '" + budRepConf[0].label + "'."
      });
    }

    // Check explicit pages conflict
    var pagesReq = reqItems.filter(function (i) { return i.topicKey === 'pages_count'; });
    var pagesRep = replyItems.filter(function (i) { return i.topicKey === 'pages_count'; });
    if (pagesReq.length > 0 && pagesRep.length > 0 && pagesReq[0].normalizedValue !== pagesRep[0].normalizedValue) {
      conflicts.push({
        key: 'conflict_pages',
        dimension: 'content',
        title: 'Pages',
        originalQuote: pagesReq[0].evidence[0].quote,
        replyQuote: pagesRep[0].evidence[0].quote,
        originalLabel: pagesReq[0].label,
        replyLabel: pagesRep[0].label,
        originalEvidence: pagesReq[0].evidence[0],
        replyEvidence: pagesRep[0].evidence[0],
        resolution: resolutions['conflict_pages'] || null,
        description: "The first message says '" + pagesReq[0].label + "', the reply says '" + pagesRep[0].label + "'."
      });
    }

    var conflictByDim = {};
    conflicts.forEach(function (c) { conflictByDim[c.dimension] = c; });

    // Build deduplicated Confirmed findings & record upgrades from replies
    var seenConfirmedTopics = {};
    var idCounter = 1;

    function addConfirmed(it, resolvedFromId) {
      var dedupKey = it.topicKey + '::' + normalizeTextKey(it.label);
      if (seenConfirmedTopics[dedupKey]) return;
      seenConfirmedTopics[dedupKey] = true;
      var entry = {
        id: 'f-conf-' + (idCounter++),
        dimension: it.dimension,
        topicKey: it.topicKey,
        title: it.title,
        label: it.label,
        category: it.category,
        status: 'confirmed',
        evidence: it.evidence.slice(),
        replyNumber: it.replyNumber || null,
        note: it.note || '',
        conflict: false
      };
      if (resolvedFromId) entry.resolvedFromFindingId = resolvedFromId;
      confirmedFindings.push(entry);
    }

    reqItems.forEach(function (it) {
      if (it.status !== 'confirmed') return;
      var c = conflictByDim[it.dimension];
      if (c && c.resolution === 'reply' && c.originalEvidence.start === it.evidence[0].start) return;
      addConfirmed(it);
    });

    replyItems.forEach(function (it) {
      if (it.status !== 'confirmed') return;
      var prevUnclearList = reqUnclearByDim[it.dimension] || [];
      var inferredPrevId = it.topicKey === 'pages_count'
        ? 'f-miss-pages'
        : (prevUnclearList.length > 0 ? ('f-unc-' + it.dimension) : ('f-miss-' + it.dimension));
      var c = conflictByDim[it.dimension];
      if (c && c.dimension === it.dimension && c.replyEvidence.start === it.evidence[0].start) {
        if (c.resolution === 'reply') {
          addConfirmed(it, 'conflict:' + c.key);
          upgrades.push({
            dimension: it.dimension,
            title: it.title,
            previous: c.originalLabel,
            quote: it.evidence[0].quote,
            label: it.label,
            resolvedFromFindingId: 'conflict:' + c.key,
            fromConflict: true
          });
        }
        return;
      }
      var hadReqConf = (reqConfirmedByDim[it.dimension] || []).some(function (r) { return r.topicKey === it.topicKey; });
      addConfirmed(it, hadReqConf ? null : inferredPrevId);
      // Record upgrade if not already confirmed in original request
      if (!hadReqConf) {
        var prevUnclear = prevUnclearList;
        var prevLabel = prevUnclear.length > 0
          ? prevUnclear.map(function (u) { return u.evidence[0].quote; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ')
          : 'To be confirmed';
        // Avoid duplicate upgrade card for same topic
        var alreadyUp = upgrades.some(function (u) { return u.title === it.title && u.quote === it.evidence[0].quote; });
        if (!alreadyUp) {
          upgrades.push({
            dimension: it.dimension,
            title: it.title,
            previous: prevLabel.charAt(0).toUpperCase() + prevLabel.slice(1),
            quote: it.evidence[0].quote,
            label: it.label,
            resolvedFromFindingId: inferredPrevId
          });
        }
      }
    });

    // Build Unclear findings (skip terms upgraded cleanly by reply; show unresolved conflicts)
    var unclearGrouped = {};
    allExtracted.forEach(function (it) {
      if (it.status !== 'unclear') return;
      var dimConf = conflictByDim[it.dimension];
      // If dimension has a reply confirmation and NO unresolved conflict, mark resolved
      var resolvedByReply = (replyConfirmedByDim[it.dimension] || []).length > 0 && (!dimConf || dimConf.resolution === 'reply');
      if (resolvedByReply) return;

      // Group subjective style adjectives inside Findings while keeping all spans for inline annotation
      var groupKey = it.dimension + '::' + (it.dimension === 'look_and_feel' ? 'style_group' : it.topicKey);
      if (!unclearGrouped[groupKey]) {
        unclearGrouped[groupKey] = {
          id: 'f-unc-' + (idCounter++),
          dimension: it.dimension,
          topicKey: it.topicKey,
          title: it.title,
          label: it.label,
          category: it.category,
          priority: it.priority || DIM_MAP[it.dimension].defaultPriority,
          status: 'unclear',
          evidence: [it.evidence[0]],
          note: it.note,
          suggestedQuestion: it.suggestedQuestion,
          impact: it.impact,
          impactIcon: it.impactIcon,
          conflict: false
        };
      } else {
        var dupQuote = unclearGrouped[groupKey].evidence.some(function (e) {
          return e.sourceId === it.evidence[0].sourceId && e.start === it.evidence[0].start;
        });
        if (!dupQuote) unclearGrouped[groupKey].evidence.push(it.evidence[0]);
      }
    });

    Object.keys(unclearGrouped).forEach(function (k) {
      unclearFindings.push(unclearGrouped[k]);
    });

    // Add unresolved conflicts as prominent P1 unclear findings with dual quotes
    conflicts.forEach(function (c) {
      if (!c.resolution) {
        unclearFindings.unshift({
          id: 'f-conf-warn-' + c.key,
          dimension: c.dimension,
          topicKey: c.key,
          title: c.title,
          label: 'Conflict between messages',
          category: 'P1 conflict',
          priority: 'P1',
          status: 'unclear',
          evidence: [c.originalEvidence, c.replyEvidence],
          note: c.description + ' Choose which quote governs.',
          suggestedQuestion: 'Could you confirm whether ' + c.title.toLowerCase() + ' is "' + c.replyLabel + '" rather than "' + c.originalLabel + '"?',
          impact: 'Resolves conflict',
          impactIcon: 'warning',
          conflict: true,
          conflictKey: c.key
        });
      }
    });

    // Missing findings: check Pages explicitly if website/app deliverable has no page count, plus all 9 dimensions
    var missingFindings = [];
    var hasWebsiteLike = confirmedFindings.some(function (f) {
      return f.topicKey === 'deliv_website' || f.topicKey === 'deliv_app' || f.topicKey === 'deliv_booking_sys';
    });
    var hasPages = confirmedFindings.some(function (f) { return f.topicKey === 'pages_count'; });
    if (hasWebsiteLike && !hasPages) {
      missingFindings.push({
        id: 'f-miss-pages',
        dimension: 'deliverables',
        topicKey: 'missing_pages',
        title: 'Pages',
        label: 'Not mentioned',
        category: 'P1 scope gap',
        priority: 'P1',
        status: 'missing',
        evidence: [],
        note: 'No page count or sitemap detected in client text (sub-detail of Deliverables).',
        suggestedQuestion: 'How many pages or screens should the site have?',
        impact: 'Blocks scope',
        impactIcon: 'lock',
        marginTag: 'pages?'
      });
    }

    // Build 9 dimension results
    var dimensionResults = DIMENSIONS.map(function (dim) {
      var dimConf = confirmedFindings.filter(function (f) { return f.dimension === dim.key; });
      var dimUnc = unclearFindings.filter(function (f) { return f.dimension === dim.key; });
      var unresolvedConflict = conflicts.some(function (c) { return c.dimension === dim.key && !c.resolution; });

      var status = 'missing';
      if (unresolvedConflict) {
        status = 'unclear';
      } else if (dimConf.length > 0) {
        status = 'confirmed';
      } else if (dimUnc.length > 0) {
        status = 'unclear';
      }

      if (status === 'missing') {
        missingFindings.push({
          id: 'f-miss-' + dim.key,
          dimension: dim.key,
          topicKey: 'missing_' + dim.key,
          title: dim.label,
          label: 'Not mentioned',
          category: dim.defaultPriority + ' gap',
          priority: dim.defaultPriority,
          status: 'missing',
          evidence: [],
          note: 'No source quote detected — confirm before starting.',
          suggestedQuestion: dim.defaultQuestion,
          impact: dim.impact,
          impactIcon: dim.impactIcon,
          marginTag: dim.marginTag
        });
      }

      var unclearQuotes = [];
      dimUnc.forEach(function (u) {
        u.evidence.forEach(function (e) {
          if (unclearQuotes.indexOf(e.quote) === -1) unclearQuotes.push(e.quote);
        });
      });

      return {
        key: dim.key,
        dimension: dim.key,
        label: dim.label,
        shortLabel: dim.shortLabel,
        status: status,
        counted: status === 'confirmed' && !unresolvedConflict,
        confirmedCount: dimConf.length,
        unclearCount: dimUnc.length,
        hasConflict: unresolvedConflict,
        confirmedItems: dimConf,
        unclearQuotes: unclearQuotes,
        primaryQuote: dimConf.length > 0 ? dimConf[0].evidence[0].quote : (unclearQuotes[0] || null),
        primaryLabel: dimConf.length > 0 ? dimConf[0].label : null
      };
    });

    // Also count distinct raw unclear spans for accurate badge reflection
    var findings = confirmedFindings.concat(unclearFindings).concat(missingFindings);
    var confirmedDimsCount = dimensionResults.filter(function (d) { return d.status === 'confirmed'; }).length;
    var unclearDimsCount = dimensionResults.filter(function (d) { return d.status === 'unclear'; }).length;
    var missingDimsCount = dimensionResults.filter(function (d) { return d.status === 'missing'; }).length;

    // Build raw inline annotation spans for original request & each reply (deduplicated & non-overlapping)
    function buildInlineSpans(rawItems, sourceId) {
      var raw = [];
      rawItems.forEach(function (it) {
        if (!it.evidence || !it.evidence[0]) return;
        var ev = it.evidence[0];
        if (ev.sourceId !== sourceId) return;
        raw.push({
          id: 'span-' + sourceId + '-' + ev.start + '-' + ev.end,
          start: ev.start,
          end: ev.end,
          quote: ev.quote,
          line: ev.line,
          status: it.status,
          dimension: it.dimension,
          title: it.title,
          label: it.label,
          category: it.category || '',
          note: it.note || '',
          topicKey: it.topicKey,
          priority: it.priority || (DIM_MAP[it.dimension] ? DIM_MAP[it.dimension].defaultPriority : 'P2'),
          suggestedQuestion: it.suggestedQuestion || (DIM_MAP[it.dimension] ? DIM_MAP[it.dimension].defaultQuestion : ''),
          impact: it.impact || (DIM_MAP[it.dimension] ? DIM_MAP[it.dimension].impact : 'Clarifies scope'),
          impactIcon: it.impactIcon || 'help'
        });
      });
      // Sort: start asc, prefer confirmed over unclear on exact tie, longer span first
      raw.sort(function (a, b) {
        if (a.start !== b.start) return a.start - b.start;
        if (a.status !== b.status) return a.status === 'confirmed' ? -1 : 1;
        return (b.end - b.start) - (a.end - a.start);
      });
      // Filter overlaps deterministically so original string renders byte-for-byte intact
      var clean = [];
      var cursor = 0;
      raw.forEach(function (sp) {
        if (sp.start >= cursor) {
          clean.push(sp);
          cursor = sp.end;
        }
      });
      return clean;
    }

    var requestSpans = buildInlineSpans(reqItems, 'req-1');
    var replySpans = {};
    replies.forEach(function (rep, idx) {
      var sid = rep.id || ('reply-' + (idx + 1));
      replySpans[sid] = buildInlineSpans(replyItems, sid);
    });

    // Build deduplicated prioritized Questions list (P1 -> P2 -> P3)
    var questionMap = {};
    var questions = [];
    var prioOrder = { P1: 1, P2: 2, P3: 3 };

    function maybeAddQuestion(qObj) {
      var dedupKey = qObj.dedupKey || normalizeTextKey(qObj.text);
      if (questionMap[dedupKey]) return;
      questionMap[dedupKey] = true;
      questions.push(qObj);
    }

    // Priority 1: Pages missing on site requests (matches mockup Q1!)
    missingFindings.forEach(function (mf) {
      if (mf.topicKey === 'missing_pages') {
        maybeAddQuestion({
          id: 'q-pages',
          dedupKey: 'pages',
          findingId: mf.id,
          dimension: 'content',
          topicKey: 'missing_pages',
          priority: 'P1',
          text: mf.suggestedQuestion,
          triggerQuote: 'pages?',
          impact: 'Blocks scope',
          impactIcon: 'lock',
          included: true,
          isCustom: false
        });
      }
    });

    // Unclear items & conflicts
    unclearFindings.forEach(function (uf) {
      var dedup = uf.conflict ? uf.topicKey : (uf.dimension === 'look_and_feel' ? 'style_ref' : (uf.dimension === 'timeline' ? 'timeline_q' : uf.topicKey));
      maybeAddQuestion({
        id: 'q-' + uf.id,
        dedupKey: dedup,
        findingId: uf.id,
        dimension: uf.dimension,
        topicKey: uf.topicKey,
        priority: uf.priority || 'P2',
        text: uf.suggestedQuestion || DIM_MAP[uf.dimension].defaultQuestion,
        triggerQuote: uf.evidence.map(function (e) { return e.quote; }).join(' vs '),
        impact: uf.impact || DIM_MAP[uf.dimension].impact,
        impactIcon: uf.impactIcon || DIM_MAP[uf.dimension].impactIcon,
        included: true,
        isCustom: false
      });
    });

    // Remaining missing dimensions
    missingFindings.forEach(function (mf) {
      if (mf.topicKey === 'missing_pages') return;
      var qText = mf.suggestedQuestion;
      if (mf.dimension === 'audience') qText = 'Who is the primary audience for this project?';
      if (mf.dimension === 'content') qText = 'Will you provide product photography and copy?';
      if (mf.dimension === 'hosting') qText = 'Do you have a preferred platform or hosting?';
      if (mf.dimension === 'approval') qText = 'Who will give final sign-off on the design?';
      maybeAddQuestion({
        id: 'q-' + mf.id,
        dedupKey: mf.dimension + '_miss',
        findingId: mf.id,
        dimension: mf.dimension,
        topicKey: mf.topicKey,
        priority: mf.priority || 'P2',
        text: qText,
        triggerQuote: mf.marginTag || (mf.title.toLowerCase() + '?'),
        impact: mf.impact,
        impactIcon: mf.impactIcon,
        included: true,
        isCustom: false
      });
    });

    questions.sort(function (a, b) {
      return (prioOrder[a.priority] || 9) - (prioOrder[b.priority] || 9);
    });

    // Margin notes for request document (real missing/unclear tags)
    var marginNotes = [];
    if (hasWebsiteLike && !hasPages) {
      marginNotes.push({ id: 'mn-pages', tag: 'pages?', dimension: 'content', title: 'Pages', status: 'missing', note: 'No page count mentioned', question: 'How many pages or screens should the site have?', priority: 'P1' });
    }
    dimensionResults.forEach(function (dr) {
      if (marginNotes.length >= 4) return;
      if (dr.key === 'timeline' && dr.status !== 'confirmed') {
        marginNotes.push({ id: 'mn-timeline', tag: 'deadline?', dimension: 'timeline', title: 'Timeline', status: dr.status, note: dr.status === 'unclear' ? 'No calendar date given' : 'No launch date mentioned', question: 'What is the real target launch date?', priority: 'P1' });
      } else if (dr.key === 'budget' && dr.status === 'missing') {
        marginNotes.push({ id: 'mn-budget', tag: 'budget?', dimension: 'budget', title: 'Budget', status: 'missing', note: 'No budget range given', question: 'What is your budget range?', priority: 'P2' });
      } else if (dr.key === 'hosting' && dr.status === 'missing') {
        marginNotes.push({ id: 'mn-hosting', tag: 'hosting?', dimension: 'hosting', title: 'Hosting and platform', status: 'missing', note: 'No platform or host specified', question: 'Do you have a preferred platform or hosting?', priority: 'P3' });
      }
    });

    // Infer clean default title from primary deliverable
    var inferredTitle = 'New client request';
    var firstDeliv = confirmedFindings.find(function (f) { return f.dimension === 'deliverables'; });
    if (firstDeliv) {
      var rawL = firstDeliv.label;
      if (/website for our bakery/i.test(rawL)) inferredTitle = 'Bakery website';
      else if (/logo|mark/i.test(rawL)) inferredTitle = 'Logo refresh';
      else if (/poster/i.test(rawL)) inferredTitle = 'Event poster';
      else if (/packaging|bags?|boxes?|tins?/i.test(rawL)) inferredTitle = 'Packaging design';
      else inferredTitle = rawL.charAt(0).toUpperCase() + rawL.slice(1, 38);
    } else {
      var words = requestText.trim().replace(/\s+/g, ' ').split(' ').slice(0, 4).join(' ');
      if (words) inferredTitle = words.replace(/[.,!?;:]+$/, '');
    }

    var readinessPct = Math.round((confirmedDimsCount / 9) * 100);

    return {
      ok: true,
      engineVersion: ENGINE_VERSION,
      passNo: passNo,
      createdAt: new Date().toISOString(),
      inferredTitle: inferredTitle,
      score: confirmedDimsCount,
      totalDimensions: 9,
      readinessPct: readinessPct,
      counts: {
        confirmed: confirmedFindings.length,
        unclear: unclearFindings.length,
        missing: missingFindings.length,
        excluded: excludedFindings.length,
        totalFindings: findings.length,
        dimsConfirmed: confirmedDimsCount,
        dimsUnclear: unclearDimsCount,
        dimsMissing: missingDimsCount
      },
      findings: findings,
      confirmedFindings: confirmedFindings,
      unclearFindings: unclearFindings,
      missingFindings: missingFindings,
      excludedFindings: excludedFindings,
      dimensionResults: dimensionResults,
      requestSpans: requestSpans,
      replySpans: replySpans,
      marginNotes: marginNotes,
      questions: questions,
      conflicts: conflicts,
      upgrades: upgrades
    };
  }

  /* ---------- Scope Drift Radar Comparison Engine ---------- */

  function compareWithBaseline(baseline, newMessage) {
    if (typeof newMessage !== 'string' || newMessage.trim().length === 0) {
      return { ok: false, errorCode: 'EMPTY', message: 'Paste a new client message to compare.' };
    }
    if (newMessage.length > MAX_CHARS) {
      return { ok: false, errorCode: 'TOO_LONG', message: 'Limit reached. Trim the message or split it into two comparisons.' };
    }
    if (isGarbageOrUnreadable(newMessage)) {
      return { ok: false, errorCode: 'UNREADABLE', message: 'That text could not be read. Remove special formatting and try again.' };
    }

    var items = extractFromSource(newMessage, 'comparison', 'cmp-1');
    var changes = [];
    var idx = 1;
    var baseSpecs = baseline.specs || {};
    var baseFeaturesNorm = (baseSpecs.features || []).map(normalizeTextKey);
    var baseTopics = baseSpecs.featureTopics || [];

    // Pages comparison
    var pageItems = items.filter(function (i) { return i.topicKey === 'pages_count'; });
    if (pageItems.length > 0 && baseSpecs.pages) {
      var pi = pageItems[0];
      var baseNumM = String(baseSpecs.pages).match(/\d+/);
      var newNumM = String(pi.label).match(/\d+/);
      var samePages = baseNumM && newNumM && baseNumM[0] === newNumM[0];
      if (samePages) {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Pages',
          status: 'agreed',
          agreedText: baseSpecs.pages,
          newQuote: pi.evidence[0].quote,
          decision: null,
          note: 'Matches locked baseline page count.'
        });
      } else {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Pages',
          status: 'changed',
          agreedText: baseSpecs.pages,
          newQuote: pi.evidence[0].quote,
          decision: null,
          note: 'Page count differs from agreed baseline.'
        });
      }
    } else if (baseSpecs.pages && /\bsame\s+pages\b/i.test(newMessage)) {
      var sm = newMessage.match(/\bsame\s+pages\b/i);
      changes.push({
        id: 'drift-' + (idx++),
        category: 'Pages',
        status: 'agreed',
        agreedText: baseSpecs.pages,
        newQuote: sm[0],
        decision: null,
        note: 'Client references agreed page count.'
      });
    }

    // Features comparison
    var seenFeatDrift = {};
    items.filter(function (i) { return i.dimension === 'features'; }).forEach(function (fi) {
      if (seenFeatDrift[fi.topicKey]) return;
      seenFeatDrift[fi.topicKey] = true;
      var normLabel = normalizeTextKey(fi.label);
      var inBase = baseTopics.indexOf(fi.topicKey) !== -1 || baseFeaturesNorm.some(function (bf) {
        return bf && (bf.indexOf(normLabel) !== -1 || normLabel.indexOf(bf) !== -1 || (fi.topicKey === 'feat_cake_order' && bf.indexOf('order') !== -1) || (fi.topicKey === 'feat_online_order' && bf.indexOf('order') !== -1));
      });
      if (fi.status === 'excluded') {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Features',
          status: inBase ? 'changed' : 'agreed',
          agreedText: inBase ? fi.label.replace(/^Excluded:\s*/i, '') : 'Not in baseline',
          newQuote: fi.evidence[0].quote,
          decision: null,
          note: inBase ? 'Client asks to drop a previously agreed feature.' : 'Confirmed excluded.'
        });
      } else if (inBase) {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Features',
          status: 'agreed',
          agreedText: fi.label,
          newQuote: fi.evidence[0].quote,
          decision: null,
          note: 'Already included in agreed brief.'
        });
      } else {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Features',
          status: 'added',
          agreedText: baseSpecs.pages ? (baseSpecs.pages + (baseSpecs.primaryFeature ? ', ' + baseSpecs.primaryFeature.toLowerCase() : '')) : 'Not in agreed brief',
          newQuote: fi.evidence[0].quote,
          decision: null,
          note: 'New capability not present in baseline snapshot.'
        });
      }
    });

    // Timeline comparison
    var dateItems = items.filter(function (i) { return i.topicKey === 'timeline_date'; });
    if (dateItems.length > 0) {
      var di = dateItems[0];
      if (!baseSpecs.timeline) {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Timeline',
          status: 'added',
          agreedText: 'No date set',
          newQuote: di.evidence[0].quote,
          decision: null,
          note: 'New target date proposed.'
        });
      } else if (normalizeTextKey(baseSpecs.timeline) === di.normalizedValue) {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Timeline',
          status: 'agreed',
          agreedText: baseSpecs.timeline,
          newQuote: di.evidence[0].quote,
          decision: null,
          note: 'Launch date matches baseline.'
        });
      } else {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Timeline',
          status: 'conflicting',
          agreedText: baseSpecs.timeline,
          newQuote: di.evidence[0].quote,
          decision: null,
          note: 'Conflicts with the agreed launch date.'
        });
      }
    }

    // Budget comparison
    var budItems = items.filter(function (i) { return i.topicKey === 'budget_amount'; });
    if (budItems.length > 0) {
      var bi = budItems[0];
      if (!baseSpecs.budget) {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Budget',
          status: 'added',
          agreedText: 'No budget set',
          newQuote: bi.evidence[0].quote,
          decision: null,
          note: 'New budget figure introduced.'
        });
      } else if (normalizeTextKey(baseSpecs.budget) === bi.normalizedValue) {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Budget',
          status: 'agreed',
          agreedText: baseSpecs.budget,
          newQuote: bi.evidence[0].quote,
          decision: null,
          note: 'Matches agreed budget.'
        });
      } else {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Budget',
          status: 'conflicting',
          agreedText: baseSpecs.budget,
          newQuote: bi.evidence[0].quote,
          decision: null,
          note: 'Differs from agreed budget range.'
        });
      }
    }

    // Look & feel / Hosting / Deliverables shifts
    items.filter(function (i) { return i.dimension === 'look_and_feel' && i.status === 'confirmed'; }).forEach(function (si) {
      var same = baseSpecs.style && normalizeTextKey(baseSpecs.style).indexOf(si.normalizedValue) !== -1;
      changes.push({
        id: 'drift-' + (idx++),
        category: 'Look and feel',
        status: same ? 'agreed' : 'changed',
        agreedText: baseSpecs.style || 'Baseline visual direction',
        newQuote: si.evidence[0].quote,
        decision: null,
        note: same ? 'Matches agreed style direction.' : 'New aesthetic reference introduced.'
      });
    });

    items.filter(function (i) { return i.dimension === 'hosting' && i.status === 'confirmed'; }).forEach(function (hi) {
      var same = baseSpecs.hosting && normalizeTextKey(baseSpecs.hosting).indexOf(hi.normalizedValue) !== -1;
      changes.push({
        id: 'drift-' + (idx++),
        category: 'Hosting',
        status: same ? 'agreed' : 'changed',
        agreedText: baseSpecs.hosting || 'Not specified in baseline',
        newQuote: hi.evidence[0].quote,
        decision: null,
        note: same ? 'Matches agreed platform.' : 'Platform change requested.'
      });
    });

    // Catch "also add / can we include / plus a ..." unmapped asks conservatively as Changed / Needs review
    var extraAddRe = /\b(?:can we also add|also add|could we add|plus a|add an?)\s+([^.,!?;?]{3,42})/gi;
    var em;
    while ((em = extraAddRe.exec(newMessage)) !== null) {
      var phrase = em[1].trim();
      var alreadyCovered = changes.some(function (ch) {
        var nq = normalizeTextKey(ch.newQuote);
        var np = normalizeTextKey(phrase);
        return nq && np && (nq.indexOf(np) !== -1 || np.indexOf(nq) !== -1);
      });
      if (!alreadyCovered && phrase.length >= 3) {
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Scope addition',
          status: 'added',
          agreedText: 'Not in agreed brief',
          newQuote: em[0].trim(),
          decision: null,
          note: 'Flagged by addition phrase — verify against scope.'
        });
      }
    }

    // Also reflect unchanged explicit "also keep / unchanged" baseline items if any baseline specs not touched
    if (baseSpecs.primaryFeature && !changes.some(function (c) { return c.category === 'Features' && c.status === 'agreed'; }) && /\b(same|as before|still|keep)\b/i.test(newMessage)) {
      changes.push({
        id: 'drift-' + (idx++),
        category: 'Core deliverable',
        status: 'agreed',
        agreedText: baseSpecs.primaryFeature,
        newQuote: 'Unchanged from agreed baseline',
        decision: null,
        isBaselineCarry: true,
        note: 'No conflicting instruction detected.'
      });
    }

    if (baseSpecs.budget && !changes.some(function (c) { return c.category === 'Budget'; })) {
      changes.push({
        id: 'drift-' + (idx++),
        category: 'Budget',
        status: 'agreed',
        agreedText: baseSpecs.budget,
        newQuote: 'No budget change mentioned in new message',
        decision: null,
        isBaselineCarry: true,
        note: 'Note: added scope may require a separate quote discussion.'
      });
    }

    // Conservative Needs-review detection for substantive unmatched request clauses
    var matchedQuotesLower = changes
      .filter(function (c) { return !c.isBaselineCarry && c.newQuote; })
      .map(function (c) { return String(c.newQuote).toLowerCase(); });

    var explicitMatchesCount = matchedQuotesLower.length;
    var sentenceRe = /[^.!?\n;]+/g;
    var sm;
    var seenReviewSnippets = {};
    while ((sm = sentenceRe.exec(newMessage)) !== null) {
      var rawClause = sm[0];
      var trimmedBounds = trimMatchBounds(newMessage, sm.index, sm.index + rawClause.length);
      var clause = newMessage.slice(trimmedBounds.start, trimmedBounds.end);
      if (clause.length < 12) continue;
      var clLow = clause.toLowerCase();
      // Skip greetings / sign-offs / explicit same-as-before confirmations
      if (/^(hi|hey|hello|thanks|thank you|best|regards|cheers|quick update|hope you)/i.test(clLow) && clause.length < 30) continue;
      if (/\b(same|as before|no changes?|looks good|all good|keep everything)\b/i.test(clLow) && !/\b(add|also|change|switch|replace|integrate|remove|instead|move|redesign|new)\b/i.test(clLow)) continue;
      // Check if an explicit matched quote already covers this clause
      var alreadyCovered = matchedQuotesLower.some(function (mq) {
        return mq.length >= 4 && (clLow.indexOf(mq) !== -1 || mq.indexOf(clLow) !== -1);
      });
      if (alreadyCovered) continue;
      // Flag unmatched request-like or change-like phrasing conservatively as needs_review
      if (/\b(can we|could we|would you|please add|also add|also need|also want|integrate|integration|switch to|replace|instead of|redesign|support for|migrate|custom|automation|extra|additional|new section|new feature|change the|update the|move the|what about|how about|include|remove the|drop the|translate|multi-?language|mobile app|whatsapp|crm|analytics|seo|subscription|invoice|webhook|api)\b/i.test(clLow)) {
        var rKey = normalizeTextKey(clause);
        if (seenReviewSnippets[rKey]) continue;
        seenReviewSnippets[rKey] = true;
        changes.push({
          id: 'drift-' + (idx++),
          category: 'Needs review',
          status: 'needs_review',
          agreedText: 'Compare against agreed baseline',
          newQuote: clause,
          comparisonEvidence: makeEvidence(newMessage, 'comparison', 'cmp-1', trimmedBounds.start, trimmedBounds.end),
          decision: null,
          note: 'Unrecognized request phrasing — local rules cannot confirm equivalence. Review manually.'
        });
      }
    }

    // If message had text but ZERO explicit rules matched (even if baseline carries exist), emit Needs review
    if (explicitMatchesCount === 0 && !changes.some(function (c) { return c.status === 'needs_review'; })) {
      var fbBounds = trimMatchBounds(newMessage, 0, Math.min(newMessage.length, 160));
      var fbQuote = newMessage.slice(fbBounds.start, fbBounds.end);
      changes.push({
        id: 'drift-' + (idx++),
        category: 'Needs review',
        status: 'needs_review',
        agreedText: 'Agreed baseline',
        newQuote: fbQuote,
        comparisonEvidence: fbQuote ? makeEvidence(newMessage, 'comparison', 'cmp-1', fbBounds.start, fbBounds.end) : null,
        decision: null,
        note: 'No supported topic rule matched automatically. Compare this message manually against your baseline.'
      });
    }

    // Sort: added -> conflicting -> changed -> needs_review -> agreed
    var order = { added: 1, conflicting: 2, changed: 3, needs_review: 4, agreed: 5 };
    changes.sort(function (a, b) { return (order[a.status] || 9) - (order[b.status] || 9); });

    var counts = {
      all: changes.length,
      added: changes.filter(function (c) { return c.status === 'added'; }).length,
      changed: changes.filter(function (c) { return c.status === 'changed'; }).length,
      conflicting: changes.filter(function (c) { return c.status === 'conflicting'; }).length,
      needsReview: changes.filter(function (c) { return c.status === 'needs_review'; }).length,
      agreed: changes.filter(function (c) { return c.status === 'agreed'; }).length
    };
    counts.drift = counts.added + counts.changed + counts.conflicting;

    return {
      ok: true,
      scannedAt: new Date().toISOString(),
      baselineId: baseline.projectId,
      baselineTitle: baseline.title,
      baselineDate: baseline.agreedDateLabel,
      message: newMessage,
      changes: changes,
      counts: counts
    };
  }

  /* ---------- Append-Only Serializable Analysis Snapshot (TRD §2 & §5) ---------- */

  function createImmutableSnapshot(project, snapshot, meta) {
    meta = meta || {};
    var passNo = snapshot.passNo || ((project.replies || []).length + 1);
    return {
      id: 'analysis-' + passNo + '-' + Date.now().toString(36),
      requestId: project.requestId || 'req-1',
      passNo: passNo,
      engineVersion: snapshot.engineVersion || ENGINE_VERSION,
      createdAt: snapshot.createdAt || new Date().toISOString(),
      score: snapshot.score,
      totalDimensions: snapshot.totalDimensions,
      readinessPct: snapshot.readinessPct,
      replyCount: (project.replies || []).length,
      linkedQuestionIds: Array.isArray(meta.linkedQuestionIds) ? meta.linkedQuestionIds.slice() : [],
      counts: Object.assign({}, snapshot.counts),
      dimensionResults: snapshot.dimensionResults.map(function (d) {
        return { dimension: d.key, label: d.label, status: d.status, counted: Boolean(d.counted), hasConflict: Boolean(d.hasConflict) };
      }),
      upgrades: (snapshot.upgrades || []).map(function (u) {
        return {
          title: u.title,
          dimension: u.dimension,
          previous: u.previous,
          quote: u.quote,
          resolvedFromFindingId: u.resolvedFromFindingId || null
        };
      }),
      conflicts: (snapshot.conflicts || []).map(function (c) {
        return {
          key: c.key,
          title: c.title,
          originalQuote: c.originalQuote,
          replyQuote: c.replyQuote,
          resolution: c.resolution || null
        };
      })
    };
  }

  /* ---------- Build Baseline Snapshot from Project ---------- */

  /* Extract the structured spec set from any analysed snapshot.
     Used both by the Radar baseline and by timeline revision comparison.
     Note: a snapshot spec set is NOT an approved baseline on its own. */
  function specsFromSnapshot(snapshot) {
    var specs = {
      pages: null,
      primaryFeature: null,
      features: [],
      featureTopics: [],
      timeline: null,
      budget: null,
      style: null,
      hosting: null,
      approval: null,
      audience: null
    };
    var findings = (snapshot && snapshot.confirmedFindings) || [];
    findings.forEach(function (f) {
      if (f.topicKey === 'pages_count') specs.pages = f.label;
      if (f.dimension === 'features') {
        specs.features.push(f.label);
        specs.featureTopics.push(f.topicKey);
        if (!specs.primaryFeature) specs.primaryFeature = f.label;
      }
      if (f.dimension === 'timeline' && !specs.timeline) specs.timeline = f.label;
      if (f.dimension === 'budget' && !specs.budget) specs.budget = f.label;
      if (f.dimension === 'look_and_feel' && !specs.style) specs.style = f.label;
      if (f.dimension === 'hosting' && !specs.hosting) specs.hosting = f.label;
      if (f.dimension === 'approval' && !specs.approval) specs.approval = f.label;
      if (f.dimension === 'audience' && !specs.audience) specs.audience = f.label;
    });
    return specs;
  }

  /* Find the exact evidence quote backing a given spec label in a snapshot. */
  function quoteForValue(snapshot, value) {
    if (!snapshot || !value) return '';
    var findings = snapshot.confirmedFindings || [];
    for (var i = 0; i < findings.length; i++) {
      var f = findings[i];
      if (f.label === value && f.evidence && f.evidence[0] && f.evidence[0].quote) return f.evidence[0].quote;
    }
    return '';
  }

  function formatAgreedDate(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    try {
      return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function snapshotBaseline(project, snapshot) {
    var specs = specsFromSnapshot(snapshot);

    // Build concise summary list for Radar left card
    var summaryItems = [];
    if (specs.pages) summaryItems.push({ key: 'Scope', value: specs.pages });
    if (specs.primaryFeature) summaryItems.push({ key: 'Feature', value: specs.primaryFeature });
    if (specs.timeline) summaryItems.push({ key: 'Launch', value: specs.timeline });
    if (specs.budget) summaryItems.push({ key: 'Budget', value: specs.budget });
    if (summaryItems.length < 3 && specs.style) summaryItems.push({ key: 'Style', value: specs.style });
    if (summaryItems.length < 3 && specs.hosting) summaryItems.push({ key: 'Platform', value: specs.hosting });

    var nowIso = new Date().toISOString();
    return {
      projectId: project.id,
      title: project.title,
      agreedAt: project && project.agreedAt ? project.agreedAt : nowIso,
      agreedDateLabel: formatAgreedDate(project && project.agreedAt ? project.agreedAt : nowIso),
      score: snapshot.score,
      verified: true,
      specs: specs,
      summaryItems: summaryItems
    };
  }

  NS.Analyzer = {
    MAX_CHARS: MAX_CHARS,
    CUMULATIVE_REPLY_MAX_CHARS: CUMULATIVE_REPLY_MAX_CHARS,
    ENGINE_VERSION: ENGINE_VERSION,
    DIMENSIONS: DIMENSIONS,
    DIM_MAP: DIM_MAP,
    analyze: buildSnapshot,
    compareWithBaseline: compareWithBaseline,
    snapshotBaseline: snapshotBaseline,
    specsFromSnapshot: specsFromSnapshot,
    quoteForValue: quoteForValue,
    createImmutableSnapshot: createImmutableSnapshot,
    validateSpan: validateSpan
  };
})(window);
