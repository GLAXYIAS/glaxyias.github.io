/*
 * NULL Grades membership helpers.
 *
 * Loaded before theme-engine.js, student-card.js and study-app.js so those files can ask:
 *   window.NXMembers.rank()            0 = Null_Basic, 1 = Null_Pro, 2 = Null_Premium
 *   window.NXMembers.gateGame(id, go)  early access check for a game
 *   window.NXMembers.makeBadge(info)   profile badge element
 *   window.NXMembers.showNotice(html)  small message at the bottom of the page
 *
 * The plan data comes from the nx-members worker; the browser never decides a
 * price or a limit on its own.
 */
(function () {
  'use strict';

  var API = 'https://nx-members.jlsniperelite4.workers.dev';
  var state = { me: null, meLoaded: false, mePromise: null };
  var early = { loaded: false, failed: false, ids: {}, titles: {}, list: [], promise: null };
  var toastTimer = null;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function getToken() {
    try { return localStorage.getItem('nx_token') || localStorage.getItem('nxChatToken') || ''; } catch (e) { return ''; }
  }

  function getUsername() {
    try { return localStorage.getItem('chatUser') || ''; } catch (e) { return ''; }
  }

  function authHeaders() {
    var token = getToken();
    return token ? { 'Authorization': 'Bearer ' + token } : {};
  }

  function notify() {
    try {
      window.dispatchEvent(new CustomEvent('nx-member-change', { detail: { me: state.me } }));
    } catch (e) { /* ignore */ }
  }

  function notifyEarly() {
    try {
      window.dispatchEvent(new CustomEvent('nx-early-change', { detail: { games: early.list || [] } }));
    } catch (e) { /* ignore */ }
  }

  function glowAllowed() {
    return !!(state.me && state.me.perks && state.me.perks.experimental);
  }

  function glowOn() {
    try { return localStorage.getItem('nx_glow') === '1' && glowAllowed(); } catch (e) { return false; }
  }

  function applyGlow() {
    var root = document.documentElement;
    if (!root) return;
    var saved = false;
    try { saved = localStorage.getItem('nx_glow') === '1'; } catch (e) { /* ignore */ }
    var allowed = glowAllowed();
    if (saved && state.meLoaded && !allowed) {
      saved = false;
      try { localStorage.removeItem('nx_glow'); } catch (e) { /* ignore */ }
    }
    root.classList.toggle('nx-glow', !!(saved && allowed));
  }

  function loadMe(force) {
    if (state.meLoaded && !force) return Promise.resolve(state.me);
    if (state.mePromise && !force) return state.mePromise;
    var token = getToken();
    if (!token) {
      state.me = null;
      state.meLoaded = true;
      applyGlow();
      notify();
      return Promise.resolve(null);
    }
    state.mePromise = fetch(API + '/me', {
      headers: authHeaders(),
      cache: 'no-store'
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).catch(function () {
      return null;
    }).then(function (data) {
      state.me = (data && data.success) ? data : null;
      state.meLoaded = true;
      state.mePromise = null;
      applyGlow();
      notify();
      return state.me;
    });
    return state.mePromise;
  }

  function rank() {
    return (state.me && typeof state.me.rank === 'number') ? state.me.rank : 0;
  }

  function makeBadge(info) {
    if (!info || !info.badge) return null;
    var badge = document.createElement('span');
    badge.className = 'nx-member-badge';
    badge.setAttribute('data-tier', String(info.tier || 'premium'));
    badge.style.setProperty('--nx-badge-color', String(info.badgeColor || '#facc15'));
    badge.textContent = String(info.badge);
    badge.title = String(info.tierName || info.badge);
    return badge;
  }

  function badgeHtml(info) {
    if (!info || !info.badge) return '';
    return '<span class="nx-member-badge" data-tier="' + esc(info.tier || 'premium') + '" style="--nx-badge-color:' +
      esc(info.badgeColor || '#facc15') + '">' + esc(info.badge) + '</span>';
  }

  function showNotice(html) {
    var el = document.getElementById('nx-member-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nx-member-toast';
      el.className = 'nx-member-toast';
      el.setAttribute('role', 'alert');
      (document.body || document.documentElement).appendChild(el);
    }
    el.innerHTML = html;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 7000);
  }

  function loadEarly() {
    if (early.loaded || early.failed) return Promise.resolve(early.list || []);
    if (early.promise) return early.promise;
    early.promise = fetch('/study-plans/early-access.json', { cache: 'no-store' }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      if (!data || !Array.isArray(data.games)) {
        early.failed = true;
        return;
      }
      var list = [];
      data.games.forEach(function (item) {
        if (!item || !item.id) return;
        var id = String(item.id);
        var title = String(item.title || id);
        early.ids[id] = true;
        early.titles[id] = title;
        list.push({ id: id, title: title });
      });
      early.list = list;
      early.loaded = true;
    }).catch(function () {
      early.failed = true;
    }).then(function () {
      early.promise = null;
      notifyEarly();
      return early.list || [];
    });
    return early.promise;
  }

  function showEarlyLocked(title) {
    showNotice('\u201c' + esc(title) + '\u201d is an early access game. It comes with Null_Pro and Null_Premium. ' +
      '<a href="/study-plans/">See plans</a>');
  }

  /* Called by launchGame() in study-app.js. Returns:
     'allow'   - open the game now
     'wait'    - a small check is running; proceed() will be called when it passes
     'blocked' - the notice is showing and the game must not open */
  function gateGame(gameId, proceed) {
    var id = String(gameId || '');
    function decide() {
      if (early.failed || !early.ids[id]) return 'allow';
      if (!getToken()) {
        showEarlyLocked(early.titles[id] || id);
        return 'blocked';
      }
      if (!state.meLoaded) {
        loadMe().then(function () { proceed(); });
        return 'wait';
      }
      if (state.me && state.me.perks && state.me.perks.earlyAccess) return 'allow';
      showEarlyLocked(early.titles[id] || id);
      return 'blocked';
    }
    if (!early.loaded && !early.failed) {
      loadEarly().then(function () { proceed(); });
      return 'wait';
    }
    return decide();
  }

  function setGlow(on) {
    if (on && !glowAllowed()) return false;
    try {
      if (on) localStorage.setItem('nx_glow', '1');
      else localStorage.removeItem('nx_glow');
    } catch (e) { /* ignore */ }
    applyGlow();
    return true;
  }

  window.NXMembers = {
    API: API,
    esc: esc,
    getToken: getToken,
    getUsername: getUsername,
    authHeaders: authHeaders,
    loadMe: loadMe,
    me: function () { return state.me; },
    meLoaded: function () { return state.meLoaded; },
    rank: rank,
    makeBadge: makeBadge,
    badgeHtml: badgeHtml,
    showNotice: showNotice,
    loadEarly: loadEarly,
    earlyGames: function () { return early.list || []; },
    earlyLoaded: function () { return !!early.loaded; },
    gateGame: gateGame,
    glowAllowed: glowAllowed,
    glowOn: glowOn,
    setGlow: setGlow
  };

  try { applyGlow(); } catch (e) { /* ignore */ }
  loadEarly();
  /* Always call loadMe(): with no sign-in pass it marks the plan as known
     (Null_Basic) right away, so paid backgrounds stay locked for guests. */
  loadMe();
})();
