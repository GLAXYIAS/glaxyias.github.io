/*
 * Voice and video call screen, used by /chat/voice.html.
 *
 * Copied on 2026-12-03 from the call server's own copy of this file
 * (https://nx-voice-room.jlsniperelite4.workers.dev/chat/voice.js, v20261202vc3)
 * so the page loads its screen from this site instead of another origin. The
 * call server is still used, but only for the connection messages
 * (wss://nx-voice-room.jlsniperelite4.workers.dev). If that copy changes, copy
 * it here again the same way.
 *
 * This file mounts itself into document.body as soon as it runs, so it must be
 * loaded at the end of the page, never in <head>.
 */
document.body.insertAdjacentHTML('afterbegin', "\n<svg class=\"nxv-sprite\" aria-hidden=\"true\" focusable=\"false\">\n  <symbol id=\"i-mic\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <rect x=\"9\" y=\"2.5\" width=\"6\" height=\"11\" rx=\"3\"></rect>\n    <path d=\"M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6\"></path>\n  </symbol>\n  <symbol id=\"i-mic-off\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M9 9v2a3 3 0 0 0 4.6 2.6M15 10.5V5.5a3 3 0 0 0-5.7-1.3M5.5 11a6.5 6.5 0 0 0 10 5.5M12 17.5V21M9 21h6M3 3l18 18\"></path>\n  </symbol>\n  <symbol id=\"i-cam\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <rect x=\"2.5\" y=\"6\" width=\"13\" height=\"12\" rx=\"2.5\"></rect>\n    <path d=\"m15.5 10 6-3.2v10.4l-6-3.2\"></path>\n  </symbol>\n  <symbol id=\"i-cam-off\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M10.5 6H13a2.5 2.5 0 0 1 2.5 2.5v2.2M15.5 15.5A2.5 2.5 0 0 1 13 18H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6M21.5 6.8v10.4l-6-3.2M3 3l18 18\"></path>\n  </symbol>\n  <symbol id=\"i-screen\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <rect x=\"2.5\" y=\"4\" width=\"19\" height=\"13\" rx=\"2\"></rect>\n    <path d=\"M8 21h8M12 17v4\"></path>\n  </symbol>\n  <symbol id=\"i-speaker\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M4 9.5v5h3.5L13 19V5L7.5 9.5H4Z\"></path>\n    <path d=\"M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11\"></path>\n  </symbol>\n  <symbol id=\"i-phone\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M6.2 3.5h3.2l1.7 4.1-2.4 1.7a12.5 12.5 0 0 0 5.9 5.9l1.7-2.4 4.1 1.7v3.2a2.3 2.3 0 0 1-2.5 2.3A18.2 18.2 0 0 1 3.9 6a2.3 2.3 0 0 1 2.3-2.5Z\"></path>\n  </symbol>\n  <symbol id=\"i-gear\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <circle cx=\"12\" cy=\"12\" r=\"3.2\"></circle>\n    <path d=\"M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z\"></path>\n  </symbol>\n  <symbol id=\"i-chat\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M21 11.5a8.4 8.4 0 0 1-8.5 8.4 9 9 0 0 1-3.8-.8L3 21l1.9-5.2a8.4 8.4 0 0 1-.9-3.8A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5Z\"></path>\n  </symbol>\n  <symbol id=\"i-link\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1\"></path>\n    <path d=\"M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1\"></path>\n  </symbol>\n</svg>\n\n<div class=\"nxv-app\" id=\"nxv-app\">\n  <header class=\"nxv-top\">\n    <div class=\"nxv-brand\">\n      <span class=\"nxv-logo\" aria-hidden=\"true\">N</span>\n      <div class=\"nxv-brand-text\">\n        <strong>Voice &amp; video</strong>\n        <span>NULL Grades</span>\n      </div>\n    </div>\n    <div class=\"nxv-top-right\">\n      <span class=\"nxv-status\"><span class=\"nxv-dot idle\" id=\"nxv-dot\"></span><span id=\"nxv-status-text\">Not in a call</span></span>\n      <span class=\"nxv-timer hidden\" id=\"nxv-timer\">00:00</span>\n      <a class=\"nxv-top-btn\" href=\"/chat/chat.html\" target=\"_blank\" rel=\"noopener\" title=\"Open the chat in a new tab\" aria-label=\"Open the chat in a new tab\">\n        <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-chat\"></use></svg>\n      </a>\n      <button type=\"button\" class=\"nxv-top-btn\" id=\"nxv-copy-top\" title=\"Copy invite link\" aria-label=\"Copy invite link\">\n        <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-link\"></use></svg>\n      </button>\n      <button type=\"button\" class=\"nxv-top-btn\" id=\"nxv-settings-btn\" title=\"Call settings\" aria-label=\"Open call settings\">\n        <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-gear\"></use></svg>\n      </button>\n    </div>\n  </header>\n\n  <main class=\"nxv-main\">\n    <section class=\"nxv-stage\" aria-label=\"Call\">\n      <video class=\"nxv-remote\" id=\"nxv-remote\" autoplay playsinline></video>\n\n      <div class=\"nxv-empty\" id=\"nxv-empty\">\n        <div class=\"nxv-avatar\" id=\"nxv-peer-avatar\">?</div>\n        <h2 id=\"nxv-peer-title\">Waiting for your friend</h2>\n        <p id=\"nxv-peer-copy\">Send them the invite link to start the call.</p>\n        <button type=\"button\" class=\"nxv-btn small\" id=\"nxv-copy-empty\">Copy invite link</button>\n      </div>\n\n      <div class=\"nxv-remote-top\">\n        <span class=\"nxv-name-chip hidden\" id=\"nxv-remote-name\">Friend</span>\n        <span class=\"nxv-badge hidden\" id=\"nxv-remote-mute\">Mic off</span>\n      </div>\n\n      <div class=\"nxv-self hidden\" id=\"nxv-self\">\n        <video id=\"nxv-self-video\" autoplay playsinline muted></video>\n        <div class=\"nxv-self-off\" id=\"nxv-self-off\">Camera off</div>\n        <span class=\"nxv-self-name\" id=\"nxv-self-name\">You</span>\n        <span class=\"nxv-badge hidden\" id=\"nxv-self-mute\">Mic off</span>\n      </div>\n\n      <div class=\"nxv-join\" id=\"nxv-join\">\n        <div class=\"nxv-join-card\">\n          <p class=\"nxv-eyebrow\">Voice &amp; video</p>\n          <h1>Talk while you chat.</h1>\n          <p class=\"nxv-join-copy\">Start the call here, then go back to the chat or browse any page on the site. This window stays open while you talk.</p>\n          <div class=\"nxv-join-actions\">\n            <button type=\"button\" class=\"nxv-btn primary\" id=\"nxv-join-av\">\n              <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-cam\"></use></svg>\n              Join with mic &amp; camera\n            </button>\n            <button type=\"button\" class=\"nxv-btn\" id=\"nxv-join-audio\">\n              <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-mic\"></use></svg>\n              Join with mic only\n            </button>\n          </div>\n          <p class=\"nxv-error hidden\" id=\"nxv-join-error\"></p>\n          <p class=\"nxv-fine\">Your browser will ask to use your microphone and camera. Nothing is recorded or saved. <button type=\"button\" class=\"nxv-link\" id=\"nxv-join-settings\">Choose mic or camera</button></p>\n        </div>\n      </div>\n    </section>\n\n    <aside class=\"nxv-side\" aria-label=\"Call details\">\n      <section class=\"nxv-card\">\n        <h2>Invite your friend</h2>\n        <p id=\"nxv-invite-lead\">Send this link. It opens this call.</p>\n        <div class=\"nxv-invite-row\">\n          <input id=\"nxv-invite\" readonly aria-label=\"Invite link\">\n          <button type=\"button\" class=\"nxv-btn small\" id=\"nxv-copy\">Copy</button>\n        </div>\n        <p class=\"nxv-room-line\">Room code <strong id=\"nxv-room-code\">\u2014</strong></p>\n      </section>\n\n      <section class=\"nxv-card\">\n        <h2>In this call</h2>\n        <div class=\"nxv-person\">\n          <span class=\"nxv-person-avatar\" id=\"nxv-me-avatar\">Y</span>\n          <div><strong id=\"nxv-me-name\">You</strong><span id=\"nxv-me-state\">Not joined</span></div>\n        </div>\n        <div class=\"nxv-person\">\n          <span class=\"nxv-person-avatar\" id=\"nxv-friend-avatar\">?</span>\n          <div><strong id=\"nxv-friend-name\">Friend</strong><span id=\"nxv-friend-state\">Not here yet</span></div>\n        </div>\n      </section>\n\n      <section class=\"nxv-card\">\n        <h2>Keep chatting</h2>\n        <p>The call stays in this window while you use the rest of the site. <a href=\"/chat/chat.html\" target=\"_blank\" rel=\"noopener\">Open the chat in a new tab</a>.</p>\n      </section>\n    </aside>\n  </main>\n\n  <footer class=\"nxv-controls\" aria-label=\"Call controls\">\n    <button type=\"button\" class=\"nxv-ctl\" id=\"nxv-mic\" aria-pressed=\"false\" aria-label=\"Mute microphone\" disabled>\n      <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-mic\"></use></svg>\n      <span id=\"nxv-mic-label\">Mic</span>\n    </button>\n    <button type=\"button\" class=\"nxv-ctl\" id=\"nxv-cam\" aria-pressed=\"false\" aria-label=\"Turn camera on\" disabled>\n      <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-cam-off\"></use></svg>\n      <span id=\"nxv-cam-label\">Camera</span>\n    </button>\n    <button type=\"button\" class=\"nxv-ctl\" id=\"nxv-screen\" aria-pressed=\"false\" aria-label=\"Share your screen\" disabled>\n      <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-screen\"></use></svg>\n      <span id=\"nxv-screen-label\">Share</span>\n    </button>\n    <button type=\"button\" class=\"nxv-ctl\" id=\"nxv-sound\" aria-pressed=\"false\" aria-label=\"Mute the other person\" disabled>\n      <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-speaker\"></use></svg>\n      <span id=\"nxv-sound-label\">Sound</span>\n    </button>\n    <button type=\"button\" class=\"nxv-ctl danger\" id=\"nxv-leave\" aria-label=\"Leave the call\" disabled>\n      <svg class=\"nxv-ico\" aria-hidden=\"true\"><use href=\"#i-phone\"></use></svg>\n      <span>Leave</span>\n    </button>\n  </footer>\n</div>\n\n<dialog class=\"nxv-dialog-wrap\" id=\"nxv-settings\">\n  <form method=\"dialog\" class=\"nxv-dialog\">\n    <header class=\"nxv-dialog-head\">\n      <h2>Call settings</h2>\n      <button type=\"submit\" class=\"nxv-x\" aria-label=\"Close settings\">\u2715</button>\n    </header>\n    <label class=\"nxv-field\"><span>Your name</span><input id=\"nxv-name\" maxlength=\"32\" autocomplete=\"off\"></label>\n    <label class=\"nxv-field\"><span>Microphone</span><select id=\"nxv-mic-select\"></select></label>\n    <label class=\"nxv-field\"><span>Camera</span><select id=\"nxv-cam-select\"></select></label>\n    <label class=\"nxv-field\" id=\"nxv-speaker-row\"><span>Speaker</span><select id=\"nxv-speaker-select\"></select></label>\n    <p class=\"nxv-hint\">Changes apply right away. If you have not joined yet, these are used when you join.</p>\n    <div class=\"nxv-dialog-actions\"><button type=\"submit\" class=\"nxv-btn primary\">Done</button></div>\n  </form>\n</dialog>\n\n<div class=\"nxv-toast\" id=\"nxv-toast\" role=\"status\" aria-live=\"polite\"></div>\n\n");
var boot = document.getElementById('nxv-boot'); if (boot) boot.remove();

