/*
 * Null Grades voice chat
 *
 * A small, account-free voice room that lives inside the chat page. It uses
 * Guifi Meet (a free public Jitsi service) so the static GitHub Pages site does
 * not need a server for signalling. Rooms are ordinary Jitsi rooms: the public
 * lounge is open to anyone in the chat, and "New private room" makes a random
 * room whose invite link can be sent to a friend.
 */
(function () {
  'use strict';

  var DEFAULT_ROOM = 'NullX-Grades-Voice';
  var ROOM_RE = /^[A-Za-z0-9_-]{3,64}$/;
  var SERVICE = 'https://meet.guifi.net/';
  var SERVICE_NAME = 'Guifi Meet';
  var state = {
    room: DEFAULT_ROOM,
    joined: false,
    modal: null,
    frame: null,
    statusTimer: null,
    joinTimer: null,
    lastFocus: null
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function safeRoom(value) {
    var room = String(value == null ? '' : value).trim();
    return ROOM_RE.test(room) ? room : DEFAULT_ROOM;
  }

  function currentUser() {
    try {
      return localStorage.getItem('chatUser') || 'Null X user';
    } catch (e) {
      return 'Null X user';
    }
  }

  function pageUrl(room) {
    var url;
    try {
      url = new URL(window.location.href);
    } catch (e) {
      return window.location.origin + window.location.pathname + '?voice=' + encodeURIComponent(room);
    }
    url.searchParams.set('voice', room);
    return url.toString();
  }

  function directRoomUrl(room) {
    var hash = [
      'config.startAudioOnly=true',
      'config.startWithVideoMuted=true',
      'config.startWithAudioMuted=false',
      'config.disableInitialGUM=true',
      'config.prejoinConfig.enabled=true',
      'config.disableDeepLinking=true'
    ].join('&');
    return SERVICE + encodeURIComponent(room) + '#' + hash;
  }

  function roomUrl(room) {
    return directRoomUrl(room) + '&userInfo.displayName=' + encodeURIComponent(currentUser());
  }

  function replaceUrl(room) {
    try {
      window.history.replaceState(null, '', pageUrl(room));
    } catch (e) { /* file:// or a browser that blocks history updates */ }
  }

  function clearUrlRoom() {
    try {
      var url = new URL(window.location.href);
      url.searchParams.delete('voice');
      window.history.replaceState(null, '', url.toString());
    } catch (e) { /* ignore */ }
  }

  function ensureStyles() {
    if (byId('nx-voice-style')) return;
    var style = document.createElement('style');
    style.id = 'nx-voice-style';
    style.textContent = [
      '#nx-voice-modal { z-index: 260000; }',
      '#nx-voice-modal .nx-voice-box { width: min(980px, 94vw); max-width: 980px; max-height: 92vh; }',
      '.nx-voice-body { padding: 18px 20px 20px; flex: 1 1 auto; min-height: 0; overflow-y: auto; }',
      '#chan-voice.voice-open { color: var(--accent); background: rgba(207, 122, 60, .12); }',
      '.nx-voice-lead { margin: 0 0 14px; color: var(--text-muted); font-size: 14px; line-height: 1.5; }',
      '.nx-voice-room-row { display: flex; align-items: center; gap: 10px; padding: 12px 14px; background: var(--bg-dark); border: 1px solid var(--border-soft); border-radius: 8px; }',
      '.nx-voice-room-row span { color: var(--text-muted); font-size: 11px; text-transform: uppercase; letter-spacing: .07em; }',
      '.nx-voice-room-row strong { color: var(--accent); font-size: 15px; word-break: break-all; }',
      '.nx-voice-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 10px; }',
      '.nx-voice-btn { width: auto; background: #2a1f1a; color: #fff; border: 1px solid var(--border-soft); border-radius: 7px; padding: 9px 13px; font-size: 13px; cursor: pointer; }',
      '.nx-voice-btn:hover { border-color: var(--accent); }',
      '.nx-voice-primary { background: var(--accent); color: #1a1110; border-color: var(--accent); font-weight: 700; }',
      '.nx-voice-note { color: var(--text-muted); font-size: 12px; line-height: 1.5; margin: 8px 0; }',
      '.nx-voice-status, .nx-voice-stage-status { min-height: 17px; color: #22c55e; font-size: 12px; }',
      '.nx-voice-fallback { font-size: 12px; margin: 8px 0 0; }',
      '.nx-voice-fallback a { color: var(--accent); }',
      '.nx-voice-stage-bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 8px; color: var(--text-muted); font-size: 12px; }',
      '.nx-voice-stage-actions { display: flex; align-items: center; gap: 6px; }',
      '.nx-voice-stage-actions button { width: auto; background: #2a1f1a; color: #fff; border: 1px solid var(--border-soft); border-radius: 6px; padding: 5px 9px; font-size: 12px; cursor: pointer; }',
      '.nx-voice-guide { margin: 0 0 8px; color: var(--text-muted); font-size: 12px; line-height: 1.5; }',
      '.nx-voice-fallback-stage { margin: 6px 0 0; }',
      '.nx-voice-frame-wrap iframe { width: 100%; height: min(66vh, 600px); border: 0; border-radius: 10px; background: #000; display: block; }',
      'body.nx-voice-open { overflow: hidden; }',
      '@media (max-width: 700px) { #nx-voice-modal .nx-voice-box { max-height: 94vh; } .nx-voice-frame-wrap iframe { height: 58vh; } .nx-voice-actions .nx-voice-btn { flex: 1 1 auto; } .nx-voice-stage-bar { flex-wrap: wrap; } .nx-voice-stage-actions { width: 100%; justify-content: flex-end; } }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function setStatus(text, bad) {
    var nodes = document.querySelectorAll('.nx-voice-status, .nx-voice-stage-status');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = text || '';
      nodes[i].style.color = bad ? '#ff6b6b' : '#22c55e';
    }
    clearTimeout(state.statusTimer);
    if (text) {
      state.statusTimer = setTimeout(function () {
        for (var j = 0; j < nodes.length; j++) nodes[j].textContent = '';
      }, 6000);
    }
  }

  function copyText(text, done) {
    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      area.remove();
      return ok;
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        done(true);
      }, function () {
        done(fallback());
      });
    } else {
      done(fallback());
    }
  }

  function syncRoom() {
    if (!state.modal) return;
    var names = state.modal.querySelectorAll('[data-nx-voice-room]');
    for (var i = 0; i < names.length; i++) names[i].textContent = state.room;
    var labels = state.modal.querySelectorAll('[data-nx-voice-stage-label]');
    for (var j = 0; j < labels.length; j++) labels[j].textContent = 'Voice room · ' + state.room;
    var newTabs = state.modal.querySelectorAll('[data-nx-voice-newtab]');
    for (var k = 0; k < newTabs.length; k++) newTabs[k].href = directRoomUrl(state.room);
  }

  function leave(silent) {
    if (state.frame) {
      try { state.frame.src = 'about:blank'; } catch (e) { /* ignore */ }
      state.frame.remove();
      state.frame = null;
    }
    state.joined = false;
    if (state.joinTimer) { clearTimeout(state.joinTimer); state.joinTimer = null; }
    if (state.modal) {
      var stage = state.modal.querySelector('[data-nx-voice-stage]');
      var intro = state.modal.querySelector('[data-nx-voice-intro]');
      if (stage) stage.classList.add('hidden');
      if (intro) intro.classList.remove('hidden');
    }
    if (!silent) setStatus('You left the voice room.');
  }

  function join() {
    if (!state.modal || state.joined) return;
    var wrap = state.modal.querySelector('[data-nx-voice-frame-wrap]');
    var stage = state.modal.querySelector('[data-nx-voice-stage]');
    var intro = state.modal.querySelector('[data-nx-voice-intro]');
    if (!wrap || !stage || !intro) return;

    wrap.innerHTML = '';
    var frame = document.createElement('iframe');
    frame.id = 'nx-voice-frame';
    frame.title = 'Null Grades voice room';
    frame.setAttribute('allow', 'microphone; fullscreen; autoplay');
    frame.setAttribute('allowfullscreen', '');
    frame.referrerPolicy = 'no-referrer-when-downgrade';
    frame.addEventListener('load', function () {
      if (state.joinTimer) { clearTimeout(state.joinTimer); state.joinTimer = null; }
      if (state.frame === frame) setStatus('Room loaded. Type your name and press Join meeting inside the room.');
    });
    frame.src = roomUrl(state.room);
    wrap.appendChild(frame);
    state.frame = frame;
    state.joined = true;
    intro.classList.add('hidden');
    stage.classList.remove('hidden');
    setStatus('Opening the voice room…');
    if (state.joinTimer) clearTimeout(state.joinTimer);
    state.joinTimer = setTimeout(function () {
      if (state.frame === frame) setStatus('The room is taking a while. If it does not appear, use the link below.', true);
    }, 12000);
  }

  function copyInvite() {
    var url = directRoomUrl(state.room);
    copyText(url, function (ok) {
      if (ok) {
        setStatus('Invite link copied. It opens the voice room directly.');
      } else {
        window.prompt('Copy this invite link:', url);
      }
    });
  }

  function newRoom() {
    var bytes = new Uint8Array(8);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    var code = Array.prototype.map.call(bytes, function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
    state.room = 'NullX-' + code;
    leave(true);
    syncRoom();
    replaceUrl(state.room);
    setStatus('Private room ready. Copy the invite link and send it to a friend.');
  }

  function publicRoom() {
    state.room = DEFAULT_ROOM;
    leave(true);
    syncRoom();
    replaceUrl(state.room);
    setStatus('Public lounge ready.');
  }

  function close() {
    leave(true);
    if (state.modal) state.modal.classList.add('hidden');
    document.body.classList.remove('nx-voice-open');
    clearUrlRoom();
    var channel = byId('chan-voice');
    if (channel) {
      channel.classList.remove('voice-open');
      channel.setAttribute('aria-expanded', 'false');
    }
    var target = state.lastFocus;
    if (!target || target === document.body || !document.contains(target)) target = channel;
    state.lastFocus = null;
    if (target) setTimeout(function () { target.focus(); }, 0);
  }

  function open(room) {
    var next = null;
    if (typeof room === 'string' && room.trim()) {
      next = safeRoom(room);
    } else {
      try {
        var fromUrl = new URLSearchParams(window.location.search).get('voice');
        if (fromUrl) next = safeRoom(fromUrl);
      } catch (e) { /* ignore malformed URLs */ }
    }
    if (!next) next = state.room || DEFAULT_ROOM;
    state.lastFocus = document.activeElement && document.activeElement !== document.body
      ? document.activeElement
      : byId('chan-voice');
    if (next !== state.room) {
      leave(true);
      state.room = next;
    }
    ensureStyles();
    ensureModal();
    syncRoom();
    replaceUrl(state.room);
    state.modal.classList.remove('hidden');
    document.body.classList.add('nx-voice-open');
    var channel = byId('chan-voice');
    if (channel) {
      channel.classList.add('voice-open');
      channel.setAttribute('aria-expanded', 'true');
    }
    var focusTarget = state.joined
      ? state.modal.querySelector('[data-nx-voice-close]')
      : state.modal.querySelector('[data-nx-voice-join]');
    if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 0);
  }

  function ensureModal() {
    if (state.modal) return;
    var existing = byId('nx-voice-modal');
    if (existing) {
      state.modal = existing;
      return;
    }

    var modal = document.createElement('div');
    modal.id = 'nx-voice-modal';
    modal.className = 'modal-overlay hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'nx-voice-title');
    modal.innerHTML = [
      '<div class="modal-box nx-voice-box">',
      '  <div class="modal-header">',
      '    <h3 id="nx-voice-title">Voice chat</h3>',
      '    <button type="button" class="modal-close" data-nx-voice-close aria-label="Close voice chat">✕</button>',
      '  </div>',
      '  <div class="nx-voice-body">',
      '    <div data-nx-voice-intro>',
      '      <p class="nx-voice-lead">Talk with everyone in the chat, or make a private room and send the invite link to a friend.</p>',
      '      <div class="nx-voice-room-row"><span>Room</span><strong data-nx-voice-room>NullX-Grades-Voice</strong></div>',
      '      <div class="nx-voice-actions">',
      '        <button type="button" class="nx-voice-btn nx-voice-primary" data-nx-voice-join>Open voice room</button>',
      '        <button type="button" class="nx-voice-btn" data-nx-voice-copy>Copy invite link</button>',
      '        <button type="button" class="nx-voice-btn" data-nx-voice-new>New private room</button>',
      '        <button type="button" class="nx-voice-btn" data-nx-voice-public>Public lounge</button>',
      '      </div>',
      '      <p class="nx-voice-note">Free voice powered by ' + SERVICE_NAME + '. The public lounge is open to anyone with the link; press New private room for a private talk. Voice only — camera and screen sharing are off. Your browser will ask for microphone permission. Guifi is a free community service, so it can be busy; if the room won’t load, use the link below or try again later.</p>',
      '      <p class="nx-voice-status" role="status" aria-live="polite"></p>',
      '      <p class="nx-voice-fallback"><a data-nx-voice-newtab target="_blank" rel="noopener">Trouble joining? Open the voice room in a new tab</a></p>',
      '    </div>',
      '    <div class="nx-voice-stage hidden" data-nx-voice-stage>',
      '      <div class="nx-voice-stage-bar">',
      '        <strong data-nx-voice-stage-label>Voice room</strong>',
      '        <span class="nx-voice-stage-actions">',
      '          <span class="nx-voice-stage-status" role="status" aria-live="polite"></span>',
      '          <button type="button" data-nx-voice-copy-stage>Copy invite</button>',
      '          <button type="button" data-nx-voice-leave>Leave</button>',
      '        </span>',
      '      </div>',
      '      <p class="nx-voice-guide" data-nx-voice-guide>Voice only — allow the microphone when your browser asks. Type your name, press Join meeting, then tap the microphone if it is crossed out to unmute. Camera and screen sharing stay off. In the public lounge, anyone with the link can join and the first person can moderate; use a private room for private talks, and don’t share personal information. If the room is slow or won’t load, open it in a new tab below or try again later.</p>',
      '      <div class="nx-voice-frame-wrap" data-nx-voice-frame-wrap></div>',
      '      <p class="nx-voice-fallback nx-voice-fallback-stage"><a data-nx-voice-newtab target="_blank" rel="noopener">Room not loading? Open it in a new tab</a></p>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(modal);
    state.modal = modal;

    modal.querySelector('[data-nx-voice-close]').addEventListener('click', close);
    modal.querySelector('[data-nx-voice-join]').addEventListener('click', join);
    modal.querySelector('[data-nx-voice-copy]').addEventListener('click', copyInvite);
    modal.querySelector('[data-nx-voice-copy-stage]').addEventListener('click', copyInvite);
    modal.querySelector('[data-nx-voice-new]').addEventListener('click', newRoom);
    modal.querySelector('[data-nx-voice-public]').addEventListener('click', publicRoom);
    modal.querySelector('[data-nx-voice-leave]').addEventListener('click', function () { leave(false); });
    modal.addEventListener('click', function (event) {
      if (event.target === modal) close();
    });
    document.addEventListener('keydown', function (event) {
      if (!state.modal || state.modal.classList.contains('hidden')) return;
      if (event.key === 'Escape') { close(); return; }
      if (event.key !== 'Tab') return;
      var nodes = state.modal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      var visible = [];
      for (var i = 0; i < nodes.length; i++) {
        var rect = nodes[i].getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) visible.push(nodes[i]);
      }
      if (!visible.length) return;
      var first = visible[0];
      var last = visible[visible.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first || !state.modal.contains(document.activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !state.modal.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  window.nxOpenVoice = open;
  window.nxCloseVoice = close;

  function boot() {
    try {
      var params = new URLSearchParams(window.location.search);
      var room = params.get('voice');
      if (room) open(room);
    } catch (e) { /* ignore malformed URLs */ }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    setTimeout(boot, 0);
  }
})();
