/* Ask before closing a game tab.
 *
 * A "beforeunload" handler makes the browser show its own "Leave site?"
 * pop-up when someone tries to close or leave a game page. The browser only
 * shows it after the player has clicked or typed, so it never interrupts
 * normal browsing.
 *
 * Games open in two ways:
 *   1. The about:blank game tab built by JS/game-about-blank.js. This file runs
 *      on the home page and attaches the handler to that game tab.
 *   2. A game page opened directly. ad-sw.js adds this file to /Games/ pages,
 *      and it arms itself once the player starts using the page.
 */
(function () {
  'use strict';

  if (window.__nxCloseGuard) return;
  window.__nxCloseGuard = true;

  /* Only the page the user can close (the tab itself) needs the warning.
     Game frames inside a tab are covered by the tab that holds them. */
  if (window.top !== window.self) return;

  /* A game that isn't a canvas needs a few seconds on the page before we arm,
     so its own menu links can still open the next screen without a pop-up. */
  var ARM_AFTER_MS = 8000;

  /* Short window after clicking a real link, where leaving is the point. */
  var LEAVE_GRACE_MS = 2500;

  var bootAt = Date.now();
  var armed = false;
  var interacted = false;
  var leaving = false;
  var settleTimer = null;

  function nowMs() {
    return Date.now();
  }

  function isGamePath() {
    try {
      return /^\/Games\//i.test(window.location.pathname || '');
    } catch (e) {
      return false;
    }
  }

  function pageHasCanvas() {
    try {
      return !!document.querySelector('canvas');
    } catch (e) {
      return false;
    }
  }

  function inTypingField(el) {
    try {
      if (!el || !el.tagName) return false;
      var tag = el.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
      return !!(el.isContentEditable || (el.closest && el.closest('[contenteditable="true"]')));
    } catch (e) {
      return false;
    }
  }

  function insideCanvas(el) {
    try {
      return !!(el && el.closest && el.closest('canvas'));
    } catch (e) {
      return false;
    }
  }

  function onBeforeUnload(event) {
    if (!armed || leaving) return;
    event.preventDefault();
    event.returnValue = '';
    return '';
  }

  function arm() {
    if (armed) return;
    armed = true;
    window.addEventListener('beforeunload', onBeforeUnload);
  }

  function leaveSoon() {
    leaving = true;
    window.setTimeout(function () {
      leaving = false;
    }, LEAVE_GRACE_MS);
  }

  /* A link to another page is a deliberate exit, so let it through. Links to
     the same page (menus that use # or ?) do not count. */
  function linkLeavesPage(el) {
    try {
      var link = el && el.closest ? el.closest('a[href]') : null;
      if (!link) return false;
      var href = link.getAttribute('href');
      if (!href || href.charAt(0) === '#') return false;
      var next = new URL(link.href, window.location.href);
      if (next.origin !== window.location.origin) return true;
      return next.pathname !== window.location.pathname || next.search !== window.location.search;
    } catch (e) {
      return false;
    }
  }

  function armWhenSettled() {
    if (armed || !interacted) return;
    var left = ARM_AFTER_MS - (nowMs() - bootAt);
    if (left <= 0) {
      arm();
      return;
    }
    if (settleTimer) return;
    settleTimer = window.setTimeout(function () {
      settleTimer = null;
      if (interacted) arm();
    }, left);
  }

  function onPointer(event) {
    interacted = true;
    var target = event ? event.target : null;
    if (target && target.closest && target.closest('#nx-back-btn, #err-home')) {
      leaveSoon();
      return;
    }
    if (linkLeavesPage(target)) {
      leaveSoon();
      return;
    }
    if (insideCanvas(target)) {
      arm();
      return;
    }
    armWhenSettled();
  }

  function onKey(event) {
    if (inTypingField(event ? event.target : null)) return;
    interacted = true;
    if (pageHasCanvas()) {
      arm();
      return;
    }
    armWhenSettled();
  }

  /* ---- game tab opened by JS/game-about-blank.js ------------------------- */

  function attachPopup(w) {
    if (!w) return false;
    try {
      if (w.__nxCloseGuardTab) return true;
      w.__nxCloseGuardTab = true;
      w.addEventListener('beforeunload', function (event) {
        if (w.__nxCloseGuardLeave) return;
        event.preventDefault();
        event.returnValue = '';
        return '';
      });
      try {
        w.document.addEventListener('pointerdown', function (event) {
          var target = event ? event.target : null;
          if (!target || !target.closest) return;
          if (!target.closest('#nx-back-btn, #err-home, .err-btn')) return;
          w.__nxCloseGuardLeave = true;
          w.setTimeout(function () {
            w.__nxCloseGuardLeave = false;
          }, LEAVE_GRACE_MS);
        }, true);
      } catch (e) {}
      return true;
    } catch (e) {
      return false;
    }
  }

  function watchPopup(w) {
    if (!w) return;
    var tries = 0;
    var timer = window.setInterval(function () {
      tries += 1;
      try {
        if (w.closed) {
          window.clearInterval(timer);
          return;
        }
        if (w.document && w.document.getElementById('nx-game-frame')) {
          window.clearInterval(timer);
          attachPopup(w);
          return;
        }
      } catch (e) {
        window.clearInterval(timer);
        return;
      }
      if (tries >= 100) window.clearInterval(timer);
    }, 150);
  }

  var nativeOpen = window.open;
  if (typeof nativeOpen === 'function' && !nativeOpen.__nxCloseGuard) {
    var guardedOpen = function () {
      var popup = nativeOpen.apply(window, arguments);
      try {
        var target = arguments.length ? String(arguments[0] || '') : '';
        if (popup && popup !== window && (target === '' || target === 'about:blank')) {
          watchPopup(popup);
        }
      } catch (e) {}
      return popup;
    };
    guardedOpen.__nxCloseGuard = true;
    try {
      window.open = guardedOpen;
    } catch (e) {}
  }

  /* ---- game page opened directly ---------------------------------------- */

  if (isGamePath()) {
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('touchstart', onPointer, true);
    window.addEventListener('keydown', onKey, true);
  }

  window.nxCloseGuard = {
    isArmed: function () {
      return armed;
    },
    isGamePath: isGamePath,
    arm: arm,
    attachPopup: attachPopup
  };
})();
