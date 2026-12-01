/*
 * Null Grades voice chat
 *
 * The voice room opens in its own browser tab, so the chat (or a game) stays
 * usable while you talk. This file only draws the small launcher panel and
 * opens the room tab; the room itself is a free Guifi Meet (Jitsi) room, so the
 * static GitHub Pages site needs no server of its own.
 */
(function () {
  'use strict';

  var DEFAULT_ROOM = 'NullX-Grades-Voice';
  var ROOM_RE = /^[A-Za-z0-9_-]{3,64}$/;
  var SERVICE = 'https://meet.guifi.net/';
  var SERVICE_NAME = 'Guifi Meet';
  var state = {
    room: DEFAULT_ROOM,
    tab: null,
    modal: null,
    statusTimer: null,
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
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('voice', room);
      return url.toString();
    } catch (e) {
      return window.location.origin + window.location.pathname + '?voice=' + encodeURIComponent(room);
    }
  }

  function directRoomUrl(room, withName) {
    // Every value after # is read as JSON by Jitsi.
    var hash = [
      'config.startAudioOnly=true',
      'config.startWithVideoMuted=true',
      'config.startWithAudioMuted=false',
      'config.disableInitialGUM=true',
      'config.prejoinConfig.enabled=true',
      'config.disableDeepLinking=true'
    ];
    // Invite links leave the name out, so a friend is asked for their own.
    if (withName !== false) {
      hash.push('userInfo.displayName=' + encodeURIComponent(JSON.stringify(currentUser())));
    }
    return SERVICE + encodeURIComponent(room) + '#' + hash.join('&');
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
      '#nx-voice-modal .nx-voice-box { width: min(540px, 94vw); max-width: 540px; max-height: 90vh; }',
      '.nx-voice-body { padding: 18px 20px 20px; flex: 1 1 auto; min-height: 0; overflow-y: auto; }',
      '#chan-voice.voice-open { color: var(--accent); background: rgba(207, 122, 60, .12); }',
      '.nx-voice-lead { margin: 0 0 14px; color: var(--text-muted); font-size: 14px; line-height: 1.5; }',
      '.nx-voice-room-row { display: flex; align-items: center; gap: 10px; padding: 12px 14px; background: var(--bg-dark); border: 1px solid var(--border-soft); border-radius: 8px; }',
      '.nx-voice-room-row span { color: var(--text-muted); font-size: 11px; text-transform: uppercase; letter-spacing: .07em; }',
      '.nx-voice-room-row strong { color: var(--accent); font-size: 15px; word-break: break-all; }',
      '.nx-voice-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 10px; }',
      '.nx-voice-btn { width: auto; background: #2a1f1a; color: #fff; border: 1px solid var(--border-soft); border-radius: 7px; padding: 10px 14px; font-size: 13px; cursor: pointer; }',
      '.nx-voice-btn:hover { border-color: var(--accent); }',
      '.nx-voice-primary { background: var(--accent); color: #1a1110; border-color: var(--accent); font-weight: 700; }',
      '.nx-voice-note { color: var(--text-muted); font-size: 12px; line-height: 1.5; margin: 10px 0 8px; }',
      '.nx-voice-status { min-height: 18px; color: #22c55e; font-size: 12px; line-height: 1.4; }',
      '.nx-voice-status.is-bad { color: #ff6b6b; }',
      '.nx-voice-steps { margin: 12px 0 0; padding: 12px 14px; background: rgba(255,255,255,.03); border: 1px solid var(--border-soft); border-radius: 8px; color: var(--text-muted); font-size: 12px; line-height: 1.55; }',
      '.nx-voice-steps strong { color: var(--accent); }',
      '.nx-voice-link-row { margin: 10px 0 0; font-size: 12px; line-height: 1.5; }',
      '.nx-voice-link-row a { display: inline-block; padding: 2px 0; color: var(--accent); }',
      '@media (max-width: 700px) { #nx-voice-modal .nx-voice-box { max-height: 92vh; } .nx-voice-actions .nx-voice-btn { flex: 1 1 auto; } }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function setStatus(text, bad) {
    if (!state.modal) return;
    var node = state.modal.querySelector('.nx-voice-status');
    if (!node) return;
    node.textContent = text || '';
    node.classList.toggle('is-bad', !!bad);
    clearTimeout(state.statusTimer);
    if (text && !bad) {
      state.statusTimer = setTimeout(function () {
        if (node.textContent === text) node.textContent = '';
      }, 8000);
    }
  }

  function syncRoom() {
    if (!state.modal) return;
    var names = state.modal.querySelectorAll('[data-nx-voice-room]');
    for (var i = 0; i < names.length; i++) names[i].textContent = state.room;
    var link = state.modal.querySelector('[data-nx-voice-open-link]');
    if (link) {
      link.href = directRoomUrl(state.room);
      link.target = 'nx-voice-' + state.room;
    }
  }

  // Must run inside the click that asked for it, or the browser blocks the tab.
  function openRoomTab() {
    var url = directRoomUrl(state.room);
    var tab = null;
    try {
      // A stable target name lets the browser reuse the tab after a reload.
      tab = window.open(url, 'nx-voice-' + state.room);
    } catch (e) {
      tab = null;
    }
    if (!tab || tab.closed) {
      setStatus('Your browser blocked the new tab. Press “Open voice room” to try again.', true);
      return false;
    }
    // Keep the opener link: it is what lets a named tab be reused later.
    state.tab = tab;
    setStatus('Voice room is open in its own tab. Allow the microphone there, then unmute.');
    return true;
  }

  function focusOrOpenRoom() {
    if (state.tab && !state.tab.closed) {
      try {
        state.tab.focus();
        setStatus('Voice room tab is already open.');
        return;
      } catch (e) { /* fall through and open a new one */ }
    }
    openRoomTab();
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

  function copyInvite() {
    var url = directRoomUrl(state.room, false);
    copyText(url, function (ok) {
      if (ok) setStatus('Invite link copied. It opens this voice room in a new tab.');
      else window.prompt('Copy this invite link:', url);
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
    syncRoom();
    replaceUrl(state.room);
    openRoomTab();
  }

  function publicRoom() {
    state.room = DEFAULT_ROOM;
    syncRoom();
    replaceUrl(state.room);
    openRoomTab();
  }

  function close() {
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

  function panelIsOpen() {
    return !!(state.modal && !state.modal.classList.contains('hidden'));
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
      state.room = next;
      state.tab = null;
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
    var focusTarget = state.modal.querySelector('[data-nx-voice-open]');
    if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 0);
  }

  function openFromClick(room) {
    // The tab has to be requested in the same click, before any waiting.
    var next = typeof room === 'string' && room.trim() ? safeRoom(room) : state.room || DEFAULT_ROOM;
    if (next !== state.room) {
      state.room = next;
      state.tab = null;
    }
    open(state.room);
    // A second tab would join the same room and echo, so reuse the open one.
    if (state.tab && !state.tab.closed) {
      try {
        state.tab.focus();
        setStatus('Voice room tab is already open.');
        return;
      } catch (e) { /* the tab is gone; open a fresh one below */ }
    }
    openRoomTab();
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
      '    <p class="nx-voice-lead">Voice opens in its own tab, so you can keep chatting — or playing — while you talk.</p>',
      '    <div class="nx-voice-room-row"><span>Room</span><strong data-nx-voice-room>NullX-Grades-Voice</strong></div>',
      '    <div class="nx-voice-actions">',
      '      <button type="button" class="nx-voice-btn nx-voice-primary" data-nx-voice-open>Open voice room</button>',
      '      <button type="button" class="nx-voice-btn" data-nx-voice-copy>Copy invite link</button>',
      '      <button type="button" class="nx-voice-btn" data-nx-voice-new>New private room</button>',
      '      <button type="button" class="nx-voice-btn" data-nx-voice-public>Public lounge</button>',
      '    </div>',
      '    <p class="nx-voice-status" role="status" aria-live="polite"></p>',
      '    <div class="nx-voice-steps">',
      '      <strong>How to talk:</strong> allow the microphone when the browser asks, type your name, then press <strong>Join meeting</strong>. Still silent? Tap the microphone at the bottom of the room if it is crossed out.',
      '    </div>',
      '    <p class="nx-voice-note">Free voice powered by ' + SERVICE_NAME + '. Voice only — camera and screen sharing are off. The public lounge is open to anyone with the link and the first person can moderate, so press <strong>New private room</strong> for a private talk and don’t share personal information. Keep just one voice tab open — two tabs in the same room echo. If the room is slow, reload its tab or try again later.</p>',
      '    <p class="nx-voice-link-row"><a data-nx-voice-open-link href="#" target="_blank" rel="noopener">Open the room in a new tab</a></p>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(modal);
    state.modal = modal;

    modal.querySelector('[data-nx-voice-close]').addEventListener('click', close);
    modal.querySelector('[data-nx-voice-open]').addEventListener('click', focusOrOpenRoom);
    modal.querySelector('[data-nx-voice-copy]').addEventListener('click', copyInvite);
    modal.querySelector('[data-nx-voice-new]').addEventListener('click', newRoom);
    modal.querySelector('[data-nx-voice-public]').addEventListener('click', publicRoom);
    modal.querySelector('[data-nx-voice-open-link]').addEventListener('click', function (event) {
      // Same named tab as the button, so it cannot create a second voice tab.
      event.preventDefault();
      focusOrOpenRoom();
    });
    modal.addEventListener('click', function (event) {
      if (event.target === modal) close();
    });
    document.addEventListener('keydown', function (event) {
      if (!panelIsOpen()) return;
      if (event.key === 'Escape') {
        // Catch it before the page's own Escape shortcut (Tab Cloak) can fire.
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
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
    }, true);
  }

  window.nxOpenVoice = openFromClick;
  window.nxCloseVoice = close;

  function boot() {
    try {
      var room = new URLSearchParams(window.location.search).get('voice');
      if (!room) return;
      open(room);
      syncRoom();
      setStatus('Press “Open voice room” to join this room in a new tab.');
    } catch (e) { /* ignore malformed URLs */ }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    setTimeout(boot, 0);
  }
})();
