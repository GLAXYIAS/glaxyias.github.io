/*
 * NULL Grades voice chat.
 *
 * Kept deliberately small: clicking # voice opens the free Guifi Meet room in
 * a separate tab and shows one invite link to send to a friend. The room stays
 * open while the visitor keeps chatting (or playing) on this page.
 */
(function () {
  'use strict';

  var STORE_KEY = 'nxVoiceRoom';
  var ROOM_RE = /^[A-Za-z0-9_-]{3,64}$/;
  var SERVICE = 'https://meet.guifi.net/';
  var state = {
    room: '',
    tab: null,
    modal: null,
    lastFocus: null,
    fromInvite: false
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function randomRoom() {
    var bytes = new Uint8Array(6);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    var code = Array.prototype.map.call(bytes, function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
    return 'NullX-' + code;
  }

  function storedRoom() {
    try {
      var saved = localStorage.getItem(STORE_KEY);
      if (saved && ROOM_RE.test(saved)) return saved;
    } catch (e) { /* private mode */ }
    var room = randomRoom();
    try { localStorage.setItem(STORE_KEY, room); } catch (e) { /* ignore */ }
    return room;
  }

  function safeRoom(value) {
    var room = String(value == null ? '' : value).trim();
    return ROOM_RE.test(room) ? room : '';
  }

  function currentUser() {
    try {
      return localStorage.getItem('chatUser') || 'Null X user';
    } catch (e) {
      return 'Null X user';
    }
  }

  function inviteUrl(room) {
    // Every value after the # is read as JSON by Jitsi. No name is sent, so a
    // friend is asked for their own name instead of appearing as the inviter.
    var hash = [
      'config.startAudioOnly=true',
      'config.startWithVideoMuted=true',
      'config.startWithAudioMuted=false',
      'config.disableInitialGUM=true',
      'config.prejoinConfig.enabled=true',
      'config.disableDeepLinking=true'
    ];
    return SERVICE + encodeURIComponent(room) + '#' + hash.join('&');
  }

  function roomTabUrl(room) {
    var hash = [
      'config.startAudioOnly=true',
      'config.startWithVideoMuted=true',
      'config.startWithAudioMuted=false',
      'config.disableInitialGUM=true',
      'config.prejoinConfig.enabled=true',
      'config.disableDeepLinking=true',
      'userInfo.displayName=' + encodeURIComponent(JSON.stringify(currentUser()))
    ];
    return SERVICE + encodeURIComponent(room) + '#' + hash.join('&');
  }

  function pageUrlWithRoom(room) {
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('voice', room);
      return url.toString();
    } catch (e) {
      return window.location.origin + window.location.pathname + '?voice=' + encodeURIComponent(room);
    }
  }

  function replaceUrl(room) {
    try {
      window.history.replaceState(null, '', pageUrlWithRoom(room));
    } catch (e) { /* ignore */ }
  }

  function clearUrlRoom() {
    try {
      var url = new URL(window.location.href);
      if (!url.searchParams.has('voice')) return;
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
      '#nx-voice-modal .nx-voice-box { width: min(430px, 94vw); max-width: 430px; }',
      '.nx-voice-body { padding: 16px 20px 18px; }',
      '.nx-voice-lead { margin: 0 0 12px; color: var(--text); font-size: 14px; line-height: 1.45; }',
      '.nx-voice-state { display: flex; align-items: center; gap: 8px; min-height: 22px; margin-bottom: 12px; color: var(--text-muted); font-size: 12px; line-height: 1.4; }',
      '.nx-voice-state .dot { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; flex: 0 0 auto; }',
      '.nx-voice-state.blocked .dot { background: #ff6b6b; }',
      '.nx-voice-actions { display: flex; flex-direction: column; gap: 8px; }',
      '.nx-voice-btn { width: 100%; background: #2a1f1a; color: #fff; border: 1px solid var(--border-soft); border-radius: 8px; padding: 11px 14px; font-size: 14px; cursor: pointer; }',
      '.nx-voice-btn:hover { border-color: var(--accent); }',
      '.nx-voice-btn.primary { background: var(--accent); color: #1a1110; border-color: var(--accent); font-weight: 700; }',
      '.nx-voice-steps { margin: 12px 0 0; color: var(--text-muted); font-size: 12px; line-height: 1.5; }',
      '.nx-voice-fine { margin: 10px 0 0; color: var(--text-muted); font-size: 11px; line-height: 1.5; opacity: .85; }',
      '@media (max-width: 700px) { .nx-voice-body { padding: 14px 16px 16px; } }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function setStateText(text, blocked) {
    if (!state.modal) return;
    var row = state.modal.querySelector('.nx-voice-state');
    var label = state.modal.querySelector('.nx-voice-state-text');
    if (!row || !label) return;
    label.textContent = text;
    row.classList.toggle('blocked', !!blocked);
  }

  function setPrimary(text) {
    if (!state.modal) return;
    var button = state.modal.querySelector('[data-nx-voice-primary]');
    if (button) button.textContent = text;
  }

  function tabOpen() {
    return !!(state.tab && !state.tab.closed);
  }

  function paint() {
    if (!state.modal) return;
    var open = tabOpen();
    var second = state.modal.querySelector('[data-nx-voice-tab]');
    if (second) second.style.display = open ? '' : 'none';
    if (open) {
      setStateText('Voice is open in its own tab.', false);
      setPrimary('Copy link for a friend');
    } else {
      setStateText(state.fromInvite
        ? 'Press “Join voice room” to start. Your friend is already in the room.'
        : 'Press “Open voice room” to start.', false);
      setPrimary(state.fromInvite ? 'Join voice room' : 'Open voice room');
    }
  }

  // Must be called inside the click, or the browser treats it as a popup.
  function openTab() {
    var tab = null;
    try {
      tab = window.open(roomTabUrl(state.room), 'nx-voice-' + state.room);
    } catch (e) {
      tab = null;
    }
    if (!tab || tab.closed) {
      setStateText('Your browser blocked the new tab. Press the button again.', true);
      return false;
    }
    state.tab = tab;
    paint();
    return true;
  }

  function focusOrOpenTab() {
    if (tabOpen()) {
      try {
        state.tab.focus();
        setStateText('Voice is open in its own tab.', false);
        return;
      } catch (e) { /* tab is gone */ }
    }
    openTab();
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
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallback()); });
    } else {
      done(fallback());
    }
  }

  function copyInvite() {
    var url = inviteUrl(state.room);
    copyText(url, function (ok) {
      if (ok) {
        setStateText('Link copied. Send it to your friend — it opens this room.', false);
        setPrimary('Link copied ✓');
        setTimeout(function () { paint(); }, 3000);
      } else {
        window.prompt('Copy this link and send it to your friend:', url);
      }
    });
  }

  function primaryAction() {
    if (tabOpen()) copyInvite();
    else focusOrOpenTab();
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

  function open(room, fromInvite) {
    var next = safeRoom(room) || storedRoom();
    if (next !== state.room) {
      state.room = next;
      state.tab = null;
    }
    state.fromInvite = !!fromInvite;
    ensureStyles();
    ensureModal();
    state.lastFocus = document.activeElement && document.activeElement !== document.body
      ? document.activeElement
      : byId('chan-voice');
    state.modal.classList.remove('hidden');
    document.body.classList.add('nx-voice-open');
    replaceUrl(state.room);
    var channel = byId('chan-voice');
    if (channel) {
      channel.classList.add('voice-open');
      channel.setAttribute('aria-expanded', 'true');
    }
    paint();
    var first = state.modal.querySelector('[data-nx-voice-primary]');
    if (first) setTimeout(function () { first.focus(); }, 0);
  }

  function openFromClick(room) {
    var next = safeRoom(room) || state.room || storedRoom();
    state.room = next;
    open(next, false);
    // The panel asked for the tab in this same click; if it is already open,
    // just bring it forward instead of stacking a second copy (which echoes).
    if (tabOpen()) {
      try { state.tab.focus(); } catch (e) { /* ignore */ }
      paint();
    } else {
      openTab();
    }
  }

  function ensureModal() {
    if (state.modal) return;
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
      '    <p class="nx-voice-lead">Talk in a separate tab and keep chatting here.</p>',
      '    <div class="nx-voice-state"><span class="dot" aria-hidden="true"></span><span class="nx-voice-state-text">Starting…</span></div>',
      '    <div class="nx-voice-actions">',
      '      <button type="button" class="nx-voice-btn primary" data-nx-voice-primary>Open voice room</button>',
      '      <button type="button" class="nx-voice-btn" data-nx-voice-tab>Open voice tab</button>',
      '    </div>',
      '    <p class="nx-voice-steps">In that tab: allow the microphone, type your name, then press <strong>Join meeting</strong>.</p>',
      '    <p class="nx-voice-fine">Free voice by Guifi Meet. Voice only. Keep just one voice tab open — two tabs in the same room will echo.</p>',
      '  </div>',
      '</div>'
    ].join('\n');
    document.body.appendChild(modal);
    state.modal = modal;

    modal.querySelector('[data-nx-voice-close]').addEventListener('click', close);
    modal.querySelector('[data-nx-voice-primary]').addEventListener('click', primaryAction);
    modal.querySelector('[data-nx-voice-tab]').addEventListener('click', focusOrOpenTab);
    modal.addEventListener('click', function (event) {
      if (event.target === modal) close();
    });
    document.addEventListener('keydown', function (event) {
      if (!state.modal || state.modal.classList.contains('hidden')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      var nodes = state.modal.querySelectorAll('button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])');
      var visible = [];
      for (var i = 0; i < nodes.length; i++) {
        var rect = nodes[i].getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) visible.push(nodes[i]);
      }
      if (!visible.length) return;
      var first = visible[0];
      var last = visible[visible.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first) { event.preventDefault(); last.focus(); }
      } else if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }, true);
  }

  window.nxOpenVoice = openFromClick;
  window.nxCloseVoice = close;

  // The game board ships with the game relay, so the chat page only has to
  // load this one small file. The version in the URL lets a new board reach
  // people without touching the page again.
  function loadGames() {
    if (byId('nx-games-script')) return;
    var script = document.createElement('script');
    script.id = 'nx-games-script';
    script.async = true;
    script.src = window.NX_GAMES_URL || 'https://nx-game-room.jlsniperelite4.workers.dev/nx-games.js?v=20261201games1';
    script.onerror = function () { /* voice still works without games */ };
    (document.head || document.documentElement).appendChild(script);
  }

  function boot() {
    loadGames();
    var invite = '';
    try {
      invite = new URLSearchParams(window.location.search).get('voice') || '';
    } catch (e) { /* ignore */ }
    if (invite) {
      open(invite, true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    setTimeout(boot, 0);
  }
})();
