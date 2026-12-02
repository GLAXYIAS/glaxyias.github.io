/*
 * The # voice channel in the chat.
 *
 * The call UI lives in /chat/voice.html, but it opens in an overlay on this
 * page so the chat stays behind it. Nothing opens in a new tab or window.
 * The shared launcher (/JS/nx-call.js) opens the saved call room; the call page
 * shows the invite link to send to the friend.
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

  function addFallbackStyles() {
    if (document.getElementById('nx-voice-fallback-style')) return;
    var style = document.createElement('style');
    style.id = 'nx-voice-fallback-style';
    style.textContent = [
      'html.nx-voice-fallback-open,html.nx-voice-fallback-open body{overflow:hidden!important}',
      'html.nx-voice-fallback-open #unique-crosshair{display:none!important;opacity:0!important;visibility:hidden!important}',
      'html.nx-voice-fallback-open body,html.nx-voice-fallback-open body *{cursor:auto!important}',
      'html.nx-voice-fallback-open #nx-voice-fallback-close{cursor:pointer!important}',
      'html.nx-voice-fallback-open #nx-voice-fallback-close:hover{background:#3a2249!important}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  // Last-resort version of the overlay. The normal path uses NXCall, but if
  // that shared file was blocked the call still stays inside the chat.
  function openFallback(room) {
    if (document.getElementById('nx-voice-fallback')) return;
    addFallbackStyles();
    var clean = '';
    try {
      var value = String(room || '').trim().toLowerCase();
      if (/^[a-z0-9][a-z0-9-]{5,63}$/.test(value)) clean = value;
    } catch (e) { /* ignore */ }
    var url = '/chat/voice.html' + (clean ? '?room=' + encodeURIComponent(clean) : '');

    var overlay = document.createElement('div');
    overlay.id = 'nx-voice-fallback';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Voice and video call');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483400;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(8,5,14,.78);box-sizing:border-box;';
    overlay.innerHTML = [
      '<div style="display:flex;flex-direction:column;width:min(1120px,100%);height:min(820px,calc(100vh - 28px));max-height:calc(100vh - 28px);overflow:hidden;background:#140d1c;border:1px solid rgba(170,110,225,.45);border-radius:18px;box-shadow:0 30px 100px rgba(0,0,0,.72);">',
      '  <div style="flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:46px;padding:0 10px 0 16px;background:#1b1024;border-bottom:1px solid rgba(170,110,225,.22);color:#f5edfb;font:700 13px/1.2 system-ui,-apple-system,\'Segoe UI\',Roboto,sans-serif;box-sizing:border-box;">',
      '    <span>Voice &amp; video</span>',
      '    <button type="button" id="nx-voice-fallback-close" aria-label="Close voice call" style="border:1px solid #5d3a78;background:#2a1733;color:#f5edfb;border-radius:999px;min-height:32px;padding:0 13px;font:700 12px/1 system-ui,-apple-system,\'Segoe UI\',Roboto,sans-serif;cursor:pointer;">Close</button>',
      '  </div>',
      '  <iframe title="Voice and video call" allow="camera; microphone; autoplay; fullscreen; display-capture" allowfullscreen style="display:block;flex:1 1 auto;width:100%;min-height:0;border:0;background:#140d1c;"></iframe>',
      '</div>'
    ].join('');
    var frame = overlay.querySelector('iframe');
    if (frame) frame.src = url;

    function close() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.documentElement.classList.remove('nx-voice-fallback-open');
      document.removeEventListener('keydown', onKey, true);
    }
    function onKey(event) {
      if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        close();
      }
    }
    var closeButton = overlay.querySelector('#nx-voice-fallback-close');
    if (closeButton) closeButton.addEventListener('click', close);
    document.addEventListener('keydown', onKey, true);
    document.documentElement.classList.add('nx-voice-fallback-open');
    document.body.appendChild(overlay);
    if (closeButton) {
      try { closeButton.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  window.nxOpenVoice = function (room) {
    try {
      if (window.NXCall && typeof window.NXCall.openChat === 'function') {
        window.NXCall.openChat(typeof room === 'string' ? room : '');
        return;
      }
    } catch (e) { /* fall back to the in-page call below */ }
    openFallback(room);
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
