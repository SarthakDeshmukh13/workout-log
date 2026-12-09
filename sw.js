/* Offline support.
   - Pages and app files: try the network first (3 s limit), fall back to the saved copy, so a phone
     never mixes old and new files and still opens at the gym with no signal.
   - Icons, the Excel library and fonts: saved copy first.
   Bump VERSION whenever you change any file. */
var VERSION = 'wl-v6';
var APP_FILES = [
  './', 'index.html', 'app.js', 'config.js', 'styles.css', 'manifest.webmanifest',
  'vendor/xlsx.full.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    // cache: 'reload' skips the browser's HTTP cache so the saved copy is the version just published.
    return Promise.all(APP_FILES.map(function (u) {
      return fetch(new Request(u, { cache: 'reload' })).then(function (r) {
        if (!r.ok || r.redirected) throw new Error('could not fetch ' + u);
        return c.put(u, r);
      });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function withTimeout(ms, p) {
  return new Promise(function (res, rej) {
    var t = setTimeout(function () { rej(new Error('timeout')); }, ms);
    p.then(function (v) { clearTimeout(t); res(v); }, function (err) { clearTimeout(t); rej(err); });
  });
}
function saveCopy(key, res) {
  if (res && res.ok && !res.redirected && res.type === 'basic') {
    var copy = res.clone();
    caches.open(VERSION).then(function (c) { c.put(key, copy); });
  }
  return res;
}
function fromCache(keys) {
  return caches.open(VERSION).then(function (c) {
    var i = 0;
    function next() {
      if (i >= keys.length) return Response.error();
      return c.match(keys[i++], { ignoreSearch: true }).then(function (hit) { return hit || next(); });
    }
    return next();
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

  if (req.mode === 'navigate') {
    e.respondWith(withTimeout(3000, fetch(req)).then(function (res) {
      return saveCopy('./', res);
    }).catch(function () { return fromCache(['./', 'index.html']); }));
    return;
  }
  if (url.origin === self.location.origin && !/\/(vendor|icons)\//.test(url.pathname)) {
    var key = url.pathname;
    e.respondWith(withTimeout(3000, fetch(req.url, { cache: 'no-cache' })).then(function (res) {
      return res.ok ? saveCopy(req, res) : fromCache([req]).then(function (hit) { return hit.type === 'error' ? res : hit; });
    }).catch(function () { return fromCache([req, key]); }));
    return;
  }
  if (url.origin === self.location.origin || isFont) {
    e.respondWith(caches.open(VERSION).then(function (c) {
      return c.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
          return res;
        });
      });
    }).catch(function () { return Response.error(); }));
  }
});
