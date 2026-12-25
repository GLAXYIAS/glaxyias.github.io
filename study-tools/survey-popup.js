/*
 * survey-popup.js - asks visitors to vote in the site poll.
 *
 * - Shows a custom modal on the home page, just above the page and below the
 *   sign-in, Terms of Service and production-notice layers.
 * - Waits for the study splash, the sign-in gate, the Terms of Service gate
 *   and the production notice to finish, then waits a moment before opening.
 * - Shows once per browser tab. A new tab (a new visit) shows it again,
 *   unless the signed-in visitor already voted in the poll. Then it never
 *   shows, on any tab or device.
 * - Load on the home page with: <script src="/study-tools/survey-popup.js"></script>
 */
(function () {
  'use strict';

  if (window.top !== window.self) return; /* never inside a game frame */

  /* Popups are off for now. Set POPUPS_ON to true to show this poll prompt again. */
  var POPUPS_ON = false;
  if (!POPUPS_ON) return;

  if (window.__nxPollPromptLoaded) return;
  window.__nxPollPromptLoaded = true;

  var SEEN_KEY = 'nullx_poll_prompt_2026_12';
  var POLL_API = 'https://sczkzwfcpmngwglbydmu.supabase.co/functions/v1/nx-poll';
  var VOTE_CHECK_MS = 6000;
  var POLL_MS = 300;
  var SETTLE_MS = 1000;

  /* idle -> checking -> not-voted | voted */
  var voteState = 'idle';

  var overlay = null;
  var goBtn = null;
  var closeBtn = null;
  var laterBtn = null;
  var lastFocus = null;
  var previousOverflow = '';
  var shown = false;
  var inerted = [];
  var timer = null;
  var observer = null;
  var clearSince = 0;
  var authReadyBound = false;

  /* ---------------------------------------------------------------- storage */

  function alreadySeen() {
    try {
      return window.sessionStorage.getItem(SEEN_KEY) === '1';
    } catch (e) {
      return false; /* storage blocked: show the prompt instead of hiding it */
    }
  }

  function markSeen() {
    try { window.sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) {}
  }

  function readToken() {
    try {
      if (window.NXMembers && typeof window.NXMembers.getToken === 'function') {
        var token = window.NXMembers.getToken();
        if (token) return String(token);
      }
    } catch (e) {}
    try {
      return String(localStorage.getItem('nx_token') || localStorage.getItem('nxChatToken') || '');
    } catch (e) {
      return '';
    }
  }

  function onVoted() {
    voteState = 'voted';
    markSeen();
    if (shown) {
      shown = false;
      close(false, true);
    }
    stopWatch();
  }

  /* Ask the poll server with this browser's sign-in whether the visitor has
     already voted. If the server cannot answer in time, treat the visitor as
     not voted so a network problem never hides the message from someone who
     still needs it. */
  function checkVoted() {
    if (voteState === 'checking' || voteState === 'voted') return;
    var token = readToken();
    if (!token) {
      voteState = 'not-voted';
      return;
    }
    voteState = 'checking';
    var done = false;
    var controller = null;
    var timer = null;

    function finish(next) {
      if (done) return;
      done = true;
      if (timer) { clearTimeout(timer); timer = null; }
      if (next === 'voted') {
        onVoted();
        return;
      }
      voteState = next;
      check();
    }

    try {
      if (typeof AbortController === 'function') {
        controller = new AbortController();
        timer = setTimeout(function () {
          finish('not-voted');
          try { controller.abort(); } catch (e) {}
        }, VOTE_CHECK_MS);
      } else {
        timer = setTimeout(function () { finish('not-voted'); }, VOTE_CHECK_MS);
      }
    } catch (e) {}

    var options = {
      headers: { 'Authorization': 'Bearer ' + token },
      cache: 'no-store'
    };
    if (controller) options.signal = controller.signal;

    Promise.resolve().then(function () {
      return fetch(POLL_API, options);
    }).then(function (res) {
      if (!res || !res.ok) return null;
      return res.json();
    }).then(function (data) {
      var poll = data && data.success ? data.poll : null;
      if (poll && poll.myVote) {
        finish('voted');
        return;
      }
      finish('not-voted');
    }).catch(function () {
      finish('not-voted');
    });
  }

  function refreshVoteStateForAuth() {
    if (voteState === 'voted' || voteState === 'checking') return;
    if (!readToken()) return;
    checkVoted();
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

  /* Another full-screen layer is up, or is about to appear. Wait for it. */
  function blocked() {
    if (document.documentElement.classList.contains('nx-auth-locked')) return true;
    if (document.getElementById('nx-tos-gate')) return true;
    if (document.getElementById('nxpn-overlay')) return true;
    if (document.getElementById('pin-lock-overlay')) return true;
    if (isVisible(document.getElementById('educational-cloak'))) return true;
    var nodes = document.querySelectorAll('[role="dialog"][aria-modal="true"], #warning-modal-overlay, #handlerModal');
    for (var i = 0; i < nodes.length; i++) {
      if (overlay && overlay.contains(nodes[i])) continue;
      if (isVisible(nodes[i])) return true;
    }
    return false;
  }

  /* ---------------------------------------------------------------- styles */

  function ensureStyles() {
    if (document.getElementById('nxpp-style')) return;

    var css = [
      'html.nxpp-locked{overflow:hidden !important}',

      '#nxpp-overlay{position:fixed;inset:0;z-index:2147482400;display:flex;align-items:center;',
      'justify-content:center;padding:18px;background:rgba(4,2,8,.86) !important;',
      '-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);',
      "font-family:'Segoe UI',system-ui,-apple-system,BlinkMacSystemFont,sans-serif;",
      'color:#f5f0ea;line-height:1.55;animation:nxpp-fade .22s ease both}',

      '#nxpp-overlay *{box-sizing:border-box}',

      '#nxpp-overlay .nxpp-card{position:relative;width:100%;max-width:470px;padding:34px 26px 24px;',
      'text-align:center;border-radius:18px;border:1px solid rgba(176,108,255,.55) !important;',
      'background-color:#0b0712 !important;',
      'background-image:radial-gradient(120% 90% at 50% 0%,rgba(139,0,255,.22),transparent 62%) !important;',
      'box-shadow:0 26px 70px rgba(0,0,0,.85),0 0 40px rgba(139,0,255,.2);',
      'animation:nxpp-rise .26s cubic-bezier(.2,.9,.3,1.2) both}',

      '#nxpp-overlay .nxpp-card::before{content:"";position:absolute;left:26px;right:26px;top:0;height:3px;',
      'border-radius:0 0 3px 3px;background:linear-gradient(90deg,#e07a00,#ffb347,#8b00ff)}',

      '#nxpp-overlay .nxpp-x{position:absolute;top:10px;right:12px;width:34px;height:34px;display:flex;',
      'align-items:center;justify-content:center;border:0 !important;border-radius:50%;',
      'background:transparent !important;color:#9a8f95 !important;font-family:inherit;',
      'font-size:1.6rem;font-weight:400;line-height:1;',
      'cursor:pointer;transition:color .15s ease,background .15s ease}',
      '#nxpp-overlay .nxpp-x:hover{color:#fff !important;background:rgba(255,255,255,.08) !important}',

      '#nxpp-overlay .nxpp-badge{width:56px;height:56px;margin:0 auto 14px;display:flex;align-items:center;',
      'justify-content:center;border-radius:50%;',
      'background-color:#8b00ff !important;background-image:linear-gradient(135deg,#c58cff,#7c3aed 65%,#4c1d95) !important;',
      'color:#fff !important;box-shadow:0 0 0 6px rgba(139,0,255,.14),0 0 26px rgba(139,0,255,.5)}',
      '#nxpp-overlay .nxpp-badge svg{width:28px;height:28px;display:block}',

      '#nxpp-overlay .nxpp-kicker{margin:0 0 6px;font-size:.7rem;font-weight:800;',
      'letter-spacing:.16em;text-transform:uppercase;color:#ffb347 !important}',

      '#nxpp-overlay .nxpp-title{margin:0 0 12px;font-size:1.45rem;font-weight:900;line-height:1.2;',
      'letter-spacing:.01em;color:#fff !important}',

      '#nxpp-overlay .nxpp-text{margin:0 auto 22px;max-width:38ch;font-size:.98rem;color:#e6dcd2 !important}',

      '#nxpp-overlay .nxpp-go{display:block;width:100%;max-width:260px;margin:0 auto 12px;padding:13px 22px;',
      'border-radius:999px;text-decoration:none !important;',
      'background-color:#b06cff !important;background-image:linear-gradient(135deg,#b06cff,#e2c6ff) !important;',
      'color:#160b22 !important;font-family:inherit;font-size:.95rem;font-weight:900;line-height:1.1;',
      'letter-spacing:.02em;cursor:pointer;',
      'box-shadow:0 8px 26px rgba(139,0,255,.4) !important;',
      'transition:transform .16s ease,box-shadow .16s ease}',
      '#nxpp-overlay .nxpp-go:hover{transform:translateY(-1px);box-shadow:0 10px 30px rgba(139,0,255,.58) !important}',
      '#nxpp-overlay .nxpp-go:active{transform:translateY(0)}',
      '#nxpp-overlay .nxpp-go span{display:inline-block;margin-left:4px}',

      '#nxpp-overlay .nxpp-later{display:inline-block;margin:0 auto;padding:6px 12px;border:0 !important;',
      'border-radius:8px;background:transparent !important;color:#a99cc0 !important;font-family:inherit;',
      'font-size:.85rem;font-weight:700;cursor:pointer;text-decoration:underline;',
      'text-underline-offset:3px;transition:color .15s ease}',
      '#nxpp-overlay .nxpp-later:hover{color:#fff !important}',

      '#nxpp-overlay :focus-visible{outline:2px solid #ffb347;outline-offset:3px}',

      '@keyframes nxpp-fade{from{opacity:0}to{opacity:1}}',
      '@keyframes nxpp-rise{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}',

      '@media (prefers-reduced-motion:reduce){#nxpp-overlay,#nxpp-overlay .nxpp-card{animation:none !important}}',

      '@media (max-width:520px){',
      '#nxpp-overlay{padding:12px}',
      '#nxpp-overlay .nxpp-card{padding:30px 18px 20px;border-radius:14px}',
      '#nxpp-overlay .nxpp-title{font-size:1.25rem}',
      '#nxpp-overlay .nxpp-text{font-size:.94rem}',
      '}'
    ].join('');

    var style = document.createElement('style');
    style.id = 'nxpp-style';
    style.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(style);
  }

  /* ---------------------------------------------------------------- markup */

  function build() {
    overlay = document.createElement('div');
    overlay.id = 'nxpp-overlay';
    overlay.innerHTML =
      '<div class="nxpp-card" role="dialog" aria-modal="true" ' +
        'aria-labelledby="nxpp-title" aria-describedby="nxpp-text">' +
        '<button type="button" class="nxpp-x" aria-label="Close the poll message">&times;</button>' +
        '<div class="nxpp-badge" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
            'stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M5 12.5l4.5 4.5L19 7.5"/>' +
          '</svg>' +
        '</div>' +
        '<p class="nxpp-kicker">Quick poll</p>' +
        '<h2 class="nxpp-title" id="nxpp-title">Make your choice count</h2>' +
        '<p class="nxpp-text" id="nxpp-text">Fill out this quick poll to change the site for future and current users.</p>' +
        '<a class="nxpp-go" href="/surveys/">Take the Poll<span aria-hidden="true">&rarr;</span></a>' +
        '<button type="button" class="nxpp-later">Not now</button>' +
      '</div>';

    (document.body || document.documentElement).appendChild(overlay);

    goBtn = overlay.querySelector('.nxpp-go');
    closeBtn = overlay.querySelector('.nxpp-x');
    laterBtn = overlay.querySelector('.nxpp-later');

    goBtn.addEventListener('click', function () { close(); });
    goBtn.addEventListener('auxclick', function () { close(); });
    closeBtn.addEventListener('click', function () { close(); });
    laterBtn.addEventListener('click', function () { close(); });
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });
    document.addEventListener('keydown', onKeyDown, true);

    previousOverflow = document.documentElement.style.overflow;
    document.documentElement.classList.add('nxpp-locked');
    document.documentElement.style.overflow = 'hidden';
    lockBackground();

    try { lastFocus = document.activeElement; } catch (e) {}
    try { goBtn.focus(); } catch (e) {}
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
        el.setAttribute('data-nxpp-aria', '1');
      }
      el.setAttribute('inert', '');
      el.setAttribute('data-nxpp-inert', '1');
      inerted.push(el);
    }
  }

  function unlockBackground() {
    for (var i = 0; i < inerted.length; i++) {
      var el = inerted[i];
      if (!el || !document.contains(el)) continue;
      el.removeAttribute('inert');
      el.removeAttribute('data-nxpp-inert');
      if (el.hasAttribute('data-nxpp-aria')) {
        el.removeAttribute('aria-hidden');
        el.removeAttribute('data-nxpp-aria');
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
    var last = laterBtn;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* `remember` is false only when another window takes over. That pause
     must not hide the prompt for the rest of the visit. */
  function close(remember, noRestoreFocus) {
    if (!overlay) return;
    var seen = remember !== false;
    if (seen) {
      markSeen();
      stopWatch();
    }
    document.removeEventListener('keydown', onKeyDown, true);
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    goBtn = null;
    closeBtn = null;
    laterBtn = null;
    unlockBackground();
    document.documentElement.classList.remove('nxpp-locked');
    document.documentElement.style.overflow = previousOverflow;
    if (!noRestoreFocus) {
      try {
        if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus();
      } catch (e) {}
    }
  }

  /* Another layer opened after us (for example the @handle prompt or a late
     Terms gate). Step back without marking the prompt as seen, then try again
     after that layer closes. */
  function suspend() {
    if (overlay) close(false, true);
    shown = false;
    clearSince = 0;
  }

  function show() {
    if (shown) return;
    shown = true;
    clearSince = 0;
    ensureStyles();
    build();
  }

  /* ------------------------------------------------------------------ boot */

  function check() {
    if (voteState === 'voted') {
      stopWatch();
      return;
    }
    if (shown) {
      if (blocked()) suspend();
      return;
    }
    if (alreadySeen()) {
      stopWatch();
      return;
    }
    if (voteState === 'checking') return;
    if (blocked()) {
      clearSince = 0;
      return;
    }
    var now = Date.now();
    if (!clearSince) {
      clearSince = now;
      return;
    }
    if (now - clearSince < SETTLE_MS) return;
    show();
  }

  function stopWatch() {
    if (timer) { clearInterval(timer); timer = null; }
    if (observer) {
      try { observer.disconnect(); } catch (e) {}
      observer = null;
    }
  }

  function ensureWatch() {
    if (alreadySeen() || voteState === 'voted') return;
    if (!authReadyBound) {
      authReadyBound = true;
      document.addEventListener('nx-auth-ready', function () {
        refreshVoteStateForAuth();
        clearSince = 0;
        check();
      });
    }
    if (!timer) timer = setInterval(check, POLL_MS);
    if (!observer && document.body) {
      observer = new MutationObserver(check);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'aria-hidden', 'class', 'style', 'inert']
      });
    }
    check();
  }

  function start() {
    if (alreadySeen()) return;
    checkVoted();
    ensureWatch();
    window.addEventListener('load', check);
    window.addEventListener('pagehide', stopWatch);
    window.addEventListener('pageshow', ensureWatch);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

})();
