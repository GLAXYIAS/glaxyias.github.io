/*
 * Voice and video call screen, used by /chat/voice.html.
 *
 * Started on 2026-12-03 from the call server's own copy of this file
 * (https://nx-voice-room.jlsniperelite4.workers.dev/chat/voice.js, v20261202vc3)
 * so the page loads its screen from this site instead of another origin. The
 * call server is still used, but only for the connection messages
 * (wss://nx-voice-room.jlsniperelite4.workers.dev). This copy is now maintained
 * here: it adds private calls, where a share code is turned into the room name
 * so only people who have the code can find the room, plus the invite dialog.
 *
 * The screen markup lives in /chat/voice.html; this file only runs it. It must
 * be loaded at the end of the page, never in <head>.
 */
/* A page cached before the screen moved into voice.html asks for this newer
   script, which no longer builds the screen. Reload once with a fresh page
   address (keeping the share code) instead of showing a blank call. */
var NXV_SCREEN_VERSION = '20261203vc12';
if (!document.getElementById('nxv-app')) {
  var screenTried = false;
  try { screenTried = sessionStorage.getItem('nxvScreenReload') === '1'; } catch (e) {}
  if (!screenTried) {
    try { sessionStorage.setItem('nxvScreenReload', '1'); } catch (e) {}
    try {
      var freshPage = new URL(location.href);
      freshPage.searchParams.set('v', NXV_SCREEN_VERSION);
      location.replace(freshPage.toString());
    } catch (e) {
      var sep = location.search ? '&' : '?';
      location.replace(location.pathname + location.search + sep + 'v=' + NXV_SCREEN_VERSION + (location.hash || ''));
    }
  } else {
    var staleBoot = document.getElementById('nxv-boot');
    if (staleBoot) {
      staleBoot.innerHTML = 'The call screen could not load. Check your connection, then ' +
        '<a href="">refresh this page</a>.';
    }
  }
} else {
  try { sessionStorage.removeItem('nxvScreenReload'); } catch (e) {}
}
var boot = document.getElementById('nxv-boot');
if (boot && document.getElementById('nxv-app')) boot.remove();

