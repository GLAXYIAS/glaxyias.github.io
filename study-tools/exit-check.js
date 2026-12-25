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

/* Ask before closing a game tab.
 *
 * A "beforeunload" handler makes the browser show its own "Leave site?"
 * pop-up when someone tries to close or leave a game page. The browser only
 * shows it after the player has interacted with the page, so it never
 * interrupts normal browsing.
 *
 * Games open three ways, and all three carry the warning:
 *   1. As a normal page under /g/ (or a game site such as Eaglercraft).
 *      JS/ad-blocker.js is the first script on every game page and starts this
 *      file there, so even a first-time direct link has the guard.
 *   2. In the about:blank game tab built by JS/blank-tab-launcher.js. It marks
 *      just that tab, so the warning is not added to ordinary blank tabs.
 *   3. In a game page inside that tab. The game page notices it is framed by
 *      the same site and puts the warning on the tab that actually closes.
 *
 * The warning stays on unless close-warning popups are turned off below.
 */ (function () {
  'use strict';

  /* Close-warning popups are off for now. Set CLOSE_GUARD_ON to true to ask
     "Leave site?" again when a game tab closes. */
  var CLOSE_GUARD_ON = false;
  if (!CLOSE_GUARD_ON) return;

  if (window.__nxCloseGuard) return;
  window.__nxCloseGuard = true;

  /* Short window after clicking a real exit link or the game's own Back
     button, where leaving is the point. */
  var LEAVE_GRACE_MS = 2500;

  var TOP_KEY = '__nxCloseGuardTop';

  /* The game library, plus the separate game sites published under the same
     address. /g/_sync/ belongs to the site, not to a game. */
  function isGamePath(path) {
    try {
      /* A standalone game can mark its guard tag, so a newly added game page
         does not need a matching name in this list before the warning works. */
      var here = document.currentScript;
      if (here && here.getAttribute && here.getAttribute('data-nx-close-guard') === 'root') return true;
      var fullPath = String(path || window.location.pathname || '');
      path = fullPath;
      if (path.indexOf('/lessons/') === 0) {
        return path.indexOf('/lessons/_records/') !== 0;
      }
      if (path.indexOf('/g/') === 0) {
        return path.indexOf('/g/_sync/') !== 0;
      }
      if (path.indexOf('/Games/') === 0) {
        return path.indexOf('/Games/GameSaveData') !== 0 && path.indexOf('/g/_sync/') !== 0;
      }
      return /^\/(?:eagler-forge|eaglercraft[a-z0-9-]*|veck\.io|Bitcoin-clicker)(?:\/|$)/i.test(fullPath);
    } catch (e) {
      return false;
    }
  }

  function isLeaveControl(el) {
    try {
      return !!(el && el.closest && el.closest('#nx-back-btn, #err-home, .err-btn'));
    } catch (e) {
      return false;
    }
  }

  /* A link to another page is a deliberate exit, so let it through. Links to
     the same page (menus that use # or ?) and links that open a different tab
     do not count. */
  function linkLeavesPage(el) {
    try {
      var link = el && el.closest ? el.closest('a[href]') : null;
      if (!link) return false;
      if (link.hasAttribute('download')) return false;
      var href = link.getAttribute('href');
      if (!href || href.charAt(0) === '#') return false;
      var target = String(link.getAttribute('target') || '').toLowerCase();
      if (target && target !== '_self' && target !== '_top' && target !== '_parent') return false;
      var next = new URL(link.href, window.location.href);
      if (next.origin !== window.location.origin) return true;
      return next.pathname !== window.location.pathname || next.search !== window.location.search;
    } catch (e) {
      return false;
    }
  }

  /* One warning on one window. Armed as soon as it is created; the browser
     itself stays quiet until the player has touched the page. */
  function createGuard(win) {
    var state = { armed: false, leaving: false, handler: null };
    state.handler = function (event) {
      if (!state.armed || state.leaving) return;
      if (win.__nxCloseGuardLeave) return;
      event.preventDefault();
      event.returnValue = '';
      return '';
    };
    win.addEventListener('beforeunload', state.handler);
    state.arm = function () { state.armed = true; };
    state.leaveSoon = function () {
      state.leaving = true;
      win.setTimeout(function () { state.leaving = false; }, LEAVE_GRACE_MS);
    };
    return state;
  }

  function topGuard(win) {
    try {
      if (win[TOP_KEY]) return win[TOP_KEY];
      var guard = createGuard(win);
      guard.arm();
      win[TOP_KEY] = guard;
      return guard;
    } catch (e) {
      return null;
    }
  }

  function markLeave(win, guard) {
    try {
      win.__nxCloseGuardLeave = true;
      win.setTimeout(function () { win.__nxCloseGuardLeave = false; }, LEAVE_GRACE_MS);
    } catch (e) {}
    if (guard) guard.leaveSoon();
  }

  /* ---- a game page inside a same-origin frame --------------------------- */

  function guardFrame() {
    var topWin;
    try {
      topWin = window.top;
      if (!topWin || topWin === window) return false;
      /* Throws when the page that framed this game belongs to another site. */
      void topWin.document;
    } catch (e) {
      return false;
    }

    var guard = topGuard(topWin);
    if (!guard) return false;

    function onLeave(event) {
      var target = event ? event.target : null;
      if (isLeaveControl(target) || linkLeavesPage(target)) {
        markLeave(topWin, guard);
      }
    }

    try {
      document.addEventListener('pointerdown', onLeave, true);
      document.addEventListener('click', onLeave, true);
    } catch (e) {}

    return true;
  }

  /* ---- game tab opened by JS/blank-tab-launcher.js ------------------------ */

  function attachPopup(w) {
    if (!w) return false;
    try {
      if (w.__nxCloseGuardTab && w[TOP_KEY]) return true;
      w.__nxCloseGuardTab = true;
      var guard = topGuard(w);
      if (!guard) return false;

      function onLeave(event) {
        var target = event ? event.target : null;
        if (target && target.closest && target.closest('#nx-back-btn, #err-home, .err-btn')) {
          markLeave(w, guard);
        }
      }

      try {
        w.document.addEventListener('pointerdown', onLeave, true);
        w.document.addEventListener('click', onLeave, true);
      } catch (e) {}
      return true;
    } catch (e) {
      return false;
    }
  }

  var nativeOpen = window.open;
  if (typeof nativeOpen === 'function' && !nativeOpen.__nxCloseGuard) {
    var guardedOpen = function () {
      /* Only the game tab opened by JS/blank-tab-launcher.js sets this mark.
         Other blank pop-ups (a cloak or a normal new tab) are left alone. */
      var isGameTab = false;
      try {
        if (window.__nxCloseGuardGameTab) {
          isGameTab = true;
          window.__nxCloseGuardGameTab = false;
        }
      } catch (e) {}
      var popup = nativeOpen.apply(window, arguments);
      try {
        var target = arguments.length ? String(arguments[0] || '') : '';
        if (isGameTab && popup && popup !== window && (target === '' || target === 'about:blank')) {
          attachPopup(popup);
        }
      } catch (e) {}
      return popup;
    };
    guardedOpen.__nxCloseGuard = true;
    try {
      window.open = guardedOpen;
    } catch (e) {}
  }

  /* ---- the page itself is a game --------------------------------------- */

  if (window.__nxCloseGuardTab) {
    /* The guarded game tab has its own copy of this file. If the opener's
       guard was missing, this copy still puts the warning on the tab. */
    attachPopup(window);
  } else if (isGamePath()) {
    if (window.top !== window.self) {
      guardFrame();
    } else {
      var selfGuard = createGuard(window);
      selfGuard.arm();
      try { window.__nxCloseGuardSelf = selfGuard; } catch (e) {}

      function onLeave(event) {
        var target = event ? event.target : null;
        if (isLeaveControl(target) || linkLeavesPage(target)) {
          markLeave(window, selfGuard);
        }
      }
      try {
        document.addEventListener('pointerdown', onLeave, true);
        document.addEventListener('click', onLeave, true);
      } catch (e) {}
    }
  }

  window.nxCloseGuard = {
    isArmed: function () {
      try {
        if (window.top !== window.self) {
          return !!(window.top[TOP_KEY] && window.top[TOP_KEY].armed);
        }
        if (window[TOP_KEY] && window[TOP_KEY].armed) return true;
        return !!(window.__nxCloseGuardSelf && window.__nxCloseGuardSelf.armed);
      } catch (e) {
        return false;
      }
    },
    isGamePath: isGamePath,
    isEnabled: function () { return true; },
    arm: function () {
      try {
        if (window.top !== window.self) {
          if (window.top[TOP_KEY]) window.top[TOP_KEY].arm();
        } else if (window.__nxCloseGuardSelf) {
          window.__nxCloseGuardSelf.arm();
        }
      } catch (e) {}
    },
    attachPopup: attachPopup
  };
})();
