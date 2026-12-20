/* Old service worker retirer.
 *
 * Returning players may still have the old root service worker registered at
 * /ad-sw.js with scope "/". When their browser checks for an update it gets
 * this file, which removes itself, so the old worker cannot keep controlling
 * the old pages. The new site's worker lives at
 * https://glaeesas.github.io/ad-sw.js with scope "/". */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) {
  event.waitUntil(self.registration.unregister());
});
