/*
 * The # voice channel in the chat.
 *
 * The call itself is the real page /chat/voice.html. This file only needs to
 * send the browser there with the saved room; nothing is opened in a frame and
 * nothing is opened in a pop-up window.
 */
(function () {
  'use strict';

  var VOICE_PAGE = '/chat/voice.html';
  var ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;

  function rememberInviteRoom() {
    try {
      var room = new URLSearchParams(window.location.search).get('voice');
      if (!room) return;
      var clean = String(room).trim().toLowerCase();
      if (ROOM_RE.test(clean)) {
        localStorage.setItem('nxVoiceRoom', clean);
      }
    } catch (e) { /* ignore */ }
  }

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
    try {
      if (window.NXCall && typeof window.NXCall.openChat === 'function') {
        window.NXCall.openChat(typeof room === 'string' ? room : '');
        return;
      }
    } catch (e) { /* fall through to opening the page directly */ }
    openCallPage(room);
  };

  rememberInviteRoom();

  // The chat page may render # voice after login or after the shared launcher
  // arrives. Keep watching so the green "call is open" dot is never missed.
  function dot() {
    var channel = document.getElementById('chan-voice');
    if (!channel || channel.querySelector('.nx-call-live-dot')) return;
    var span = document.createElement('span');
    span.className = 'nx-call-live-dot';
    span.setAttribute('aria-hidden', 'true');
    span.style.cssText = 'display:none;width:7px;height:7px;border-radius:50%;background:#35d07f;margin-left:7px;vertical-align:middle;box-shadow:0 0 0 3px rgba(53,208,127,.13)';
    channel.appendChild(span);
  }

  function watch() {
    dot();
    try {
      new MutationObserver(dot).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { /* older browser, the launcher retries too */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watch);
  } else {
    setTimeout(watch, 0);
  }
})();
