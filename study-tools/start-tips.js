/* A clear start hint for the games whose own first screen is a nearly blank
 * "press any key to enable sound (required)" page. It never takes the click:
 * the pointer passes straight through to the game, and the first click, tap or
 * key press removes it, which is the same action the game is asking for.
 */
(function () {
  'use strict';

  /* Popups are off for now. Set START_HINT_ON to true to show this start hint again. */
  var START_HINT_ON = false;
  if (!START_HINT_ON) return;

  if (window.__nxStartHint || document.getElementById('nx-start-hint')) return;
  window.__nxStartHint = true;

  var style = document.createElement('style');
  style.id = 'nx-start-hint-style';
  style.textContent =
    '#nx-start-hint{position:fixed;inset:0;z-index:2147482000;display:flex;flex-direction:column;' +
    'align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;color:#fff;' +
    'background:radial-gradient(circle at 50% 42%,#17121d,#050407 74%);' +
    'font:600 16px/1.45 system-ui,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
    'pointer-events:none;transition:opacity .35s ease;opacity:1}' +
    '#nx-start-hint.nx-start-hint-hide{opacity:0}' +
    '#nx-start-hint .nx-sh-title{max-width:22ch;font:900 1.4rem/1.2 system-ui,"Segoe UI",Roboto,sans-serif;' +
    'letter-spacing:.01em;text-shadow:0 2px 12px rgba(0,0,0,.6)}' +
    '#nx-start-hint .nx-sh-sub{max-width:34ch;font-weight:500;font-size:.92rem;color:rgba(255,255,255,.7)}' +
    '#nx-start-hint .nx-sh-key{display:inline-block;margin-top:4px;padding:8px 14px;' +
    'border:1px solid rgba(255,255,255,.26);border-radius:999px;background:rgba(255,255,255,.06);' +
    'font:800 11px/1 system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#ffd9a8}';
  (document.head || document.documentElement).appendChild(style);

  function build() {
    if (document.getElementById('nx-start-hint')) return;
    var el = document.createElement('div');
    el.id = 'nx-start-hint';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');

    var title = document.createElement('div');
    title.className = 'nx-sh-title';
    title.textContent = 'Click here or press any key to start';

    var sub = document.createElement('div');
    sub.className = 'nx-sh-sub';
    sub.textContent = 'The game shows its own start-up screen underneath.';

    var key = document.createElement('div');
    key.className = 'nx-sh-key';
    key.textContent = 'Click or press a key';

    el.appendChild(title);
    el.appendChild(sub);
    el.appendChild(key);
    (document.body || document.documentElement).appendChild(el);
  }

  function remove(el) {
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function hide(e) {
    /* A click on the terms gate is not the player starting the game, so the
     * hint stays for the click that actually reaches the game. */
    if (e && e.target && e.target.closest && e.target.closest('#nx-tos-gate')) return;
    var el = document.getElementById('nx-start-hint');
    document.removeEventListener('pointerdown', hide, true);
    document.removeEventListener('keydown', hide, true);
    document.removeEventListener('touchstart', hide, true);
    if (!el) return;
    el.classList.add('nx-start-hint-hide');
    setTimeout(function () { remove(el); }, 420);
  }

  function waitForTermsGate(attempt) {
    /* The terms gate is shown above game pages for a new visitor. The hint
     * waits its turn instead of sitting behind (or over) the gate. */
    if (document.getElementById('nx-tos-gate')) {
      if (attempt < 120) setTimeout(function () { waitForTermsGate(attempt + 1); }, 700);
      return;
    }
    build();
  }

  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
  document.addEventListener('touchstart', hide, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { waitForTermsGate(0); }, { once: true });
  } else {
    waitForTermsGate(0);
  }
})();
