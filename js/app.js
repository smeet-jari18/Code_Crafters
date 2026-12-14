/* ==========================================================================
   BriefReady — Single-Page Application Controller (Pure Vanilla JavaScript)
   All 18 Editorial Stationery screens, deterministic analysis, safe DOM rendering
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady;
  var icon = NS.icon;
  var Analyzer = NS.Analyzer;
  var Data = NS.Data;
  var Storage = NS.Storage;
  var Share = NS.Share;
  var Export = NS.Export;

  /* ---------- Safe HTML Escaping ---------- */

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(str) {
    return esc(str);
  }

  function formatNumber(n) {
    try { return Number(n).toLocaleString('en-US'); } catch (e) { return String(n); }
  }

  function getGreeting() {
    var hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function getInitials(name) {
    var parts = String(name || 'BR').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function migrateLegacyDemoSession(session) {
    if (!session || typeof session !== 'object') return session;
    var legacyMap = {
      elena: { oldNames: ['Elena Vance'], nextId: 'smeet' },
      smee: { oldNames: ['Smee'], nextId: 'smeet' },
      marcus: { oldNames: ['Marcus Chen'], nextId: 'prince' },
      prince: { oldNames: ['Prince'], nextId: 'prince' },
      priya: { oldNames: ['Priya Nair'], nextId: 'shivansh' },
      shivansh: { oldNames: ['Shivansh'], nextId: 'shivansh' },
      liam: { oldNames: ['Liam Thorne'], nextId: 'omkar' },
      omkar: { oldNames: ['Omkar'], nextId: 'omkar' },
      clara: { oldNames: ['Clara Bennett'], nextId: 'prafull' },
      prafull: { oldNames: ['Prafull'], nextId: 'prafull' }
    };
    var entry = legacyMap[session.id];
    if (!entry || entry.oldNames.indexOf(session.name) === -1) return session;
    var replacement = Data.DEMO_ACCOUNTS.find(function (a) { return a.id === entry.nextId; });
    if (!replacement) return session;
    var upgraded = {
      id: replacement.id,
      role: session.role || replacement.role,
      name: replacement.name,
      firstName: replacement.firstName,
      initials: replacement.initials,
      workspace: session.workspace || replacement.workspace,
      email: replacement.email,
      focus: replacement.focus,
      statusPill: replacement.statusPill,
      statusIcon: replacement.statusIcon
    };
    Storage.saveSession(upgraded);
    return upgraded;
  }

  /* ---------- Application State ---------- */

  var state = {
    session: migrateLegacyDemoSession(Storage.loadSession()),
    settings: Storage.loadSettings(),
    projects: Storage.loadProjects(),
    welcomeStep: 1,
    selectedRoleId: 'smeet',
    passcodeVisible: false,

    // New Request composer draft
    composerText: Data.EXAMPLE_REQUESTS[0].text,
    composerSource: 'Client inquiry · Message',
    composerError: null,
    composerIsExample: true,

    // Request workspace transient UI state
    selectedSpanId: null,       // inline highlight or margin note id
    spanFilter: null,           // null | 'confirmed' | 'unclear' | 'missing'
    dismissedPopover: false,
    editingTitle: false,

    // Findings tab
    findingsFilter: 'all',
    highlightDim: null,

    // Questions tab
    questionsFilter: 'all',
    questionsExpanded: false,
    addingCustomQuestion: false,

    sharePassphrase: null,
    sharedHash: null,
    exportShareEncrypt: false,
    exportShareExpiry: 0,
    exportSharePassphrase: '',
    aiSuggestion: null,
    questionRewrites: [],
    pendingAiSuggestEl: null,

    // Brief tab
    editingPillKey: null,
    activeOutline: 'sec-overview',

    // Reply screen
    replyText: '',
    replyLinkedIds: [],
    replyPresetMenuOpen: false,
    replyError: null,
    lastMergeMeta: null,        // { projectId, beforeScore, replyId }

    // History screen
    historySearch: '',
    historyFilter: 'all',
    deletedBuffer: null,        // { project, index }

    // Radar screen
    radarProjectId: 'proj-bakery',
    radarMessage: Data.RADAR_SAMPLE_MESSAGES['proj-bakery'],
    radarError: null,
    lastScan: Storage.loadLastScan(),
    scanFilter: 'all',

    // Shared view decoded payload
    sharedPayload: null,
    sharedError: null,
    sharedUrl: '',

    // Settings subnav
    settingsSection: 'reading-motion',

    // Global UI state
    userMenuOpen: false,
    offlineSimulated: false,
    deferredInstallPrompt: null,
    exportShareUrl: '',
    exportShareProjectId: null,
    exportShareChecked: false,
    exportShareError: null,
    activeDrawer: null,
    activeModal: null,
    pendingMerge: null,
    swStatus: 'unsupported',
    lastFocusedEl: null,
    crossTabConflict: false
  };

  // Cache computed snapshots by project revision key for fast renders
  var snapshotCache = {};

  function getSnapshot(project) {
    if (!project) return null;
    var key = project.id + '|' + project.requestText.length + '|' + project.requestText.slice(0, 32) + '|' +
      JSON.stringify(project.replies || []) + '|' + JSON.stringify(project.resolutions || {});
    if (snapshotCache[key]) return snapshotCache[key];
    var snap = Analyzer.analyze({
      requestText: project.requestText,
      replies: project.replies || [],
      resolutions: project.resolutions || {}
    });
    snapshotCache[key] = snap;
    return snap;
  }

  function invalidateCache() {
    snapshotCache = {};
  }

  function getProject(id) {
    return state.projects.find(function (p) { return p.id === id; }) || null;
  }

  function getProjectStatus(project, snap) {
    if (project.statusOverride === 'agreed') {
      return { key: 'agreed', label: 'Agreed', chipClass: 'chip--confirmed', iconName: 'verified', short: 'Agreed ' + snap.score + '/9' };
    }
    if (snap.score >= 7 && snap.conflicts.every(function (c) { return Boolean(c.resolution); })) {
      return { key: 'ready', label: 'Brief ready', chipClass: 'chip--confirmed', iconName: 'check_circle', short: 'Brief ready ' + snap.score + '/9' };
    }
    return { key: 'waiting', label: 'Waiting', chipClass: 'chip--unclear', iconName: 'warning', short: 'Waiting ' + snap.score + '/9' };
  }

  function getEffectiveQuestions(project, snap) {
    var excluded = project.excludedQuestionIds || [];
    var base = snap.questions.map(function (q) {
      return Object.assign({}, q, { included: excluded.indexOf(q.id) === -1 });
    });
    var extras = (project.addedQuestions || []).concat(project.customQuestions || []);
    extras.forEach(function (eq) {
      var exists = base.some(function (b) { return b.id === eq.id || b.text.toLowerCase() === eq.text.toLowerCase(); });
      if (!exists) {
        base.push(Object.assign({}, eq, { included: excluded.indexOf(eq.id) === -1 }));
      }
    });
    var pOrder = { P1: 1, P2: 2, P3: 3 };
    base.sort(function (a, b) { return (pOrder[a.priority] || 9) - (pOrder[b.priority] || 9); });
    return base;
  }

  function getChecklistItems(project, snap) {
    var overrides = project.checklistOverrides || {};
    var items = [];
    var seen = {};

    function addItem(id, label, defaultConfirmed, meta, quote, isCustom) {
      if (seen[id]) return;
      seen[id] = true;
      var confirmed = Object.prototype.hasOwnProperty.call(overrides, id) ? Boolean(overrides[id]) : defaultConfirmed;
      var isManual = Object.prototype.hasOwnProperty.call(overrides, id) && overrides[id] !== defaultConfirmed;
      items.push({
        id: id,
        label: label,
        confirmed: confirmed,
        isManual: isManual,
        meta: isManual ? (confirmed ? 'Manually checked · user review' : 'Marked TBC manually') : meta,
        quote: quote || '',
        isCustom: Boolean(isCustom)
      });
    }

    var pagesF = snap.confirmedFindings.find(function (f) { return f.topicKey === 'pages_count'; });
    var delivF = snap.confirmedFindings.find(function (f) { return f.dimension === 'deliverables'; });
    if (pagesF && delivF) {
      var pagePrefix = pagesF.label.replace(/\s+pages$/i, '-page');
      addItem('chk-deliv', pagePrefix + ' ' + project.title.toLowerCase(), true,
        'Core scope · ' + (pagesF.replyNumber ? 'Reply ' + pagesF.replyNumber : 'Line ' + pagesF.evidence[0].line),
        pagesF.evidence[0].quote);
    } else if (delivF) {
      addItem('chk-deliv', delivF.label, true,
        'Core scope · ' + (delivF.replyNumber ? 'Reply ' + delivF.replyNumber : 'Line ' + delivF.evidence[0].line),
        delivF.evidence[0].quote);
    } else {
      addItem('chk-deliv', 'Primary deliverable', false, 'Awaiting client confirmation', '');
    }

    var featList = snap.confirmedFindings.filter(function (f) { return f.dimension === 'features'; });
    if (featList.length > 0) {
      featList.slice(0, 3).forEach(function (f, i) {
        addItem('chk-feat-' + i, f.label, true,
          (f.category || 'Feature') + ' · ' + (f.replyNumber ? 'Reply ' + f.replyNumber : 'Line ' + f.evidence[0].line),
          f.evidence[0].quote);
      });
    } else {
      addItem('chk-feat-0', 'Core features & functionality', false, 'Awaiting client confirmation', '');
    }

    var tlDim = snap.dimensionResults.find(function (d) { return d.key === 'timeline'; });
    if (tlDim && tlDim.status === 'confirmed') {
      var tf = tlDim.confirmedItems[0];
      addItem('chk-timeline', 'Launch target: ' + tf.label, true,
        'Timeline · ' + (tf.replyNumber ? 'Reply ' + tf.replyNumber : 'Line ' + tf.evidence[0].line),
        tf.evidence[0].quote);
    } else {
      addItem('chk-timeline', 'Target launch date', false,
        tlDim && tlDim.unclearQuotes.length ? 'Client wrote “' + tlDim.unclearQuotes[0] + '”' : 'Awaiting client confirmation', '');
    }

    var budDim = snap.dimensionResults.find(function (d) { return d.key === 'budget'; });
    if (budDim && budDim.status === 'confirmed') {
      var bf = budDim.confirmedItems[0];
      addItem('chk-budget', 'Budget: ' + bf.label, true,
        'Commercial · ' + (bf.replyNumber ? 'Reply ' + bf.replyNumber : 'Line ' + bf.evidence[0].line),
        bf.evidence[0].quote);
    } else {
      addItem('chk-budget', 'Budget range', false,
        budDim && budDim.unclearQuotes.length ? 'Client wrote “' + budDim.unclearQuotes[0] + '”' : 'Awaiting client confirmation', '');
    }

    var appDim = snap.dimensionResults.find(function (d) { return d.key === 'approval'; });
    if (appDim && appDim.status === 'confirmed') {
      var af = appDim.confirmedItems[0];
      addItem('chk-approval', 'Final sign-off: ' + af.label.replace(/^(?:final\s+)?(?:sign[\s-]?off|approval)\s*(?:is\s*(?:with|by)?|:)\s*/i, ''), true,
        'Client reviewer assigned',
        af.evidence[0].quote);
    } else {
      addItem('chk-approval', 'Final sign-off owner', false, 'Awaiting client confirmation', '');
    }

    var hostDim = snap.dimensionResults.find(function (d) { return d.key === 'hosting'; });
    if (hostDim && hostDim.status === 'confirmed') {
      var hf = hostDim.confirmedItems[0];
      addItem('chk-hosting', 'Hosting & platform: ' + hf.label, true,
        'Technical · ' + (hf.replyNumber ? 'Reply ' + hf.replyNumber : 'Line ' + hf.evidence[0].line),
        hf.evidence[0].quote);
    } else {
      addItem('chk-hosting', 'Hosting & domain owner', false, 'Awaiting client confirmation', '');
    }

    (project.customChecklistItems || []).forEach(function (ci) {
      addItem(ci.id, ci.label, Boolean(ci.confirmed), 'Added manually', '', true);
    });

    return items;
  }

  function ensureInitialSnapshot(project) {
    if (!project) return;
    if (!Array.isArray(project.analyses)) project.analyses = [];
    if (project.analyses.length === 0) {
      var baseSnap = Analyzer.analyze({ requestText: project.requestText, replies: [], resolutions: {} });
      if (baseSnap.ok) {
        var s1 = Analyzer.createImmutableSnapshot(project, baseSnap);
        s1.passNo = 1;
        s1.createdAt = project.createdAt || s1.createdAt;
        project.analyses.push(s1);
      }
      if ((project.replies || []).length > 0) {
        var curSnap = getSnapshot(project);
        if (curSnap && curSnap.ok) {
          project.analyses.push(Analyzer.createImmutableSnapshot(project, curSnap));
        }
      }
    }
  }

  function renderSaveStatusHtml() {
    var st = Storage.getSaveState();
    var cls = 'save-status-line';
    var label = 'Saved locally';
    if (st.state === 'memory-only' || (!st.ok && !Storage.getRecoveryInfo())) {
      cls += ' is-warn';
      label = 'Not saved — memory only';
    }
    if (st.state === 'error' || Storage.getRecoveryInfo()) {
      cls += ' is-error';
      label = 'Storage warning — export copy';
    }
    return '<div class="' + cls + '" role="status" aria-live="polite" title="' + escapeAttr(st.error || 'Saved in browser localStorage on this device only.') + '">' +
      '<span class="save-status-dot" aria-hidden="true"></span>' +
      '<span>' + esc(label) + '</span>' +
    '</div>';
  }

  function refreshSaveStatusIndicators() {
    var els = document.querySelectorAll('.save-status-line');
    if (!els.length) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = renderSaveStatusHtml();
    var fresh = tmp.firstChild;
    els.forEach(function (el) {
      el.className = fresh.className;
      el.title = fresh.title;
      el.innerHTML = fresh.innerHTML;
    });
  }

  function persistProjects(silent) {
    var res = Storage.saveProjects(state.projects);
    refreshSaveStatusIndicators();
    if (!res.ok && !silent) {
      showToast(res.error, { tone: 'paper', iconName: 'warning', duration: 6000 });
    }
    return res.ok;
  }

  function resolveEffectiveTheme() {
    var t = state.settings.theme || 'light';
    if (t === 'dark') return 'dark';
    if (t === 'system' && global.matchMedia) {
      return global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  }

  function prefersReducedMotionNow() {
    if (Boolean(state.settings.reduceMotion)) return true;
    try {
      return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function syncAmbientVideo() {
    var mode = state.settings.ambientVideo;
    if (mode !== 'everywhere' && mode !== 'signin' && mode !== 'off') mode = 'everywhere';
    document.body.setAttribute('data-bg-mode', mode);
    var video = document.getElementById('br-ambient-video');
    if (!video) return;
    var isHero = document.body.classList.contains('br-is-hero-route');
    var shouldPlay = !document.hidden && !prefersReducedMotionNow() && (mode === 'everywhere' || (mode === 'signin' && isHero));
    if (shouldPlay) {
      var p = video.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } else {
      try { video.pause(); } catch (e) { /* ignore */ }
    }
  }

  function applySettings() {
    document.documentElement.style.setProperty('--quote-size', state.settings.textSize + 'px');
    document.body.classList.toggle('reduce-motion', Boolean(state.settings.reduceMotion));
    var effTheme = resolveEffectiveTheme();
    document.body.classList.toggle('theme-dark', effTheme === 'dark');
    var themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', effTheme === 'dark' ? '#181311' : '#F7ECE4');
    syncAmbientVideo();
  }

  /* Accessible Focus Trap & Focus Restoration (FR-13 / ui-ux.md §6) */
  var FOCUSABLE_SEL = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function captureFocusOrigin() {
    if (!state.lastFocusedEl && document.activeElement && document.activeElement !== document.body) {
      state.lastFocusedEl = document.activeElement;
    }
  }

  function focusInsideDialog(host, preferredEl) {
    var dialog = host.querySelector('[role="dialog"]') || host;
    if (preferredEl && typeof preferredEl.focus === 'function') {
      preferredEl.focus();
      return;
    }
    var list = dialog.querySelectorAll(FOCUSABLE_SEL);
    if (list.length > 0) {
      list[0].focus();
    } else {
      dialog.setAttribute('tabindex', '-1');
      dialog.focus();
    }
  }

  function restoreFocusOrigin() {
    var prev = state.lastFocusedEl;
    state.lastFocusedEl = null;
    if (prev && document.contains(prev) && typeof prev.focus === 'function') {
      prev.focus();
    }
  }

  function trapFocusInContainer(e, host) {
    if (!host || host.hidden) return false;
    var dialog = host.querySelector('[role="dialog"]') || host;
    var nodes = Array.prototype.slice.call(dialog.querySelectorAll(FOCUSABLE_SEL)).filter(function (el) {
      return el.offsetParent !== null || el === document.activeElement;
    });
    if (nodes.length === 0) return false;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !dialog.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last || !dialog.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
    return true;
  }

  function announce(msg) {
    var el = document.getElementById('sr-announcer');
    if (!el) return;
    el.textContent = '';
    setTimeout(function () { el.textContent = msg; }, 30);
  }

  function updateOfflineBanner() {
    var banner = document.getElementById('offline-banner');
    var iconHost = banner.querySelector('.offline-banner-icon');
    var dismissBtn = document.getElementById('offline-banner-dismiss');
    var show = !navigator.onLine || state.offlineSimulated;
    iconHost.innerHTML = icon('wifi_off', 'icon--sm');
    banner.hidden = !show;
    dismissBtn.hidden = !state.offlineSimulated;
  }

  /* ---------- Editorial Motion Helpers (Respects Reduce Motion) ---------- */

  var lastRouteAnimKey = null;
  var filterRefreshTimer = null;
  var themeTransitionTimer = null;
  var toastLeaveTimer = null;

  function isReducedMotion() {
    if (state.settings && state.settings.reduceMotion) return true;
    try {
      return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function animateNumber(el, from, to, suffix, duration) {
    if (!el) return;
    var sfx = suffix || '';
    if (isReducedMotion() || from === to || typeof global.requestAnimationFrame !== 'function') {
      el.textContent = to + sfx;
      return;
    }
    var dur = duration || 580;
    var startTs = null;
    function step(ts) {
      if (startTs === null) startTs = ts;
      var t = Math.min(1, (ts - startTs) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      var val = Math.round(from + (to - from) * eased);
      el.textContent = val + sfx;
      if (t < 1 && el.isConnected) global.requestAnimationFrame(step);
      else el.textContent = to + sfx;
    }
    el.textContent = from + sfx;
    global.requestAnimationFrame(step);
  }

  function triggerFilterRefresh() {
    if (isReducedMotion()) return;
    document.body.classList.add('br-filter-refresh');
    if (filterRefreshTimer) clearTimeout(filterRefreshTimer);
    filterRefreshTimer = setTimeout(function () {
      document.body.classList.remove('br-filter-refresh');
    }, 480);
  }

  function pulseThemeTransition() {
    if (isReducedMotion()) return;
    document.body.classList.add('theme-transitioning');
    if (themeTransitionTimer) clearTimeout(themeTransitionTimer);
    themeTransitionTimer = setTimeout(function () {
      document.body.classList.remove('theme-transitioning');
    }, 300);
  }

  /* ---------- Toast System ---------- */

  var toastTimer = null;

  function showToast(message, opts) {
    opts = opts || {};
    var host = document.getElementById('toast-host');
    if (!host) return;
    if (toastTimer) clearTimeout(toastTimer);
    if (toastLeaveTimer) clearTimeout(toastLeaveTimer);
    var tone = opts.tone === 'paper' ? 'toast--paper' : 'toast--dark';
    var ic = opts.iconName ? icon(opts.iconName, 'icon--sm') : icon('check_circle', 'icon--sm');
    var actionHtml = opts.actionLabel
      ? '<span aria-hidden="true" style="opacity:0.45">·</span><button type="button" class="toast-action" id="toast-action-btn">' + esc(opts.actionLabel) + '</button>'
      : '';

    host.innerHTML = '<div class="toast ' + tone + '">' + ic + '<span>' + esc(message) + '</span>' + actionHtml + '</div>';
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      var btn = document.getElementById('toast-action-btn');
      if (btn) {
        btn.addEventListener('click', function () {
          host.innerHTML = '';
          opts.onAction();
        });
      }
    }
    announce(message);
    var wait = opts.duration || 3600;
    toastTimer = setTimeout(function () {
      var el = host.querySelector('.toast');
      if (el && !isReducedMotion()) {
        el.classList.add('is-leaving');
        toastLeaveTimer = setTimeout(function () { host.innerHTML = ''; }, 210);
      } else {
        host.innerHTML = '';
      }
    }, wait);
  }

  /* ---------- Clipboard With Graceful Blocked Fallback ---------- */

  function copyWithFallback(text, successMsg) {
    Export.copyText(text).then(function (res) {
      if (res.ok) {
        showToast(successMsg || 'Copied to clipboard', { tone: 'dark', iconName: 'check_circle' });
      } else {
        openCopyFallbackModal(text);
      }
    });
  }

  /* ---------- Hash Router ---------- */

  function parseRoute() {
    var hash = global.location.hash || '';
    if (hash.indexOf(Share.PREFIX) === 0 || (Share.PREFIX2 && hash.indexOf(Share.PREFIX2) === 0)) {
      return { name: 'shared-fragment', hash: hash };
    }
    var cleaned = hash.replace(/^#\/?/, '').split('?')[0];
    if (!cleaned) {
      if (!state.session) return { name: 'signin' };
      return { name: 'new' };
    }
    var parts = cleaned.split('/').filter(Boolean);
    if (parts[0] === 'signin') return { name: 'signin' };
    if (parts[0] === 'welcome') return { name: 'welcome' };
    if (parts[0] === 'new') return { name: 'new' };
    if (parts[0] === 'history') return { name: 'history' };
    if (parts[0] === 'radar' && parts[1] === 'scan') return { name: 'radar-scan' };
    if (parts[0] === 'radar') return { name: 'radar' };
    if (parts[0] === 'settings') return { name: 'settings' };
    if (parts[0] === 'states') return { name: 'states' };
    if (parts[0] === 'shared' && parts[1]) return { name: 'shared-project', id: decodeURIComponent(parts[1]) };
    if (parts[0] === 'project' && parts[1]) {
      var tab = parts[2] || 'request';
      if (['request', 'findings', 'questions', 'brief', 'checklist', 'reply', 'merged', 'timeline'].indexOf(tab) !== -1) {
        return { name: 'project', id: decodeURIComponent(parts[1]), tab: tab };
      }
    }
    return { name: 'not-found' };
  }

  function navigate(hashPath) {
    closeMobileNav();
    state.userMenuOpen = false;
    state.replyPresetMenuOpen = false;
    if (global.location.hash === hashPath) {
      render();
    } else {
      global.location.hash = hashPath;
    }
  }

  function ensureSession() {
    if (!state.session) {
      var def = Data.DEMO_ACCOUNTS[0];
      state.session = {
        id: def.id,
        role: def.role,
        name: def.name,
        firstName: def.firstName,
        initials: def.initials,
        workspace: def.workspace,
        email: def.email,
        focus: def.focus,
        statusPill: def.statusPill,
        statusIcon: def.statusIcon
      };
    }
    return state.session;
  }

  function closeMobileNav() {
    document.body.classList.remove('nav-open');
  }

  /* ---------- Persistent Sidebar Shell ---------- */

  function renderAppShell(activeNav, activeProjectId, contentHtml) {
    var user = ensureSession();
    var recent = state.projects.slice().sort(function (a, b) {
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    }).slice(0, 3);

    var recentHtml = recent.length === 0
      ? '<p class="t-body-sm text-muted" style="padding: 6px 10px;">No saved requests yet.</p>'
      : recent.map(function (p) {
        var snap = getSnapshot(p);
        var st = getProjectStatus(p, snap);
        var isAct = activeProjectId === p.id;
        return '<li><a href="#/project/' + encodeURIComponent(p.id) + '/request" class="sidebar-recent-item' + (isAct ? ' is-active' : '') + '">' +
          '<div class="sidebar-recent-name">' + esc(p.title) + '</div>' +
          '<div class="sidebar-recent-meta">' + esc(st.short) + '</div>' +
          '</a></li>';
      }).join('');

    var navItems = [
      { key: 'new', href: '#/new', label: 'New request', ic: 'edit_note' },
      { key: 'history', href: '#/history', label: 'History', ic: 'history' },
      { key: 'radar', href: '#/radar', label: 'Radar', ic: 'radar' },
      { key: 'settings', href: '#/settings', label: 'Settings', ic: 'settings' }
    ];

    var navHtml = navItems.map(function (item) {
      var act = activeNav === item.key ? ' is-active' : '';
      var aria = activeNav === item.key ? ' aria-current="page"' : '';
      return '<a href="' + item.href + '" class="sidebar-nav-link' + act + '"' + aria + '>' +
        icon(item.ic) + '<span>' + esc(item.label) + '</span></a>';
    }).join('');

    var userMenuHtml = state.userMenuOpen
      ? '<div class="user-menu" role="menu" aria-label="Account options">' +
        '<div style="padding: 8px 10px 6px;">' +
          '<div class="t-label-md">' + esc(user.name) + '</div>' +
          '<div class="t-label-sm text-muted">' + esc(user.workspace) + ' · ' + esc(user.email) + '</div>' +
        '</div>' +
        '<div class="user-menu-divider"></div>' +
        '<button type="button" class="user-menu-btn" data-action="go-signin" role="menuitem">' + icon('user', 'icon--sm') + '<span>Switch role / sign in</span></button>' +
        '<button type="button" class="user-menu-btn" data-action="go-welcome" role="menuitem">' + icon('help', 'icon--sm') + '<span>Welcome tour (3 steps)</span></button>' +
        '<button type="button" class="user-menu-btn" data-action="go-states" role="menuitem">' + icon('info', 'icon--sm') + '<span>View system states</span></button>' +
        '<div class="user-menu-divider"></div>' +
        '<button type="button" class="user-menu-btn" data-action="sign-out" role="menuitem">' + icon('logout', 'icon--sm') + '<span>Sign out</span></button>' +
      '</div>'
      : '';

    return '' +
      '<div class="app-shell">' +
        '<header class="mobile-topbar">' +
          '<div class="row-gap-sm">' +
            '<button type="button" class="btn-icon btn-icon--plain" data-action="toggle-mobile-nav" aria-label="Open navigation menu">' + icon('menu') + '</button>' +
            '<a href="#/new" class="wordmark" style="padding-left:0;">BriefReady</a>' +
          '</div>' +
          '<a href="#/new" class="btn btn--primary btn--xs">' + icon('add', 'icon--xs') + '<span>New</span></a>' +
        '</header>' +
        '<div class="sidebar-scrim" data-action="close-mobile-nav"></div>' +
        '<aside class="sidebar" aria-label="Sidebar navigation">' +
          '<div class="sidebar-top">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;">' +
              '<a href="#/new" class="wordmark">BriefReady</a>' +
            '</div>' +
            '<button type="button" class="btn btn--primary btn--full" data-action="sidebar-new">' +
              icon('add', 'icon--sm') + '<span>New request</span>' +
            '</button>' +
            '<nav class="sidebar-nav" aria-label="Primary">' + navHtml + '</nav>' +
            '<div class="sidebar-recent">' +
              '<div class="sidebar-recent-title">Recent</div>' +
              '<ul class="sidebar-recent-list">' + recentHtml + '</ul>' +
            '</div>' +
          '</div>' +
          '<div class="sidebar-footer">' +
            userMenuHtml +
            '<button type="button" class="user-trigger" data-action="toggle-user-menu" aria-expanded="' + (state.userMenuOpen ? 'true' : 'false') + '" aria-haspopup="menu">' +
              '<span class="user-avatar">' + esc(user.initials || getInitials(user.name)) + '</span>' +
              '<span class="user-meta">' +
                '<span class="user-meta-line" style="display:block;">' + esc(user.name) + ' · ' + esc(user.role) + '</span>' +
              '</span>' +
            '</button>' +
            renderSaveStatusHtml() +
          '</div>' +
        '</aside>' +
        '<main id="main-content" class="main-area" tabindex="-1">' +
          '<div class="main-inner">' + contentHtml + '</div>' +
        '</main>' +
      '</div>';
  }

  /* ---------- Screen 1: Sign In By Role ---------- */

  function renderSignIn() {
    var active = Data.DEMO_ACCOUNTS.find(function (a) { return a.id === state.selectedRoleId; }) || Data.DEMO_ACCOUNTS[0];

    var optionsHtml = Data.DEMO_ACCOUNTS.map(function (acc) {
      var sel = acc.id === active.id;
      return '<button type="button" class="demo-option' + (sel ? ' is-selected' : '') + '" role="option" aria-selected="' + (sel ? 'true' : 'false') + '" data-action="select-role" data-role-id="' + esc(acc.id) + '">' +
        '<span><strong style="font-weight:600;">' + esc(acc.role) + '</strong> · ' + esc(acc.name) + ' (' + esc(acc.workspace) + ')</span>' +
        '<span class="demo-option-check">' + icon('check', 'icon--sm') + '</span>' +
      '</button>';
    }).join('');

    return '' +
      '<div class="signin-layout">' +
        '<section class="signin-left paper-surface" aria-label="BriefReady overview">' +
          '<header>' +
            '<a href="#/signin" class="wordmark" style="padding-left:0;">BriefReady</a>' +
          '</header>' +
          '<div class="signin-left-body">' +
            '<h1 class="t-display-xl signin-headline">Turn vague client messages into evidence-backed briefs — before misunderstandings become scope disputes.</h1>' +
            '<p class="signin-subpromise">Every confirmed detail comes with the client\'s exact words. Ambiguity is flagged, not guessed. Missing information becomes an actionable question.</p>' +
            '<article class="signin-excerpt" aria-label="Sample brief excerpt">' +
              '<div class="rubber-stamp" aria-hidden="true">DRAFT</div>' +
              '<div class="signin-excerpt-kicker">Brief excerpt · Q3 brand refresh</div>' +
              '<div class="signin-excerpt-row">' +
                '<div class="signin-excerpt-top">' +
                  '<span class="t-label-md">Primary packaging system</span>' +
                  '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>Confirmed</span></span>' +
                '</div>' +
                '<p class="signin-excerpt-quote">“We need matte kraft boxes for the 250g and 500g tins, with debossed foil only on the lid.”</p>' +
              '</div>' +
              '<div class="signin-excerpt-row">' +
                '<div class="signin-excerpt-top">' +
                  '<span class="t-label-md">Launch microsite copy</span>' +
                  '<span class="chip chip--unclear">' + icon('warning', 'icon--xs') + '<span>Unclear</span></span>' +
                '</div>' +
                '<p class="signin-excerpt-quote">“Our team might supply the origin stories, or maybe you can draft placeholders first?”</p>' +
              '</div>' +
            '</article>' +
          '</div>' +
          '<footer class="t-body-sm text-muted">Curated client clarity, preserved verbatim.</footer>' +
        '</section>' +

        '<main id="main-content" class="signin-right paper-grain" tabindex="-1" aria-label="Sign in form">' +
          '<div class="signin-panel">' +
            '<div style="margin-bottom:24px;">' +
              '<div class="signin-heading-row">' +
                '<h2 class="t-headline-lg">Sign in by role</h2>' +
                '<span class="demo-only-badge" role="note">DEMO ONLY — no real accounts</span>' +
              '</div>' +
              '<p class="t-body-md text-muted">Choose a demo account to autofill your details and open your dashboard.</p>' +
            '</div>' +

            '<div style="margin-bottom:12px;">' +
              '<div class="field-label">Demo account directory</div>' +
              '<div class="demo-listbox" role="listbox" aria-label="Demo account directory">' + optionsHtml + '</div>' +
            '</div>' +

            '<div class="focus-note" id="dashboard-focus">' +
              '<strong>Dashboard focus:</strong> ' + esc(active.focus) +
            '</div>' +

            '<form id="signin-form" class="form-stack">' +
              '<div class="form-grid-2">' +
                '<div>' +
                  '<label class="field-label" for="signin-role">Role</label>' +
                  '<input class="field-input" id="signin-role" name="role" type="text" value="' + escapeAttr(active.role) + '" required />' +
                '</div>' +
                '<div>' +
                  '<label class="field-label" for="signin-workspace">Workspace</label>' +
                  '<input class="field-input" id="signin-workspace" name="workspace" type="text" value="' + escapeAttr(active.workspace) + '" required />' +
                '</div>' +
              '</div>' +
              '<div class="form-grid-2">' +
                '<div>' +
                  '<label class="field-label" for="signin-name">Full name</label>' +
                  '<input class="field-input" id="signin-name" name="name" type="text" value="' + escapeAttr(active.name) + '" required />' +
                '</div>' +
                '<div>' +
                  '<label class="field-label" for="signin-email">Work email</label>' +
                  '<input class="field-input" id="signin-email" name="email" type="email" value="' + escapeAttr(active.email) + '" required />' +
                '</div>' +
              '</div>' +
              '<div>' +
                '<label class="field-label" for="signin-passcode">Passcode</label>' +
                '<div class="passcode-wrap">' +
                  '<input class="field-input" id="signin-passcode" name="passcode" type="' + (state.passcodeVisible ? 'text' : 'password') + '" value="briefready-demo-2026" />' +
                  '<button type="button" class="passcode-toggle" data-action="toggle-passcode" aria-label="' + (state.passcodeVisible ? 'Hide passcode' : 'Show passcode') + '">' +
                    icon(state.passcodeVisible ? 'visibility_off' : 'visibility', 'icon--sm') +
                  '</button>' +
                '</div>' +
              '</div>' +
              '<div style="padding-top:6px;">' +
                '<button type="submit" class="btn btn--primary btn--lg btn--full">Sign in &amp; open dashboard →</button>' +
              '</div>' +
            '</form>' +

            '<div class="signin-footnote">' +
              icon('lock', 'icon--sm') +
              '<span>Demo credentials stay on this device.</span>' +
            '</div>' +
          '</div>' +
        '</main>' +
      '</div>';
  }

  /* ---------- Screen 2: First-Time Welcome (3-Step Onboarding) ---------- */

  function renderWelcomeIllustration(stepNum) {
    if (stepNum === 1) {
      return '' +
        '<div class="welcome-illustration paper-surface">' +
          '<div class="welcome-meta-row">' +
            '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>Confirmed · Line 1</span></span>' +
            '<span class="chip chip--neutral">' + icon('lock', 'icon--xs') + '<span>2 deliverables locked</span></span>' +
          '</div>' +
          '<blockquote class="t-quote-editorial">' +
            '“Hi! We need a modern <mark class="hl-confirmed">website for our bakery</mark> so customers can <mark class="hl-confirmed">order cakes online</mark>.”' +
          '</blockquote>' +
        '</div>';
    }
    if (stepNum === 2) {
      return '' +
        '<div class="welcome-illustration paper-surface">' +
          '<div class="welcome-meta-row">' +
            '<span class="chip chip--unclear">' + icon('warning', 'icon--xs') + '<span>Unclear · 4 terms flagged</span></span>' +
            '<span class="chip chip--neutral"><span>Zero guesswork</span></span>' +
          '</div>' +
          '<div class="row-gap-sm">' +
            '<span class="chip chip--unclear">modern</span>' +
            '<span class="chip chip--unclear">quickly</span>' +
            '<span class="chip chip--unclear">premium</span>' +
            '<span class="chip chip--unclear">flexible</span>' +
            '<span class="chip chip--unclear">ASAP</span>' +
          '</div>' +
          '<p class="t-quote-client text-muted" style="font-style:italic;">Suggested P1 question: “What is the real target date behind ‘ASAP’?”</p>' +
        '</div>';
    }
    return '' +
      '<div class="welcome-illustration paper-surface">' +
        '<div class="welcome-meta-row">' +
          '<span class="t-label-md text-muted">Readiness check</span>' +
          '<span class="chip chip--neutral"><span>2/9 essentials confirmed</span></span>' +
        '</div>' +
        '<ul class="welcome-mini-list">' +
          '<li><span>Deliverables</span><span class="chip chip--confirmed" style="padding:2px 9px;font-size:11px;">Confirmed</span></li>' +
          '<li><span>Online ordering</span><span class="chip chip--confirmed" style="padding:2px 9px;font-size:11px;">Confirmed</span></li>' +
          '<li><span>Target deadline</span><span class="chip chip--unclear" style="padding:2px 9px;font-size:11px;">TBC</span></li>' +
          '<li><span>Hosting &amp; pages</span><span class="chip chip--missing" style="padding:2px 9px;font-size:11px;">Missing</span></li>' +
        '</ul>' +
      '</div>';
  }

  function renderWelcomePreviewCard(stepNum) {
    if (stepNum === 1) {
      return '' +
        '<button type="button" class="welcome-preview-card" data-action="welcome-step" data-step="1">' +
          '<div class="welcome-meta-row" style="width:100%;">' +
            '<span class="t-label-sm text-muted" style="text-transform:uppercase;letter-spacing:0.06em;">Step 1 · Quote what\'s confirmed</span>' +
            icon('check_circle', 'icon--sm', 'text-confirmed') +
          '</div>' +
          '<p class="t-quote-client">“We need a <mark class="hl-confirmed">website for our bakery</mark> so customers can <mark class="hl-confirmed">order cakes online</mark>.”</p>' +
        '</button>';
    }
    if (stepNum === 2) {
      return '' +
        '<button type="button" class="welcome-preview-card" data-action="welcome-step" data-step="2">' +
          '<div class="welcome-meta-row" style="width:100%;">' +
            '<span class="t-label-sm text-muted" style="text-transform:uppercase;letter-spacing:0.06em;">Step 2 · Flag what\'s unclear</span>' +
            icon('help', 'icon--sm', 'text-muted') +
          '</div>' +
          '<div class="row-gap-sm">' +
            '<span class="chip chip--unclear" style="padding:3px 10px;">modern</span>' +
            '<span class="chip chip--unclear" style="padding:3px 10px;">ASAP</span>' +
            '<span class="chip chip--unclear" style="padding:3px 10px;">flexible</span>' +
          '</div>' +
          '<p class="t-quote-client">What is the real target date behind \'ASAP\'?</p>' +
        '</button>';
    }
    return '' +
      '<button type="button" class="welcome-preview-card" data-action="welcome-step" data-step="3">' +
        '<div class="welcome-meta-row" style="width:100%;">' +
          '<span class="t-label-sm text-muted" style="text-transform:uppercase;letter-spacing:0.06em;">Step 3 · Ask before you start</span>' +
          '<span class="chip chip--neutral" style="padding:2px 10px;font-size:11px;">Readiness check 2/9</span>' +
        '</div>' +
        '<ul class="welcome-mini-list" style="width:100%;">' +
          '<li><span>Deliverables</span><span class="chip chip--confirmed" style="padding:1px 8px;font-size:11px;">Confirmed</span></li>' +
          '<li><span>Target deadline</span><span class="chip chip--unclear" style="padding:1px 8px;font-size:11px;">TBC</span></li>' +
          '<li><span>Hosting &amp; pages</span><span class="chip chip--unclear" style="padding:1px 8px;font-size:11px;">TBC</span></li>' +
        '</ul>' +
      '</button>';
  }

  function renderWelcome() {
    var step = Math.max(1, Math.min(3, state.welcomeStep));
    var current = Data.ONBOARDING_STEPS[step - 1];
    var otherSteps = [1, 2, 3].filter(function (n) { return n !== step; });

    var stepperHtml = Data.ONBOARDING_STEPS.map(function (s, idx) {
      var cls = 'welcome-step-btn';
      if (s.num === step) cls += ' is-active';
      else if (s.num < step) cls += ' is-done';
      var dot = idx < 2 ? '<span class="welcome-step-dot" aria-hidden="true">·</span>' : '';
      return '<button type="button" class="' + cls + '" data-action="welcome-step" data-step="' + s.num + '">' +
        '<span class="welcome-step-num">' + s.num + '</span>' +
        '<span>' + esc(s.label) + '</span>' +
      '</button>' + dot;
    }).join('');

    return '' +
      '<main id="main-content" class="welcome-screen" tabindex="-1">' +
        '<div class="welcome-container">' +
          '<section class="welcome-main-card" aria-label="Welcome walkthrough">' +
            '<header class="welcome-stepper-bar">' +
              '<nav class="welcome-steps" aria-label="Onboarding steps">' + stepperHtml + '</nav>' +
              '<button type="button" class="t-label-lg text-muted" data-action="welcome-finish" style="padding:4px 8px;">Skip</button>' +
            '</header>' +
            '<div class="welcome-split">' +
              '<div>' + renderWelcomeIllustration(step) + '</div>' +
              '<div class="welcome-copy">' +
                '<div class="stack-md">' +
                  '<h1 class="t-headline-lg">' + esc(current.title).replace(/\n/g, '<br/>') + '</h1>' +
                  '<p class="t-body-lg text-muted">' + esc(current.description) + '</p>' +
                '</div>' +
                '<div class="welcome-actions">' +
                  '<span class="t-label-md text-muted">' + step + ' of 3</span>' +
                  '<div class="row-gap-sm">' +
                    '<button type="button" class="btn btn--ghost btn--sm" data-action="welcome-prev"' + (step === 1 ? ' disabled' : '') + '>Back</button>' +
                    '<button type="button" class="btn btn--primary" data-action="' + (step === 3 ? 'welcome-finish' : 'welcome-next') + '">' +
                      '<span>' + (step === 3 ? 'Start' : 'Next') + '</span>' +
                      icon('arrow_forward', 'icon--sm') +
                    '</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</section>' +
          '<section class="welcome-previews" aria-label="Other walkthrough steps">' +
            otherSteps.map(renderWelcomePreviewCard).join('') +
          '</section>' +
        '</div>' +
      '</main>';
  }

  /* ---------- Screen 3: New Request ---------- */

  function renderNewRequest() {
    var user = ensureSession();
    var openCount = state.projects.filter(function (p) { return p.statusOverride !== 'agreed'; }).length;
    var textLen = state.composerText.length;
    var isOver = textLen > Analyzer.MAX_CHARS;
    var isEmpty = state.composerText.trim().length === 0;

    var alertHtml = '';
    if (isOver) {
      alertHtml = '<div class="inline-alert inline-alert--error" role="alert">' +
        '<span class="row-gap-sm">' + icon('error', 'icon--sm') + '<span>Limit reached. Trim the message or split it into two requests.</span></span>' +
        '<span class="inline-alert-badge">' + formatNumber(textLen) + ' / ' + formatNumber(Analyzer.MAX_CHARS) + '</span>' +
      '</div>';
    } else if (state.composerError) {
      alertHtml = '<div class="inline-alert inline-alert--error" role="alert">' +
        '<span class="row-gap-sm">' + icon('error', 'icon--sm') + '<span>' + esc(state.composerError) + '</span></span>' +
        '<button type="button" class="btn btn--secondary btn--xs" data-action="clear-composer-error">Dismiss</button>' +
      '</div>';
    }

    var examplesHtml = Data.EXAMPLE_REQUESTS.map(function (ex) {
      var loaded = state.composerText === ex.text;
      var chipCls = ex.badgeTone === 'confirmed' ? 'chip--confirmed' : (ex.badgeTone === 'soft' ? 'chip--soft' : 'chip--sand');
      return '<button type="button" class="example-card' + (loaded ? ' is-loaded' : '') + '" data-action="load-example" data-example-id="' + esc(ex.id) + '">' +
        '<div class="example-card-top">' +
          '<span class="example-card-title">' + icon(ex.icon, 'icon--sm', 'text-primary') + '<span>' + esc(ex.title) + '</span></span>' +
          '<span class="chip ' + chipCls + '" style="font-size:11px;padding:2px 9px;">' + esc(ex.badgeLabel) + '</span>' +
        '</div>' +
        '<p class="t-body-sm text-muted">' + esc(ex.subtitle) + '</p>' +
      '</button>';
    }).join('');

    var recentCards = state.projects.filter(function (p) { return p.id !== 'proj-bakery'; }).slice(0, 2);
    if (recentCards.length === 0) recentCards = state.projects.slice(0, 2);

    var continueHtml = recentCards.length === 0 ? '' : (
      '<section class="continue-section" aria-label="Continue where you left off">' +
        '<h2 class="section-label">Continue where you left off</h2>' +
        '<div class="grid-2">' +
          recentCards.map(function (p) {
            var snap = getSnapshot(p);
            var st = getProjectStatus(p, snap);
            return '<a href="#/project/' + encodeURIComponent(p.id) + '/request" class="continue-card">' +
              '<div style="min-width:0;">' +
                '<div class="t-label-lg" style="margin-bottom:4px;">' + esc(p.title) + '</div>' +
                '<p class="t-body-sm text-muted">' + esc(p.subtitle || 'Client request') + ' · Updated ' + esc((p.updatedLabel || 'recently').toLowerCase()) + '</p>' +
              '</div>' +
              '<span class="chip ' + st.chipClass + '">' + icon(st.iconName, 'icon--xs') + '<span>' + esc(st.short) + '</span></span>' +
            '</a>';
          }).join('') +
        '</div>' +
      '</section>'
    );

    var body = '' +
      '<header class="page-header">' +
        '<div class="page-header-left">' +
          '<p class="t-label-lg text-muted">' + esc(getGreeting()) + ', ' + esc(user.firstName || user.name.split(' ')[0]) + '</p>' +
          '<h1 class="t-headline-lg" style="margin-top:2px;">Paste the client\'s message</h1>' +
          '<p class="t-body-md text-muted" style="margin-top:4px;">Chat, email or notes. It all stays on this device.</p>' +
        '</div>' +
        '<a href="#/history" class="role-pill">' +
          icon(user.statusIcon || 'frames', 'icon--sm', 'text-muted') +
          '<span>' + openCount + ' ' + esc(user.statusPill || 'briefs in progress') + '</span>' +
        '</a>' +
      '</header>' +

      '<section class="grid-8-4" aria-label="Request composer">' +
        '<div>' +
          '<label for="client-message-input" class="sr-only">Client message text</label>' +
          '<textarea id="client-message-input" class="quote-textarea' + (isOver ? ' is-error' : '') + '" placeholder="Paste a WhatsApp message, email, or call notes here…" spellcheck="true">' + esc(state.composerText) + '</textarea>' +
          alertHtml +
          '<div class="composer-controls">' +
            '<span id="composer-counter" class="char-counter' + (isOver ? ' is-over' : '') + '">' + formatNumber(textLen) + ' / ' + formatNumber(Analyzer.MAX_CHARS) + '</span>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-action="paste-clipboard">' + icon('content_paste', 'icon--sm') + '<span>Paste from clipboard</span></button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-action="upload-txt">' + icon('upload_file', 'icon--sm') + '<span>Upload .txt</span></button>' +
            '<button type="button" class="btn btn--outline-ghost btn--sm" data-action="clear-composer"' + (isEmpty ? ' disabled' : '') + '>Clear</button>' +
          '</div>' +
          '<div class="composer-primary-row">' +
            '<button type="button" id="analyse-btn" class="btn btn--primary btn--lg" data-action="analyse-request"' + (isEmpty || isOver ? ' disabled' : '') + '>' +
              '<span>Analyse request</span>' + icon('arrow_forward', 'icon--sm') +
            '</button>' +
            '<span class="t-label-sm text-muted">' + (isEmpty ? 'Paste a message to start.' : 'Shortcut: Ctrl + Enter (⌘ + Enter)') + '</span>' +
          '</div>' +
        '</div>' +

        '<div>' +
          '<h2 class="section-label">Try an example</h2>' +
          '<div class="example-stack">' + examplesHtml + '</div>' +
        '</div>' +
      '</section>' +

      continueHtml;

    return renderAppShell('new', null, body);
  }

  /* ---------- Shared Project Header & Tabs ---------- */

  function renderProjectChrome(project, snap, activeTab) {
    var st = getProjectStatus(project, snap);
    var isAgreed = project.statusOverride === 'agreed';
    var pillCls = isAgreed ? 'chip--confirmed' : (snap.score >= 7 ? 'chip--confirmed' : 'chip--soft');
    var pillIcon = isAgreed ? 'verified' : (snap.score >= 7 ? 'check_circle' : 'schedule');
    var pillLabel = isAgreed ? ('Agreed ' + snap.score + '/9') : ('Ready ' + snap.score + '/9');

    var titleHtml = state.editingTitle
      ? '<input type="text" id="project-title-input" class="project-title-input" value="' + escapeAttr(project.title) + '" maxlength="80" aria-label="Rename project" />'
      : '<button type="button" class="project-title-btn" data-action="start-rename" title="Click to rename">' +
          '<h1 class="t-headline-lg">' + esc(project.title) + '</h1>' +
          '<span class="project-title-edit-icon">' + icon('edit', 'icon--sm') + '</span>' +
        '</button>';

    var tabs = [
      { key: 'request', label: 'Request', href: '#/project/' + encodeURIComponent(project.id) + '/request' },
      { key: 'findings', label: 'Findings', href: '#/project/' + encodeURIComponent(project.id) + '/findings' },
      { key: 'questions', label: 'Questions', href: '#/project/' + encodeURIComponent(project.id) + '/questions' },
      { key: 'brief', label: 'Brief', href: '#/project/' + encodeURIComponent(project.id) + '/brief' },
      { key: 'timeline', label: 'Timeline', href: '#/project/' + encodeURIComponent(project.id) + '/timeline' }
    ];

    var currentTabKey = activeTab === 'checklist' ? 'brief' : activeTab;
    var tabsHtml = tabs.map(function (t) {
      var act = currentTabKey === t.key ? ' is-active' : '';
      return '<a href="' + t.href + '" class="tab-link' + act + '"' + (act ? ' aria-current="page"' : '') + '>' + esc(t.label) + '</a>';
    }).join('');

    return '' +
      '<header class="page-header" style="margin-bottom:18px;align-items:center;">' +
        '<div class="page-header-row">' +
          '<button type="button" class="btn-icon" data-action="go-history" aria-label="Back to history">' + icon('arrow_back', 'icon--sm') + '</button>' +
          titleHtml +
          '<button type="button" class="chip ' + pillCls + ' chip--clickable" data-action="open-readiness" title="Inspect all 9 essentials">' +
            icon(pillIcon, 'icon--xs') + '<span>' + esc(pillLabel) + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="page-header-actions">' +
          '<button type="button" class="btn btn--secondary btn--sm" data-action="open-export" data-project-id="' + esc(project.id) + '">' +
            icon('share_export', 'icon--sm') + '<span>Export</span>' +
          '</button>' +
        '</div>' +
      '</header>' +
      '<nav class="tabs-bar" aria-label="Project workspace tabs">' + tabsHtml + '</nav>';
  }

  /* ---------- Screen 4: Annotated Request Tab ---------- */

  function renderRequestTab(project, snap) {
    var chrome = renderProjectChrome(project, snap, 'request');

    // Default to highlighting ASAP on Bakery website when nothing selected yet
    if (!state.selectedSpanId && !state.dismissedPopover) {
      var asap = snap.requestSpans.find(function (s) { return s.status === 'unclear' && /\basap\b/i.test(s.quote); });
      var firstUnc = asap || snap.requestSpans.find(function (s) { return s.status === 'unclear'; });
      if (firstUnc) state.selectedSpanId = firstUnc.id;
    }

    var selectedSpan = snap.requestSpans.find(function (s) { return s.id === state.selectedSpanId; }) || null;
    if (!selectedSpan && project.replies && project.replies.length) {
      project.replies.forEach(function (rep, idx) {
        var sid = rep.id || ('reply-' + (idx + 1));
        var list = snap.replySpans[sid] || [];
        var found = list.find(function (s) { return s.id === state.selectedSpanId; });
        if (found) selectedSpan = found;
      });
    }
    var selectedMargin = !selectedSpan ? snap.marginNotes.find(function (m) { return m.id === state.selectedSpanId; }) : null;

    var effQuestions = getEffectiveQuestions(project, snap);
    function isQuestionPresent(qText) {
      return effQuestions.some(function (q) { return q.text.toLowerCase() === String(qText || '').toLowerCase(); });
    }

    var popoverHtml = '';
    if (selectedSpan) {
      var isConf = selectedSpan.status === 'confirmed';
      var isExcl = selectedSpan.status === 'excluded';
      var pChip = isConf ? 'chip--confirmed' : (isExcl ? 'chip--sand' : 'chip--unclear');
      var pIcon = isConf ? 'check_circle' : (isExcl ? 'cancel' : 'warning');
      var pLabel = isConf ? 'Confirmed' : (isExcl ? 'Excluded' : 'Unclear');
      var added = !isConf && !isExcl && isQuestionPresent(selectedSpan.suggestedQuestion);

      popoverHtml = '' +
        '<div class="evidence-popover" role="region" aria-label="Annotation details">' +
          '<div class="evidence-popover-top">' +
            '<span class="chip ' + pChip + '">' + icon(pIcon, 'icon--xs') + '<span>' + pLabel + '</span></span>' +
            '<span class="t-body-sm text-muted">' + esc(selectedSpan.note || (selectedSpan.category + ' · Line ' + selectedSpan.line)) + '</span>' +
          '</div>' +
          '<div class="evidence-popover-quote">“' + esc(selectedSpan.quote) + '”</div>' +
          (isConf
            ? '<div><div class="t-label-sm text-muted" style="margin-bottom:4px;">Mapped essential · Line ' + selectedSpan.line + '</div><p class="t-body-lg" style="font-weight:500;">' + esc(selectedSpan.title) + ': ' + esc(selectedSpan.label) + '</p></div>' +
              '<div class="evidence-popover-actions">' +
                '<button type="button" class="btn btn--ghost btn--sm" data-action="dismiss-popover">Dismiss</button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-action="jump-finding" data-dim="' + esc(selectedSpan.dimension) + '">View in findings →</button>' +
              '</div>'
            : (isExcl
              ? '<div><div class="t-label-sm text-muted" style="margin-bottom:4px;">Negation detected</div><p class="t-body-md">' + esc(selectedSpan.label) + ' — kept out of deliverables.</p></div>' +
                '<div class="evidence-popover-actions"><button type="button" class="btn btn--ghost btn--sm" data-action="dismiss-popover">Dismiss</button></div>'
              : '<div><div class="t-label-sm text-muted" style="margin-bottom:4px;">Suggested question</div><p class="t-body-lg" style="font-weight:500;">' + esc(selectedSpan.suggestedQuestion) + '</p></div>' +
                '<div class="evidence-popover-actions">' +
                  '<button type="button" class="btn btn--ghost btn--sm" data-action="dismiss-popover">Dismiss</button>' +
                  '<button type="button" class="btn btn--primary btn--sm" data-action="add-span-question" data-span-id="' + esc(selectedSpan.id) + '">' +
                    (added ? (icon('check', 'icon--xs') + '<span>In questions</span>') : 'Add to questions') +
                  '</button>' +
                '</div>')) +
        '</div>';
    } else if (selectedMargin) {
      var mAdded = isQuestionPresent(selectedMargin.question);
      popoverHtml = '' +
        '<div class="evidence-popover" role="region" aria-label="Missing essential note">' +
          '<div class="evidence-popover-top">' +
            '<span class="chip chip--missing">' + icon('cancel', 'icon--xs') + '<span>Missing</span></span>' +
            '<span class="t-body-sm text-muted">' + esc(selectedMargin.note) + '</span>' +
          '</div>' +
          '<p class="t-body-sm text-muted" style="margin-bottom:12px;">No source quote in original message.</p>' +
          '<div><div class="t-label-sm text-muted" style="margin-bottom:4px;">Suggested question</div><p class="t-body-lg" style="font-weight:500;">' + esc(selectedMargin.question) + '</p></div>' +
          '<div class="evidence-popover-actions">' +
            '<button type="button" class="btn btn--ghost btn--sm" data-action="dismiss-popover">Dismiss</button>' +
            '<button type="button" class="btn btn--primary btn--sm" data-action="add-margin-question" data-margin-id="' + esc(selectedMargin.id) + '">' +
              (mAdded ? (icon('check', 'icon--xs') + '<span>In questions</span>') : 'Add to questions') +
            '</button>' +
          '</div>' +
        '</div>';
    }

    var marginHtml = snap.marginNotes.map(function (mn) {
      var act = state.selectedSpanId === mn.id ? ' is-active' : '';
      return '<button type="button" class="margin-note-btn' + act + '" data-action="select-span" data-span-id="' + esc(mn.id) + '">' + esc(mn.tag) + '</button>';
    }).join('');

    // Estimate visual line numbers gently for single-paragraph text
    var explicitLines = project.requestText.split('\n');
    var lineCount = Math.max(explicitLines.length, Math.min(20, Math.ceil(project.requestText.length / 46)));
    var lineNumsHtml = '';
    for (var ln = 1; ln <= lineCount; ln++) lineNumsHtml += '<div>' + ln + '</div>';

    // Mini progress ring math (r=27 -> circ ~169.65)
    var circ = 2 * Math.PI * 27;
    var dashOffset = circ * (1 - snap.score / 9);

    // Additional Pass 2+ reply cards (preserved verbatim separately!)
    var repliesHtml = (project.replies || []).map(function (rep, idx) {
      var sid = rep.id || ('reply-' + (idx + 1));
      var rLineCount = Math.max(rep.text.split('\n').length, Math.min(14, Math.ceil(rep.text.length / 46)));
      var rNums = '';
      for (var rl = 1; rl <= rLineCount; rl++) rNums += '<div>' + rl + '</div>';
      return '<div class="paper-card manuscript-card" style="margin-top:20px;">' +
        '<div class="manuscript-header">' +
          '<span>Client reply · Pass ' + (idx + 2) + '</span>' +
          '<span>' + esc(rep.dateLabel || 'Today') + '</span>' +
        '</div>' +
        '<div class="manuscript-grid">' +
          '<div class="manuscript-lines" aria-hidden="true">' + rNums + '</div>' +
          '<div class="manuscript-body" data-annotated-source="' + esc(sid) + '"></div>' +
          '<div class="manuscript-margin"></div>' +
        '</div>' +
      '</div>';
    }).join('');

    var body = chrome +
      '<div class="status-summary-row" role="group" aria-label="Status counts">' +
        '<button type="button" class="chip chip--confirmed chip--clickable" data-action="toggle-span-filter" data-filter="confirmed" style="' + (state.spanFilter === 'confirmed' ? 'box-shadow:0 0 0 2px #1B5E3F;' : '') + '">' +
          icon('check_circle', 'icon--xs') + '<span>Confirmed ' + snap.counts.confirmed + '</span>' +
        '</button>' +
        '<button type="button" class="chip chip--unclear chip--clickable" data-action="toggle-span-filter" data-filter="unclear" style="' + (state.spanFilter === 'unclear' ? 'box-shadow:0 0 0 2px #6B4E1B;' : '') + '">' +
          icon('warning', 'icon--xs') + '<span>Unclear ' + snap.counts.unclear + '</span>' +
        '</button>' +
        '<a href="#/project/' + encodeURIComponent(project.id) + '/findings" data-action="filter-missing-findings" class="chip chip--missing chip--clickable">' +
          icon('cancel', 'icon--xs') + '<span>Missing ' + snap.counts.missing + '</span>' +
        '</a>' +
        (state.spanFilter ? '<button type="button" class="t-label-md text-muted" data-action="toggle-span-filter" data-filter="" style="padding:4px 8px;">Show all</button>' : '') +
      '</div>' +

      '<div class="grid-8-4">' +
        '<section aria-label="Annotated client message">' +
          '<div class="paper-card manuscript-card">' +
            '<div class="manuscript-grid">' +
              '<div class="manuscript-lines" aria-hidden="true">' + lineNumsHtml + '</div>' +
              '<div class="manuscript-body" data-annotated-source="req-1"></div>' +
              '<div class="manuscript-margin" aria-label="Missing gap margin notes">' + marginHtml + '</div>' +
            '</div>' +
            '<div class="markup-legend">' +
              '<span class="legend-item"><span class="legend-swatch-confirmed"></span><span>Confirmed quote</span></span>' +
              '<span class="legend-item"><span class="legend-wavy-swatch" aria-hidden="true">abc</span><span>Unclear phrase</span></span>' +
              '<span class="legend-item"><span class="legend-swatch-missing">gap?</span><span>Not detected (no quote)</span></span>' +
              '<span class="t-label-sm text-muted" style="margin-left:auto;">Click any highlighted phrase</span>' +
            '</div>' +
          '</div>' +
          popoverHtml +
          repliesHtml +
        '</section>' +

        '<aside class="stack-md">' +
          '<div class="card readiness-card">' +
            '<div class="readiness-head">' +
              '<div class="ring-mini">' +
                '<svg viewBox="0 0 64 64" aria-hidden="true">' +
                  '<circle cx="32" cy="32" r="27" fill="none" stroke="var(--surface-low)" stroke-width="4.5"></circle>' +
                  '<circle class="ring-mini-arc" cx="32" cy="32" r="27" fill="none" stroke="' + (snap.score >= 7 ? 'var(--confirmed-ink)' : 'var(--terracotta)') + '" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + dashOffset.toFixed(2) + '" style="--ring-circ:' + circ.toFixed(2) + ';--ring-target:' + dashOffset.toFixed(2) + ';"></circle>' +
                '</svg>' +
                '<span class="ring-mini-value">' + snap.score + '/9</span>' +
              '</div>' +
              '<div>' +
                '<h2 class="t-label-lg">Brief readiness</h2>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">' + snap.score + ' of 9 essentials confirmed</p>' +
              '</div>' +
            '</div>' +
            '<ul class="readiness-legend-list">' +
              '<li><span class="readiness-legend-label">' + icon('check_circle', 'icon--sm', 'text-confirmed') + '<span>Confirmed</span></span><span class="t-label-md text-muted">' + snap.counts.confirmed + '</span></li>' +
              '<li><span class="readiness-legend-label">' + icon('warning', 'icon--sm', 'text-unclear') + '<span>Unclear</span></span><span class="t-label-md text-muted">' + snap.counts.unclear + '</span></li>' +
              '<li><span class="readiness-legend-label">' + icon('cancel', 'icon--sm', 'text-missing') + '<span>Missing</span></span><span class="t-label-md text-muted">' + snap.counts.missing + '</span></li>' +
            '</ul>' +
            '<button type="button" class="readiness-link" data-action="open-readiness">See all 9 essentials →</button>' +
          '</div>' +

          '<div class="card" style="padding:20px 22px;">' +
            '<div class="t-label-lg" style="margin-bottom:4px;">Next step</div>' +
            '<p class="t-body-sm text-muted" style="margin-bottom:14px;">' +
              (snap.questions.length > 0
                ? ('Review ' + effQuestions.length + ' prioritized questions or paste the client’s reply.')
                : 'All essential areas have verified quotes. Review and export the brief.') +
            '</p>' +
            '<div class="row-gap-sm">' +
              (snap.questions.length > 0
                ? '<a href="#/project/' + encodeURIComponent(project.id) + '/questions" class="btn btn--primary btn--sm">Questions (' + effQuestions.length + ')</a>' +
                  '<a href="#/project/' + encodeURIComponent(project.id) + '/reply" class="btn btn--secondary btn--sm">Paste reply</a>'
                : '<a href="#/project/' + encodeURIComponent(project.id) + '/brief" class="btn btn--primary btn--sm">Open brief →</a>') +
            '</div>' +
          '</div>' +
        '</aside>' +
      '</div>';

    return renderAppShell(null, project.id, body);
  }

  /* Populate annotated manuscript strictly using safe DOM Text nodes & button elements */
  function hydrateAnnotatedManuscripts(project, snap) {
    var hosts = document.querySelectorAll('[data-annotated-source]');
    hosts.forEach(function (host) {
      var sid = host.getAttribute('data-annotated-source');
      var rawText = '';
      var spans = [];
      if (sid === 'req-1') {
        rawText = project.requestText;
        spans = snap.requestSpans;
      } else {
        var rep = (project.replies || []).find(function (r, idx) { return (r.id || ('reply-' + (idx + 1))) === sid; });
        if (!rep) return;
        rawText = rep.text;
        spans = snap.replySpans[sid] || [];
      }

      host.textContent = '';
      var frag = document.createDocumentFragment();
      var cursor = 0;

      spans.forEach(function (sp) {
        if (sp.start < cursor || sp.end > rawText.length) return;
        if (sp.start > cursor) {
          frag.appendChild(document.createTextNode(rawText.slice(cursor, sp.start)));
        }
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'markup-span markup-span--' + sp.status;
        if (state.selectedSpanId === sp.id) btn.classList.add('is-selected');
        if (state.spanFilter && sp.status !== state.spanFilter) btn.classList.add('is-dimmed');
        btn.setAttribute('data-action', 'select-span');
        btn.setAttribute('data-span-id', sp.id);
        btn.setAttribute('aria-label', sp.status + ' quote: ' + sp.quote);
        btn.textContent = rawText.slice(sp.start, sp.end);
        frag.appendChild(btn);
        cursor = sp.end;
      });

      if (cursor < rawText.length) {
        frag.appendChild(document.createTextNode(rawText.slice(cursor)));
      }
      host.appendChild(frag);

      // Sync visual line-number gutter to actual rendered line count
      var gutter = host.previousElementSibling;
      if (gutter && gutter.classList.contains('manuscript-lines')) {
        var cs = global.getComputedStyle(host);
        var lh = parseFloat(cs.lineHeight) || 35;
        var h = host.getBoundingClientRect().height;
        var actualLines = Math.max(1, Math.min(60, Math.round(h / lh)));
        gutter.textContent = '';
        var gFrag = document.createDocumentFragment();
        for (var gi = 1; gi <= actualLines; gi++) {
          var div = document.createElement('div');
          div.textContent = String(gi);
          gFrag.appendChild(div);
        }
        gutter.appendChild(gFrag);
      }
    });
  }

  /* ---------- Screen 5: Findings Tab ---------- */

  function renderFindingsTab(project, snap) {
    var chrome = renderProjectChrome(project, snap, 'findings');
    var filter = state.findingsFilter;
    var pinned = project.pinnedFindings || [];
    var effQs = getEffectiveQuestions(project, snap);

    var visible = snap.findings.filter(function (f) {
      if (filter === 'all') return true;
      return f.status === filter;
    });

    var cardsHtml = visible.length === 0
      ? '<div class="card empty-state"><p class="t-body-md text-muted">No findings in this category.</p></div>'
      : visible.map(function (f) {
        var isConf = f.status === 'confirmed';
        var isUnc = f.status === 'unclear';
        var chipCls = isConf ? 'chip--confirmed' : (isUnc ? 'chip--unclear' : 'chip--missing');
        var chipIc = isConf ? 'check_circle' : (isUnc ? 'warning' : 'cancel');
        var chipLabel = isConf ? 'Confirmed' : (isUnc ? 'Unclear' : 'Missing');
        var isPinned = pinned.indexOf(f.id) !== -1;
        var isHi = state.highlightDim && state.highlightDim === f.dimension;

        var metaText = '';
        if (isConf && f.evidence[0]) {
          metaText = esc(f.category || 'Core scope') + ' · ' + (f.replyNumber ? ('Reply ' + f.replyNumber) : ('Line ' + f.evidence[0].line));
        } else if (isUnc) {
          metaText = esc(f.category || f.priority || '');
        } else {
          metaText = esc(f.priority || '');
        }

        var quoteHtml = '';
        if (f.status === 'missing' || !f.evidence || f.evidence.length === 0) {
          quoteHtml = '<div class="finding-quote-row finding-quote-row--missing">' +
            '<span class="finding-quote-mark" aria-hidden="true" style="font-style:normal;opacity:0.6;">—</span>' +
            '<span>Not mentioned — no source quote</span>' +
          '</div>';
        } else if (f.conflict && f.evidence.length >= 2) {
          quoteHtml = '<div class="finding-quote-row">' +
            '<span class="finding-quote-mark" aria-hidden="true">“</span>' +
            '<span>“' + esc(f.evidence[0].quote) + '” <span class="font-ui t-label-sm text-muted" style="font-style:normal;margin:0 4px;">vs</span> “' + esc(f.evidence[1].quote) + '”</span>' +
          '</div>';
        } else {
          var qJoined = f.evidence.map(function (e) { return '“' + esc(e.quote) + '”'; }).join(', ');
          quoteHtml = '<div class="finding-quote-row">' +
            '<span class="finding-quote-mark" aria-hidden="true">“</span>' +
            '<span>' + qJoined + '</span>' +
          '</div>';
        }

        var qExists = !isConf && f.suggestedQuestion && effQs.some(function (q) {
          return q.findingId === f.id || q.text.toLowerCase() === f.suggestedQuestion.toLowerCase();
        });

        var actionsHtml = '';
        if (isConf) {
          actionsHtml = '' +
            (f.evidence[0] ? '<button type="button" class="btn btn--ghost btn--xs" data-action="focus-quote" data-source-id="' + esc(f.evidence[0].sourceId) + '" data-start="' + f.evidence[0].start + '" data-end="' + f.evidence[0].end + '">Locate</button>' : '') +
            '<button type="button" class="btn-icon btn-icon--sm bookmark-btn' + (isPinned ? ' is-pinned' : '') + '" data-action="toggle-pin" data-finding-id="' + esc(f.id) + '" aria-label="' + (isPinned ? 'Remove bookmark' : 'Bookmark finding') + '" aria-pressed="' + (isPinned ? 'true' : 'false') + '">' +
              icon(isPinned ? 'bookmark_filled' : 'bookmark', 'icon--sm') +
            '</button>';
        } else {
          actionsHtml = '' +
            (f.conflict ? '<a href="#/project/' + encodeURIComponent(project.id) + '/merged" class="btn btn--primary btn--sm">Resolve</a>' : '') +
            '<button type="button" class="btn btn--secondary btn--sm" data-action="add-finding-question" data-finding-id="' + esc(f.id) + '">' +
              (qExists ? (icon('check', 'icon--xs', 'text-confirmed') + '<span>In questions</span>') : '+ Add question') +
            '</button>';
        }

        return '<article class="finding-card' + (isHi ? ' is-highlighted' : '') + '" id="finding-dim-' + esc(f.dimension) + '-' + esc(f.id) + '">' +
          '<div class="finding-body">' +
            '<div class="finding-head">' +
              '<h3 class="t-headline-sm">' + esc(f.title) + '</h3>' +
              '<span class="chip ' + chipCls + '">' + icon(chipIc, 'icon--xs') + '<span>' + chipLabel + '</span></span>' +
              (metaText ? '<span class="finding-meta">' + metaText + '</span>' : '') +
            '</div>' +
            quoteHtml +
            (f.note ? '<p class="finding-note">' + esc(f.note) + '</p>' : '') +
          '</div>' +
          '<div class="finding-actions">' + actionsHtml + '</div>' +
        '</article>';
      }).join('');

    var body = chrome +
      '<section class="grid-3" style="margin-bottom:22px;" aria-label="Findings summary">' +
        '<button type="button" class="kpi-card' + (filter === 'confirmed' ? ' is-active' : '') + '" data-action="set-findings-filter" data-filter="' + (filter === 'confirmed' ? 'all' : 'confirmed') + '">' +
          '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>Confirmed</span></span>' +
          '<span class="kpi-numeral">' + snap.counts.confirmed + '</span>' +
        '</button>' +
        '<button type="button" class="kpi-card' + (filter === 'unclear' ? ' is-active' : '') + '" data-action="set-findings-filter" data-filter="' + (filter === 'unclear' ? 'all' : 'unclear') + '">' +
          '<span class="chip chip--unclear">' + icon('warning', 'icon--xs') + '<span>Unclear</span></span>' +
          '<span class="kpi-numeral">' + snap.counts.unclear + '</span>' +
        '</button>' +
        '<button type="button" class="kpi-card' + (filter === 'missing' ? ' is-active' : '') + '" data-action="set-findings-filter" data-filter="' + (filter === 'missing' ? 'all' : 'missing') + '">' +
          '<span class="chip chip--missing">' + icon('cancel', 'icon--xs') + '<span>Missing</span></span>' +
          '<span class="kpi-numeral">' + snap.counts.missing + '</span>' +
        '</button>' +
      '</section>' +

      '<p class="t-body-sm text-muted" style="margin-bottom:14px;">' + snap.counts.totalFindings + ' markup findings. Tap a category or filter below. Missing means not detected by local rules — always verify the original message.</p>' +

      '<div class="filter-row" role="tablist" aria-label="Filter findings">' +
        ['all', 'confirmed', 'unclear', 'missing'].map(function (k) {
          var lbl = k === 'all' ? 'All' : (k.charAt(0).toUpperCase() + k.slice(1));
          return '<button type="button" role="tab" aria-selected="' + (filter === k ? 'true' : 'false') + '" class="filter-pill' + (filter === k ? ' is-active' : '') + '" data-action="set-findings-filter" data-filter="' + k + '">' + lbl + '</button>';
        }).join('') +
      '</div>' +

      '<section class="findings-stack" aria-label="Findings list">' + cardsHtml + '</section>' +
      (snap.excludedFindings.length > 0
        ? '<div class="card" style="margin-top:20px;padding:18px 24px;"><div class="t-label-md text-muted" style="margin-bottom:8px;">Explicit exclusions (negation detected)</div>' +
          snap.excludedFindings.map(function (ex) {
            return '<div class="t-body-sm" style="padding:4px 0;"><strong>' + esc(ex.label) + '</strong> — <span class="font-quote" style="font-style:italic;">“' + esc(ex.evidence[0].quote) + '”</span></div>';
          }).join('') + '</div>'
        : '');

    return renderAppShell(null, project.id, body);
  }

  /* ---------- Screen 6: Questions Tab ---------- */

  function renderQuestionsTab(project, snap) {
    var chrome = renderProjectChrome(project, snap, 'questions');
    var allQs = getEffectiveQuestions(project, snap);
    var filter = state.questionsFilter;
    var filtered = allQs.filter(function (q) { return filter === 'all' || q.priority === filter; });

    var showLimit = state.questionsExpanded ? filtered.length : 4;
    var visible = filtered.slice(0, showLimit);
    var hiddenCount = Math.max(0, filtered.length - visible.length);

    var includedQs = allQs.filter(function (q) { return q.included; });
    var previewText = Export.buildQuestionsPreview(project, includedQs, 'default', state.session);

    var cardsHtml = visible.length === 0
      ? '<div class="card empty-state">' +
          '<span class="empty-state-icon">' + icon('check_circle', 'icon--lg', 'text-confirmed') + '</span>' +
          '<h3 class="t-headline-sm">No open questions here</h3>' +
          '<p class="t-body-md text-muted">' + (allQs.length === 0 ? 'All 9 essentials are covered with verified client quotes.' : 'Try selecting another priority filter or add a custom question.') + '</p>' +
        '</div>'
      : visible.map(function (q, idx) {
        var pCls = q.priority === 'P1' ? 'priority-badge--p1' : (q.priority === 'P2' ? 'priority-badge--p2' : 'priority-badge--p3');
        return '<article class="question-card">' +
          '<div class="question-num">' + (idx + 1) + '.</div>' +
          '<div class="question-content">' +
            '<div class="question-top">' +
              '<p class="question-text">' + esc(q.text) + '</p>' +
              '<span class="priority-badge ' + pCls + '">' + esc(q.priority) + '</span>' +
            '</div>' +
            (function () {
              var tq = q.triggerQuote || '';
              var isMissingTag = /\?$/.test(tq.trim()) || !tq;
              if (q.isCustom) {
                return '<div class="question-quote-box">' +
                  '<span class="font-ui t-label-sm text-muted" style="font-style:normal;">Custom question · added manually</span>' +
                '</div>';
              }
              if (isMissingTag) {
                return '<div class="question-quote-box">' +
                  '<span class="font-ui t-label-sm text-missing" style="font-style:normal;font-weight:600;">' + esc(tq || 'missing?') + '</span>' +
                  '<span class="font-ui t-label-sm text-muted" style="font-style:normal;">· Not mentioned (no source quote)</span>' +
                '</div>';
              }
              return '<div class="question-quote-box">' +
                '<span class="finding-quote-mark" aria-hidden="true">“</span>' +
                '<span>“' + esc(tq) + '”</span>' +
              '</div>';
            })() +
            '<div class="question-footer">' +
              '<span class="impact-pill">' + icon(q.impactIcon || 'lock', 'icon--xs') + '<span>' + esc(q.impact || 'Clarifies scope') + '</span></span>' +
              '<div class="row-gap-md">' +
                '<button type="button" class="t-label-md text-muted" data-action="copy-single-q" data-q-id="' + esc(q.id) + '" style="display:inline-flex;align-items:center;gap:4px;" title="Copy this question">' +
                  icon('content_copy', 'icon--xs') + '<span>Copy</span>' +
                '</button>' +
                '<button type="button" class="t-label-md text-muted" data-action="ai-suggest" data-kind="question" data-q-id="' + esc(q.id) + '" style="display:inline-flex;align-items:center;gap:4px;" title="Suggest a reworded question">' +
                  icon('auto_awesome', 'icon--xs') + '<span>Rewrite</span>' +
                '</button>' +
                (q.isCustom ? '<button type="button" class="t-label-md text-missing" data-action="delete-custom-q" data-q-id="' + esc(q.id) + '">Remove</button>' : '') +
                '<label class="custom-check">' +
                  '<input type="checkbox" data-action="toggle-q-include" data-q-id="' + esc(q.id) + '"' + (q.included ? ' checked' : '') + ' />' +
                  '<span>Include</span>' +
                '</label>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join('');

    var rewritesHtml = state.questionRewrites.length
      ? '<div class="card" style="margin-bottom:16px;">' +
          '<div class="row-gap-sm" style="justify-content:space-between;">' +
            '<div class="t-label-md">Reworded questions (AI-assisted, review before sending)</div>' +
            '<button type="button" class="btn btn--ghost btn--xs" data-action="clear-rewrites">Clear</button>' +
          '</div>' +
          state.questionRewrites.map(function (r, i) {
            return '<div class="suggestion-card" style="margin:8px 0;">' +
              '<div class="t-body-md">' + (i + 1) + '. ' + esc(r.text) + '</div>' +
              '<button type="button" class="btn btn--secondary btn--xs" style="margin-top:6px;" data-action="copy-rewrite" data-rewrite-text="' + escapeAttr(r.text) + '">Copy</button>' +
            '</div>';
          }).join('') +
        '</div>'
      : '';

    var customFormHtml = state.addingCustomQuestion
      ? '<form id="custom-question-form" class="card" style="padding:18px 22px;margin-bottom:16px;">' +
          '<div class="t-label-md" style="margin-bottom:10px;">Add custom clarification question</div>' +
          '<div class="stack-sm">' +
            '<input type="text" id="custom-q-input" class="field-input" placeholder="e.g., Do you need delivery zones limited by postcode?" required maxlength="220" />' +
            '<div class="row-gap-sm" style="justify-content:space-between;">' +
              '<select id="custom-q-priority" class="field-select" style="width:auto;min-width:140px;">' +
                '<option value="P1">P1 · Blocking</option>' +
                '<option value="P2" selected>P2 · Substantive</option>' +
                '<option value="P3">P3 · Preference</option>' +
              '</select>' +
              '<div class="row-gap-sm">' +
                '<button type="button" class="btn btn--ghost btn--sm" data-action="cancel-custom-q">Cancel</button>' +
                '<button type="submit" class="btn btn--primary btn--sm">Add question</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</form>'
      : '';

    var body = chrome +
      '<div style="margin-bottom:20px;">' +
        '<h2 class="t-headline-md">' + allQs.length + ' question' + (allQs.length === 1 ? '' : 's') + ' for the client</h2>' +
        '<p class="t-body-md text-muted" style="margin-top:4px;">Ordered by what blocks the work first</p>' +
      '</div>' +

      '<div class="row-gap-sm" style="justify-content:space-between;margin-bottom:22px;">' +
        '<div class="filter-row" role="tablist" aria-label="Filter by priority">' +
          ['all', 'P1', 'P2', 'P3'].map(function (p) {
            var lbl = p === 'all' ? 'All' : p;
            return '<button type="button" role="tab" aria-selected="' + (filter === p ? 'true' : 'false') + '" class="filter-pill' + (filter === p ? ' is-active' : '') + '" data-action="set-q-filter" data-filter="' + p + '">' + lbl + '</button>';
          }).join('') +
        '</div>' +
        '<button type="button" class="btn btn--secondary btn--sm" data-action="open-custom-q">' + icon('add', 'icon--xs') + '<span>Custom question</span></button>' +
      '</div>' +

      '<div class="grid-8-4">' +
        '<div>' +
          rewritesHtml +
          customFormHtml +
          '<div class="questions-stack">' + cardsHtml + '</div>' +
          (hiddenCount > 0
            ? '<div style="margin-top:16px;"><button type="button" class="btn btn--secondary btn--sm" data-action="toggle-q-expand">' + icon('chevron_down', 'icon--sm') + '<span>+' + hiddenCount + ' more</span></button></div>'
            : (state.questionsExpanded && filtered.length > 4
              ? '<div style="margin-top:16px;"><button type="button" class="btn btn--secondary btn--sm" data-action="toggle-q-expand">' + icon('chevron_up', 'icon--sm') + '<span>Show fewer</span></button></div>'
              : '')) +
        '</div>' +

        '<aside>' +
          '<div class="card send-card">' +
            '<div class="send-card-head">' +
              '<h3 class="t-headline-sm">Send to client</h3>' +
              icon('send', 'icon--sm', 'text-muted') +
            '</div>' +
            '<div class="send-preview" id="questions-send-preview">' + esc(previewText) + '</div>' +
            '<button type="button" class="btn btn--primary btn--full" data-action="copy-questions" data-mode="default"' + (includedQs.length === 0 ? ' disabled' : '') + '>' +
              icon('content_copy', 'icon--sm') + '<span>Copy ' + (includedQs.length === allQs.length ? 'all ' : '') + 'questions (' + includedQs.length + ')</span>' +
            '</button>' +
            '<div class="send-sub-btns">' +
              '<button type="button" class="btn btn--secondary btn--sm" data-action="copy-questions" data-mode="chat"' + (includedQs.length === 0 ? ' disabled' : '') + '>' +
                icon('chat_bubble', 'icon--xs') + '<span>Copy for chat</span>' +
              '</button>' +
              '<button type="button" class="btn btn--secondary btn--sm" data-action="copy-questions" data-mode="email"' + (includedQs.length === 0 ? ' disabled' : '') + '>' +
                icon('mail', 'icon--xs') + '<span>Copy for email</span>' +
              '</button>' +
            '</div>' +
          '</div>' +

          '<div class="card got-answers-card">' +
            '<h3 class="t-label-lg">Got the answers?</h3>' +
            '<p class="t-body-sm text-muted">Paste the client\'s reply to update the brief.</p>' +
            '<a href="#/project/' + encodeURIComponent(project.id) + '/reply" class="btn btn--secondary btn--full" style="margin-top:4px;">' +
              icon('content_paste', 'icon--sm') + '<span>Paste reply</span>' +
            '</a>' +
          '</div>' +
        '</aside>' +
      '</div>';

    return renderAppShell(null, project.id, body);
  }

  /* ---------- Screen 7: Brief Tab (Editable A4 Paper Document) ---------- */

  function renderEditableField(project, snap, fieldKey, placeholder, inlinePrefix) {
    var edits = project.draftEdits || {};
    var isEditing = state.editingPillKey === fieldKey;
    var manualVal = edits[fieldKey];
    var dr = snap.dimensionResults.find(function (d) { return d.key === fieldKey; });

    if (isEditing) {
      var initial = manualVal != null ? manualVal : (dr && dr.status === 'confirmed' ? (dr.primaryLabel || dr.primaryQuote) : '');
      return '<form class="inline-pill-editor" data-pill-form="' + esc(fieldKey) + '">' +
        '<input type="text" class="field-input" id="pill-input-' + esc(fieldKey) + '" value="' + escapeAttr(initial) + '" placeholder="' + escapeAttr(placeholder || 'Type draft text…') + '" maxlength="260" />' +
        '<button type="submit" class="btn btn--primary btn--xs">Save</button>' +
        '<button type="button" class="btn btn--ghost btn--xs" data-action="cancel-pill-edit">Cancel</button>' +
        (manualVal ? '<button type="button" class="btn btn--ghost btn--xs text-missing" data-action="reset-pill" data-field="' + esc(fieldKey) + '">Revert</button>' : '') +
      '</form>';
    }

    // User manually edited this pill
    if (manualVal && manualVal.trim()) {
      return '<div class="row-gap-sm">' +
        (inlinePrefix ? '<span class="t-body-md">' + esc(inlinePrefix) + '</span>' : '') +
        '<button type="button" class="editable-pill editable-pill--edited" data-action="edit-pill" data-field="' + esc(fieldKey) + '">' +
          '<span>' + esc(manualVal) + '</span>' + icon('edit', 'icon--xs') +
        '</button>' +
        '<span class="user-edited-tag" title="Manually edited in draft; does not alter client-confirmed evidence">' + ((manualVal && manualVal.indexOf('(AI-assisted)') !== -1) ? 'User-edited · AI-assisted' : 'User-edited') + '</span>' +
        '<button type="button" class="btn btn--ghost btn--xs ai-suggest-btn" data-action="ai-suggest" data-kind="' + esc(fieldKey) + '" data-field="' + esc(fieldKey) + '" data-project-id="' + esc(project.id) + '">' + icon('auto_awesome', 'icon--xs') + '<span>Suggest wording</span></button>' +
      '</div>';
    }

    // Verified client quote
    if (dr && dr.status === 'confirmed') {
      var cf = dr.confirmedItems[0];
      var srcTag = cf.replyNumber ? ('Reply ' + cf.replyNumber) : ('Line ' + cf.evidence[0].line);
      return '<div class="a4-deliverable-item">' +
        icon('check_circle', 'icon--sm', 'text-confirmed') +
        '<div>' +
          '<div class="t-body-lg" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span>' + (inlinePrefix ? esc(inlinePrefix) + ' ' : '') + esc(cf.label) + '</span>' +
            '<button type="button" class="btn-icon btn-icon--plain btn-icon--sm" data-action="edit-pill" data-field="' + esc(fieldKey) + '" aria-label="Edit ' + esc(fieldKey) + '" style="width:24px;height:24px;opacity:0.55;">' + icon('edit', 'icon--xs') + '</button>' +
          '</div>' +
          '<p class="a4-deliverable-quote">“' + esc(cf.evidence[0].quote) + '”<span class="a4-source-tag">' + esc(srcTag) + '</span></p>' +
        '</div>' +
      '</div>';
    }

    // Unclear or missing pill
    var pillText = (dr && dr.status === 'unclear' && dr.unclearQuotes.length)
      ? ("To be confirmed (client wrote '" + dr.unclearQuotes[0] + "')")
      : 'To be confirmed';

    return '<div class="row-gap-sm">' +
      (inlinePrefix ? '<span class="t-body-md">' + esc(inlinePrefix) + '</span>' : '') +
      '<button type="button" class="editable-pill" data-action="edit-pill" data-field="' + esc(fieldKey) + '">' +
        '<span>' + esc(pillText) + '</span>' + icon('edit', 'icon--xs') +
      '</button>' +
      '<button type="button" class="btn btn--ghost btn--xs ai-suggest-btn" data-action="ai-suggest" data-kind="' + esc(fieldKey) + '" data-field="' + esc(fieldKey) + '" data-project-id="' + esc(project.id) + '">' + icon('auto_awesome', 'icon--xs') + '<span>Suggest wording</span></button>' +
    '</div>';
  }

  function renderBriefTab(project, snap) {
    var chrome = renderProjectChrome(project, snap, 'brief');
    var canUndo = (project.editHistory || []).length > 0;
    var canRedo = (project.editFuture || []).length > 0;
    var hasManualEdits = Object.keys(project.draftEdits || {}).some(function (k) { return Boolean(project.draftEdits[k]); });
    var isAgreed = project.statusOverride === 'agreed';
    var checklist = getChecklistItems(project, snap);
    var chkDone = checklist.filter(function (c) { return c.confirmed; }).length;

    var coreDelivs = snap.confirmedFindings.filter(function (f) {
      return f.dimension === 'deliverables' || f.dimension === 'features' || f.topicKey === 'pages_count';
    });

    var delivHtml = coreDelivs.length === 0
      ? '<button type="button" class="editable-pill" data-action="edit-pill" data-field="deliverables"><span>To be confirmed</span>' + icon('edit', 'icon--xs') + '</button>'
      : coreDelivs.map(function (f) {
        var srcTag = f.replyNumber ? ('Reply ' + f.replyNumber) : ('Line ' + f.evidence[0].line);
        return '<div class="a4-deliverable-item">' +
          icon('check_circle', 'icon--sm', 'text-confirmed') +
          '<div>' +
            '<div class="t-body-lg">' + esc(f.label) + '</div>' +
            '<p class="a4-deliverable-quote">“' + esc(f.evidence[0].quote) + '”<span class="a4-source-tag">' + esc(srcTag) + '</span></p>' +
          '</div>' +
        '</div>';
      }).join('');

    var overviewText = Export.formatOverview(project, snap);
    var overviewHtml = state.editingPillKey === 'overview'
      ? '<form class="inline-pill-editor" data-pill-form="overview" style="max-width:100%;">' +
          '<input type="text" class="field-input" id="pill-input-overview" value="' + escapeAttr(overviewText) + '" maxlength="320" />' +
          '<button type="submit" class="btn btn--primary btn--xs">Save</button>' +
          '<button type="button" class="btn btn--ghost btn--xs" data-action="cancel-pill-edit">Cancel</button>' +
        '</form>'
      : '<div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">' +
          '<p class="t-body-lg" style="cursor:pointer;" data-action="edit-pill" data-field="overview" title="Click to edit overview">' + esc(overviewText) + '</p>' +
          (project.draftEdits && project.draftEdits.overview ? '<span class="user-edited-tag">User-edited</span>' : '') +
        '</div>';

    var excludedList = snap.excludedFindings || [];
    var excludedHtml = excludedList.length === 0
      ? '<p class="t-body-sm text-muted">None detected yet — client exclusions such as “no blog” or “don’t include SEO” appear here with verbatim quotes.</p>'
      : excludedList.map(function (ex) {
        var ev = ex.evidence && ex.evidence[0];
        var quoteTxt = ev && ev.quote ? ev.quote : '';
        var lineBadge = ev && ev.line ? ' <span class="citation-pill">Line ' + ev.line + '</span>' : '';
        return '<div class="a4-excluded-item">' +
          icon('cancel', 'icon--sm', 'text-missing') +
          '<div style="min-width:0;flex:1;">' +
            '<div class="a4-excluded-head">' +
              '<span class="t-body-lg">' + esc(ex.label) + '</span>' +
              '<span class="chip chip--missing chip--xs">Not included</span>' +
            '</div>' +
            (quoteTxt ? '<p class="a4-deliverable-quote">“' + esc(quoteTxt) + '”' + lineBadge + '</p>' : '') +
          '</div>' +
        '</div>';
      }).join('');

    var outlineItems = [
      { id: 'sec-overview', label: 'Overview' },
      { id: 'sec-audience', label: 'Target audience' },
      { id: 'sec-deliverables', label: 'Deliverables' },
      { id: 'sec-style', label: 'Look and feel' },
      { id: 'sec-timeline', label: 'Timeline' },
      { id: 'sec-budget', label: 'Budget' },
      { id: 'sec-responsibilities', label: 'Responsibilities' },
      { id: 'sec-not-included', label: excludedList.length > 0 ? ('Explicitly NOT included (' + excludedList.length + ')') : 'Explicitly NOT included' }
    ];

    var body = chrome +
      '<div class="brief-toolbar" role="toolbar" aria-label="Brief editor controls">' +
        '<div class="brief-toolbar-left">' +
          '<button type="button" class="toolbar-btn" data-action="brief-undo" title="Undo (Ctrl+Z)"' + (canUndo ? '' : ' disabled') + '>' + icon('undo', 'icon--sm') + '</button>' +
          '<button type="button" class="toolbar-btn" data-action="brief-redo" title="Redo (Ctrl+Y)"' + (canRedo ? '' : ' disabled') + '>' + icon('redo', 'icon--sm') + '</button>' +
          '<span class="brief-toolbar-sep" aria-hidden="true"></span>' +
          '<a href="#/project/' + encodeURIComponent(project.id) + '/brief" class="toolbar-btn is-active" title="Brief document view" aria-current="true">' + icon('format_list_bulleted', 'icon--sm') + '</a>' +
          '<a href="#/project/' + encodeURIComponent(project.id) + '/checklist" class="toolbar-btn" title="Deliverables checklist view">' + icon('checklist', 'icon--sm') + '</a>' +
          '<span class="toolbar-hint">' + (hasManualEdits ? 'Draft saved locally · click any pill to edit' : 'Click any pill to edit') + '</span>' +
        '</div>' +
        '<div class="row-gap-sm">' +
          '<button type="button" class="btn btn--ghost btn--xs" data-action="open-snapshot-history" data-project-id="' + esc(project.id) + '" title="Inspect immutable pass snapshots">' +
            icon('history', 'icon--xs') +
            '<span>Pass ' + ((project.replies || []).length + 1) + '</span>' +
          '</button>' +
          '<button type="button" class="btn btn--secondary btn--xs" data-action="open-baseline-modal">' +
            icon('verified', 'icon--xs', isAgreed ? 'text-confirmed' : '') +
            '<span>' + (isAgreed ? 'Agreed baseline' : 'Mark agreed') + '</span>' +
          '</button>' +
          '<button type="button" class="btn btn--primary btn--sm" data-action="open-export" data-project-id="' + esc(project.id) + '">Export</button>' +
        '</div>' +
      '</div>' +

      '<div class="grid-9-3">' +
        '<article class="paper-card a4-document" aria-label="Project brief document">' +
          '<div class="paper-fold" aria-hidden="true"></div>' +
          '<div class="rubber-stamp' + (isAgreed ? ' rubber-stamp--agreed' : '') + '" aria-label="Document status: ' + (isAgreed ? 'Agreed' : 'Draft') + '">' + (isAgreed ? 'AGREED' : 'DRAFT') + '</div>' +
          '<div class="a4-doc-inner">' +
            '<h2 class="t-headline-md" style="padding-right:86px;">Project brief: ' + esc(project.title.toLowerCase()) + '</h2>' +
            '<hr class="a4-doc-rule" />' +

            '<section class="a4-section" id="sec-overview">' +
              '<h3 class="a4-section-label">Overview</h3>' +
              overviewHtml +
            '</section>' +

            '<section class="a4-section" id="sec-audience">' +
              '<h3 class="a4-section-label">Target audience</h3>' +
              renderEditableField(project, snap, 'audience', 'Who is this built for?') +
            '</section>' +

            '<section class="a4-section" id="sec-deliverables">' +
              '<h3 class="a4-section-label">Deliverables</h3>' +
              '<div class="stack-sm" style="width:100%;">' + delivHtml + '</div>' +
            '</section>' +

            '<section class="a4-section" id="sec-style">' +
              '<h3 class="a4-section-label">Look and feel</h3>' +
              renderEditableField(project, snap, 'look_and_feel', 'Visual references or brand style') +
            '</section>' +

            '<section class="a4-section" id="sec-timeline">' +
              '<h3 class="a4-section-label">Timeline</h3>' +
              renderEditableField(project, snap, 'timeline', 'e.g., Launch target: 20 December') +
            '</section>' +

            '<section class="a4-section" id="sec-budget">' +
              '<h3 class="a4-section-label">Budget</h3>' +
              renderEditableField(project, snap, 'budget', 'e.g., £2,500–£3,000') +
            '</section>' +

            '<section class="a4-section" id="sec-responsibilities">' +
              '<h3 class="a4-section-label">Responsibilities</h3>' +
              '<div class="stack-sm" style="width:100%;">' +
                renderEditableField(project, snap, 'hosting', 'e.g., Shopify / Webflow / registrar', 'Hosting and platform:') +
                renderEditableField(project, snap, 'approval', 'e.g., Prafull Mayank Singh', 'Final sign-off owner:') +
              '</div>' +
            '</section>' +

            '<section class="a4-section" id="sec-not-included">' +
              '<h3 class="a4-section-label">Explicitly NOT included</h3>' +
              '<div class="stack-sm" style="width:100%;">' + excludedHtml + '</div>' +
            '</section>' +

            '<div class="a4-doc-footer">' +
              '<span>Prepared locally with BriefReady · 6 Dec 2026</span>' +
              '<span>Pass ' + snap.passNo + ' · Manual edits stay separate from client quotes</span>' +
            '</div>' +
          '</div>' +
        '</article>' +

        '<aside>' +
          '<div class="card outline-card">' +
            '<div class="t-label-lg">Outline</div>' +
            '<nav class="outline-list" aria-label="Document outline">' +
              outlineItems.map(function (o) {
                return '<button type="button" class="outline-link' + (state.activeOutline === o.id ? ' is-active' : '') + '" data-action="scroll-section" data-target="' + o.id + '">' + esc(o.label) + '</button>';
              }).join('') +
            '</nav>' +
          '</div>' +

          '<button type="button" class="card score-rail-card" data-action="open-readiness">' +
            '<div class="t-label-md text-muted">Readiness</div>' +
            '<div class="score-rail-big">' + snap.score + '/9</div>' +
            '<div class="t-label-sm text-primary" style="margin-top:6px;">See all 9 essentials →</div>' +
          '</button>' +

          '<a href="#/project/' + encodeURIComponent(project.id) + '/checklist" class="card score-rail-card" style="display:block;">' +
            '<div class="t-label-md text-muted">Checklist</div>' +
            '<div class="t-label-lg" style="margin-top:4px;">' + chkDone + '/' + checklist.length + ' confirmed</div>' +
            '<div class="t-label-sm text-primary" style="margin-top:4px;">Open deliverables checklist →</div>' +
          '</a>' +
        '</aside>' +
      '</div>';

    return renderAppShell(null, project.id, body);
  }

  /* ---------- Screen 9: Deliverables Checklist ---------- */

  function renderChecklistTab(project, snap) {
    var chrome = renderProjectChrome(project, snap, 'checklist');
    var items = getChecklistItems(project, snap);
    var confirmedCount = items.filter(function (i) { return i.confirmed; }).length;
    var openCount = items.length - confirmedCount;

    var rowsHtml = items.map(function (it) {
      return '<div class="checklist-row">' +
        '<label class="custom-check" style="margin-top:3px;">' +
          '<input type="checkbox" data-action="toggle-checklist" data-item-id="' + esc(it.id) + '" aria-label="Mark ' + escapeAttr(it.label) + ' confirmed"' + (it.confirmed ? ' checked' : '') + ' />' +
        '</label>' +
        '<div class="checklist-row-body">' +
          '<div class="checklist-row-top">' +
            '<span class="t-label-lg">' + esc(it.label) + '</span>' +
            (it.confirmed
              ? '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>Confirmed</span></span>'
              : '<span class="chip chip--missing">' + icon('cancel', 'icon--xs') + '<span>TBC</span></span>') +
            '<span class="t-body-sm text-muted">' + esc(it.meta) + '</span>' +
            (it.isCustom ? '<button type="button" class="t-label-sm text-missing" data-action="remove-checklist-item" data-item-id="' + esc(it.id) + '" style="margin-left:auto;">Remove</button>' : '') +
          '</div>' +
          (it.quote ? '<p class="checklist-row-quote">“' + esc(it.quote) + '”</p>' : '') +
        '</div>' +
      '</div>';
    }).join('');

    var body = chrome +
      '<div class="brief-toolbar" role="toolbar" aria-label="Brief view controls">' +
        '<div class="brief-toolbar-left">' +
          '<a href="#/project/' + encodeURIComponent(project.id) + '/brief" class="toolbar-btn" title="Brief document view">' + icon('format_list_bulleted', 'icon--sm') + '</a>' +
          '<a href="#/project/' + encodeURIComponent(project.id) + '/checklist" class="toolbar-btn is-active" title="Deliverables checklist view" aria-current="true">' + icon('checklist', 'icon--sm') + '</a>' +
          '<span class="toolbar-hint">Deliverables checklist view</span>' +
        '</div>' +
        '<a href="#/project/' + encodeURIComponent(project.id) + '/brief" class="btn btn--secondary btn--xs">← Back to document</a>' +
      '</div>' +

      '<h2 class="t-headline-md">Deliverables checklist</h2>' +
      '<div class="checklist-stats" aria-label="Checklist metrics">' +
        '<div class="checklist-stat"><span class="checklist-stat-label">Confirmed</span><span class="checklist-stat-val">' + confirmedCount + '/' + items.length + '</span></div>' +
        '<span class="checklist-stat-sep" aria-hidden="true"></span>' +
        '<div class="checklist-stat"><span class="checklist-stat-label">Open</span><span class="checklist-stat-val">' + openCount + ' TBC</span></div>' +
        '<span class="checklist-stat-sep" aria-hidden="true"></span>' +
        '<div class="checklist-stat"><span class="checklist-stat-label">Round:</span><span class="checklist-stat-val">Pass ' + snap.passNo + '</span></div>' +
      '</div>' +
      '<p class="t-body-sm text-muted">Only confirmed items from client messages are checked automatically. Unresolved items stay marked TBC.</p>' +

      '<section class="card checklist-card" aria-label="Deliverables items">' +
        rowsHtml +
        '<form id="add-checklist-form" class="checklist-add-row">' +
          '<input type="text" id="new-checklist-input" class="field-input" placeholder="Add another deliverable or verification item…" maxlength="120" style="padding:8px 14px;" />' +
          '<button type="submit" class="btn btn--secondary btn--sm">' + icon('add', 'icon--xs') + '<span>Add item</span></button>' +
        '</form>' +
      '</section>' +

      '<div class="checklist-footer-bar">' +
        '<a href="#/shared/' + encodeURIComponent(project.id) + '" class="btn btn--secondary">Preview</a>' +
        '<button type="button" class="btn btn--primary" data-action="open-export" data-project-id="' + esc(project.id) + '">Export &amp; share brief</button>' +
      '</div>';

    return renderAppShell(null, project.id, body);
  }

  /* ---------- Screen 10: Paste Client's Reply ---------- */

  function renderReplyScreen(project, snap) {
    var qs = getEffectiveQuestions(project, snap);
    var len = state.replyText.length;
    var isOver = len > Analyzer.MAX_CHARS;
    var isEmpty = state.replyText.trim().length === 0;

    var qListHtml = qs.length === 0
      ? '<p class="t-body-sm text-muted" style="padding:12px 0;">No open questions right now — you can still paste a follow-up client note to append as a new pass.</p>'
      : qs.map(function (q, idx) {
        var linked = state.replyLinkedIds.indexOf(q.id) !== -1;
        var pCls = q.priority === 'P1' ? 'priority-badge--p1' : (q.priority === 'P2' ? 'priority-badge--p2' : 'priority-badge--p3');
        return '<div class="reply-q-item' + (linked ? ' is-linked' : '') + '" data-action="toggle-reply-link" data-q-id="' + esc(q.id) + '" role="button" tabindex="0" aria-pressed="' + (linked ? 'true' : 'false') + '">' +
          '<div class="reply-q-left">' +
            '<span class="reply-q-num">' + (idx + 1) + '.</span>' +
            '<span>' + esc(q.text) + '</span>' +
          '</div>' +
          '<span class="priority-badge ' + pCls + '">' + esc(q.priority) + '</span>' +
        '</div>';
      }).join('');

    var presetDropdown = state.replyPresetMenuOpen
      ? '<div class="dropdown-menu" role="menu">' +
          '<div class="t-label-sm text-muted" style="padding:6px 10px;">Load sample client reply</div>' +
          '<button type="button" class="dropdown-item" data-action="fill-sample-reply" data-preset="bakery_concise"><span>Concise bakery reply (5 lines)</span></button>' +
          '<button type="button" class="dropdown-item" data-action="fill-sample-reply" data-preset="bakery_full"><span>Full bakery reply (→ 8/9)</span></button>' +
          '<button type="button" class="dropdown-item" data-action="fill-sample-reply" data-preset="generic"><span>General project reply</span></button>' +
          '<div class="user-menu-divider"></div>' +
          '<button type="button" class="dropdown-item" data-action="link-all-questions"><span>Tag all ' + qs.length + ' questions</span></button>' +
          '<button type="button" class="dropdown-item" data-action="clear-reply"><span>Clear reply box</span></button>' +
        '</div>'
      : '';

    var body = '' +
      '<header class="page-header" style="align-items:center;">' +
        '<div class="page-header-row">' +
          '<a href="#/project/' + encodeURIComponent(project.id) + '/questions" class="btn-icon" aria-label="Back to questions">' + icon('arrow_back', 'icon--sm') + '</a>' +
          '<h1 class="t-headline-lg">Paste the client\'s reply</h1>' +
        '</div>' +
        '<div class="dropdown-wrap">' +
          '<button type="button" class="btn btn--secondary btn--sm" data-action="toggle-reply-menu" aria-expanded="' + (state.replyPresetMenuOpen ? 'true' : 'false') + '">' +
            icon('format_list_numbered', 'icon--sm') + '<span>' + qs.length + ' questions</span>' + icon('chevron_down', 'icon--xs') +
          '</button>' +
          presetDropdown +
        '</div>' +
      '</header>' +

      '<div class="grid-5-7">' +
        '<section class="card reply-questions-card" aria-label="Questions you sent">' +
          '<div class="reply-questions-head">' +
            '<h2 class="t-label-lg">Questions you sent</h2>' +
            '<span class="t-body-sm text-muted">' + esc(project.title) + '</span>' +
          '</div>' +
          '<div>' + qListHtml + '</div>' +
          '<p class="t-label-sm text-muted" style="margin-top:12px;">Optional: click any question to tag it with this reply (' + state.replyLinkedIds.length + ' tagged).</p>' +
        '</section>' +

        '<section aria-label="Client reply input">' +
          '<label for="client-reply-input" class="sr-only">Paste the client\'s written reply</label>' +
          '<textarea id="client-reply-input" class="quote-textarea' + (isOver ? ' is-error' : '') + '" style="min-height:310px;" placeholder="Paste the client\'s email or chat reply here…">' + esc(state.replyText) + '</textarea>' +
          (isOver ? '<div class="inline-alert inline-alert--error" role="alert"><span>Limit reached. Trim the reply under ' + formatNumber(Analyzer.MAX_CHARS) + ' characters.</span></div>' : '') +
          (function () {
            var priorChars = (project.replies || []).reduce(function (sum, r) { return sum + ((r && r.text) ? r.text.length : 0); }, 0);
            var totalWithDraft = priorChars + len;
            var overCum = totalWithDraft > Analyzer.CUMULATIVE_REPLY_MAX_CHARS;
            return overCum
              ? '<div class="inline-alert inline-alert--error" role="alert"><span>Cumulative replies (' + formatNumber(totalWithDraft) + ') exceed the ' + formatNumber(Analyzer.CUMULATIVE_REPLY_MAX_CHARS) + '-character project cap.</span></div>'
              : '';
          })() +
          (state.replyError ? '<div class="inline-alert inline-alert--error" role="alert"><span>' + esc(state.replyError) + '</span></div>' : '') +
          '<div class="row-gap-sm" style="justify-content:space-between;margin-top:16px;">' +
            '<div class="row-gap-sm">' +
              '<span id="reply-counter" class="char-counter' + (isOver ? ' is-over' : '') + '">' + formatNumber(len) + ' / ' + formatNumber(Analyzer.MAX_CHARS) + '</span>' +
              ((project.replies || []).length > 0 ? '<span class="t-label-sm text-muted">· Prior replies: ' + formatNumber((project.replies || []).reduce(function (sum, r) { return sum + ((r && r.text) ? r.text.length : 0); }, 0)) + '</span>' : '') +
              '<button type="button" class="btn btn--outline-ghost btn--xs" data-action="fill-sample-reply" data-preset="' + (project.id === 'proj-bakery' ? 'bakery_full' : 'generic') + '">Load full example</button>' +
            '</div>' +
            '<button type="button" id="merge-btn" class="btn btn--primary btn--lg" data-action="merge-reply"' + (isEmpty || isOver ? ' disabled' : '') + '>Review &amp; merge</button>' +
          '</div>' +
          '<p class="t-body-sm text-muted" style="margin-top:14px;display:flex;align-items:center;gap:7px;">' +
            icon('lock', 'icon--sm') + '<span>Shows a preview before saving. Nothing is overwritten without asking you.</span>' +
          '</p>' +
        '</section>' +
      '</div>';

    return renderAppShell(null, project.id, body);
  }

  /* ---------- Screen 11: Reply Merged ---------- */

  function renderMergedScreen(project, snap) {
    var baseSnap = Analyzer.analyze({ requestText: project.requestText, replies: [], resolutions: {} });
    var beforeScore = (state.lastMergeMeta && state.lastMergeMeta.projectId === project.id)
      ? state.lastMergeMeta.beforeScore
      : baseSnap.score;
    var delta = snap.score - beforeScore;
    var effQs = getEffectiveQuestions(project, snap);

    var upgradesHtml = snap.upgrades.length === 0
      ? '<div class="card" style="padding:22px 26px;margin-top:14px;"><span class="chip chip--unclear" style="margin-bottom:8px;">' + icon('warning', 'icon--xs') + '<span>Still needs clarification</span></span><p class="t-body-md text-muted">No new confirmed specifics were detected in the reply. Vague or unrelated notes stay open for clarification, and the raw reply is saved verbatim.</p></div>'
      : '<div class="card merge-list-card">' +
          snap.upgrades.map(function (u) {
            return '<div class="merge-row">' +
              '<div class="merge-row-top">' +
                '<strong style="font-weight:600;">' + esc(u.title) + '</strong>' +
                '<span class="text-muted">·</span>' +
                '<span class="strike-old">' + esc(u.previous) + '</span>' +
                '<span class="text-muted">→</span>' +
                '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>Confirmed</span></span>' +
                (u.resolvedFromFindingId ? '<span class="t-label-sm text-muted">· from <code>' + esc(u.resolvedFromFindingId) + '</code></span>' : '') +
              '</div>' +
              '<p class="t-quote-client">‘' + esc(u.quote) + '’</p>' +
            '</div>';
          }).join('') +
        '</div>';

    var conflictsHtml = snap.conflicts.length === 0 ? '' : (
      '<section class="merge-section-rule" aria-label="Conflicts needing decision">' +
        '<h2 class="t-headline-sm">Needs your decision</h2>' +
        snap.conflicts.map(function (c) {
          var resolved = Boolean(c.resolution);
          return '<article class="card conflict-card' + (resolved ? ' is-resolved' : '') + '">' +
            '<div>' +
              (resolved
                ? '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>' + esc(c.title) + ' · Resolved (' + (c.resolution === 'reply' ? 'using reply' : 'kept original') + ')</span></span>'
                : '<span class="chip chip--unclear">' + icon('warning', 'icon--xs') + '<span>' + esc(c.title) + ' · Conflict</span></span>') +
            '</div>' +
            '<p class="t-body-lg">' +
              "The first message says <strong style=\"font-family:var(--font-quote);font-weight:500;\">‘" + esc(c.originalQuote) + "’</strong>, the reply says <strong style=\"font-family:var(--font-quote);font-weight:500;\">‘" + esc(c.replyLabel) + "’</strong>." +
            '</p>' +
            '<div class="row-gap-sm">' +
              '<button type="button" class="btn ' + (c.resolution === 'original' ? 'btn--primary' : 'btn--secondary') + ' btn--sm" data-action="resolve-conflict" data-key="' + esc(c.key) + '" data-choice="original">Keep original</button>' +
              '<button type="button" class="btn ' + (c.resolution === 'reply' ? 'btn--primary' : (resolved ? 'btn--secondary' : 'btn--primary')) + ' btn--sm" data-action="resolve-conflict" data-key="' + esc(c.key) + '" data-choice="reply">Use reply</button>' +
            '</div>' +
            '<p class="t-label-sm text-muted">Conflicts are never overwritten. Both client quotes remain preserved in your project.</p>' +
          '</article>';
        }).join('') +
      '</section>'
    );

    var stillMissing = snap.missingFindings;
    var missingHtml = stillMissing.length === 0 ? '' : (
      '<section class="merge-section" aria-label="Still missing">' +
        '<h2 class="t-headline-sm">Still missing</h2>' +
        '<div class="card merge-list-card">' +
          stillMissing.map(function (mf) {
            var qIn = effQs.some(function (q) { return q.findingId === mf.id || q.text.toLowerCase() === String(mf.suggestedQuestion || '').toLowerCase(); });
            return '<div class="still-missing-row">' +
              '<div class="row-gap-sm">' +
                '<strong style="font-weight:600;">' + esc(mf.title) + '</strong>' +
                '<span class="text-muted">·</span>' +
                '<span class="text-muted">To be confirmed</span>' +
                '<span class="chip chip--missing">' + icon('cancel', 'icon--xs') + '<span>Missing</span></span>' +
              '</div>' +
              '<button type="button" class="btn btn--secondary btn--sm" data-action="add-finding-question" data-finding-id="' + esc(mf.id) + '">' +
                (qIn ? (icon('check', 'icon--xs', 'text-confirmed') + '<span>In questions</span>') : '+ Add question') +
              '</button>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>'
    );

    var body = '' +
      '<header class="page-header" style="align-items:center;">' +
        '<div class="page-header-row">' +
          '<a href="#/project/' + encodeURIComponent(project.id) + '/reply" class="btn-icon" aria-label="Back to paste reply">' + icon('arrow_back', 'icon--sm') + '</a>' +
          '<h1 class="t-headline-lg">Reply merged</h1>' +
          '<span class="merge-score-shift">' + beforeScore + '/9 → ' + snap.score + '/9</span>' +
          (delta > 0
            ? '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>+' + delta + ' essential' + (delta === 1 ? '' : 's') + (snap.upgrades.length > delta ? ' · ' + snap.upgrades.length + ' details' : '') + '</span></span>'
            : '<span class="chip chip--sand"><span>' + (delta === 0 ? (snap.upgrades.length > 0 ? snap.upgrades.length + ' detail' + (snap.upgrades.length === 1 ? '' : 's') + ' added' : 'Score unchanged') : delta + ' change') + '</span></span>') +
        '</div>' +
        '<div class="row-gap-sm">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="open-snapshot-history" data-project-id="' + esc(project.id) + '">Pass history (' + ((project.analyses && project.analyses.length) || ((project.replies || []).length + 1)) + ')</button>' +
          '<a href="#/project/' + encodeURIComponent(project.id) + '/brief" class="btn btn--secondary btn--sm">Open brief</a>' +
        '</div>' +
      '</header>' +

      '<section class="score-explain" aria-label="What the readiness change means">' +
        '<h2 class="score-explain__title">What the readiness score means</h2>' +
        '<div class="score-explain__grid">' +
          '<div class="score-explain__row"><span class="score-explain__k score-explain__k--up">Improved</span>' +
            '<span>' + snap.upgrades.length + ' detail' + (snap.upgrades.length === 1 ? '' : 's') + ' now confirmed with client-written evidence.</span></div>' +
          '<div class="score-explain__row"><span class="score-explain__k score-explain__k--warn">Unresolved</span>' +
            '<span>' + snap.conflicts.length + ' conflict' + (snap.conflicts.length === 1 ? '' : 's') + ' still need' + (snap.conflicts.length === 1 ? 's' : '') + ' your decision.</span></div>' +
          '<div class="score-explain__row"><span class="score-explain__k score-explain__k--miss">Still open</span>' +
            '<span>' + snap.missingFindings.length + ' essential detail' + (snap.missingFindings.length === 1 ? '' : 's') + ' remain “To be confirmed”.</span></div>' +
        '</div>' +
        '<p class="score-explain__note">Readiness moved ' + beforeScore + '/9 → ' + snap.score + '/9. This dial counts essential brief items confirmed from written client evidence — it is a brief-readiness indicator, not a guarantee that the project will succeed.</p>' +
      '</section>' +

      '<section class="merge-section" style="margin-top:16px;" aria-label="Newly confirmed items">' +
        '<h2 class="t-headline-sm">Now confirmed</h2>' +
        upgradesHtml +
      '</section>' +

      conflictsHtml +
      missingHtml +

      '<div style="margin-top:30px;" class="row-gap-md">' +
        '<a href="#/project/' + encodeURIComponent(project.id) + '/brief" class="btn btn--primary btn--lg">View updated brief</a>' +
        '<a href="#/project/' + encodeURIComponent(project.id) + '/checklist" class="btn btn--secondary btn--lg">View deliverables checklist</a>' +
      '</div>';

    return renderAppShell(null, project.id, body);
  }

  /* ---------- Screen 13: History ---------- */

  function renderHistory() {
    var q = state.historySearch.trim().toLowerCase();
    var filter = state.historyFilter;

    var sorted = state.projects.slice().sort(function (a, b) {
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    });

    var filtered = sorted.filter(function (p) {
      var snap = getSnapshot(p);
      var st = getProjectStatus(p, snap);
      if (filter !== 'all' && st.key !== filter) return false;
      if (q) {
        var hay = (p.title + ' ' + p.requestText + ' ' + (p.clientName || '') + ' ' + (p.subtitle || '')).toLowerCase();
        return hay.indexOf(q) !== -1;
      }
      return true;
    });

    var listHtml = '';
    if (state.projects.length === 0) {
      listHtml = '<div class="card history-list-card empty-state">' +
        '<span class="empty-state-icon">' + icon('history', 'icon--lg') + '</span>' +
        '<h2 class="t-headline-sm">No saved requests</h2>' +
        '<p class="t-body-md text-muted" style="max-width:380px;">Paste a client message to generate your first evidenced brief, or restore the sample hackathon requests.</p>' +
        '<div class="row-gap-sm" style="margin-top:8px;">' +
          '<a href="#/new" class="btn btn--primary">New request</a>' +
          '<button type="button" class="btn btn--secondary" data-action="restore-seeds">Restore sample requests</button>' +
        '</div>' +
      '</div>';
    } else if (filtered.length === 0) {
      listHtml = '<div class="card history-list-card empty-state">' +
        '<span class="empty-state-icon">' + icon('search', 'icon--lg') + '</span>' +
        '<h2 class="t-headline-sm">No matching requests</h2>' +
        '<p class="t-body-md text-muted">Try adjusting your search or filter chip.</p>' +
        '<button type="button" class="btn btn--secondary btn--sm" data-action="reset-history-filters" style="margin-top:6px;">Clear filters</button>' +
      '</div>';
    } else {
      listHtml = '<div class="card history-list-card" role="list">' +
        filtered.map(function (p) {
          var snap = getSnapshot(p);
          var st = getProjectStatus(p, snap);
          var snippet = p.requestText.replace(/\s+/g, ' ').trim();
          if (snippet.length > 68) snippet = snippet.slice(0, 68).trim() + '…';
          return '<div class="history-row" role="listitem">' +
            '<a href="#/project/' + encodeURIComponent(p.id) + '/request" class="history-row-main">' +
              '<div class="history-row-top">' +
                '<span class="history-row-title">' + esc(p.title) + '</span>' +
                '<span class="chip ' + st.chipClass + '">' + icon(st.iconName, 'icon--xs') + '<span>' + esc(st.label) + '</span></span>' +
                '<span class="history-row-meta">' + snap.score + '/9</span>' +
                '<span class="history-row-meta">· ' + esc(p.updatedLabel || 'Today') + '</span>' +
              '</div>' +
              '<p class="history-row-snippet">“' + esc(snippet) + '”</p>' +
            '</a>' +
            '<button type="button" class="btn-icon btn-icon--plain history-delete-btn" data-action="delete-project" data-project-id="' + esc(p.id) + '" aria-label="Delete ' + escapeAttr(p.title) + '">' +
              icon('delete', 'icon--sm') +
            '</button>' +
          '</div>';
        }).join('') +
      '</div>';
    }

    var body = '' +
      '<header class="page-header" style="align-items:center;">' +
        '<div class="page-header-row">' +
          '<h1 class="t-headline-lg">History</h1>' +
          '<span class="chip chip--neutral">' + icon('lock', 'icon--xs') + '<span>On-device only</span></span>' +
        '</div>' +
        '<div class="search-wrap">' +
          icon('search', 'icon--sm') +
          '<label for="history-search-input" class="sr-only">Search saved requests</label>' +
          '<input type="search" id="history-search-input" class="field-input" placeholder="Search requests" value="' + escapeAttr(state.historySearch) + '" />' +
        '</div>' +
      '</header>' +

      '<div class="filter-row" role="tablist" aria-label="Filter saved requests">' +
        [
          { k: 'all', l: 'All' },
          { k: 'waiting', l: 'Waiting for client' },
          { k: 'ready', l: 'Brief ready' },
          { k: 'agreed', l: 'Agreed' }
        ].map(function (f) {
          return '<button type="button" role="tab" aria-selected="' + (filter === f.k ? 'true' : 'false') + '" class="filter-pill' + (filter === f.k ? ' is-active' : '') + '" data-action="set-history-filter" data-filter="' + f.k + '">' + f.l + '</button>';
        }).join('') +
      '</div>' +

      listHtml;

    return renderAppShell('history', null, body);
  }

  /* ---------- Screen 14: Radar Setup ---------- */

  function renderTimelineTab(project, snap) {
    var versions = Storage.normalizeVersions(project);
    var chrome = renderProjectChrome(project, snap, 'timeline');

    // --- trend: readiness score sparkline + version-labelled budget/deadline ---
    function sparkline(vals, w, h) {
      var pts = [];
      for (var i = 0; i < vals.length; i++) {
        if (typeof vals[i] === 'number') pts.push({ i: i, v: vals[i] });
      }
      if (pts.length < 2) return '';
      var n = vals.length;
      var coords = pts.map(function (pt) {
        var x = (n === 1 ? w / 2 : (pt.i / (n - 1)) * (w - 8) + 4);
        var y = h - 6 - (pt.v / 9) * (h - 12);
        return [x, y];
      });
      var path = coords.map(function (c, i) { return (i ? 'L' : 'M') + c[0].toFixed(1) + ' ' + c[1].toFixed(1); }).join(' ');
      var dots = coords.map(function (c) {
        return '<circle cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="3.2" fill="var(--terracotta)" />';
      }).join('');
      return '<svg class="timeline-spark" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Readiness score trend across versions">' +
        '<line x1="4" y1="' + (h - 6) + '" x2="' + (w - 4) + '" y2="' + (h - 6) + '" stroke="var(--outline-rule)" stroke-width="1" />' +
        '<line x1="4" y1="6" x2="' + (w - 4) + '" y2="6" stroke="var(--outline-rule)" stroke-width="1" stroke-dasharray="3 3" />' +
        '<path d="' + path + '" fill="none" stroke="var(--terracotta)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />' + dots + '</svg>';
    }

    var scores = versions.map(function (v) { return v.score; });
    var scoreSummary = versions.map(function (v) { return v.label + ' ' + (v.score == null ? '–' : v.score + '/9'); }).join('  →  ');
    var budgetSummary = versions.map(function (v) { return v.label + ': ' + (v.budget ? v.budget : '—'); }).join('  ·  ');
    var deadlineSummary = versions.map(function (v) { return v.label + ': ' + (v.deadline ? v.deadline : '—'); }).join('  ·  ');
    var driftTotal = versions.reduce(function (n, v) { return n + (v.drift ? v.drift.length : 0); }, 0);
    var hasClientReplies = versions.some(function (v) { return v.source === 'client_reply'; });

    var trendHtml = '<section class="timeline-trend" aria-label="Revision trend">' +
      '<div class="timeline-trend__head">' +
        '<h3 class="timeline-trend__title">Trend across versions</h3>' +
        '<span class="timeline-trend__hint">' + versions.length + ' revision(s)' + (driftTotal ? ' · ' + driftTotal + ' change record(s)' : '') + '</span>' +
      '</div>' +
      '<div class="timeline-trend__body">' +
        '<div class="timeline-trend__spark">' + sparkline(scores, 240, 58) + '</div>' +
        '<dl class="timeline-trend__facts">' +
          '<div><dt>Readiness</dt><dd>' + esc(scoreSummary) + '</dd></div>' +
          '<div><dt>Budget</dt><dd>' + esc(budgetSummary) + '</dd></div>' +
          '<div><dt>Deadline</dt><dd>' + esc(deadlineSummary) + '</dd></div>' +
        '</dl>' +
      '</div>' +
    '</section>';

    // --- version cards ---
    function driftList(v) {
      if (!v.drift || !v.drift.length) {
        return '<p class="timeline-card__empty">No requirement changes detected against the previous version.</p>';
      }
      return v.drift.map(function (d) {
        var cls = d.status === 'Conflicting' ? 'is-conflicting'
          : d.status === 'Already agreed' ? 'is-agreed'
          : d.status === 'Added' ? 'is-added'
          : d.status === 'Changed' ? 'is-changed' : 'is-review';
        return '<li class="drift-item ' + cls + '">' +
          '<div class="drift-item__head">' +
            '<span class="drift-item__status">' + esc(d.status) + '</span>' +
            '<span class="drift-item__topic">' + esc(d.topic) + '</span>' +
          '</div>' +
          (d.note ? '<p class="drift-item__note">' + esc(d.note) + '</p>' : '') +
          (d.baseQuote ? '<blockquote class="drift-item__quote">was: “' + esc(d.baseQuote) + '”</blockquote>'
            : (d.baseValue ? '<p class="drift-item__value">was: ' + esc(d.baseValue) + '</p>' : '')) +
          (d.newQuote ? '<blockquote class="drift-item__quote">now: “' + esc(d.newQuote) + '”</blockquote>' : '') +
        '</li>';
      }).join('');
    }

    var versionHtml = versions.map(function (v, i) {
      var isLatest = (i === versions.length - 1) && v.source === 'client_reply';
      var srcLabel = v.source === 'request' ? 'Original request' : 'Client reply';
      var msg = v.requestText || '';
      var preview = msg.length > 260 ? msg.slice(0, 260) + '…' : msg;
      var statusChips =
        (v.score != null ? '<span class="chip chip--confirmed">Ready ' + v.score + '/9</span>' : '') +
        (v.drift && v.drift.length ? '<span class="chip chip--soft">' + v.drift.length + ' change' + (v.drift.length === 1 ? '' : 's') + '</span>' : '');

      return '<article class="timeline-card' + (isLatest ? ' timeline-card--latest' : '') + (v.source === 'request' ? ' timeline-card--origin' : '') + '">' +
        '<div class="timeline-card__rail" aria-hidden="true"><span class="timeline-card__marker"></span></div>' +
        '<div class="timeline-card__body">' +
          '<header class="timeline-card__header">' +
            '<div class="timeline-card__meta">' +
              '<span class="timeline-card__label">' + esc(v.label) + '</span>' +
              '<span class="timeline-card__source">' + esc(srcLabel) + '</span>' +
              '<span class="timeline-card__time">' + new Date(v.ts).toLocaleString() + '</span>' +
            '</div>' +
            '<div class="timeline-card__status">' + statusChips + '</div>' +
          '</header>' +
          '<div class="timeline-card__message">' +
            '<p class="timeline-card__msg-text">' + esc(preview) + '</p>' +
            (msg.length > 260
              ? '<details class="timeline-card__more"><summary>Read full message</summary><p class="timeline-card__msg-full">' + esc(msg) + '</p></details>'
              : '') +
          '</div>' +
          '<div class="timeline-card__drift">' +
            '<h4 class="timeline-card__drift-title">' + (v.source === 'request' ? 'Baseline detail' : 'Changes vs previous version') + '</h4>' +
            '<ul class="drift-list">' + driftList(v) + '</ul>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    var emptyState = hasClientReplies ? '' :
      '<div class="timeline-empty">' +
        '<div class="timeline-empty__icon" aria-hidden="true">↺</div>' +
        '<h3 class="timeline-empty__title">No client replies merged yet</h3>' +
        '<p class="timeline-empty__text">Confirmed client replies are added here automatically as the next revision. Merge a reply and it will appear as the next version — with exactly what changed, quoted.</p>' +
        '<a class="btn btn--primary btn--sm" href="#/project/' + encodeURIComponent(project.id) + '/reply">Go to Reply tab</a>' +
      '</div>';

    var body = chrome +
      '<div class="timeline-page">' +
        '<div class="timeline-page__head">' +
          '<h2 class="timeline-page__title">Revision timeline</h2>' +
          '<p class="timeline-page__sub">Every confirmed client reply becomes a version. See exactly when scope, budget or deadlines moved — each change quoted from the message it came from.</p>' +
        '</div>' +
        trendHtml +
        emptyState +
        '<div class="timeline-list">' + versionHtml + '</div>' +
      '</div>';

    return renderAppShell(null, project.id, body);
  }

  function renderRadar() {
    var projects = state.projects;
    var selected = getProject(state.radarProjectId) || projects[0] || null;
    if (selected) state.radarProjectId = selected.id;

    var snap = selected ? getSnapshot(selected) : null;
    var baseline = selected ? (selected.agreedBaseline || Analyzer.snapshotBaseline(selected, snap)) : null;
    var isExplicitAgreed = Boolean(selected && selected.agreedBaseline);

    var optionsHtml = projects.map(function (p) {
      return '<option value="' + escapeAttr(p.id) + '"' + (selected && p.id === selected.id ? ' selected' : '') + '>' + esc(p.title) + '</option>';
    }).join('');

    var specRowsHtml = (baseline && baseline.summaryItems && baseline.summaryItems.length)
      ? baseline.summaryItems.map(function (it) {
        return '<li><span>' + esc(it.value) + '</span><span class="radar-spec-key">' + esc(it.key) + '</span></li>';
      }).join('')
      : '<li class="text-muted">No confirmed baseline details yet.</li>';

    var body = '' +
      '<header class="page-header">' +
        '<div class="page-header-left">' +
          '<h1 class="t-headline-lg">Radar</h1>' +
          '<p class="t-body-md text-muted">Check a new message against the agreed brief.</p>' +
        '</div>' +
        (state.lastScan ? '<a href="#/radar/scan" class="btn btn--secondary btn--sm">View last scan →</a>' : '') +
      '</header>' +

      (projects.length === 0
        ? '<div class="card empty-state"><h2 class="t-headline-sm">No briefs to compare yet</h2><p class="t-body-md text-muted">Create and confirm a brief first, then come back to Radar to scan follow-up messages for scope drift.</p><a href="#/new" class="btn btn--primary" style="margin-top:8px;">New request</a></div>'
        : '<div class="grid-5-7">' +
            '<section class="card radar-baseline-card" aria-label="Selected baseline brief">' +
              '<label class="field-label" for="radar-brief-select">Selected brief</label>' +
              '<select id="radar-brief-select" class="field-select">' + optionsHtml + '</select>' +
              '<div class="radar-verified-row">' +
                icon(isExplicitAgreed ? 'check_circle' : 'schedule', 'icon--sm', isExplicitAgreed ? 'text-primary' : 'text-unclear') +
                '<span>' + (isExplicitAgreed
                  ? ('Agreed ' + esc(baseline.agreedDateLabel) + ' · Score ' + baseline.score + '/9 · verified')
                  : ('Current draft · Score ' + snap.score + '/9 · not locked yet')) +
                '</span>' +
              '</div>' +
              '<ul class="radar-spec-list">' + specRowsHtml + '</ul>' +
              (!isExplicitAgreed
                ? '<button type="button" class="btn btn--secondary btn--sm btn--full" style="margin-top:16px;" data-action="lock-radar-baseline">Lock current brief as agreed baseline</button>'
                : '') +
            '</section>' +

            '<section class="card radar-input-card" aria-label="New client message">' +
              '<div>' +
                '<label class="field-label" for="radar-message-input">New message from client</label>' +
                '<textarea id="radar-message-input" class="quote-textarea" style="min-height:220px;" placeholder="Paste the client\'s latest email, chat update, or change request…">' + esc(state.radarMessage) + '</textarea>' +
              '</div>' +
              (state.radarError ? '<div class="inline-alert inline-alert--error" role="alert"><span>' + esc(state.radarError) + '</span></div>' : '') +
              '<div class="row-gap-sm" style="justify-content:space-between;">' +
                '<button type="button" class="btn btn--primary btn--lg" data-action="run-radar-scan"' + (state.radarMessage.trim() ? '' : ' disabled') + '>Compare with brief</button>' +
                '<div class="row-gap-sm">' +
                  '<button type="button" class="btn btn--ghost btn--xs" data-action="fill-radar-sample">Load example</button>' +
                  '<button type="button" class="btn btn--ghost btn--xs" data-action="clear-radar-msg">Clear</button>' +
                '</div>' +
              '</div>' +
            '</section>' +
          '</div>');

    return renderAppShell('radar', null, body);
  }

  /* ---------- Screen 15: Scope Drift Scan ---------- */

  function renderRadarScan() {
    var scan = state.lastScan;
    if (!scan) {
      return renderAppShell('radar', null,
        '<div class="card empty-state">' +
          '<h1 class="t-headline-md">No scan run yet</h1>' +
          '<p class="t-body-md text-muted">Pick an agreed brief and paste a new client message in Radar first.</p>' +
          '<a href="#/radar" class="btn btn--primary" style="margin-top:8px;">Open Radar</a>' +
        '</div>'
      );
    }

    var filter = state.scanFilter;
    var visible = scan.changes.filter(function (c) {
      if (filter === 'all') return true;
      return c.status === filter;
    });

    var nrCount = scan.counts.needsReview || 0;
    var filterDefs = [
      { k: 'all', l: 'All ' + scan.counts.all },
      { k: 'added', l: 'Added ' + scan.counts.added },
      { k: 'changed', l: 'Changed ' + scan.counts.changed },
      { k: 'conflicting', l: 'Conflicting ' + scan.counts.conflicting },
      { k: 'needs_review', l: 'Needs review ' + nrCount },
      { k: 'agreed', l: 'Already agreed ' + scan.counts.agreed }
    ];

    var cardsHtml = visible.length === 0
      ? '<div class="card empty-state"><p class="t-body-md text-muted">No items under this filter.</p></div>'
      : visible.map(function (ch) {
        var borderCls = ch.status === 'conflicting' ? 'drift-card--rose'
          : (ch.status === 'agreed' ? 'drift-card--sage'
            : (ch.status === 'needs_review' ? 'drift-card--review' : 'drift-card--amber'));
        var chipCls = ch.status === 'conflicting' ? 'chip--missing'
          : (ch.status === 'agreed' ? 'chip--confirmed'
            : (ch.status === 'needs_review' ? 'chip--review' : 'chip--unclear'));
        var chipIc = ch.status === 'conflicting' ? 'cancel'
          : (ch.status === 'agreed' ? 'check_circle'
            : (ch.status === 'needs_review' ? 'help' : 'warning'));
        var chipLbl = ch.status === 'added' ? 'Added'
          : (ch.status === 'changed' ? 'Changed'
            : (ch.status === 'conflicting' ? 'Conflicting'
              : (ch.status === 'needs_review' ? 'Needs review' : 'Already agreed')));

        var compareLine = ch.status === 'agreed'
          ? '<p class="t-quote-client" style="font-style:italic;">' + (ch.isBaselineCarry ? esc(ch.agreedText) + ' — ' + esc(ch.newQuote) : '“' + esc(ch.newQuote) + '”') + '</p>'
          : (ch.status === 'needs_review'
            ? '<div class="drift-compare">' +
                '<span class="text-muted">New clause:</span>' +
                '<span class="t-quote-client" style="font-style:italic;">“' + esc(ch.newQuote) + '”</span>' +
              '</div>' +
              (ch.note ? '<p class="t-body-sm text-muted" style="margin-top:4px;">' + esc(ch.note) + '</p>' : '')
            : '<div class="drift-compare">' +
                '<span class="text-muted">Agreed:</span>' +
                '<span>' + esc(ch.agreedText) + '</span>' +
                '<span class="text-muted">→</span>' +
                '<span class="text-muted">New:</span>' +
                '<span class="t-quote-client" style="font-style:italic;">“' + esc(ch.newQuote) + '”</span>' +
              '</div>');

        var actionsHtml = ch.status === 'agreed' ? '' : (
          '<div class="drift-actions">' +
            '<button type="button" class="btn ' + (ch.decision === 'approved' ? 'btn--primary' : (ch.decision ? 'btn--secondary' : 'btn--primary')) + ' btn--sm" data-action="drift-decide" data-change-id="' + esc(ch.id) + '" data-decision="approved" aria-pressed="' + (ch.decision === 'approved' ? 'true' : 'false') + '">' +
              (ch.decision === 'approved' ? (icon('check', 'icon--xs') + '<span>Approved</span>') : 'Approve') +
            '</button>' +
            '<button type="button" class="btn ' + (ch.decision === 'declined' ? 'btn--danger' : 'btn--secondary') + ' btn--sm" data-action="drift-decide" data-change-id="' + esc(ch.id) + '" data-decision="declined" aria-pressed="' + (ch.decision === 'declined' ? 'true' : 'false') + '">' +
              (ch.decision === 'declined' ? 'Declined' : 'Decline') +
            '</button>' +
            '<button type="button" class="btn ' + (ch.decision === 'discuss' ? 'btn--secondary' : 'btn--secondary') + ' btn--sm" style="' + (ch.decision === 'discuss' ? 'border-color:var(--terracotta);color:var(--terracotta);background:var(--terracotta-soft);' : '') + '" data-action="drift-decide" data-change-id="' + esc(ch.id) + '" data-decision="discuss" aria-pressed="' + (ch.decision === 'discuss' ? 'true' : 'false') + '">' +
              (ch.decision === 'discuss' ? 'To discuss' : 'Discuss') +
            '</button>' +
          '</div>'
        );

        return '<article class="drift-card ' + borderCls + '">' +
          '<div class="drift-card-body">' +
            '<div class="row-gap-sm">' +
              '<span class="t-label-lg">' + esc(ch.category) + '</span>' +
              '<span class="chip ' + chipCls + '">' + icon(chipIc, 'icon--xs') + '<span>' + chipLbl + '</span></span>' +
              (ch.decision ? '<span class="t-label-sm text-primary" style="font-weight:600;">· Marked ' + esc(ch.decision) + '</span>' : '') +
            '</div>' +
            compareLine +
          '</div>' +
          actionsHtml +
        '</article>';
      }).join('');

    var body = '' +
      '<header class="page-header" style="align-items:center;">' +
        '<div class="page-header-row">' +
          '<a href="#/radar" class="btn-icon" aria-label="Back to Radar setup">' + icon('arrow_back', 'icon--sm') + '</a>' +
          '<div>' +
            '<h1 class="t-headline-lg">Scope drift scan</h1>' +
            '<p class="t-body-sm text-muted">Compared against ' + esc(scan.baselineTitle) + ' (' + esc(scan.baselineDate) + ') · Baseline set by user — not verified external client approval.</p>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn btn--secondary btn--sm" data-action="copy-radar-reply">' +
          icon('content_copy', 'icon--sm') + '<span>Copy summary reply</span>' +
        '</button>' +
      '</header>' +

      '<section class="radar-banner" aria-label="Drift summary">' +
        '<div>' +
          '<p class="radar-banner-title">Drift: ' + scan.counts.drift + ' change' + (scan.counts.drift === 1 ? '' : 's') + '</p>' +
          '<p class="radar-banner-sub">Agreed: ' + scan.counts.agreed + ' item' + (scan.counts.agreed === 1 ? '' : 's') + (nrCount > 0 ? ' · Needs review: ' + nrCount : '') + '</p>' +
        '</div>' +
        '<div aria-hidden="true" style="flex-shrink:0;">' +
          '<svg width="128" height="128" viewBox="0 0 132 132" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<defs>' +
              '<linearGradient id="br-radar-beam" x1="66" y1="66" x2="112" y2="20" gradientUnits="userSpaceOnUse">' +
                '<stop offset="0%" stop-color="#FFF8F4" stop-opacity="0.28"/>' +
                '<stop offset="100%" stop-color="#FFF8F4" stop-opacity="0"/>' +
              '</linearGradient>' +
            '</defs>' +
            '<circle cx="66" cy="66" r="60" stroke="#FFF8F4" stroke-opacity="0.24" stroke-width="1"/>' +
            '<circle cx="66" cy="66" r="44" stroke="#FFF8F4" stroke-opacity="0.30" stroke-width="1"/>' +
            '<circle cx="66" cy="66" r="28" stroke="#FFF8F4" stroke-opacity="0.38" stroke-width="1"/>' +
            '<circle cx="66" cy="66" r="12" stroke="#FFF8F4" stroke-opacity="0.48" stroke-width="1"/>' +
            '<line x1="66" y1="6" x2="66" y2="126" stroke="#FFF8F4" stroke-opacity="0.18" stroke-width="1"/>' +
            '<line x1="6" y1="66" x2="126" y2="66" stroke="#FFF8F4" stroke-opacity="0.18" stroke-width="1"/>' +
            '<g class="radar-sweep-group">' +
              '<path d="M66 66 L66 6 A60 60 0 0 1 118 36 Z" fill="url(#br-radar-beam)"/>' +
              '<line x1="66" y1="66" x2="66" y2="6" stroke="#FFF8F4" stroke-opacity="0.52" stroke-width="1.25" stroke-linecap="round"/>' +
            '</g>' +
            '<circle class="radar-blip-ring" cx="96" cy="40" r="3.5" stroke="#FFF8F4" stroke-width="1" fill="none"/>' +
            '<circle class="radar-blip-ring radar-blip-ring--2" cx="42" cy="48" r="3" stroke="#FFF8F4" stroke-width="1" fill="none"/>' +
            '<circle class="radar-blip-ring radar-blip-ring--3" cx="88" cy="86" r="3" stroke="#FFF8F4" stroke-width="1" fill="none"/>' +
            '<circle class="radar-blip-ring radar-blip-ring--4" cx="54" cy="96" r="2.5" stroke="#FFF8F4" stroke-width="1" fill="none"/>' +
            '<circle class="radar-blip" cx="96" cy="40" r="3.5" fill="#FFF8F4"/>' +
            '<circle class="radar-blip" cx="42" cy="48" r="3" fill="#FFF8F4"/>' +
            '<circle class="radar-blip" cx="88" cy="86" r="3" fill="#FFF8F4"/>' +
            '<circle class="radar-blip" cx="54" cy="96" r="2.5" fill="#FFF8F4"/>' +
          '</svg>' +
        '</div>' +
      '</section>' +

      '<div class="filter-row" style="margin-bottom:20px;" role="tablist" aria-label="Filter scope changes">' +
        filterDefs.map(function (fd) {
          return '<button type="button" role="tab" aria-selected="' + (filter === fd.k ? 'true' : 'false') + '" class="filter-pill' + (filter === fd.k ? ' is-active' : '') + '" data-action="set-scan-filter" data-filter="' + fd.k + '">' + fd.l + '</button>';
        }).join('') +
      '</div>' +

      '<section class="stack-md" aria-label="Scope change candidates">' + cardsHtml + '</section>' +

      '<div class="drift-disclaimer">' +
        '<span class="row-gap-sm">' + icon('info', 'icon--sm') + '<span>You decide. BriefReady never approves changes.</span></span>' +
        '<a href="#/radar" class="t-label-md text-primary">Scan another message →</a>' +
      '</div>';

    return renderAppShell('radar', null, body);
  }

  /* ---------- Screen 16: Public Shared View (Read-Only Snapshot) ---------- */

  function openBackupUnlock() {
    var host = document.getElementById('modal-host');
    if (!host) return;
    captureFocusOrigin();
    state.activeModal = { type: 'backup' };
    host.innerHTML = '<div class="modal-positioner"><div class="modal-card modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="backup-title">' +
      '<h2 id="backup-title" class="t-headline-sm">Restore encrypted backup</h2>' +
      '<p class="t-body-md text-muted">Enter the passphrase for this backup file. Restoring replaces the projects on this device.</p>' +
      '<div class="row-gap-sm" style="margin-top:12px;">' +
        '<input type="password" id="backup-pass-input" class="field-input" placeholder="backup passphrase" autocomplete="off" style="flex:1;min-width:200px;" />' +
        '<button type="button" class="btn btn--primary" data-action="restore-backup">Restore</button>' +
      '</div>' +
      '<p class="t-body-sm text-muted" id="backup-error" style="margin-top:8px;"></p>' +
    '</div></div>';
    host.hidden = false;
    focusInsideDialog(host, host.querySelector('#backup-pass-input'));
  }

  function openVaultUnlock() {
    var host = document.getElementById('modal-host');
    if (!host) return;
    captureFocusOrigin();
    state.activeModal = { type: 'vault' };
    host.innerHTML = '<div class="modal-positioner"><div class="modal-card modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="vault-title">' +
      '<h2 id="vault-title" class="t-headline-sm">Your data is encrypted</h2>' +
      '<p class="t-body-md text-muted">Enter your passphrase to unlock BriefReady. It is never stored.</p>' +
      '<div class="row-gap-sm" style="margin-top:12px;">' +
        '<input type="password" id="vault-pass-input" class="field-input" placeholder="passphrase" autocomplete="off" style="flex:1;min-width:200px;" />' +
        '<button type="button" class="btn btn--primary" data-action="unlock-vault">Unlock</button>' +
      '</div>' +
      '<p class="t-body-sm text-muted" id="vault-error" style="margin-top:8px;"></p>' +
    '</div></div>';
    host.hidden = false;
    focusInsideDialog(host, host.querySelector('#vault-pass-input'));
  }

  function renderUnlockView(message) {
    return '' +
      '<header class="shared-topbar"><div class="shared-topbar-inner">' +
        '<div class="shared-topbar-left">' +
          '<a href="#/new" class="wordmark" style="padding-left:0;">BriefReady</a>' +
          '<span class="chip chip--neutral">' + icon('lock', 'icon--xs') + '<span>Encrypted link</span></span>' +
        '</div>' +
      '</div></header>' +
      '<main id="main-content" class="shared-main" tabindex="-1">' +
        '<section class="card unlock-card" style="max-width:520px;margin:60px auto;padding:28px 30px;">' +
          '<h1 class="t-headline-lg" style="margin-bottom:8px;">Passphrase required</h1>' +
          '<p class="t-body-md text-muted" style="margin-bottom:18px;">' + esc(message) + ' The passphrase stays with the link — it was never sent to any server.</p>' +
          '<form id="unlock-form" class="stack-sm">' +
            '<input type="text" id="unlock-passphrase-input" class="field-input" placeholder="Enter passphrase" autocomplete="off" />' +
            '<button type="button" class="btn btn--primary" data-action="unlock-share">Open brief</button>' +
          '</form>' +
          '<p class="t-label-sm text-muted" style="margin-top:14px;">Wrong passphrase? Ask the sender to re-share — or request a plain (unencrypted) link.</p>' +
        '</section>' +
      '</main>';
  }

  function renderSharedView(payload, shareUrl, errorMsg, isEncrypted) {
    // Expired-link gate: an expired share link never reveals the brief.
    if (payload && typeof payload.expiresAt === 'number' && payload.expiresAt > 0 && Date.now() > payload.expiresAt) {
      return '' +
        '<header class="shared-topbar"><div class="shared-topbar-inner"><div class="shared-topbar-left">' +
          '<a href="#/new" class="wordmark" style="padding-left:0;">BriefReady</a>' +
          '<span class="chip chip--unclear">' + icon('schedule', 'icon--xs') + '<span>Link expired</span></span>' +
        '</div></div></header>' +
        '<main id="main-content" class="shared-main" tabindex="-1">' +
          '<section class="card" style="max-width:520px;margin:60px auto;padding:32px;text-align:center;">' +
            '<h1 class="t-headline-lg" style="margin-bottom:10px;">This link has expired</h1>' +
            '<p class="t-body-md text-muted">The sender set an expiry date and this share link is no longer viewable. Ask them for a fresh link.</p>' +
            '<a class="btn btn--primary" style="margin-top:16px;" href="#/new">Go to BriefReady</a>' +
          '</section>' +
        '</main>';
    }
    if (errorMsg || !payload) {
      return '' +
        '<header class="shared-topbar">' +
          '<div class="shared-topbar-inner">' +
            '<a href="#/new" class="wordmark" style="padding-left:0;">BriefReady</a>' +
            '<a href="#/new" class="btn btn--primary btn--sm">Go to New request</a>' +
          '</div>' +
        '</header>' +
        '<main id="main-content" class="shared-main" tabindex="-1">' +
          '<div class="card" style="padding:48px 36px;max-width:640px;margin:24px auto;">' +
            '<div class="notfound-num" style="margin-bottom:16px;">Link issue</div>' +
            '<p class="t-body-lg text-muted" style="margin-bottom:24px;">' + esc(errorMsg || 'This shared brief link could not be decoded. It may be incomplete or corrupted.') + '</p>' +
            '<a href="#/new" class="btn btn--primary">Go to New request</a>' +
          '</div>' +
        '</main>';
    }

    /* Re-run Analyzer merge when full client state (request + replies + edits + exclusions) is present */
    var view = (Share && typeof Share.hydratePayload === 'function')
      ? Share.hydratePayload(payload, Analyzer)
      : payload;

    var chk = view.checklist || [];
    var chkConfirmed = chk.filter(function (c) { return c.confirmed; }).length;
    var openLabels = chk.filter(function (c) { return !c.confirmed; }).map(function (c) { return c.label.toLowerCase(); });
    var isAgreed = view.stamp === 'AGREED';
    var hasMergedReplies = Boolean(view.mergedReplies && view.replyCount > 0);
    var scoreUpgraded = hasMergedReplies && typeof view.baseScore === 'number' && view.score > view.baseScore;
    var exclusions = Array.isArray(view.exclusions) ? view.exclusions : [];

    var delivHtml = view.deliverables.length === 0
      ? '<p class="t-body-md text-muted">To be confirmed.</p>'
      : view.deliverables.map(function (d) {
        return '<div class="a4-deliverable-item">' +
          icon('check_circle', 'icon--sm', 'text-confirmed') +
          '<div>' +
            '<div class="t-body-lg">' + esc(d.title) + '</div>' +
            (d.quote ? '<p class="a4-deliverable-quote">“' + esc(d.quote) + '”</p>' : '') +
          '</div>' +
        '</div>';
      }).join('');

    var sharedExcludedHtml = exclusions.length === 0
      ? ''
      : '<section class="a4-section" id="shared-not-included">' +
          '<h2 class="a4-section-label">Explicitly NOT included</h2>' +
          '<div class="stack-sm" style="width:100%;">' +
            exclusions.map(function (ex) {
              var lPill = ex.line ? ' <span class="citation-pill">Line ' + ex.line + '</span>' : '';
              return '<div class="a4-excluded-item">' +
                icon('cancel', 'icon--sm', 'text-missing') +
                '<div style="min-width:0;flex:1;">' +
                  '<div class="a4-excluded-head">' +
                    '<span class="t-body-lg">' + esc(ex.label) + '</span>' +
                    '<span class="chip chip--missing chip--xs">Not included</span>' +
                  '</div>' +
                  (ex.quote ? '<p class="a4-deliverable-quote">“' + esc(ex.quote) + '”' + lPill + '</p>' : '') +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>';

    var tbcSummary = openLabels.length === 0
      ? 'All key checklist sections are confirmed and ready for kickoff.'
      : (openLabels.length === 1
        ? ('Only ' + esc(openLabels[0]) + ' remains to be confirmed before kickoff.')
        : (openLabels.length + ' items still remain to be confirmed before kickoff.'));

    return '' +
      '<header class="shared-topbar">' +
        '<div class="shared-topbar-inner">' +
          '<div class="shared-topbar-left">' +
            '<a href="#/new" class="wordmark" style="padding-left:0;">BriefReady</a>' +
            '<span class="chip chip--neutral">' + icon('visibility', 'icon--xs') + '<span>Read-only</span></span>' +
            '<span class="chip chip--neutral">' + icon('link', 'icon--xs') + '<span>Stored in URL, no database</span></span>' +
            '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>Ready ' + view.score + '/9' + (scoreUpgraded ? (' (was ' + view.baseScore + '/9)') : '') + '</span></span>' +
            (hasMergedReplies
              ? '<span class="chip chip--merged">' + icon('verified', 'icon--xs') + '<span>incl. client answers (merged)</span></span>'
              : '') +
          '</div>' +
          '<div class="row-gap-sm">' +
            '<button type="button" class="btn btn--secondary btn--sm" data-action="copy-shared-url">' + icon('content_copy', 'icon--sm') + '<span>Copy share link</span></button>' +
            '<button type="button" class="btn btn--primary btn--sm" data-action="print-shared">' + icon('print', 'icon--sm') + '<span>Print / Save PDF</span></button>' +
            (view.id && getProject(view.id)
              ? '<a href="#/project/' + encodeURIComponent(view.id) + '/brief" class="btn btn--ghost btn--sm">Edit</a>'
              : '<a href="#/new" class="btn btn--ghost btn--sm">Open app</a>') +
          '</div>' +
        '</div>' +
      '</header>' +
      '<div class="shared-notice">' +
        '<div class="shared-notice-inner">' +
          icon('info', 'icon--sm') +
          '<span>Shared links carry the full brief state directly in the URL — no server database is used.' + (hasMergedReplies ? (' Re-merged with ' + view.replyCount + ' client ' + (view.replyCount === 1 ? 'reply' : 'replies') + ' locally in your browser.') : '') + '</span>' +
        '</div>' +
      '</div>' +
      '<main id="main-content" class="shared-main" tabindex="-1">' +
        '<div class="grid-8-4">' +
          '<article class="paper-card a4-document">' +
            '<div class="paper-fold" aria-hidden="true"></div>' +
            '<div class="rubber-stamp' + (isAgreed ? ' rubber-stamp--agreed' : '') + '">' + esc(view.stamp) + '</div>' +
            '<div class="a4-doc-inner">' +
              '<div>' +
                '<div class="t-label-sm text-muted" style="margin-bottom:6px;">Shared client brief' + (hasMergedReplies ? ' · Merged with client answers' : '') + '</div>' +
                '<h1 class="t-headline-lg" style="padding-right:84px;">Project brief: ' + esc(view.title) + '</h1>' +
              '</div>' +
              '<hr class="a4-doc-rule" />' +
              (view.overview
                ? '<section class="a4-section">' +
                    '<h2 class="a4-section-label">Overview</h2>' +
                    '<p class="t-body-lg">' + esc(view.overview) + (view.overviewEdited ? ' <span class="user-edited-tag">User-edited</span>' : '') + '</p>' +
                  '</section>'
                : '') +
              '<section class="a4-section">' +
                '<h2 class="a4-section-label">Confirmed deliverables</h2>' +
                '<div class="stack-sm" style="width:100%;">' + delivHtml + '</div>' +
              '</section>' +

              '<div class="shared-meta-grid">' +
                '<div>' +
                  '<div class="a4-section-label" style="margin-bottom:4px;">Target launch</div>' +
                  '<div class="t-body-lg">' + esc(view.timeline.value) + (view.timeline.status === 'edited' ? ' <span class="user-edited-tag">User-edited</span>' : '') + '</div>' +
                '</div>' +
                '<div>' +
                  '<div class="a4-section-label" style="margin-bottom:4px;">Budget range</div>' +
                  '<div class="t-body-lg">' + esc(view.budget.value) + (view.budget.status === 'edited' ? ' <span class="user-edited-tag">User-edited</span>' : '') + '</div>' +
                '</div>' +
              '</div>' +

              '<div class="shared-tbc-row">' +
                '<div>' +
                  '<div class="a4-section-label" style="margin-bottom:4px;">Target audience &amp; visual direction</div>' +
                  '<p class="t-body-md text-muted">' + esc(view.audience.value) + (view.audience.status === 'edited' ? ' <span class="user-edited-tag">User-edited</span>' : '') + ' · ' + esc(view.style.value) + (view.style.status === 'edited' ? ' <span class="user-edited-tag">User-edited</span>' : '') + '</p>' +
                '</div>' +
                (view.audience.status === 'confirmed' || view.audience.status === 'edited'
                  ? '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>' + (view.audience.status === 'edited' ? 'Edited' : 'Confirmed') + '</span></span>'
                  : '<span class="chip chip--missing">' + icon('cancel', 'icon--xs') + '<span>TBC</span></span>') +
              '</div>' +

              '<div class="shared-tbc-row">' +
                '<div>' +
                  '<div class="a4-section-label" style="margin-bottom:4px;">Hosting &amp; domain</div>' +
                  '<p class="t-body-md text-muted">' + esc(view.hosting.status === 'confirmed' || view.hosting.status === 'edited' ? view.hosting.value : 'Awaiting confirmation on existing registrar and hosting preferences.') + (view.hosting.status === 'edited' ? ' <span class="user-edited-tag">User-edited</span>' : '') + '</p>' +
                '</div>' +
                (view.hosting.status === 'confirmed' || view.hosting.status === 'edited'
                  ? '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>' + (view.hosting.status === 'edited' ? 'Edited' : 'Confirmed') + '</span></span>'
                  : '<span class="chip chip--missing">' + icon('cancel', 'icon--xs') + '<span>TBC</span></span>') +
              '</div>' +

              (view.approval && (view.approval.status === 'confirmed' || view.approval.status === 'edited')
                ? '<div class="shared-tbc-row">' +
                    '<div>' +
                      '<div class="a4-section-label" style="margin-bottom:4px;">Final sign-off owner</div>' +
                      '<p class="t-body-md text-muted">' + esc(view.approval.value) + (view.approval.status === 'edited' ? ' <span class="user-edited-tag">User-edited</span>' : '') + '</p>' +
                    '</div>' +
                    '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>' + (view.approval.status === 'edited' ? 'Edited' : 'Confirmed') + '</span></span>' +
                  '</div>'
                : '') +

              sharedExcludedHtml +

              '<div class="a4-doc-footer">' +
                '<span>Prepared with BriefReady · ' + esc(view.date) + ' · Page 1 of 1</span>' +
                '<span>' + (hasMergedReplies ? ('Read-only · Pass ' + (view.replyCount + 1) + ' merged') : 'Read-only snapshot') + '</span>' +
              '</div>' +
            '</div>' +
          '</article>' +

          '<aside class="card shared-checklist-card">' +
            '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">' +
              '<h2 class="t-label-lg">Checklist</h2>' +
              '<span class="t-label-sm text-muted">' + chkConfirmed + '/' + chk.length + ' confirmed</span>' +
            '</div>' +
            '<div class="shared-checklist-ratio">' +
              '<span class="shared-checklist-big">' + chkConfirmed + '/' + chk.length + '</span>' +
              '<span class="t-body-sm text-muted">sections ready for sign-off</span>' +
            '</div>' +
            '<p class="t-body-sm text-muted">' + tbcSummary + '</p>' +
            '<ul class="shared-checklist-rows">' +
              chk.map(function (c) {
                return '<li>' +
                  '<span>' + esc(c.label) + '</span>' +
                  icon(c.confirmed ? 'check_circle' : 'cancel', 'icon--sm', c.confirmed ? 'text-confirmed' : 'text-missing') +
                '</li>';
              }).join('') +
            '</ul>' +
          '</aside>' +
        '</div>' +
      '</main>';
  }

  /* ---------- Screen 17: Settings ---------- */

  function renderSettings() {
    var sec = state.settingsSection;
    var subnav = [
      { id: 'reading-motion', label: 'Reading & motion' },
      { id: 'privacy', label: 'Privacy' },
      { id: 'install', label: 'Install' },
      { id: 'about', label: 'About' }
    ];

    var body = '' +
      '<header class="page-header">' +
        '<h1 class="t-headline-lg">Settings</h1>' +
      '</header>' +

      '<div class="grid-3-9">' +
        '<nav class="settings-subnav" aria-label="Settings sections">' +
          subnav.map(function (s) {
            return '<button type="button" class="settings-subnav-link' + (sec === s.id ? ' is-active' : '') + '" data-action="settings-nav" data-section="' + s.id + '">' + esc(s.label) + '</button>';
          }).join('') +
        '</nav>' +

        '<div class="settings-stack">' +
          '<section class="card settings-card" id="reading-motion">' +
            '<h2 class="t-headline-sm" style="margin-bottom:10px;">Reading &amp; motion</h2>' +
            '<div class="settings-row">' +
              '<div>' +
                '<div class="t-label-lg">Appearance</div>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">Light editorial parchment (default) or warm Espresso dark theme.</p>' +
              '</div>' +
              '<div class="theme-segmented" role="radiogroup" aria-label="Theme appearance">' +
                ['light', 'system', 'dark'].map(function (tm) {
                  var activeT = (state.settings.theme || 'light') === tm;
                  var lbl = tm.charAt(0).toUpperCase() + tm.slice(1);
                  return '<button type="button" role="radio" aria-checked="' + (activeT ? 'true' : 'false') + '" class="theme-seg-btn' + (activeT ? ' is-active' : '') + '" data-action="set-theme" data-theme="' + tm + '">' + lbl + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="settings-row">' +
              '<div>' +
                '<div class="t-label-lg">Ambient background</div>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">Sunlit stationery shadows behind solid cards (auto-pauses with Reduce motion).</p>' +
              '</div>' +
              '<div class="theme-segmented" style="flex-shrink:0;" role="radiogroup" aria-label="Ambient background video">' +
                [
                  { id: 'everywhere', label: 'Everywhere' },
                  { id: 'signin', label: 'Sign-in' },
                  { id: 'off', label: 'Off' }
                ].map(function (opt) {
                  var activeV = (state.settings.ambientVideo || 'everywhere') === opt.id;
                  return '<button type="button" role="radio" aria-checked="' + (activeV ? 'true' : 'false') + '" class="theme-seg-btn' + (activeV ? ' is-active' : '') + '" data-action="set-ambient-video" data-bg-mode="' + opt.id + '">' + opt.label + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="settings-row">' +
              '<div>' +
                '<div class="t-label-lg">Reduce motion</div>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">Minimize transitions and page movement across BriefReady.</p>' +
              '</div>' +
              '<button type="button" class="toggle-switch" role="switch" aria-checked="' + (state.settings.reduceMotion ? 'true' : 'false') + '" aria-label="Reduce motion" data-action="toggle-reduce-motion">' +
                '<span class="toggle-knob"></span>' +
              '</button>' +
            '</div>' +
            '<div class="settings-row" style="display:block;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
                '<div>' +
                  '<div class="t-label-lg">Text size</div>' +
                  '<p class="t-body-sm text-muted" style="margin-top:2px;">Adjust the reading size for client quotes and briefs.</p>' +
                '</div>' +
                '<span id="settings-size-badge" class="chip chip--neutral" style="color:var(--terracotta);">' + state.settings.textSize + 'px</span>' +
              '</div>' +
              '<div class="slider-row">' +
                '<span class="t-label-sm text-muted">14px</span>' +
                '<input type="range" id="settings-size-slider" class="stationery-slider" min="14" max="22" step="1" value="' + state.settings.textSize + '" aria-label="Quote reading text size" />' +
                '<span class="t-label-sm text-muted">22px</span>' +
              '</div>' +
              '<div class="preview-box">' +
                '<div class="t-label-sm text-muted" style="margin-bottom:4px;">Live preview</div>' +
                '<p id="settings-size-preview" class="font-quote" style="font-size:' + state.settings.textSize + 'px;line-height:1.55;">“We need a modern website for our bakery.”</p>' +
              '</div>' +
            '</div>' +
          '</section>' +

          '<section class="card settings-card" id="privacy">' +
            '<h2 class="t-headline-sm" style="margin-bottom:10px;">Privacy</h2>' +
            (function () {
              var rec = Storage.getRecoveryInfo();
              if (!rec) return '';
              return '<div class="inline-alert inline-alert--warning" role="alert" style="margin-bottom:14px;">' +
                '<span class="row-gap-sm">' + icon('warning', 'icon--sm') +
                '<span>' + (rec.reason === 'future-version'
                  ? 'Newer data schema (v' + esc(rec.version) + ') detected. Automatic overwrite is paused to protect your data.'
                  : 'Some stored records could not be parsed (' + rec.rawEntries.length + '). Raw JSON was preserved for manual recovery.') +
                '</span></span>' +
              '</div>';
            })() +
            '<div class="settings-row" style="display:block;">' +
              '<p class="t-body-md">Your requests are analysed and stored on this device. Optional AI wording suggestions (off by default) may send a small project excerpt to an external AI provider — only after you allow it.</p>' +
              '<p class="t-body-md text-muted" style="margin-top:4px;">Share links encode the edited brief directly in the URL fragment — optionally encrypted with an AES-256-GCM passphrase whose key never leaves the link. Anyone holding the full link (and passphrase, if set) can read it; links cannot be revoked remotely, but an expiry (24h / 7d / 30d) retires a link automatically.</p>' +
              '<p class="t-body-sm text-muted" style="margin-top:6px;">Core analysis, saving and self-hosted editorial fonts make <strong>no third-party requests</strong>. The only optional outbound path is the consent-gated AI suggestion proxy; with it off, the app makes zero external requests.</p>' +
              '<p class="t-body-sm text-muted" style="margin-top:8px;">Storage status: <strong>' + (Storage.isAvailable() ? 'Active (v' + Storage.SCHEMA_VERSION + ' per-project localStorage · ' + state.projects.length + ' saved)' : 'Memory only (localStorage unavailable)') + '</strong></p>' +
            '</div>' +
            '<div class="settings-row" style="display:block;">' +
              '<div class="t-label-lg">AI suggestions (optional) — your choice</div>' +
              '<p class="t-body-sm text-muted" style="margin-top:2px;">Current status: <strong>' +
                (NS.AI.getConsent() === 'granted' ? 'Enabled' : (NS.AI.getConsent() === 'declined' ? 'Disabled (offline-only)' : 'Not decided')) +
              '</strong>. When enabled, a small excerpt (project title, requirement values, questions, deliverables — <strong>never</strong> the full client message or replies) is sent to an external AI provider via <code>/api/suggest</code> to polish wording. Deterministic suggestions work without it. Revoking stops all future AI requests immediately.</p>' +
              '<div class="row-gap-sm" style="margin-top:8px;">' +
                '<button type="button" class="btn btn--primary btn--sm" data-action="ai-consent-allow"' + (NS.AI.getConsent() === 'granted' ? ' disabled' : '') + '>Allow AI suggestions</button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-action="ai-consent-revoke"' + (NS.AI.getConsent() !== 'granted' ? ' disabled' : '') + '>Revoke (offline-only)</button>' +
              '</div>' +
            '</div>' +
            '<div class="settings-row" style="display:block;">' +
              '<div class="t-label-lg">Local data encryption</div>' +
              '<p class="t-body-sm text-muted" style="margin-top:2px;">Status: <strong>' +
                (Storage.isEncrypted() ? 'Encrypted at rest (AES-256-GCM)' : 'Not encrypted (plain localStorage)') +
              '</strong>. When on, projects are stored only as a sealed blob — no plaintext on disk. Your passphrase is never stored.</p>' +
              '<div class="row-gap-sm" style="margin-top:8px;">' +
                '<input type="password" id="enc-pass-input" class="field-input" placeholder="passphrase (min 6 chars)" style="min-width:220px;" autocomplete="new-password" />' +
                (Storage.isEncrypted()
                  ? '<button type="button" class="btn btn--secondary btn--sm" data-action="disable-encryption">Turn off encryption</button>'
                  : '<button type="button" class="btn btn--primary btn--sm" data-action="enable-encryption">Encrypt my data</button>') +
              '</div>' +
            '</div>' +
            '<div class="settings-row" style="display:block;">' +
              '<div class="t-label-lg">Encrypted backup</div>' +
              '<p class="t-body-sm text-muted" style="margin-top:2px;">Download all projects as a passphrase-protected file — a real backup that survives clearing browser data.</p>' +
              '<div class="row-gap-sm" style="margin-top:8px;">' +
                '<button type="button" class="btn btn--secondary btn--sm" data-action="export-encrypted-backup">' + icon('download', 'icon--sm') + '<span>Download backup</span></button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-action="import-encrypted-backup">' + icon('upload_file', 'icon--sm') + '<span>Restore backup</span></button>' +
                '<input type="file" id="enc-backup-file" accept=".json,application/json" class="sr-only" tabindex="-1" aria-label="Encrypted backup file" />' +
              '</div>' +
            '</div>' +
            '<div class="settings-row">' +
              '<div>' +
                '<div class="t-label-lg">Export local backup</div>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">Download all saved projects (and any raw recovery entries) as a local JSON file.</p>' +
              '</div>' +
              '<button type="button" class="btn btn--secondary btn--sm" data-action="export-backup-json">' + icon('download', 'icon--sm') + '<span>Backup .json</span></button>' +
            '</div>' +
            '<div class="settings-row">' +
              '<div>' +
                '<div class="t-label-lg">Restore sample data</div>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">Reset the 5 built-in demo requests (Bakery website, Logo refresh, etc.).</p>' +
              '</div>' +
              '<button type="button" class="btn btn--secondary btn--sm" data-action="restore-seeds">' + icon('refresh', 'icon--sm') + '<span>Restore demos</span></button>' +
            '</div>' +
            '<div class="settings-row">' +
              '<div>' +
                '<div class="t-label-lg">Clear saved data</div>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">Remove all local requests and draft briefs from this browser.</p>' +
              '</div>' +
              '<button type="button" class="btn btn--danger-outline btn--sm" data-action="open-clear-confirm">Clear all history</button>' +
            '</div>' +
          '</section>' +

          '<section class="card settings-card" id="install">' +
            '<h2 class="t-headline-sm" style="margin-bottom:10px;">Install &amp; offline</h2>' +
            '<div class="settings-row">' +
              '<div>' +
                '<p class="t-body-md">Add BriefReady to your home screen or dock</p>' +
                '<p class="t-body-sm text-muted" style="margin-top:2px;">Offline app-shell cache: <strong>' +
                  (state.swStatus === 'active' ? 'Ready (cached for offline reload)'
                    : (state.swStatus === 'installing' ? 'Caching app shell…'
                      : (state.swStatus === 'file-protocol' ? 'Open over HTTPS or localhost to enable offline PWA cache'
                        : 'Requires a previous successful online visit on a supported browser'))) +
                '</strong></p>' +
              '</div>' +
              '<button type="button" class="btn btn--secondary btn--sm" data-action="trigger-install">' + icon('install_desktop', 'icon--sm') + '<span>Install</span></button>' +
            '</div>' +
          '</section>' +

          '<section class="card settings-card" id="about">' +
            '<h2 class="t-headline-sm" style="margin-bottom:10px;">About</h2>' +
            '<div class="settings-row">' +
              '<button type="button" class="t-label-lg text-primary" style="display:inline-flex;align-items:center;gap:6px;" data-action="open-how-it-decides">' +
                '<span>How BriefReady decides</span>' + icon('arrow_outward', 'icon--sm') +
              '</button>' +
              '<span class="t-body-sm text-muted">Version 1.3.1 · Engine ' + esc(Analyzer.ENGINE_VERSION) + '</span>' +
            '</div>' +
            '<div class="settings-row">' +
              '<a href="#/welcome" class="t-label-lg" style="display:inline-flex;align-items:center;gap:6px;">Replay 3-step welcome tour →</a>' +
            '</div>' +
            '<div class="settings-row">' +
              '<a href="#/states" class="t-label-lg" style="display:inline-flex;align-items:center;gap:6px;">View all 6 system states →</a>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</div>';

    return renderAppShell('settings', null, body);
  }

  /* ---------- Screen 18: System States Showcase ---------- */

  function renderSystemStates() {
    var body = '' +
      '<header class="page-header" style="align-items:center;">' +
        '<div class="page-header-row">' +
          '<a href="#/settings" class="btn-icon" aria-label="Back to settings">' + icon('arrow_back', 'icon--sm') + '</a>' +
          '<h1 class="t-headline-lg">System states</h1>' +
        '</div>' +
      '</header>' +

      '<div class="states-grid">' +
        '<section class="card state-card span-7">' +
          '<div class="t-label-md text-muted">1. Input too long</div>' +
          '<div class="inline-alert inline-alert--error" style="margin-top:0;">' +
            '<span class="row-gap-sm">' + icon('error', 'icon--sm') + '<span>Limit reached. Trim the message or split it into two requests.</span></span>' +
            '<span class="inline-alert-badge">50,000 / 50,000</span>' +
          '</div>' +
        '</section>' +

        '<section class="card state-card span-5">' +
          '<div class="t-label-md text-muted">2. Nothing to analyse</div>' +
          '<div class="paper-surface" style="border:1px solid var(--outline-rule);border-radius:14px;padding:18px;display:flex;flex-direction:column;align-items:flex-start;gap:12px;">' +
            '<span class="t-body-md text-muted">Paste a message to start.</span>' +
            '<button type="button" class="btn btn--secondary btn--sm" disabled style="background:var(--surface-highest);">Analyse request</button>' +
          '</div>' +
        '</section>' +

        '<section class="card state-card span-6">' +
          '<div class="t-label-md text-muted">3. Could not analyse</div>' +
          '<p class="t-body-md text-muted">That text could not be read. Remove special formatting and analyse again.</p>' +
          '<div><button type="button" class="btn btn--secondary btn--sm" data-action="demo-retry-toast">Try again</button></div>' +
        '</section>' +

        '<section class="card state-card span-6">' +
          '<div class="row-gap-sm" style="justify-content:space-between;">' +
            '<span class="t-label-md text-muted">4. Offline</span>' +
            '<button type="button" class="t-label-sm text-primary" data-action="toggle-offline-sim">' + (state.offlineSimulated ? 'Hide top banner' : 'Preview live banner') + '</button>' +
          '</div>' +
          '<div class="inline-alert" style="margin-top:0;background:#FAE3DA;border:1px solid rgba(136,41,7,0.18);color:var(--ink);">' +
            '<span class="row-gap-sm">' + icon('wifi_off', 'icon--sm') + '<span>You\'re offline. Analysis still works on this device.</span></span>' +
          '</div>' +
        '</section>' +

        '<section class="card state-card span-4">' +
          '<div class="t-label-md text-muted">5. Copy blocked</div>' +
          '<div style="display:flex;align-items:flex-start;gap:10px;">' +
            icon('content_copy', 'icon--sm', 'text-muted') +
            '<p class="t-body-sm text-muted">Copy was blocked. Press and hold the text, then choose Copy.</p>' +
          '</div>' +
          '<div><button type="button" class="btn btn--ghost btn--xs text-primary" data-action="demo-copy-blocked">Preview fallback dialog →</button></div>' +
        '</section>' +

        '<section class="card state-card span-8">' +
          '<div class="t-label-md text-muted">6. Toasts (click any pill to trigger live)</div>' +
          '<div class="row-gap-sm">' +
            '<button type="button" class="btn btn--secondary btn--sm" data-action="demo-toast" data-toast="copied">' + icon('check_circle', 'icon--xs', 'text-confirmed') + '<span>Copied link</span></button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-action="demo-toast" data-toast="created">' + icon('link', 'icon--xs') + '<span>Link created</span></button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-action="demo-toast" data-toast="deleted">' + icon('delete', 'icon--xs') + '<span>Request deleted · <strong style="color:var(--terracotta);text-decoration:underline;">Undo</strong></span></button>' +
          '</div>' +
        '</section>' +

        '<section class="card state-card span-12" style="padding:36px 32px;">' +
          '<div class="t-label-md text-muted">7. Page not found</div>' +
          '<div class="notfound-num">404</div>' +
          '<p class="t-body-md text-muted">This brief isn\'t here. It may live on another device.</p>' +
          '<div style="margin-top:6px;"><a href="#/new" class="btn btn--primary">Go to New request</a></div>' +
        '</section>' +
      '</div>';

    return renderAppShell('settings', null, body);
  }

  function renderNotFound() {
    var body = '' +
      '<section class="card" style="padding:56px 40px;max-width:680px;margin:24px auto;">' +
        '<div class="t-label-md text-muted" style="margin-bottom:10px;">Page not found</div>' +
        '<div class="notfound-num" style="margin-bottom:14px;">404</div>' +
        '<p class="t-body-lg text-muted" style="margin-bottom:28px;">This brief isn\'t here. It may have been cleared or live on another device.</p>' +
        '<div class="row-gap-sm">' +
          '<a href="#/new" class="btn btn--primary btn--lg">Go to New request</a>' +
          '<a href="#/history" class="btn btn--secondary btn--lg">Open History</a>' +
        '</div>' +
      '</section>';
    return renderAppShell(null, null, body);
  }

  /* ---------- Screen 8: Slide-Over Brief Readiness Drawer ---------- */

  function openReadinessDrawer(project) {
    captureFocusOrigin();
    var snap = getSnapshot(project);
    state.activeDrawer = { type: 'readiness', projectId: project.id };
    var host = document.getElementById('drawer-host');

    var r = 78;
    var circ = 2 * Math.PI * r;
    var dashOffset = circ * (1 - snap.score / 9);

    var rowsHtml = snap.dimensionResults.map(function (dr) {
      var ic = dr.status === 'confirmed' ? 'check_circle' : (dr.status === 'unclear' ? 'warning' : 'cancel');
      var cls = dr.status === 'confirmed' ? 'text-confirmed' : (dr.status === 'unclear' ? 'text-unclear' : 'text-missing');
      var sub = '';
      if (dr.status === 'confirmed') {
        sub = '<span class="t-body-sm text-confirmed">Confirmed' + (dr.primaryQuote ? ' · <span class="font-quote" style="font-style:italic;color:var(--ink-muted);">“' + esc(dr.primaryQuote.slice(0, 34)) + (dr.primaryQuote.length > 34 ? '…' : '') + '”</span>' : '') + '</span>';
      } else if (dr.status === 'unclear') {
        var qs = dr.unclearQuotes.slice(0, 2).map(function (q) { return '<span class="font-quote" style="font-style:italic;color:var(--ink);">“' + esc(q) + '”</span>'; }).join(', ');
        sub = '<span class="t-body-sm text-unclear">' + (dr.hasConflict ? 'Conflict: ' : 'Unclear: ') + qs + '</span>';
      } else {
        sub = '<span class="t-body-sm text-missing">Missing</span>';
      }
      return '<li>' +
        '<button type="button" class="essential-row" data-action="drawer-jump-dim" data-project-id="' + esc(project.id) + '" data-dim="' + esc(dr.key) + '">' +
          '<span class="essential-row-left">' +
            icon(ic, 'icon--sm', cls) +
            '<span><span class="t-label-lg" style="display:block;">' + esc(dr.label) + '</span>' + sub + '</span>' +
          '</span>' +
          icon('chevron_right', 'icon--sm', 'text-muted') +
        '</button>' +
      '</li>';
    }).join('');

    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-drawer"></div>' +
      '<aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">' +
        '<div class="drawer-header">' +
          '<h2 class="t-headline-sm" id="drawer-title">Brief readiness</h2>' +
          '<button type="button" class="btn-icon btn-icon--plain" data-action="close-drawer" aria-label="Close panel">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="drawer-body">' +
          '<div class="dial-wrap">' +
            '<div class="neumorphic-dial">' +
              '<svg class="neumorphic-dial-ring" viewBox="0 0 164 164" aria-hidden="true">' +
                '<circle cx="82" cy="82" r="' + r + '" fill="none" stroke="rgba(139,113,106,0.16)" stroke-width="3.5"></circle>' +
                '<circle class="neumorphic-dial-arc" cx="82" cy="82" r="' + r + '" fill="none" stroke="' + (snap.score >= 7 ? 'var(--confirmed-ink)' : 'var(--terracotta)') + '" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + dashOffset.toFixed(2) + '" style="--ring-circ:' + circ.toFixed(2) + ';--ring-target:' + dashOffset.toFixed(2) + ';"></circle>' +
              '</svg>' +
              '<span class="dial-number">' + snap.readinessPct + '%</span>' +
              '<span class="t-label-lg text-muted" style="margin-top:4px;">Ready</span>' +
            '</div>' +
            '<p class="t-body-md text-muted">' + snap.score + '/9 essentials confirmed</p>' +
            '<div class="dial-legend-pill">' +
              '<span style="display:inline-flex;align-items:center;gap:5px;"><span class="legend-dot" style="background:#1B5E3F;"></span>' + snap.counts.dimsConfirmed + ' Confirmed</span>' +
              '<span style="opacity:0.4;">·</span>' +
              '<span style="display:inline-flex;align-items:center;gap:5px;"><span class="legend-dot" style="background:#6B4E1B;"></span>' + snap.counts.dimsUnclear + ' Unclear</span>' +
              '<span style="opacity:0.4;">·</span>' +
              '<span style="display:inline-flex;align-items:center;gap:5px;"><span class="legend-dot" style="background:#8F3A36;"></span>' + snap.counts.dimsMissing + ' Missing</span>' +
            '</div>' +
          '</div>' +
          '<ul class="essentials-list">' + rowsHtml + '</ul>' +
          '<p class="gauge-disclaimer">Checklist indicator: each of the 9 essentials counts as 1 when at least one verified client quote confirms it with no unresolved conflict. This is not total scope completeness — item-level gaps may remain. Manual draft edits never change this score.</p>' +
        '</div>' +
        '<div class="drawer-footer">' +
          '<button type="button" class="btn btn--primary btn--lg btn--full" data-action="drawer-to-questions" data-project-id="' + esc(project.id) + '">Turn gaps into questions</button>' +
        '</div>' +
      '</aside>';

    host.hidden = false;
    var dialNumEl = host.querySelector('.dial-number');
    if (dialNumEl) animateNumber(dialNumEl, 0, snap.readinessPct, '%', 620);
    var closeBtn = host.querySelector('[data-action="close-drawer"].btn-icon');
    focusInsideDialog(host, closeBtn);
  }

  function closeDrawer() {
    if (!state.activeDrawer) return;
    state.activeDrawer = null;
    var host = document.getElementById('drawer-host');
    host.hidden = true;
    host.innerHTML = '';
    if (!state.activeModal) restoreFocusOrigin();
  }

  /* ---------- Modals (Export, Clear Confirm, How It Decides, Copy Fallback, Install, Baseline, Merge Preview, Snapshot History) ---------- */

  function openExportModal(project) {
    captureFocusOrigin();
    var snap = getSnapshot(project);
    state.activeModal = { type: 'export', projectId: project.id };
    state.exportShareError = null;
    if (state.exportShareProjectId !== project.id) {
      state.exportShareProjectId = project.id;
      state.exportShareUrl = '';
      state.exportShareChecked = false;
    }
    var delivPreview = snap.confirmedFindings.slice(0, 3).map(function (f) { return f.label.toLowerCase(); }).join(', ') || 'none confirmed yet';
    var strip = 'Project brief: ' + project.title.toLowerCase() + '. Deliverables: ' + delivPreview + '.';

    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="export-modal-title">' +
          '<div class="modal-header">' +
            '<h2 class="t-headline-md" id="export-modal-title">Export brief</h2>' +
            '<button type="button" class="btn-icon btn-icon--plain" data-action="close-modal" aria-label="Close modal">' + icon('close') + '</button>' +
          '</div>' +
          '<div class="export-preview-strip paper-surface">' + esc(strip) + '</div>' +
          '<div class="export-list">' +
            '<button type="button" class="export-option-row" data-action="export-copy-text" data-project-id="' + esc(project.id) + '">' +
              '<span class="row-gap-md">' + icon('content_copy', 'icon--sm', 'text-muted') + '<span class="t-label-lg" style="font-weight:500;">Copy text</span></span>' +
              '<span class="t-label-sm text-muted">Plain text</span>' +
            '</button>' +
            '<div class="export-option-row" style="cursor:default;">' +
              '<button type="button" class="row-gap-md" style="flex:1;text-align:left;" data-action="export-copy-md" data-project-id="' + esc(project.id) + '">' +
                icon('code', 'icon--sm', 'text-muted') + '<span class="t-label-lg" style="font-weight:500;">Copy as Markdown</span>' +
              '</button>' +
              '<button type="button" class="btn btn--secondary btn--xs" data-action="export-download-md" data-project-id="' + esc(project.id) + '">' + icon('download', 'icon--xs') + '<span>.md</span></button>' +
            '</div>' +
            '<button type="button" class="export-option-row" data-action="export-copy-email" data-project-id="' + esc(project.id) + '">' +
              '<span class="row-gap-md">' + icon('mail', 'icon--sm', 'text-muted') + '<span class="t-label-lg" style="font-weight:500;">Email-ready text</span></span>' +
              '<span class="t-label-sm text-muted">No auto-send</span>' +
            '</button>' +
            '<button type="button" class="export-option-row" data-action="export-print" data-project-id="' + esc(project.id) + '">' +
              '<span class="row-gap-md">' + icon('print', 'icon--sm', 'text-muted') + '<span class="t-label-lg" style="font-weight:500;">Print or save as PDF</span></span>' +
              '<span class="t-label-sm text-muted">A4 layout</span>' +
            '</button>' +
            '<div style="padding:14px 8px 4px;">' +
              '<div class="row-gap-md">' + icon('link', 'icon--sm', 'text-primary') + '<span class="t-label-lg" style="font-weight:500;">Create share link</span></div>' +
              '<div class="export-share-nest">' +
                '<div class="inline-alert inline-alert--warning" style="margin-top:0;align-items:flex-start;">' +
                  '<span class="row-gap-sm" style="align-items:flex-start;flex-wrap:nowrap;">' +
                    icon('warning', 'icon--sm') +
                    '<span>Anyone with this link can read the brief. It includes the client\'s details and cannot be revoked remotely — but you can set an expiry below so the link retires itself. <strong>Tip:</strong> protect it with a passphrase — the key travels in the link, never on a server.</span>' +
                  '</span>' +
                '</div>' +
                '<div class="export-share-nest" style="margin-top:10px;">' +
                  '<label class="custom-check" style="color:var(--ink);margin-bottom:8px;">' +
                    '<input type="checkbox" id="share-encrypt-chk"' + (state.exportShareEncrypt ? ' checked' : '') + ' data-action="toggle-share-encrypt" />' +
                    '<span>Encrypt with a passphrase (AES-256-GCM)</span>' +
                  '</label>' +
                  '<div class="row-gap-sm" id="share-passphrase-row"' + (state.exportShareEncrypt ? '' : ' hidden') + '>' +
                    '<input type="text" id="share-passphrase-input" class="field-input" placeholder="passphrase (min 6 chars)" value="' + escapeAttr(state.exportSharePassphrase || '') + '" style="flex:1;min-width:180px;" autocomplete="off" />' +
                    '<button type="button" class="btn btn--secondary btn--xs" data-action="generate-passphrase">Generate</button>' +
                  '</div>' +
                '</div>' +
                '<div class="export-share-nest" style="margin-top:10px;">' +
                  '<label class="t-label-lg" for="share-expiry-sel" style="display:block;margin-bottom:6px;">Link expiry (lets you retire a link) </label>' +
                  '<select id="share-expiry-sel" class="field-input" style="width:auto;min-width:180px;">' +
                    '<option value="0"' + (state.exportShareExpiry === 0 ? ' selected' : '') + '>Never expires</option>' +
                    '<option value="1"' + (state.exportShareExpiry === 1 ? ' selected' : '') + '>Expires in 24 hours</option>' +
                    '<option value="7"' + (state.exportShareExpiry === 7 ? ' selected' : '') + '>Expires in 7 days</option>' +
                    '<option value="30"' + (state.exportShareExpiry === 30 ? ' selected' : '') + '>Expires in 30 days</option>' +
                  '</select>' +
                  '<p class="t-body-sm text-muted" style="margin-top:6px;">An expired link shows “This link has expired” instead of the brief. On encrypted links the expiry is tamper-proof.</p>' +
                '</div>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:12px;">' +
                  '<label class="custom-check" style="color:var(--ink);">' +
                    '<input type="checkbox" id="share-understand-chk"' + (state.exportShareChecked ? ' checked' : '') + ' />' +
                    '<span>I understand</span>' +
                  '</label>' +
                  '<button type="button" id="create-share-btn" class="btn btn--primary btn--sm" data-action="generate-share-link" data-project-id="' + esc(project.id) + '"' + (state.exportShareChecked ? '' : ' disabled') + '>Create link</button>' +
                '</div>' +
                '<div id="share-link-area">' +
                  (state.exportShareUrl
                    ? '<div class="share-link-box">' +
                        '<input type="text" class="share-link-input" id="share-url-field" readonly value="' + escapeAttr(state.exportShareUrl) + '" aria-label="Shareable brief URL" />' +
                        '<div class="row-gap-sm" style="flex-wrap:nowrap;flex-shrink:0;">' +
                          '<button type="button" class="btn btn--secondary btn--xs" data-action="copy-modal-share">Copy link</button>' +
                          '<button type="button" class="btn btn--secondary btn--xs" data-action="open-modal-share">Open</button>' +
                        '</div>' +
                      '</div>'
                    : '<p class="t-label-sm text-muted">Click “Create link” to encode a read-only snapshot right into the URL fragment (zero database).</p>') +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    host.hidden = false;
    // Pre-generate link if user already ticked consent on Bakery preview for instant polish
    var chk = document.getElementById('share-understand-chk');
    if (chk) {
      chk.addEventListener('change', function () {
        state.exportShareChecked = chk.checked;
        var b = document.getElementById('create-share-btn');
        if (b) b.disabled = !chk.checked;
      });
    }
    focusInsideDialog(host);
  }

  function openClearConfirmModal() {
    captureFocusOrigin();
    state.activeModal = { type: 'clear-confirm' };
    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="clear-dialog-title">' +
          '<h2 class="t-headline-sm" id="clear-dialog-title" style="margin-bottom:10px;">Delete all saved requests?</h2>' +
          '<p class="t-body-md text-muted" style="margin-bottom:22px;">This removes all local BriefReady projects from this browser and cannot be undone. Shared URLs already copied elsewhere stay readable until their expiry (or indefinitely, if no expiry was set).</p>' +
          '<div class="row-gap-sm" style="justify-content:space-between;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn--ghost btn--sm" data-action="export-backup-json">' + icon('download', 'icon--xs') + '<span>Export backup</span></button>' +
            '<div class="row-gap-sm">' +
              '<button type="button" class="btn btn--secondary" data-action="close-modal">Cancel</button>' +
              '<button type="button" class="btn btn--danger" data-action="confirm-clear-all">Delete all</button>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    focusInsideDialog(host);
  }

  function openBaselineModal(project) {
    captureFocusOrigin();
    var snap = getSnapshot(project);
    var isAgreed = project.statusOverride === 'agreed';
    state.activeModal = { type: 'baseline', projectId: project.id };
    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="baseline-dialog-title">' +
          '<h2 class="t-headline-sm" id="baseline-dialog-title" style="margin-bottom:10px;">' + (isAgreed ? 'Update agreed baseline?' : 'Mark brief as agreed?') + '</h2>' +
          '<p class="t-body-md text-muted" style="margin-bottom:18px;">This snapshots the currently evidenced requirements (' + snap.score + '/9 confirmed) so you can compare future client messages in Radar. Marking agreed is your decision — it does not prove external client consent or send anything.</p>' +
          '<div class="row-gap-sm" style="justify-content:flex-end;">' +
            (isAgreed ? '<button type="button" class="btn btn--ghost btn--sm" data-action="revert-to-draft" data-project-id="' + esc(project.id) + '" style="margin-right:auto;">Revert to draft</button>' : '') +
            '<button type="button" class="btn btn--secondary" data-action="close-modal">Cancel</button>' +
            '<button type="button" class="btn btn--primary" data-action="confirm-mark-agreed" data-project-id="' + esc(project.id) + '">Save agreed snapshot</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    focusInsideDialog(host);
  }

  function openHowItDecidesModal() {
    captureFocusOrigin();
    state.activeModal = { type: 'how-decides' };
    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card modal-card--lg" role="dialog" aria-modal="true" aria-labelledby="how-title">' +
          '<div class="modal-header">' +
            '<h2 class="t-headline-md" id="how-title">How BriefReady decides</h2>' +
            '<button type="button" class="btn-icon btn-icon--plain" data-action="close-modal" aria-label="Close">' + icon('close') + '</button>' +
          '</div>' +
          '<div class="stack-md t-body-md">' +
            '<p>BriefReady runs a <strong>100% local, deterministic rule engine</strong> inside your browser with self-hosted OFL typography — zero tracking and zero AI guesswork. The only optional outbound call is the consent-gated AI suggestion proxy (off by default).</p>' +
            '<hr class="divider" />' +
            '<div>' +
              '<div class="t-label-lg" style="margin-bottom:6px;">Three honest statuses</div>' +
              '<ul class="stack-sm">' +
                '<li><span class="chip chip--confirmed" style="margin-right:8px;">Confirmed</span> Explicit, specific phrase backed by an exact UTF-16 character span from the client’s raw message (solid green underline).</li>' +
                '<li><span class="chip chip--unclear" style="margin-right:8px;">Unclear</span> Vague adjectives (“modern”, “ASAP”, “flexible”) or conflicting statements where two quotes disagree (amber wavy underline).</li>' +
                '<li><span class="chip chip--missing" style="margin-right:8px;">Missing</span> No supporting phrase detected by local English rules — not proof of absence. Never displays a fabricated quote.</li>' +
              '</ul>' +
            '</div>' +
            '<div>' +
              '<div class="t-label-lg" style="margin-bottom:4px;">Negation, conflicts &amp; coverage limits</div>' +
              '<p class="text-muted">Phrases like “no blog” or “without online payments” are recorded as explicit exclusions instead of required features. When a client’s reply conflicts with the original message, both quotes are preserved side by side until you choose. Unrecognized phrasing in Scope Radar is flagged <em>Needs review</em> for manual checking.</p>' +
            '</div>' +
            '<div>' +
              '<div class="t-label-lg" style="margin-bottom:4px;">Readiness score (x/9)</div>' +
              '<p class="text-muted">A checklist indicator counting how many of the 9 essentials have at least one verified Confirmed quote and zero unresolved conflicts — not a total scope completeness guarantee. Manual edits in the brief document are labeled <em>User-edited</em> and never inflate the score.</p>' +
            '</div>' +
          '</div>' +
          '<div style="margin-top:24px;display:flex;justify-content:flex-end;">' +
            '<button type="button" class="btn btn--primary" data-action="close-modal">Got it</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    focusInsideDialog(host);
  }

  function openCopyFallbackModal(text) {
    captureFocusOrigin();
    state.activeModal = { type: 'copy-fallback' };
    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="copy-fb-title">' +
          '<div class="modal-header">' +
            '<h2 class="t-headline-sm" id="copy-fb-title">Copy was blocked</h2>' +
            '<button type="button" class="btn-icon btn-icon--plain" data-action="close-modal" aria-label="Close">' + icon('close') + '</button>' +
          '</div>' +
          '<p class="t-body-md text-muted" style="margin-bottom:14px;">Your browser blocked direct clipboard access. Press <strong>Ctrl+C</strong> (or <strong>⌘+C</strong>), or press and hold the text below and choose Copy.</p>' +
          '<textarea id="copy-fallback-ta" class="field-input" rows="8" readonly style="font-family:var(--font-quote);line-height:1.55;">' + esc(text) + '</textarea>' +
          '<div class="row-gap-sm" style="justify-content:flex-end;margin-top:16px;">' +
            '<button type="button" class="btn btn--primary btn--sm" data-action="close-modal">Done</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    var ta = document.getElementById('copy-fallback-ta');
    if (ta) { ta.focus(); ta.select(); }
  }

  function openInstallGuideModal() {
    captureFocusOrigin();
    state.activeModal = { type: 'install-guide' };
    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="install-title">' +
          '<div class="modal-header">' +
            '<h2 class="t-headline-sm" id="install-title">Install BriefReady</h2>' +
            '<button type="button" class="btn-icon btn-icon--plain" data-action="close-modal" aria-label="Close">' + icon('close') + '</button>' +
          '</div>' +
          '<div class="stack-sm t-body-md text-muted">' +
            '<p>BriefReady includes a PWA manifest and versioned offline service worker (<code>sw.js</code>). Offline access begins after one successful online visit over HTTPS or localhost:</p>' +
            '<p><strong style="color:var(--ink);">Chrome / Edge:</strong> Open browser menu → <em>Save and share</em> → <em>Install BriefReady</em> (or click the install icon in the address bar).</p>' +
            '<p><strong style="color:var(--ink);">Safari (macOS / iOS):</strong> Click <em>Share</em> → <em>Add to Dock</em> or <em>Add to Home Screen</em>.</p>' +
          '</div>' +
          '<div style="margin-top:20px;display:flex;justify-content:flex-end;">' +
            '<button type="button" class="btn btn--primary btn--sm" data-action="close-modal">Close</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    focusInsideDialog(host);
  }

  function openOverwriteConfirmModal(example) {
    captureFocusOrigin();
    state.activeModal = { type: 'overwrite-example', example: example };
    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="ow-title">' +
          '<h2 class="t-headline-sm" id="ow-title" style="margin-bottom:10px;">Replace your current text?</h2>' +
          '<p class="t-body-md text-muted" style="margin-bottom:22px;">Loading the “' + esc(example.title) + '” example will replace the unanalysed message in the editor.</p>' +
          '<div class="row-gap-sm" style="justify-content:flex-end;">' +
            '<button type="button" class="btn btn--secondary" data-action="close-modal">Keep text</button>' +
            '<button type="button" class="btn btn--primary" data-action="confirm-load-example" data-example-id="' + esc(example.id) + '">Load example</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    focusInsideDialog(host);
  }

  /* Pass 2 Conservative Merge Preview Modal (appflow.md §2D / FR-07 / FR-09) */
  function openMergePreviewModal(project, pm) {
    captureFocusOrigin();
    state.activeModal = { type: 'merge-preview', projectId: project.id };
    var before = pm.beforeSnap;
    var after = pm.afterSnap;
    var delta = after.score - before.score;
    var nextPass = (project.replies || []).length + 2;
    var existingEditKeys = Object.keys(project.draftEdits || {}).filter(function (k) {
      return project.draftEdits[k] && String(project.draftEdits[k]).trim();
    });

    var newUpgrades = after.upgrades.filter(function (u) {
      return !before.upgrades.some(function (bu) { return bu.title === u.title && bu.quote === u.quote; });
    });

    var upHtml = newUpgrades.length === 0
      ? '<div class="preview-item-row"><span class="chip chip--unclear" style="margin-bottom:6px;">' + icon('warning', 'icon--xs') + '<span>Still needs clarification</span></span><p class="t-body-sm text-muted">No new specific client confirmations were detected in this reply. Vague or unrelated notes stay open; you can still append this reply verbatim for your record.</p></div>'
      : newUpgrades.map(function (u) {
        return '<div class="preview-item-row">' +
          '<div class="row-gap-sm" style="margin-bottom:4px;">' +
            '<strong class="t-label-md">' + esc(u.title) + '</strong>' +
            '<span class="strike-old">' + esc(u.previous) + '</span>' +
            '<span class="text-muted">→</span>' +
            '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>Confirmed</span></span>' +
          '</div>' +
          '<p class="font-quote" style="font-style:italic;font-size:14.5px;">“' + esc(u.quote) + '”</p>' +
          (u.resolvedFromFindingId ? '<p class="t-label-sm text-muted" style="margin-top:2px;">Links to prior item: <code>' + esc(u.resolvedFromFindingId) + '</code></p>' : '') +
        '</div>';
      }).join('');

    var confHtml = after.conflicts.length === 0 ? '' : (
      '<div style="margin-top:8px;">' +
        '<div class="t-label-md" style="margin-bottom:6px;">Conflicts preserved (never auto-overwritten)</div>' +
        after.conflicts.map(function (c) {
          return '<div class="preview-item-row" style="border-color:var(--unclear-ink);">' +
            '<span class="chip chip--unclear" style="margin-bottom:4px;">' + icon('warning', 'icon--xs') + '<span>' + esc(c.title) + ' · Conflict</span></span>' +
            '<p class="t-body-sm">Original: <em>“' + esc(c.originalQuote) + '”</em> vs Reply: <em>“' + esc(c.replyQuote) + '”</em></p>' +
          '</div>';
        }).join('') +
      '</div>'
    );

    var editsNotice = existingEditKeys.length === 0 ? '' : (
      '<div class="inline-alert inline-alert--warning" style="margin-top:12px;flex-direction:column;align-items:flex-start;gap:8px;">' +
        '<div><strong>You have ' + existingEditKeys.length + ' manual draft edit' + (existingEditKeys.length === 1 ? '' : 's') + '</strong> (' + esc(existingEditKeys.join(', ')) + '). By default, your manual edits are kept intact alongside the new evidence.</div>' +
        '<label class="custom-check" style="color:var(--ink);">' +
          '<input type="checkbox" id="merge-reset-edits-chk" />' +
          '<span>Clear my manual draft edits and refresh brief fields from this new analysis</span>' +
        '</label>' +
      '</div>'
    );

    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card modal-card--wide" role="dialog" aria-modal="true" aria-labelledby="mp-title">' +
          '<div class="modal-header">' +
            '<div>' +
              '<h2 class="t-headline-md" id="mp-title">Preview merge · Pass ' + nextPass + '</h2>' +
              '<p class="t-body-sm text-muted" style="margin-top:2px;">Original message &amp; Pass ' + (nextPass - 1) + ' snapshot remain preserved verbatim.' +
                (pm.linkedIds.length ? ' · ' + pm.linkedIds.length + ' question' + (pm.linkedIds.length === 1 ? '' : 's') + ' tagged (context only).' : '') +
              '</p>' +
            '</div>' +
            '<button type="button" class="btn-icon btn-icon--plain" data-action="close-modal" aria-label="Close preview">' + icon('close') + '</button>' +
          '</div>' +
          '<div class="row-gap-sm" style="margin-bottom:14px;">' +
            '<span class="t-label-lg">Readiness: <strong>' + before.score + '/9 → ' + after.score + '/9</strong></span>' +
            (delta > 0
              ? '<span class="chip chip--confirmed">' + icon('check_circle', 'icon--xs') + '<span>+' + delta + ' essential' + (delta === 1 ? '' : 's') + '</span></span>'
              : '<span class="chip chip--sand"><span>' + (delta === 0 ? 'Score unchanged' : delta + ' change') + '</span></span>') +
          '</div>' +
          '<div class="preview-scroll-box">' + upHtml + confHtml + '</div>' +
          editsNotice +
          '<div class="row-gap-sm" style="justify-content:flex-end;margin-top:20px;">' +
            '<button type="button" class="btn btn--secondary" data-action="close-modal">Cancel</button>' +
            '<button type="button" id="apply-merge-btn" class="btn btn--primary" data-action="confirm-apply-merge">Apply merge (Save Pass ' + nextPass + ')</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    focusInsideDialog(host, document.getElementById('apply-merge-btn'));
  }

  /* Immutable Append-Only Analysis Snapshot History Modal (TRD §5 / M3 gate) */
  function openSnapshotHistoryModal(project) {
    ensureInitialSnapshot(project);
    captureFocusOrigin();
    state.activeModal = { type: 'snapshot-history', projectId: project.id };
    var list = (project.analyses || []).slice().reverse();
    var rowsHtml = list.map(function (sn, idx) {
      var isLatest = idx === 0;
      var ts = sn.createdAt ? new Date(sn.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Saved locally';
      var upCount = (sn.upgrades || []).length;
      var confCount = (sn.conflicts || []).filter(function (c) { return !c.resolution; }).length;
      return '<div class="snapshot-row' + (isLatest ? ' is-latest' : '') + '">' +
        '<div class="row-gap-sm" style="justify-content:space-between;">' +
          '<div class="row-gap-sm">' +
            '<strong class="t-label-lg">Pass ' + esc(sn.passNo) + '</strong>' +
            (isLatest ? '<span class="chip chip--confirmed"><span>Latest</span></span>' : '<span class="chip chip--neutral"><span>Archived</span></span>') +
            '<span class="chip chip--sand"><span>' + esc(sn.score) + '/9 ready</span></span>' +
          '</div>' +
          '<span class="t-label-sm text-muted">' + esc(ts) + '</span>' +
        '</div>' +
        '<p class="t-body-sm text-muted">Engine ' + esc(sn.engineVersion || Analyzer.ENGINE_VERSION) +
          ' · Replies included: ' + esc(sn.replyCount || 0) +
          (upCount ? ' · ' + upCount + ' upgrade' + (upCount === 1 ? '' : 's') : '') +
          (confCount ? ' · ' + confCount + ' open conflict' + (confCount === 1 ? '' : 's') : '') +
          ((sn.linkedQuestionIds && sn.linkedQuestionIds.length) ? ' · ' + sn.linkedQuestionIds.length + ' Q tagged' : '') +
        '</p>' +
        (sn.upgrades && sn.upgrades.length
          ? '<div class="t-label-sm text-muted">Resolved: ' + sn.upgrades.map(function (u) {
              return esc(u.title) + (u.resolvedFromFindingId ? ' (' + esc(u.resolvedFromFindingId) + ')' : '');
            }).join(', ') + '</div>'
          : '') +
      '</div>';
    }).join('');

    var expCount = (project.exportEvents || []).length;
    var host = document.getElementById('modal-host');
    host.innerHTML = '' +
      '<div class="overlay-scrim" data-action="close-modal"></div>' +
      '<div class="modal-positioner">' +
        '<section class="modal-card modal-card--wide" role="dialog" aria-modal="true" aria-labelledby="snap-hist-title">' +
          '<div class="modal-header">' +
            '<div>' +
              '<h2 class="t-headline-md" id="snap-hist-title">Analysis pass history</h2>' +
              '<p class="t-body-sm text-muted" style="margin-top:2px;">Append-only local snapshots for ' + esc(project.title) + ' (revision ' + esc(project.revision || 1) + ').</p>' +
            '</div>' +
            '<button type="button" class="btn-icon btn-icon--plain" data-action="close-modal" aria-label="Close">' + icon('close') + '</button>' +
          '</div>' +
          '<div class="preview-scroll-box">' + rowsHtml + '</div>' +
          '<p class="t-label-sm text-muted" style="margin-top:12px;">Past snapshots are immutable; manual brief edits stay separate. Export activity metadata recorded: ' + expCount + ' event' + (expCount === 1 ? '' : 's') + ' (no share URLs saved).</p>' +
          '<div style="margin-top:16px;display:flex;justify-content:flex-end;">' +
            '<button type="button" class="btn btn--primary btn--sm" data-action="close-modal">Close</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    host.hidden = false;
    focusInsideDialog(host);
  }

  function closeModal() {
    if (!state.activeModal) return;
    state.activeModal = null;
    state.pendingMerge = null;
    var host = document.getElementById('modal-host');
    host.hidden = true;
    host.innerHTML = '';
    if (!state.activeDrawer) restoreFocusOrigin();
  }

  /* ---------- Dedicated A4 Print Sheet Builder ---------- */

  function printBriefFromPayload(payload) {
    var root = document.getElementById('print-root');
    var isAgreed = payload.stamp === 'AGREED';

    var delivRows = payload.deliverables.length === 0
      ? '<p class="print-section-value">To be confirmed</p>'
      : payload.deliverables.map(function (d) {
        return '<div class="print-item">' +
          '<div class="print-section-value"><strong>' + esc(d.title) + '</strong><span class="print-badge print-badge--confirmed">Confirmed</span></div>' +
          (d.quote ? '<div class="print-quote">“' + esc(d.quote) + '”</div>' : '') +
        '</div>';
      }).join('');

    function badgeFor(st) {
      if (st === 'confirmed') return '<span class="print-badge print-badge--confirmed">Confirmed</span>';
      if (st === 'edited') return '<span class="print-badge print-badge--edited">User-edited</span>';
      return '<span class="print-badge print-badge--tbc">TBC</span>';
    }

    var chkTable = (payload.checklist && payload.checklist.length)
      ? '<div class="print-checklist">' +
          '<div class="print-section-label">Deliverables checklist</div>' +
          '<table><thead><tr><th>Item</th><th>Status</th></tr></thead><tbody>' +
            payload.checklist.map(function (c) {
              return '<tr><td>' + (c.confirmed ? '☑ ' : '☐ ') + esc(c.label) + '</td><td>' + (c.confirmed ? 'Confirmed' : 'TBC') + '</td></tr>';
            }).join('') +
          '</tbody></table>' +
        '</div>'
      : '';

    root.innerHTML = '' +
      '<div class="print-sheet">' +
        '<div class="print-header">' +
          '<div>' +
            '<div class="print-wordmark">BriefReady</div>' +
            '<div class="print-title">Project brief: ' + esc(payload.title) + '</div>' +
          '</div>' +
          '<div class="print-stamp' + (isAgreed ? ' print-stamp--agreed' : '') + '">' + esc(payload.stamp) + '</div>' +
        '</div>' +
        '<div class="print-meta">' +
          '<span>Date: ' + esc(payload.date) + '</span>' +
          '<span>Readiness: ' + payload.score + '/9 essentials confirmed</span>' +
          '<span>Generated locally · Verbatim evidence</span>' +
        '</div>' +
        '<div class="print-section"><div class="print-section-label">Overview</div><div class="print-section-value">' + esc(payload.overview) + '</div></div>' +
        '<div class="print-section"><div class="print-section-label">Target audience &amp; goal</div><div class="print-section-value">' + esc(payload.audience.value) + badgeFor(payload.audience.status) + '</div>' + (payload.audience.quote && payload.audience.status === 'confirmed' ? '<div class="print-quote">“' + esc(payload.audience.quote) + '”</div>' : '') + '</div>' +
        '<div class="print-section"><div class="print-section-label">Deliverables &amp; features</div>' + delivRows + '</div>' +
        '<div class="print-section"><div class="print-section-label">Look and feel</div><div class="print-section-value">' + esc(payload.style.value) + badgeFor(payload.style.status) + '</div></div>' +
        '<div class="print-section"><div class="print-section-label">Timeline</div><div class="print-section-value">' + esc(payload.timeline.value) + badgeFor(payload.timeline.status) + '</div></div>' +
        '<div class="print-section"><div class="print-section-label">Budget</div><div class="print-section-value">' + esc(payload.budget.value) + badgeFor(payload.budget.status) + '</div></div>' +
        '<div class="print-section"><div class="print-section-label">Hosting &amp; platform</div><div class="print-section-value">' + esc(payload.hosting.value) + badgeFor(payload.hosting.status) + '</div></div>' +
        '<div class="print-section"><div class="print-section-label">Approval &amp; sign-off</div><div class="print-section-value">' + esc(payload.approval.value) + badgeFor(payload.approval.status) + '</div></div>' +
        chkTable +
        '<div class="print-footer"><span>Prepared with BriefReady · All source quotes preserved verbatim</span><span>' + esc(payload.date) + '</span></div>' +
      '</div>';

    setTimeout(function () { global.print(); }, 40);
  }

  /* ---------- Main Render Orchestrator ---------- */

  var currentRoute = null;

  function render() {
    applySettings();
    updateOfflineBanner();
    var route = parseRoute();
    var prevProjectId = currentRoute && currentRoute.id;
    var routeAnimKey = route.name + '|' + (route.id || '') + '|' + (route.tab || '') + (route.name === 'welcome' ? ('|' + state.welcomeStep) : '');
    var isSameRoute = (lastRouteAnimKey === routeAnimKey);
    lastRouteAnimKey = routeAnimKey;
    document.body.classList.toggle('br-same-route', isSameRoute);
    document.body.classList.toggle('br-is-hero-route', route.name === 'signin' || route.name === 'welcome');
    syncAmbientVideo();
    currentRoute = route;
    var root = document.getElementById('app-root');

    if (route.name === 'shared-fragment') {
      document.title = 'BriefReady — Shared brief';
      state.sharedHash = route.hash;
      Share.decodeAny(route.hash, state.sharePassphrase || '').then(function (res) {
        if (res.ok) {
          state.sharePassphrase = null;
          state.sharedPayload = res.payload;
          state.sharedError = null;
          state.sharedUrl = global.location.href;
          root.innerHTML = renderSharedView(res.payload, state.sharedUrl, null, res.encrypted);
        } else if (res.code === 'NEEDS_PASSPHRASE') {
          document.title = 'BriefReady — Protected link';
          root.innerHTML = renderUnlockView(res.error || 'This link is passphrase-protected.');
        } else {
          state.sharedPayload = null;
          state.sharePassphrase = null;
          state.sharedError = res.error;
          root.innerHTML = renderSharedView(null, '', res.error);
        }
        bindViewSpecificListeners();
      });
      return;
    }

    if (route.name === 'shared-project') {
      var sp = getProject(route.id);
      if (!sp) {
        document.title = 'BriefReady — Not found';
        root.innerHTML = renderNotFound();
        return;
      }
      var sSnap = getSnapshot(sp);
      var sChk = getChecklistItems(sp, sSnap);
      var payload = Share.buildPayload(sp, sSnap, sChk);
      state.sharedPayload = payload;
      document.title = 'BriefReady — ' + sp.title + ' (shared preview)';
      Share.encode(payload).then(function (enc) {
        state.sharedUrl = enc.ok ? enc.url : global.location.href;
        root.innerHTML = renderSharedView(payload, state.sharedUrl, null);
        bindViewSpecificListeners();
      });
      return;
    }

    if (route.name === 'signin') {
      document.title = 'BriefReady — Sign in';
      root.innerHTML = renderSignIn();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'welcome') {
      document.title = 'BriefReady — Welcome';
      root.innerHTML = renderWelcome();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'new') {
      document.title = 'BriefReady — New request';
      root.innerHTML = renderNewRequest();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'history') {
      document.title = 'BriefReady — History';
      root.innerHTML = renderHistory();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'radar') {
      document.title = 'BriefReady — Radar';
      root.innerHTML = renderRadar();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'radar-scan') {
      document.title = 'BriefReady — Scope drift scan';
      root.innerHTML = renderRadarScan();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'settings') {
      document.title = 'BriefReady — Settings';
      root.innerHTML = renderSettings();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'states') {
      document.title = 'BriefReady — System states';
      root.innerHTML = renderSystemStates();
      bindViewSpecificListeners();
      return;
    }

    if (route.name === 'project') {
      var proj = getProject(route.id);
      if (!proj) {
        document.title = 'BriefReady — 404';
        root.innerHTML = renderNotFound();
        return;
      }
      if (prevProjectId !== proj.id) {
        state.selectedSpanId = null;
        state.spanFilter = null;
        state.dismissedPopover = false;
        state.findingsFilter = 'all';
        state.questionsFilter = 'all';
        state.questionsExpanded = false;
        state.editingPillKey = null;
        state.editingTitle = false;
        state.replyLinkedIds = [];
        state.replyError = null;
        state.exportShareUrl = '';
        state.replyText = proj.id === 'proj-bakery' && proj.replies.length === 0
          ? Data.SAMPLE_REPLIES.bakery_concise.text
          : '';
      }
      var snap = getSnapshot(proj);
      document.title = 'BriefReady — ' + proj.title;

      if (route.tab === 'request') {
        root.innerHTML = renderRequestTab(proj, snap);
        hydrateAnnotatedManuscripts(proj, snap);
      } else if (route.tab === 'findings') {
        root.innerHTML = renderFindingsTab(proj, snap);
        if (state.highlightDim) {
          var targetEl = document.querySelector('[id^="finding-dim-' + state.highlightDim + '-"]');
          if (targetEl) {
            targetEl.classList.add('is-jump-highlight');
            targetEl.scrollIntoView({ behavior: state.settings.reduceMotion ? 'auto' : 'smooth', block: 'center' });
          }
          setTimeout(function () { state.highlightDim = null; }, 1600);
        }
      } else if (route.tab === 'questions') {
        root.innerHTML = renderQuestionsTab(proj, snap);
      } else if (route.tab === 'brief') {
        root.innerHTML = renderBriefTab(proj, snap);
      } else if (route.tab === 'checklist') {
        root.innerHTML = renderChecklistTab(proj, snap);
      } else if (route.tab === 'reply') {
        root.innerHTML = renderReplyScreen(proj, snap);
      } else if (route.tab === 'merged') {
        root.innerHTML = renderMergedScreen(proj, snap);
      } else if (route.tab === 'timeline') {
        root.innerHTML = renderTimelineTab(proj, snap);
      }
      bindViewSpecificListeners();
      return;
    }

    document.title = 'BriefReady — 404';
    root.innerHTML = renderNotFound();
  }

  /* ---------- View-Specific Input & Form Listeners ---------- */

  function bindViewSpecificListeners() {
    // Sign-in form
    var signinForm = document.getElementById('signin-form');
    if (signinForm) {
      signinForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var acc = Data.DEMO_ACCOUNTS.find(function (a) { return a.id === state.selectedRoleId; }) || Data.DEMO_ACCOUNTS[0];
        var nameVal = (document.getElementById('signin-name').value || acc.name).trim();
        var roleVal = (document.getElementById('signin-role').value || acc.role).trim();
        var wsVal = (document.getElementById('signin-workspace').value || acc.workspace).trim();
        var emailVal = (document.getElementById('signin-email').value || acc.email).trim();
        state.session = {
          id: acc.id,
          role: roleVal,
          name: nameVal,
          firstName: nameVal.split(/\s+/)[0] || nameVal,
          initials: nameVal.toLowerCase() === acc.name.toLowerCase() ? acc.initials : getInitials(nameVal),
          workspace: wsVal,
          email: emailVal,
          focus: acc.focus,
          statusPill: acc.statusPill,
          statusIcon: acc.statusIcon
        };
        Storage.saveSession(state.session);
        showToast('Signed in as ' + state.session.name + ' (' + state.session.workspace + ')', { tone: 'dark' });
        if (!Storage.hasSeenWelcome()) {
          state.welcomeStep = 1;
          navigate('#/welcome');
        } else {
          navigate('#/new');
        }
      });
    }

    // New request composer live counter + Ctrl+Enter
    var comp = document.getElementById('client-message-input');
    if (comp) {
      comp.addEventListener('input', function () {
        var wasOver = state.composerText.length > Analyzer.MAX_CHARS;
        var wasEmpty = state.composerText.trim().length === 0;
        state.composerText = comp.value;
        state.composerIsExample = Data.EXAMPLE_REQUESTS.some(function (ex) { return ex.text === comp.value; });
        state.composerError = null;
        var len = comp.value.length;
        var nowOver = len > Analyzer.MAX_CHARS;
        var nowEmpty = comp.value.trim().length === 0;
        var ctr = document.getElementById('composer-counter');
        if (ctr) {
          ctr.textContent = formatNumber(len) + ' / ' + formatNumber(Analyzer.MAX_CHARS);
          ctr.classList.toggle('is-over', nowOver);
        }
        var btn = document.getElementById('analyse-btn');
        if (btn) btn.disabled = nowEmpty || nowOver;
        var clr = document.querySelector('[data-action="clear-composer"]');
        if (clr) clr.disabled = nowEmpty;
        if (wasOver !== nowOver || wasEmpty !== nowEmpty) {
          var selStart = comp.selectionStart;
          var selEnd = comp.selectionEnd;
          render();
          var newComp = document.getElementById('client-message-input');
          if (newComp) { newComp.focus(); newComp.setSelectionRange(selStart, selEnd); }
        }
      });
      comp.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          runAnalyseRequest();
        }
      });
    }

    // Project inline rename
    var titleInput = document.getElementById('project-title-input');
    if (titleInput && currentRoute && currentRoute.id) {
      titleInput.focus();
      titleInput.select();
      var saveRename = function () {
        var proj = getProject(currentRoute.id);
        var val = titleInput.value.trim();
        if (proj && val) {
          proj.title = val;
          proj.updatedLabel = 'Today';
          proj.updatedAt = new Date().toISOString();
          persistProjects();
        }
        state.editingTitle = false;
        render();
      };
      titleInput.addEventListener('blur', saveRename);
      titleInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); saveRename(); }
        if (e.key === 'Escape') { state.editingTitle = false; render(); }
      });
    }

    // Custom question form
    var cqForm = document.getElementById('custom-question-form');
    if (cqForm && currentRoute && currentRoute.id) {
      var cqIn = document.getElementById('custom-q-input');
      if (cqIn) cqIn.focus();
      cqForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var proj = getProject(currentRoute.id);
        var text = cqIn.value.trim();
        var prio = document.getElementById('custom-q-priority').value || 'P2';
        if (!proj || !text) return;
        proj.customQuestions = proj.customQuestions || [];
        proj.customQuestions.push({
          id: 'q-custom-' + Date.now(),
          findingId: null,
          dimension: 'deliverables',
          priority: prio,
          text: text,
          triggerQuote: 'added manually',
          impact: prio === 'P1' ? 'Blocks scope' : (prio === 'P2' ? 'Aligns effort' : 'Clarifies detail'),
          impactIcon: 'edit_note',
          included: true,
          isCustom: true
        });
        state.addingCustomQuestion = false;
        state.questionsExpanded = true;
        persistProjects();
        showToast('Custom question added');
        render();
      });
    }

    // Inline Brief pill editor
    var pillForm = document.querySelector('[data-pill-form]');
    if (pillForm && currentRoute && currentRoute.id) {
      var fk = pillForm.getAttribute('data-pill-form');
      var pin = document.getElementById('pill-input-' + fk);
      if (pin) { pin.focus(); pin.select(); }
      pillForm.addEventListener('submit', function (e) {
        e.preventDefault();
        commitBriefEdit(currentRoute.id, fk, pin ? pin.value.trim() : '');
      });
      if (pin) {
        pin.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { state.editingPillKey = null; render(); }
        });
      }
    }

    // Checklist add form
    var addChk = document.getElementById('add-checklist-form');
    if (addChk && currentRoute && currentRoute.id) {
      addChk.addEventListener('submit', function (e) {
        e.preventDefault();
        var input = document.getElementById('new-checklist-input');
        var val = input.value.trim();
        var proj = getProject(currentRoute.id);
        if (!proj || !val) return;
        proj.customChecklistItems = proj.customChecklistItems || [];
        proj.customChecklistItems.push({ id: 'chk-c-' + Date.now(), label: val, confirmed: false });
        persistProjects();
        showToast('Checklist item added (TBC)');
        render();
      });
    }

    // Reply textarea live counter
    var replyIn = document.getElementById('client-reply-input');
    if (replyIn) {
      replyIn.addEventListener('input', function () {
        state.replyText = replyIn.value;
        state.replyError = null;
        var len = replyIn.value.length;
        var ctr = document.getElementById('reply-counter');
        if (ctr) {
          ctr.textContent = formatNumber(len) + ' / ' + formatNumber(Analyzer.MAX_CHARS);
          ctr.classList.toggle('is-over', len > Analyzer.MAX_CHARS);
        }
        var btn = document.getElementById('merge-btn');
        if (btn) btn.disabled = replyIn.value.trim().length === 0 || len > Analyzer.MAX_CHARS;
      });
      replyIn.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          runMergeReply();
        }
      });
    }

    // History search live filter (preserve cursor without full focus loss)
    var hSearch = document.getElementById('history-search-input');
    if (hSearch) {
      hSearch.addEventListener('input', function () {
        state.historySearch = hSearch.value;
        var pos = hSearch.selectionStart;
        render();
        var next = document.getElementById('history-search-input');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }

    // Radar select & textarea
    var rSel = document.getElementById('radar-brief-select');
    if (rSel) {
      rSel.addEventListener('change', function () {
        state.radarProjectId = rSel.value;
        state.radarMessage = Data.RADAR_SAMPLE_MESSAGES[rSel.value] || Data.RADAR_SAMPLE_MESSAGES.default;
        state.radarError = null;
        render();
      });
    }
    var rMsg = document.getElementById('radar-message-input');
    if (rMsg) {
      rMsg.addEventListener('input', function () {
        state.radarMessage = rMsg.value;
        state.radarError = null;
        var b = document.querySelector('[data-action="run-radar-scan"]');
        if (b) b.disabled = rMsg.value.trim().length === 0;
      });
      rMsg.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          runRadarScan();
        }
      });
    }

    // Settings text size slider (live smooth update!)
    var slider = document.getElementById('settings-size-slider');
    if (slider) {
      slider.addEventListener('input', function () {
        var val = parseInt(slider.value, 10);
        state.settings.textSize = val;
        document.documentElement.style.setProperty('--quote-size', val + 'px');
        var badge = document.getElementById('settings-size-badge');
        if (badge) badge.textContent = val + 'px';
        var prev = document.getElementById('settings-size-preview');
        if (prev) prev.style.fontSize = val + 'px';
        Storage.saveSettings(state.settings);
      });
    }
  }

  /* ---------- Core Actions ---------- */

  function runAnalyseRequest() {
    var raw = state.composerText;
    var snap = Analyzer.analyze({ requestText: raw });
    if (!snap.ok) {
      state.composerError = snap.message;
      render();
      return;
    }

    // Check if matches existing Bakery seed exactly (smooth demo experience!)
    var exactSeed = state.projects.find(function (p) { return p.requestText === raw && p.id === 'proj-bakery'; });
    if (exactSeed) {
      exactSeed.updatedLabel = 'Today';
      exactSeed.updatedAt = new Date().toISOString();
      persistProjects();
      state.selectedSpanId = null;
      state.dismissedPopover = false;
      showToast('Analysed locally · ' + snap.score + '/9 essentials confirmed');
      navigate('#/project/' + encodeURIComponent(exactSeed.id) + '/request');
      return;
    }

    var newProj = {
      id: Storage.generateId('proj'),
      title: snap.inferredTitle,
      subtitle: snap.confirmedFindings[0] ? snap.confirmedFindings[0].label : 'Client inquiry',
      clientName: '',
      updatedLabel: 'Today',
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      sourceLabel: state.composerSource || 'Client inquiry · Message',
      requestText: raw,
      replies: [],
      analyses: [],
      exportEvents: [],
      resolutions: {},
      pinnedFindings: [],
      addedQuestions: [],
      excludedQuestionIds: [],
      customQuestions: [],
      draftEdits: {},
      editHistory: [],
      editFuture: [],
      checklistOverrides: {},
      customChecklistItems: [],
      statusOverride: null,
      agreedBaseline: null
    };
    newProj.analyses.push(Analyzer.createImmutableSnapshot(newProj, snap));

    state.projects.unshift(newProj);
    persistProjects();
    state.selectedSpanId = null;
    state.dismissedPopover = false;
    showToast('Analysed locally · ' + snap.score + '/9 essentials confirmed');
    navigate('#/project/' + encodeURIComponent(newProj.id) + '/request');
  }

  function runMergeReply() {
    if (!currentRoute || !currentRoute.id) return;
    var proj = getProject(currentRoute.id);
    if (!proj) return;
    var raw = state.replyText;
    if (!raw.trim()) {
      state.replyError = 'Paste the client\'s reply before merging.';
      render();
      return;
    }
    if (raw.length > Analyzer.MAX_CHARS) {
      state.replyError = 'Limit reached. Trim the reply under ' + formatNumber(Analyzer.MAX_CHARS) + ' characters.';
      render();
      return;
    }
    var priorChars = (proj.replies || []).reduce(function (sum, r) {
      return sum + ((r && r.text) ? r.text.length : 0);
    }, 0);
    if (priorChars + raw.length > Analyzer.CUMULATIVE_REPLY_MAX_CHARS) {
      state.replyError = 'Cumulative replies exceed the ' + formatNumber(Analyzer.CUMULATIVE_REPLY_MAX_CHARS) + '-character project cap.';
      render();
      return;
    }
    var beforeSnap = getSnapshot(proj);
    var replyId = Storage.generateId('reply-' + ((proj.replies || []).length + 1));
    var testSnap = Analyzer.analyze({
      requestText: proj.requestText,
      replies: (proj.replies || []).concat([{ id: replyId, text: raw }]),
      resolutions: proj.resolutions || {}
    });
    if (!testSnap.ok) {
      state.replyError = testSnap.message;
      render();
      return;
    }

    state.replyError = null;
    state.pendingMerge = {
      projectId: proj.id,
      replyId: replyId,
      raw: raw,
      linkedIds: state.replyLinkedIds.slice(),
      beforeSnap: beforeSnap,
      afterSnap: testSnap
    };
    openMergePreviewModal(proj, state.pendingMerge);
  }

  /* ---- Timeline revision drift (R3) ----
     Compares a new client message against the PREVIOUS analysed state (not an
     approved baseline). A prior state is never labelled "agreed/verified" here;
     "Already agreed" simply means the requirement is unchanged from before. */
  function mapDriftStatus(status) {
    switch (String(status || '').toLowerCase()) {
      case 'added': return 'Added';
      case 'changed': return 'Changed';
      case 'conflicting': case 'conflict': return 'Conflicting';
      case 'agreed': return 'Already agreed';
      default: return 'Needs review';
    }
  }

  function buildTimelineDrift(beforeSnap, newText) {
    if (!beforeSnap || typeof newText !== 'string' || !newText.trim()) return [];
    var res;
    try {
      res = Analyzer.compareWithBaseline({ specs: Analyzer.specsFromSnapshot(beforeSnap) }, newText);
    } catch (e) {
      return [];
    }
    if (!res || res.ok === false || !Array.isArray(res.changes)) return [];
    return res.changes.map(function (c) {
      var baseValue = String(c.agreedText || c.baseValue || '');
      return {
        topic: String(c.category || c.topic || 'Change').slice(0, 80),
        status: mapDriftStatus(c.status),
        note: String(c.note || '').slice(0, 200),
        baseValue: baseValue.slice(0, 160),
        baseQuote: String(c.baseQuote || Analyzer.quoteForValue(beforeSnap, baseValue) || '').slice(0, 240),
        newQuote: String(c.newQuote || '').slice(0, 240)
      };
    });
  }

  /* Append a confirmed client reply as the next timeline version (idempotent). */
  function recordTimelineVersion(project, pm) {
    if (!project || !pm) return null;
    // Backfill v1 (the original request) with genuine pre-merge metadata so the
    // trend starts from a real score and budget/deadline are version-associated.
    if (Array.isArray(project.versions)) {
      for (var i = 0; i < project.versions.length; i++) {
        var v0 = project.versions[i];
        if (v0 && v0.source === 'request' && v0.score == null && pm.beforeSnap) {
          var b0 = (pm.beforeSnap.dimensionResults || []).find(function (d) { return d.key === 'budget'; });
          var t0 = (pm.beforeSnap.dimensionResults || []).find(function (d) { return d.key === 'timeline'; });
          v0.score = typeof pm.beforeSnap.score === 'number' ? pm.beforeSnap.score : null;
          if (!v0.budget && b0) v0.budget = b0.primaryLabel || '';
          if (!v0.deadline && t0) v0.deadline = t0.primaryLabel || '';
        }
      }
    }
    var budgetDim = (pm.afterSnap.dimensionResults || []).find(function (d) { return d.key === 'budget'; });
    var timelineDim = (pm.afterSnap.dimensionResults || []).find(function (d) { return d.key === 'timeline'; });
    var res = Storage.addVersion(project, {
      requestText: pm.raw,
      source: 'client_reply',
      replyId: pm.replyId,
      ts: Date.now(),
      score: pm.afterSnap.score,
      budget: budgetDim ? (budgetDim.primaryLabel || '') : '',
      deadline: timelineDim ? (timelineDim.primaryLabel || '') : '',
      drift: buildTimelineDrift(pm.beforeSnap, pm.raw)
    });
    return res && res.ok ? res : null;
  }

  /* ---- AI suggestion request (renders a labelled, user-approved card) ---- */
  function requestAiSuggestion(btn) {
    if (!btn) return;
    var aiKind = btn.getAttribute('data-kind') || 'overview';
    var aiField = btn.getAttribute('data-field');
    var aiQid = btn.getAttribute('data-q-id');
    var aiProj = getProject(btn.getAttribute('data-project-id'));
    var aiSnap = aiProj ? getSnapshot(aiProj) : null;
    var aiCtx = {
      title: aiProj ? aiProj.title : '',
      question: aiQid && aiSnap ? (function () {
        var qm = (aiSnap.questions || []).find(function (q) { return q.id === aiQid; });
        return qm ? qm.question : '';
      })() : '',
      fields: aiSnap ? aiSnap.dimensionResults.reduce(function (o, d) {
        o[d.key] = { value: d.primaryLabel || (d.status === 'confirmed' ? d.primaryQuote : 'To be confirmed') };
        return o;
      }, {}) : {},
      deliverables: aiSnap ? (aiSnap.confirmedFindings || []).slice(0, 5).map(function (f) { return { title: f.label }; }) : []
    };
    NS.AI.suggest(aiKind, aiCtx).then(function (res) {
      var host = btn.parentElement;
      if (!host) return;
      var old = host.parentElement ? host.parentElement.querySelector('.suggestion-card') : null;
      if (old) old.remove();
      var card = document.createElement('div');
      card.className = 'suggestion-card';
      card.innerHTML = '';
      var head = document.createElement('div');
      head.className = 't-label-md text-muted';
      head.textContent = res.mode === 'ai' ? 'AI suggestion — review before using' : 'Suggested wording (offline mode) — review before using';
      var body = document.createElement('p');
      body.className = 't-body-md';
      body.style.margin = '6px 0 10px';
      body.textContent = res.text;
      var row = document.createElement('div');
      row.className = 'row-gap-sm';
      var accept = document.createElement('button');
      accept.type = 'button';
      accept.className = 'btn btn--primary btn--xs';
      accept.textContent = 'Use this wording';
      accept.setAttribute('data-action', 'ai-accept');
      accept.setAttribute('data-kind', aiKind);
      if (aiField) accept.setAttribute('data-field', aiField);
      if (aiQid) accept.setAttribute('data-q-id', aiQid);
      if (aiProj) accept.setAttribute('data-project-id', aiProj.id);
      accept.setAttribute('data-suggestion', res.text.replace(/"/g, '&quot;'));
      var reject = document.createElement('button');
      reject.type = 'button';
      reject.className = 'btn btn--ghost btn--xs';
      reject.textContent = 'Dismiss';
      reject.setAttribute('data-action', 'ai-reject');
      row.appendChild(accept); row.appendChild(reject);
      card.appendChild(head); card.appendChild(body); card.appendChild(row);
      host.parentElement.insertBefore(card, host.nextSibling);
    });
  }

  /* ---- First-use AI privacy disclosure (shown once, before any server call) ---- */
  function openAiConsentModal() {
    captureFocusOrigin();
    state.activeModal = { type: 'ai-consent' };
    var host = document.getElementById('modal-host');
    if (!host) return;
    host.innerHTML = '<div class="modal-card ai-consent-modal" role="dialog" aria-modal="true" aria-labelledby="ai-consent-title">' +
      '<h2 id="ai-consent-title" class="t-headline-sm">Optional AI suggestions — what gets sent</h2>' +
      '<p class="t-body-md">BriefReady\'s analysis is fully local. This <em>optional</em> feature can polish wording using an external AI provider — only after you allow it.</p>' +
      '<div class="ai-consent-list">' +
        '<div><strong>What is sent to the AI provider:</strong> the project title, extracted requirement values (e.g. budget, deadline), your clarification questions, and deliverable labels — a small excerpt, via our /api/suggest proxy.</div>' +
        '<div><strong>What is NOT sent:</strong> your complete original client message, replies, brief edits, or any stored history.</div>' +
        '<div><strong>How it\'s used:</strong> suggestions are labelled and never inserted automatically — you approve each one. If you decline, the deterministic offline suggestions still work.</div>' +
      '</div>' +
      '<div class="row-gap-sm" style="justify-content:flex-end;margin-top:16px;">' +
        '<button type="button" class="btn btn--secondary btn--sm" data-action="ai-consent-declined">Use offline suggestions</button>' +
        '<button type="button" class="btn btn--primary btn--sm" data-action="ai-consent-granted">Allow AI suggestions</button>' +
      '</div>' +
    '</div>';
    host.hidden = false;
    focusInsideDialog(host, host.querySelector('[data-action="ai-consent-granted"]'));
  }

  function applyPendingMerge(resetEdits) {
    var pm = state.pendingMerge;
    if (!pm) return;
    var proj = getProject(pm.projectId);
    if (!proj) {
      closeModal();
      return;
    }
    ensureInitialSnapshot(proj);
    proj.replies = proj.replies || [];
    // Idempotent: a reply may only be appended (and versioned) once.
    if (pm.replyId && proj.replies.some(function (r) { return r && r.id === pm.replyId; })) {
      state.replyText = '';
      state.replyLinkedIds = [];
      closeModal();
      navigate('#/project/' + encodeURIComponent(proj.id) + '/merged');
      return;
    }
    proj.replies.push({
      id: pm.replyId,
      text: pm.raw,
      linkedQuestionIds: pm.linkedIds.slice(),
      dateLabel: 'Today',
      createdAt: new Date().toISOString()
    });
    if (resetEdits) {
      proj.editHistory = proj.editHistory || [];
      proj.editHistory.push(JSON.parse(JSON.stringify(proj.draftEdits || {})));
      proj.draftEdits = {};
      proj.editFuture = [];
    }
    proj.analyses = proj.analyses || [];
    proj.analyses.push(Analyzer.createImmutableSnapshot(proj, pm.afterSnap, {
      linkedQuestionIds: pm.linkedIds.slice(),
      replyId: pm.replyId
    }));
    proj.updatedLabel = 'Today';
    proj.updatedAt = new Date().toISOString();
    // Record the confirmed reply as the next timeline revision (only after confirm).
    var verRes = recordTimelineVersion(proj, pm);
    invalidateCache();
    persistProjects();

    var beforeScore = pm.beforeSnap.score;
    var afterScore = pm.afterSnap.score;
    state.lastMergeMeta = { projectId: proj.id, beforeScore: beforeScore, replyId: pm.replyId, versionLabel: verRes ? verRes.label : null };
    state.replyText = '';
    state.replyLinkedIds = [];
    closeModal();
    showToast('Pass ' + proj.analyses.length + ' saved · ' + beforeScore + '/9 → ' + afterScore + '/9' + (verRes ? ' · ' + verRes.label + ' recorded' : ''));
    navigate('#/project/' + encodeURIComponent(proj.id) + '/merged');
  }

  function runRadarScan() {
    var proj = getProject(state.radarProjectId);
    if (!proj) return;
    var snap = getSnapshot(proj);
    var baseline = proj.agreedBaseline || Analyzer.snapshotBaseline(proj, snap);
    var res = Analyzer.compareWithBaseline(baseline, state.radarMessage);
    if (!res.ok) {
      state.radarError = res.message;
      render();
      return;
    }
    state.lastScan = res;
    state.scanFilter = 'all';
    Storage.saveLastScan(res);
    navigate('#/radar/scan');
  }

  function commitBriefEdit(projectId, fieldKey, newValue) {
    var proj = getProject(projectId);
    if (!proj) return;
    proj.draftEdits = proj.draftEdits || {};
    proj.editHistory = proj.editHistory || [];
    var prevSnapshot = Object.assign({}, proj.draftEdits);
    if (newValue === (proj.draftEdits[fieldKey] || '')) {
      state.editingPillKey = null;
      render();
      return;
    }
    proj.editHistory.push(prevSnapshot);
    if (proj.editHistory.length > 30) proj.editHistory.shift();
    proj.editFuture = [];
    if (newValue) proj.draftEdits[fieldKey] = newValue;
    else delete proj.draftEdits[fieldKey];
    proj.updatedLabel = 'Today';
    proj.updatedAt = new Date().toISOString();
    state.editingPillKey = null;
    persistProjects();
    showToast('Draft updated (labeled User-edited)', { duration: 2400 });
    render();
  }

  function undoBriefEdit(projectId) {
    var proj = getProject(projectId);
    if (!proj || !proj.editHistory || proj.editHistory.length === 0) return;
    proj.editFuture = proj.editFuture || [];
    proj.editFuture.push(Object.assign({}, proj.draftEdits || {}));
    proj.draftEdits = proj.editHistory.pop();
    persistProjects();
    showToast('Undid last draft edit', { duration: 1800 });
    render();
  }

  function redoBriefEdit(projectId) {
    var proj = getProject(projectId);
    if (!proj || !proj.editFuture || proj.editFuture.length === 0) return;
    proj.editHistory = proj.editHistory || [];
    proj.editHistory.push(Object.assign({}, proj.draftEdits || {}));
    proj.draftEdits = proj.editFuture.pop();
    persistProjects();
    showToast('Redid draft edit', { duration: 1800 });
    render();
  }

  function addQuestionToProject(proj, qObj) {
    var snap = getSnapshot(proj);
    var eff = getEffectiveQuestions(proj, snap);
    var already = eff.some(function (q) { return q.text.toLowerCase() === qObj.text.toLowerCase(); });
    if (already) {
      // Make sure it's included (not unchecked)
      var existing = eff.find(function (q) { return q.text.toLowerCase() === qObj.text.toLowerCase(); });
      if (existing && proj.excludedQuestionIds) {
        proj.excludedQuestionIds = proj.excludedQuestionIds.filter(function (id) { return id !== existing.id; });
      }
      persistProjects();
      showToast('Already in Questions (included in client message)');
      return;
    }
    proj.addedQuestions = proj.addedQuestions || [];
    proj.addedQuestions.push(qObj);
    persistProjects();
    showToast('Added to questions');
  }

  /* ---------- Global Delegated Click / Change Handling ---------- */

  document.addEventListener('click', function (e) {
    var target = e.target.closest('[data-action]');
    if (!target) {
      // Close menus if clicking outside
      if (state.userMenuOpen && !e.target.closest('.sidebar-footer')) {
        state.userMenuOpen = false;
        render();
      }
      if (state.replyPresetMenuOpen && !e.target.closest('.dropdown-wrap')) {
        state.replyPresetMenuOpen = false;
        render();
      }
      return;
    }

    var action = target.getAttribute('data-action');
    var proj = currentRoute && currentRoute.id ? getProject(currentRoute.id) : null;

    switch (action) {
      /* Mobile & Shell */
      case 'toggle-mobile-nav':
        document.body.classList.toggle('nav-open');
        break;
      case 'close-mobile-nav':
        closeMobileNav();
        break;
      case 'sidebar-new':
        state.composerError = null;
        navigate('#/new');
        break;
      case 'toggle-user-menu':
        state.userMenuOpen = !state.userMenuOpen;
        render();
        break;
      case 'go-signin':
        state.userMenuOpen = false;
        navigate('#/signin');
        break;
      case 'go-welcome':
        state.userMenuOpen = false;
        state.welcomeStep = 1;
        navigate('#/welcome');
        break;
      case 'go-states':
        state.userMenuOpen = false;
        navigate('#/states');
        break;
      case 'go-history':
        navigate('#/history');
        break;
      /* R3-1: encrypted share link unlock */
      case 'clear-rewrites':
        state.questionRewrites = [];
        showToast('Reworded questions cleared');
        render();
        break;
      case 'copy-rewrite':
        copyWithFallback(target.getAttribute('data-rewrite-text') || '', 'Copied reworded question');
        break;
      case 'unlock-share': {
        var upInput = document.getElementById('unlock-passphrase-input');
        if (upInput && upInput.form) upInput.form.addEventListener('submit', function (e2) { e2.preventDefault(); });
        var upVal = upInput ? upInput.value : '';
        if (!upVal) break;
        state.sharePassphrase = upVal;
        render();
        break;
      }
      case 'generate-passphrase': {
        var gpInput = document.getElementById('share-passphrase-input');
        if (gpInput && typeof NS.Crypto !== 'undefined') {
          gpInput.value = NS.Crypto.generatePassphrase();
          state.exportSharePassphrase = gpInput.value;
          gpInput.focus();
        }
        break;
      }
      case 'toggle-share-encrypt': {
        state.exportShareEncrypt = !state.exportShareEncrypt;
        var tpRow = document.getElementById('share-passphrase-row');
        if (tpRow) tpRow.hidden = !state.exportShareEncrypt;
        break;
      }

      /* R3-2: human-in-the-loop AI suggestions */
      case 'ai-suggest': {
        state.pendingAiSuggestEl = target;
        var aiConsent = NS.AI.getConsent();
        if (aiConsent === 'granted') {
          requestAiSuggestion(target);
        } else if (aiConsent === 'declined') {
          requestAiSuggestion(target); // ai.js keeps the server path off → offline fallback
        } else {
          openAiConsentModal();
        }
        break;
      }
      case 'ai-consent-allow':
        NS.AI.setConsent('granted');
        showToast('AI suggestions enabled — you can revoke anytime in Settings');
        render();
        break;
      case 'ai-consent-revoke':
        NS.AI.setConsent('declined');
        showToast('AI consent revoked — offline suggestions only');
        render();
        break;
      case 'ai-consent-granted':
        NS.AI.setConsent('granted');
        closeModal();
        if (state.pendingAiSuggestEl) { requestAiSuggestion(state.pendingAiSuggestEl); state.pendingAiSuggestEl = null; }
        break;
      case 'ai-consent-declined':
        NS.AI.setConsent('declined');
        closeModal();
        if (state.pendingAiSuggestEl) { requestAiSuggestion(state.pendingAiSuggestEl); state.pendingAiSuggestEl = null; }
        showToast('Using offline suggestions — nothing is sent.');
        break;
      case 'ai-reject': {
        var rjCard = target.closest ? target.closest('.suggestion-card') : null;
        if (rjCard) rjCard.remove();
        break;
      }
      case 'ai-accept': {
        var acKind = target.getAttribute('data-kind');
        var acField = target.getAttribute('data-field');
        var acQid = target.getAttribute('data-q-id');
        var acText = target.getAttribute('data-suggestion') || '';
        var acProj = getProject(target.getAttribute('data-project-id'));
        if (!acText) break;
        if (acQid) {
          state.questionRewrites = state.questionRewrites.filter(function (r) { return r.id !== acQid; });
          state.questionRewrites.push({ id: acQid, text: acText });
          showToast('Reworded question saved (AI-assisted)');
        } else if (acProj && acField) {
          acProj.draftEdits = acProj.draftEdits || {};
          acProj.draftEdits[acField] = acText + ' (AI-assisted)';
          persistProjects();
          showToast('Wording applied as user edit (AI-assisted)');
        }
        render();
        break;
      }

      /* R3-3: revision timeline */
      case 'go-to-reply': {
        var rp = getProject(target.getAttribute('data-project-id'));
        if (rp) navigate('#/project/' + encodeURIComponent(rp.id) + '/reply');
        break;
      }

      case 'enable-encryption': {
        var epIn = document.getElementById('enc-pass-input');
        var ep = epIn ? epIn.value : '';
        if (!ep || ep.length < 6) { showToast('Passphrase must be at least 6 characters'); break; }
        Storage.enableEncryption(ep).then(function (r) {
          showToast(r && r.ok ? 'Local data is now encrypted at rest' : 'Could not enable encryption');
          render();
        });
        break;
      }
      case 'disable-encryption':
        Storage.disableEncryption();
        showToast('Encryption off — data stored in plain localStorage');
        render();
        break;
      case 'export-encrypted-backup': {
        var bp = document.getElementById('enc-pass-input');
        var bpass = bp ? bp.value : '';
        if (!bpass || bpass.length < 6) { showToast('Enter a passphrase (min 6 chars) for the backup'); break; }
        Export.buildEncryptedBackup({ projects: state.projects }, bpass).then(function (r) {
          if (!r.ok) { showToast(r.error || 'Could not build backup'); return; }
          var blob = new Blob([r.blob], { type: 'application/json' });
          var a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'briefready-backup-' + Date.now() + '.json';
          document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
          showToast('Encrypted backup downloaded');
        });
        break;
      }
      case 'import-encrypted-backup': {
        var ifl = document.getElementById('enc-backup-file');
        if (ifl) { ifl.value = ''; ifl.click(); }
        break;
      }
      case 'restore-backup': {
        var rp = document.getElementById('backup-pass-input');
        var rpass = rp ? rp.value : '';
        if (!rpass || !state.pendingBackupBlob) break;
        Export.parseEncryptedBackup(String(state.pendingBackupBlob), rpass).then(function (r) {
          if (!r.ok) {
            var errEl = document.getElementById('backup-error');
            if (errEl) errEl.textContent = r.error || 'Could not read backup.';
            return;
          }
          var incoming = (r.data && Array.isArray(r.data.projects)) ? r.data.projects : [];
          state.projects = incoming;
          state.pendingBackupBlob = null;
          Storage.saveProjects(state.projects);
          closeModal();
          showToast('Backup restored — ' + incoming.length + ' project(s)');
          render();
        });
        break;
      }
      case 'unlock-vault': {
        var vp = document.getElementById('vault-pass-input');
        var vpass = vp ? vp.value : '';
        if (!vpass) break;
        Storage.openVault(vpass).then(function (list) {
          if (!list) {
            var errEl = document.getElementById('vault-error');
            if (errEl) errEl.textContent = 'Wrong passphrase — try again.';
            return;
          }
          state.projects = Storage.loadProjects();
          closeModal();
          showToast('Unlocked');
          render();
        });
        break;
      }
      case 'sign-out':
        state.userMenuOpen = false;
        Storage.clearSession();
        state.session = null;
        showToast('Signed out');
        navigate('#/signin');
        break;

      /* Sign In */
      case 'select-role':
        state.selectedRoleId = target.getAttribute('data-role-id');
        render();
        break;
      case 'toggle-passcode':
        state.passcodeVisible = !state.passcodeVisible;
        render();
        break;

      /* Welcome */
      case 'welcome-step':
        state.welcomeStep = parseInt(target.getAttribute('data-step'), 10) || 1;
        render();
        break;
      case 'welcome-prev':
        state.welcomeStep = Math.max(1, state.welcomeStep - 1);
        render();
        break;
      case 'welcome-next':
        state.welcomeStep = Math.min(3, state.welcomeStep + 1);
        render();
        break;
      case 'welcome-finish':
        Storage.setSeenWelcome(true);
        navigate('#/new');
        break;

      /* New Request */
      case 'load-example': {
        var exId = target.getAttribute('data-example-id');
        var ex = Data.EXAMPLE_REQUESTS.find(function (x) { return x.id === exId; });
        if (!ex) break;
        if (state.composerText.trim() && !state.composerIsExample && state.composerText !== ex.text) {
          openOverwriteConfirmModal(ex);
        } else {
          state.composerText = ex.text;
          state.composerIsExample = true;
          state.composerError = null;
          render();
          showToast('Loaded “' + ex.title + '” example', { duration: 1800 });
        }
        break;
      }
      case 'confirm-load-example': {
        var ex2 = Data.EXAMPLE_REQUESTS.find(function (x) { return x.id === target.getAttribute('data-example-id'); });
        closeModal();
        if (ex2) {
          state.composerText = ex2.text;
          state.composerIsExample = true;
          state.composerError = null;
          render();
        }
        break;
      }
      case 'clear-composer':
        state.composerText = '';
        state.composerIsExample = false;
        state.composerError = null;
        render();
        var cEl = document.getElementById('client-message-input');
        if (cEl) cEl.focus();
        break;
      case 'clear-composer-error':
        state.composerError = null;
        render();
        break;
      case 'paste-clipboard':
        if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
          navigator.clipboard.readText().then(function (txt) {
            if (!txt) {
              showToast('Clipboard is empty', { tone: 'paper', iconName: 'info' });
              return;
            }
            state.composerText = txt;
            state.composerIsExample = false;
            state.composerError = null;
            render();
            showToast('Pasted from clipboard');
          }).catch(function () {
            showToast('Clipboard paste blocked — press Ctrl+V (⌘+V) inside the box', { tone: 'paper', iconName: 'info', duration: 4200 });
            var ta = document.getElementById('client-message-input');
            if (ta) ta.focus();
          });
        } else {
          showToast('Press Ctrl+V (⌘+V) inside the message box to paste', { tone: 'paper', iconName: 'info' });
          var ta2 = document.getElementById('client-message-input');
          if (ta2) ta2.focus();
        }
        break;
      case 'upload-txt': {
        var fi = document.getElementById('global-txt-input');
        fi.value = '';
        fi.click();
        break;
      }
      case 'analyse-request':
        runAnalyseRequest();
        break;

      /* Project Chrome */
      case 'start-rename':
        state.editingTitle = true;
        render();
        break;
      case 'open-readiness':
        if (proj) openReadinessDrawer(proj);
        break;
      case 'close-drawer':
        closeDrawer();
        break;
      case 'drawer-jump-dim': {
        var dp = getProject(target.getAttribute('data-project-id'));
        var dim = target.getAttribute('data-dim');
        closeDrawer();
        if (dp) {
          state.findingsFilter = 'all';
          state.highlightDim = dim;
          navigate('#/project/' + encodeURIComponent(dp.id) + '/findings');
        }
        break;
      }
      case 'drawer-to-questions': {
        var qp = getProject(target.getAttribute('data-project-id'));
        closeDrawer();
        if (qp) {
          state.questionsFilter = 'all';
          state.questionsExpanded = true;
          navigate('#/project/' + encodeURIComponent(qp.id) + '/questions');
        }
        break;
      }

      /* Request Tab */
      case 'select-span':
        state.selectedSpanId = target.getAttribute('data-span-id');
        state.dismissedPopover = false;
        render();
        break;
      case 'dismiss-popover':
        state.selectedSpanId = null;
        state.dismissedPopover = true;
        render();
        break;
      case 'toggle-span-filter': {
        var f = target.getAttribute('data-filter') || null;
        state.spanFilter = (state.spanFilter === f) ? null : f;
        render();
        break;
      }
      case 'filter-missing-findings':
        state.findingsFilter = 'missing';
        break;
      case 'jump-finding':
        if (proj) {
          state.findingsFilter = 'all';
          state.highlightDim = target.getAttribute('data-dim');
          navigate('#/project/' + encodeURIComponent(proj.id) + '/findings');
        }
        break;
      case 'add-span-question':
        if (proj) {
          var sSnap = getSnapshot(proj);
          var sid = target.getAttribute('data-span-id');
          var spObj = sSnap.requestSpans.find(function (s) { return s.id === sid; });
          if (spObj) {
            addQuestionToProject(proj, {
              id: 'q-sp-' + spObj.topicKey,
              findingId: null,
              dimension: spObj.dimension,
              priority: spObj.priority || 'P2',
              text: spObj.suggestedQuestion,
              triggerQuote: spObj.quote,
              impact: spObj.impact || 'Clarifies scope',
              impactIcon: spObj.impactIcon || 'help',
              included: true,
              isCustom: false
            });
            render();
          }
        }
        break;
      case 'add-margin-question':
        if (proj) {
          var mSnap = getSnapshot(proj);
          var mn = mSnap.marginNotes.find(function (m) { return m.id === target.getAttribute('data-margin-id'); });
          if (mn) {
            addQuestionToProject(proj, {
              id: 'q-mn-' + mn.id,
              findingId: null,
              dimension: mn.dimension,
              priority: mn.priority || 'P1',
              text: mn.question,
              triggerQuote: mn.tag,
              impact: 'Blocks scope',
              impactIcon: 'lock',
              included: true,
              isCustom: false
            });
            render();
          }
        }
        break;

      /* Findings Tab */
      case 'set-findings-filter':
        state.findingsFilter = target.getAttribute('data-filter');
        triggerFilterRefresh();
        render();
        break;
      case 'toggle-pin':
        if (proj) {
          var fid = target.getAttribute('data-finding-id');
          proj.pinnedFindings = proj.pinnedFindings || [];
          var pi = proj.pinnedFindings.indexOf(fid);
          if (pi === -1) { proj.pinnedFindings.push(fid); showToast('Finding bookmarked', { duration: 1600 }); }
          else { proj.pinnedFindings.splice(pi, 1); showToast('Bookmark removed', { duration: 1600 }); }
          persistProjects();
          render();
        }
        break;
      case 'focus-quote':
        if (proj) {
          var srcId = target.getAttribute('data-source-id');
          var stPos = target.getAttribute('data-start');
          var enPos = target.getAttribute('data-end');
          state.selectedSpanId = 'span-' + srcId + '-' + stPos + '-' + enPos;
          state.dismissedPopover = false;
          state.spanFilter = null;
          navigate('#/project/' + encodeURIComponent(proj.id) + '/request');
        }
        break;
      case 'add-finding-question':
        if (proj) {
          var fSnap = getSnapshot(proj);
          var fObj = fSnap.findings.find(function (x) { return x.id === target.getAttribute('data-finding-id'); });
          if (fObj && fObj.suggestedQuestion) {
            addQuestionToProject(proj, {
              id: 'q-' + fObj.id,
              findingId: fObj.id,
              dimension: fObj.dimension,
              priority: fObj.priority || 'P2',
              text: fObj.suggestedQuestion,
              triggerQuote: fObj.evidence && fObj.evidence[0] ? fObj.evidence[0].quote : (fObj.marginTag || fObj.title.toLowerCase() + '?'),
              impact: fObj.impact || 'Clarifies scope',
              impactIcon: fObj.impactIcon || 'help',
              included: true,
              isCustom: false
            });
            render();
          }
        }
        break;

      /* Questions Tab */
      case 'set-q-filter':
        state.questionsFilter = target.getAttribute('data-filter');
        triggerFilterRefresh();
        render();
        break;
      case 'toggle-q-expand':
        state.questionsExpanded = !state.questionsExpanded;
        render();
        break;
      case 'open-custom-q':
        state.addingCustomQuestion = true;
        render();
        break;
      case 'cancel-custom-q':
        state.addingCustomQuestion = false;
        render();
        break;
      case 'delete-custom-q':
        if (proj) {
          var dqId = target.getAttribute('data-q-id');
          proj.customQuestions = (proj.customQuestions || []).filter(function (q) { return q.id !== dqId; });
          persistProjects();
          showToast('Custom question removed');
          render();
        }
        break;
      case 'copy-single-q':
        if (proj) {
          var qAll = getEffectiveQuestions(proj, getSnapshot(proj));
          var one = qAll.find(function (q) { return q.id === target.getAttribute('data-q-id'); });
          if (one) copyWithFallback(one.text, 'Question copied');
        }
        break;
      case 'copy-questions':
        if (proj) {
          var mode = target.getAttribute('data-mode') || 'default';
          var inc = getEffectiveQuestions(proj, getSnapshot(proj)).filter(function (q) { return q.included; });
          var formatted = Export.buildQuestionsPreview(proj, inc, mode, state.session);
          var lbl = mode === 'chat' ? (inc.length + ' questions copied for chat')
            : (mode === 'email' ? (inc.length + ' questions copied for email') : (inc.length + ' questions copied'));
          copyWithFallback(formatted, lbl);
        }
        break;

      /* Brief Tab */
      case 'edit-pill':
        state.editingPillKey = target.getAttribute('data-field');
        render();
        break;
      case 'cancel-pill-edit':
        state.editingPillKey = null;
        render();
        break;
      case 'reset-pill':
        if (proj) commitBriefEdit(proj.id, target.getAttribute('data-field'), '');
        break;
      case 'brief-undo':
        if (proj) undoBriefEdit(proj.id);
        break;
      case 'brief-redo':
        if (proj) redoBriefEdit(proj.id);
        break;
      case 'scroll-section': {
        var tid = target.getAttribute('data-target');
        state.activeOutline = tid;
        var el = document.getElementById(tid);
        if (el) el.scrollIntoView({ behavior: state.settings.reduceMotion ? 'auto' : 'smooth', block: 'start' });
        document.querySelectorAll('.outline-link').forEach(function (l) {
          l.classList.toggle('is-active', l.getAttribute('data-target') === tid);
        });
        break;
      }
      case 'open-baseline-modal':
        if (proj) openBaselineModal(proj);
        break;
      case 'confirm-mark-agreed': {
        var bp = getProject(target.getAttribute('data-project-id'));
        if (bp) {
          var bSnap = getSnapshot(bp);
          bp.statusOverride = 'agreed';
          bp.agreedBaseline = Analyzer.snapshotBaseline(bp, bSnap);
          bp.updatedLabel = 'Today';
          bp.updatedAt = new Date().toISOString();
          persistProjects();
          closeModal();
          showToast('Agreed baseline saved for Radar', { iconName: 'verified' });
          render();
        }
        break;
      }
      case 'revert-to-draft': {
        var rp = getProject(target.getAttribute('data-project-id'));
        if (rp) {
          rp.statusOverride = null;
          persistProjects();
          closeModal();
          showToast('Reverted brief stamp to DRAFT');
          render();
        }
        break;
      }

      /* Checklist */
      case 'remove-checklist-item':
        if (proj) {
          var rci = target.getAttribute('data-item-id');
          proj.customChecklistItems = (proj.customChecklistItems || []).filter(function (c) { return c.id !== rci; });
          persistProjects();
          render();
        }
        break;

      /* Reply & Merge */
      case 'toggle-reply-menu':
        state.replyPresetMenuOpen = !state.replyPresetMenuOpen;
        render();
        break;
      case 'toggle-reply-link': {
        var rqid = target.getAttribute('data-q-id');
        var idx = state.replyLinkedIds.indexOf(rqid);
        if (idx === -1) state.replyLinkedIds.push(rqid);
        else state.replyLinkedIds.splice(idx, 1);
        render();
        break;
      }
      case 'link-all-questions':
        if (proj) {
          state.replyLinkedIds = getEffectiveQuestions(proj, getSnapshot(proj)).map(function (q) { return q.id; });
          state.replyPresetMenuOpen = false;
          render();
        }
        break;
      case 'fill-sample-reply': {
        var preset = Data.SAMPLE_REPLIES[target.getAttribute('data-preset')] || Data.SAMPLE_REPLIES.bakery_concise;
        state.replyText = preset.text;
        state.replyPresetMenuOpen = false;
        state.replyError = null;
        render();
        showToast('Sample client reply loaded', { duration: 1800 });
        break;
      }
      case 'clear-reply':
        state.replyText = '';
        state.replyPresetMenuOpen = false;
        render();
        break;
      case 'merge-reply':
        runMergeReply();
        break;
      case 'resolve-conflict':
        if (proj) {
          var cKey = target.getAttribute('data-key');
          var choice = target.getAttribute('data-choice');
          proj.resolutions = proj.resolutions || {};
          proj.resolutions[cKey] = choice;
          invalidateCache();
          persistProjects();
          showToast(choice === 'reply' ? 'Updated using client reply (original quote preserved)' : 'Kept original message quote');
          render();
        }
        break;

      /* History */
      case 'set-history-filter':
        state.historyFilter = target.getAttribute('data-filter');
        render();
        break;
      case 'reset-history-filters':
        state.historyFilter = 'all';
        state.historySearch = '';
        render();
        break;
      case 'delete-project': {
        var delId = target.getAttribute('data-project-id');
        var delIdx = state.projects.findIndex(function (p) { return p.id === delId; });
        if (delIdx !== -1) {
          var removed = state.projects.splice(delIdx, 1)[0];
          state.deletedBuffer = { project: removed, index: delIdx };
          persistProjects();
          render();
          showToast('Request deleted', {
            tone: 'paper',
            iconName: 'delete',
            actionLabel: 'Undo',
            duration: 6000,
            onAction: function () {
              if (state.deletedBuffer) {
                state.projects.splice(Math.min(state.deletedBuffer.index, state.projects.length), 0, state.deletedBuffer.project);
                state.deletedBuffer = null;
                persistProjects();
                render();
                showToast('Request restored', { duration: 2000 });
              }
            }
          });
        }
        break;
      }

      /* Radar */
      case 'lock-radar-baseline': {
        var lProj = getProject(state.radarProjectId);
        if (lProj) {
          lProj.statusOverride = 'agreed';
          lProj.agreedBaseline = Analyzer.snapshotBaseline(lProj, getSnapshot(lProj));
          persistProjects();
          showToast('Locked “' + lProj.title + '” as agreed baseline', { iconName: 'verified' });
          render();
        }
        break;
      }
      case 'fill-radar-sample':
        state.radarMessage = Data.RADAR_SAMPLE_MESSAGES[state.radarProjectId] || Data.RADAR_SAMPLE_MESSAGES.default;
        state.radarError = null;
        render();
        break;
      case 'clear-radar-msg':
        state.radarMessage = '';
        render();
        break;
      case 'run-radar-scan':
        runRadarScan();
        break;
      case 'set-scan-filter':
        state.scanFilter = target.getAttribute('data-filter');
        triggerFilterRefresh();
        render();
        break;
      case 'drift-decide':
        if (state.lastScan) {
          var cid = target.getAttribute('data-change-id');
          var dec = target.getAttribute('data-decision');
          var ch = state.lastScan.changes.find(function (c) { return c.id === cid; });
          if (ch) {
            ch.decision = (ch.decision === dec) ? null : dec;
            Storage.saveLastScan(state.lastScan);
            showToast(ch.decision ? ('Marked “' + ch.category + '” as ' + ch.decision) : 'Decision cleared', { duration: 1900 });
            render();
          }
        }
        break;
      case 'copy-radar-reply':
        if (state.lastScan) {
          copyWithFallback(Export.buildRadarResponseText(state.lastScan, state.session), 'Scope review reply copied');
          var rProj = state.lastScan.projectId ? getProject(state.lastScan.projectId) : null;
          if (rProj) {
            Storage.recordExportEvent(rProj, 'copy');
            persistProjects();
          }
        }
        break;

      /* Pass 2 Merge Preview & Append-Only Snapshot History */
      case 'confirm-apply-merge': {
        var resetChk = document.getElementById('merge-reset-edits-chk');
        applyPendingMerge(Boolean(resetChk && resetChk.checked));
        break;
      }
      case 'open-snapshot-history': {
        var hp = getProject(target.getAttribute('data-project-id')) || proj;
        if (hp) openSnapshotHistoryModal(hp);
        break;
      }

      /* Export Modal & Shared View */
      case 'open-export': {
        var ep = getProject(target.getAttribute('data-project-id')) || proj;
        if (ep) openExportModal(ep);
        break;
      }
      case 'close-modal':
        closeModal();
        break;
      case 'export-copy-text': {
        var ep1 = getProject(target.getAttribute('data-project-id'));
        if (ep1) {
          var es1 = getSnapshot(ep1);
          Storage.recordExportEvent(ep1, 'copy');
          persistProjects();
          copyWithFallback(Export.buildPlainTextBrief(ep1, es1, getChecklistItems(ep1, es1)), 'Brief copied as plain text');
        }
        break;
      }
      case 'export-copy-md': {
        var ep2 = getProject(target.getAttribute('data-project-id'));
        if (ep2) {
          var es2 = getSnapshot(ep2);
          Storage.recordExportEvent(ep2, 'markdown');
          persistProjects();
          copyWithFallback(Export.buildMarkdownBrief(ep2, es2, getChecklistItems(ep2, es2)), 'Brief copied as Markdown');
        }
        break;
      }
      case 'export-download-md': {
        var ep3 = getProject(target.getAttribute('data-project-id'));
        if (ep3) {
          var es3 = getSnapshot(ep3);
          Storage.recordExportEvent(ep3, 'markdown');
          persistProjects();
          Export.downloadMarkdown(ep3, Export.buildMarkdownBrief(ep3, es3, getChecklistItems(ep3, es3)));
          showToast('Downloaded Markdown brief (.md)');
        }
        break;
      }
      case 'export-copy-email': {
        var ep4 = getProject(target.getAttribute('data-project-id'));
        if (ep4) {
          Storage.recordExportEvent(ep4, 'email');
          persistProjects();
          copyWithFallback(Export.buildEmailBrief(ep4, getSnapshot(ep4), state.session), 'Email-ready text copied');
        }
        break;
      }
      case 'export-print': {
        var ep5 = getProject(target.getAttribute('data-project-id'));
        if (ep5) {
          var es5 = getSnapshot(ep5);
          Storage.recordExportEvent(ep5, 'print');
          persistProjects();
          closeModal();
          printBriefFromPayload(Share.buildPayload(ep5, es5, getChecklistItems(ep5, es5)));
        }
        break;
      }
      case 'generate-share-link': {
        var ep6 = getProject(target.getAttribute('data-project-id'));
        if (!ep6 || !state.exportShareChecked) break;
        var es6 = getSnapshot(ep6);
        var expirySel = document.getElementById('share-expiry-sel');
        var exVal = expirySel ? parseInt(expirySel.value, 10) : 0;
        state.exportShareExpiry = isNaN(exVal) ? 0 : exVal;
        ep6.shareExpiresAt = exVal > 0 ? (Date.now() + exVal * 24 * 60 * 60 * 1000) : null;
        var pay = Share.buildPayload(ep6, es6, getChecklistItems(ep6, es6));
        var encChk = document.getElementById('share-encrypt-chk');
        var passInput = document.getElementById('share-passphrase-input');
        var useEnc = !!(encChk && encChk.checked);
        var passVal = passInput ? passInput.value : '';
        if (useEnc && typeof NS.Crypto !== 'undefined' && NS.Crypto.supported()) {
          NS.Crypto.encryptToken(pay, passVal).then(function (enc2) {
            var area = document.getElementById('share-link-area');
            if (!enc2.ok) {
              if (area) area.innerHTML = '<div class="inline-alert inline-alert--error" style="margin-top:0;"><span>' + esc(enc2.message || enc2.error) + '</span></div>';
              return;
            }
            Storage.recordExportEvent(ep6, 'link');
            persistProjects();
            state.exportShareUrl = enc2.url;
            if (area) {
              area.innerHTML = '<div class="share-link-box">' +
                '<input type="text" class="share-link-input" id="share-url-field" readonly value="' + escapeAttr(enc2.url) + '" aria-label="Encrypted shareable brief URL" />' +
                '<div class="row-gap-sm" style="flex-wrap:nowrap;flex-shrink:0;">' +
                  '<button type="button" class="btn btn--secondary btn--xs" data-action="copy-modal-share">Copy link</button>' +
                  '<button type="button" class="btn btn--secondary btn--xs" data-action="open-modal-share">Open</button>' +
                '</div>' +
              '</div>' +
              '<p class="t-label-sm text-muted" style="margin-top:6px;">' + formatNumber(enc2.length) + ' chars · Encrypted locally (AES-256-GCM). Passphrase: <strong>' + esc(passVal) + '</strong> — share it separately from the link.</p>';
            }
            showToast('Encrypted link created', { iconName: 'lock' });
          });
          break;
        }
        Share.encode(pay).then(function (enc) {
          var area = document.getElementById('share-link-area');
          if (!enc.ok) {
            if (area) area.innerHTML = '<div class="inline-alert inline-alert--error" style="margin-top:0;"><span>' + esc(enc.error) + '</span></div>';
            return;
          }
          Storage.recordExportEvent(ep6, 'link');
          persistProjects();
          state.exportShareUrl = enc.url;
          if (area) {
            area.innerHTML = '<div class="share-link-box">' +
              '<input type="text" class="share-link-input" id="share-url-field" readonly value="' + escapeAttr(enc.url) + '" aria-label="Shareable brief URL" />' +
              '<div class="row-gap-sm" style="flex-wrap:nowrap;flex-shrink:0;">' +
                '<button type="button" class="btn btn--secondary btn--xs" data-action="copy-modal-share">Copy link</button>' +
                '<button type="button" class="btn btn--secondary btn--xs" data-action="open-modal-share">Open</button>' +
              '</div>' +
            '</div>' +
            '<p class="t-label-sm text-muted" style="margin-top:6px;">' + formatNumber(enc.length) + ' / 8,000 chars · Encoded locally (' + (enc.codec === 'd' ? 'compressed' : 'plain UTF-8') + ')</p>';
          }
          showToast('Link created', { iconName: 'link' });
        });
        break;
      }
      case 'copy-modal-share':
        if (state.exportShareUrl) copyWithFallback(state.exportShareUrl, 'Copied link');
        break;
      case 'open-modal-share':
        if (state.exportShareUrl) {
          var hashPart = '#' + state.exportShareUrl.split('#')[1];
          closeModal();
          navigate(hashPart);
        }
        break;
      case 'copy-shared-url':
        copyWithFallback(state.sharedUrl || global.location.href, 'Copied link');
        break;
      case 'print-shared':
        if (state.sharedPayload) printBriefFromPayload(state.sharedPayload);
        break;

      /* Settings */
      case 'settings-nav': {
        var secId = target.getAttribute('data-section');
        state.settingsSection = secId;
        document.querySelectorAll('.settings-subnav-link').forEach(function (l) {
          l.classList.toggle('is-active', l.getAttribute('data-section') === secId);
        });
        var sEl = document.getElementById(secId);
        if (sEl) sEl.scrollIntoView({ behavior: state.settings.reduceMotion ? 'auto' : 'smooth', block: 'start' });
        break;
      }
      case 'set-theme': {
        var nextTheme = target.getAttribute('data-theme');
        if (nextTheme === 'light' || nextTheme === 'dark' || nextTheme === 'system') {
          pulseThemeTransition();
          state.settings.theme = nextTheme;
          Storage.saveSettings(state.settings);
          applySettings();
          showToast('Appearance: ' + nextTheme.charAt(0).toUpperCase() + nextTheme.slice(1), { duration: 1800 });
          render();
        }
        break;
      }
      case 'set-ambient-video': {
        var nextBg = target.getAttribute('data-bg-mode');
        if (nextBg === 'everywhere' || nextBg === 'signin' || nextBg === 'off') {
          state.settings.ambientVideo = nextBg;
          Storage.saveSettings(state.settings);
          applySettings();
          var bgLabel = nextBg === 'everywhere' ? 'Everywhere' : (nextBg === 'signin' ? 'Sign-in only' : 'Off');
          showToast('Ambient background: ' + bgLabel, { duration: 1800 });
          render();
        }
        break;
      }
      case 'export-backup-json': {
        var stamp = new Date().toISOString().slice(0, 10);
        var jsonStr = Storage.buildBackupJson(state.projects);
        Export.downloadJson('briefready-backup-' + stamp + '.json', jsonStr);
        if (proj) {
          Storage.recordExportEvent(proj, 'backup');
          persistProjects();
        }
        showToast('Downloaded local backup (.json)');
        break;
      }
      case 'toggle-reduce-motion':
        state.settings.reduceMotion = !state.settings.reduceMotion;
        Storage.saveSettings(state.settings);
        applySettings();
        showToast(state.settings.reduceMotion ? 'Reduced motion enabled' : 'Reduced motion disabled', { duration: 1800 });
        render();
        break;
      case 'open-clear-confirm':
        openClearConfirmModal();
        break;
      case 'confirm-clear-all':
        state.projects = [];
        state.lastScan = null;
        Storage.clearProjects();
        Storage.saveLastScan(null);
        invalidateCache();
        closeModal();
        showToast('All saved requests deleted', { tone: 'paper', iconName: 'delete' });
        render();
        break;
      case 'restore-seeds':
        state.projects = Storage.resetSeedProjects();
        invalidateCache();
        showToast('Restored 5 sample requests');
        render();
        break;
      case 'trigger-install':
        if (state.deferredInstallPrompt) {
          state.deferredInstallPrompt.prompt();
          state.deferredInstallPrompt = null;
        } else {
          openInstallGuideModal();
        }
        break;
      case 'open-how-it-decides':
        openHowItDecidesModal();
        break;

      /* System States demos */
      case 'demo-retry-toast':
        showToast('Re-analysis check passed — no formatting errors found');
        break;
      case 'toggle-offline-sim':
        state.offlineSimulated = !state.offlineSimulated;
        updateOfflineBanner();
        render();
        break;
      case 'demo-copy-blocked':
        openCopyFallbackModal('Project brief: Bakery website [DRAFT]\n\n1. How many pages or screens should the site have?\n2. What is the real deadline behind \'ASAP\'?');
        break;
      case 'demo-toast': {
        var tType = target.getAttribute('data-toast');
        if (tType === 'copied') showToast('Copied link', { tone: 'paper', iconName: 'check_circle' });
        else if (tType === 'created') showToast('Link created', { tone: 'paper', iconName: 'link' });
        else showToast('Request deleted', {
          tone: 'paper',
          iconName: 'delete',
          actionLabel: 'Undo',
          onAction: function () { showToast('Undo triggered (demo)', { duration: 1800 }); }
        });
        break;
      }
    }
  });

  /* Encrypted backup restore (dynamic file input in Settings) */
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || el.id !== 'enc-backup-file') return;
    var file = el.files && el.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      state.pendingBackupBlob = String(reader.result || '');
      openBackupUnlock();
    };
    reader.onerror = function () { showToast('Could not read that file.'); };
    reader.readAsText(file);
  });

  /* Checkbox Change Delegation (Questions include + Deliverables checklist) */
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var action = el.getAttribute('data-action');
    if (!action || !currentRoute || !currentRoute.id) return;
    var proj = getProject(currentRoute.id);
    if (!proj) return;

    if (action === 'toggle-q-include') {
      var qid = el.getAttribute('data-q-id');
      proj.excludedQuestionIds = proj.excludedQuestionIds || [];
      if (el.checked) {
        proj.excludedQuestionIds = proj.excludedQuestionIds.filter(function (id) { return id !== qid; });
      } else if (proj.excludedQuestionIds.indexOf(qid) === -1) {
        proj.excludedQuestionIds.push(qid);
      }
      persistProjects();
      render();
    } else if (action === 'toggle-checklist') {
      var itemId = el.getAttribute('data-item-id');
      proj.checklistOverrides = proj.checklistOverrides || {};
      proj.checklistOverrides[itemId] = el.checked;
      persistProjects();
      render();
    }
  });

  /* .txt Local File Upload (UTF-8 TextDecoder with strict validation) */
  var txtInput = document.getElementById('global-txt-input');
  if (txtInput) {
    txtInput.addEventListener('change', function () {
      var file = txtInput.files && txtInput.files[0];
      if (!file) return;
      if (!/\.txt$/i.test(file.name) && file.type && file.type !== 'text/plain') {
        state.composerError = 'Unsupported file type. Please choose a plain UTF-8 .txt file.';
        render();
        return;
      }
      if (file.size > 500 * 1024) {
        state.composerError = 'That file is too large (max ' + formatNumber(Analyzer.MAX_CHARS) + ' characters). Trim it and try again.';
        render();
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var decoded = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(reader.result));
          if (decoded.length > Analyzer.MAX_CHARS) {
            state.composerText = decoded;
            state.composerIsExample = false;
            state.composerSource = 'Imported · ' + file.name;
            state.composerError = 'Imported file has ' + formatNumber(decoded.length) + ' characters (max ' + formatNumber(Analyzer.MAX_CHARS) + '). Trim it before analysing.';
            render();
            return;
          }
          state.composerText = decoded;
          state.composerIsExample = false;
          state.composerSource = 'Imported · ' + file.name;
          state.composerError = null;
          render();
          showToast('Imported ' + file.name + ' (' + formatNumber(decoded.length) + ' chars)');
        } catch (err) {
          state.composerError = 'That text could not be read as valid UTF-8. Remove special formatting and try again.';
          render();
        }
      };
      reader.onerror = function () {
        state.composerError = 'Could not read that file from your device.';
        render();
      };
      reader.readAsArrayBuffer(file);
    });
  }

  /* Global Keyboard Shortcuts (Tab focus trap, Escape, Ctrl+Z/Y on Brief, Enter/Space on reply question tags) */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') {
      if (state.activeModal) {
        trapFocusInContainer(e, document.getElementById('modal-host'));
        return;
      }
      if (state.activeDrawer) {
        trapFocusInContainer(e, document.getElementById('drawer-host'));
        return;
      }
      if (document.body.classList.contains('nav-open')) {
        var sidebarEl = document.querySelector('.sidebar');
        if (sidebarEl) {
          trapFocusInContainer(e, sidebarEl);
          return;
        }
      }
    }
    if (e.key === 'Escape') {
      if (state.activeModal) { closeModal(); return; }
      if (state.activeDrawer) { closeDrawer(); return; }
      if (state.userMenuOpen) { state.userMenuOpen = false; render(); return; }
      if (state.replyPresetMenuOpen) { state.replyPresetMenuOpen = false; render(); return; }
      if (document.body.classList.contains('nav-open')) { closeMobileNav(); return; }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute && e.target.getAttribute('data-action') === 'toggle-reply-link') {
      e.preventDefault();
      e.target.click();
    }
    if (currentRoute && currentRoute.name === 'project' && currentRoute.tab === 'brief' && !state.editingPillKey && !state.activeModal) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoBriefEdit(currentRoute.id);
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redoBriefEdit(currentRoute.id);
      }
    }
  });

  /* Offline banner dismiss button & online/offline listeners */
  var offlineDismiss = document.getElementById('offline-banner-dismiss');
  if (offlineDismiss) {
    offlineDismiss.addEventListener('click', function () {
      state.offlineSimulated = false;
      updateOfflineBanner();
      if (currentRoute && currentRoute.name === 'states') render();
    });
  }

  /* Cross-tab localStorage conflict banner (backendschema.md §7 / FR-15) */
  function updateSyncBanner() {
    var sb = document.getElementById('sync-banner');
    if (sb) sb.hidden = !state.crossTabConflict;
  }

  Storage.onExternalChange(function (info) {
    state.crossTabConflict = info || { at: Date.now() };
    updateSyncBanner();
  });

  var syncReloadBtn = document.getElementById('sync-banner-reload');
  if (syncReloadBtn) {
    syncReloadBtn.addEventListener('click', function () {
      state.projects = Storage.loadProjects();
      state.crossTabConflict = null;
      invalidateCache();
      updateSyncBanner();
      render();
      showToast('Reloaded latest data from another tab');
    });
  }
  var syncKeepBtn = document.getElementById('sync-banner-keep');
  if (syncKeepBtn) {
    syncKeepBtn.addEventListener('click', function () {
      state.crossTabConflict = null;
      updateSyncBanner();
      showToast('Kept this tab’s version in memory');
    });
  }

  /* Live OS theme listener when Appearance === 'system' */
  try {
    var darkMql = global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)');
    if (darkMql && typeof darkMql.addEventListener === 'function') {
      darkMql.addEventListener('change', function () {
        if ((state.settings.theme || 'light') === 'system') applySettings();
      });
    }
  } catch (e) { /* ignore */ }

  /* Versioned offline app-shell Service Worker registration (HTTPS / localhost only) */
  (function registerServiceWorker() {
    var proto = global.location && global.location.protocol;
    if (proto === 'file:') {
      state.swStatus = 'file-protocol';
      return;
    }
    if ((proto !== 'https:' && proto !== 'http:') || !('serviceWorker' in navigator)) {
      state.swStatus = 'unsupported';
      return;
    }
    state.swStatus = navigator.serviceWorker.controller ? 'active' : 'installing';
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function (reg) {
      if (reg.active) {
        state.swStatus = 'active';
        if (currentRoute && currentRoute.name === 'settings') render();
      }
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed') {
            if (navigator.serviceWorker.controller) {
              showToast('App update ready — reload to use latest version', { duration: 4500 });
            } else {
              state.swStatus = 'active';
              if (currentRoute && currentRoute.name === 'settings') render();
            }
          } else if (nw.state === 'activated') {
            state.swStatus = 'active';
            if (currentRoute && currentRoute.name === 'settings') render();
          }
        });
      });
    }).catch(function () {
      state.swStatus = 'unsupported';
    });
  })();

  global.addEventListener('online', updateOfflineBanner);
  global.addEventListener('offline', updateOfflineBanner);

  global.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });

  global.addEventListener('hashchange', function () {
    closeMobileNav();
    closeDrawer();
    closeModal();
    render();
    global.scrollTo(0, 0);
  });

  /* Ambient looping background video lifecycle (battery, Safari fallback, reduce-motion) */
  (function initAmbientVideo() {
    var video = document.getElementById('br-ambient-video');
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.playbackRate = 0.85; // Calm studio breeze tempo (~11.8s seamless cycle)
    var sources = video.querySelectorAll('source');
    if (sources.length >= 2 && typeof video.canPlayType === 'function') {
      var webmOk = video.canPlayType('video/webm; codecs="vp9"');
      var mp4Ok = video.canPlayType('video/mp4; codecs="avc1.4D401E"');
      if (!webmOk && mp4Ok) {
        video.src = sources[1].getAttribute('src');
      }
    }
    function unlockAutoplayOnce() {
      syncAmbientVideo();
      global.removeEventListener('pointerdown', unlockAutoplayOnce, true);
    }
    global.addEventListener('pointerdown', unlockAutoplayOnce, true);
    document.addEventListener('visibilitychange', syncAmbientVideo);
    video.addEventListener('loadeddata', syncAmbientVideo);
    try {
      var rmMql = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)');
      if (rmMql && typeof rmMql.addEventListener === 'function') {
        rmMql.addEventListener('change', syncAmbientVideo);
      }
    } catch (e) { /* ignore */ }
  })();

  /* Boot */
  applySettings();
  if (Storage.isEncrypted()) openVaultUnlock();
  render();
})(window);
