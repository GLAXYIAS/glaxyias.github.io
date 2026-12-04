/*
 * The # voice channel in the chat.
 *
 * The call itself opens in the site-wide panel on the page the reader is
 * already on, so clicking # voice never replaces the chat. This file only says
 * which room that panel should use; the panel is put on the page by
 * /JS/nx-call.js, which every page loads from /JS/adblock.js.
 */
(function () {
  'use strict';

  var VOICE_PAGE = '/chat/voice.html';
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

  /* Only used if the site-wide panel did not load for some reason. This stays
     in the same tab and is a last resort, not the normal way to open a call. */
  function openCallPage(room) {
    if (/\/chat\/voice\.html$/.test(location.pathname)) return;
    var clean = '';
    try {
      var value = String(room || '').trim().toLowerCase();
      if (ROOM_RE.test(value)) clean = value;
    } catch (e) { /* ignore */ }
    location.assign(VOICE_PAGE + (clean ? '?room=' + encodeURIComponent(clean) : ''));
  }

  window.nxOpenVoice = function (room) {
    var wanted = typeof room === 'string' && room ? room : inviteRoom;
    try {
      if (window.NXCall && typeof window.NXCall.openChat === 'function') {
        window.NXCall.openChat(wanted);
        return;
      }
    } catch (e) { /* fall through to opening the page directly */ }
    openCallPage(wanted);
  };
})();
