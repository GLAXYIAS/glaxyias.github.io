/*
 * The # voice channel in the chat.
 *
 * The real call UI lives in /chat/voice.html and runs in its own window so it
 * keeps working while the chat page is used. The shared launcher
 * (/JS/nx-call.js) works out the private-message room and opens it.
 */
(function () {
  'use strict';

  function rememberInviteRoom() {
    try {
      var room = new URLSearchParams(window.location.search).get('voice');
      if (!room) return;
      var clean = String(room).trim().toLowerCase();
      if (/^[a-z0-9][a-z0-9-]{5,63}$/.test(clean)) {
        localStorage.setItem('nxVoiceRoom', clean);
      }
    } catch (e) { /* ignore */ }
  }

  window.nxOpenVoice = function (room) {
    try {
      if (window.NXCall && typeof window.NXCall.openChat === 'function') {
        window.NXCall.openChat(typeof room === 'string' ? room : '');
        return;
      }
    } catch (e) { /* fall through to a plain page open */ }

    var suffix = '';
    try {
      var clean = String(room || '').trim().toLowerCase();
      if (/^[a-z0-9][a-z0-9-]{5,63}$/.test(clean)) suffix = '?room=' + encodeURIComponent(clean);
    } catch (e) { /* ignore */ }
    window.location.href = '/chat/voice.html' + suffix;
  };

  rememberInviteRoom();

  // The chat page may have been rendered before the shared launcher arrived.
  // Add the green "call is open" dot now; the launcher keeps it up to date.
  function dot() {
    var channel = document.getElementById('chan-voice');
    if (!channel || channel.querySelector('.nx-call-live-dot')) return;
    var span = document.createElement('span');
    span.className = 'nx-call-live-dot';
    span.setAttribute('aria-hidden', 'true');
    span.style.cssText = 'display:none;width:7px;height:7px;border-radius:50%;background:#35d07f;margin-left:7px;vertical-align:middle;box-shadow:0 0 0 3px rgba(53,208,127,.13)';
    channel.appendChild(span);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', dot);
  } else {
    setTimeout(dot, 0);
  }
})();
