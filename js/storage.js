/* ==========================================================================
   BriefReady — Validated Browser-Local Persistence Adapter
   Per-project versioned keys (briefready:v1:project:<id> + briefready:v1:index),
   legacy migration, future-version refusal, corrupt JSON recovery backup,
   cross-tab revision conflict detection, and honest failure reporting.
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};

  var SCHEMA_VERSION = 1;
  var PROJECT_PREFIX = 'briefready:v1:project:';
  var KEYS = {
    INDEX: 'briefready:v1:index',
    LEGACY_PROJECTS: 'briefready_projects_v1',
    SESSION: 'briefready_session_v1',
    SETTINGS: 'briefready_settings_v1',
    WELCOME: 'briefready_welcome_seen_v1',
    LAST_SCAN: 'briefready_last_radar_v1'
  };

  var DEFAULT_SETTINGS = {
    reduceMotion: false,
    textSize: 17,
    theme: 'light',
    ambientVideo: 'everywhere'
  };

  var memoryFallback = {};
  var storageOk = true;
  var lastStorageError = null;
  var lastSaveState = 'idle'; // 'idle' | 'saved' | 'memory-only' | 'error'
  var lastSavedAt = null;
  var recoveryInfo = null;    // { reason, rawEntries: [{ key, raw }], version? }
  var knownIndexRev = 0;
  var ownWriteFlag = false;

  function generateId(prefix) {
    var base = '';
    try {
      if (global.crypto && typeof global.crypto.randomUUID === 'function') {
        base = global.crypto.randomUUID().slice(0, 12);
      }
    } catch (e) { /* fallback */ }
    if (!base) {
      base = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    }
    return prefix ? (prefix + '-' + base) : base;
  }

  function getStore() {
    try {
      return global.localStorage || null;
    } catch (e) {
      return null;
    }
  }

  function testStorage() {
    try {
      var st = getStore();
      if (!st) throw new Error('No localStorage');
      var probe = '__br_probe__';
      st.setItem(probe, '1');
      st.removeItem(probe);
      storageOk = true;
      lastStorageError = null;
      return true;
    } catch (err) {
      storageOk = false;
      lastSaveState = 'memory-only';
      lastStorageError = 'Local storage is unavailable in this browser context. Changes stay in memory until refresh.';
      return false;
    }
  }

  function classifyWriteError(err) {
    if (err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014)) {
      return 'Browser storage is full. Export your brief or delete older requests.';
    }
    if (err && err.name === 'SecurityError') {
      return 'Browser blocked local storage access. Data remains in memory for this session.';
    }
    return 'Could not save on this device. Copy or export before closing.';
  }

  function safeReadRaw(key) {
    try {
      var st = getStore();
      if (!st) return null;
      return st.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function safeRead(key, fallback) {
    try {
      var raw = safeReadRaw(key);
      if (raw === null) {
        return Object.prototype.hasOwnProperty.call(memoryFallback, key) ? memoryFallback[key] : fallback;
      }
      return JSON.parse(raw);
    } catch (err) {
      if (Object.prototype.hasOwnProperty.call(memoryFallback, key)) {
        return memoryFallback[key];
      }
      return fallback;
    }
  }

  function safeWrite(key, value) {
    memoryFallback[key] = value;
    try {
      var st = getStore();
      if (!st) throw new Error('Storage unavailable');
      ownWriteFlag = true;
      st.setItem(key, JSON.stringify(value));
      ownWriteFlag = false;
      storageOk = true;
      lastStorageError = null;
      return { ok: true };
    } catch (err) {
      ownWriteFlag = false;
      storageOk = false;
      lastSaveState = 'error';
      lastStorageError = classifyWriteError(err);
      return { ok: false, error: lastStorageError };
    }
  }

  function safeRemove(key) {
    delete memoryFallback[key];
    try {
      var st = getStore();
      if (st) {
        ownWriteFlag = true;
        st.removeItem(key);
        ownWriteFlag = false;
      }
      return { ok: true };
    } catch (err) {
      ownWriteFlag = false;
      return { ok: false, error: 'Could not clear browser storage key.' };
    }
  }

  function listOwnProjectKeys() {
    var keys = [];
    try {
      var st = getStore();
      if (!st) return keys;
      for (var i = 0; i < st.length; i++) {
        var k = st.key(i);
        if (k && k.indexOf(PROJECT_PREFIX) === 0) keys.push(k);
      }
    } catch (err) {
      // storage blocked
    }
    return keys;
  }

  function validateProjectRecord(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, reason: 'not-object' };
    if (typeof p.schemaVersion === 'number' && p.schemaVersion > SCHEMA_VERSION) {
      return { ok: false, reason: 'future-version', version: p.schemaVersion };
    }
    if (typeof p.id !== 'string' || !p.id.trim() || p.id.length > 160) return { ok: false, reason: 'invalid-id' };
    if (typeof p.requestText !== 'string') return { ok: false, reason: 'invalid-request' };
    if (p.replies !== undefined && !Array.isArray(p.replies)) return { ok: false, reason: 'invalid-replies' };
    if (p.analyses !== undefined && !Array.isArray(p.analyses)) return { ok: false, reason: 'invalid-analyses' };
    if (p.exportEvents !== undefined && !Array.isArray(p.exportEvents)) return { ok: false, reason: 'invalid-events' };
    return { ok: true };
  }

  /* ---- Revision timeline (R3): every project keeps a versions[] chain ---- */
  function normalizeDrift(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 60).map(function (d) {
      return {
        topic: String((d && d.topic) || '').slice(0, 80),
        status: String((d && d.status) || '').slice(0, 24),
        note: String((d && d.note) || '').slice(0, 200),
        baseValue: String((d && d.baseValue) || '').slice(0, 160),
        baseQuote: String((d && d.baseQuote) || '').slice(0, 240),
        newQuote: String((d && d.newQuote) || '').slice(0, 240)
      };
    });
  }

  function normalizeVersions(p) {
    var out = [];
    if (p && Array.isArray(p.versions)) {
      for (var i = 0; i < p.versions.length; i++) {
        var v = p.versions[i];
        if (!v || typeof v !== 'object') continue;
        var msg = typeof v.requestText === 'string' ? v.requestText : (typeof v.messageText === 'string' ? v.messageText : '');
        if (!msg.trim()) continue;
        var src = String(v.source || '').slice(0, 20);
        if (src !== 'request' && src !== 'client_reply') src = (out.length === 0 ? 'request' : 'client_reply');
        out.push({
          id: String(v.id || ('v' + (out.length + 1))).slice(0, 48),
          label: String(v.label || ('v' + (out.length + 1))).slice(0, 40),
          ts: typeof v.ts === 'number' ? v.ts : Date.now(),
          requestText: msg.slice(0, 50000),
          source: src,
          replyId: typeof v.replyId === 'string' && v.replyId ? v.replyId.slice(0, 60) : null,
          score: typeof v.score === 'number' ? Math.max(0, Math.min(9, v.score)) : null,
          budget: String(v.budget || '').slice(0, 80),
          deadline: String(v.deadline || '').slice(0, 80),
          drift: normalizeDrift(v.drift)
        });
      }
    }
    if (!out.length && p && typeof p.requestText === 'string' && p.requestText.trim()) {
      out.push({
        id: 'v1', label: 'v1', ts: typeof p.ts === 'number' ? p.ts : Date.now(),
        requestText: String(p.requestText).slice(0, 50000),
        source: 'request', replyId: null, score: null, budget: '', deadline: '', drift: []
      });
    }
    return out;
  }

  /* Add a revision version. Idempotent: a given replyId never creates two versions. */
  function addVersion(project, entry) {
    if (!project) return { ok: false, error: 'No project.' };
    entry = entry || {};
    var versions = normalizeVersions(project).slice();
    var replyId = typeof entry.replyId === 'string' && entry.replyId ? entry.replyId.slice(0, 60) : null;
    if (replyId) {
      for (var i = 0; i < versions.length; i++) {
        if (versions[i].replyId === replyId) {
          return { ok: false, error: 'duplicate', label: versions[i].label, versions: versions };
        }
      }
    }
    var msg = String(entry.requestText || entry.messageText || '').slice(0, 50000);
    if (!msg.trim()) return { ok: false, error: 'empty', versions: versions };
    var label = 'v' + (versions.length + 1);
    var src = entry.source === 'request' ? 'request' : (entry.source === 'client_reply' ? 'client_reply' : (versions.length === 0 ? 'request' : 'client_reply'));
    versions.push({
      id: label + '-' + Date.now().toString(36),
      label: label,
      ts: typeof entry.ts === 'number' ? entry.ts : Date.now(),
      requestText: msg,
      source: src,
      replyId: replyId,
      score: typeof entry.score === 'number' ? Math.max(0, Math.min(9, entry.score)) : null,
      budget: String(entry.budget || '').slice(0, 80),
      deadline: String(entry.deadline || '').slice(0, 80),
      drift: normalizeDrift(entry.drift)
    });
    project.versions = versions;
    return { ok: true, label: label, versions: versions };
  }

  function normalizeProjectRecord(p) {
    var out = Object.assign({}, p);
    out.schemaVersion = SCHEMA_VERSION;
    out.versions = normalizeVersions(p);
    if (typeof out.revision !== 'number' || out.revision < 1) out.revision = 1;
    if (typeof out.title !== 'string' || !out.title.trim()) out.title = 'Untitled project';
    if (!Array.isArray(out.replies)) out.replies = [];
    if (!out.resolutions || typeof out.resolutions !== 'object') out.resolutions = {};
    if (!out.draftEdits || typeof out.draftEdits !== 'object') out.draftEdits = {};
    if (!Array.isArray(out.analyses)) out.analyses = [];
    if (!Array.isArray(out.exportEvents)) out.exportEvents = [];
    if (!out.createdAt) out.createdAt = new Date().toISOString();
    if (!out.updatedAt) out.updatedAt = out.createdAt;
    return out;
  }

  function recordRecoveryIssue(reason, key, raw, version) {
    if (!recoveryInfo) {
      recoveryInfo = { reason: reason, version: version || null, rawEntries: [] };
    }
    if (reason === 'future-version') {
      recoveryInfo.reason = 'future-version';
      recoveryInfo.version = version || recoveryInfo.version;
    }
    recoveryInfo.rawEntries.push({ key: key, raw: raw });
  }

  function buildIndexPayload(projects, rev) {
    return {
      schemaVersion: SCHEMA_VERSION,
      revision: rev,
      updatedAt: new Date().toISOString(),
      items: projects.map(function (p) {
        return {
          id: p.id,
          title: p.title,
          updatedAt: p.updatedAt || new Date().toISOString(),
          revision: p.revision || 1
        };
      })
    };
  }

  /* ---- At-rest encryption (opt-in vault) ----
     When enabled, projects are stored only as an AES-GCM sealed blob in
     localStorage (no plaintext on disk). The passphrase-derived key is cached
     in memory after unlock; localStorage itself is never given the key. */
  var vaultList = null;   // decrypted cache (encrypted mode)
  var vaultPass = null;   // in-memory passphrase (never persisted)

  function isEncrypted() {
    try { return !!safeGetRaw('briefready:v1:enc'); }
    catch (e) { return false; }
  }
  function safeGetRaw(k) {
    var st = getStore();
    if (!st) return null;
    try { return st.getItem(k); } catch (e) { return null; }
  }

  async function sealVault(list, pass) {
    if (!NS.Crypto || !NS.Crypto.seal) return false;
    var res = await NS.Crypto.seal({ v: 1, projects: list }, pass);
    if (!res.ok) return false;
    var st = getStore();
    if (!st) return false;
    try { st.setItem('briefready:v1:vault', res.blob); st.setItem('briefready:v1:enc', '1'); return true; }
    catch (e) { return false; }
  }

  async function openVault(pass) {
    var st = getStore();
    var blob = st ? safeGetRaw('briefready:v1:vault') : null;
    if (!blob) return null;
    if (!NS.Crypto || !NS.Crypto.unseal) return null;
    var res = await NS.Crypto.unseal(blob, pass);
    if (!res.ok || !res.value || !Array.isArray(res.value.projects)) return null;
    vaultPass = pass;
    vaultList = res.value.projects.map(normalizeProjectRecord);
    return vaultList;
  }

  /* Enable encryption: seal current projects, drop plaintext keys. */
  async function enableEncryption(pass) {
    var list = loadProjects();
    var ok = await sealVault(list, pass);
    if (!ok) return { ok: false };
    vaultPass = pass;
    vaultList = list;
    // remove plaintext per-project keys + index
    try {
      var st = getStore();
      if (st) {
        var keys = [];
        for (var i = 0; i < st.length; i++) {
          var k = st.key(i);
          if (k && (k.indexOf(PROJECT_PREFIX) === 0 || k === KEYS.INDEX)) keys.push(k);
        }
        keys.forEach(function (k) { st.removeItem(k); });
      }
    } catch (e) {}
    return { ok: true };
  }

  /* Disable encryption: write plaintext back, clear the vault. */
  function disableEncryption(pass) {
    var list = vaultList || [];
    vaultPass = null; vaultList = null;
    try {
      var st = getStore();
      if (st) { st.removeItem('briefready:v1:vault'); st.removeItem('briefready:v1:enc'); }
    } catch (e) {}
    saveProjects(list);
    return { ok: true };
  }

  function saveProjects(projects) {
    // Refuse overwriting storage if an unknown future schema was detected until user explicitly exports/clears
    if (recoveryInfo && recoveryInfo.reason === 'future-version') {
      lastSaveState = 'error';
      lastStorageError = 'Newer data schema (v' + recoveryInfo.version + ') detected on this device. Automatic overwrite was skipped to protect your data — export a raw backup in Settings.';
      return { ok: false, error: lastStorageError, code: 'FUTURE_VERSION' };
    }

    var list = Array.isArray(projects) ? projects : [];
    // Encrypted mode: keep plaintext in memory, seal to localStorage.
    if (isEncrypted() && vaultPass) {
      vaultList = list.map(function (p) { return normalizeProjectRecord(p); });
      var sealing = sealVault(vaultList, vaultPass);
      lastSaveState = 'saved';
      return { ok: true, encrypted: true, sealed: sealing };
    }
    var normalized = list.map(function (p) {
      var n = normalizeProjectRecord(p);
      n.revision = (typeof p.revision === 'number' ? p.revision : 0) + 1;
      n.updatedAt = new Date().toISOString();
      p.schemaVersion = n.schemaVersion;
      p.revision = n.revision;
      p.updatedAt = n.updatedAt;
      return n;
    });

    memoryFallback[KEYS.INDEX] = normalized;

    var st = getStore();
    if (!st) {
      storageOk = false;
      lastSaveState = 'memory-only';
      lastStorageError = 'Local storage is unavailable. Changes stay in memory until refresh.';
      return { ok: false, error: lastStorageError };
    }

    // Step 1: Write each project record FIRST (per backendschema.md §1)
    var activeKeys = {};
    try {
      ownWriteFlag = true;
      for (var i = 0; i < normalized.length; i++) {
        var proj = normalized[i];
        var key = PROJECT_PREFIX + proj.id;
        activeKeys[key] = true;
        st.setItem(key, JSON.stringify(proj));
      }
      // Step 2: Remove deleted BriefReady project keys only
      var existing = listOwnProjectKeys();
      for (var j = 0; j < existing.length; j++) {
        if (!activeKeys[existing[j]]) {
          st.removeItem(existing[j]);
        }
      }
    } catch (err) {
      ownWriteFlag = false;
      storageOk = false;
      lastSaveState = 'error';
      lastStorageError = classifyWriteError(err);
      return { ok: false, error: lastStorageError, partial: true };
    }

    // Step 3: Update index AFTER project writes succeed
    var nextRev = knownIndexRev + 1;
    try {
      st.setItem(KEYS.INDEX, JSON.stringify(buildIndexPayload(normalized, nextRev)));
      ownWriteFlag = false;
      knownIndexRev = nextRev;
      storageOk = true;
      lastStorageError = null;
      lastSaveState = 'saved';
      lastSavedAt = new Date().toISOString();
      return { ok: true, revision: nextRev };
    } catch (err2) {
      ownWriteFlag = false;
      storageOk = false;
      lastSaveState = 'error';
      lastStorageError = 'Project written, but index update failed (' + classifyWriteError(err2) + '). Reloading will reconcile automatically.';
      return { ok: false, error: lastStorageError, partialIndex: true };
    }
  }

  function loadProjects() {
    recoveryInfo = null;
    // Encrypted mode: serve the in-memory (decrypted) list; empty until unlocked.
    if (isEncrypted()) {
      return Array.isArray(vaultList) ? vaultList : [];
    }
    var st = getStore();
    if (!st) {
      storageOk = false;
      lastSaveState = 'memory-only';
      if (Array.isArray(memoryFallback[KEYS.INDEX])) return memoryFallback[KEYS.INDEX];
      var memSeeds = NS.Data ? NS.Data.createSeedProjects().map(normalizeProjectRecord) : [];
      memoryFallback[KEYS.INDEX] = memSeeds;
      return memSeeds;
    }

    // 1. Inspect index if present
    var rawIndex = safeReadRaw(KEYS.INDEX);
    var parsedIndex = null;
    var indexOrder = [];
    if (rawIndex !== null) {
      try {
        parsedIndex = JSON.parse(rawIndex);
        if (parsedIndex && typeof parsedIndex.schemaVersion === 'number' && parsedIndex.schemaVersion > SCHEMA_VERSION) {
          recordRecoveryIssue('future-version', KEYS.INDEX, rawIndex, parsedIndex.schemaVersion);
          lastSaveState = 'error';
          lastStorageError = 'Saved history uses unsupported schema version ' + parsedIndex.schemaVersion + '. Kept intact — export backup in Settings.';
          return [];
        }
        if (parsedIndex && typeof parsedIndex.revision === 'number') {
          knownIndexRev = parsedIndex.revision;
        }
        if (parsedIndex && Array.isArray(parsedIndex.items)) {
          indexOrder = parsedIndex.items.map(function (it) { return it && it.id; }).filter(Boolean);
        }
      } catch (err) {
        recordRecoveryIssue('corrupt-index', KEYS.INDEX, rawIndex);
      }
    }

    // 2. Scan own project keys (reconciles partial index writes automatically!)
    var projKeys = listOwnProjectKeys();
    var hasV1Store = (rawIndex !== null) || projKeys.length > 0;

    if (hasV1Store) {
      var byId = {};
      var reconciled = false;
      for (var i = 0; i < projKeys.length; i++) {
        var pk = projKeys[i];
        var rawP = safeReadRaw(pk);
        if (rawP === null) continue;
        try {
          var parsedP = JSON.parse(rawP);
          var check = validateProjectRecord(parsedP);
          if (!check.ok) {
            recordRecoveryIssue(check.reason, pk, rawP, check.version);
            continue;
          }
          byId[parsedP.id] = normalizeProjectRecord(parsedP);
        } catch (errP) {
          recordRecoveryIssue('corrupt-project', pk, rawP);
        }
      }

      // Preserve index order first, then append any reconciled orphan project keys
      var loaded = [];
      var seen = {};
      indexOrder.forEach(function (id) {
        if (byId[id] && !seen[id]) {
          loaded.push(byId[id]);
          seen[id] = true;
        } else if (!byId[id]) {
          reconciled = true;
        }
      });
      Object.keys(byId).forEach(function (id) {
        if (!seen[id]) {
          loaded.push(byId[id]);
          seen[id] = true;
          reconciled = true;
        }
      });

      // Reconcile index quietly if an orphan project key was recovered (and no future-version issue)
      if (reconciled && (!recoveryInfo || recoveryInfo.reason !== 'future-version')) {
        try {
          knownIndexRev += 1;
          st.setItem(KEYS.INDEX, JSON.stringify(buildIndexPayload(loaded, knownIndexRev)));
        } catch (eRec) { /* keep working in memory */ }
      }

      if (recoveryInfo) {
        lastSaveState = 'error';
        lastStorageError = recoveryInfo.reason === 'future-version'
          ? 'Newer schema version (v' + recoveryInfo.version + ') found in local storage. Automatic overwrite prevented.'
          : 'Some saved browser records could not be parsed. Raw data was preserved for export in Settings.';
      } else {
        lastSaveState = 'saved';
      }
      return loaded;
    }

    // 3. Migrate legacy single-key array (briefready_projects_v1) seamlessly if present
    var legacyRaw = safeReadRaw(KEYS.LEGACY_PROJECTS);
    if (legacyRaw !== null) {
      try {
        var legacyParsed = JSON.parse(legacyRaw);
        if (Array.isArray(legacyParsed)) {
          var migrated = [];
          legacyParsed.forEach(function (item) {
            var ck = validateProjectRecord(item);
            if (ck.ok) migrated.push(normalizeProjectRecord(item));
          });
          var res = saveProjects(migrated);
          if (res.ok) safeRemove(KEYS.LEGACY_PROJECTS);
          return migrated;
        }
      } catch (errLeg) {
        recordRecoveryIssue('corrupt-legacy', KEYS.LEGACY_PROJECTS, legacyRaw);
      }
    }

    // 4. First-ever visit: seed demo requests
    var seeds = NS.Data ? NS.Data.createSeedProjects().map(normalizeProjectRecord) : [];
    saveProjects(seeds);
    return seeds;
  }

  function clearProjects() {
    recoveryInfo = null;
    memoryFallback[KEYS.INDEX] = [];
    var st = getStore();
    if (!st) {
      lastSaveState = 'memory-only';
      return { ok: true };
    }
    try {
      ownWriteFlag = true;
      var keys = listOwnProjectKeys();
      for (var i = 0; i < keys.length; i++) st.removeItem(keys[i]);
      st.removeItem(KEYS.LEGACY_PROJECTS);
      knownIndexRev += 1;
      st.setItem(KEYS.INDEX, JSON.stringify(buildIndexPayload([], knownIndexRev)));
      ownWriteFlag = false;
      storageOk = true;
      lastStorageError = null;
      lastSaveState = 'saved';
      lastSavedAt = new Date().toISOString();
      return { ok: true };
    } catch (err) {
      ownWriteFlag = false;
      storageOk = false;
      lastSaveState = 'error';
      lastStorageError = classifyWriteError(err);
      return { ok: false, error: lastStorageError };
    }
  }

  function resetSeedProjects() {
    recoveryInfo = null;
    var seeds = NS.Data ? NS.Data.createSeedProjects().map(normalizeProjectRecord) : [];
    saveProjects(seeds);
    return seeds;
  }

  function recordExportEvent(project, format) {
    if (!project || typeof project !== 'object') return null;
    var allowed = ['copy', 'markdown', 'email', 'print', 'link', 'backup'];
    if (allowed.indexOf(format) === -1) return null;
    if (!Array.isArray(project.exportEvents)) project.exportEvents = [];
    var evt = {
      id: generateId('exp'),
      format: format,
      createdAt: new Date().toISOString()
    };
    project.exportEvents.push(evt);
    // Bound metadata history to most recent 50 events; never store share URL or brief text
    if (project.exportEvents.length > 50) {
      project.exportEvents = project.exportEvents.slice(-50);
    }
    return evt;
  }

  function buildBackupJson(projects) {
    var payload = {
      app: 'BriefReady',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      note: 'Local backup exported from this browser. Contains client text — store securely.',
      projects: Array.isArray(projects) ? projects : []
    };
    if (recoveryInfo && recoveryInfo.rawEntries && recoveryInfo.rawEntries.length > 0) {
      payload.unparsedRawRecords = recoveryInfo.rawEntries;
    }
    return JSON.stringify(payload, null, 2);
  }

  function onExternalChange(callback) {
    if (typeof global.addEventListener !== 'function' || typeof callback !== 'function') {
      return function () {};
    }
    var handler = function (evt) {
      if (ownWriteFlag) return;
      if (!evt || (evt.key !== KEYS.INDEX && (!evt.key || evt.key.indexOf(PROJECT_PREFIX) !== 0))) return;
      var remoteRev = null;
      if (evt.key === KEYS.INDEX && evt.newValue) {
        try {
          var parsed = JSON.parse(evt.newValue);
          if (parsed && typeof parsed.revision === 'number') {
            remoteRev = parsed.revision;
            if (remoteRev === knownIndexRev) return;
          }
        } catch (e) { /* notify anyway */ }
      }
      callback({ key: evt.key, remoteRevision: remoteRev, localRevision: knownIndexRev });
    };
    global.addEventListener('storage', handler);
    return function () {
      global.removeEventListener('storage', handler);
    };
  }

  function loadSession() {
    var s = safeRead(KEYS.SESSION, null);
    if (s && typeof s === 'object' && typeof s.name === 'string') return s;
    return null;
  }

  function saveSession(session) {
    return safeWrite(KEYS.SESSION, session);
  }

  function clearSession() {
    return safeRemove(KEYS.SESSION);
  }

  function loadSettings() {
    var s = safeRead(KEYS.SETTINGS, null);
    if (!s || typeof s !== 'object') return Object.assign({}, DEFAULT_SETTINGS);
    var size = parseInt(s.textSize, 10);
    if (isNaN(size) || size < 14 || size > 22) size = DEFAULT_SETTINGS.textSize;
    var theme = (s.theme === 'dark' || s.theme === 'system' || s.theme === 'light') ? s.theme : 'light';
    var ambientVideo = (s.ambientVideo === 'everywhere' || s.ambientVideo === 'signin' || s.ambientVideo === 'off') ? s.ambientVideo : 'everywhere';
    return {
      reduceMotion: Boolean(s.reduceMotion),
      textSize: size,
      theme: theme,
      ambientVideo: ambientVideo
    };
  }

  function saveSettings(settings) {
    return safeWrite(KEYS.SETTINGS, settings);
  }

  function hasSeenWelcome() {
    return Boolean(safeRead(KEYS.WELCOME, false));
  }

  function setSeenWelcome(val) {
    return safeWrite(KEYS.WELCOME, Boolean(val));
  }

  function loadLastScan() {
    return safeRead(KEYS.LAST_SCAN, null);
  }

  function saveLastScan(scan) {
    return safeWrite(KEYS.LAST_SCAN, scan);
  }

  testStorage();

  NS.Storage = {
    isEncrypted: isEncrypted,
    enableEncryption: enableEncryption,
    disableEncryption: disableEncryption,
    openVault: openVault,
    addVersion: addVersion,
    normalizeVersions: normalizeVersions,
    SCHEMA_VERSION: SCHEMA_VERSION,
    PROJECT_PREFIX: PROJECT_PREFIX,
    KEYS: KEYS,
    generateId: generateId,
    isAvailable: function () { return storageOk; },
    getLastError: function () { return lastStorageError; },
    getSaveState: function () { return { state: lastSaveState, ok: storageOk, error: lastStorageError, savedAt: lastSavedAt, revision: knownIndexRev }; },
    getRecoveryInfo: function () { return recoveryInfo; },
    validateProjectRecord: validateProjectRecord,
    loadProjects: loadProjects,
    saveProjects: saveProjects,
    clearProjects: clearProjects,
    resetSeedProjects: resetSeedProjects,
    recordExportEvent: recordExportEvent,
    buildBackupJson: buildBackupJson,
    onExternalChange: onExternalChange,
    loadSession: loadSession,
    saveSession: saveSession,
    clearSession: clearSession,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    hasSeenWelcome: hasSeenWelcome,
    setSeenWelcome: setSeenWelcome,
    loadLastScan: loadLastScan,
    saveLastScan: saveLastScan
  };
})(window);
