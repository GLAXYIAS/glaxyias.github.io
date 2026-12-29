/*
 * Runtime shim for the single-file offline copy of the Null X home page.
 *
 * scripts/build-offline.mjs reads this file, replaces the four NX_OFFLINE_*
 * placeholder tokens below (embedded files, full-site URL, placeholder
 * picture, save server), syntax-checks the result, and inlines it at the top
 * of the offline <head>. It runs before any page script.
 *
 * What it does:
 *   - serves later-loaded helper scripts and small JSON files from embedded
 *     base64 copies, lets the Cloud Sync Import Save / Export Save requests
 *     reach the site's save server on the main site's own offline page as
 *     they do on the full site, hands those two buttons over to
 *     https://glaxyias.github.io/offline.html on any other host (its storage
 *     is the one the games use), and refuses every other network request,
 *   - points <img>, innerHTML pictures, and inline background pictures at
 *     embedded pictures or the neutral cover,
 *   - turns the duplicate stylesheet link the page adds into an empty data URL,
 *   - blocks service-worker registration and unregisters old root workers,
 *   - sends every game launch to the full site on https://glaxyias.github.io/,
 *     where the site's service worker loads the game files from the GitHub
 *     nullx-games repository first and from the Cloudflare R2 bucket as a
 *     backup, instead of opening a missing file on this copy's host,
 *   - shows a short note for links and sidebar buttons that lead to pages
 *     which are not part of the one-file copy,
 *   - when the address carries "filecheck" (offline.html?filecheck or
 *     #filecheck), sends the browser to https://glaxyias.github.io/file-check.html,
 *     the file test page (the offline home page with a Files menu that turns
 *     single files on from the full site). A normal load without that marker
 *     never leaves the offline page,
 *   - on that file test page only (it sets window.__NX_FILE_TEST__), a file
 *     whose path is in __NX_FILE_TEST__.ok is served from
 *     https://glaxyias.github.io/ instead of the embedded copy or the empty
 *     reply below, so the page uses the real file the way the main site does.
 *     Without that marker (the normal offline page) nothing changes.
 */
