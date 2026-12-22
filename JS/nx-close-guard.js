/* Loader shim. The site moved to glaeesas.github.io/UBG/. A few separate game
 * projects (eaglercraft, eagler-forge, Bitcoin-clicker) still ask for the
 * close guard at the old root address. This small file loads the real script
 * from the new site, so those game pages keep working. */
(function () {
  'use strict';
  if (window.__nxCloseGuard || window.__nxCloseGuardShim) return;
  window.__nxCloseGuardShim = true;
  try {
    var s = document.createElement('script');
    s.src = 'https://glaeesas.github.io/UBG/JS/nx-close-guard.js?v=20261208all2';
    s.async = false;
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
})();
