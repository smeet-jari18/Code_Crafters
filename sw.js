/* ==========================================================================
   BriefReady — Versioned App-Shell Service Worker (Pure JavaScript)
   Precaches explicit same-origin static assets only; never caches user data
   or arbitrary external URLs. Offline use starts after a successful online visit.
   ========================================================================== */

'use strict';

var CACHE_PREFIX = 'briefready-shell-';
var CACHE_NAME = CACHE_PREFIX + 'v11';

var APP_SHELL_ASSETS = [
  './',
  './index.html',
  './css/fonts.css',
  './css/styles.css',
  './css/print.css',
  './fonts/bodoni-moda-latin-normal.woff2',
  './fonts/bodoni-moda-latin-italic.woff2',
  './fonts/gelasio-latin-normal.woff2',
  './fonts/gelasio-latin-italic.woff2',
  './fonts/raleway-latin-normal.woff2',
  './js/icons.js',
  './js/data.js',
  './js/analyzer.js',
  './js/storage.js',
  './js/crypto.js',
  './js/ai.js',
  './js/share.js',
  './js/export.js',
  './js/app.js',
  './manifest.webmanifest',
  './assets/ambient-bg-poster.jpg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL_ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) {
          return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE_NAME;
        }).map(function (oldKey) {
          return caches.delete(oldKey);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isAllowedShellRequest(reqUrl) {
  if (reqUrl.origin !== self.location.origin) return false;
  var pathname = reqUrl.pathname;
  return APP_SHELL_ASSETS.some(function (asset) {
    var resolved = new URL(asset, self.registration.scope).pathname;
    return pathname === resolved;
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  // Never intercept HTTP Range requests (keeps <video> 206 Partial Content streaming safe on Safari/Chrome)
  if (req.headers && req.headers.get('range')) return;

  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Only handle same-origin requests; never cache external resources arbitrarily
  if (url.origin !== self.location.origin) return;

  // Navigation requests: serve cached app shell when offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (networkResp) {
        if (networkResp && networkResp.ok && networkResp.type === 'basic') {
          var copy = networkResp.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put('./index.html', copy);
          }).catch(function () {});
        }
        return networkResp;
      }).catch(function () {
        return caches.match('./index.html').then(function (cached) {
          return cached || caches.match('./');
        });
      })
    );
    return;
  }

  // Explicitly listed app-shell assets only: cache-first with safe network refresh fallback
  if (!isAllowedShellRequest(url)) return;

  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (networkResp) {
        if (networkResp && networkResp.status === 200 && networkResp.type === 'basic') {
          var clone = networkResp.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, clone);
          }).catch(function () {});
        }
        return networkResp;
      });
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
