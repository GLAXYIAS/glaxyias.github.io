/* Old /UBG/ links that an old service worker still serves go to the root site. */
/* nx-old-link-redirect */
(function () {
  try {
    var p = location.pathname || "";
    if (p.indexOf("/UBG/") === 0) {
      location.replace("https://glaxyias.github.io" + p.slice(4) + location.search + location.hash);
    }
  } catch (e) {}
})();

/*
 * ad-blocker.js - blocks ad scripts, ad frames, ad requests and popups on your site.
 * IMPORTANT: load this as the FIRST script in <head> on every page.
 * To block more ad companies, just add their domain to the BLOCKED_DOMAINS list.
 */

/* Close guard for every game page. This file is the first script a game loads,
 * so starting the guard here covers a shared game link, a bookmark and a
 * brand-new browser that has no service worker yet. The worker adds the same
 * guard to pages it serves; the guard itself ignores a second copy.
 */
(function () {
  try {
    var rawPath = location.pathname || '';
    var path = rawPath;
    var isSync = path.indexOf('/lessons/_records/') === 0 || path.indexOf('/g/_sync/') === 0 || path.indexOf('/g/GameSaveData') === 0 || path.indexOf('/Games/GameSaveData') === 0;
    var isGame = ((path.indexOf('/lessons/') === 0 || path.indexOf('/g/') === 0 || path.indexOf('/Games/') === 0) && !isSync) ||
      /^\/(?:eagler-forge|eaglercraft[a-z0-9-]*|veck\.io|Bitcoin-clicker)(?:\/|$)/i.test(rawPath);
    if (!isGame) return;
    if (document.querySelector('script[src*="exit-check.js"], script[src*="nx-close-guard.js"]')) return;
    var script = document.createElement('script');
    script.src = (location.origin || '') + '/study-tools/exit-check.js?v=20261225popups1';
    script.async = false;
    var here = document.currentScript;
    if (here && here.parentNode) here.parentNode.insertBefore(script, here.nextSibling);
    else (document.head || document.documentElement).appendChild(script);
  } catch (e) {
    /* A game must still start if this fails. */
  }
})();

/* Account door for a direct game link. The game worker covers later visits;
 * this first script covers a brand-new visitor who has no worker installed
 * yet. It reads the same timestamp the home-page sign-in writes.
 */
