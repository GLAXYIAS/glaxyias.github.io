/*
 * Null X - Terms of Service gate
 * ---------------------------------------------------------------------------
 * Blocks the page with the full Terms of Service until the visitor has
 * scrolled all the way to the bottom and pressed "I agree".
 *
 * - The terms themselves are read from student-handbook/student-agreement.html (single source of truth),
 *   so editing that page updates the gate everywhere. The deployed page is
 *   packed and uses the ScSans font, so the gate unpacks it and restores the
 *   plain words from the page's own plain-text fallbacks before showing them.
 * - Acceptance is remembered in localStorage together with a signature of the
 *   terms text. If the terms change, the signature no longer matches and every
 *   visitor is asked to read and agree again. No manual version bump needed.
 * - Only acceptance from this gate counts. The old checkbox keys are ignored.
 * - Waits for the educational study cloak (#educational-cloak) to finish
 *   before it appears, so the splash is seen first. Works for guests too.
 * - Load on any page with: <script src=".../study-tools/agreement-gate.js"></script>
 */
(function () {
  'use strict';

  /* Popup turned off for now. Set TOS_POPUP_ENABLED to true to show the
     Terms of Service gate again. The Terms page at student-handbook/student-agreement.html
     stays online. */
  var TOS_POPUP_ENABLED = false;
  if (!TOS_POPUP_ENABLED) {
    window.__nxTosGateLoaded = true;
    window.__nxTosGate = {
      hasAccepted: function () { return true; },
      signature: function () { return ''; },
      verify: function () {},
      accept: function () {},
      open: function () {},
      close: function () {},
      clear: function () {}
    };
    return;
  }

  /* Games run inside the game player, which shows the gate itself. Do not
     cover the same game with a second gate inside its frame. */
  if (window.top !== window.self) return;

  if (window.__nxTosGateLoaded) return;
  window.__nxTosGateLoaded = true;

  var ACCEPT_KEY = 'nullx_tos_accept';
  /* Bump this whenever the terms change in a way everyone must agree to again.
     The text signature below also changes when the words change; this version
     makes sure old acceptances can never slip through, even if the fetch of
     student-handbook/student-agreement.html fails or a browser has an old cached copy. */
  var TERMS_VERSION = '2026-12-02-calls2';
  var VERIFY_AT_KEY = 'nullx_tos_verified_at';
  var BOTTOM_SLACK = 24; /* px of tolerance for zoom / rounding */
  var VERIFY_FALLBACK_WINDOW = 30 * 60 * 1000; /* ms between fallback checks */
  var CLOAK_MAX_WAIT = 15000; /* never hold the gate forever for a splash */
  var CLOAK_FADE_WAIT = 550; /* let the splash fade out first */

  var overlay = null;
  var panel = null;
  var scroller = null;
  var agreeBtn = null;
  var hintEl = null;
  var barEl = null;
  var reachedEnd = false;
  var termsReady = false;
  var previousOverflow = '';
  var loadedSig = '';
  var loadedEtag = '';

  /* ------------------------------------------------------------------ store */

  function memoryStore() {
    var data = {};
    return {
      getItem: function (k) {
        return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
      },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; }
    };
  }

  var store = (function () {
    var probe = '__nx_tos_probe__';
    try {
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return window.localStorage;
    } catch (e) {}
    try {
      window.sessionStorage.setItem(probe, '1');
      window.sessionStorage.removeItem(probe);
      return window.sessionStorage;
    } catch (e) {}
    /* Private mode / storage disabled: remember for this page only. */
    return memoryStore();
  })();

  function readAcceptance() {
    try {
      var raw = store.getItem(ACCEPT_KEY);
      if (!raw) return null;
      var rec = JSON.parse(raw);
      if (!rec || typeof rec !== 'object' || typeof rec.sig !== 'string') return null;
      return rec;
    } catch (e) {
      return null;
    }
  }

  function writeAcceptance(sig, etag) {
    try {
      store.setItem(ACCEPT_KEY, JSON.stringify({
        sig: sig || '',
        etag: etag || '',
        version: TERMS_VERSION,
        at: Date.now()
      }));
    } catch (e) {}
  }

  function clearAcceptance() {
    try { store.removeItem(ACCEPT_KEY); } catch (e) {}
  }

  function hasAccepted() {
    var rec = readAcceptance();
    return !!rec && rec.version === TERMS_VERSION;
  }

  /* ----------------------------------------------------------- terms version */

  function normaliseText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  /* CDNs hand browsers weak ETags (W/"...") and servers a strong form of the
     same value, so compare them without the weakness marker. */
  function etagKey(value) {
    return String(value || '').replace(/^W\//, '').trim();
  }

  /* ---------------------------------------------------------- packed page */

  /* Deployed pages are packed by page-scripts/pack-pages.py. Unpack the
     Terms page the same way its own loader does so the gate reads the real
     page. A readable page (local copy or old build) passes through as-is. */
  function unpackPage(html) {
    if (!html || html.indexOf('data-page-scramble') === -1) return html;
    try {
      if (typeof window.atob !== 'function' || typeof window.TextDecoder !== 'function') return html;
      var tag = html.match(/<script[^>]*data-page-scramble=["']?1["']?[^>]*>([\s\S]*?)<\/script\s*>/i);
      if (!tag) return html;
      var code = tag[1];
      var keyMatch = code.match(/var\s+k\s*=\s*d\(\s*["']([^"']+)["']\s*\)/);
      var dataMatch = code.match(/,\s*c\s*=\s*d\(\s*["']([^"']+)["']\s*\)/);
      if (!keyMatch || !dataMatch) return html;
      var keyBin = window.atob(keyMatch[1]);
      var cipher = window.atob(dataMatch[1]);
      var out = new Uint8Array(cipher.length);
      for (var i = 0; i < cipher.length; i++) {
        out[i] = cipher.charCodeAt(i) ^ keyBin.charCodeAt(i % keyBin.length);
      }
      var payload = JSON.parse(new TextDecoder().decode(out));
      if (!payload || typeof payload.h !== 'string') return html;
      return '<!DOCTYPE html><html><head>' + (payload.m || '') + '</head><body>' + payload.h + '</body></html>';
    } catch (e) {
      return html;
    }
  }

  function splitChars(value) {
    return Array.from ? Array.from(value) : String(value).split('');
  }

  /* Body text in the deployed pages is wrapped in .sc-f spans that use a
     glyph-remapped font. The plain words are already in each block's
     aria-label, and each fake letter lines up one-to-one with a real letter,
     so put the real words back into the text spans. The gate then shows
     normal text on every page, with no extra font needed. */
  function restorePlainText(doc) {
    var spans = doc.querySelectorAll('.sc-f');
    if (!spans.length) return;
    var states = [];

    /* An obfuscated block has the plain text in its aria-label and a hidden
       plain-text twin as a direct child (a <noscript> copy, plus .sc-sr on
       blocks where screen readers ignore aria-label). */
    function isBlock(el) {
      if (!el || el.nodeType !== 1 || !el.getAttribute('aria-label')) return false;
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'NOSCRIPT' || (n.classList && n.classList.contains('sc-sr'))) return true;
      }
      return false;
    }

    function stateFor(block) {
      for (var s = 0; s < states.length; s++) {
        if (states[s].block === block) return states[s];
      }
      var state = {
        block: block,
        chars: splitChars(normaliseText(block.getAttribute('aria-label'))),
        at: 0
      };
      states.push(state);
      return state;
    }

    for (var i = 0; i < spans.length; i++) {
      var span = spans[i];
      var block = span.parentNode;
      while (block && block.nodeType === 1 && !isBlock(block)) {
        block = block.parentNode;
      }
      if (!isBlock(block)) continue;
      var state = stateFor(block);
      if (!state.chars.length) continue;

      var fake = splitChars(span.textContent || '');
      var real = '';
      for (var j = 0; j < fake.length; j++) {
        if (/\s/.test(fake[j])) continue;
        /* Take any spaces sitting at the cursor before this word. Fake text
           can end a span without a space even when the plain text has one
           (for example right before a bold word). */
        while (state.chars[state.at] === ' ') {
          real += ' ';
          state.at++;
        }
        var next = state.chars[state.at];
        if (next === undefined) break;
        real += next;
        state.at++;
      }
      if (span.parentNode) span.parentNode.replaceChild(doc.createTextNode(real), span);
    }

    /* Drop the hidden plain-text twins; the visible text is plain now. */
    var twins = doc.querySelectorAll('.sc-sr, noscript');
    for (var k = twins.length - 1; k >= 0; k--) {
      if (twins[k].parentNode) twins[k].parentNode.removeChild(twins[k]);
    }
  }

  function prepareTermsDoc(html) {
    var doc = new DOMParser().parseFromString(unpackPage(html), 'text/html');
    restorePlainText(doc);
    return doc;
  }

  /* Signature of the terms text only: page chrome, styles and scripts can
     change without forcing everyone to read the terms again. */
  function termsSignatureFromDoc(doc) {
    try {
      var source = doc.getElementById('sections-container');
      if (!source) return '';
      var cards = source.querySelectorAll('.section-card');
      if (!cards.length) return '';

      var parts = [];
      for (var i = 0; i < cards.length; i++) {
        parts.push(normaliseText(cards[i].textContent));
      }
      var text = parts.join('\n');

      /* FNV-1a 32 bit */
      var hash = 0x811c9dc5;
      for (var j = 0; j < text.length; j++) {
        hash ^= text.charCodeAt(j);
        hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
      }
      return 'v1-' + hash.toString(16) + '-' + text.length;
    } catch (e) {
      return '';
    }
  }

  function termsSignature(html) {
    try {
      return termsSignatureFromDoc(prepareTermsDoc(html));
    } catch (e) {
      return '';
    }
  }

  function fallbackThrottled() {
    try {
      var now = Date.now();
      var last = Number(window.sessionStorage.getItem(VERIFY_AT_KEY) || 0);
      if (last && now - last < VERIFY_FALLBACK_WINDOW) return true;
      window.sessionStorage.setItem(VERIFY_AT_KEY, String(now));
      return false;
    } catch (e) {
      return false;
    }
  }

  /* If the stored acceptance no longer matches student-handbook/student-agreement.html, ask again. */
  function verifyAcceptance() {
    var rec = readAcceptance();
    if (!rec) return;
    if (rec.version !== TERMS_VERSION) {
      clearAcceptance();
      whenCloakDone(open);
      return;
    }
    if (!rec.sig) return; /* accepted while the terms could not load */
    var url = tosUrl();

    function compare(html, etag) {
      var sig = termsSignature(html);
      if (!sig) return; /* could not parse: do not lock anyone out */
      if (sig === rec.sig) {
        if (etag && etagKey(etag) !== etagKey(rec.etag)) writeAcceptance(rec.sig, etag);
        return;
      }
      clearAcceptance();
      whenCloakDone(open);
    }

    function fullCheck(etag) {
      window.fetch(url, { cache: 'no-store', credentials: 'same-origin' })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.text();
        })
        .then(function (html) { compare(html, etag); })
        .catch(function () { /* offline: keep the acceptance */ });
    }

    if (typeof window.fetch !== 'function') return;

    try {
      window.fetch(url, { method: 'HEAD', cache: 'no-store' })
        .then(function (res) {
          var etag = '';
          try {
            etag = res.headers.get('etag') || res.headers.get('last-modified') || '';
          } catch (e) {}

          /* Unchanged file: no download needed. */
          if (etag && rec.etag && etagKey(etag) === etagKey(rec.etag)) return;

          /* No usable headers: fall back to comparing the text, but not on
             every single page load. */
          if (!etag) {
            if (fallbackThrottled()) return;
          }
          fullCheck(etag);
        })
        .catch(function () { /* offline: keep the acceptance */ });
    } catch (e) {}
  }

  /* -------------------------------------------------------------- url helpers */

  function scriptUrl() {
    try {
      if (document.currentScript && document.currentScript.src) return document.currentScript.src;
      var tags = document.getElementsByTagName('script');
      for (var i = tags.length - 1; i >= 0; i--) {
        if (/terms-of-service-gate\.js(\?|$)/.test(tags[i].src || '')) return tags[i].src;
      }
    } catch (e) {}
    return '';
  }

  function tosUrl() {
    var src = scriptUrl();
    try {
      return new URL('../student-handbook/student-agreement.html', src).href;
    } catch (e) {
      var marker = src.indexOf('/study-tools/');
      if (marker > -1) return src.slice(0, marker) + '/student-handbook/student-agreement.html';
      return 'student-handbook/student-agreement.html';
    }
  }

  /* --------------------------------------------------- educational overlay */

  function cloakActive() {
    var el = document.getElementById('educational-cloak');
    if (!el) return false;
    if (el.classList.contains('hidden')) return false;
    try {
      var cs = window.getComputedStyle(el);
      if (!cs) return true;
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    } catch (e) {}
    return true;
  }

  /* Run cb once the study splash has finished (or straight away if there is
     none). The splash hides itself ~2 s after load, or instantly when the
     visitor disabled it in settings. */
  function whenCloakDone(cb) {
    var el = document.getElementById('educational-cloak');
    if (!el || !cloakActive()) {
      cb();
      return;
    }

    var finished = false;
    var poll = null;
    var maxWait = null;
    var settle = null;

    function finish() {
      if (finished) return;
      finished = true;
      try { observer.disconnect(); } catch (e) {}
      if (poll) clearInterval(poll);
      if (maxWait) clearTimeout(maxWait);
      if (settle) clearTimeout(settle);
      cb();
    }

    function check() {
      if (finished) return;
      if (!cloakActive()) {
        if (!settle) settle = setTimeout(finish, CLOAK_FADE_WAIT);
      } else {
        if (settle) {
          clearTimeout(settle);
          settle = null;
        }
      }
    }

    var observer = null;
    try {
      observer = new MutationObserver(check);
      observer.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
    } catch (e) {}

    poll = setInterval(check, 200);
    maxWait = setTimeout(finish, CLOAK_MAX_WAIT);
    check();
  }

  /* ------------------------------------------------------------------- styles */

  function ensureStyles() {
    if (document.getElementById('nx-tos-gate-style')) return;

    var css = [
      'html.nx-tos-locked,html.nx-tos-locked body{overflow:hidden !important}',

      '#nx-tos-gate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;',
      'justify-content:center;padding:16px;background:rgba(6,3,14,.94);',
      '-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);',
      "font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;color:#fff;line-height:1.5}",

      '#nx-tos-gate *{box-sizing:border-box}',

      '#nx-tos-gate .nx-tos-panel{display:flex;flex-direction:column;width:100%;max-width:780px;',
      'max-height:92vh;background:#12091c;border:1px solid #8b00ff;border-radius:16px;overflow:hidden;',
      'box-shadow:0 24px 80px rgba(0,0,0,.8),0 0 42px rgba(139,0,255,.35);outline:none}',

      '#nx-tos-gate .nx-tos-head{display:flex;align-items:flex-start;justify-content:space-between;',
      'gap:14px;padding:18px 22px 14px;border-bottom:1px solid rgba(139,0,255,.3);flex-shrink:0}',

      '#nx-tos-gate .nx-tos-head h2{margin:0;font-size:1.2rem;font-weight:800;letter-spacing:.01em;color:#fff}',

      '#nx-tos-gate .nx-tos-sub{margin:5px 0 0;font-size:.8rem;color:#b0a8c0;max-width:52ch}',

      '#nx-tos-gate .nx-tos-link{color:#d8b4fe;font-size:.78rem;font-weight:600;text-decoration:underline;',
      'white-space:nowrap;flex-shrink:0}',

      '#nx-tos-gate .nx-tos-progress{height:3px;background:rgba(139,0,255,.18);flex-shrink:0}',
      '#nx-tos-gate .nx-tos-progress span{display:block;height:100%;width:0;',
      'background:linear-gradient(90deg,#f97316,#fbbf24);transition:width .12s linear}',

      '#nx-tos-gate .nx-tos-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;',
      'padding:18px 22px 22px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;',
      'scrollbar-width:thin;scrollbar-color:rgba(249,115,22,.45) transparent}',

      '#nx-tos-gate .nx-tos-body h2{display:flex;align-items:center;gap:8px;font-size:1rem;',
      'font-weight:800;color:#fbbf24;margin:0 0 10px;line-height:1.35}',

      '#nx-tos-gate .nx-tos-body p{margin:0 0 10px;color:#fed7aa;font-size:.93rem;line-height:1.65}',

      '#nx-tos-gate .nx-tos-body ul{margin:6px 0 10px 1.2rem;padding:0}',
      '#nx-tos-gate .nx-tos-body li{margin:0 0 6px;color:#fed7aa;font-size:.93rem;line-height:1.6}',
      '#nx-tos-gate .nx-tos-body li::marker{color:#fbbf24}',
      '#nx-tos-gate .nx-tos-body strong{color:#fff7ed;font-weight:700}',
      '#nx-tos-gate .nx-tos-body a{color:#fcd34d}',

      '#nx-tos-gate .nx-tos-body .nx-tos-section{margin:0 0 12px;padding:15px 16px 6px;',
      'background:rgba(255,255,255,.03);border:1px solid rgba(249,115,22,.2);',
      'border-left:3px solid #f97316;border-radius:12px}',

      '#nx-tos-gate .nx-tos-body .section-icon{color:#f97316;font-size:.95rem}',
      '#nx-tos-gate .nx-tos-body .copy-link-btn{display:none !important}',

      '#nx-tos-gate .nx-tos-quote{margin:16px 0 4px;padding:18px 18px 14px;position:relative;overflow:hidden;',
      'border:1px solid rgba(251,191,36,.35);border-radius:14px;',
      'background:linear-gradient(135deg,rgba(249,115,22,.14),rgba(251,191,36,.05))}',

      '#nx-tos-gate .nx-tos-quote::before{content:"\\201C";position:absolute;left:10px;top:-14px;',
      'font-size:72px;line-height:1;color:rgba(251,191,36,.18);font-family:Georgia,serif;pointer-events:none}',

      '#nx-tos-gate .nx-tos-quote .quote-text{position:relative;margin:0;color:#fff7ed;',
      'font-size:.95rem;line-height:1.65;font-weight:600}',

      '#nx-tos-gate .nx-tos-quote .quote-attr{margin:10px 0 0;color:#fbbf24;font-size:.8rem;',
      'font-weight:800;letter-spacing:.05em;display:flex;align-items:center;gap:8px}',

      '#nx-tos-gate .nx-tos-quote .quote-attr::before{content:"";display:inline-block;width:18px;',
      'height:2px;background:#fbbf24}',

      '#nx-tos-gate .nx-tos-loading{margin:0;color:#b0a8c0;font-size:.9rem}',

      '#nx-tos-gate .nx-tos-foot{display:flex;align-items:center;justify-content:space-between;gap:14px;',
      'padding:14px 22px;border-top:1px solid rgba(139,0,255,.3);background:rgba(10,4,22,.9);flex-shrink:0}',

      '#nx-tos-gate .nx-tos-hint{margin:0;font-size:.8rem;color:#b0a8c0;font-weight:600}',
      '#nx-tos-gate .nx-tos-hint-done{color:#fbbf24}',
      '#nx-tos-gate .nx-tos-hint-warn{color:#fca5a5}',

      '#nx-tos-gate .nx-tos-actions{display:flex;align-items:center;gap:10px;flex-shrink:0}',

      '#nx-tos-gate .nx-tos-btn{border-radius:999px;padding:11px 20px;font-size:.85rem;font-weight:800;',
      'font-family:inherit;cursor:pointer;border:1px solid transparent;transition:transform .18s ease,',
      'box-shadow .18s ease,opacity .18s ease}',

      '#nx-tos-gate .nx-tos-decline{background:transparent;border-color:rgba(176,168,192,.35);color:#b0a8c0}',
      '#nx-tos-gate .nx-tos-decline:hover{color:#fff;border-color:rgba(255,255,255,.5)}',

      '#nx-tos-gate .nx-tos-agree{background:#2a1b40;color:#7c6f91;cursor:not-allowed;border-color:rgba(139,0,255,.25)}',

      '#nx-tos-gate .nx-tos-agree.nx-tos-ready{background:linear-gradient(135deg,#f97316,#fbbf24);',
      'color:#12091c;cursor:pointer;box-shadow:0 6px 22px rgba(251,191,36,.4);border-color:transparent}',

      '#nx-tos-gate .nx-tos-agree.nx-tos-ready:hover{transform:translateY(-1px) scale(1.02);',
      'box-shadow:0 8px 28px rgba(251,191,36,.55)}',

      '#nx-tos-gate .nx-tos-btn:focus-visible,#nx-tos-gate .nx-tos-link:focus-visible,',
      '#nx-tos-gate .nx-tos-scroll:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}',

      '#nx-tos-gate .nx-tos-panel.nx-tos-shake{animation:nx-tos-shake .4s ease}',
      '@keyframes nx-tos-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-8px)}',
      '40%{transform:translateX(7px)}60%{transform:translateX(-5px)}80%{transform:translateX(3px)}}',

      '@media (prefers-reduced-motion:reduce){#nx-tos-gate *{animation:none !important;transition:none !important}}',

      '@media (max-width:600px){',
      '#nx-tos-gate{padding:8px}',
      '#nx-tos-gate .nx-tos-panel{max-height:100vh;border-radius:12px}',
      '#nx-tos-gate .nx-tos-head{padding:14px 15px 12px;flex-wrap:wrap;gap:8px}',
      '#nx-tos-gate .nx-tos-head h2{font-size:1.05rem}',
      '#nx-tos-gate .nx-tos-scroll{padding:14px 15px 18px}',
      '#nx-tos-gate .nx-tos-foot{flex-direction:column;align-items:stretch;padding:12px 15px;gap:10px}',
      '#nx-tos-gate .nx-tos-hint{text-align:center}',
      '#nx-tos-gate .nx-tos-actions{width:100%}',
      '#nx-tos-gate .nx-tos-btn{flex:1 1 0;padding:11px 12px}',
      '}'
    ].join('');

    var style = document.createElement('style');
    style.id = 'nx-tos-gate-style';
    style.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(style);
  }

  /* -------------------------------------------------------------------- markup */

  function buildOverlay() {
    var termsUrl = tosUrl();

    overlay = document.createElement('div');
    overlay.id = 'nx-tos-gate';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'nx-tos-title');
    overlay.innerHTML =
      '<div class="nx-tos-panel" role="document" tabindex="-1">' +
        '<div class="nx-tos-head">' +
          '<div>' +
            '<h2 id="nx-tos-title">Terms of Service</h2>' +
            '<p class="nx-tos-sub">Read through the terms below. The agree button unlocks ' +
              'once you reach the end.</p>' +
          '</div>' +
          '<a class="nx-tos-link" href="' + termsUrl + '" target="_blank" rel="noopener">' +
            'Open in new tab</a>' +
        '</div>' +
        '<div class="nx-tos-progress" aria-hidden="true"><span></span></div>' +
        '<div class="nx-tos-scroll" tabindex="0" aria-label="Terms of Service text">' +
          '<div class="nx-tos-body">' +
            '<p class="nx-tos-loading">Loading the Terms of Service&hellip;</p>' +
          '</div>' +
        '</div>' +
        '<div class="nx-tos-foot">' +
          '<p class="nx-tos-hint" id="nx-tos-hint">Scroll to the bottom to continue.</p>' +
          '<div class="nx-tos-actions">' +
            '<button type="button" class="nx-tos-btn nx-tos-decline">Decline</button>' +
            '<button type="button" class="nx-tos-btn nx-tos-agree" disabled>' +
              'I agree to the Terms of Service</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    (document.body || document.documentElement).appendChild(overlay);

    panel = overlay.querySelector('.nx-tos-panel');
    scroller = overlay.querySelector('.nx-tos-scroll');
    agreeBtn = overlay.querySelector('.nx-tos-agree');
    hintEl = overlay.querySelector('.nx-tos-hint');
    barEl = overlay.querySelector('.nx-tos-progress span');

    scroller.addEventListener('scroll', refresh);
    window.addEventListener('resize', refresh);

    agreeBtn.addEventListener('click', accept);
    overlay.querySelector('.nx-tos-decline').addEventListener('click', decline);

    /* Lock background scrolling while the gate is open. */
    previousOverflow = document.documentElement.style.overflow;
    document.documentElement.classList.add('nx-tos-locked');
    document.documentElement.style.overflow = 'hidden';

    try { panel.focus(); } catch (e) {}
  }

  /* --------------------------------------------------------------- terms text */

  function renderTerms(doc) {
    var body = overlay && overlay.querySelector('.nx-tos-body');
    if (!body) return false;

    var source = doc.getElementById('sections-container');
    if (!source || !source.querySelector('.section-card')) return false;

    var cards = source.querySelectorAll('.section-card');
    if (!cards.length) return false;

    var frag = document.createDocumentFragment();

    for (var i = 0; i < cards.length; i++) {
      var copy = cards[i].cloneNode(true);

      copy.removeAttribute('id');
      copy.removeAttribute('data-search');

      var withIds = copy.querySelectorAll('[id]');
      for (var j = 0; j < withIds.length; j++) withIds[j].removeAttribute('id');

      var buttons = copy.querySelectorAll('.copy-link-btn');
      for (var b = buttons.length - 1; b >= 0; b--) {
        if (buttons[b].parentNode) buttons[b].parentNode.removeChild(buttons[b]);
      }

      var section = document.createElement('div');
      section.className = 'nx-tos-section';
      section.appendChild(copy);
      frag.appendChild(section);
    }

    /* Carry the closing quote from the terms page into the gate so visitors see it too. */
    var quote = doc.querySelector('.quote-card-wrapper');
    if (quote && quote.querySelector('.quote-text')) {
      var quoteCopy = quote.cloneNode(true);
      quoteCopy.className = 'nx-tos-quote';
      var quoteIds = quoteCopy.querySelectorAll('[id]');
      for (var q = 0; q < quoteIds.length; q++) quoteIds[q].removeAttribute('id');
      frag.appendChild(quoteCopy);
    }

    body.innerHTML = '';
    body.appendChild(frag);
    termsReady = true;
    reachedEnd = false;
    return true;
  }

  function renderFallback() {
    var body = overlay && overlay.querySelector('.nx-tos-body');
    if (!body) return;
    var url = tosUrl();
    body.innerHTML =
      '<p><strong>The full terms could not be loaded on this page.</strong> ' +
      'You can read them in full here: ' +
      '<a href="' + url + '" target="_blank" rel="noopener">Terms of Service</a>.</p>' +
      '<p>Pressing the agree button confirms that you accept the Terms of Service.</p>';
    termsReady = true;
    reachedEnd = false;
  }

  function loadTerms() {
    var url = tosUrl();
    var finished = false;

    function finish(ok, html) {
      if (finished) return;
      finished = true;
      var rendered = false;
      if (ok && html) {
        try {
          var doc = prepareTermsDoc(html);
          loadedSig = termsSignatureFromDoc(doc);
          rendered = renderTerms(doc);
        } catch (e) {
          rendered = false;
        }
      }
      if (!rendered) {
        loadedSig = '';
        renderFallback();
      }
      refresh();
      /* Re-measure after fonts / layout settle. */
      setTimeout(refresh, 60);
      setTimeout(refresh, 400);
    }

    try {
      if (typeof window.fetch === 'function') {
        window.fetch(url, { credentials: 'same-origin', cache: 'no-store' })
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            try {
              loadedEtag = res.headers.get('etag') || res.headers.get('last-modified') || '';
            } catch (e) {}
            return res.text();
          })
          .then(function (html) { finish(true, html); })
          .catch(function () { finish(false); });
      } else {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.onload = function () {
          try {
            loadedEtag = xhr.getResponseHeader('ETag') || xhr.getResponseHeader('Last-Modified') || '';
          } catch (e) {}
          finish(xhr.status >= 200 && xhr.status < 300, xhr.responseText);
        };
        xhr.onerror = function () { finish(false); };
        xhr.send();
      }
    } catch (e) {
      finish(false);
    }

    /* Never leave the visitor stuck on a spinner. */
    setTimeout(function () { finish(false); }, 15000);
  }

  /* ----------------------------------------------------------------- scroll UI */

  function refresh() {
    if (!overlay || !scroller || !agreeBtn) return;

    /* Until the terms are on screen there is nothing to scroll, so the gate
       must stay locked (measuring the loading state would look "at bottom"). */
    if (!termsReady) {
      agreeBtn.disabled = true;
      agreeBtn.classList.remove('nx-tos-ready');
      if (hintEl) {
        hintEl.textContent = 'Loading the Terms of Service...';
        hintEl.classList.remove('nx-tos-hint-done');
      }
      return;
    }

    var max = scroller.scrollHeight - scroller.clientHeight;
    var atBottom = max <= 0 ||
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - BOTTOM_SLACK;

    if (atBottom) reachedEnd = true;

    if (barEl) {
      var pct = max <= 0 ? 100 : Math.min(100, Math.max(0, (scroller.scrollTop / max) * 100));
      barEl.style.width = pct.toFixed(1) + '%';
    }

    agreeBtn.disabled = !reachedEnd;
    agreeBtn.classList.toggle('nx-tos-ready', reachedEnd);
    hintEl.classList.toggle('nx-tos-hint-done', reachedEnd);

    if (!reachedEnd) {
      hintEl.textContent = 'Scroll to the bottom to continue.';
    } else {
      hintEl.textContent = 'End of the Terms of Service reached.';
    }
  }

  /* ------------------------------------------------------------------ actions */

  function accept() {
    if (!reachedEnd) {
      hintEl.textContent = 'Scroll to the bottom of the Terms of Service first.';
      hintEl.classList.add('nx-tos-hint-warn');
      setTimeout(function () {
        if (hintEl) hintEl.classList.remove('nx-tos-hint-warn');
      }, 1600);
      return;
    }

    writeAcceptance(loadedSig, loadedEtag);
    close();
  }

  function decline() {
    if (!hintEl) return;
    hintEl.textContent = 'You must accept the Terms of Service to keep using Null X.';
    hintEl.classList.add('nx-tos-hint-warn');
    panel.classList.remove('nx-tos-shake');
    /* Force reflow so the animation can replay. */
    void panel.offsetWidth;
    panel.classList.add('nx-tos-shake');
  }

  function close() {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    panel = null;
    scroller = null;
    agreeBtn = null;
    hintEl = null;
    barEl = null;
    document.documentElement.classList.remove('nx-tos-locked');
    document.documentElement.style.overflow = previousOverflow;
  }

  function open() {
    if (overlay || hasAccepted()) return;
    ensureStyles();
    buildOverlay();
    loadTerms();
    refresh();
  }

  /* Accepting in another tab dismisses this one too. */
  try {
    window.addEventListener('storage', function (event) {
      if (!overlay) return;
      if (event && event.key && event.key !== ACCEPT_KEY) return;
      if (hasAccepted()) close();
    });
    document.addEventListener('visibilitychange', function () {
      if (overlay && hasAccepted()) close();
    });
    window.addEventListener('focus', function () {
      if (overlay && hasAccepted()) close();
    });
  } catch (e) {}

  /* --------------------------------------------------------------------- boot */

  function boot() {
    if (hasAccepted()) {
      verifyAcceptance();
      return;
    }
    whenCloakDone(open);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.__nxTosGate = {
    hasAccepted: hasAccepted,
    signature: function () { return loadedSig; },
    verify: verifyAcceptance,
    accept: accept,
    open: open,
    close: close,
    clear: clearAcceptance
  };
})();
