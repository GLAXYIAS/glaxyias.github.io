/*
 * NULL Grades site-wide voice and video button.
 *
 * Loaded once from /JS/adblock.js, which every page already includes. It adds a
 * small Voice button to the corner of the page and knows where to go:
 *
 *   - If a call is already running in another tab, the button goes back to it.
 *   - Otherwise it opens a new private meeting. The call page makes a short
 *     share code, and only people with that code can join the room.
 *
 * The call is the real page /chat/voice.html and it opens as a normal page.
 * Nothing is put in a frame: a frame can be blocked, can miss the camera or
 * microphone permission, and shows a black box when it fails. A page cannot.
 */
(function () {
  'use strict';

  if (window.NXCall) return;

  var VOICE_PAGE = '/chat/voice.html';
  var LIVE_KEY = 'nxCallLive';
  var LIVE_FRESH_MS = 8000;
  var ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;
  var CODE_RE = /^NX-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/;

  function safeRoom(value) {
    var room = String(value == null ? '' : value).trim().toLowerCase();
    return ROOM_RE.test(room) ? room : '';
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
      if (data.private && !CODE_RE.test(String(data.code || ''))) data.code = '';
      if (typeof data.at !== 'number' || Date.now() - data.at > LIVE_FRESH_MS) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function goToCall(query) {
    var url = VOICE_PAGE + (query || '');
    if (location.pathname + location.search === url) return;
    location.assign(url);
  }

  /* A fresh visit opens a new private meeting; the call page makes the code.
   * A room name is only used for an old open-call link. */
  function openCall(room) {
    var wanted = safeRoom(room);
    goToCall(wanted ? '?room=' + encodeURIComponent(wanted) : '');
  }

  function openLive(live) {
    if (live.private && CODE_RE.test(String(live.code || ''))) {
      goToCall('?code=' + encodeURIComponent(live.code));
      return;
    }
    goToCall('?room=' + encodeURIComponent(live.room));
  }

  function openChatCall(room) {
    var live = readLive();
    if (live) { openLive(live); return; }
    var wanted = safeRoom(room);
    if (wanted) { goToCall('?room=' + encodeURIComponent(wanted)); return; }
    goToCall('');
  }

  window.NXCall = {
    open: openCall,
    openChat: openChatCall,
    live: readLive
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
      openChatCall();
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
