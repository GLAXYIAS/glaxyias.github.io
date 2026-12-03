/*
 * NULL Grades site-wide voice and video button.
 *
 * Loaded once from /JS/adblock.js, which every page already includes. It adds a
 * small Voice button to the corner of the page and knows which room to use:
 *
 *   - In the chat, # voice opens the same room in this browser; the call page
 *     shows the invite link to send to the friend.
 *   - Everywhere else it uses the same saved room.
 *
 * The call is the real page /chat/voice.html and it opens as a normal page.
 * Nothing is put in a frame: a frame can be blocked, can miss the camera or
 * microphone permission, and shows a black box when it fails. A page cannot.
 */
(function () {
  'use strict';

  if (window.NXCall) return;

  var VOICE_PAGE = '/chat/voice.html';
  var CHAT_PAGE = '/chat/chat.html';
  var ROOM_KEY = 'nxVoiceRoom';
  var LIVE_KEY = 'nxCallLive';
  var LIVE_FRESH_MS = 8000;
  var ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;

  function safeRoom(value) {
    var room = String(value == null ? '' : value).trim().toLowerCase();
    return ROOM_RE.test(room) ? room : '';
  }

  function randomRoom() {
    var bytes = new Uint8Array(5);
    try {
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
      else throw new Error('no crypto');
    } catch (e) {
      for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    var code = '';
    for (var j = 0; j < bytes.length; j++) code += ('0' + bytes[j].toString(16)).slice(-2);
    return 'nxvoice-' + code;
  }

  function savedRoom() {
    try {
      var saved = safeRoom(localStorage.getItem(ROOM_KEY));
      if (saved) return saved;
    } catch (e) { /* private mode */ }
    var room = randomRoom();
    saveRoom(room);
    return room;
  }

  function saveRoom(room) {
    try {
      if (ROOM_RE.test(room)) localStorage.setItem(ROOM_KEY, room);
    } catch (e) { /* ignore */ }
  }

  function gateOpen() {
    if (document.documentElement.classList.contains('nx-tos-locked')) return true;
    var gate = document.getElementById('nx-tos-gate');
    if (!gate) return false;
    /* A hidden leftover of the terms screen must not block this button. */
    return !!(gate.getClientRects().length && gate.offsetWidth);
  }

  function readLive() {
    try {
      var raw = localStorage.getItem(LIVE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      if (!data.joined || !safeRoom(data.room)) return null;
      if (typeof data.at !== 'number' || Date.now() - data.at > LIVE_FRESH_MS) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  /* Opening the call means going to the call page. The room travels in the
   * address so a refresh or a shared link keeps the same call. */
  function openCall(room, opts) {
    var wanted = safeRoom(room) || savedRoom();
    saveRoom(wanted);
    var url = VOICE_PAGE + '?room=' + encodeURIComponent(wanted);
    if (opts && opts.server) url += '&server=' + encodeURIComponent(opts.server);
    if (location.pathname + location.search === url) return;
    location.assign(url);
  }

  function openChatCall(room) {
    var live = readLive();
    openCall(live ? live.room : (room || savedRoom()));
  }

  function closeCall() {
    if (isVoicePage()) location.assign(CHAT_PAGE);
  }

  window.NXCall = {
    open: openCall,
    openChat: openChatCall,
    close: closeCall,
    live: readLive,
    room: savedRoom
  };

  function pathOf() {
    return String(location.pathname || '');
  }

  function isVoicePage() {
    return /\/chat\/voice\.html$/.test(pathOf());
  }

  function isChatPage() {
    return /^\/chat\//.test(pathOf());
  }

  // ---------------------------------------------------------------- the button

  function addStyles() {
    if (document.getElementById('nx-call-style')) return;
    var style = document.createElement('style');
    style.id = 'nx-call-style';
    style.textContent = [
      '#nx-call-launcher{position:fixed;right:18px;bottom:18px;z-index:2147483500;display:inline-flex;align-items:center;gap:8px;min-height:46px;padding:0 16px 0 13px;border-radius:999px;border:1px solid #5d3a78;background:radial-gradient(120% 120% at 30% 0%,#3a2249 0%,#241630 60%,#1b1024 100%);color:#f5edfb;font:700 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.01em;cursor:pointer;box-shadow:0 8px 26px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.08);transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease}',
      '#nx-call-launcher:hover{transform:translateY(-1px);border-color:#a26ad0;box-shadow:0 12px 30px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.12)}',
      '#nx-call-launcher:active{transform:translateY(0)}',
      '#nx-call-launcher svg{width:19px;height:19px;flex:0 0 auto}',
      '#nx-call-launcher .nx-call-dot{width:8px;height:8px;border-radius:50%;background:#7a6a86;flex:0 0 auto;margin-left:1px}',
      '#nx-call-launcher.live .nx-call-dot{background:#35d07f;box-shadow:0 0 0 4px rgba(53,208,127,.15)}',
      '#nx-call-launcher.live{border-color:#2f8a5b}',
      '#nx-call-launcher .nx-call-label{white-space:nowrap}',
      'html.nx-tos-locked #nx-call-launcher{display:none !important}',
      '#nx-tos-gate ~ #nx-call-launcher{display:none !important}',
      '.nx-call-live-dot{display:none;width:7px;height:7px;border-radius:50%;background:#35d07f;margin-left:7px;vertical-align:middle;box-shadow:0 0 0 3px rgba(53,208,127,.13)}',
      '@media(max-width:600px){#nx-call-launcher{right:12px;bottom:12px;min-height:44px;padding:0 14px 0 12px;font-size:12px}}',
      '@media(max-width:380px){#nx-call-launcher .nx-call-label{display:none}#nx-call-launcher{padding:0 13px}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  function addPill() {
    if (document.getElementById('nx-call-launcher')) return;
    addStyles();
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'nx-call-launcher';
    button.setAttribute('aria-label', 'Open the voice and video call');
    button.innerHTML = [
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
      '  <rect x="9" y="2.5" width="6" height="11" rx="3"></rect>',
      '  <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"></path>',
      '</svg>',
      '<span class="nx-call-label">Voice</span>',
      '<span class="nx-call-dot" aria-hidden="true"></span>'
    ].join('');
    button.addEventListener('click', function () {
      if (gateOpen()) return;
      openCall();
    });
    document.body.appendChild(button);
    refreshPill();
  }

  function refreshPill() {
    // The chat page can render # voice after login, so keep checking for it.
    if (isChatPage()) addChatDot();
    var button = document.getElementById('nx-call-launcher');
    if (button) {
      // Never sit on top of the site's terms screen or its I agree button.
      button.style.display = gateOpen() ? 'none' : '';
      // The small DEBUG button lives in the same corner; sit above it so both
      // can be clicked, whatever the screen size.
      var debugButton = document.getElementById('nx-trigger');
      var lift = debugButton && debugButton.getClientRects().length
        ? Math.round(debugButton.getBoundingClientRect().height + 14)
        : 0;
      button.style.bottom = (18 + lift) + 'px';
      var live = readLive();
      button.classList.toggle('live', !!live);
      var label = button.querySelector('.nx-call-label');
      if (label) label.textContent = live ? 'In call' : 'Voice';
      button.title = live
        ? 'A voice call is active — open it here'
        : 'Start a voice and video call';
    }
    var dot = document.querySelector('#chan-voice .nx-call-live-dot');
    if (dot) dot.style.display = readLive() ? 'inline-block' : 'none';
  }

  function addChatDot() {
    var channel = document.getElementById('chan-voice');
    if (!channel || channel.querySelector('.nx-call-live-dot')) return;
    var dot = document.createElement('span');
    dot.className = 'nx-call-live-dot';
    dot.setAttribute('aria-hidden', 'true');
    channel.appendChild(dot);
    channel.title = 'Open voice and video call';
    refreshPill();
  }

  function boot() {
    if (isVoicePage()) return;
    if (window.top !== window.self) return;
    if (!isChatPage()) addPill();
    else addChatDot();
    setInterval(refreshPill, 2600);
    window.addEventListener('storage', function (event) {
      if (!event.key || event.key === LIVE_KEY) refreshPill();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refreshPill();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    setTimeout(boot, 0);
  }
})();
