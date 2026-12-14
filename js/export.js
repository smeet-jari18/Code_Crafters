/* ==========================================================================
   BriefReady — Plain-Text, Markdown, Email Export & Safe Clipboard Helpers
   Generates strictly plain text (never unescaped HTML).
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};

  function resolveFieldText(project, snapshot, key, fallback) {
    var edits = project.draftEdits || {};
    if (edits[key] && edits[key].trim()) {
      return { value: edits[key].trim(), quote: null, tag: 'User-edited' };
    }
    var dr = snapshot.dimensionResults.find(function (d) { return d.key === key; });
    if (dr && dr.status === 'confirmed') {
      return { value: dr.primaryLabel || dr.primaryQuote, quote: dr.primaryQuote, tag: 'Confirmed' };
    }
    if (dr && dr.status === 'unclear' && dr.unclearQuotes.length) {
      return { value: "To be confirmed (client wrote '" + dr.unclearQuotes[0] + "')", quote: dr.unclearQuotes.join(', '), tag: 'Unclear' };
    }
    return { value: fallback || 'To be confirmed', quote: null, tag: 'TBC' };
  }

  function formatToday() {
    try {
      return new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function formatOverview(project, snapshot) {
    if (project.draftEdits && project.draftEdits.overview && project.draftEdits.overview.trim()) {
      return project.draftEdits.overview.trim();
    }
    var deliv = snapshot.confirmedFindings.filter(function (f) { return f.dimension === 'deliverables'; }).map(function (f) { return f.label.toLowerCase(); });
    var feats = snapshot.confirmedFindings.filter(function (f) { return f.dimension === 'features'; }).slice(0, 2).map(function (f) { return f.label.toLowerCase(); });
    if (deliv.length && feats.length) {
      return 'A ' + deliv[0] + ' with ' + feats.join(' and ') + '.';
    }
    if (deliv.length) {
      return 'A ' + deliv[0] + ' based on the pasted client message.';
    }
    return 'Draft brief for ' + project.title + ' based on client inquiry.';
  }

  function isOverviewEdited(project) {
    return Boolean(project && project.draftEdits && project.draftEdits.overview && project.draftEdits.overview.trim());
  }

  function buildPlainTextBrief(project, snapshot, checklistItems) {
    var stamp = project.statusOverride === 'agreed' ? 'AGREED' : 'DRAFT';
    var today = formatToday();
    var ovText = formatOverview(project, snapshot);
    var ovEdited = isOverviewEdited(project);
    var lines = [];
    lines.push('PROJECT BRIEF: ' + project.title.toUpperCase() + ' [' + stamp + ']');
    lines.push('Prepared with BriefReady · ' + today + ' · Readiness: ' + snapshot.score + '/9 essentials confirmed');
    lines.push('------------------------------------------------------------');
    lines.push('');
    lines.push('OVERVIEW' + (ovEdited ? ' [User-edited]' : ''));
    lines.push(ovText);
    lines.push('');

    var aud = resolveFieldText(project, snapshot, 'audience');
    lines.push('TARGET AUDIENCE & GOAL [' + aud.tag + ']');
    lines.push(aud.value);
    if (aud.quote && aud.tag === 'Confirmed') lines.push('  Source quote: "' + aud.quote + '"');
    lines.push('');

    lines.push('DELIVERABLES & FEATURES');
    var core = snapshot.confirmedFindings.filter(function (f) {
      return f.dimension === 'deliverables' || f.dimension === 'features' || f.topicKey === 'pages_count';
    });
    if (core.length === 0) {
      lines.push('- To be confirmed (no explicit deliverables detected)');
    } else {
      core.forEach(function (f) {
        lines.push('- [Confirmed] ' + f.label);
        if (f.evidence && f.evidence[0]) {
          lines.push('  Source quote: "' + f.evidence[0].quote + '"');
        }
      });
    }
    lines.push('');

    if (snapshot.excludedFindings && snapshot.excludedFindings.length) {
      lines.push('EXPLICIT EXCLUSIONS (OUT OF SCOPE)');
      snapshot.excludedFindings.forEach(function (ex) {
        lines.push('- [Excluded] ' + ex.label + (ex.evidence && ex.evidence[0] ? ' ("' + ex.evidence[0].quote + '")' : ''));
      });
      lines.push('');
    }

    var style = resolveFieldText(project, snapshot, 'look_and_feel');
    lines.push('LOOK AND FEEL [' + style.tag + ']');
    lines.push(style.value);
    if (style.quote && style.tag === 'Confirmed') lines.push('  Source quote: "' + style.quote + '"');
    lines.push('');

    var tl = resolveFieldText(project, snapshot, 'timeline');
    lines.push('TIMELINE [' + tl.tag + ']');
    lines.push(tl.value);
    if (tl.quote && tl.tag === 'Confirmed') lines.push('  Source quote: "' + tl.quote + '"');
    lines.push('');

    var bud = resolveFieldText(project, snapshot, 'budget');
    lines.push('BUDGET [' + bud.tag + ']');
    lines.push(bud.value);
    if (bud.quote && bud.tag === 'Confirmed') lines.push('  Source quote: "' + bud.quote + '"');
    lines.push('');

    var host = resolveFieldText(project, snapshot, 'hosting');
    var appr = resolveFieldText(project, snapshot, 'approval');
    lines.push('RESPONSIBILITIES & SIGN-OFF');
    lines.push('- Hosting & platform [' + host.tag + ']: ' + host.value);
    lines.push('- Approval & final sign-off [' + appr.tag + ']: ' + appr.value);

    if (checklistItems && checklistItems.length) {
      lines.push('');
      lines.push('DELIVERABLES CHECKLIST');
      checklistItems.forEach(function (c) {
        lines.push((c.confirmed ? '[x] ' : '[ ] ') + c.label + ' (' + (c.confirmed ? 'Confirmed' : 'TBC') + ')');
      });
    }

    lines.push('');
    lines.push('------------------------------------------------------------');
    lines.push('Prepared locally with BriefReady. Verified quotes reflect exact client wording; manual draft edits are labeled [User-edited] and do not alter readiness.');
    return lines.join('\n');
  }

  function buildMarkdownBrief(project, snapshot, checklistItems) {
    var stamp = project.statusOverride === 'agreed' ? 'AGREED' : 'DRAFT';
    var today = formatToday();
    var ovText = formatOverview(project, snapshot);
    var ovEdited = isOverviewEdited(project);
    var lines = [];
    lines.push('# Project brief: ' + project.title);
    lines.push('');
    lines.push('**Status:** `' + stamp + '` · **Readiness:** ' + snapshot.score + '/9 essentials confirmed · **Date:** ' + today);
    lines.push('');
    lines.push('## Overview' + (ovEdited ? ' *(User-edited)*' : ''));
    lines.push(ovText);
    lines.push('');

    var aud = resolveFieldText(project, snapshot, 'audience');
    lines.push('## Target audience & goal');
    lines.push(aud.value + ' *(' + aud.tag + ')*');
    if (aud.quote && aud.tag === 'Confirmed') lines.push('> “' + aud.quote + '”');
    lines.push('');

    lines.push('## Deliverables');
    var core = snapshot.confirmedFindings.filter(function (f) {
      return f.dimension === 'deliverables' || f.dimension === 'features' || f.topicKey === 'pages_count';
    });
    if (core.length === 0) {
      lines.push('- To be confirmed');
    } else {
      core.forEach(function (f) {
        lines.push('- **' + f.label + '** *(Confirmed)*');
        if (f.evidence && f.evidence[0]) {
          lines.push('  > “' + f.evidence[0].quote + '”');
        }
      });
    }
    lines.push('');

    if (snapshot.excludedFindings && snapshot.excludedFindings.length) {
      lines.push('## Explicit exclusions');
      snapshot.excludedFindings.forEach(function (ex) {
        lines.push('- **' + ex.label + '** *(Out of scope)*' + (ex.evidence && ex.evidence[0] ? ' — “' + ex.evidence[0].quote + '”' : ''));
      });
      lines.push('');
    }

    var style = resolveFieldText(project, snapshot, 'look_and_feel');
    lines.push('## Look and feel');
    lines.push(style.value + ' *(' + style.tag + ')*');
    if (style.quote && style.tag === 'Confirmed') lines.push('> “' + style.quote + '”');
    lines.push('');

    var tl = resolveFieldText(project, snapshot, 'timeline');
    lines.push('## Timeline');
    lines.push(tl.value + ' *(' + tl.tag + ')*');
    if (tl.quote && tl.tag === 'Confirmed') lines.push('> “' + tl.quote + '”');
    lines.push('');

    var bud = resolveFieldText(project, snapshot, 'budget');
    lines.push('## Budget');
    lines.push(bud.value + ' *(' + bud.tag + ')*');
    if (bud.quote && bud.tag === 'Confirmed') lines.push('> “' + bud.quote + '”');
    lines.push('');

    var host = resolveFieldText(project, snapshot, 'hosting');
    var appr = resolveFieldText(project, snapshot, 'approval');
    lines.push('## Responsibilities');
    lines.push('- **Hosting & platform:** ' + host.value + ' *(' + host.tag + ')*');
    lines.push('- **Final sign-off:** ' + appr.value + ' *(' + appr.tag + ')*');

    if (checklistItems && checklistItems.length) {
      lines.push('');
      lines.push('## Deliverables checklist');
      checklistItems.forEach(function (c) {
        lines.push('- [' + (c.confirmed ? 'x' : ' ') + '] ' + c.label + ' — *' + (c.confirmed ? 'Confirmed' : 'TBC') + '*');
      });
    }

    lines.push('');
    lines.push('---');
    lines.push('*Prepared locally with BriefReady. Verified quotes reflect exact client wording; manual edits are labeled User-edited.*');
    return lines.join('\n');
  }

  function buildEmailBrief(project, snapshot, session) {
    var sender = (session && session.name) ? session.name : 'Your team';
    var workspace = (session && session.workspace) ? session.workspace : '';
    var openQs = snapshot.questions.slice(0, 6);
    var lines = [];
    lines.push('Subject: Draft project brief — ' + project.title + ' (' + snapshot.score + '/9 confirmed)');
    lines.push('');
    lines.push('Hi there,');
    lines.push('');
    lines.push('Thanks for sending over the details for ' + project.title.toLowerCase() + '. Below is a quick summary of what we have confirmed so far using your exact notes:');
    lines.push('');
    snapshot.confirmedFindings.forEach(function (f) {
      lines.push('• ' + f.label + (f.evidence && f.evidence[0] ? ' (“' + f.evidence[0].quote + '”)' : ''));
    });
    if (snapshot.confirmedFindings.length === 0) {
      lines.push('• (No confirmed deliverables detected yet — please confirm core scope below.)');
    }
    if (openQs.length > 0) {
      lines.push('');
      lines.push('Before we lock the brief and timeline, could you confirm these ' + openQs.length + ' quick points?');
      lines.push('');
      openQs.forEach(function (q, i) {
        lines.push((i + 1) + '. ' + q.text);
      });
    } else {
      lines.push('');
      lines.push('All 9 essential brief items are confirmed. Please reply to confirm you are happy for us to proceed.');
    }
    lines.push('');
    lines.push('Best regards,');
    lines.push(sender + (workspace ? ' · ' + workspace : ''));
    return lines.join('\n');
  }

  function buildQuestionsPreview(project, questions, mode, session) {
    var list = questions || [];
    var sender = (session && session.firstName) ? session.firstName : 'Team';
    var titleLower = (project.title || 'project').toLowerCase();

    if (list.length === 0) {
      return 'No questions selected. Tick “Include” on any question card to add it here.';
    }

    if (mode === 'chat') {
      var chatLines = ['Hey! Quick follow-up on the ' + titleLower + ' notes before we kick off:'];
      list.forEach(function (q, i) {
        chatLines.push((i + 1) + ') ' + q.text);
      });
      chatLines.push('Reply right here whenever convenient — thank you!');
      return chatLines.join('\n');
    }

    if (mode === 'email') {
      var emailLines = [
        'Subject: Quick clarifications — ' + project.title,
        '',
        'Hi there,',
        '',
        'Thanks for sending over the ' + titleLower + ' notes. Before we map out the build and timeline, could you clarify a few quick points?',
        ''
      ];
      list.forEach(function (q, i) {
        emailLines.push((i + 1) + '. [' + q.priority + '] ' + q.text);
      });
      emailLines.push('');
      emailLines.push('Once we have these confirmed, I will send back the updated project brief for sign-off.');
      emailLines.push('');
      emailLines.push('Best,');
      emailLines.push(sender);
      return emailLines.join('\n');
    }

    // Default inline preview / Copy all
    var out = [
      'Hi there — thanks for sending over the ' + titleLower + ' notes. Before we map out the build, could you clarify a few quick points?',
      ''
    ];
    list.forEach(function (q, i) {
      out.push((i + 1) + '. ' + q.text);
    });
    return out.join('\n');
  }

  function buildRadarResponseText(scan, session) {
    var sender = (session && session.name) ? session.name : 'Your team';
    var lines = [];
    lines.push('Subject: Scope update review — ' + scan.baselineTitle);
    lines.push('');
    lines.push('Hi there,');
    lines.push('');
    lines.push('Thanks for the update. I compared your latest note against our agreed brief (' + scan.baselineDate + '):');
    lines.push('');
    scan.changes.forEach(function (ch) {
      if (ch.status === 'agreed' && ch.isBaselineCarry) return;
      var statusWord = ch.status === 'added' ? 'New addition'
        : (ch.status === 'conflicting' ? 'Conflict'
          : (ch.status === 'changed' ? 'Change'
            : (ch.status === 'needs_review' ? 'Needs manual review' : 'Already agreed')));
      var decisionWord = ch.decision ? (' → Decision: ' + ch.decision.charAt(0).toUpperCase() + ch.decision.slice(1)) : '';
      lines.push('• ' + ch.category + ' (' + statusWord + '): Agreed "' + ch.agreedText + '" vs new “' + ch.newQuote + '”' + decisionWord);
    });
    lines.push('');
    lines.push('Let us know how you would like to proceed on any open items before we adjust the timeline or quote.');
    lines.push('');
    lines.push('Best,');
    lines.push(sender);
    return lines.join('\n');
  }

  function downloadMarkdown(project, markdownText) {
    var slug = (project.title || 'brief').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brief';
    var blob = new Blob([markdownText], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = slug + '-brief.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function downloadJson(filename, jsonText) {
    var safeName = String(filename || 'briefready-backup.json').replace(/[^a-zA-Z0-9._-]+/g, '-');
    var blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && global.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return { ok: true };
      }).catch(function () {
        return execCommandFallback(text);
      });
    }
    return Promise.resolve(execCommandFallback(text));
  }

  function execCommandFallback(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok ? { ok: true } : { ok: false, error: 'COPY_BLOCKED' };
    } catch (err) {
      return { ok: false, error: 'COPY_BLOCKED' };
    }
  }

  /* ---- Encrypted backup (AES-256-GCM, WebCrypto) ----
     Export all local projects as a passphrase-protected .json; import restores them. */
  async function buildEncryptedBackup(payload, passphrase) {
    if (!NS.Crypto || !NS.Crypto.seal) return { ok: false, error: 'Encryption unavailable.' };
    var res = await NS.Crypto.seal({ v: 1, kind: 'briefready-backup', at: Date.now(), data: payload }, passphrase);
    if (!res.ok) return { ok: false, error: 'Could not encrypt backup.' };
    return { ok: true, blob: res.blob };
  }

  async function parseEncryptedBackup(blob, passphrase) {
    if (!NS.Crypto || !NS.Crypto.unseal) return { ok: false, error: 'Encryption unavailable.' };
    var res = await NS.Crypto.unseal(blob, passphrase);
    if (!res.ok) return { ok: false, error: res.code === 'WRONG_PASSPHRASE' ? 'Wrong passphrase (or the file is corrupted).' : 'Could not read backup.' };
    var obj = res.value;
    if (!obj || obj.kind !== 'briefready-backup' || typeof obj.data !== 'object') {
      return { ok: false, error: 'Not a BriefReady backup file.' };
    }
    return { ok: true, data: obj.data, at: obj.at };
  }

  NS.Export = {
    resolveFieldText: resolveFieldText,
    formatOverview: formatOverview,
    buildPlainTextBrief: buildPlainTextBrief,
    buildMarkdownBrief: buildMarkdownBrief,
    buildEmailBrief: buildEmailBrief,
    buildQuestionsPreview: buildQuestionsPreview,
    buildEncryptedBackup: buildEncryptedBackup,
    parseEncryptedBackup: parseEncryptedBackup,
    buildRadarResponseText: buildRadarResponseText,
    downloadMarkdown: downloadMarkdown,
    downloadJson: downloadJson,
    copyText: copyText
  };
})(window);