(function () {
  /* Sign-in wall switch. Off for now: game links do not go to the sign-in
     page. Turn on together with the switch in study-tools/account-gate.js
     and study-helper.js. */
  var SIGN_IN_ON = false;
  if (!SIGN_IN_ON) return;
  try {
    var rawPath = location.pathname || '';
    var path = rawPath;
    var isSync = path.indexOf('/lessons/_records/') === 0 || path.indexOf('/g/_sync/') === 0 || path.indexOf('/g/GameSaveData') === 0 || path.indexOf('/Games/GameSaveData') === 0;
    var isNewPath = path.indexOf('/lessons/') === 0 && !isSync;
    var isOldPath = (path.indexOf('/g/') === 0 || path.indexOf('/Games/') === 0) && !isSync;
    if (!isNewPath && !isOldPath) return;
    if (typeof caches === 'undefined') return;
    var key = location.origin + '/__nx_auth_marker__';
    var maxAge = 2 * 60 * 60 * 1000;
    function sendToGate() {
      var next = rawPath + (location.search || '');
      /* A game page can carry a <base href> pointing at a CDN, so the
         gate address must be absolute or the player lands on that CDN. */
      location.replace((location.origin || '') + '/h/main.html?nxauth=required&next=' + encodeURIComponent(next));
    }
    caches.open('nx-auth-gate-v1').then(function (cache) {
      return cache.match(key);
    }).then(function (hit) {
      if (!hit) { sendToGate(); return; }
      return hit.text().then(function (value) {
        var written = Number(value);
        if (!isFinite(written) || written <= 0 || Date.now() - written >= maxAge) sendToGate();
      });
    }).catch(function () {
      /* Storage is blocked: keep the game playable instead of breaking it. */
    });
  } catch (e) {
    /* Never break a game because of the door check. */
  }
})();
(function () {
  'use strict';
  // Old console pages expect the page that opened them to provide this hook.
  // When a game is opened as its own page there is no such parent, so give it
  // a harmless one instead of letting the page crash before the game starts.
  try {
    if (typeof window.maeExportApis_ !== 'function') window.maeExportApis_ = function () {};
  } catch (e) {}
  // Load the old-Flash repair on game pages so the very first visit works too
  // (the service worker is not in control yet on that first visit).
  try {
    if (/^\/(?:lessons|g|Games)\//i.test(location.pathname) && !document.querySelector('script[src*="media-fix"]')) {
      var flashFix = document.createElement('script');
      flashFix.src = '/study-tools/media-fix.js?v=20261224keep2';
      flashFix.defer = true;
      document.head.appendChild(flashFix);
    }
  } catch (e) {}
  var BLOCKED_DOMAINS = [
    'doubleclick.net', 'googlesyndication.com', 'googleadservices.com',
    'adservice.google.com', 'pagead2.googlesyndication.com', 'googletagservices.com',
    'google-analytics.com', 'googletagmanager.com', '2mdn.net', 'admob.com',
    'adnxs.com', 'adsrvr.org', 'rubiconproject.com', 'pubmatic.com', 'openx.net',
    'criteo.com', 'criteo.net', 'casalemedia.com', 'indexww.com', 'smartadserver.com',
    'amazon-adsystem.com', 'advertising.com', 'adform.net', 'adition.com',
    'yieldmo.com', 'sharethrough.com', 'triplelift.com', 'media.net', 'bidswitch.net',
    'contextweb.com', 'lijit.com', 'sovrn.com', 'spotxchange.com', 'springserve.com',
    'teads.tv', 'seedtag.com', 'adcolony.com', 'applovin.com',
    'unityads.unity3d.com', 'ironsrc.com', 'supersonicads.com', 'vungle.com',
    'chartboost.com', 'inmobi.com', 'mopub.com', 'startapp.com',
    'taboola.com', 'outbrain.com', 'revcontent.com', 'mgid.com', 'zergnet.com',
    'content.ad', 'adblade.com',
    'popads.net', 'popcash.net', 'propellerads.com', 'propeller-tracking.com',
    'adsterra.com', 'exoclick.com', 'exosrv.com', 'juicyads.com', 'trafficjunky.net',
    'clickadu.com', 'hilltopads.net', 'richpush.co', 'a-ads.com', 'ad-maven.com',
    'admaven.com', 'adcash.com', 'bidvertiser.com', 'infolinks.com', 'adsco.re',
    'onclickads.net', 'monetag.com', 'galaksion.com', 'evadav.com', 'ero-advertising.com',
    'gamemonetize.com', 'gamedistribution.com', 'adinplay.com', 'playwire.com',
    'adsafeprotected.com', 'moatads.com', 'doubleverify.com',
    'scorecardresearch.com', 'quantserve.com', 'hotjar.com', 'facebook.net',
    'connect.facebook.net', 'imasdk.googleapis.com', 'script.ac', 'adthrive.com', 'raptive.com', 'adinplay.com', 'adnplay.com', 'marmalade.tv', 'btloader.com', 'confiant.com', 'snigelweb.com', 'freestar.com', 'pubmatic.com', 'rubiconproject.com'
  ];
  var BLOCKED_PATTERNS = [
    /\/pagead\//i, /adsbygoogle/i, /\/adserver/i, /\/ads\.js/i, /\/adframe/i,
    /\/advert/i, /[?&]adunit/i, /\/prebid/i, /\/popunder/i, /\/banner-ads?\//i
  ];
  function isBlocked(url) {
    if (!url || typeof url !== 'string') {
      try { url = String(url && url.href ? url.href : url); } catch (e) { return false; }
    }
    if (url.indexOf('data:') === 0 || url.indexOf('blob:') === 0) return false;
    var host;
    try { host = new URL(url, location.href).hostname.toLowerCase(); } catch (e) { return false; }
    if (host === location.hostname) {
      return BLOCKED_PATTERNS.some(function (p) { return p.test(url); });
    }
    for (var i = 0; i < BLOCKED_DOMAINS.length; i++) {
      var d = BLOCKED_DOMAINS[i].split('/')[0];
      if (host === d || host.endsWith('.' + d)) return true;
    }
    return BLOCKED_PATTERNS.some(function (p) { return p.test(url); });
  }
  function nodeIsBad(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'IFRAME' || tag === 'IMG' || tag === 'EMBED' ||
        tag === 'OBJECT' || tag === 'SOURCE' || tag === 'VIDEO') {
      return isBlocked(node.src || node.getAttribute('src') || node.data || '');
    }
    if (tag === 'LINK') return isBlocked(node.href);
    if (tag === 'INS' && /adsbygoogle/.test(node.className)) return true;
    return false;
  }
  function containsBad(node) {
    if (nodeIsBad(node)) return true;
    if (node && node.querySelectorAll) {
      var kids = node.querySelectorAll('script[src],iframe[src],img[src],embed[src],object[data],link[href],ins.adsbygoogle');
      for (var i = 0; i < kids.length; i++) if (nodeIsBad(kids[i])) return true;
    }
    return false;
  }
  function wrapInsert(proto, name) {
    var original = proto[name];
    if (!original) return;
    proto[name] = function () {
      for (var i = 0; i < arguments.length; i++) {
        if (arguments[i] && arguments[i].nodeType && containsBad(arguments[i])) {
          return arguments[i];
        }
      }
      return original.apply(this, arguments);
    };
  }
  ['appendChild', 'insertBefore', 'replaceChild'].forEach(function (n) { wrapInsert(Node.prototype, n); });
  ['append', 'prepend', 'before', 'after', 'replaceWith'].forEach(function (n) { wrapInsert(Element.prototype, n); });
  var origAdjacent = Element.prototype.insertAdjacentHTML;
  Element.prototype.insertAdjacentHTML = function (pos, html) {
    if (typeof html === 'string' && /<(script|iframe)[^>]+src=["']?([^"'\s>]+)/i.test(html)) {
      var m = html.match(/<(?:script|iframe)[^>]+src=["']?([^"'\s>]+)/i);
      if (m && isBlocked(m[1])) return;
    }
    return origAdjacent.call(this, pos, html);
  };
  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url);
      if (isBlocked(url)) return Promise.resolve(new Response('', { status: 200 }));
      return origFetch.apply(this, arguments);
    };
  }
  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (isBlocked(String(url))) {
      arguments[1] = 'data:,';
    }
    return origOpen.apply(this, arguments);
  };
  if (navigator.sendBeacon) {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url) {
      if (isBlocked(String(url))) return true;
      return origBeacon.apply(navigator, arguments);
    };
  }
  var origWindowOpen = window.open;
  window.open = function (url) {
    if (!url || isBlocked(String(url))) return null;
    /* Popups that are not caused by a click are already stopped by the
       browser. Do not also block the game tab: Firefox has no window.event,
       and a launch that is not a mouse click must still work there. */
    return origWindowOpen.apply(window, arguments);
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (a && isBlocked(a.href)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  try {
    window.adsbygoogle = window.adsbygoogle || { push: function () {}, loaded: true };
    window.googletag = window.googletag || { cmd: [], pubads: function () { return { addEventListener: function () {}, setTargeting: function () {} }; }, enableServices: function () {}, display: function () {}, defineSlot: function () { return null; } };
    window.canRunAds = true;
  } catch (e) {}
  var css = [
    'ins.adsbygoogle', '.adsbygoogle', '[id^="google_ads"]', '[id^="div-gpt-ad"]',
    '[class*="advert"]', '[id*="advert"]', '[class*="ad-banner"]', '[id*="ad-banner"]',
    '[class*="ad-container"]', '[id*="ad-container"]', '[class*="ad-wrapper"]',
    '[class*="sponsored"]', '[class*="banner-ad"]', '[id*="banner-ad"]',
    'iframe[src*="doubleclick"]', 'iframe[src*="googlesyndication"]',
    'iframe[src*="adsterra"]', 'iframe[src*="propeller"]', 'iframe[src*="exoclick"]',
    '.taboola', '.outbrain', '[id*="taboola"]', '[id*="outbrain"]', '[data-ad-slot]'
  ].join(',') + '{display:none!important;visibility:hidden!important;height:0!important;width:0!important;pointer-events:none!important}';
  function addStyle() {
    var s = document.createElement('style');
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
  addStyle();
  function sweep(root) {
    try {
      var found = root.querySelectorAll('script[src],iframe[src],img[src],embed[src],object[data],ins.adsbygoogle');
      for (var i = 0; i < found.length; i++) {
        if (nodeIsBad(found[i]) && found[i].parentNode) found[i].parentNode.removeChild(found[i]);
      }
    } catch (e) {}
  }
  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType !== 1) continue;
        if (nodeIsBad(n)) { if (n.parentNode) n.parentNode.removeChild(n); }
        else sweep(n);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', function () { sweep(document); });
})();

