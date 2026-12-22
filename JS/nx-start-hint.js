/* Loader shim. The start hint moved to glaeesas.github.io/UBG/JS/nx-start-hint.js.
 * Old game pages that still ask for it at the old root address get the real
 * script from the new site through this small file. */
(function () {
  'use strict';
  if (window.__nxStartHint || window.__nxStartHintShim) return;
  window.__nxStartHintShim = true;
  try {
    var s = document.createElement('script');
    s.src = 'https://glaeesas.github.io/UBG/JS/nx-start-hint.js';
    s.async = false;
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
})();