(function () {
  'use strict';
  if (!document.getElementById('nxv-app')) return;

  /* The site-wide Voice button loads this same screen into a panel on the page
     the reader is on, instead of opening this page. It says so here before the
     script runs. A normal visit to this page has no embed object. */
  var NXV_EMBED = (window.__NXV_EMBED && typeof window.__NXV_EMBED === 'object') ? window.__NXV_EMBED : null;
  var EMBED = !!NXV_EMBED;
  var EMBED_PUBLIC = !!(EMBED && NXV_EMBED.public);

  var PROD_SERVER = 'wss://nx-voice-room.jlsniperelite4.workers.dev';
  var ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;
  var LIVE_KEY = 'nxCallLive';
  var RETURN_KEY = 'nxvCallReturn';
  var dupeDismissed = false;
  var NAME_KEY = 'nxCallName';
  var MIC_KEY = 'nxCallMic';
  var CAM_KEY = 'nxCallCam';
  var SPK_KEY = 'nxCallSpeaker';
  var ICE_SERVERS = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];
  var ICE_CACHE_KEY = 'nxIceServersV1';
  var iceReady = null;

  var params = new URLSearchParams(EMBED ? '' : window.location.search);
  var myWinId = randomId();
  var server = serverBase(params.get('server'));
  var myName = savedName();
  var urlName = safeName(params.get('name'));
  if (urlName) myName = urlName;
  var DEBUG = params.get('debug') === '1';

  // A private call is named by a short share code. The room the call server
  // sees is a one-way hash of that code, so the code itself is never sent and
  // nobody can walk into the room without knowing it. Public calls (old
  // ?room= links) keep the room name they already had.
  var CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  var CODE_PREFIX = 'nxvoice-private-v1|';
  var invitedRoom = safeRoom(EMBED ? NXV_EMBED.room : params.get('room'));
  /* A room made from a private code stays private: an old ?room= link must
     not walk into one. Only the share code opens a private call. */
  var privateRoomLink = !!invitedRoom && invitedRoom.indexOf('nxpriv-') === 0;
  if (privateRoomLink) invitedRoom = '';
  var invitedCode = normalizeCode(EMBED ? (NXV_EMBED.code || '') : params.get('code'));
  var badInvite = !!params.get('code') && !invitedCode;
  /* A reload should come back to the same private meeting. The tab remembers
     the call it joined for a short time; the host or guest role is restored
     too, so leaving afterwards still behaves correctly. */
  var savedCall = (function () {
    try {
      var raw = sessionStorage.getItem(RETURN_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || typeof data.code !== 'string' || !data.code) return null;
      if (!(typeof data.at === 'number' && Date.now() - data.at < 10 * 60 * 1000)) return null;
      return data;
    } catch (e) {
      return null;
    }
  })();
  var returnCall = !!(invitedCode && savedCall && savedCall.code === invitedCode);
  var callMode = invitedRoom ? 'open' : 'private';
  var privateCode = invitedCode || (invitedRoom ? '' : newCode());
  var room = invitedRoom || '';
  /* The panel opens on the public room but still shows the normal start card,
     so a private call can be started from it too. */
  var invited = EMBED_PUBLIC ? false : !!(invitedCode || invitedRoom);
  var startedHere = !invited;
  if (returnCall) startedHere = !!savedCall.host;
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
    tab: 'start',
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
    joinName: byId('nxv-join-name'),
    joinTitle: byId('nxv-join-title'),
    joinCopy: byId('nxv-join-copy'),
    joinTabs: byId('nxv-join-tabs'),
    paneStart: byId('nxv-pane-start'),
    paneCode: byId('nxv-pane-code'),
    codeInput: byId('nxv-code-input'),
    joinCodeAv: byId('nxv-join-code-av'),
    joinCodeAudio: byId('nxv-join-code-audio'),
    seg: byId('nxv-privacy-seg'),
    segNote: byId('nxv-seg-note'),
    invitedBox: byId('nxv-invited'),
    invitedLabel: byId('nxv-invited-label'),
    joinCode: byId('nxv-join-code'),
    waitWrap: byId('nxv-wait'),
    waitCode: byId('nxv-wait-code'),
    copyEmptyLink: byId('nxv-copy-empty-link'),
    codeWrap: byId('nxv-code-wrap'),
    linkRow: byId('nxv-link-row'),
    copyCode: byId('nxv-copy-code'),
    inviteDialog: byId('nxv-invite-dialog'),
    dlgCodeWrap: byId('nxv-dlg-code-wrap'),
    dlgCode: byId('nxv-dlg-code'),
    dlgCopyCode: byId('nxv-dlg-copy-code'),
    dlgLink: byId('nxv-dlg-link'),
    dlgCopyLink: byId('nxv-dlg-copy-link'),
    dlgLinkLabel: byId('nxv-dlg-link-label'),
    dlgNote: byId('nxv-dlg-note'),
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
    toast: byId('nxv-toast'),
    dupe: byId('nxv-dupe'),
    dupeJoin: byId('nxv-dupe-join')
  };

  // ---------------------------------------------------------------- helpers

  function safeRoom(value) {
    var clean = String(value == null ? '' : value).trim().toLowerCase();
    return ROOM_RE.test(clean) ? clean : '';
  }

  function newCode() {
    var bytes = new Uint8Array(10);
    try {
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
      else throw new Error('no crypto');
    } catch (e) {
      for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    var out = '';
    for (var j = 0; j < bytes.length; j++) out += CODE_ALPHABET.charAt(bytes[j] % CODE_ALPHABET.length);
    return 'NX-' + out.slice(0, 5) + '-' + out.slice(5);
  }

  /* Accepts "nx abcde fghjk", "NX-ABCDE-FGHJK" and so on. Returns the one
     spelling this page uses, or '' when it is not a real code. */
  function normalizeCode(value) {
    var text = String(value == null ? '' : value);
    /* A non-technical reader may paste the whole invite link. Take the code
       out of it instead of telling them off. */
    var marked = text.match(/[?&]code=([^&\s]+)/i);
    if (marked) {
      try { text = decodeURIComponent(marked[1]); } catch (e) { text = marked[1]; }
    }
    var clean = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.indexOf('NX') === 0 && clean.length === 12) clean = clean.slice(2);
    if (clean.length !== 10) return '';
    for (var i = 0; i < clean.length; i++) {
      if (CODE_ALPHABET.indexOf(clean.charAt(i)) === -1) return '';
    }
    return 'NX-' + clean.slice(0, 5) + '-' + clean.slice(5);
  }

  /* The room name for a private call. Both people make the same name from the
     same code, and the code cannot be read back from the name. */
  async function privateRoomId(code) {
    if (!window.crypto || !window.crypto.subtle || !window.crypto.subtle.digest ||
        typeof TextEncoder === 'undefined') {
      var unsupported = new Error('Private calls need a newer browser');
      unsupported.name = 'PrivateUnsupported';
      throw unsupported;
    }
    var text = CODE_PREFIX + normalizeCode(code);
    var input = new TextEncoder().encode(text);
    var digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256', input));
    var hex = '';
    for (var i = 0; i < 16; i++) hex += ('0' + digest[i].toString(16)).slice(-2);
    return 'nxpriv-' + hex;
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

  /* The call server can hand out a relay. A direct connection between two
     people is blocked on some school, work and mobile networks; the relay is
     the way through, so the call still carries sound and picture there. */
  function iceEndpoint() {
    return server.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:') + '/ice';
  }

  function cachedIce() {
    try {
      var raw = sessionStorage.getItem(ICE_CACHE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data.at !== 'number' || !Array.isArray(data.servers)) return null;
      var ttl = typeof data.ttl === 'number' ? data.ttl : 60 * 1000;
      if (Date.now() - data.at > ttl) return null;
      return data.servers.length ? data.servers : null;
    } catch (e) {
      return null;
    }
  }

  function prepareIce() {
    if (iceReady) return iceReady;
    var cached = cachedIce();
    if (cached) {
      ICE_SERVERS = cached;
      iceReady = Promise.resolve();
      return iceReady;
    }
    iceReady = new Promise(function (resolve) {
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      }
      var timer = setTimeout(finish, 2500);
      var controller = null;
      try { controller = new AbortController(); } catch (e) { /* older browser */ }
      fetch(iceEndpoint(), {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        credentials: 'omit',
        signal: controller ? controller.signal : undefined
      }).then(function (response) {
        if (!response.ok) throw new Error('ice ' + response.status);
        return response.json();
      }).then(function (data) {
        var list = data && Array.isArray(data.iceServers) ? data.iceServers : null;
        if (!list || !list.length) return;
        ICE_SERVERS = list;
        /* A relay list can be kept for a while. A plain STUN list must be
           checked again soon, so a relay that is switched on is picked up. */
        var hasRelay = list.some(function (entry) {
          return !!(entry && (entry.username || entry.credential));
        });
        try {
          sessionStorage.setItem(ICE_CACHE_KEY, JSON.stringify({
            at: Date.now(),
            ttl: hasRelay ? 20 * 60 * 1000 : 60 * 1000,
            servers: list
          }));
        } catch (e) { /* ignore */ }
      }).catch(noop).then(finish, finish);
    });
    return iceReady;
  }

  function inviteUrl() {
    var url = new URL('/chat/voice.html', window.location.origin);
    if (callMode === 'private' && privateCode) url.searchParams.set('code', privateCode);
    else if (room) url.searchParams.set('room', room);
    if (server !== PROD_SERVER) url.searchParams.set('server', server);
    return url.toString();
  }

  /* Works out the room name for the chosen mode. A private call hashes its
     share code; an open call uses a random room name. */
  async function ensureRoom() {
    if (callMode === 'private') {
      if (!privateCode) privateCode = newCode();
      return await privateRoomId(privateCode);
    }
    if (!room) room = randomRoom();
    return room;
  }

  /* Keeps the address in step with the live call, so a refresh comes back to
     the same private meeting instead of starting a new one. */
  function syncUrl(clear) {
    /* The panel sits on someone else's page, so the address bar is not ours. */
    if (EMBED) return;
    try {
      var url = new URL(window.location.href);
      url.searchParams.delete('code');
      url.searchParams.delete('room');
      if (!clear && state.joined) {
        if (callMode === 'private') url.searchParams.set('code', privateCode);
        else if (room) url.searchParams.set('room', room);
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) { /* ignore */ }
  }

  function wsUrl() {
    return server + '/room/' + encodeURIComponent(room);
  }

  function notifyCount(n) {
    if (!EMBED || typeof NXV_EMBED.onCount !== 'function') return;
    try { NXV_EMBED.onCount(n); } catch (e) { /* ignore */ }
  }

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 4600);
  }

  /* A browser can hold the first sound and picture until the page is touched.
     When that happens, show one big button instead of a silent black screen. */
  var tapEl = null;
  var tapShown = false;

  function stageBox() {
    return document.querySelector(EMBED ? '#nx-call-overlay .nxv-stage' : '.nxv-stage');
  }

  function showTap() {
    if (tapShown || !remoteStream.getTracks().length) return;
    tapShown = true;
    if (!tapEl) {
      tapEl = document.createElement('button');
      tapEl.type = 'button';
      tapEl.className = 'nxv-tap';
      tapEl.textContent = 'Tap to see and hear your friend';
      tapEl.addEventListener('click', function () {
        els.remoteVideo.muted = !state.soundOn;
        playRemote(true);
      });
      (stageBox() || document.body).appendChild(tapEl);
    }
    tapEl.classList.add('show');
  }

  function hideTap() {
    tapShown = false;
    if (tapEl) tapEl.classList.remove('show');
  }

  function playRemote(fromTap) {
    if (!els.remoteVideo) return;
    try {
      var result = els.remoteVideo.play();
      if (result && typeof result.then === 'function') {
        result.then(hideTap, function () {
          if (fromTap) toast('The browser blocked the sound. Tap the play button again.');
          else showTap();
        });
      }
    } catch (e) {
      if (fromTap) toast('Tap the play button to hear your friend.');
      else showTap();
    }
  }

  var LOST_TOAST = 'Your friend lost connection. Waiting for them to come back.';

  function clearLostToast() {
    if (!els.toast || els.toast.textContent !== LOST_TOAST) return;
    clearTimeout(toastTimer);
    els.toast.classList.remove('show');
    els.toast.textContent = '';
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
        name: myName,
        private: callMode === 'private',
        code: callMode === 'private' ? privateCode : ''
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
      notifyCount(typeof message.n === 'number' ? message.n : (state.peerId ? 2 : 1));
      updateUI();
      return;
    }

    if (message.t === 'peer-joined') {
      state.peerId = String(message.id || '');
      state.peerRetry = 0;
      state.offerer = false;
      clearLostToast();
      startPeer();
      send({ t: 'name', name: myName });
      sendMedia();
      notifyCount(typeof message.n === 'number' ? message.n : 2);
      updateUI();
      return;
    }

    if (message.t === 'restart') {
      if (state.offerer && state.peerId) startPeer();
      return;
    }

    if (message.t === 'peer-left') {
      if (!state.peerId) return;
      if (message.id && message.id !== state.peerId) return;
      peerDropped();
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
      if (!state.peerId) return;
      if (message.id && message.id !== state.peerId) return;
      peerLeft();
      return;
    }

    if (message.t === 'full') {
      fatal('That call already has two people. Close the other voice window, then try again.');
    }
  }

  function peerDropped() {
    closePeer();
    state.peerId = '';
    state.peerName = '';
    state.peerMedia = { mic: true, cam: true, screen: false };
    state.startedAt = 0;
    if (state.joined) notifyCount(1);
    setPhase(state.joined ? 'waiting' : 'idle');
    updateUI();
    if (state.joined) toast(LOST_TOAST);
  }

  function peerLeft() {
    closePeer();
    state.peerId = '';
    state.peerName = '';
    state.peerMedia = { mic: true, cam: true, screen: false };
    state.startedAt = 0;
    if (state.joined) notifyCount(1);
    /* The person who started the call has left. A guest must not sit in the
       old room with a code the host has already replaced. */
    if (state.joined && !state.intentionalClose && !startedHere) {
      leave(false);
      toast('The call ended.');
      return;
    }
    setPhase(state.joined ? 'waiting' : 'idle');
    updateUI();
    if (state.joined) toast('Your friend left the call.');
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
      playRemote(false);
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
      clearLostToast();
      setPhase('connected');
      publishLive();
      /* Some browsers wait for a tap before they play sound. Try again as
         soon as the two people are connected. */
      playRemote(false);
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
    hideTap();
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

  async function join(withVideo, codeOverride) {
    if (state.joined || state.connecting) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showJoinError('This browser cannot use the microphone. Try Chrome, Edge, Firefox or Safari.');
      return;
    }

    var askedCode = normalizeCode(codeOverride || '');
    if (codeOverride && !askedCode) {
      setTab('code');
      showJoinError('That code is not right. It should look like NX-ABCDE-FGHJK.');
      return;
    }
    if (askedCode) {
      callMode = 'private';
      privateCode = askedCode;
      invited = true;
      startedHere = false;
      room = '';
    }
    if (returnCall) startedHere = !!savedCall.host;

    state.connecting = true;
    setPhase('joining');
    showJoinError('');
    updateUI();

    var cameraFailed = false;
    var stream = null;
    try {
      myName = safeName(els.joinName.value) || safeName(myName) || 'Guest';
      els.joinName.value = myName;
      els.nameInput.value = myName;
      try { localStorage.setItem(NAME_KEY, myName); } catch (e) { /* ignore */ }

      room = await ensureRoom();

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

      if (callMode === 'private' && privateCode) {
        try {
          sessionStorage.setItem(RETURN_KEY, JSON.stringify({
            code: privateCode,
            host: startedHere,
            withVideo: !!camTrack,
            at: Date.now()
          }));
        } catch (e) { /* ignore */ }
      }

      attachPreview();
      els.join.classList.add('hidden');
      setPhase('waiting');
      await prepareIce();
      connectWs();
      startHeartbeat();
      populateDevices();
      syncUrl(false);
      updateUI();
      if (EMBED && typeof NXV_EMBED.onJoin === 'function') {
        try { NXV_EMBED.onJoin(); } catch (e) { /* ignore */ }
      }

      if (cameraFailed) toast('Your camera could not start, so you joined with the microphone only.');
    } catch (err) {
      stopTracks(stream);
      state.connecting = false;
      state.joined = false;
      setPhase('idle');
      if (err && err.name === 'PrivateUnsupported') {
        showJoinError('This browser is too old for private calls. Update it, or choose Open link.');
      } else {
        showJoinError(mediaError(err));
      }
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
    try { sessionStorage.removeItem(RETURN_KEY); } catch (e) { /* ignore */ }
    dupeDismissed = false;
    clearTimeout(state.wsRetryTimer);
    state.wsRetryTimer = null;
    state.peerId = '';
    state.peerName = '';
    state.myId = '';
    state.peerMedia = { mic: true, cam: true, screen: false };
    state.startedAt = 0;
    state.attempt = 0;
    state.peerRetry = 0;
    /* Leaving starts fresh: the next call gets a new code, so an old code
       cannot be used to walk back in. This also gives a guest a normal start
       screen instead of leaving them on the invite. */
    if (EMBED_PUBLIC) {
      /* Back to the public room, ready to join again from the panel. */
      privateCode = newCode();
      room = safeRoom(NXV_EMBED.room);
    } else {
      if (callMode === 'private') privateCode = newCode();
      room = '';
    }
    invited = false;
    startedHere = true;
    els.codeInput.value = '';
    syncUrl(true);
    setPhase('idle');
    showJoinError('');
    renderJoinCard();
    updateUI();
    if (showMessage !== false) toast('You left the call.');
    state.intentionalClose = false;
    if (EMBED && typeof NXV_EMBED.onLeave === 'function') {
      try { NXV_EMBED.onLeave(); } catch (e) { /* ignore */ }
    }
  }

  function fatal(message) {
    state.intentionalClose = true;
    state.joined = false;
    closeWs();
    closePeer();
    stopLocal();
    stopHeartbeat();
    clearLive();
    try { sessionStorage.removeItem(RETURN_KEY); } catch (e) { /* ignore */ }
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
    /* The call is over, so the panel's number must stop counting this page. */
    if (EMBED && typeof NXV_EMBED.onLeave === 'function') {
      try { NXV_EMBED.onLeave(); } catch (e) { /* ignore */ }
    }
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
    els.joinCodeAv.disabled = state.connecting;
    els.joinCodeAudio.disabled = state.connecting;

    [els.mic, els.cam, els.screen, els.sound, els.leave].forEach(function (button) {
      button.disabled = !state.joined;
    });
    els.screen.classList.toggle('hidden', !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia);

    els.mic.classList.toggle('off', !state.micOn);
    els.mic.setAttribute('aria-pressed', String(!state.micOn));
    els.mic.setAttribute('aria-label', state.micOn ? 'Mute microphone' : 'Unmute microphone');
    els.mic.title = (state.micOn ? 'Mute microphone' : 'Unmute microphone') + ' (M)';
    els.micLabel.textContent = state.micOn ? 'Mic' : 'Mic off';

    els.cam.classList.toggle('active', state.camOn && !state.sharing);
    els.cam.classList.toggle('off', !state.camOn);
    els.cam.setAttribute('aria-pressed', String(state.camOn));
    els.cam.setAttribute('aria-label', state.camOn ? 'Turn camera off' : 'Turn camera on');
    els.cam.title = (state.camOn ? 'Turn camera off' : 'Turn camera on') + ' (C)';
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
    var isPrivate = callMode === 'private';
    var showEmpty = !hasPeer || (!state.peerMedia.cam && !state.peerMedia.screen);
    els.empty.classList.toggle('hidden', !showEmpty);
    els.empty.classList.toggle('waiting', !hasPeer);
    els.remoteName.classList.toggle('hidden', !hasPeer);
    els.remoteMute.classList.toggle('hidden', !hasPeer || state.peerMedia.mic);

    if (!hasPeer) {
      els.peerAvatar.textContent = '?';
      els.peerTitle.textContent = 'Waiting for your friend';
      els.peerCopy.textContent = isPrivate
        ? 'Send them the code. Only people who have it can join.'
        : 'Send them the invite link to start the call.';
      els.copyEmpty.classList.remove('hidden');
      els.copyEmpty.textContent = isPrivate ? 'Copy code' : 'Copy invite link';
      els.copyEmptyLink.classList.toggle('hidden', !isPrivate);
      els.waitWrap.classList.toggle('hidden', !isPrivate);
      els.waitCode.textContent = privateCode || '—';
    } else {
      var friendName = state.peerName || 'Friend';
      els.peerAvatar.textContent = initialOf(friendName);
      els.peerTitle.textContent = friendName;
      els.peerCopy.textContent = state.peerMedia.screen ? 'Sharing their screen.' : 'Camera is off.';
      els.copyEmpty.classList.add('hidden');
      els.copyEmptyLink.classList.add('hidden');
      els.waitWrap.classList.add('hidden');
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
      els.inviteLead.textContent = isPrivate
        ? 'Your friend is in the call. Keep the code to yourself.'
        : 'Your friend is in the call. You can keep this window open and go back to the chat.';
    } else if (state.joined) {
      els.inviteLead.textContent = isPrivate
        ? 'Only people with this code can join. The link includes it, so share it privately.'
        : 'Anyone with this link can join.';
    } else {
      els.inviteLead.textContent = 'Join the call to get a code and a link to share.';
    }

    if (phase === 'connected' && state.startedAt) {
      els.timer.textContent = formatDuration(Date.now() - state.startedAt);
      els.timer.classList.remove('hidden');
    } else {
      els.timer.classList.add('hidden');
    }

    refreshInvite();
    refreshDupe();
    if (!EMBED) document.title = (phase === 'connected' ? '● In call' : 'Voice & video') + ' · NULL Grades';
  }

  function tick() {
    if (state.phase !== 'connected' || !state.startedAt) return;
    els.timer.textContent = formatDuration(Date.now() - state.startedAt);
  }

  /* Fills the code and link boxes from the current room. It is safe to call
     before joining; the link only appears once there is a room to link to. */
  function refreshInvite() {
    var isPrivate = callMode === 'private';
    var code = isPrivate ? privateCode : '';
    var link = room ? inviteUrl() : '';
    var shareReady = state.joined;
    els.codeWrap.classList.toggle('hidden', !isPrivate || !shareReady);
    els.linkRow.classList.toggle('hidden', !shareReady);
    if (els.roomCode.textContent !== (code || '—')) els.roomCode.textContent = code || '—';
    if (els.invite.value !== link) els.invite.value = link;
    els.copy.disabled = !link;
    els.copyCode.disabled = !code;
    if (els.dlgCode.textContent !== (code || '—')) els.dlgCode.textContent = code || '—';
    if (els.dlgLink.value !== link) els.dlgLink.value = link;
    els.dlgCodeWrap.classList.toggle('hidden', !isPrivate);
    els.dlgCopyCode.disabled = !code;
    els.dlgCopyLink.disabled = !link;
    els.dlgLinkLabel.textContent = isPrivate ? 'Or send the link' : 'Send this link';
    els.dlgNote.textContent = isPrivate
      ? 'The invite link includes your code, so only send it to the person you want in the call. The call goes straight between the two browsers, and nothing is recorded.'
      : 'Anyone with this link can join. The call goes straight between the two browsers, and nothing is recorded.';
  }

  // ---------------------------------------------------------------- join card

  function setTab(tab) {
    state.tab = tab === 'code' ? 'code' : 'start';
    renderJoinCard();
    if (state.tab === 'code') {
      setTimeout(function () { try { els.codeInput.focus(); } catch (e) { /* ignore */ } }, 0);
    }
  }

  function setMode(mode) {
    if (state.joined) return;
    callMode = mode === 'open' ? 'open' : 'private';
    if (callMode === 'private' && !privateCode) privateCode = newCode();
    /* The panel's Open choice is the public voice room, so leaving it and
       coming back does not quietly start a different room. */
    room = (callMode === 'open' && EMBED_PUBLIC) ? safeRoom(NXV_EMBED.room) : '';
    renderJoinCard();
    updateUI();
  }

  function renderJoinCard() {
    var isPrivate = callMode === 'private';
    var tab = state.tab === 'code' ? 'code' : 'start';
    els.joinTabs.classList.toggle('hidden', invited);
    els.paneStart.classList.toggle('hidden', tab === 'code');
    els.paneCode.classList.toggle('hidden', invited || tab !== 'code');
    els.seg.classList.toggle('hidden', invited);
    els.segNote.classList.toggle('hidden', invited);
    els.invitedBox.classList.toggle('hidden', !invited);

    els.joinTitle.textContent = invited
      ? (isPrivate ? 'You’re invited to a private call' : 'You’re invited to a call')
      : (EMBED_PUBLIC && tab === 'start' ? 'Talk while you play.' : 'Talk while you chat.');
    els.joinCopy.textContent = invited
      ? (isPrivate ? 'Only people with this code can join. Press join and let your browser use the microphone.' : 'This is an open call. Press join and let your browser use the microphone.')
      : (tab === 'code'
        ? 'Type the code your friend sent you.'
        : (EMBED_PUBLIC
          ? 'Press join, then close this window whenever you like. The call keeps going while you play. Nothing is recorded.'
          : 'Start a call, then share the code. Nothing is recorded or saved.'));

    if (invited) {
      els.invitedLabel.textContent = isPrivate ? 'Private code' : 'Open room';
      els.joinCode.textContent = isPrivate ? (privateCode || '—') : (room || '—');
    }

    var modes = els.seg.querySelectorAll('button[data-mode]');
    for (var i = 0; i < modes.length; i++) {
      var on = modes[i].getAttribute('data-mode') === callMode;
      modes[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var tabs = els.joinTabs.querySelectorAll('button[data-tab]');
    for (var j = 0; j < tabs.length; j++) {
      var active = tabs[j].getAttribute('data-tab') === tab;
      tabs[j].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    els.segNote.textContent = isPrivate ? 'Only people with your code can join.' : 'Anyone with the link can join.';
    if (document.activeElement !== els.joinName && els.joinName.value !== myName) els.joinName.value = myName;
  }

  /* If the same private call is already running in another tab on this
     browser, say so before a second join is made. */
  function refreshDupe() {
    if (!els.dupe) return;
    var show = false;
    var wantedCode = callMode === 'private' ? privateCode : '';
    var wantedRoom = callMode === 'open' ? room : '';
    if (!dupeDismissed && !returnCall && !state.joined && (wantedCode || (EMBED && wantedRoom))) {
      try {
        var raw = localStorage.getItem(LIVE_KEY);
        if (raw) {
          var data = JSON.parse(raw);
          var sameCall = data && (wantedCode ? data.code === wantedCode : data.room === wantedRoom);
          if (data && data.joined && data.winId !== myWinId && sameCall &&
              typeof data.at === 'number' && Date.now() - data.at < 8000) {
            show = true;
          }
        }
      } catch (e) { /* ignore */ }
    }
    els.dupe.classList.toggle('hidden', !show);
  }

  function joinWithCode(withVideo) {
    var clean = normalizeCode(els.codeInput.value);
    if (!clean) {
      setTab('code');
      showJoinError('That code is not right. It should look like NX-ABCDE-FGHJK.');
      return;
    }
    els.codeInput.value = clean;
    join(withVideo, clean);
  }

  function openInvite() {
    if (!state.joined) {
      toast('Join the call first, then share the code.');
      return;
    }
    refreshInvite();
    try {
      if (typeof els.inviteDialog.showModal === 'function') els.inviteDialog.showModal();
      else els.inviteDialog.setAttribute('open', '');
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- copy

  function copyText(text, message) {
    if (!text) return;
    function done() { toast(message); }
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
        else window.prompt('Copy this:', text);
      } catch (e) {
        window.prompt('Copy this:', text);
      }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function copyInvite() {
    var text = els.invite.value || (room ? inviteUrl() : '');
    if (!text) { toast('Join the call first to get an invite link.'); return; }
    copyText(text, 'Invite link copied. Send it to your friend.');
  }

  function copyCode() {
    if (!privateCode) return;
    copyText(privateCode, 'Code copied. Send it to your friend.');
  }

  function copyEmptyAction() {
    if (callMode === 'private') copyCode();
    else copyInvite();
  }

  // ---------------------------------------------------------------- events

  els.joinAv.addEventListener('click', function () { join(true); });
  els.joinAudio.addEventListener('click', function () { join(false); });
  if (els.dupeJoin) {
    els.dupeJoin.addEventListener('click', function () {
      dupeDismissed = true;
      refreshDupe();
    });
  }
  els.joinCodeAv.addEventListener('click', function () { joinWithCode(true); });
  els.joinCodeAudio.addEventListener('click', function () { joinWithCode(false); });
  els.joinSettings.addEventListener('click', function () { openSettings(); });
  els.mic.addEventListener('click', toggleMic);
  els.cam.addEventListener('click', toggleCamera);
  els.screen.addEventListener('click', toggleScreenShare);
  els.sound.addEventListener('click', toggleSound);
  els.leave.addEventListener('click', function () { leave(true); });
  els.copy.addEventListener('click', copyInvite);
  els.copyCode.addEventListener('click', copyCode);
  els.copyEmpty.addEventListener('click', copyEmptyAction);
  els.copyEmptyLink.addEventListener('click', copyInvite);
  els.copyTop.addEventListener('click', openInvite);
  els.dlgCopyCode.addEventListener('click', copyCode);
  els.dlgCopyLink.addEventListener('click', copyInvite);

  els.settingsBtn.addEventListener('click', openSettings);
  els.settings.addEventListener('click', function (event) {
    if (event.target === els.settings) els.settings.close();
  });
  els.inviteDialog.addEventListener('click', function (event) {
    if (event.target === els.inviteDialog) els.inviteDialog.close();
  });

  els.joinTabs.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('button[data-tab]') : null;
    if (button) setTab(button.getAttribute('data-tab'));
  });

  els.seg.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('button[data-mode]') : null;
    if (button) setMode(button.getAttribute('data-mode'));
  });

  els.joinName.addEventListener('change', function () {
    myName = safeName(els.joinName.value) || 'Guest';
    els.joinName.value = myName;
    els.nameInput.value = myName;
    try { localStorage.setItem(NAME_KEY, myName); } catch (e) { /* ignore */ }
    updateUI();
  });

  els.codeInput.addEventListener('input', function () { showJoinError(''); });
  els.codeInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      joinWithCode(true);
    }
  });

  /* M mutes the microphone and C turns the camera on or off, like most call
     apps. Never while typing or while a settings window is open. */
  document.addEventListener('keydown', function (event) {
    /* In the page panel, M and C only act while that panel is open, so typing
       in a game never mutes a call by accident. */
    if (EMBED && !window.__nxvOverlayOpen) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    var target = event.target;
    var tag = target && target.tagName ? target.tagName : '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (target && target.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    var key = String(event.key || '').toLowerCase();
    if (key === 'm') { event.preventDefault(); toggleMic(); }
    else if (key === 'c') { event.preventDefault(); toggleCamera(); }
  });

  els.nameInput.addEventListener('change', function () {
    myName = safeName(els.nameInput.value) || 'Guest';
    els.nameInput.value = myName;
    els.joinName.value = myName;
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

  els.nameInput.value = myName;
  els.joinName.value = myName;
  els.selfName.textContent = myName;
  els.remoteVideo.muted = false;
  els.selfVideo.muted = true;
  els.joinAv.disabled = false;
  els.joinAudio.disabled = false;
  els.screen.classList.toggle('hidden', !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia);
  if (badInvite) {
    state.tab = 'code';
    showJoinError('That invite code is not right. Ask your friend to send the link again.');
  }
  renderJoinCard();
  updateUI();
  if (returnCall) {
    setTimeout(function () {
      if (!state.joined && !state.connecting && !document.getElementById('nx-tos-gate')) {
        join(!!savedCall.withVideo);
      }
    }, 600);
  }
  if (privateRoomLink) {
    setTab('code');
    showJoinError('That is a private call. Enter the share code to join.');
  }
  populateDevices();
  prepareIce();
  setInterval(tick, 1000);

  /* Browsers that blocked the first play get another chance as soon as the
     reader touches the page or comes back to the tab. */
  document.addEventListener('pointerdown', function () {
    if (els.remoteVideo.paused && remoteStream.getTracks().length) playRemote(false);
  }, true);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && remoteStream.getTracks().length) playRemote(false);
  });

  if (!window.RTCPeerConnection) {
    showJoinError('This browser cannot make voice calls. Try Chrome, Edge, Firefox or Safari.');
    els.joinAv.disabled = true;
    els.joinAudio.disabled = true;
  }

  /* Lets the site-wide panel point this screen at a shared room without
     rebuilding it. Returns false once a call is running. */
  window.__nxvUseRoom = function (next) {
    if (state.joined || state.connecting) return false;
    var clean = safeRoom(next);
    if (!clean) return false;
    callMode = 'open';
    room = clean;
    invited = true;
    startedHere = false;
    state.tab = 'start';
    renderJoinCard();
    updateUI();
    return true;
  };

  /* Same idea for a private call that is already running elsewhere: show its
     code so the panel can offer the real call instead of making a new one. */
  window.__nxvUseCode = function (next) {
    if (state.joined || state.connecting) return false;
    var clean = normalizeCode(next);
    if (!clean) return false;
    callMode = 'private';
    privateCode = clean;
    room = '';
    invited = true;
    startedHere = false;
    state.tab = 'start';
    renderJoinCard();
    refreshDupe();
    updateUI();
    return true;
  };

  // Small read-only state for tests and for anyone debugging the call.
  window.__nxv = function () {
    return {
      room: room,
      mode: callMode,
      embed: EMBED,
      code: callMode === 'private' ? privateCode : '',
      invited: invited,
      startedHere: startedHere,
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