(function () {
  'use strict';

  var PROD_SERVER = 'wss://nx-voice-room.jlsniperelite4.workers.dev';
  var MAX_PLAYERS = 2;
  var ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;
  var LIVE_KEY = 'nxCallLive';
  var ROOM_KEY = 'nxVoiceRoom';
  var NAME_KEY = 'nxCallName';
  var MIC_KEY = 'nxCallMic';
  var CAM_KEY = 'nxCallCam';
  var SPK_KEY = 'nxCallSpeaker';
  var ICE_SERVERS = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  var params = new URLSearchParams(window.location.search);
  var myWinId = randomId();
  var room = safeRoom(params.get('room')) || savedRoom() || randomRoom();
  var server = serverBase(params.get('server'));
  var myName = savedName();
  var urlName = safeName(params.get('name'));
  if (urlName) myName = urlName;
  var DEBUG = params.get('debug') === '1';
  function dbg() {
    if (!DEBUG || !window.console) return;
    try { console.log.apply(console, ['[nxv]'].concat(Array.prototype.slice.call(arguments))); } catch (e) { /* ignore */ }
  }

  // A local test can supply extra ICE servers (for example a local relay).
  // Only accepted on a localhost page; the live site ignores this.
  if (isLoopback() && Array.isArray(window.NX_ICE_SERVERS)) {
    try { ICE_SERVERS = window.NX_ICE_SERVERS.concat(ICE_SERVERS); } catch (e) { /* ignore */ }
  }

  var state = {
    joined: false,
    connecting: false,
    phase: 'idle',
    ws: null,
    wsOpen: false,
    intentionalClose: false,
    attempt: 0,
    myId: '',
    peerId: '',
    peerName: '',
    offerer: false,
    pc: null,
    audioSender: null,
    videoSender: null,
    pendingIce: [],
    micOn: true,
    camOn: false,
    sharing: false,
    soundOn: true,
    peerMedia: { mic: true, cam: true, screen: false },
    startedAt: 0,
    peerRetry: 0,
    wsRetryTimer: null,
    peerTimer: null,
    pingTimer: null,
    heartbeatTimer: null,
    lastMessageAt: 0
  };

  var localStream = new MediaStream();
  var remoteStream = new MediaStream();
  var micTrack = null;
  var camTrack = null;
  var screenTrack = null;
  var toastTimer = null;

  function byId(id) { return document.getElementById(id); }
  function noop() {}

  var els = {
    dot: byId('nxv-dot'),
    statusText: byId('nxv-status-text'),
    timer: byId('nxv-timer'),
    join: byId('nxv-join'),
    joinAv: byId('nxv-join-av'),
    joinAudio: byId('nxv-join-audio'),
    joinError: byId('nxv-join-error'),
    joinSettings: byId('nxv-join-settings'),
    empty: byId('nxv-empty'),
    peerAvatar: byId('nxv-peer-avatar'),
    peerTitle: byId('nxv-peer-title'),
    peerCopy: byId('nxv-peer-copy'),
    copyEmpty: byId('nxv-copy-empty'),
    remoteVideo: byId('nxv-remote'),
    remoteName: byId('nxv-remote-name'),
    remoteMute: byId('nxv-remote-mute'),
    self: byId('nxv-self'),
    selfVideo: byId('nxv-self-video'),
    selfOff: byId('nxv-self-off'),
    selfName: byId('nxv-self-name'),
    selfMute: byId('nxv-self-mute'),
    mic: byId('nxv-mic'),
    cam: byId('nxv-cam'),
    screen: byId('nxv-screen'),
    sound: byId('nxv-sound'),
    leave: byId('nxv-leave'),
    micLabel: byId('nxv-mic-label'),
    camLabel: byId('nxv-cam-label'),
    screenLabel: byId('nxv-screen-label'),
    soundLabel: byId('nxv-sound-label'),
    settingsBtn: byId('nxv-settings-btn'),
    settings: byId('nxv-settings'),
    nameInput: byId('nxv-name'),
    micSelect: byId('nxv-mic-select'),
    camSelect: byId('nxv-cam-select'),
    speakerSelect: byId('nxv-speaker-select'),
    speakerRow: byId('nxv-speaker-row'),
    invite: byId('nxv-invite'),
    inviteLead: byId('nxv-invite-lead'),
    roomCode: byId('nxv-room-code'),
    copy: byId('nxv-copy'),
    copyTop: byId('nxv-copy-top'),
    meAvatar: byId('nxv-me-avatar'),
    meName: byId('nxv-me-name'),
    meState: byId('nxv-me-state'),
    friendAvatar: byId('nxv-friend-avatar'),
    friendName: byId('nxv-friend-name'),
    friendState: byId('nxv-friend-state'),
    toast: byId('nxv-toast')
  };

  // ---------------------------------------------------------------- helpers

  function safeRoom(value) {
    var clean = String(value == null ? '' : value).trim().toLowerCase();
    return ROOM_RE.test(clean) ? clean : '';
  }

  function randomId() {
    try {
      if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    } catch (e) { /* fall through */ }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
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
    var next = randomRoom();
    try { localStorage.setItem(ROOM_KEY, next); } catch (e) { /* ignore */ }
    return next;
  }

  function saveRoom(value) {
    try { if (ROOM_RE.test(value)) localStorage.setItem(ROOM_KEY, value); } catch (e) { /* ignore */ }
  }

  function stored(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  function savedName() {
    var name = '';
    try { name = localStorage.getItem(NAME_KEY) || localStorage.getItem('chatUser') || ''; } catch (e) { name = ''; }
    return safeName(name) || 'Guest';
  }

  function safeName(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 32);
  }

  function initialOf(name) {
    var text = String(name || '').trim();
    return text ? text.charAt(0).toUpperCase() : '?';
  }

  function isLoopback() {
    return /^(127\.0\.0\.1|localhost|\[::1\])$/.test(window.location.hostname);
  }

  function serverBase(raw) {
    var value = String(raw || '').trim().replace(/\/+$/, '');
    if (/^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(value) && isLoopback()) return value;
    return PROD_SERVER;
  }

  function inviteUrl() {
    var url = new URL('/chat/voice.html', window.location.origin);
    url.searchParams.set('room', room);
    if (server !== PROD_SERVER) url.searchParams.set('server', server);
    return url.toString();
  }

  function wsUrl() {
    return server + '/room/' + encodeURIComponent(room);
  }

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 4600);
  }

  function mediaError(err) {
    var name = err && err.name ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      return 'Microphone and camera permission was blocked. Press the lock icon in the address bar, allow them, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone or camera was found on this device.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Another app is using the microphone or camera. Close that app, then try again.';
    }
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return 'That microphone or camera is not available. Choose another one in settings.';
    }
    return 'The microphone or camera could not start. Check the browser permission, then try again.';
  }

  function formatDuration(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var seconds = total % 60;
    var minutes = Math.floor(total / 60) % 60;
    var hours = Math.floor(total / 3600);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return hours ? hours + ':' + pad(minutes) + ':' + pad(seconds) : pad(minutes) + ':' + pad(seconds);
  }

  // ---------------------------------------------------------------- live state

  function publishLive() {
    if (!state.joined) return;
    try {
      localStorage.setItem(LIVE_KEY, JSON.stringify({
        room: room,
        joined: true,
        winId: myWinId,
        at: Date.now(),
        name: myName
      }));
    } catch (e) { /* ignore */ }
  }

  function clearLive() {
    try {
      var raw = localStorage.getItem(LIVE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || data.winId === myWinId || data.room === room) localStorage.removeItem(LIVE_KEY);
    } catch (e) { /* ignore */ }
  }

  function startHeartbeat() {
    stopHeartbeat();
    publishLive();
    state.heartbeatTimer = setInterval(publishLive, 2500);
  }

  function stopHeartbeat() {
    if (state.heartbeatTimer) clearInterval(state.heartbeatTimer);
    state.heartbeatTimer = null;
  }

  // ---------------------------------------------------------------- websocket

  function send(message) {
    if (!state.ws || state.ws.readyState !== 1) return;
    try { state.ws.send(JSON.stringify(message)); } catch (e) { /* ignore */ }
  }

  function sendMedia() {
    send({ t: 'media', mic: !!state.micOn, cam: !!state.camOn, screen: !!state.sharing });
  }

  function connectWs() {
    if (!state.joined) return;
    closeWs();
    state.intentionalClose = false;
    state.attempt = 0;
    state.lastMessageAt = Date.now();

    var ws;
    try {
      ws = new WebSocket(wsUrl());
    } catch (e) {
      scheduleReconnect();
      return;
    }
    state.ws = ws;
    setPhase('waiting');

    ws.onopen = function () {
      if (state.ws !== ws) return;
      state.wsOpen = true;
      state.attempt = 0;
      state.lastMessageAt = Date.now();
      send({ t: 'name', name: myName });
      sendMedia();
      startPing();
      updateUI();
    };

    ws.onmessage = function (event) {
      if (state.ws !== ws) return;
      state.lastMessageAt = Date.now();
      var message;
      try { message = JSON.parse(event.data); } catch (e) { return; }
      handleSignal(message);
    };

    ws.onclose = function () {
      if (state.ws !== ws) return;
      state.ws = null;
      state.wsOpen = false;
      stopPing();
      if (state.joined && !state.intentionalClose) scheduleReconnect();
    };

    ws.onerror = function () { /* onclose follows */ };
  }

  function closeWs() {
    state.intentionalClose = true;
    stopPing();
    if (state.ws) {
      try {
        state.ws.onclose = null;
        state.ws.onmessage = null;
        state.ws.close();
      } catch (e) { /* ignore */ }
      state.ws = null;
    }
    state.wsOpen = false;
  }

  function scheduleReconnect() {
    if (!state.joined || state.intentionalClose) return;
    closePeer();
    state.attempt += 1;
    if (state.attempt > 8) {
      fatal('The call server is not answering. Check your internet, then try again.');
      return;
    }
    setPhase('reconnecting');
    updateUI();
    var wait = Math.min(8000, 700 * Math.pow(1.6, state.attempt - 1));
    clearTimeout(state.wsRetryTimer);
    state.wsRetryTimer = setTimeout(function () {
      if (state.joined && !state.intentionalClose) connectWs();
    }, wait);
  }

  function startPing() {
    stopPing();
    state.pingTimer = setInterval(function () {
      if (!state.wsOpen) return;
      if (Date.now() - state.lastMessageAt > 55000) {
        try { state.ws.close(); } catch (e) { /* ignore */ }
        return;
      }
      send({ t: 'ping' });
    }, 20000);
  }

  function stopPing() {
    if (state.pingTimer) clearInterval(state.pingTimer);
    state.pingTimer = null;
  }

  function handleSignal(message) {
    if (!message || typeof message.t !== 'string') return;
    dbg('message', message.t, 'peer', !!state.peerId, 'offerer', !!state.offerer);

    if (message.t === 'welcome') {
      state.myId = String(message.self || '');
      state.peerId = String(message.peer || '');
      state.peerRetry = 0;
      state.attempt = 0;
      // The person who just walked in makes the first offer. The person who
      // was already waiting only answers, so the two never talk over each other.
      state.offerer = !!state.peerId;
      if (state.peerId) startPeer();
      else setPhase('waiting');
      updateUI();
      return;
    }

    if (message.t === 'peer-joined') {
      state.peerId = String(message.id || '');
      state.peerRetry = 0;
      state.offerer = false;
      startPeer();
      send({ t: 'name', name: myName });
      sendMedia();
      updateUI();
      return;
    }

    if (message.t === 'restart') {
      if (state.offerer && state.peerId) startPeer();
      return;
    }

    if (message.t === 'peer-left') {
      if (message.id && state.peerId && message.id !== state.peerId) return;
      peerGone();
      return;
    }

    if (message.t === 'name') {
      var nextName = safeName(message.name);
      if (nextName) state.peerName = nextName;
      updateUI();
      return;
    }

    if (message.t === 'media') {
      state.peerMedia = { mic: !!message.mic, cam: !!message.cam, screen: !!message.screen };
      updateUI();
      return;
    }

    if (message.t === 'sdp') {
      onSdp(message.sdp);
      return;
    }

    if (message.t === 'ice') {
      onIce(message.candidate);
      return;
    }

    if (message.t === 'bye') {
      peerGone();
      return;
    }

    if (message.t === 'full') {
      fatal('That call already has two people. Close the other voice window, then try again.');
    }
  }

  function peerGone() {
    closePeer();
    state.peerId = '';
    state.peerName = '';
    state.peerMedia = { mic: true, cam: true, screen: false };
    state.startedAt = 0;
    setPhase(state.joined ? 'waiting' : 'idle');
    updateUI();
    if (state.joined) toast('Your friend left the call. The room stays open so they can come back.');
  }

  // ---------------------------------------------------------------- peer

  function startPeer() {
    dbg('peer start begin');
    if (!state.joined || !state.peerId) return;
    if (!window.RTCPeerConnection) {
      fatal('This browser cannot make voice calls. Try Chrome, Edge, Firefox or Safari.');
      return;
    }
    closePeer();

    var pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 2 });
    state.pc = pc;
    state.pendingIce = [];

    pc.onicecandidate = function (event) {
      if (!event.candidate) return;
      var c = event.candidate;
      send({
        t: 'ice',
        candidate: {
          candidate: c.candidate,
          sdpMid: c.sdpMid,
          sdpMLineIndex: c.sdpMLineIndex,
          usernameFragment: c.usernameFragment || null
        }
      });
    };

    pc.ontrack = function (event) {
      var stream = event.streams && event.streams[0];
      if (stream) {
        stream.getTracks().forEach(function (track) {
          var exists = remoteStream.getTracks().some(function (other) { return other.id === track.id; });
          if (!exists) remoteStream.addTrack(track);
        });
      } else if (event.track) {
        remoteStream.addTrack(event.track);
      }
      if (els.remoteVideo.srcObject !== remoteStream) els.remoteVideo.srcObject = remoteStream;
      try { els.remoteVideo.play().catch(noop); } catch (e) { /* ignore */ }
      updateUI();
    };

    pc.onnegotiationneeded = function () { if (state.offerer) negotiate(pc); };
    pc.onconnectionstatechange = function () { onPeerState(pc); };
    pc.oniceconnectionstatechange = function () {
      if (pc.connectionState === 'failed') onPeerState(pc);
    };

    try {
      // Attach the real tracks before the first offer or answer. Giving the
      // browser the track itself (not an empty slot filled later) is what
      // makes both directions carry sound and picture.
      var video = state.sharing && screenTrack ? screenTrack : camTrack;
      if (micTrack) state.audioSender = pc.addTrack(micTrack, localStream);
      else state.audioSender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      if (video) state.videoSender = pc.addTrack(video, localStream);
      else state.videoSender = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
    } catch (e) {
      fatal('The call could not start in this browser. Try Chrome, Edge, Firefox or Safari.');
      return;
    }

    sendMedia();
    setPhase('connecting');
    updateUI();
  }

  // When a new microphone or camera is added after the call has started, the
  // two sides need to agree on it again. Only the offerer makes the offer; the
  // other side asks it to.
  function requestRenegotiation() {
    if (!state.pc || !state.joined || !state.peerId) return;
    if (state.offerer) {
      if (state.pc.signalingState === 'stable') negotiate(state.pc);
    } else {
      send({ t: 'restart' });
    }
  }

  async function negotiate(pc) {
    if (!pc || state.pc !== pc || !state.offerer) return;
    if (pc.signalingState !== 'stable') return;
    try {
      var offer = await pc.createOffer();
      if (state.pc !== pc) return;
      await pc.setLocalDescription(offer);
      sendSdp(pc);
      dbg('offer sent');
    } catch (e) { dbg('offer error', e && e.message); }
  }

  function sendSdp(pc) {
    if (!pc || !pc.localDescription) return;
    send({ t: 'sdp', sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } });
  }

  async function onSdp(description) {
    var pc = state.pc;
    if (!pc || !description) return;
    dbg('sdp in', description.type, 'sig', pc.signalingState, 'transceivers', pc.getTransceivers().length);
    try {
      if (description.type === 'offer') {
        if (pc.signalingState === 'have-local-offer') return;
        await pc.setRemoteDescription({ type: 'offer', sdp: description.sdp });

        // Some browsers make fresh empty slots for the friend's tracks. Put
        // our own microphone and camera on those slots before answering, so
        // the friend receives us too.
        var filled = [];
        pc.getTransceivers().forEach(function (t) {
          if (!t.sender || t.sender.track || !t.receiver || !t.receiver.track) return;
          var kind = t.receiver.track.kind;
          var track = kind === 'audio' ? micTrack : (state.sharing && screenTrack ? screenTrack : camTrack);
          if (!track) return;
          t.direction = 'sendrecv';
          filled.push(t.sender.replaceTrack(track).catch(noop));
        });
        if (filled.length) await Promise.all(filled);

        var answer = await pc.createAnswer();
        if (state.pc !== pc) return;
        await pc.setLocalDescription(answer);
        sendSdp(pc);
        dbg('answer sent');
      } else if (description.type === 'answer') {
        if (pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription({ type: 'answer', sdp: description.sdp });
      } else {
        return;
      }
      await flushIce();
    } catch (e) { dbg('sdp error', description.type, e && e.message); }
  }

  async function onIce(candidate) {
    var pc = state.pc;
    if (!pc) return;
    if (!pc.remoteDescription) {
      state.pendingIce.push(candidate);
      return;
    }
    try { await pc.addIceCandidate(candidate || null); } catch (e) { /* ignore a bad candidate */ }
  }

  async function flushIce() {
    var pc = state.pc;
    if (!pc || !pc.remoteDescription) return;
    var pending = state.pendingIce.splice(0);
    for (var i = 0; i < pending.length; i++) {
      try { await pc.addIceCandidate(pending[i] || null); } catch (e) { /* ignore */ }
    }
  }

  function onPeerState(pc) {
    if (state.pc !== pc) return;
    var status = pc.connectionState;
    if (status === 'connected') {
      state.peerRetry = 0;
      state.startedAt = state.startedAt || Date.now();
      setPhase('connected');
      publishLive();
      updateUI();
      return;
    }
    if (status === 'disconnected') {
      setPhase('reconnecting');
      updateUI();
      return;
    }
    if (status !== 'failed') return;

    state.peerRetry += 1;
    setPhase('reconnecting');
    updateUI();
    clearTimeout(state.peerTimer);

    if (state.offerer) {
      if (state.peerRetry <= 3) {
        state.peerTimer = setTimeout(function () {
          if (state.pc === pc && state.peerId) startPeer();
        }, 1200);
      } else {
        setPhase('error');
        toast('The call could not connect directly. Try a different Wi-Fi, a mobile hotspot, or turn off a VPN.');
      }
      return;
    }

    // The person who joined first cannot make a new offer. Ask the other side
    // for one and wait for it instead of rebuilding at the same moment.
    if (state.peerRetry <= 4) {
      send({ t: 'restart' });
      state.peerTimer = setTimeout(function () {
        if (state.pc === pc && state.peerId && pc.connectionState === 'failed') {
          send({ t: 'restart' });
        }
      }, 5000);
    } else {
      setPhase('error');
      toast('The call could not connect directly. Try a different Wi-Fi, a mobile hotspot, or turn off a VPN.');
    }
  }

  function closePeer() {
    clearTimeout(state.peerTimer);
    state.peerTimer = null;
    var pc = state.pc;
    state.pc = null;
    state.audioSender = null;
    state.videoSender = null;
    state.pendingIce = [];
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onnegotiationneeded = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
      } catch (e) { /* ignore */ }
    }
    remoteStream = new MediaStream();
    els.remoteVideo.srcObject = remoteStream;
    state.startedAt = 0;
  }

  // ---------------------------------------------------------------- media

  function audioConstraints(deviceId) {
    var audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    var id = deviceId === undefined ? stored(MIC_KEY) : deviceId;
    if (id) audio.deviceId = { exact: id };
    return audio;
  }

  function videoConstraints(deviceId) {
    var video = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, facingMode: 'user' };
    var id = deviceId === undefined ? stored(CAM_KEY) : deviceId;
    if (id) video.deviceId = { exact: id };
    return video;
  }

  async function getMedia(withVideo) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints(),
        video: withVideo ? videoConstraints() : false
      });
    } catch (err) {
      if (err && err.name === 'OverconstrainedError' && (stored(MIC_KEY) || stored(CAM_KEY))) {
        try {
          localStorage.removeItem(MIC_KEY);
          localStorage.removeItem(CAM_KEY);
        } catch (e) { /* ignore */ }
        return navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: withVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false
        });
      }
      throw err;
    }
  }

  function stopTracks(stream) {
    if (!stream) return;
    stream.getTracks().forEach(function (track) {
      try { track.stop(); } catch (e) { /* ignore */ }
    });
  }

  function attachPreview() {
    if (!localStream.getTracks().length) {
      els.selfVideo.srcObject = null;
      return;
    }
    els.selfVideo.srcObject = localStream;
    els.selfVideo.muted = true;
    try { els.selfVideo.play().catch(noop); } catch (e) { /* ignore */ }
  }

  function stopLocal() {
    stopTracks(localStream);
    if (screenTrack) {
      try {
        screenTrack.onended = null;
        screenTrack.stop();
      } catch (e) { /* ignore */ }
    }
    localStream = new MediaStream();
    micTrack = null;
    camTrack = null;
    screenTrack = null;
    els.selfVideo.srcObject = null;
    state.micOn = true;
    state.camOn = false;
    state.sharing = false;
  }

  async function join(withVideo) {
    if (state.joined || state.connecting) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showJoinError('This browser cannot use the microphone. Try Chrome, Edge, Firefox or Safari.');
      return;
    }
    state.connecting = true;
    setPhase('joining');
    showJoinError('');
    updateUI();

    var cameraFailed = false;
    var stream = null;
    try {
      try {
        stream = await getMedia(withVideo);
      } catch (first) {
        if (!withVideo) throw first;
        stream = await getMedia(false);
        cameraFailed = true;
      }

      stopTracks(localStream);
      localStream = stream;
      micTrack = stream.getAudioTracks()[0] || null;
      camTrack = stream.getVideoTracks()[0] || null;
      if (!micTrack) {
        stopTracks(stream);
        var noMic = new Error('No microphone');
        noMic.name = 'NotFoundError';
        throw noMic;
      }
      micTrack.enabled = true;
      if (camTrack) camTrack.enabled = true;

      state.joined = true;
      state.connecting = false;
      state.micOn = true;
      state.camOn = !!camTrack;
      state.sharing = false;
      state.startedAt = 0;
      state.attempt = 0;
      state.peerRetry = 0;

      attachPreview();
      els.join.classList.add('hidden');
      setPhase('waiting');
      connectWs();
      startHeartbeat();
      populateDevices();
      updateUI();

      if (cameraFailed) toast('Your camera could not start, so you joined with the microphone only.');
    } catch (err) {
      stopTracks(stream);
      state.connecting = false;
      state.joined = false;
      setPhase('idle');
      showJoinError(mediaError(err));
      updateUI();
    }
  }

  function leave(showMessage) {
    state.intentionalClose = true;
    send({ t: 'bye' });
    state.joined = false;
    closeWs();
    closePeer();
    stopLocal();
    stopHeartbeat();
    clearLive();
    clearTimeout(state.wsRetryTimer);
    state.wsRetryTimer = null;
    state.peerId = '';
    state.peerName = '';
    state.myId = '';
    state.peerMedia = { mic: true, cam: true, screen: false };
    state.startedAt = 0;
    state.attempt = 0;
    state.peerRetry = 0;
    setPhase('idle');
    showJoinError('');
    updateUI();
    if (showMessage !== false) toast('You left the call.');
    state.intentionalClose = false;
  }

  function fatal(message) {
    state.intentionalClose = true;
    state.joined = false;
    closeWs();
    closePeer();
    stopLocal();
    stopHeartbeat();
    clearLive();
    state.peerId = '';
    state.peerName = '';
    state.myId = '';
    state.startedAt = 0;
    state.attempt = 0;
    state.peerRetry = 0;
    setPhase('error');
    showJoinError(message);
    updateUI();
    state.intentionalClose = false;
  }

  async function toggleMic() {
    if (!state.joined) return;
    if (!micTrack || micTrack.readyState === 'ended') {
      try {
        var stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints() });
        var track = stream.getAudioTracks()[0];
        if (!track) throw { name: 'NotFoundError' };
        micTrack = track;
        localStream.addTrack(track);
        if (state.audioSender) await state.audioSender.replaceTrack(track);
        state.micOn = true;
        track.enabled = true;
        sendMedia();
        requestRenegotiation();
        updateUI();
      } catch (err) {
        toast(mediaError(err));
      }
      return;
    }
    state.micOn = !state.micOn;
    micTrack.enabled = state.micOn;
    sendMedia();
    updateUI();
  }

  async function toggleCamera() {
    if (!state.joined) return;
    if (state.sharing) stopScreenShare();

    if (!camTrack || camTrack.readyState === 'ended') {
      try {
        var stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints() });
        var track = stream.getVideoTracks()[0];
        if (!track) throw { name: 'NotFoundError' };
        if (camTrack) {
          localStream.removeTrack(camTrack);
          try { camTrack.stop(); } catch (e) { /* ignore */ }
        }
        camTrack = track;
        localStream.addTrack(track);
        attachPreview();
        state.camOn = true;
        if (state.videoSender) await state.videoSender.replaceTrack(track);
        sendMedia();
        requestRenegotiation();
        updateUI();
      } catch (err) {
        toast(mediaError(err));
      }
      return;
    }

    state.camOn = !state.camOn;
    camTrack.enabled = state.camOn;
    if (state.videoSender) {
      try { await state.videoSender.replaceTrack(state.camOn ? camTrack : null); } catch (e) { /* ignore */ }
    }
    sendMedia();
    updateUI();
  }

  async function toggleScreenShare() {
    if (!state.joined) return;
    if (state.sharing) {
      stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices.getDisplayMedia) {
      toast('Screen sharing is not available in this browser.');
      return;
    }
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false
      });
      var track = stream.getVideoTracks()[0];
      if (!track) throw new Error('No screen');
      screenTrack = track;
      track.onended = stopScreenShare;
      if (state.videoSender) await state.videoSender.replaceTrack(track);
      state.sharing = true;
      sendMedia();
      requestRenegotiation();
      updateUI();
    } catch (err) {
      if (!err || err.name !== 'NotAllowedError') toast('Screen sharing could not start.');
    }
  }

  function stopScreenShare() {
    if (!state.sharing) return;
    state.sharing = false;
    if (screenTrack) {
      try {
        screenTrack.onended = null;
        screenTrack.stop();
      } catch (e) { /* ignore */ }
      screenTrack = null;
    }
    if (state.videoSender) {
      var video = state.camOn && camTrack ? camTrack : null;
      try { state.videoSender.replaceTrack(video); } catch (e) { /* ignore */ }
    }
    sendMedia();
    updateUI();
  }

  function toggleSound() {
    if (!state.joined) return;
    state.soundOn = !state.soundOn;
    els.remoteVideo.muted = !state.soundOn;
    updateUI();
  }

  // ---------------------------------------------------------------- devices

  async function populateDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    var list = [];
    try { list = await navigator.mediaDevices.enumerateDevices(); } catch (e) { return; }

    fillSelect(els.micSelect, list.filter(function (d) { return d.kind === 'audioinput' && d.deviceId; }), 'Microphone', stored(MIC_KEY));
    fillSelect(els.camSelect, list.filter(function (d) { return d.kind === 'videoinput' && d.deviceId; }), 'Camera', stored(CAM_KEY));

    var canChooseSpeaker = typeof els.remoteVideo.setSinkId === 'function';
    els.speakerRow.classList.toggle('hidden', !canChooseSpeaker);
    if (canChooseSpeaker) {
      fillSelect(els.speakerSelect, list.filter(function (d) { return d.kind === 'audiooutput' && d.deviceId; }), 'Speaker', stored(SPK_KEY));
    }
  }

  function fillSelect(select, devices, label, current) {
    if (!select) return;
    select.textContent = '';
    var fallback = document.createElement('option');
    fallback.value = '';
    fallback.textContent = 'Default ' + label.toLowerCase();
    select.appendChild(fallback);
    var found = false;
    devices.forEach(function (device, index) {
      var option = document.createElement('option');
      option.value = device.deviceId;
      option.textContent = device.label || (label + ' ' + (index + 1));
      select.appendChild(option);
      if (device.deviceId === current) found = true;
    });
    select.value = found ? current : '';
  }

  function saveDevice(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (e) { /* ignore */ }
  }

  async function switchMic(id) {
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints(id) });
      var track = stream.getAudioTracks()[0];
      if (!track) throw { name: 'NotFoundError' };
      track.enabled = state.micOn;
      if (state.audioSender) await state.audioSender.replaceTrack(track);
      if (micTrack) {
        localStream.removeTrack(micTrack);
        try { micTrack.stop(); } catch (e) { /* ignore */ }
      }
      micTrack = track;
      localStream.addTrack(track);
      updateUI();
    } catch (err) {
      toast(mediaError(err));
      populateDevices();
    }
  }

  async function switchCamera(id) {
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(id) });
      var track = stream.getVideoTracks()[0];
      if (!track) throw { name: 'NotFoundError' };
      track.enabled = state.camOn;
      if (state.videoSender) {
        await state.videoSender.replaceTrack(state.sharing ? screenTrack : (state.camOn ? track : null));
      }
      if (camTrack) {
        localStream.removeTrack(camTrack);
        try { camTrack.stop(); } catch (e) { /* ignore */ }
      }
      camTrack = track;
      localStream.addTrack(track);
      attachPreview();
      updateUI();
    } catch (err) {
      toast(mediaError(err));
      populateDevices();
    }
  }

  async function applySpeaker(id) {
    if (typeof els.remoteVideo.setSinkId !== 'function') return;
    try { await els.remoteVideo.setSinkId(id || ''); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- ui

  var PHASE_TEXT = {
    idle: 'Not in a call',
    joining: 'Starting…',
    waiting: 'Waiting for your friend',
    connecting: 'Connecting…',
    connected: 'Connected',
    reconnecting: 'Reconnecting…',
    error: 'Needs attention'
  };

  function setPhase(phase) {
    state.phase = phase;
    updateUI();
  }

  function showJoinError(message) {
    els.joinError.textContent = message || '';
    els.joinError.classList.toggle('hidden', !message);
  }

  function updateUI() {
    var phase = state.phase;
    els.dot.className = 'nxv-dot ' + (phase === 'idle' ? 'idle' : phase);
    els.statusText.textContent = PHASE_TEXT[phase] || 'Not in a call';

    els.join.classList.toggle('hidden', state.joined);
    els.self.classList.toggle('hidden', !state.joined);
    els.joinAv.disabled = state.connecting;
    els.joinAudio.disabled = state.connecting;

    [els.mic, els.cam, els.screen, els.sound, els.leave].forEach(function (button) {
      button.disabled = !state.joined;
    });
    els.screen.classList.toggle('hidden', !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia);

    els.mic.classList.toggle('off', !state.micOn);
    els.mic.setAttribute('aria-pressed', String(!state.micOn));
    els.mic.setAttribute('aria-label', state.micOn ? 'Mute microphone' : 'Unmute microphone');
    els.micLabel.textContent = state.micOn ? 'Mic' : 'Mic off';

    els.cam.classList.toggle('active', state.camOn && !state.sharing);
    els.cam.classList.toggle('off', !state.camOn);
    els.cam.setAttribute('aria-pressed', String(state.camOn));
    els.cam.setAttribute('aria-label', state.camOn ? 'Turn camera off' : 'Turn camera on');
    els.camLabel.textContent = state.camOn ? 'Camera' : 'Camera off';

    els.screen.classList.toggle('active', state.sharing);
    els.screen.setAttribute('aria-pressed', String(state.sharing));
    els.screen.setAttribute('aria-label', state.sharing ? 'Stop sharing your screen' : 'Share your screen');
    els.screenLabel.textContent = state.sharing ? 'Stop share' : 'Share';

    els.sound.classList.toggle('off', !state.soundOn);
    els.sound.setAttribute('aria-pressed', String(!state.soundOn));
    els.sound.setAttribute('aria-label', state.soundOn ? 'Mute the other person' : 'Hear the other person');
    els.soundLabel.textContent = state.soundOn ? 'Sound' : 'Muted';

    var hasPeer = !!state.peerId;
    var showEmpty = !hasPeer || (!state.peerMedia.cam && !state.peerMedia.screen);
    els.empty.classList.toggle('hidden', !showEmpty);
    els.remoteName.classList.toggle('hidden', !hasPeer);
    els.remoteMute.classList.toggle('hidden', !hasPeer || state.peerMedia.mic);

    if (!hasPeer) {
      els.peerAvatar.textContent = '?';
      els.peerTitle.textContent = 'Waiting for your friend';
      els.peerCopy.textContent = 'Send them the invite link to start the call.';
      els.copyEmpty.classList.remove('hidden');
    } else {
      var friendName = state.peerName || 'Friend';
      els.peerAvatar.textContent = initialOf(friendName);
      els.peerTitle.textContent = friendName;
      els.peerCopy.textContent = state.peerMedia.screen ? 'Sharing their screen.' : 'Camera is off.';
      els.copyEmpty.classList.add('hidden');
      els.remoteName.textContent = state.peerMedia.screen ? friendName + ' · screen' : friendName;
    }

    els.selfOff.classList.toggle('hidden', state.camOn);
    els.selfMute.classList.toggle('hidden', state.micOn);
    els.selfName.textContent = myName || 'You';

    var meStatus = !state.joined ? 'Not joined' : (hasPeer ? 'In the call' : 'Waiting for friend');
    if (state.joined && !state.micOn) meStatus += ' · mic off';
    if (state.joined && state.camOn) meStatus += ' · camera on';
    els.meState.textContent = meStatus;
    els.meName.textContent = myName || 'You';
    els.meAvatar.textContent = initialOf(myName);

    var friendStatus = hasPeer ? 'In the call' : 'Not here yet';
    if (hasPeer && !state.peerMedia.mic) friendStatus += ' · mic off';
    if (hasPeer && !state.peerMedia.cam) friendStatus += ' · camera off';
    if (hasPeer && state.peerMedia.screen) friendStatus += ' · sharing screen';
    els.friendState.textContent = friendStatus;
    els.friendName.textContent = state.peerName || 'Friend';
    els.friendAvatar.textContent = hasPeer ? initialOf(state.peerName || 'Friend') : '?';

    if (state.joined && hasPeer) {
      els.inviteLead.textContent = 'Your friend is in the call. You can keep this window open and go back to the chat.';
    } else if (state.joined) {
      els.inviteLead.textContent = 'Send this link. Your friend joins this same call.';
    } else {
      els.inviteLead.textContent = 'Send this link, or press Join to start the call yourself.';
    }

    if (phase === 'connected' && state.startedAt) {
      els.timer.textContent = formatDuration(Date.now() - state.startedAt);
      els.timer.classList.remove('hidden');
    } else {
      els.timer.classList.add('hidden');
    }

    document.title = (phase === 'connected' ? '● In call' : 'Voice & video') + ' · NULL Grades';
  }

  function tick() {
    if (state.phase !== 'connected' || !state.startedAt) return;
    els.timer.textContent = formatDuration(Date.now() - state.startedAt);
  }

  // ---------------------------------------------------------------- copy

  function copyInvite() {
    var text = els.invite.value || inviteUrl();
    function done() { toast('Invite link copied. Send it to your friend.'); }
    function fallback() {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand('copy');
        area.remove();
        if (ok) done();
        else window.prompt('Copy this invite link:', text);
      } catch (e) {
        window.prompt('Copy this invite link:', text);
      }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  // ---------------------------------------------------------------- events

  els.joinAv.addEventListener('click', function () { join(true); });
  els.joinAudio.addEventListener('click', function () { join(false); });
  els.joinSettings.addEventListener('click', function () { openSettings(); });
  els.mic.addEventListener('click', toggleMic);
  els.cam.addEventListener('click', toggleCamera);
  els.screen.addEventListener('click', toggleScreenShare);
  els.sound.addEventListener('click', toggleSound);
  els.leave.addEventListener('click', function () { leave(true); });
  els.copy.addEventListener('click', copyInvite);
  els.copyEmpty.addEventListener('click', copyInvite);
  els.copyTop.addEventListener('click', copyInvite);

  els.settingsBtn.addEventListener('click', openSettings);
  els.settings.addEventListener('click', function (event) {
    if (event.target === els.settings) els.settings.close();
  });

  els.nameInput.addEventListener('change', function () {
    myName = safeName(els.nameInput.value) || 'Guest';
    els.nameInput.value = myName;
    try { localStorage.setItem(NAME_KEY, myName); } catch (e) { /* ignore */ }
    send({ t: 'name', name: myName });
    updateUI();
  });
  els.nameInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      els.nameInput.blur();
    }
  });

  els.micSelect.addEventListener('change', function () {
    var id = els.micSelect.value;
    saveDevice(MIC_KEY, id);
    if (state.joined) switchMic(id);
  });

  els.camSelect.addEventListener('change', function () {
    var id = els.camSelect.value;
    saveDevice(CAM_KEY, id);
    if (state.joined) switchCamera(id);
  });

  els.speakerSelect.addEventListener('change', function () {
    var id = els.speakerSelect.value;
    saveDevice(SPK_KEY, id);
    applySpeaker(id);
  });

  window.addEventListener('pagehide', function (event) {
    if (!event.persisted) clearLive();
  });

  window.addEventListener('online', function () {
    if (state.joined && !state.wsOpen && !state.intentionalClose) connectWs();
  });

  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', populateDevices);
  }

  function openSettings() {
    els.nameInput.value = myName;
    populateDevices();
    try {
      if (typeof els.settings.showModal === 'function') els.settings.showModal();
      else els.settings.setAttribute('open', '');
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- boot

  saveRoom(room);
  try { window.name = 'nxvoice-' + room; } catch (e) { /* ignore */ }
  els.invite.value = inviteUrl();
  els.roomCode.textContent = room;
  els.nameInput.value = myName;
  els.selfName.textContent = myName;
  els.remoteVideo.muted = false;
  els.selfVideo.muted = true;
  els.joinAv.disabled = false;
  els.joinAudio.disabled = false;
  els.screen.classList.toggle('hidden', !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia);
  updateUI();
  populateDevices();
  setInterval(tick, 1000);

  if (!window.RTCPeerConnection) {
    showJoinError('This browser cannot make voice calls. Try Chrome, Edge, Firefox or Safari.');
    els.joinAv.disabled = true;
    els.joinAudio.disabled = true;
  }

  // Small read-only state for tests and for anyone debugging the call.
  window.__nxv = function () {
    return {
      room: room,
      server: server,
      phase: state.phase,
      joined: state.joined,
      ws: state.ws ? state.ws.readyState : -1,
      pc: state.pc ? state.pc.connectionState : 'none',
      offerer: !!state.offerer,
      signaling: state.pc ? state.pc.signalingState : 'none',
      ice: state.pc ? state.pc.iceConnectionState : 'none',
      myId: state.myId,
      peerId: state.peerId,
      peerName: state.peerName,
      mic: state.micOn,
      cam: state.camOn,
      sharing: state.sharing,
      sound: state.soundOn,
      peerMedia: state.peerMedia,
      remoteTracks: remoteStream.getTracks().map(function (track) {
        return { kind: track.kind, muted: track.muted, readyState: track.readyState };
      }),
      localTracks: localStream.getTracks().map(function (track) {
        return { kind: track.kind, enabled: track.enabled, readyState: track.readyState };
      }),
      remoteVideo: { width: els.remoteVideo.videoWidth, height: els.remoteVideo.videoHeight, readyState: els.remoteVideo.readyState }
    };
  };

  window.__nxvSdp = function () {
    if (!state.pc) return null;
    return {
      local: state.pc.localDescription ? state.pc.localDescription.sdp : '',
      remote: state.pc.remoteDescription ? state.pc.remoteDescription.sdp : '',
      transceivers: state.pc.getTransceivers().map(function (t) {
        return {
          mid: t.mid,
          direction: t.direction,
          current: t.currentDirection,
          sender: t.sender && t.sender.track ? t.sender.track.kind : '',
          receiver: t.receiver && t.receiver.track ? t.receiver.track.kind : ''
        };
      })
    };
  };

  window.__nxvStats = async function () {
    if (!state.pc) return null;
    var summary = { audioBytes: 0, audioPackets: 0, videoBytes: 0, videoPackets: 0, remoteAudio: 0, remoteVideo: 0 };
    var report = await state.pc.getStats();
    report.forEach(function (stats) {
      if (stats.type !== 'inbound-rtp') return;
      var kind = stats.kind || stats.mediaType;
      if (kind === 'audio') {
        summary.audioBytes += stats.bytesReceived || 0;
        summary.audioPackets += stats.packetsReceived || 0;
      } else if (kind === 'video') {
        summary.videoBytes += stats.bytesReceived || 0;
        summary.videoPackets += stats.packetsReceived || 0;
      }
    });
    summary.remoteAudio = remoteStream.getAudioTracks().length;
    summary.remoteVideo = remoteStream.getVideoTracks().length;
    return summary;
  };
})();