/* Stubs for games that talk to an ad SDK directly: with the SDK blocked the page must still run. */
(function () {
  window.__adsStubbed = true;
  var AD = /(googlesyndication|googleadservices|doubleclick|adsbygoogle|google-analytics|googletagmanager|googletagservices|adinplay|script\.ac|2mdn\.net|imasdk\.googleapis|adthrive|raptive|taboola|outbrain|adsterra|exoclick|popads|onclickads|juicyads|adcash|tsyndicate|hilltopads|monetag|ezoic|nitropay|playwire|venatus|btloader|confiant|snigel|freestar|pubmatic|rubiconproject)/i;
  var bad = function (url) { return !!url && AD.test(String(url)); };
  // Removing an ad node later still lets its request go out, so refuse the URL up front.
  [HTMLScriptElement.prototype, HTMLIFrameElement.prototype].forEach(function (proto) {
    try {
      var desc = Object.getOwnPropertyDescriptor(proto, "src");
      if (!desc || !desc.set) return;
      Object.defineProperty(proto, "src", {
        configurable: true,
        get: function () { return desc.get.call(this); },
        set: function (value) { if (bad(value)) { this.setAttribute("data-ad-blocked", "1"); return; } desc.set.call(this, value); }
      });
    } catch (e) {}
  });
  try {
    var write = document.write.bind(document);
    document.write = function (html) { if (bad(html)) return; return write(html); };
  } catch (e) {}
  var run = function (fn) { try { if (typeof fn === "function") fn(); } catch (e) {} };
  try {
    if (!window.aiptag) {
      window.aiptag = {
        cmd: { push: run, display: [], player: [] },
        consents: { all: false },
        adplayer: { addEventListener: function () {}, play: function () {}, pause: function () {} },
        ad: { onEvent: function () {}, addEventListener: function () {}, play: function () {} }
      };
    } else if (window.aiptag.cmd && typeof window.aiptag.cmd.push !== "function") {
      window.aiptag.cmd.push = run;
    }
  } catch (e) {}
  var css = [".adngin", "[id^=\"adngin\"]", "[id*=\"adinplay\"]", ".ad-slot", ".ad-slot-container",
    "[class*=\"adunit\"]", "[id*=\"adunit\"]", ".adsbygoogle"].join(",") +
    "{display:none!important;height:0!important;width:0!important;visibility:hidden!important}";
  var s = document.createElement("style");
  s.textContent = css;
  (document.head || document.documentElement).appendChild(s);
})();
/* Register the site-wide worker so ad requests are blocked in every nested document too. */
(function () {
  try {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/study-helper.js?v=20261225popups2", { scope: "/", updateViaCache: "none" }).catch(function () {});
    }
  } catch (e) {}
})();

