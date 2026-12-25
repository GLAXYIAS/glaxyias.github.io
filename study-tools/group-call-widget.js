/*
 * NULL Grades site-wide voice chat.
 *
 * Every page already loads this file from /study-tools/site-helper.js. It puts a small Voice
 * button in the corner and opens the call in a panel on the page the reader is
 * already on:
 *
 *   - Nothing happens in a new tab and nothing is put in a frame. Opening a
 *     frame can be blocked and can lose the microphone permission, so the call
 *     screen is made part of this page instead.
 *   - Closing the panel does not end the call. The microphone and the
 *     connection stay in this page, so a game can be played while talking.
 *     The Leave button ends the call.
 *   - The number on the button is how many people are in the public voice room.
 *     The little call server answers that one small count request. No call is
 *     joined until the join button in the panel is pressed.
 *
 * /study-groups/group-call.html is still the full call page, and it is still what an invite
 * link opens. The panel uses the very same screen markup and script.
 */
(function () {
  'use strict';

  var VERSION = '20261217vc14';
  if (window.NXCall && window.NXCall.version === VERSION) return;

  var VOICE_PAGE = '/study-groups/group-call.html';
  var VOICE_SCRIPT = '/study-groups/group-call-app.js';
  var VOICE_STYLE = '/study-groups/group-call-embed.css';
  var PUBLIC_ROOM = 'nxvoice-public';
  var SERVER = 'https://nx-voice-room.jlsniperelite4.workers.dev';
  var LIVE_KEY = 'nxCallLive';
  var LIVE_FRESH_MS = 8000;
  var COUNT_KEY = 'nxCallPublicCount';
  var COUNT_FRESH_MS = 25000;
  var COUNT_POLL_MS = 45000;
  var ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;

  var ui = {
    overlay: null,
    body: null,
    sub: null,
    room: '',
    code: '',
    appReady: false,
    loading: false,
    failed: false,
    count: 0,
    countAt: 0,
    counting: false,
    countRetry: false,
    keysBlocked: false
  };

  function safeRoom(value) {
    var room = String(value == null ? '' : value).trim().toLowerCase();
    return ROOM_RE.test(room) ? room : '';
  }

  function pathOf() {
    return String(location.pathname || '');
  }

  function isVoicePage() {
    return /\/study-groups\/group-call\.html$/.test(pathOf());
  }

  function isChatPage() {
    return /^\/(?:UBG\/)?(?:study-groups|chat)\//.test(pathOf());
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

  function liveHere() {
    try {
      if (window.__nxv) {
        var state = window.__nxv();
        if (state && state.joined) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function liveInPublic() {
    try {
      if (window.__nxv) {
        var state = window.__nxv();
        if (state && state.joined && state.room === PUBLIC_ROOM) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  // ---------------------------------------------------------------- the styles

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
      '.nx-call-badge{position:absolute;top:-7px;right:-7px;min-width:20px;height:20px;padding:0 5px;border-radius:11px;border:2px solid #1b1024;background:linear-gradient(180deg,#c58cff,#8b5cf6);color:#160b22;font:800 11px/16px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center;box-sizing:content-box;display:none;pointer-events:none}',
      '.nx-call-badge.on{display:block}',
      '.nx-call-badge.nx-call-badge-inline{position:static;display:none;min-width:18px;height:18px;margin-left:7px;padding:0 5px;border:0;border-radius:9px;font-size:10.5px;line-height:18px;vertical-align:middle}',
      '.nx-call-badge.nx-call-badge-inline.on{display:inline-block}',
      '#nx-call-overlay{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(6,4,10,.72);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);opacity:1;visibility:visible;transition:opacity .18s ease,visibility .18s ease}',
      '#nx-call-overlay.is-closed{opacity:0;visibility:hidden;pointer-events:none}',
      '.nx-call-panel{position:relative;width:min(1000px,100%);height:min(760px,calc(100dvh - 24px));max-height:calc(100dvh - 24px);min-height:0;display:flex;flex-direction:column;border:1px solid #352544;border-radius:18px;overflow:hidden;background:#140d1b;box-shadow:0 30px 80px rgba(0,0,0,.65)}',
      '.nx-call-bar{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 14px;background:#1b1224;border-bottom:1px solid #2a1d36;color:#f6f0fb;font:700 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
      '.nx-call-bar .nx-call-title{white-space:nowrap}',
      '.nx-call-bar .nx-call-sub{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#a99ab7;font-weight:500;font-size:12px}',
      '.nx-call-close{margin-left:auto;flex:0 0 auto;min-height:32px;padding:0 13px;border-radius:9px;border:1px solid #4b3563;background:#2a1d36;color:#f6f0fb;font:700 12px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer}',
      '.nx-call-close:hover{border-color:#a26ad0;background:#362347}',
      '#nx-call-body{position:relative;flex:1 1 auto;min-height:0;overflow:hidden;background:#140d1b}',
      '#nx-call-body .nxv-app{height:100%}',
      '.nx-call-loading{position:absolute;inset:0;display:grid;place-items:center;padding:24px;background:#140d1b;color:#e9dcf5;font:14px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center}',
      '.nx-call-loading p{margin:0 0 14px}',
      '.nx-call-loading strong{color:#fff}',
      '.nx-call-loading a{color:#c69ae8}',
      '.nx-call-btn{min-height:40px;padding:0 18px;border-radius:10px;border:0;background:linear-gradient(180deg,#c58cff,#7c3aed);color:#180c22;font:800 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer}',
      '@media(max-width:600px){#nx-call-launcher{right:12px;bottom:12px;min-height:44px;padding:0 14px 0 12px;font-size:12px}#nx-call-overlay{padding:0}.nx-call-panel{width:100%;height:100%;max-height:100%;border-radius:0;border:0}}',
      '@media(max-width:380px){#nx-call-launcher .nx-call-label{display:none}#nx-call-launcher{padding:0 13px}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------------------------------------------------------------- the button

  function addPill() {
    if (document.getElementById('nx-call-launcher')) return;
    addStyles();
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'nx-call-launcher';
    button.setAttribute('aria-label', 'Open the voice chat');
    button.innerHTML = [
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
      '  <rect x="9" y="2.5" width="6" height="11" rx="3"></rect>',
      '  <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"></path>',
      '</svg>',
      '<span class="nx-call-label">Voice</span>',
      '<span class="nx-call-dot" aria-hidden="true"></span>',
      '<span class="nx-call-badge" id="nx-call-badge" aria-hidden="true"></span>'
    ].join('');
    button.addEventListener('click', function () {
      if (gateOpen()) return;
      /* If a call is already running, open that same call so the panel can
         show it instead of making a fresh one. A private call is recognised
         by its code, not its scrambled room name. */
      var live = readLive();
      openPanel(live ? live.room : '', live ? live.code : '');
    });
    document.body.appendChild(button);
    refreshPill();
  }

  function addChatBadge() {
    addStyles();
    var channel = document.getElementById('chan-voice');
    if (!channel) return;
    var badge = channel.querySelector('.nx-call-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'nx-call-badge nx-call-badge-inline';
      badge.setAttribute('aria-hidden', 'true');
      channel.appendChild(badge);
    }
    paintBadge();
  }

  function paintBadge() {
    var n = ui.count;
    var text = n > 0 ? String(n) : '';
    var pillBadge = document.getElementById('nx-call-badge');
    if (pillBadge) {
      if (pillBadge.textContent !== text) pillBadge.textContent = text;
      pillBadge.classList.toggle('on', n > 0);
    }
    var badges = document.querySelectorAll('#chan-voice .nx-call-badge');
    for (var i = 0; i < badges.length; i++) {
      if (badges[i].textContent !== text) badges[i].textContent = text;
      badges[i].classList.toggle('on', n > 0);
    }
    var button = document.getElementById('nx-call-launcher');
    if (button) {
      var label = n > 0
        ? 'Voice chat, ' + n + (n === 1 ? ' person' : ' people') + ' in it'
        : 'Open the voice chat';
      if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
    }
  }

  function refreshPill() {
    // The chat page can render # voice after login, so keep checking for it.
    if (isChatPage()) addChatBadge();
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
        ? 'A voice call is running — open it here'
        : 'Open the voice chat';
    }
    paintBadge();
  }

  // ---------------------------------------------------------------- the count

  function readCountCache() {
    try {
      var raw = sessionStorage.getItem(COUNT_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || typeof data.n !== 'number' || typeof data.at !== 'number') return;
      if (Date.now() - data.at > COUNT_FRESH_MS) return;
      ui.count = Math.max(0, Math.round(data.n));
      ui.countAt = data.at;
      paintBadge();
    } catch (e) { /* ignore */ }
  }

  function saveCountCache() {
    try {
      sessionStorage.setItem(COUNT_KEY, JSON.stringify({ n: ui.count, at: ui.countAt }));
    } catch (e) { /* ignore */ }
  }

  function applyCount(value) {
    if (typeof value !== 'number' || !isFinite(value)) return;
    var n = Math.max(0, Math.round(value));
    /* Right after joining, the count request and the call can cross. Never
       show "0" while this page is in the call. */
    if (liveInPublic() && n < 1) n = 1;
    ui.count = n;
    ui.countAt = Date.now();
    saveCountCache();
    paintBadge();
  }

  function refreshCount(force) {
    if (document.hidden) return;
    if (!force && Date.now() - ui.countAt < COUNT_FRESH_MS) {
      paintBadge();
      return;
    }
    if (ui.counting) {
      /* A fresh number was asked for while a request was already running.
         Remember it and ask again as soon as that one finishes. */
      if (force) ui.countRetry = true;
      return;
    }
    ui.counting = true;

    var controller = null;
    var timer = null;
    function done() {
      ui.counting = false;
      if (timer) clearTimeout(timer);
      if (ui.countRetry) {
        ui.countRetry = false;
        refreshCount(true);
      }
    }
    try { controller = new AbortController(); } catch (e) { /* older browser */ }
    if (controller) {
      timer = setTimeout(function () {
        try { controller.abort(); } catch (e) { /* ignore */ }
      }, 8000);
    }

    fetch(SERVER + '/room/' + encodeURIComponent(PUBLIC_ROOM), {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      if (!response.ok) throw new Error('count ' + response.status);
      return response.json();
    }).then(function (data) {
      if (data && typeof data.players === 'number') applyCount(data.players);
    }).catch(function () {
      /* Offline or the call server is busy. Try again in a little while; the
         button works either way. */
      ui.countAt = Date.now() - COUNT_FRESH_MS + 12000;
    }).then(done, done);
  }

  // ---------------------------------------------------------------- the panel

  function ensureOverlay() {
    if (ui.overlay) return ui.overlay;
    addStyles();
    var overlay = document.createElement('div');
    overlay.id = 'nx-call-overlay';
    overlay.className = 'nx-call-overlay is-closed';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Voice chat');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = [
      '<div class="nx-call-panel" role="document">',
      '  <div class="nx-call-bar">',
      '    <span class="nx-call-title">Voice chat</span>',
      '    <span class="nx-call-sub" id="nx-call-sub">Close this window and keep talking</span>',
      '    <button type="button" class="nx-call-close" id="nx-call-close" aria-label="Close the voice chat">Close</button>',
      '  </div>',
      '  <div class="nx-call-body" id="nx-call-body"></div>',
      '</div>'
    ].join('');
    document.body.appendChild(overlay);

    ui.overlay = overlay;
    ui.body = overlay.querySelector('#nx-call-body');
    ui.sub = overlay.querySelector('#nx-call-sub');

    overlay.addEventListener('click', function (event) {
      var target = event.target;
      if (target === overlay) { hideOverlay(); return; }
      if (!target || !target.closest) return;
      if (target.closest('#nx-call-close')) { hideOverlay(); return; }
      if (target.closest('[data-nx-call-retry]')) {
        ui.failed = false;
        ui.appReady = false;
        loadApp(ui.room || PUBLIC_ROOM);
      }
    });

    overlay.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !overlay.querySelector('dialog[open]')) {
        event.preventDefault();
        hideOverlay();
      }
    });

    return overlay;
  }

  function showOverlay() {
    var overlay = ensureOverlay();
    overlay.classList.remove('is-closed');
    overlay.setAttribute('aria-hidden', 'false');
    window.__nxvOverlayOpen = true;
    blockPageKeys(true);
    setTimeout(function () {
      try {
        var close = overlay.querySelector('#nx-call-close');
        if (close) close.focus();
      } catch (e) { /* ignore */ }
    }, 0);
  }

  function hideOverlay() {
    if (!ui.overlay) return;
    var openDialogs = ui.overlay.querySelectorAll('dialog[open]');
    for (var i = 0; i < openDialogs.length; i++) {
      try { openDialogs[i].close(); } catch (e) { /* ignore */ }
    }
    ui.overlay.classList.add('is-closed');
    ui.overlay.setAttribute('aria-hidden', 'true');
    window.__nxvOverlayOpen = false;
    blockPageKeys(false);
    try {
      if (document.activeElement && ui.overlay.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    } catch (e) { /* ignore */ }
    refreshPill();
  }

  /* While the panel is open, the game behind it must not receive the keys that
     are being typed into the call. Capture on the window runs before the game's
     own listeners; keys aimed inside the panel are left alone. */
  function onKeyBlock(event) {
    if (event.type === 'keydown' && event.key === 'Escape') {
      if (ui.overlay && event.target && ui.overlay.contains(event.target)) return;
      if (ui.overlay && !ui.overlay.querySelector('dialog[open]')) hideOverlay();
    }
    var target = event.target;
    if (ui.overlay && target && target.nodeType === 1 && ui.overlay.contains(target)) return;
    try { event.stopImmediatePropagation(); } catch (e) { /* ignore */ }
    try { event.preventDefault(); } catch (e) { /* ignore */ }
  }

  function blockPageKeys(on) {
    if (on === ui.keysBlocked) return;
    ui.keysBlocked = on;
    var names = ['keydown', 'keyup', 'keypress'];
    for (var i = 0; i < names.length; i++) {
      if (on) window.addEventListener(names[i], onKeyBlock, true);
      else window.removeEventListener(names[i], onKeyBlock, true);
    }
  }

  function showLoading(message) {
    if (!ui.body) return;
    ui.body.innerHTML = '';
    var box = document.createElement('div');
    box.className = 'nx-call-loading';
    var inner = document.createElement('div');
    var text = document.createElement('p');
    text.textContent = message;
    inner.appendChild(text);
    box.appendChild(inner);
    ui.body.appendChild(box);
  }

  function showLoadError() {
    if (!ui.body) return;
    ui.failed = true;
    ui.loading = false;
    ui.body.innerHTML = '';
    var box = document.createElement('div');
    box.className = 'nx-call-loading';
    box.innerHTML = [
      '<div>',
      '  <p><strong>The voice chat did not load.</strong><br>Check your connection, then try again.</p>',
      '  <p><button type="button" class="nx-call-btn" data-nx-call-retry>Try again</button></p>',
      '  <p><a href="' + VOICE_PAGE + '">Open the call page instead</a></p>',
      '</div>'
    ].join('');
    ui.body.appendChild(box);
  }

  function addStyleLink() {
    if (document.getElementById('nx-call-voice-style')) return;
    var link = document.createElement('link');
    link.id = 'nx-call-voice-style';
    link.rel = 'stylesheet';
    link.href = VOICE_STYLE + '?v=' + VERSION;
    (document.head || document.documentElement).appendChild(link);
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('script ' + src)); };
      (document.head || document.documentElement).appendChild(script);
    });
  }

  function loadApp(room, code) {
    if (ui.loading || ui.appReady) return;
    ui.loading = true;
    showLoading('Loading the voice chat…');

    fetch(VOICE_PAGE + '?panel=1&v=' + VERSION, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store'
    }).then(function (response) {
      if (!response.ok) throw new Error('page ' + response.status);
      return response.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var sprite = doc.querySelector('.nxv-sprite');
      var app = doc.getElementById('nxv-app');
      var settings = doc.getElementById('nxv-settings');
      var invite = doc.getElementById('nxv-invite-dialog');
      var toast = doc.getElementById('nxv-toast');
      if (!app) throw new Error('screen missing');

      ui.body.innerHTML = '';
      if (sprite) ui.body.appendChild(document.importNode(sprite, true));
      ui.body.appendChild(document.importNode(app, true));
      if (settings) ui.body.appendChild(document.importNode(settings, true));
      if (invite) ui.body.appendChild(document.importNode(invite, true));
      if (toast) ui.body.appendChild(document.importNode(toast, true));

      /* The chat shortcut in the screen opens a new tab. Inside a game that is
         the last thing anyone wants, so hide it here; the panel is for talking. */
      var newTabs = ui.body.querySelectorAll('a[target="_blank"]');
      for (var i = 0; i < newTabs.length; i++) newTabs[i].style.display = 'none';

      addStyleLink();

      window.__NXV_EMBED = {
        version: VERSION,
        room: room,
        code: code || '',
        public: room === PUBLIC_ROOM,
        overlay: true,
        onJoin: function () {
          refreshPill();
          /* The number belongs to the public room. Joining a private call must
             not put a 1 on the button. */
          var state = null;
          try { state = window.__nxv && window.__nxv(); } catch (e) { /* ignore */ }
          if (state && state.room === PUBLIC_ROOM) applyCount(Math.max(1, ui.count));
          else refreshCount(true);
        },
        onLeave: function () {
          refreshPill();
          /* Leaving must take this page's 1 away at once. A slow or offline
             count request must not leave it up for the rest of the minute. */
          ui.count = 0;
          ui.countAt = 0;
          saveCountCache();
          paintBadge();
          refreshCount(true);
        },
        onCount: function (n) {
          /* The number belongs to the public room. A private call has its own
             room and must not change it. */
          try {
            var state = window.__nxv && window.__nxv();
            if (state && state.room && state.room !== PUBLIC_ROOM) return;
          } catch (e) { /* ignore */ }
          applyCount(n);
        }
      };

      return loadScript(VOICE_SCRIPT + '?v=' + VERSION);
    }).then(function () {
      ui.loading = false;
      ui.appReady = true;
      if (ui.sub) {
        ui.sub.textContent = 'Close this window and keep talking';
      }
      try {
        var close = ui.overlay.querySelector('#nx-call-close');
        if (close) close.focus();
      } catch (e) { /* ignore */ }
      refreshPill();
    }).catch(function () {
      showLoadError();
    });
  }

  /* Opens the panel. No room, or the public room, starts on the normal call
     card with the public room ready. An invited room is used when a shared
     voice link asked for one. */
  function openPanel(room, code) {
    var wanted = safeRoom(room) || PUBLIC_ROOM;
    var wantedCode = String(code || '').trim().toUpperCase();
    if (!/^NX-[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(wantedCode)) wantedCode = '';
    ensureOverlay();
    if (ui.appReady) {
      if (!liveHere()) {
        if (wantedCode) {
          var usedCode = false;
          try {
            usedCode = typeof window.__nxvUseCode === 'function' ? window.__nxvUseCode(wantedCode) : false;
          } catch (e) { /* ignore */ }
          if (usedCode) { ui.room = wanted; ui.code = wantedCode; }
        } else if (ui.room !== wanted) {
          var switched = false;
          try {
            switched = typeof window.__nxvUseRoom === 'function' ? window.__nxvUseRoom(wanted) : false;
          } catch (e) { /* ignore */ }
          if (switched) { ui.room = wanted; ui.code = ''; }
        }
      }
    } else {
      if (ui.failed) { ui.failed = false; ui.loading = false; }
      if (!ui.loading) {
        ui.room = wanted;
        ui.code = wantedCode;
        loadApp(wanted, wantedCode);
      }
    }
    showOverlay();
    refreshPill();
    refreshCount();
  }

  // ---------------------------------------------------------------- the API

  window.NXCall = {
    version: VERSION,
    publicRoom: PUBLIC_ROOM,
    open: function (room) { openPanel(room); },
    openChat: function (room) { openPanel(room); },
    openPublic: function () { openPanel(PUBLIC_ROOM); },
    close: hideOverlay,
    live: readLive,
    count: function () { return ui.count; }
  };

  function boot() {
    if (isVoicePage()) return;
    if (window.top !== window.self) return;
    if (!isChatPage()) addPill();
    else addChatBadge();
    readCountCache();
    setInterval(refreshPill, 2600);
    window.addEventListener('storage', function (event) {
      if (!event.key || event.key === LIVE_KEY) refreshPill();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      refreshPill();
      refreshCount();
    });
    setInterval(refreshCount, COUNT_POLL_MS);
    setTimeout(function () { refreshCount(); }, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    setTimeout(boot, 0);
  }
})();
