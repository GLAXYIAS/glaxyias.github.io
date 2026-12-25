/*
 * notice-banner.js - a one-time notice that production has stopped.
 *
 * - Shows a custom modal when the site opens, above the page and below the
 *   sign-in gate and the Terms of Service gate.
 * - Waits for the study splash, the sign-in gate and the terms gate to finish,
 *   so the visitor reads it instead of losing it behind another screen.
 * - Shows once per browser tab. A new tab (a new visit) shows it again.
 * - Load on a page with: <script src="/study-tools/notice-banner.js"></script>
 */
(function () {
  'use strict';

  if (window.top !== window.self) return; /* never inside a game frame */

  /* Popups are off for now. Set POPUPS_ON to true to show this notice again. */
  var POPUPS_ON = false;
  if (!POPUPS_ON) return;

  if (window.__nxProductionNoticeLoaded) return;
  window.__nxProductionNoticeLoaded = true;

  var SEEN_KEY = 'nullx_production_notice_2026_12';
  var POLL = 400;

  var overlay = null;
  var okBtn = null;
  var closeBtn = null;
  var lastFocus = null;
  var previousOverflow = '';
  var shown = false;
  var inerted = [];

  /* ---------------------------------------------------------------- storage */

  function alreadySeen() {
    try {
      return window.sessionStorage.getItem(SEEN_KEY) === '1';
    } catch (e) {
      return false; /* storage blocked: show the notice instead of hiding it */
    }
  }

  function markSeen() {
    try { window.sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) {}
  }

  /* ----------------------------------------------------------- gate helpers */

  function isVisible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    try {
      var cs = window.getComputedStyle(el);
      if (!cs) return true;
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    } catch (e) {}
    return true;
  }

  /* Another full-screen layer is up. Wait for it. */
  function blocked() {
    /* The site locks every click outside its own gate while signed out. */
    if (document.documentElement.classList.contains('nx-auth-locked')) return true;
    if (document.getElementById('nx-tos-gate')) return true;
    if (isVisible(document.getElementById('nx-auth-gate'))) return true;
    if (isVisible(document.getElementById('educational-cloak'))) return true;
    return false;
  }

  /* ---------------------------------------------------------------- styles */

  function ensureStyles() {
    if (document.getElementById('nxpn-style')) return;

    var css = [
      'html.nxpn-locked{overflow:hidden !important}',

      '#nxpn-overlay{position:fixed;inset:0;z-index:2147482500;display:flex;align-items:center;',
      'justify-content:center;padding:18px;background:rgba(4,2,8,.86) !important;',
      '-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);',
      "font-family:'Segoe UI',system-ui,-apple-system,BlinkMacSystemFont,sans-serif;",
      'color:#f5f0ea;line-height:1.55;animation:nxpn-fade .22s ease both}',

      '#nxpn-overlay *{box-sizing:border-box}',

      '#nxpn-overlay .nxpn-card{position:relative;width:100%;max-width:470px;padding:32px 26px 24px;',
      'text-align:center;border-radius:18px;border:1px solid rgba(224,122,0,.55) !important;',
      'background-color:#0b0809 !important;',
      'background-image:radial-gradient(120% 90% at 50% 0%,rgba(224,122,0,.16),transparent 62%) !important;',
      'box-shadow:0 26px 70px rgba(0,0,0,.85),0 0 40px rgba(224,122,0,.18);',
      'animation:nxpn-rise .26s cubic-bezier(.2,.9,.3,1.2) both}',

      '#nxpn-overlay .nxpn-card::before{content:"";position:absolute;left:26px;right:26px;top:0;height:3px;',
      'border-radius:0 0 3px 3px;background:linear-gradient(90deg,#e07a00,#ffb347,#8b00ff)}',

      '#nxpn-overlay .nxpn-x{position:absolute;top:10px;right:12px;width:34px;height:34px;display:flex;',
      'align-items:center;justify-content:center;border:0 !important;border-radius:50%;',
      'background:transparent !important;color:#9a8f95 !important;font-family:inherit;',
      'font-size:1.6rem;font-weight:400;line-height:1;',
      'cursor:pointer;transition:color .15s ease,background .15s ease}',
      '#nxpn-overlay .nxpn-x:hover{color:#fff !important;background:rgba(255,255,255,.08) !important}',

      '#nxpn-overlay .nxpn-badge{width:52px;height:52px;margin:0 auto 14px;display:flex;align-items:center;',
      'justify-content:center;border-radius:50%;font-size:1.5rem;font-weight:900;',
      'background-color:#e07a00 !important;background-image:linear-gradient(135deg,#ffb347,#e07a00) !important;',
      'color:#1a0f02 !important;box-shadow:0 0 0 6px rgba(224,122,0,.12),0 0 24px rgba(224,122,0,.45)}',

      '#nxpn-overlay .nxpn-kicker{margin:0 0 6px;font-size:.7rem;font-weight:800;',
      'letter-spacing:.16em;text-transform:uppercase;color:#ffb347 !important}',

      '#nxpn-overlay .nxpn-title{margin:0 0 12px;font-size:1.4rem;font-weight:900;line-height:1.2;',
      'letter-spacing:.01em;color:#fff !important}',

      '#nxpn-overlay .nxpn-text{margin:0 auto 20px;max-width:38ch;font-size:.98rem;color:#e6dcd2 !important}',
      '#nxpn-overlay .nxpn-text strong{color:#ffc46b !important;font-weight:800}',

      '#nxpn-overlay .nxpn-ok{display:block;width:100%;max-width:250px;margin:0 auto;padding:13px 22px;',
      'border:0 !important;border-radius:999px;',
      'background-color:#e07a00 !important;background-image:linear-gradient(135deg,#e07a00,#ffb347) !important;',
      'color:#1a0f02 !important;font-family:inherit;font-size:.92rem;font-weight:800;line-height:1;',
      'letter-spacing:.03em;cursor:pointer;',
      'box-shadow:0 8px 26px rgba(224,122,0,.35) !important;',
      'transition:transform .16s ease,box-shadow .16s ease}',
      '#nxpn-overlay .nxpn-ok:hover{transform:translateY(-1px);box-shadow:0 10px 30px rgba(224,122,0,.5) !important}',
      '#nxpn-overlay .nxpn-ok:active{transform:translateY(0)}',

      '#nxpn-overlay :focus-visible{outline:2px solid #ffb347;outline-offset:3px}',

      '@keyframes nxpn-fade{from{opacity:0}to{opacity:1}}',
      '@keyframes nxpn-rise{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}',

      '@media (prefers-reduced-motion:reduce){#nxpn-overlay,#nxpn-overlay .nxpn-card{animation:none !important}}',

      '@media (max-width:520px){',
      '#nxpn-overlay{padding:12px}',
      '#nxpn-overlay .nxpn-card{padding:28px 18px 20px;border-radius:14px}',
      '#nxpn-overlay .nxpn-title{font-size:1.22rem}',
      '#nxpn-overlay .nxpn-text{font-size:.93rem}',
      '}'
    ].join('');

    var style = document.createElement('style');
    style.id = 'nxpn-style';
    style.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(style);
  }

  /* ---------------------------------------------------------------- markup */

  var TEXT = 'Dear users of Null_X, we have had to halt production due to a ' +
    'notice from the school to stop, so it will remain up but VERY few to NO ' +
    'updates will be made from here on out. Changes will be made after school' +
    'Because I will use my personal device. -Test User';

  function build() {
    overlay = document.createElement('div');
    overlay.id = 'nxpn-overlay';
    overlay.innerHTML =
      '<div class="nxpn-card" role="dialog" aria-modal="true" ' +
        'aria-labelledby="nxpn-title" aria-describedby="nxpn-text">' +
        '<button type="button" class="nxpn-x" aria-label="Close the notice">&times;</button>' +
        '<div class="nxpn-badge" aria-hidden="true">!</div>' +
        '<p class="nxpn-kicker">Important notice</p>' +
        '<h2 class="nxpn-title" id="nxpn-title">Production on hold</h2>' +
        '<p class="nxpn-text" id="nxpn-text">' + TEXT + '</p>' +
        '<button type="button" class="nxpn-ok">Got it</button>' +
      '</div>';

    (document.body || document.documentElement).appendChild(overlay);

    okBtn = overlay.querySelector('.nxpn-ok');
    closeBtn = overlay.querySelector('.nxpn-x');

    okBtn.addEventListener('click', close);
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });
    document.addEventListener('keydown', onKeyDown, true);

    previousOverflow = document.documentElement.style.overflow;
    document.documentElement.classList.add('nxpn-locked');
    document.documentElement.style.overflow = 'hidden';
    lockBackground();

    try { lastFocus = document.activeElement; } catch (e) {}
    try { okBtn.focus(); } catch (e) {}
  }

  /* Keep screen readers and the keyboard out of the page behind the card. */
  function lockBackground() {
    if (!document.body) return;
    var kids = document.body.children;
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (el === overlay) continue;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') continue;
      if (el.hasAttribute('inert') || el.hasAttribute('data-nx-inert')) continue;
      if (!el.hasAttribute('aria-hidden')) {
        el.setAttribute('aria-hidden', 'true');
        el.setAttribute('data-nxpn-aria', '1');
      }
      el.setAttribute('inert', '');
      el.setAttribute('data-nxpn-inert', '1');
      inerted.push(el);
    }
  }

  function unlockBackground() {
    for (var i = 0; i < inerted.length; i++) {
      var el = inerted[i];
      if (!el || !document.contains(el)) continue;
      el.removeAttribute('inert');
      el.removeAttribute('data-nxpn-inert');
      if (el.hasAttribute('data-nxpn-aria')) {
        el.removeAttribute('aria-hidden');
        el.removeAttribute('data-nxpn-aria');
      }
    }
    inerted = [];
  }

  function onKeyDown(e) {
    if (!overlay) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    var first = closeBtn;
    var last = okBtn;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function close() {
    if (!overlay) return;
    markSeen();
    document.removeEventListener('keydown', onKeyDown, true);
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    okBtn = null;
    closeBtn = null;
    unlockBackground();
    document.documentElement.classList.remove('nxpn-locked');
    document.documentElement.style.overflow = previousOverflow;
    try {
      if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus();
    } catch (e) {}
  }

  function show() {
    if (shown) return;
    shown = true;
    ensureStyles();
    build();
  }

  /* ------------------------------------------------------------------ boot */

  function start() {
    if (alreadySeen()) return;

    var timer = null;

    function check() {
      if (shown) {
        if (timer) clearInterval(timer);
        return;
      }
      if (blocked()) return;
      if (timer) clearInterval(timer);
      show();
    }

    timer = setInterval(check, POLL);
    check();

    /* Stop the timer when the tab goes away. */
    window.addEventListener('pagehide', function () {
      if (timer) clearInterval(timer);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

})();