(function () {
  'use strict';
  var FILES = __NX_OFFLINE_FILES__;
  var FULL_SITE = __NX_OFFLINE_FULL_SITE__;
  var PLACEHOLDER = __NX_OFFLINE_PLACEHOLDER__;
  var SAVE_API = __NX_OFFLINE_SAVE_API__;
  var SITE_ORIGIN = FULL_SITE.replace(/\/+$/, '');
  var ON_MAIN_SITE = false;
  try { ON_MAIN_SITE = location.origin === SITE_ORIGIN; } catch (e) {}
  var cache = {};

  /* The file check is opt-in through the address. Nothing else turns it on.
     The check page lives on the main site, which is where the files it tests
     live too. A normal open never has this marker and stays here. */
  var FILE_CHECK = false;
  try {
    FILE_CHECK = /[?&]filecheck(?:=|&|$)/.test(location.search) || /^#filecheck(?:&|$)/.test(location.hash);
  } catch (e) {}
  if (FILE_CHECK && !window.__NX_FILE_TEST__) {
    try { window.location.replace(SITE_ORIGIN + '/file-check.html'); } catch (e) {}
  }

  /* Games open on the full site in this tab. The page's about:blank game-tab
     launcher would treat that full-site address as another site and wrap the
     game in its iframe player, which this file blocks with its strict policy.
     Its own start-up flag keeps that launcher off. */
  try { window.__nxGameAboutBlank = true; } catch (e) {}

  function decode(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function isImageKey(key) {
    return /\.(?:svg|png|jpe?g|gif|webp|ico|avif|bmp)$/i.test(key);
  }

  function mimeFor(key) {
    if (/\.json$/i.test(key)) return 'application/json;charset=utf-8';
    if (/\.html$/i.test(key)) return 'text/html;charset=utf-8';
    if (/\.css$/i.test(key)) return 'text/css;charset=utf-8';
    if (/\.svg$/i.test(key)) return 'image/svg+xml';
    if (/\.png$/i.test(key)) return 'image/png';
    if (/\.jpe?g$/i.test(key)) return 'image/jpeg';
    if (/\.gif$/i.test(key)) return 'image/gif';
    if (/\.webp$/i.test(key)) return 'image/webp';
    if (/\.ico$/i.test(key)) return 'image/x-icon';
    return 'text/javascript;charset=utf-8';
  }

  function pathOf(url) {
    var p;
    try { p = new URL(String(url), location.href).pathname; } catch (e) { p = String(url); }
    try { p = decodeURIComponent(p); } catch (e) {}
    return p.replace(/\\/g, '/').split('?')[0].split('#')[0];
  }

  function keyFor(url, kind) {
    var p = pathOf(url);
    var keys = Object.keys(FILES);
    var i, k;
    function allowed(key) {
      if (kind === 'image') return isImageKey(key);
      if (kind === 'data') return !isImageKey(key);
      return true;
    }
    for (i = 0; i < keys.length; i += 1) {
      k = keys[i];
      if (!allowed(k)) continue;
      if (p === k || p === '/' + k || (p.length > k.length + 1 && p.slice(-(k.length + 1)) === '/' + k)) return k;
    }
    /* Inline scripts have no .src, so some loaders resolve a bare file name
       (for example "JS/tab-launcher.js"). Match those by file name. */
    var base = p.split('/').pop();
    for (i = 0; i < keys.length; i += 1) {
      k = keys[i];
      if (allowed(k) && k.split('/').pop() === base) return k;
    }
    return null;
  }

  function dataUrl(key) {
    if (!cache[key]) {
      // The emoji replacer copies itself into frames by cutting its own
      // "study-tools/emoji-replacer.js" address off its script address and
      // adding that path again. With a data: script address that makes an
      // invalid frame address, so on the file test page give this one copy a
      // fragment shaped like that path: the script bytes stay the same and a
      // frame gets a valid data: address for the same copy.
      var tail = testPage() && key === 'study-tools/emoji-replacer.js' ? '#' + key : '';
      cache[key] = 'data:' + mimeFor(key) + ';base64,' + FILES[key] + tail;
    }
    return cache[key];
  }

  /* The file test page (file-check.html) sets window.__NX_FILE_TEST__. Its
     loader adds a path to __NX_FILE_TEST__.ok only after the real file was
     downloaded from the full site with the cache off and matched the real
     size and SHA-256. A file whose path is in that list is served from
     https://glaxyias.github.io/ instead of the embedded copy (or the empty
     reply the hooks below would use), so the page uses the real file just as
     the main site does. Without that marker (the normal offline page) this
     returns null every time. */
  function testApproved(raw) {
    var t = window.__NX_FILE_TEST__;
    if (!t || !t.ok) return null;
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    var u;
    try { u = new URL(s, SITE_ORIGIN + '/'); } catch (e) { return null; }
    if (u.origin !== SITE_ORIGIN) return null;
    var p = u.pathname;
    try { p = decodeURIComponent(p); } catch (e) {}
    p = p.replace(/^\/+/, '');
    return t.ok[p] ? u.href : null;
  }

  function testPage() {
    return Boolean(window.__NX_FILE_TEST__);
  }

  function lookup(url) {
    var key = keyFor(url, 'data');
    return key ? { key: key, bytes: decode(FILES[key]) } : null;
  }

  /* Pictures: embedded ones become data URLs; anything that is not in the
     offline file becomes the neutral cover instead of a broken image. */
  function assetUrl(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return s;
    if (/^(?:data:|blob:|about:)/i.test(s)) return s;
    var real = testApproved(s);
    if (real) return real;
    var key = /^[a-z][a-z0-9+.-]*:/i.test(s) || s.indexOf('//') === 0 ? null : keyFor(s, 'image');
    return key ? dataUrl(key) : PLACEHOLDER;
  }

  /* A style sheet link the page sets: on the file test page a turned-on style
     sheet (or a link to another site, the Font Awesome style sheet) keeps its
     real address; everything else becomes the empty style sheet as before. */
  function stylesheetHref(value) {
    var real = testApproved(value);
    if (!real && testPage() && /^https?:\/\//i.test(String(value).trim())) real = String(value).trim();
    return real || 'data:text/css,';
  }

  function rewriteHtml(html) {
    if (typeof html !== 'string' || html.indexOf('src') === -1) return html;
    try {
      return html.replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2/gi, function (all, pre, quote, value) {
        return pre + quote + assetUrl(value) + quote;
      });
    } catch (e) { return html; }
  }

  function rewriteCssUrls(text) {
    if (text.indexOf('url(') === -1) return text;
    try {
      return text.replace(/url\(\s*(["']?)(.*?)\1\s*\)/gi, function (all, quote, value) {
        return 'url("' + assetUrl(value) + '")';
      });
    } catch (e) { return text; }
  }

  /* Later-loaded helper scripts come from the embedded copies; anything else
     is replaced with an empty script so the browser never opens a connection. */
  try {
    var desc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
    if (desc && desc.set) {
      Object.defineProperty(HTMLScriptElement.prototype, 'src', {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set: function (value) {
          var real = testApproved(value);
          if (real) { desc.set.call(this, real); return; }
          var key = keyFor(value, 'data');
          desc.set.call(this, key ? dataUrl(key) : 'data:text/javascript,');
        }
      });
    }
  } catch (e) {}

  /* The page shows pictures through <img> tags built in HTML strings and set
     with img.src, and it adds one duplicate stylesheet link. Rewrite the
     pictures to the embedded copies (or the neutral cover) and turn the
     stylesheet link into an empty inline style so nothing leaves the file. */
  try {
    var imgDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (imgDesc && imgDesc.set) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        enumerable: imgDesc.enumerable,
        get: imgDesc.get,
        set: function (value) { imgDesc.set.call(this, assetUrl(value)); }
      });
    }
    var htmlDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (htmlDesc && htmlDesc.set) {
      Object.defineProperty(Element.prototype, 'innerHTML', {
        configurable: true,
        enumerable: htmlDesc.enumerable,
        get: htmlDesc.get,
        set: function (value) { htmlDesc.set.call(this, rewriteHtml(String(value))); }
      });
    }
    var origInsert = Element.prototype.insertAdjacentHTML;
    if (origInsert) {
      Element.prototype.insertAdjacentHTML = function (position, html) {
        return origInsert.call(this, position, rewriteHtml(String(html)));
      };
    }
    var origSetAttr = Element.prototype.setAttribute;
    if (origSetAttr) {
      Element.prototype.setAttribute = function (name, value) {
        var n = String(name).toLowerCase();
        if (n === 'src' && this.tagName === 'IMG') value = assetUrl(value);
        else if (n === 'href' && this.tagName === 'LINK' && /stylesheet/i.test(this.rel || '')) value = stylesheetHref(value);
        return origSetAttr.call(this, name, value);
      };
    }
    var linkDesc = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'href');
    if (linkDesc && linkDesc.set) {
      Object.defineProperty(HTMLLinkElement.prototype, 'href', {
        configurable: true,
        enumerable: linkDesc.enumerable,
        get: linkDesc.get,
        set: function (value) {
          linkDesc.set.call(this, /stylesheet/i.test(this.rel || '') ? stylesheetHref(value) : value);
        }
      });
    }
  } catch (e) {}

  /* Inline background pictures (spotlight and daily item artwork) take the
     same embedded/placeholder paths as <img> tags. Scripts set them through
     element.style, which changes the style attribute, so a watcher rewrites
     that attribute before the browser starts loading the picture. */
  try {
    var origSetProp = CSSStyleDeclaration.prototype.setProperty;
    if (origSetProp) {
      CSSStyleDeclaration.prototype.setProperty = function (name, value, priority) {
        if (/^background(?:-image)?$/i.test(String(name))) value = rewriteCssUrls(String(value));
        return origSetProp.call(this, name, value, priority);
      };
    }
    var origStyleSetAttr = Element.prototype.setAttribute;
    var fixStyleAttr = function (el) {
      try {
        if (!el || !el.getAttribute) return;
        var st = el.getAttribute('style');
        if (st && st.indexOf('url(') !== -1) {
          var next = rewriteCssUrls(st);
          if (next !== st && origStyleSetAttr) origStyleSetAttr.call(el, 'style', next);
        }
      } catch (e) {}
    };
    var mo = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i += 1) {
        var m = mutations[i];
        if (m.type === 'attributes') {
          fixStyleAttr(m.target);
        } else if (m.addedNodes) {
          for (var j = 0; j < m.addedNodes.length; j += 1) {
            var n = m.addedNodes[j];
            if (!n || n.nodeType !== 1) continue;
            if (n.hasAttribute && n.hasAttribute('style')) fixStyleAttr(n);
            if (n.querySelectorAll) {
              var styled = n.querySelectorAll('[style*="url("]');
              for (var k = 0; k < styled.length; k += 1) fixStyleAttr(styled[k]);
            }
          }
        }
      }
    });
    mo.observe(document.documentElement || document, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
  } catch (e) {}

  /* Service workers need a server and network files; this copy has neither.
     Block new registrations and retire old workers from earlier versions of
     the site (but keep the main site's own /study-helper.js worker). */
  try {
    if (navigator.serviceWorker) {
      if (typeof navigator.serviceWorker.register === 'function') {
        navigator.serviceWorker.register = function () {
          return Promise.reject(new Error('Offline copy: service workers are off.'));
        };
      }
      if (typeof navigator.serviceWorker.getRegistrations === 'function') {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          for (var i = 0; i < regs.length; i += 1) {
            var r = regs[i];
            var worker = r.active || r.waiting || r.installing;
            var url = worker && worker.scriptURL ? worker.scriptURL : '';
            if (!/\/study-helper\.js(?:$|[?#])/.test(url)) { try { r.unregister(); } catch (e) {} }
          }
        }).catch(function () {});
      }
    }
  } catch (e) {}

  /* Only the save server's Load and Save calls may leave this page, so the
     Cloud Sync Import Save and Export Save buttons behave as they do on the
     full site when they run here (on https://glaxyias.github.io/). Other
     calls to that server (for example the network-status check the page makes
     on load) and every other address stay blocked. */
  function isSaveApiRequest(url) {
    try {
      var target = new URL(String(url), location.href);
      var api = new URL(SAVE_API.url);
      if (target.protocol !== 'https:' || target.origin !== api.origin) return false;
      return SAVE_API.paths.indexOf(target.pathname) !== -1;
    } catch (e) {
      return false;
    }
  }

  /* The page asks for small JSON files (study plans, version). Answer them from
     the embedded copies; pass save-server requests through; refuse every
     other request. */
  try {
    var nativeFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || String(input);
      if (isSaveApiRequest(url)) return nativeFetch.call(window, input, init);
      var real = testApproved(url);
      if (real) return nativeFetch.call(window, typeof input === 'string' ? real : input, init);
      var hit = lookup(url);
      if (hit) {
        return Promise.resolve(new Response(hit.bytes, { status: 200, headers: { 'Content-Type': mimeFor(hit.key) } }));
      }
      return Promise.reject(new TypeError('Offline copy: network access is off.'));
    };
  } catch (e) {}

  /* ---- Cloud Sync -------------------------------------------------------
   * The games open on https://glaxyias.github.io/ and read their saves from
   * that site's browser storage. On the main site's own offline page
   * (https://glaxyias.github.io/offline.html) the Import Save and Export Save
   * buttons use the save server directly, exactly like the full site. A copy
   * opened from file:// or from another host (for example
   * https://glaeesas.github.io/) has different storage, so its Save buttons
   * open the same offline page on https://glaxyias.github.io/ and run the same
   * action there, where the games can see the result. */
  function cloudActionFor(button) {
    var code = (button && button.getAttribute && button.getAttribute('onclick')) || '';
    if (/cloudLoad\s*\(/.test(code)) return 'import';
    if (/cloudSave\s*\(/.test(code)) return 'export';
    return '';
  }

  function runRequestedCloudAction() {
    if (!ON_MAIN_SITE) return;
    var action = '';
    try { action = new URLSearchParams(location.search).get('nx-save') || ''; } catch (e) {}
    if (action !== 'import' && action !== 'export') return;
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
    var msg = document.getElementById('dashboard-sync-msg');
    try { if (msg && msg.scrollIntoView) msg.scrollIntoView({ block: 'center' }); } catch (e) {}
    if (action === 'import' && typeof window.cloudLoad === 'function') {
      window.cloudLoad('dashboard-sync-msg', true);
    } else if (action === 'export' && typeof window.cloudSave === 'function') {
      /* Export stays off until the cloud-save check is done, exactly as on the
         full site; for a guest that check ends after five seconds. */
      if (window.NXSaveGate && typeof window.NXSaveGate.whenReady === 'function') {
        window.NXSaveGate.whenReady(function () { window.cloudSave('dashboard-sync-msg', true); });
      } else {
        window.cloudSave('dashboard-sync-msg', true);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runRequestedCloudAction);
  } else {
    runRequestedCloudAction();
  }

  /* ---- Games ------------------------------------------------------------
   * Games are not inside this one-file copy. Their files live on the full
   * site, where its service worker serves each game from the GitHub
   * nullx-games repository and falls back to the Cloudflare R2 bucket. A
   * relative game address would open a missing page on this copy's host, so
   * point every relative game address at the full site. Addresses on other
   * sites (including games with their own full address) stay as they are. */
  function fullSiteGameUrl(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return s;
    if (s.indexOf('//') === 0) return 'https:' + s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return s;
    return SITE_ORIGIN + '/' + s.replace(/^(?:\.\.?\/)+/, '').replace(/^\/+/, '');
  }

  function routeGameUrls() {
    var lists = [];
    try { if (typeof _0xData !== 'undefined' && Array.isArray(_0xData)) lists.push(_0xData); } catch (e) {}
    try { if (Array.isArray(window.NX_HIDDEN_GAMES)) lists.push(window.NX_HIDDEN_GAMES); } catch (e) {}
    for (var li = 0; li < lists.length; li += 1) {
      var list = lists[li];
      for (var i = 0; i < list.length; i += 1) {
        var game = list[i];
        if (!game || typeof game !== 'object' || typeof game.url !== 'string') continue;
        var next = fullSiteGameUrl(game.url);
        if (next !== game.url) game.url = next;
      }
    }
  }

  /* Settings offers a "player frame" that wraps a game in an iframe. This
     one-file copy cannot show frames (its security policy allows none), so a
     game must open directly. Leave the saved choice as the player set it and
     only pause it while the game starts. */
  function pauseIframePreference() {
    var key = 'nx_use_iframe_v2';
    var saved = null;
    try { saved = localStorage.getItem(key); } catch (e) {}
    if (saved !== 'true') return function () {};
    try { localStorage.setItem(key, 'false'); } catch (e) { return function () {}; }
    return function () {
      try {
        if (saved === null) localStorage.removeItem(key);
        else localStorage.setItem(key, saved);
      } catch (e) {}
    };
  }

  /* Page scripts wrap window.launchGame (for launch stats, tab cloaks and
     other checks) and usually call the wrapper they replaced. Put a small
     wrapper into that chain, and again whenever another script adds a new
     wrapper on top, so the game address is routed and the game opens direct
     before the page opens it. */
  function wrapGameLaunch() {
    var current = window.launchGame;
    if (typeof current !== 'function' || current.__nxOfflineGamesRouted) return false;
    var wrapped = function () {
      routeGameUrls();
      var resume = pauseIframePreference();
      try { return current.apply(this, arguments); } finally { resume(); }
    };
    wrapped.__nxOfflineGamesRouted = true;
    try {
      for (var key in current) {
        if (Object.prototype.hasOwnProperty.call(current, key)) wrapped[key] = current[key];
      }
    } catch (e) {}
    try { window.launchGame = wrapped; } catch (e) { return false; }
    return true;
  }

  /* The 18+ warning opens nxBeginGame later from its dialog, after the launch
     call has returned. Cover that path with the same direct-open wrapper. */
  function wrapGameBegin() {
    var current = window.nxBeginGame;
    if (typeof current !== 'function' || current.__nxOfflineDirectOpen) return false;
    var wrapped = function () {
      var resume = pauseIframePreference();
      try { return current.apply(this, arguments); } finally { resume(); }
    };
    wrapped.__nxOfflineDirectOpen = true;
    try { window.nxBeginGame = wrapped; } catch (e) { return false; }
    return true;
  }

  function hookGameLaunch() {
    routeGameUrls();
    wrapGameLaunch();
    wrapGameBegin();
  }

  hookGameLaunch();
  var launchTries = 0;
  var launchTimer = setInterval(function () {
    launchTries += 1;
    hookGameLaunch();
    if (launchTries >= 200) clearInterval(launchTimer);
  }, 150);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hookGameLaunch);
  } else {
    hookGameLaunch();
  }

  var toast = null;
  var toastTimer = null;
  function showToast() {
    try {
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'nx-offline-toast';
        toast.setAttribute('role', 'status');
        toast.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483647;max-width:min(92vw,560px);padding:14px 18px;border-radius:12px;border:1px solid rgba(255,138,0,.5);background:#120c06;color:#ffd7a8;font:600 14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center;box-shadow:0 14px 40px rgba(0,0,0,.6)';
        document.body.appendChild(toast);
      }
      toast.innerHTML = 'This offline copy has the home page only. Open <a href="' + FULL_SITE + '" target="_blank" rel="noopener" style="color:#ffb35c;text-decoration:underline">' + FULL_SITE.replace(/^https?:\/\//, '') + '</a> for the full site.';
      toast.style.display = 'block';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { if (toast) toast.style.display = 'none'; }, 6000);
    } catch (e) {}
  }

  /* Links and sidebar buttons that lead to other pages cannot work in a
     one-file copy. Explain that instead of opening a missing file or running
     a page script that needs the network. Real links to other websites still
     open normally. A game card is not a link, so run the page's own game
     launch here, after routing the game address to the full site. This also
     keeps cards that page scripts would open themselves on the full site. */
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!ON_MAIN_SITE) {
      var cloudButton = event.target && event.target.closest ? event.target.closest('button[onclick]') : null;
      var cloudAction = cloudActionFor(cloudButton);
      if (cloudAction) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        window.location.href = SITE_ORIGIN + '/offline.html?nx-save=' + cloudAction;
        return;
      }
    }
    var gameCard = event.target && event.target.closest ? event.target.closest('.game-card[data-game-id]') : null;
    if (gameCard) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      routeGameUrls();
      if (typeof window.launchGame === 'function') window.launchGame(gameCard.getAttribute('data-game-id'));
      return;
    }
    var pageButton = event.target && event.target.closest ? event.target.closest('#nav-extras, #nav-calculator, #nav-communications') : null;
    if (pageButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      showToast();
      return;
    }
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    var raw = link.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#') return;
    var url;
    try { url = new URL(link.href, location.href); } catch (e) { return; }
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== location.origin) return;
    if (url.protocol !== 'file:' && url.protocol !== location.protocol) return;
    event.preventDefault();
    event.stopPropagation();
    showToast();
  }, true);
})();
