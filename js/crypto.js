/* ==========================================================================
   BriefReady — Encrypted Share Links (#br2.e.<base64url>)
   WebCrypto AES-256-GCM with a PBKDF2-SHA256 key derived from a passphrase.
   The passphrase/key material lives only in the URL fragment or is typed by
   the recipient — it is never sent to any server and never stored.
   Format: #br2.e.<b64url( salt[16] || iv[12] || ciphertext+tag )>
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};

  var PREFIX2 = '#br2.';
  var SALT_BYTES = 16;
  var IV_BYTES = 12;
  var PBKDF2_ITERATIONS = 250000;
  var MAX_TOKEN_CHARS = 9000;

  function subtle() {
    return (global.crypto && global.crypto.subtle) ? global.crypto.subtle : null;
  }

  function isEncryptedHash(hash) {
    return typeof hash === 'string' && hash.indexOf(PREFIX2) === 0;
  }

  function bytesToBase64Url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return global.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(str) {
    if (!/^[A-Za-z0-9_-]+$/.test(str)) throw new Error('MALFORMED_TOKEN');
    var padded = str.replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) padded += '=';
    var bin = global.atob(padded);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function deriveKey(passphrase, salt) {
    var enc = new global.TextEncoder();
    return subtle().importKey('raw', enc.encode(String(passphrase)), 'PBKDF2', false, ['deriveKey'])
      .then(function (baseKey) {
        return subtle().deriveKey(
          { name: 'PBKDF2', salt: salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
          baseKey,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      });
  }

  /* Encrypt a JSON payload with a passphrase. Resolves {ok, hash, url, length}. */
  function encryptToken(payload, passphrase) {
    if (!subtle()) {
      return Promise.resolve({ ok: false, error: 'encrypted', code: 'UNSUPPORTED',
        message: 'This browser does not support WebCrypto AES. Create a plain share link instead.' });
    }
    if (!passphrase || String(passphrase).length < 6) {
      return Promise.resolve({ ok: false, error: 'passphrase', code: 'WEAK_PASSPHRASE',
        message: 'Use a passphrase of at least 6 characters.' });
    }
    var json = JSON.stringify(payload);
    var bytes = new global.TextEncoder().encode(json);
    var salt = global.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    var iv = global.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    return deriveKey(passphrase, salt).then(function (key) {
      return subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, bytes);
    }).then(function (cipherBuf) {
      var cipher = new Uint8Array(cipherBuf);
      var combined = new Uint8Array(salt.length + iv.length + cipher.length);
      combined.set(salt, 0);
      combined.set(iv, SALT_BYTES);
      combined.set(cipher, SALT_BYTES + IV_BYTES);
      var hash = PREFIX2 + 'e.' + bytesToBase64Url(combined);
      var baseUrl = global.location.href.split('#')[0];
      var full = baseUrl + hash;
      if (full.length > MAX_TOKEN_CHARS) {
        return { ok: false, error: 'Encrypted share link is too long — copy the brief as Markdown instead.', code: 'TOO_LONG', length: full.length };
      }
      return { ok: true, hash: hash, url: full, codec: 'e', length: full.length };
    });
  }

  /* Decrypt a #br2.e.<token> with a passphrase.
     Resolves {ok, payload} | {ok:false, code: NEEDS_PASSPHRASE | WRONG_PASSPHRASE | TAMPERED | UNSUPPORTED | MALFORMED} */
  function decryptToken(hash, passphrase) {
    if (!isEncryptedHash(hash)) {
      return Promise.resolve({ ok: false, code: 'MALFORMED', error: 'Not an encrypted BriefReady share link.' });
    }
    if (!subtle()) {
      return Promise.resolve({ ok: false, code: 'UNSUPPORTED', error: 'This browser cannot decrypt share links (WebCrypto unavailable).' });
    }
    if (!passphrase || !String(passphrase)) {
      return Promise.resolve({ ok: false, code: 'NEEDS_PASSPHRASE', error: 'This link is passphrase-protected.' });
    }
    var rest = hash.slice(PREFIX2.length);
    var dot = rest.indexOf('.');
    if (dot !== 1 || rest.charAt(0) !== 'e' || rest.length < 4) {
      return Promise.resolve({ ok: false, code: 'MALFORMED', error: 'Unrecognized encrypted share link format.' });
    }
    var token = rest.slice(2);
    if (!token || token.length > MAX_TOKEN_CHARS) {
      return Promise.resolve({ ok: false, code: 'MALFORMED', error: 'Encrypted share link payload is empty or too large.' });
    }
    var combined;
    try {
      combined = base64UrlToBytes(token);
    } catch (e) {
      return Promise.resolve({ ok: false, code: 'MALFORMED', error: 'Encrypted share link payload is malformed.' });
    }
    if (combined.length <= SALT_BYTES + IV_BYTES + 16) {
      return Promise.resolve({ ok: false, code: 'MALFORMED', error: 'Encrypted share link payload is truncated.' });
    }
    var salt = combined.slice(0, SALT_BYTES);
    var iv = combined.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
    var cipher = combined.slice(SALT_BYTES + IV_BYTES);
    return deriveKey(passphrase, salt).then(function (key) {
      return subtle().decrypt({ name: 'AES-GCM', iv: iv }, key, cipher);
    }).then(function (plainBuf) {
      var text = new global.TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(plainBuf));
      var parsed = JSON.parse(text);
      return { ok: true, payload: parsed };
    }).catch(function (err) {
      // AES-GCM authentication failure means wrong passphrase OR tampered payload.
      return { ok: false, code: 'WRONG_PASSPHRASE',
        error: 'Could not open this link — wrong passphrase, or the link was altered/truncated.' };
    });
  }

  /* Human-typable passphrase: 3 words + 2 digits from a small embedded list. */
  var WORDS = ['terra', 'paper', 'vivid', 'amber', 'cobalt', 'meadow', 'orbit', 'quartz',
    'harbor', 'lantern', 'maple', 'nimbus', 'onyx', 'pebble', 'quill', 'ridge',
    'saffron', 'timber', 'umber', 'velvet', 'willow', 'zephyr', 'beacon', 'cedar'];
  function generatePassphrase() {
    var rnd = global.crypto && global.crypto.getRandomValues
      ? global.crypto.getRandomValues(new Uint32Array(3))
      : [Math.floor(Math.random() * 1e9), Math.floor(Math.random() * 1e9), Math.floor(Math.random() * 1e9)];
    var w1 = WORDS[rnd[0] % WORDS.length];
    var w2 = WORDS[rnd[1] % WORDS.length];
    var n = (rnd[2] % 90) + 10;
    return w1 + '-' + w2 + '-' + n;
  }

  /* ---- seal/unseal: encrypt a JSON value to a string with a passphrase.
     Used for at-rest localStorage encryption and encrypted backup files. ---- */
  async function seal(obj, passphrase) {
    if (!subtle()) return { ok: false, code: 'UNSUPPORTED' };
    var json = JSON.stringify(obj);
    var bytes = new global.TextEncoder().encode(json);
    var salt = global.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    var iv = global.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    var key = await deriveKey(passphrase, salt);
    var ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, bytes));
    var combined = new Uint8Array(salt.length + iv.length + ct.length);
    combined.set(salt, 0); combined.set(iv, SALT_BYTES); combined.set(ct, SALT_BYTES + IV_BYTES);
    return { ok: true, blob: bytesToBase64Url(combined) };
  }

  async function unseal(blob, passphrase) {
    if (!subtle()) return { ok: false, code: 'UNSUPPORTED' };
    try {
      var combined = base64UrlToBytes(blob);
      if (combined.length <= SALT_BYTES + IV_BYTES + 16) return { ok: false, code: 'MALFORMED' };
      var salt = combined.slice(0, SALT_BYTES);
      var iv = combined.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
      var ct = combined.slice(SALT_BYTES + IV_BYTES);
      var key = await deriveKey(passphrase, salt);
      var plain = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: iv }, key, ct));
      var obj = JSON.parse(new global.TextDecoder('utf-8', { fatal: true }).decode(plain));
      return { ok: true, value: obj };
    } catch (e) {
      return { ok: false, code: 'WRONG_PASSPHRASE' };
    }
  }

  NS.Crypto = {
    PREFIX2: PREFIX2,
    MAX_TOKEN_CHARS: MAX_TOKEN_CHARS,
    isEncryptedHash: isEncryptedHash,
    encryptToken: encryptToken,
    decryptToken: decryptToken,
    generatePassphrase: generatePassphrase,
    seal: seal,
    unseal: unseal,
    supported: function () { return !!subtle(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
