/*
 * Voice and video call screen, used by /UBG/chat/voice.html.
 *
 * Started on 2026-12-03 from the call server's own copy of this file
 * (https://nx-voice-room.jlsniperelite4.workers.dev/chat/voice.js, v20261202vc3)
 * so the page loads its screen from this site instead of another origin. The
 * call server is still used, but only for the connection messages
 * (wss://nx-voice-room.jlsniperelite4.workers.dev). This copy is now maintained
 * here: it adds private calls, where a share code is turned into the room name
 * so only people who have the code can find the room, plus the invite dialog.
 *
 * The screen markup lives in /UBG/chat/voice.html; this file only runs it. It must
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
  var MAX_PEOPLE = 6;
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
  /* A local test of the in-page panel can point it at a local call server. */
  if (EMBED && isLoopback() && typeof window.NX_SERVER === 'string') server = serverBase(window.NX_SERVER);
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
    peers: {},
    micOn: true,
    camOn: false,
    sharing: false,
    soundOn: true,
    speakerId: '',
    startedAt: 0,
    connectHintTimer: null,
    connectHintShown: false,
    wsRetryTimer: null,
    pingTimer: null,
    heartbeatTimer: null,
    lastMessageAt: 0
  };

  var localStream = new MediaStream();
  var selfTile = null;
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
    planLine: byId('nxv-plan-line'),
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
    people: byId('nxv-people'),
    peopleCount: byId('nxv-people-count'),
    gallery: byId('nxv-gallery'),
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

  /* The sign-in pass saved by nx-auth.js. The call server checks it before
     a call socket opens, so the plan and monthly call time can be checked. */
  function sessionToken() {
    try { return localStorage.getItem('nx_token') || localStorage.getItem('nxChatToken') || ''; } catch (e) { return ''; }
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
    var url = new URL('/UBG/chat/voice.html', window.location.origin);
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
    var token = sessionToken();
    return server + '/room/' + encodeURIComponent(room) + (token ? '?token=' + encodeURIComponent(token) : '');
  }

  var lastPlan = null;

  function formatLeft(seconds) {
    var total = Math.max(0, Math.floor(Number(seconds) || 0));
    var hours = Math.floor(total / 3600);
    var mins = Math.floor((total % 3600) / 60);
    if (hours && mins) return hours + ' h ' + mins + ' min';
    if (hours) return hours + ' h';
    if (mins) return mins + ' min';
    return total > 0 ? total + ' sec' : '0 min';
  }

  function paintPlanLine() {
    if (!els.planLine) return;
    if (lastPlan) {
      els.planLine.textContent = (lastPlan.tierName || 'Null_Basic') + ' · ' + formatLeft(lastPlan.remainingSeconds) + ' of call time left this month';
      els.planLine.classList.remove('hidden');
      return;
    }
    if (!sessionToken()) {
      els.planLine.textContent = 'Sign in to join calls.';
      els.planLine.classList.remove('hidden');
    } else {
      els.planLine.textContent = '';
      els.planLine.classList.add('hidden');
    }
  }

  /* Ask the membership server how much call time this account has left, so
     the join card can show it before the call starts. */
  function refreshPlanLine() {
    if (!els.planLine) return;
    paintPlanLine();
    if (lastPlan) return;
    var token = sessionToken();
    if (!token) return;
    fetch('https://nx-members.jlsniperelite4.workers.dev/me', {
      headers: { 'Authorization': 'Bearer ' + token },
      cache: 'no-store'
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      if (!els.planLine || lastPlan) return;
      if (!data || !data.success) {
        els.planLine.textContent = 'Sign in to join calls.';
        els.planLine.classList.remove('hidden');
        return;
      }
      var usage = data.usage || {};
      lastPlan = {
        tierName: data.tierName,
        remainingSeconds: usage.remainingSeconds,
        limitSeconds: usage.userLimitSeconds
      };
      paintPlanLine();
    }).catch(function () { /* ignore */ });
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

  function hasRemoteMedia() {
    return peerList().some(function (peer) { return peer.remoteStream.getTracks().length > 0; });
  }

  function remoteVideos() {
    var list = [];
    if (!state.joined) return list;
    var peers = peerList();
    if (peers.length >= 2) {
      peers.forEach(function (peer) {
        if (peer.videoEl && peer.videoEl.srcObject) list.push(peer.videoEl);
      });
    } else if (peers.length === 1 && els.remoteVideo && els.remoteVideo.srcObject) {
      list.push(els.remoteVideo);
    }
    return list;
  }

  function showTap() {
    if (tapShown || !hasRemoteMedia()) return;
    tapShown = true;
    if (!tapEl) {
      tapEl = document.createElement('button');
      tapEl.type = 'button';
      tapEl.className = 'nxv-tap';
      tapEl.textContent = 'Tap to see and hear everyone';
      tapEl.addEventListener('click', function () {
        playAllRemotes(true);
      });
      (stageBox() || document.body).appendChild(tapEl);
    }
    tapEl.classList.add('show');
  }

  function hideTap() {
    tapShown = false;
    if (tapEl) tapEl.classList.remove('show');
  }

  function playAllRemotes(fromTap) {
    var videos = remoteVideos();
    if (!videos.length) { hideTap(); return; }
    var jobs = [];
    var need = false;
    videos.forEach(function (video) {
      video.muted = !state.soundOn;
      try {
        var has = !!(video.srcObject && video.srcObject.getTracks().length);
        if (has && video.paused) {
          need = true;
          jobs.push(video.play());
        }
      } catch (e) { /* ignore */ }
    });
    if (!need) { hideTap(); return; }
    Promise.all(jobs).then(hideTap, function () {
      if (fromTap) toast('The browser blocked the sound. Tap the play button again.');
      else showTap();
    });
  }

  function applySoundToVideos() {
    if (els.remoteVideo) els.remoteVideo.muted = !state.soundOn;
    peerList().forEach(function (peer) {
      if (peer.videoEl) peer.videoEl.muted = !state.soundOn;
    });
  }

  var LOST_TOAST = 'Connection lost. Reconnecting…';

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
    closeAllPeers();
    toast(LOST_TOAST);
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

  // ---------------------------------------------------------------- people

  function peerList() {
    return Object.keys(state.peers).map(function (id) { return state.peers[id]; });
  }

  function peerCount() {
    return Object.keys(state.peers).length;
  }

  function countConnected() {
    return peerList().filter(function (peer) { return peer.state === 'connected'; }).length;
  }

  function tuneVideoForPeer(peer) {
    var sender = peer && peer.videoSender;
    if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') return;
    var total = 1 + peerCount();
    var maxBitrate = total <= 2 ? 2500000 : (total <= 4 ? 900000 : 550000);
    var maxFramerate = total <= 2 ? 30 : (total <= 4 ? 24 : 20);
    try {
      var params = sender.getParameters();
      if (!params || !params.encodings || !params.encodings.length) return;
      params.encodings.forEach(function (enc) {
        enc.maxBitrate = maxBitrate;
        enc.maxFramerate = maxFramerate;
      });
      var result = sender.setParameters(params);
      if (result && result.catch) result.catch(noop);
    } catch (e) { /* ignore */ }
  }

  function tuneAllVideos() {
    peerList().forEach(tuneVideoForPeer);
  }

  function updatePhaseFromPeers() {
    if (!state.joined) return;
    var peers = peerList();
    if (!peers.length) {
      state.startedAt = 0;
      setPhase('waiting');
      return;
    }
    tuneAllVideos();
    if (countConnected() > 0) {
      state.startedAt = state.startedAt || Date.now();
      setPhase('connected');
      return;
    }
    state.startedAt = 0;
    var anyReconnecting = peers.some(function (peer) { return peer.state === 'reconnecting'; });
    setPhase(anyReconnecting ? 'reconnecting' : 'connecting');
  }

  function clearConnectHintTimer() {
    clearTimeout(state.connectHintTimer);
    state.connectHintTimer = null;
  }

  function armConnectHint() {
    if (state.connectHintShown || state.connectHintTimer) return;
    state.connectHintTimer = setTimeout(function () {
      state.connectHintTimer = null;
      if (!state.joined || countConnected() > 0 || !peerList().length) return;
      state.connectHintShown = true;
      toast('Still connecting. If the browser asks to find devices on your local network, press Allow. If it still fails, try another Wi-Fi, a mobile hotspot, or turn off a VPN.');
    }, 9000);
  }

  function normalizeMedia(info) {
    var m = info && typeof info === 'object' ? info : {};
    return { mic: m.mic !== false, cam: m.cam !== false, screen: !!m.screen };
  }

  function addPeer(id, info) {
    var known = state.peers[id];
    if (known) {
      if (info) {
        if (info.name) known.name = safeName(info.name) || known.name;
        if (info.media) known.media = normalizeMedia(info.media);
      }
      return known;
    }
    var peer = {
      id: id,
      name: safeName(info && info.name) || '',
      media: normalizeMedia(info && info.media),
      pc: null,
      audioSender: null,
      videoSender: null,
      pendingIce: [],
      makingOffer: false,
      needNegotiate: false,
      offerer: false,
      state: 'connecting',
      retry: 0,
      timer: null,
      watchdog: null,
      remoteStream: new MediaStream(),
      videoEl: null,
      tileEl: null,
      tileParts: null,
      connectedAt: 0
    };
    state.peers[id] = peer;
    return peer;
  }

  function applySink(video) {
    if (!video || typeof video.setSinkId !== 'function') return;
    try {
      var result = video.setSinkId(state.speakerId || '');
      if (result && result.catch) result.catch(noop);
    } catch (e) { /* ignore */ }
  }

  function closePeerConnection(peer) {
    if (!peer) return;
    clearTimeout(peer.timer);
    clearTimeout(peer.watchdog);
    peer.timer = null;
    peer.watchdog = null;
    var pc = peer.pc;
    peer.pc = null;
    peer.audioSender = null;
    peer.videoSender = null;
    peer.pendingIce = [];
    peer.makingOffer = false;
    peer.needNegotiate = false;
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
    if (peer.remoteStream) {
      peer.remoteStream.getTracks().forEach(function (track) {
        try { track.stop(); } catch (e) { /* ignore */ }
      });
    }
    peer.remoteStream = new MediaStream();
    peer.connectedAt = 0;
    if (els.remoteVideo && els.remoteVideo.srcObject && els.remoteVideo.srcObject !== localStream) {
      try { els.remoteVideo.srcObject = null; } catch (e) { /* ignore */ }
    }
    if (peer.videoEl) {
      try { peer.videoEl.srcObject = null; } catch (e) { /* ignore */ }
    }
  }

  function removePeer(id, opts) {
    var peer = state.peers[id];
    if (!peer) return;
    closePeerConnection(peer);
    if (peer.tileEl && peer.tileEl.parentNode) peer.tileEl.parentNode.removeChild(peer.tileEl);
    delete state.peers[id];
    if (!opts || !opts.silent) {
      if (state.joined) notifyCount(1 + peerCount());
      updatePhaseFromPeers();
      updateUI();
    }
  }

  function closeAllPeers() {
    Object.keys(state.peers).forEach(function (id) {
      var peer = state.peers[id];
      closePeerConnection(peer);
      if (peer.tileEl && peer.tileEl.parentNode) peer.tileEl.parentNode.removeChild(peer.tileEl);
    });
    state.peers = {};
    clearConnectHintTimer();
    if (els.remoteVideo) {
      try { els.remoteVideo.srcObject = null; } catch (e) { /* ignore */ }
    }
    hideTap();
    state.startedAt = 0;
  }

  // ---------------------------------------------------------------- signalling

  function sendTo(id, message) {
    if (!id) return;
    message.to = id;
    send(message);
  }

  function sendSdp(peer) {
    if (!peer || !peer.pc || !peer.pc.localDescription) return;
    sendTo(peer.id, {
      t: 'sdp',
      sdp: { type: peer.pc.localDescription.type, sdp: peer.pc.localDescription.sdp }
    });
    tuneVideoForPeer(peer);
  }

  function signalPeer(message) {
    var from = String(message.from || '');
    if (from) return state.peers[from] || null;
    var peers = peerList();
    return peers.length === 1 ? peers[0] : null;
  }

  function handleSignal(message) {
    if (!message || typeof message.t !== 'string') return;
    dbg('message', message.t, 'peers', peerCount());

    if (message.t === 'welcome') {
      state.myId = String(message.self || '');
      state.attempt = 0;
      if (message.plan) {
        lastPlan = message.plan;
        paintPlanLine();
      }
      var list = Array.isArray(message.peers) ? message.peers : [];
      if (!list.length && message.peer) list = [{ id: message.peer, name: message.peerName || '', media: message.media }];
      var seen = {};
      list.forEach(function (item) {
        if (!item) return;
        var id = String(item.id || '');
        if (!id || id === state.myId) return;
        seen[id] = item;
      });
      Object.keys(state.peers).forEach(function (id) {
        if (!seen[id]) removePeer(id, { silent: true });
      });
      Object.keys(seen).forEach(function (id) {
        var before = state.peers[id];
        var peer = addPeer(id, seen[id]);
        if (!before || !peer.pc) startPeer(peer);
      });
      clearLostToast();
      clearConnectHintTimer();
      updatePhaseFromPeers();
      if (peerCount()) armConnectHint();
      notifyCount(1 + peerCount());
      updateUI();
      return;
    }

    if (message.t === 'peer-joined') {
      var joinedId = String(message.id || '');
      if (!joinedId || joinedId === state.myId) return;
      clearLostToast();
      var oldPeer = state.peers[joinedId];
      addPeer(joinedId, { name: message.name || '', media: message.media });
      if (!oldPeer) {
        startPeer(state.peers[joinedId]);
        send({ t: 'name', name: myName });
        sendMedia();
      }
      armConnectHint();
      notifyCount(1 + peerCount());
      updatePhaseFromPeers();
      updateUI();
      return;
    }

    if (message.t === 'peer-left') {
      var leftId = String(message.id || '');
      if (!leftId) return;
      var gone = state.peers[leftId];
      if (!gone) return;
      var goneName = gone.name || 'Someone';
      removePeer(leftId);
      if (state.joined) toast(goneName + ' left the call.' + (peerCount() ? '' : ' The room is still open.'));
      return;
    }

    if (message.t === 'name') {
      var peerN = signalPeer(message);
      var nextName = safeName(message.name);
      if (peerN && nextName) peerN.name = nextName;
      updateUI();
      return;
    }

    if (message.t === 'media') {
      var peerM = signalPeer(message);
      if (peerM) peerM.media = { mic: !!message.mic, cam: !!message.cam, screen: !!message.screen };
      updateUI();
      return;
    }

    if (message.t === 'sdp') {
      var peerS = signalPeer(message);
      if (!peerS) {
        dbg('sdp for unknown peer');
        return;
      }
      onSdp(peerS, message.sdp);
      return;
    }

    if (message.t === 'ice') {
      var peerI = signalPeer(message);
      if (!peerI) return;
      onIce(peerI, message.candidate);
      return;
    }

    if (message.t === 'renegotiate') {
      var peerR = signalPeer(message);
      if (!peerR || !peerR.pc) return;
      if (peerR.offerer) {
        peerR.needNegotiate = true;
        if (peerR.pc.signalingState === 'stable' && !peerR.makingOffer) negotiate(peerR);
      } else {
        sendTo(peerR.id, { t: 'renegotiate' });
      }
      return;
    }

    if (message.t === 'restart') {
      var peerT = signalPeer(message);
      if (peerT && peerT.offerer) restartPeer(peerT);
      return;
    }

    if (message.t === 'bye') {
      var byeId = String(message.from || message.id || '');
      var byePeer = byeId ? state.peers[byeId] : signalPeer(message);
      if (!byePeer) return;
      var byeName = byePeer.name || 'Someone';
      removePeer(byePeer.id);
      if (state.joined) toast(byeName + ' left the call.' + (peerCount() ? '' : ' The room is still open.'));
      return;
    }

    if (message.t === 'denied') {
      var denyReason = String(message.reason || 'server');
      var denyText = (typeof message.message === 'string' && message.message)
        ? message.message
        : 'Calls are not available right now. Please try again in a minute.';
      var denyLink = null;
      if (denyReason === 'login') denyLink = { label: 'Sign in', href: '/UBG/Login/login.html' };
      else if (denyReason === 'user_limit' || denyReason === 'site_limit') denyLink = { label: 'See plans', href: '/UBG/premium/' };
      fatal(denyText, denyLink);
      return;
    }

    if (message.t === 'full') {
      var max = (message && typeof message.max === 'number') ? message.max : MAX_PEOPLE;
      fatal('This call is full. It already has ' + max + ' people. Ask them to start a new call.');
    }
  }

  // ---------------------------------------------------------------- peers

  function restartPeer(peer) {
    if (!peer || state.peers[peer.id] !== peer) return;
    dbg('peer restart', peer.id.slice(0, 8));
    startPeer(peer);
  }

  function requestPeerRestart(peer) {
    if (!peer || state.peers[peer.id] !== peer) return;
    startPeer(peer);
    if (peer.offerer) return;
    var pcNow = peer.pc;
    sendTo(peer.id, { t: 'restart', rebuild: true });
    clearTimeout(peer.timer);
    peer.timer = setTimeout(function () {
      if (peer.pc !== pcNow || state.peers[peer.id] !== peer || peer.state === 'connected') return;
      if (peer.retry < 4) {
        peer.retry += 1;
        requestPeerRestart(peer);
      } else {
        peer.state = 'failed';
        updatePhaseFromPeers();
        updateUI();
      }
    }, 6000);
  }

  function startPeer(peer) {
    dbg('peer start begin', peer && peer.id ? peer.id.slice(0, 8) : '');
    if (!state.joined || !peer || state.peers[peer.id] !== peer) return;
    if (!window.RTCPeerConnection) {
      fatal('This browser cannot make voice calls. Try Chrome, Edge, Firefox or Safari.');
      return;
    }
    closePeerConnection(peer);

    var pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 2 });
    peer.pc = pc;
    peer.pendingIce = [];
    // One side of each pair makes the offers, so two people never talk over
    // each other. Ids never change during a call, so both sides agree.
    peer.offerer = !!state.myId && state.myId > peer.id;
    peer.state = 'connecting';
    peer.makingOffer = false;
    peer.needNegotiate = false;

    pc.onicecandidate = function (event) {
      if (peer.pc !== pc || !event.candidate) return;
      var c = event.candidate;
      sendTo(peer.id, {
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
      if (peer.pc !== pc) return;
      var stream = event.streams && event.streams[0];
      if (stream) {
        stream.getTracks().forEach(function (track) {
          var exists = peer.remoteStream.getTracks().some(function (other) { return other.id === track.id; });
          if (!exists) peer.remoteStream.addTrack(track);
        });
      } else if (event.track) {
        var exists2 = peer.remoteStream.getTracks().some(function (other) { return other.id === event.track.id; });
        if (!exists2) peer.remoteStream.addTrack(event.track);
      }
      if (peer.videoEl && peer.videoEl.srcObject !== peer.remoteStream) peer.videoEl.srcObject = peer.remoteStream;
      var peers = peerList();
      if (peers.length === 1 && peers[0] === peer && els.remoteVideo && els.remoteVideo.srcObject !== peer.remoteStream) {
        els.remoteVideo.srcObject = peer.remoteStream;
      }
      applySoundToVideos();
      playAllRemotes(false);
      updateUI();
    };

    pc.onnegotiationneeded = function () {
      if (peer.pc !== pc || !peer.offerer) return;
      if (pc.signalingState === 'stable' && !peer.makingOffer) negotiate(peer);
      else peer.needNegotiate = true;
    };
    pc.onconnectionstatechange = function () { onPeerState(peer, pc); };
    pc.oniceconnectionstatechange = function () {
      if (pc.connectionState === 'failed') onPeerState(peer, pc);
    };

    try {
      // Attach the real tracks before the first offer or answer. Giving the
      // browser the track itself (not an empty slot filled later) is what
      // makes both directions carry sound and picture.
      var video = state.sharing && screenTrack ? screenTrack : camTrack;
      if (micTrack) peer.audioSender = pc.addTrack(micTrack, localStream);
      else peer.audioSender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      if (video) peer.videoSender = pc.addTrack(video, localStream);
      else peer.videoSender = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
    } catch (e) {
      fatal('The call could not start in this browser. Try Chrome, Edge, Firefox or Safari.');
      return;
    }

    clearTimeout(peer.watchdog);
    peer.watchdog = setTimeout(function () {
      if (state.peers[peer.id] !== peer || peer.pc !== pc) return;
      if (peer.state === 'connected' || peer.state === 'failed') return;
      if (peer.retry >= 4) {
        peer.state = 'failed';
        updatePhaseFromPeers();
        updateUI();
        return;
      }
      peer.retry += 1;
      requestPeerRestart(peer);
    }, 15000);

    sendMedia();
    updatePhaseFromPeers();
    armConnectHint();
    updateUI();
  }

  // When a new microphone or camera is added after the call has started, the
  // two sides need to agree on it again. Only the offerer makes the offer;
  // the other side asks it to.
  function requestRenegotiation() {
    if (!state.joined) return;
    peerList().forEach(function (peer) {
      if (!peer.pc) return;
      if (peer.offerer) {
        if (peer.pc.signalingState === 'stable' && !peer.makingOffer) negotiate(peer);
        else peer.needNegotiate = true;
      } else {
        sendTo(peer.id, { t: 'renegotiate' });
      }
    });
  }

  async function negotiate(peer) {
    var pc = peer && peer.pc;
    if (!pc || !peer.offerer || state.peers[peer.id] !== peer) return;
    if (peer.makingOffer) { peer.needNegotiate = true; return; }
    if (pc.signalingState !== 'stable') { peer.needNegotiate = true; return; }
    peer.makingOffer = true;
    peer.needNegotiate = false;
    try {
      var offer = await pc.createOffer();
      if (peer.pc !== pc) return;
      await pc.setLocalDescription(offer);
      if (peer.pc !== pc) return;
      sendSdp(peer);
      dbg('offer sent', peer.id.slice(0, 8));
    } catch (e) {
      dbg('offer error', e && e.message);
    } finally {
      peer.makingOffer = false;
      if (peer.needNegotiate && peer.pc === pc && pc.signalingState === 'stable') {
        peer.needNegotiate = false;
        negotiate(peer);
      }
    }
  }

  async function onSdp(peer, description) {
    var pc = peer && peer.pc;
    if (!pc || !description) return;
    dbg('sdp in', description.type, 'peer', peer.id.slice(0, 8), 'sig', pc.signalingState);
    try {
      if (description.type === 'offer') {
        if (peer.offerer) {
          dbg('unexpected offer for offerer, ignored');
          return;
        }
        if (pc.signalingState !== 'stable') return;
        await pc.setRemoteDescription({ type: 'offer', sdp: description.sdp });
        if (peer.pc !== pc) return;

        // Some browsers make fresh empty slots for the other person's tracks.
        // Put our own microphone and camera on those slots before answering,
        // so the other person receives us too.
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
        if (peer.pc !== pc) return;

        var answer = await pc.createAnswer();
        if (peer.pc !== pc) return;
        await pc.setLocalDescription(answer);
        if (peer.pc !== pc) return;
        sendSdp(peer);
        dbg('answer sent', peer.id.slice(0, 8));
      } else if (description.type === 'answer') {
        if (pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription({ type: 'answer', sdp: description.sdp });
      } else {
        return;
      }
      await flushIce(peer);
    } catch (e) { dbg('sdp error', description.type, e && e.message); }
  }

  async function onIce(peer, candidate) {
    var pc = peer && peer.pc;
    if (!pc) return;
    if (!pc.remoteDescription) {
      peer.pendingIce.push(candidate);
      return;
    }
    try { await pc.addIceCandidate(candidate || null); } catch (e) { /* ignore a bad candidate */ }
  }

  async function flushIce(peer) {
    var pc = peer && peer.pc;
    if (!pc || !pc.remoteDescription) return;
    var pending = peer.pendingIce.splice(0);
    for (var i = 0; i < pending.length; i++) {
      try { await pc.addIceCandidate(pending[i] || null); } catch (e) { /* ignore */ }
    }
  }

  function onPeerState(peer, pc) {
    if (!peer || peer.pc !== pc || state.peers[peer.id] !== peer) return;
    var status = pc.connectionState;
    if (status === 'connected') {
      peer.retry = 0;
      clearTimeout(peer.timer);
      clearTimeout(peer.watchdog);
      peer.timer = null;
      peer.watchdog = null;
      peer.state = 'connected';
      peer.connectedAt = peer.connectedAt || Date.now();
      clearLostToast();
      clearConnectHintTimer();
      updatePhaseFromPeers();
      publishLive();
      applySoundToVideos();
      playAllRemotes(false);
      updateUI();
      return;
    }
    if (status === 'disconnected') {
      peer.state = 'reconnecting';
      updatePhaseFromPeers();
      updateUI();
      return;
    }
    if (status !== 'failed') return;

    peer.retry += 1;
    peer.state = 'reconnecting';
    updatePhaseFromPeers();
    updateUI();
    clearTimeout(peer.timer);

    if (peer.offerer) {
      if (peer.retry <= 3) {
        peer.timer = setTimeout(function () {
          if (peer.pc === pc && state.peers[peer.id] === peer) requestPeerRestart(peer);
        }, 1200);
      } else {
        peer.state = 'failed';
        updatePhaseFromPeers();
        updateUI();
        toast('Could not connect to ' + (peer.name || 'someone') + '. Try a different Wi-Fi, a mobile hotspot, or turn off a VPN.');
      }
      return;
    }

    if (peer.retry <= 4) {
      peer.timer = setTimeout(function () {
        if (peer.pc === pc && state.peers[peer.id] === peer) requestPeerRestart(peer);
      }, peer.retry === 1 ? 800 : 5000);
    } else {
      peer.state = 'failed';
      updatePhaseFromPeers();
      updateUI();
      toast('Could not connect to ' + (peer.name || 'someone') + '. Try a different Wi-Fi, a mobile hotspot, or turn off a VPN.');
    }
  }

  function replaceAudioTrack(track) {
    var jobs = [];
    peerList().forEach(function (peer) {
      if (!peer.audioSender) return;
      jobs.push(Promise.resolve(peer.audioSender.replaceTrack(track)).catch(noop));
    });
    return Promise.all(jobs);
  }

  function replaceVideoTrack(track) {
    var jobs = [];
    peerList().forEach(function (peer) {
      if (!peer.videoSender) return;
      jobs.push(Promise.resolve(peer.videoSender.replaceTrack(track)).catch(noop));
    });
    return Promise.all(jobs);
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
      if (selfTile) selfTile.video.srcObject = null;
      return;
    }
    els.selfVideo.srcObject = localStream;
    els.selfVideo.muted = true;
    try { els.selfVideo.play().catch(noop); } catch (e) { /* ignore */ }
    if (selfTile && selfTile.video.srcObject !== localStream) {
      selfTile.video.srcObject = localStream;
      selfTile.video.muted = true;
      try { selfTile.video.play().catch(noop); } catch (e) { /* ignore */ }
    }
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
    if (!sessionToken()) {
      showJoinError('Sign in to join calls.', { label: 'Sign in', href: '/UBG/Login/login.html' });
      return;
    }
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
      closeAllPeers();
      state.peers = {};
      state.connectHintShown = false;
      clearConnectHintTimer();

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
    closeAllPeers();
    stopLocal();
    stopHeartbeat();
    clearLive();
    try { sessionStorage.removeItem(RETURN_KEY); } catch (e) { /* ignore */ }
    dupeDismissed = false;
    clearTimeout(state.wsRetryTimer);
    state.wsRetryTimer = null;
    state.myId = '';
    state.startedAt = 0;
    state.attempt = 0;
    state.connectHintShown = false;
    clearConnectHintTimer();
    if (els.people) els.people.textContent = '';
    if (els.gallery) { els.gallery.textContent = ''; els.gallery.classList.add('hidden'); }
    selfTile = null;
    els.remoteName.classList.add('hidden');
    els.remoteMute.classList.add('hidden');
    /* Leaving starts fresh: the next call gets a new code, so an old code
       cannot be used to walk back in. This also gives a guest a normal start
       screen instead of leaving them on the invite. */
    if (EMBED_PUBLIC) {
      /* Back to the public room, ready to join again from the panel. */
      callMode = 'open';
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
    lastPlan = null;
    renderJoinCard();
    refreshPlanLine();
    updateUI();
    if (showMessage !== false) toast('You left the call.');
    state.intentionalClose = false;
    if (EMBED && typeof NXV_EMBED.onLeave === 'function') {
      try { NXV_EMBED.onLeave(); } catch (e) { /* ignore */ }
    }
  }

  function fatal(message, link) {
    state.intentionalClose = true;
    state.joined = false;
    state.connecting = false;
    closeWs();
    closeAllPeers();
    stopLocal();
    stopHeartbeat();
    clearLive();
    try { sessionStorage.removeItem(RETURN_KEY); } catch (e) { /* ignore */ }
    dupeDismissed = false;
    clearTimeout(state.wsRetryTimer);
    state.wsRetryTimer = null;
    state.myId = '';
    state.startedAt = 0;
    state.attempt = 0;
    state.connectHintShown = false;
    clearConnectHintTimer();
    if (els.people) els.people.textContent = '';
    if (els.gallery) { els.gallery.textContent = ''; els.gallery.classList.add('hidden'); }
    selfTile = null;
    els.remoteName.classList.add('hidden');
    els.remoteMute.classList.add('hidden');
    /* Clear the invitation so a full-room error does not leave the visitor
       stuck with only join buttons that retry the same full room. */
    invited = false;
    startedHere = true;
    if (EMBED_PUBLIC) {
      callMode = 'open';
      privateCode = newCode();
      room = safeRoom(NXV_EMBED.room);
    } else {
      if (callMode === 'private') privateCode = newCode();
      room = '';
    }
    els.codeInput.value = '';
    syncUrl(true);
    setPhase('error');
    lastPlan = null;
    renderJoinCard();
    showJoinError(message, link);
    refreshPlanLine();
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
        await replaceAudioTrack(track);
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
        await replaceVideoTrack(track);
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
    await replaceVideoTrack(state.camOn ? camTrack : null);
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
      await replaceVideoTrack(track);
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
    var video = state.camOn && camTrack ? camTrack : null;
    replaceVideoTrack(video);
    sendMedia();
    updateUI();
  }

  function toggleSound() {
    if (!state.joined) return;
    state.soundOn = !state.soundOn;
    applySoundToVideos();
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
      await replaceAudioTrack(track);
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
      await replaceVideoTrack(state.sharing ? screenTrack : (state.camOn ? track : null));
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
    state.speakerId = id || '';
    var list = [];
    if (els.remoteVideo) list.push(els.remoteVideo);
    peerList().forEach(function (peer) { if (peer.videoEl && list.indexOf(peer.videoEl) === -1) list.push(peer.videoEl); });
    for (var i = 0; i < list.length; i++) {
      var video = list[i];
      if (typeof video.setSinkId !== 'function') continue;
      try { await video.setSinkId(id || ''); } catch (e) { /* ignore */ }
    }
  }

  // ---------------------------------------------------------------- ui

  var PHASE_TEXT = {
    idle: 'Not in a call',
    joining: 'Starting…',
    waiting: 'Waiting for people',
    connecting: 'Connecting…',
    connected: 'Connected',
    reconnecting: 'Reconnecting…',
    error: 'Needs attention'
  };

  function setPhase(phase) {
    state.phase = phase;
    updateUI();
  }

  function showJoinError(message, link) {
    if (!els.joinError) return;
    els.joinError.textContent = '';
    els.joinError.classList.toggle('hidden', !message);
    if (!message) return;
    els.joinError.appendChild(document.createTextNode(message));
    if (link && link.href) {
      var anchor = document.createElement('a');
      anchor.href = link.href;
      anchor.textContent = link.label || 'Open';
      anchor.className = 'nxv-error-link';
      els.joinError.appendChild(document.createTextNode(' '));
      els.joinError.appendChild(anchor);
    }
  }

  function makeTile(isSelf) {
    var tile = document.createElement('div');
    tile.className = 'nxv-tile' + (isSelf ? ' is-self' : '');
    var video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    if (isSelf) video.muted = true;

    var off = document.createElement('div');
    off.className = 'nxv-tile-off';
    var avatar = document.createElement('span');
    avatar.className = 'nxv-tile-avatar';
    var offText = document.createElement('span');
    offText.className = 'nxv-tile-off-text';
    off.appendChild(avatar);
    off.appendChild(offText);

    var nameChip = document.createElement('span');
    nameChip.className = 'nxv-tile-name';
    var muteBadge = document.createElement('span');
    muteBadge.className = 'nxv-badge nxv-tile-mute hidden';
    muteBadge.textContent = 'Mic off';
    var statusChip = document.createElement('span');
    statusChip.className = 'nxv-tile-status hidden';

    tile.appendChild(video);
    tile.appendChild(off);
    tile.appendChild(nameChip);
    tile.appendChild(muteBadge);
    tile.appendChild(statusChip);

    return {
      tile: tile,
      video: video,
      off: off,
      avatar: avatar,
      offText: offText,
      nameChip: nameChip,
      muteBadge: muteBadge,
      statusChip: statusChip
    };
  }

  function ensureSelfTile() {
    if (selfTile) return selfTile;
    selfTile = makeTile(true);
    selfTile.video.muted = true;
    if (localStream.getTracks().length) selfTile.video.srcObject = localStream;
    return selfTile;
  }

  function ensurePeerTile(peer) {
    if (peer.tileParts) return peer.tileParts;
    var parts = makeTile(false);
    peer.tileParts = parts;
    peer.tileEl = parts.tile;
    peer.videoEl = parts.video;
    return parts;
  }

  function placeTile(gallery, node, index) {
    var current = gallery.children[index];
    if (current !== node) gallery.insertBefore(node, current || null);
  }

  function renderGroup(peers) {
    var gallery = els.gallery;
    if (!gallery) return;
    gallery.setAttribute('data-count', String(peers.length + 1));
    var self = ensureSelfTile();
    if (localStream.getTracks().length) {
      if (self.video.srcObject !== localStream) self.video.srcObject = localStream;
    } else if (self.video.srcObject) {
      self.video.srcObject = null;
    }
    self.video.muted = true;
    self.video.classList.toggle('mirror', !state.sharing);
    try {
      var selfPlay = self.video.play();
      if (selfPlay && selfPlay.catch) selfPlay.catch(noop);
    } catch (e) { /* ignore */ }
    self.nameChip.textContent = (myName || 'You') + (state.sharing ? ' · sharing screen' : '');
    self.muteBadge.classList.toggle('hidden', state.micOn);
    self.off.classList.toggle('hidden', state.camOn);
    self.avatar.textContent = initialOf(myName || 'You');
    self.offText.textContent = 'Camera off';
    placeTile(gallery, self.tile, 0);

    var index = 1;
    peers.forEach(function (peer) {
      var parts = ensurePeerTile(peer);
      if (parts.video.srcObject !== peer.remoteStream) {
        parts.video.srcObject = peer.remoteStream;
        applySink(parts.video);
      }
      parts.video.muted = !state.soundOn;
      var peerName = peer.name || 'Guest';
      parts.nameChip.textContent = peerName + (peer.media.screen ? ' · screen' : '');
      parts.muteBadge.classList.toggle('hidden', peer.media.mic);
      var camOff = !peer.media.cam && !peer.media.screen;
      parts.off.classList.toggle('hidden', !camOff);
      parts.avatar.textContent = initialOf(peerName);
      parts.offText.textContent = peer.media.screen ? 'Sharing screen' : 'Camera off';
      parts.tile.classList.toggle('is-sharing', !!peer.media.screen);
      var status = '';
      if (peer.state === 'connecting') status = 'Connecting…';
      else if (peer.state === 'reconnecting') status = 'Reconnecting…';
      else if (peer.state === 'failed') status = 'Not connected';
      parts.statusChip.textContent = status;
      parts.statusChip.classList.toggle('hidden', !status);
      placeTile(gallery, parts.tile, index);
      index += 1;
    });
    while (gallery.children.length > index) gallery.removeChild(gallery.lastChild);
  }

  function renderPeople(peers) {
    if (!els.people) return;
    els.people.textContent = '';
    function addRow(name, status, avatarText) {
      var wrap = document.createElement('div');
      wrap.className = 'nxv-person';
      var avatar = document.createElement('span');
      avatar.className = 'nxv-person-avatar';
      avatar.textContent = avatarText;
      var info = document.createElement('div');
      var strong = document.createElement('strong');
      strong.textContent = name;
      var span = document.createElement('span');
      span.textContent = status;
      info.appendChild(strong);
      info.appendChild(span);
      wrap.appendChild(avatar);
      wrap.appendChild(info);
      els.people.appendChild(wrap);
    }
    var meStatus = !state.joined ? 'Not joined' : (peers.length ? 'In the call' : 'Waiting for people');
    if (state.joined && !state.micOn) meStatus += ' · mic off';
    if (state.joined && state.camOn) meStatus += ' · camera on';
    if (state.joined && state.sharing) meStatus += ' · sharing screen';
    addRow(myName || 'You', meStatus, initialOf(myName || 'You'));
    peers.forEach(function (peer) {
      var name = peer.name || 'Guest';
      var status;
      if (peer.state === 'connected') {
        status = 'In the call';
        if (!peer.media.mic) status += ' · mic off';
        if (!peer.media.cam) status += ' · camera off';
        if (peer.media.screen) status += ' · sharing screen';
      } else if (peer.state === 'reconnecting') {
        status = 'Reconnecting…';
      } else if (peer.state === 'failed') {
        status = 'Not connected';
      } else {
        status = 'Connecting…';
      }
      addRow(name, status, initialOf(name));
    });
  }

  function updateUI() {
    var phase = state.phase;
    els.dot.className = 'nxv-dot ' + (phase === 'idle' ? 'idle' : phase);
    els.statusText.textContent = PHASE_TEXT[phase] || 'Not in a call';

    var peers = peerList();
    var hasPeers = peers.length > 0;
    var single = peers.length === 1 ? peers[0] : null;
    var groupMode = peers.length >= 2;
    var isPrivate = callMode === 'private';

    els.join.classList.toggle('hidden', state.joined);
    els.self.classList.toggle('hidden', !state.joined || groupMode);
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
    els.sound.setAttribute('aria-label', state.soundOn ? 'Mute everyone else' : 'Hear everyone');
    els.sound.title = state.soundOn ? 'Mute everyone else' : 'Hear everyone';
    els.soundLabel.textContent = state.soundOn ? 'Sound' : 'Muted';

    var showEmpty = !hasPeers || (single && !single.media.cam && !single.media.screen);
    els.empty.classList.toggle('hidden', !showEmpty);
    els.empty.classList.toggle('waiting', !hasPeers);
    if (els.gallery) els.gallery.classList.toggle('hidden', !groupMode);
    els.remoteName.classList.toggle('hidden', !single);
    els.remoteMute.classList.toggle('hidden', !single || single.media.mic);

    if (single) {
      if (els.remoteVideo.srcObject !== single.remoteStream) els.remoteVideo.srcObject = single.remoteStream;
      var singleName = single.name || 'Guest';
      if (single.media.screen) singleName += ' · screen';
      if (single.state === 'connecting') singleName += ' · connecting…';
      else if (single.state === 'reconnecting') singleName += ' · reconnecting…';
      else if (single.state === 'failed') singleName += ' · not connected';
      els.remoteName.textContent = singleName;
    } else if (els.remoteVideo.srcObject) {
      els.remoteVideo.srcObject = null;
    }

    if (!hasPeers) {
      els.peerAvatar.textContent = '?';
      if (state.joined && phase === 'reconnecting') {
        els.peerTitle.textContent = 'Reconnecting…';
        els.peerCopy.textContent = 'Trying to get back into the call.';
        els.copyEmpty.classList.add('hidden');
        els.copyEmptyLink.classList.add('hidden');
        els.waitWrap.classList.add('hidden');
      } else {
        els.peerTitle.textContent = 'Waiting for people';
        els.peerCopy.textContent = isPrivate
          ? 'Share the code. Up to ' + MAX_PEOPLE + ' people can join.'
          : 'Share the invite link. Up to ' + MAX_PEOPLE + ' people can join.';
        els.copyEmpty.classList.remove('hidden');
        els.copyEmpty.textContent = isPrivate ? 'Copy code' : 'Copy invite link';
        els.copyEmptyLink.classList.toggle('hidden', !isPrivate);
        els.waitWrap.classList.toggle('hidden', !isPrivate);
        els.waitCode.textContent = privateCode || '—';
      }
    } else if (single) {
      var friendName = single.name || 'Guest';
      els.peerAvatar.textContent = initialOf(friendName);
      els.peerTitle.textContent = friendName;
      var singleCopy = single.media.screen ? 'Sharing their screen.' : 'Camera is off.';
      if (single.state === 'connecting') singleCopy = 'Connecting…';
      else if (single.state === 'reconnecting') singleCopy = 'Reconnecting…';
      else if (single.state === 'failed') singleCopy = 'Not connected. Trying again…';
      els.peerCopy.textContent = singleCopy;
      els.copyEmpty.classList.add('hidden');
      els.copyEmptyLink.classList.add('hidden');
      els.waitWrap.classList.add('hidden');
    } else {
      els.peerAvatar.textContent = '?';
      els.peerTitle.textContent = '';
      els.peerCopy.textContent = '';
      els.copyEmpty.classList.add('hidden');
      els.copyEmptyLink.classList.add('hidden');
      els.waitWrap.classList.add('hidden');
    }

    if (groupMode) {
      renderGroup(peers);
    } else {
      if (els.gallery) els.gallery.classList.add('hidden');
      peers.forEach(function (peer) {
        if (peer.videoEl && peer.videoEl.srcObject) peer.videoEl.srcObject = null;
      });
    }

    els.selfOff.classList.toggle('hidden', state.camOn);
    els.selfMute.classList.toggle('hidden', state.micOn);
    els.selfName.textContent = myName || 'You';

    renderPeople(peers);

    if (state.joined && hasPeers) {
      els.inviteLead.textContent = isPrivate
        ? 'Share the code to add more people. Up to ' + MAX_PEOPLE + ' people can join.'
        : 'Share the link to add more people. Up to ' + MAX_PEOPLE + ' people can join.';
    } else if (state.joined) {
      els.inviteLead.textContent = isPrivate
        ? 'Only people with this code can join. The link includes it, so share it privately. Up to ' + MAX_PEOPLE + ' people can join.'
        : 'Anyone with this link can join. Up to ' + MAX_PEOPLE + ' people can join.';
    } else {
      els.inviteLead.textContent = 'Join the call to get a code and a link to share.';
    }

    if (els.peopleCount) {
      els.peopleCount.textContent = state.joined ? String(1 + peers.length) : '';
    }

    if (phase === 'connected' && state.startedAt) {
      els.timer.textContent = formatDuration(Date.now() - state.startedAt);
      els.timer.classList.remove('hidden');
    } else {
      els.timer.classList.add('hidden');
    }

    applySoundToVideos();
    if (hasPeers) playAllRemotes(false);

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
      ? 'The invite link includes your code, so only send it to people you want in the call. Up to ' + MAX_PEOPLE + ' people can join. The call goes straight between the browsers, and nothing is recorded.'
      : 'Anyone with this link can join. Up to ' + MAX_PEOPLE + ' people can join. The call goes straight between the browsers, and nothing is recorded.';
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
      ? (isPrivate
        ? 'Only people with this code can join. Press join and let your browser use your microphone. Up to ' + MAX_PEOPLE + ' people can join.'
        : 'This is an open call. Press join and let your browser use your microphone. Up to ' + MAX_PEOPLE + ' people can join.')
      : (tab === 'code'
        ? 'Type the code someone sent you.'
        : (EMBED_PUBLIC
          ? 'Press join, then close this window whenever you like. The call keeps going while you play. Up to ' + MAX_PEOPLE + ' people can join. Nothing is recorded.'
          : (isPrivate
            ? 'Start a call, then share the code with the people you want in it. Up to ' + MAX_PEOPLE + ' people can join. Nothing is recorded or saved.'
            : 'Start a call, then share the invite link with the people you want in it. Up to ' + MAX_PEOPLE + ' people can join. Nothing is recorded or saved.')));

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
    els.segNote.textContent = isPrivate
      ? 'Only people with your code can join. Up to ' + MAX_PEOPLE + ' people can join.'
      : 'Anyone with the link can join. Up to ' + MAX_PEOPLE + ' people can join.';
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
    copyText(text, 'Invite link copied. Send it to the people you want in the call.');
  }

  function copyCode() {
    if (!privateCode) return;
    copyText(privateCode, 'Code copied. Send it to the people you want in the call.');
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
    showJoinError('That invite code is not right. Ask the person who sent it to send the link again.');
  }
  renderJoinCard();
  updateUI();
  refreshPlanLine();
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
    var vids = remoteVideos();
    var paused = vids.some(function (video) { return video.paused; });
    if (paused && hasRemoteMedia()) playAllRemotes(false);
  }, true);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && hasRemoteMedia()) playAllRemotes(false);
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
    var peers = peerList();
    var primary = peers.length ? peers[0] : null;
    var primaryPc = primary ? primary.pc : null;
    var remoteTracks = [];
    peers.forEach(function (peer) {
      peer.remoteStream.getTracks().forEach(function (track) {
        remoteTracks.push({ kind: track.kind, muted: track.muted, readyState: track.readyState });
      });
    });
    var singleMode = peers.length <= 1;
    var primaryVideo = primary ? (singleMode ? els.remoteVideo : (primary.videoEl || els.remoteVideo)) : els.remoteVideo;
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
      pc: primaryPc ? primaryPc.connectionState : 'none',
      offerer: primary ? !!primary.offerer : false,
      signaling: primaryPc ? primaryPc.signalingState : 'none',
      ice: primaryPc ? primaryPc.iceConnectionState : 'none',
      myId: state.myId,
      peerId: primary ? primary.id : '',
      peerName: primary ? primary.name : '',
      peopleCount: state.joined ? 1 + peers.length : 0,
      peerCount: peers.length,
      connectedCount: countConnected(),
      peers: peers.map(function (peer) {
        var pc = peer.pc;
        var v = singleMode ? els.remoteVideo : peer.videoEl;
        return {
          id: peer.id,
          name: peer.name,
          state: peer.state,
          pc: pc ? pc.connectionState : 'none',
          ice: pc ? pc.iceConnectionState : 'none',
          signaling: pc ? pc.signalingState : 'none',
          offerer: !!peer.offerer,
          media: { mic: peer.media.mic, cam: peer.media.cam, screen: peer.media.screen },
          remoteTracks: peer.remoteStream.getTracks().map(function (track) {
            return { kind: track.kind, muted: track.muted, readyState: track.readyState };
          }),
          remoteVideo: v ? { width: v.videoWidth, height: v.videoHeight, readyState: v.readyState } : { width: 0, height: 0, readyState: 0 }
        };
      }),
      mic: state.micOn,
      cam: state.camOn,
      sharing: state.sharing,
      sound: state.soundOn,
      peerMedia: primary
        ? { mic: primary.media.mic, cam: primary.media.cam, screen: primary.media.screen }
        : { mic: true, cam: true, screen: false },
      remoteTracks: remoteTracks,
      localTracks: localStream.getTracks().map(function (track) {
        return { kind: track.kind, enabled: track.enabled, readyState: track.readyState };
      }),
      remoteVideo: {
        width: primaryVideo ? primaryVideo.videoWidth : 0,
        height: primaryVideo ? primaryVideo.videoHeight : 0,
        readyState: primaryVideo ? primaryVideo.readyState : 0
      }
    };
  };

  window.__nxvSdp = function () {
    function info(peer) {
      var pc = peer && peer.pc;
      if (!pc) return null;
      return {
        local: pc.localDescription ? pc.localDescription.sdp : '',
        remote: pc.remoteDescription ? pc.remoteDescription.sdp : '',
        transceivers: pc.getTransceivers().map(function (t) {
          return {
            mid: t.mid,
            direction: t.direction,
            current: t.currentDirection,
            sender: t.sender && t.sender.track ? t.sender.track.kind : '',
            receiver: t.receiver && t.receiver.track ? t.receiver.track.kind : ''
          };
        })
      };
    }
    var peers = peerList();
    if (!peers.length) return null;
    var base = info(peers[0]) || { local: '', remote: '', transceivers: [] };
    base.peers = peers.map(function (peer) {
      var one = info(peer);
      if (!one) return { id: peer.id, local: '', remote: '', transceivers: [] };
      one.id = peer.id;
      return one;
    });
    return base;
  };

  window.__nxvStats = async function () {
    var peers = peerList();
    if (!peers.length) return null;
    var summary = {
      audioBytes: 0,
      audioPackets: 0,
      videoBytes: 0,
      videoPackets: 0,
      remoteAudio: 0,
      remoteVideo: 0,
      peerCount: peers.length,
      peers: {}
    };
    for (var i = 0; i < peers.length; i++) {
      var peer = peers[i];
      var one = {
        audioBytes: 0,
        audioPackets: 0,
        videoBytes: 0,
        videoPackets: 0,
        remoteAudio: peer.remoteStream.getAudioTracks().length,
        remoteVideo: peer.remoteStream.getVideoTracks().length
      };
      if (peer.pc) {
        try {
          var report = await peer.pc.getStats();
          report.forEach(function (stats) {
            if (stats.type !== 'inbound-rtp') return;
            var kind = stats.kind || stats.mediaType;
            if (kind === 'audio') {
              one.audioBytes += stats.bytesReceived || 0;
              one.audioPackets += stats.packetsReceived || 0;
            } else if (kind === 'video') {
              one.videoBytes += stats.bytesReceived || 0;
              one.videoPackets += stats.packetsReceived || 0;
            }
          });
        } catch (e) { /* ignore */ }
      }
      summary.audioBytes += one.audioBytes;
      summary.audioPackets += one.audioPackets;
      summary.videoBytes += one.videoBytes;
      summary.videoPackets += one.videoPackets;
      summary.remoteAudio += one.remoteAudio;
      summary.remoteVideo += one.remoteVideo;
      summary.peers[peer.id] = one;
    }
    return summary;
  };

})();