/* Shared background: the pages that are built in the site's own colours take
   them from the background picked on the dashboard (see /themes/shared-page-theme.js).
   Pages with their own light or one-off designs are left alone. */
(function () {
  try {
    var PAGES = ['/student-profile/', '/student-handbook/', '/portal/'];
    var path = location.pathname;
    var wanted = PAGES.some(function (p) { return path.indexOf(p) === 0; });
    if (!wanted) return;
    if (document.querySelector('script[data-nx-page-theme]')) return;
    var script = document.createElement('script');
    script.src = '/appearance/page-theme.js?v=20261224keep2';
    script.setAttribute('data-nx-page-theme', '1');
    (document.head || document.documentElement).appendChild(script);
  } catch (e) {}
})();

/* Chat: the sign-in pass for private messages and the speed-ups. Written while
   the page is still being read, so both are in place before chat-app.js runs. */
(function () {
  try {
    if (document.readyState !== 'loading') return;
    var rawPath = location.pathname;
    var path = rawPath;
    if (path.indexOf('/study-groups/') === 0) {
      document.write('<script src="/study-groups/group-speedups.js?v=20261225popups2" data-nx-chat-perf="1"><\/script>');
      document.write('<script src="/study-groups/student-pass.js?v=20261224keep2" data-nx-chat-auth="1"><\/script>');
    } else if (path.indexOf('/portal/') === 0) {
      document.write('<script src="/study-groups/student-pass.js?v=20261224keep2" data-nx-chat-auth="1"><\/script>');
    }
  } catch (e) {}
})();

