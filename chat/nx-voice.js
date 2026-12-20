/*
 * The # voice channel in the chat.
 *
 * The call itself opens in the site-wide panel on the page the reader is
 * already on, so clicking # voice never replaces the chat. This file only says
 * which room that panel should use; the panel is put on the page by
 * /UBG/JS/nx-call.js, which every page loads from /UBG/JS/adblock.js.
 */
(function () {
  'use strict';

  var VOICE_PAGE = '/UBG/chat/voice.html';
  var ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;

  /* A chat link can carry ?voice=<room>. Keep it for this page, so # voice
     opens that room; a normal page opens the public voice room. */
  function invitedRoom() {
    try {
      var room = new URLSearchParams(window.location.search).get('voice');
      var clean = String(room || '').trim().toLowerCase();
      return ROOM_RE.test(clean) ? clean : '';
    } catch (e) {
      return '';
    }
  }
  var inviteRoom = invitedRoom();

  function cleanRoom(room) {
    try {
      var value = String(room || '').trim().toLowerCase();
      return ROOM_RE.test(value) ? value : '';
    } catch (e) {
      return '';
    }
  }

  /* Last resort, and only with a yes from the reader: the full call page
     replaces this page, which is what they asked us not to do silently. */
  function askForCallPage(room) {
    if (/\/chat\/voice\.html$/.test(location.pathname)) return;
    var clean = cleanRoom(room);
    var go = false;
    try {
      go = window.confirm('The voice panel could not open. Open the full voice page instead? This leaves this page.');
    } catch (e) { /* ignore */ }
    if (go) location.assign(VOICE_PAGE + (clean ? '?room=' + encodeURIComponent(clean) : ''));
  }

  /* If the small Voice button did not load, try to load it once before giving
     up. It is a plain script from this site, so no new tab is needed. */
  function loadPanelThenOpen(room) {
    if (window.__nxvPanelLoading) return;
    window.__nxvPanelLoading = true;
    var script = document.createElement('script');
    script.src = '/UBG/JS/nx-call.js';
    script.async = true;
    script.onload = function () {
      window.__nxvPanelLoading = false;
      try {
        if (window.NXCall && typeof window.NXCall.openChat === 'function') {
          window.NXCall.openChat(room);
          return;
        }
      } catch (e) { /* ignore */ }
      askForCallPage(room);
    };
    script.onerror = function () {
      window.__nxvPanelLoading = false;
      askForCallPage(room);
    };
    (document.head || document.documentElement).appendChild(script);
  }

  window.nxOpenVoice = function (room) {
    var wanted = typeof room === 'string' && room ? room : inviteRoom;
    try {
      if (window.NXCall && typeof window.NXCall.openChat === 'function') {
        window.NXCall.openChat(wanted);
        return;
      }
    } catch (e) { /* fall through to loading the panel */ }
    if (window.NXCall) askForCallPage(wanted);
    else loadPanelThenOpen(wanted);
  };
})();