/* Shared audio-context watchdog for Unity/WebGL games. */
/* Keep Web Audio alive after tab switches, OS audio interruptions, or
   browser/device suspend events. Unity's built-in resume loop only runs until
   the context first starts, so a later suspension can leave the game silent
   until the player happens to click or tap. */
(function () {
  'use strict';
  if (window.__nxAudioWatchdog) return;
  window.__nxAudioWatchdog = true;
  var Native = window.AudioContext || window.webkitAudioContext;
  if (!Native) return;
  var contexts = [];
  function TrackedAudioContext() {
    var ctx = (window.Reflect && Reflect.construct)
      ? Reflect.construct(Native, arguments)
      : new Native();
    contexts.push(ctx);
    return ctx;
  }
  TrackedAudioContext.prototype = Native.prototype;
  try { Object.setPrototypeOf(TrackedAudioContext, Native); } catch (e) {}
  window.AudioContext = TrackedAudioContext;
  try { window.webkitAudioContext = TrackedAudioContext; } catch (e) {}

  function resumeAll() {
    if (document.visibilityState === 'hidden') return;
    for (var i = 0; i < contexts.length; i++) {
      var ctx = contexts[i];
      try {
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
          var p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
      } catch (e) {}
    }
  }
  function later() { setTimeout(resumeAll, 0); setTimeout(resumeAll, 250); }
  window.addEventListener('visibilitychange', function () {
    if (!document.hidden) later();
  }, true);
  window.addEventListener('focus', later, true);
  window.addEventListener('pageshow', later, true);
  ['pointerdown', 'mousedown', 'touchstart', 'keydown', 'click'].forEach(function (name) {
    window.addEventListener(name, resumeAll, { capture: true, passive: true });
  });
  setInterval(resumeAll, 1000);
})();

/* Site-wide voice chat. Every page loads this file, so this is the one place
   that puts the call button on the whole site. The button opens the call in a
   panel on the current page (no new tab, no frame); the call screen and its
   styles live in this repo. Only connection messages go to the small call
   server, plus one tiny count request for the public room number. */
(function () {
  try {
    if (window.__nxCallLoader) return;
    window.__nxCallLoader = true;
    if (location.pathname.endsWith('/study-groups/group-call.html')) return;
    var script = document.createElement('script');
    script.src = '/study-tools/group-call-widget.js?v=20261224keep2';
    script.async = true;
    script.setAttribute('data-nx-call', '1');
    (document.head || document.documentElement).appendChild(script);
  } catch (e) {}
})();

/* The games that are down stay listed in JS/nullx-app.js (nothing was deleted) so
   their files can be moved to Cloudflare R2 later. Until then, keep them out
   of the visible game library. */
(function () {
  'use strict';
  function hideDownGames() {
    try {
      if (window.NX_HIDDEN_GAMES) return;
      if (typeof _0xData === 'undefined' || typeof nxGameOutOfOrder !== 'function') return;
      var hidden = _0xData.filter(nxGameOutOfOrder);
      if (!hidden.length) return;
      window.NX_HIDDEN_GAMES = hidden;
      _0xData = _0xData.filter(function (game) { return !nxGameOutOfOrder(game); });
      var cards = document.querySelectorAll('#gameGrid .nx-game-out-of-order, #favoritesGrid .nx-game-out-of-order');
      for (var i = 0; i < cards.length; i++) {
        if (cards[i].parentNode) cards[i].parentNode.removeChild(cards[i]);
      }
    } catch (e) { /* the game library still works without this filter */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hideDownGames, { once: true });
  else setTimeout(hideDownGames, 0);
})();
