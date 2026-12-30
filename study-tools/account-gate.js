/*
 * NULL X account gate
 * --------------------------------------------------------------------------
 * Username + password accounts checked by the site's own chat server.
 * There is no email field and no email is sent.
 *
 * This is a front-door wall on a static host, not server security: someone
 * who knows how to call the game files directly can still find a way around
 * it. Normal visits, game buttons, shared links and chat go through it.
 */
(function () {
  'use strict';

  var API = 'https://apithingy.jlsniperelite4.workers.dev';
  var GATE_ID = 'nx-auth-gate';
  var GAME_GUARD_CACHE = 'nx-auth-gate-v1';
  var GAME_GUARD_MARKER = '/__nx_auth_marker__';
  var SESSION_KEYS = [
    'chatUser', 'nx_token', 'nxChatToken', 'nxChatTokenExp',
    'nxChatTokenUser', 'nxChatLogin', 'nx_is_admin', 'nxChatLegacy'
  ];

  var gate = null;
  var loadingEl = null;
  var panelEl = null;
  var retryEl = null;
  var retryTextEl = null;
  var formEl = null;
  var userEl = null;
  var passEl = null;
  var eyeEl = null;
  var errorEl = null;
  var hintEl = null;
  var submitEl = null;
  var titleEl = null;
  var subEl = null;
  var tabEls = [];

  var currentUser = null;
  var mode = 'signin';
  var pendingReset = null;
  var busy = false;
  var booted = false;

  /* Sign-in wall switch. Off for now: pages open without an account and game
     links do not go to the sign-in page. To turn sign-in back on, set this to
     true here, in study-tools/site-helper.js and in study-helper.js. */
  var SIGN_IN_ON = false;

  if (SIGN_IN_ON) document.documentElement.classList.add('nx-auth-locked');

  /* Keep the sign-in wall from flashing while the page body loads. */
  if (!SIGN_IN_ON) {
    try {
      var offStyle = document.createElement('style');
      offStyle.textContent = '#nx-auth-gate{display:none!important}';
      (document.head || document.documentElement).appendChild(offStyle);
    } catch (e) { /* ignore */ }
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(el, value) {
    if (el) el.textContent = value;
  }

  function setLocked(locked) {
    document.documentElement.classList.toggle('nx-auth-locked', !!locked);
  }

  function storageGet(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }

  function storageRemove(key) {
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  function readCredentials() {
    try {
      var value = JSON.parse(storageGet('nxChatLogin') || 'null');
      if (!value || !value.u || !value.h) return null;
      return { u: String(value.u), h: String(value.h) };
    } catch (e) {
      return null;
    }
  }

  function readLegacySession() {
    try {
      var value = JSON.parse(storageGet('nxChatLegacy') || 'null');
      if (!value || !value.u || !value.exp) return null;
      if (Date.now() > Number(value.exp) - 60000) return null;
      return { u: String(value.u), exp: Number(value.exp) };
    } catch (e) {
      return null;
    }
  }

  function rememberLegacySession(data) {
    var name = data && data.user && data.user.username;
    var exp = data && data.token ? tokenExp(data.token) : 0;
    if (!name || !exp) return;
    storageSet('nxChatLegacy', JSON.stringify({ u: name, exp: exp }));
  }

  function clearSession() {
    SESSION_KEYS.forEach(storageRemove);
  }

  // The door marker for the /lessons/ guard in study-helper.js. It is not the account
  // itself; the real session stays in localStorage. Cache API is used because
  // a worker cannot read localStorage and browsers hide cookies from it.
  function setGameMarker(on) {
    if (typeof caches === 'undefined') return Promise.resolve(false);
    var key = new URL(GAME_GUARD_MARKER, window.location.origin).href;
    return caches.open(GAME_GUARD_CACHE)
      .then(function (cache) {
        return cache.put(key, new Response(on ? String(Date.now()) : '0'));
      })
      .then(function () { return true; })
      .catch(function () { return false; });
  }

  function nextGameTarget() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      if (params.get('nxauth') !== 'required') return '';
      var next = params.get('next') || '';
      if (next.indexOf('/UBG/') === 0) next = next.slice('/UBG'.length);
      if (next.indexOf('/Games/') === 0) next = '/g/' + next.slice('/Games/'.length);
      if (next.indexOf('/g/') === 0) next = '/lessons/' + next.slice('/g/'.length);
      if (next.indexOf('/lessons/') !== 0) return '';
      if (next.indexOf('..') !== -1) return '';
      return next;
    } catch (e) {
      return '';
    }
  }

  function loginPageDestination() {
    var path = String(window.location.pathname || '');
    var sitePage = path.indexOf('/UBG/') === 0 ? path.slice(4) : path;
    if (/^\/(?:Login\/sign-in|portal\/sign-in)\.html$/i.test(sitePage) || /^\/(?:Login|portal)\/$/i.test(sitePage)) {
      /* A page can ask to come back after sign-in, for example /premium/.
         Only plain site paths are accepted. */
      try {
        var next = new URLSearchParams(window.location.search || '').get('next') || '';
        if (/^\/(?!\/)[A-Za-z0-9_\-./]*$/.test(next) && next.indexOf('..') === -1 &&
            next.indexOf('\\') === -1 && next !== '/' && next !== '/UBG/' &&
            !/^\/(?:UBG\/)?(?:Login|portal)\//i.test(next)) {
          return next;
        }
      } catch (e) { /* ignore */ }
      return '/h/main.html';
    }
    return '';
  }

  function tokenPayload(token) {
    try {
      var part = String(token || '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
      while (part.length % 4) part += '=';
      var binary = atob(part);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes)) || {};
    } catch (e) {
      return {};
    }
  }

  function tokenExp(token) {
    return Number(tokenPayload(token).e || 0);
  }

  function tokenUser(token) {
    return String(tokenPayload(token).u || '').trim();
  }

  function storedSession() {
    var name = storageGet('chatUser').trim();
    if (!name) return null;

    var token = storageGet('nx_token') || storageGet('nxChatToken');
    if (!token) return null;

    var exp = Number(storageGet('nxChatTokenExp') || 0) || tokenExp(token);
    if (!exp || Date.now() > exp - 60000) {
      clearSession();
      return null;
    }

    var who = tokenUser(token);
    if (who && who.toLowerCase() !== name.toLowerCase()) {
      clearSession();
      return null;
    }

    return { username: name };
  }

  // Keep the page behind the gate out of the tab order and away from screen
  // readers, and stop stray clicks and shortcuts from starting a game behind
  // it. Events inside the sign-in card still work.
  function blockLockedEvent(event) {
    if (!document.documentElement.classList.contains('nx-auth-locked')) return;
    if (gate && event.target && gate.contains(event.target)) return;
    var tosGate = document.getElementById('nx-tos-gate');
    if (tosGate && event.target && tosGate.contains(event.target)) return;
    if (event.target && event.target.closest && event.target.closest('#nx-auto-launch-fallback')) return;
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
  }

  function setBackgroundInert(on) {
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (!el || el === gate) return;
      if (el.id === 'nx-auto-launch-fallback') return;
      if (on && el.id === 'nx-tos-gate') return;
      if (on) {
        if (!el.hasAttribute('data-nx-inert')) {
          el.setAttribute('data-nx-inert', '1');
          if (!el.hasAttribute('aria-hidden')) {
            el.setAttribute('aria-hidden', 'true');
            el.setAttribute('data-nx-aria', '1');
          }
        }
        el.setAttribute('inert', '');
      } else if (el.hasAttribute('data-nx-inert')) {
        el.removeAttribute('inert');
        el.removeAttribute('data-nx-inert');
        if (el.hasAttribute('data-nx-aria')) {
          el.removeAttribute('aria-hidden');
          el.removeAttribute('data-nx-aria');
        }
      }
    });
  }

  function setError(message, ok) {
    if (!errorEl) return;
    if (!message) {
      errorEl.hidden = true;
      errorEl.textContent = '';
      errorEl.classList.remove('is-ok');
      return;
    }
    errorEl.hidden = false;
    errorEl.textContent = message;
    errorEl.classList.toggle('is-ok', !!ok);
  }

  function setBusy(on) {
    busy = !!on;
    if (submitEl) {
      submitEl.disabled = busy;
      submitEl.textContent = busy
        ? (mode === 'signup' ? 'Creating account…' : mode === 'reset' ? 'Saving…' : 'Signing in…')
        : (mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Save password' : 'Sign in');
    }
    if (userEl) userEl.disabled = busy || mode === 'reset';
    if (passEl) passEl.disabled = busy;
    if (eyeEl) eyeEl.disabled = busy;
    tabEls.forEach(function (tab) { tab.disabled = busy || mode === 'reset'; });
  }

  function setMode(next) {
    if (busy) return;
    if (next === 'signin' || next === 'signup') pendingReset = null;
    mode = next === 'signup' ? 'signup' : 'signin';

    tabEls.forEach(function (tab) {
      var active = tab.getAttribute('data-mode') === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });

    setText(titleEl, mode === 'signup' ? 'Create your account' : 'Sign in to continue');
    setText(subEl, mode === 'signup'
      ? 'Pick a username, an @handle and a password. No email needed.'
      : 'The library and chat are for members only. Sign in with your username or @handle.');

    var userLabel = document.querySelector('label[for="nx-auth-user"]');
    if (userLabel) userLabel.textContent = mode === 'signup' ? 'Username' : 'Username or @handle';
    var foot = gate.querySelector('.nx-auth-foot');
    if (foot) foot.textContent = mode === 'signup'
      ? 'Pick a username and @handle, then a password. No email needed.'
      : 'Use your username or @handle, then your password. No email needed.';
    if (hintEl) {
      hintEl.hidden = false;
      hintEl.textContent = mode === 'signup'
        ? '3 to 22 characters. Letters, numbers, dots, dashes and underscores. Password at least 4 characters.'
        : 'Forgot your username? Use your @handle instead, then your password.';
    }
    if (userEl) {
      userEl.maxLength = mode === 'signup' ? 22 : 64;
      userEl.placeholder = mode === 'signup' ? 'Pick a username' : 'Username or @handle';
    }

    if (passEl) {
      passEl.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
      passEl.placeholder = mode === 'signup' ? 'Pick a password' : 'Your password';
    }

    setError('');
    setBusy(false);
  }

  function showForm() {
    if (mode === 'reset') {
      mode = 'signin';
      pendingReset = null;
    }
    if (!currentUser) setGameMarker(false);
    if (loadingEl) loadingEl.hidden = true;
    if (panelEl) panelEl.hidden = false;
    if (retryEl) retryEl.hidden = true;
    setLocked(true);
    if (gate) {
      gate.hidden = false;
      gate.classList.remove('is-done');
      gate.setAttribute('aria-hidden', 'false');
    }
    setMode(mode);
    setBusy(false);
    setBackgroundInert(true);
  }

  function showLoading() {
    if (loadingEl) loadingEl.hidden = false;
    if (panelEl) panelEl.hidden = true;
    if (retryEl) retryEl.hidden = true;
    setLocked(true);
    if (gate) {
      gate.hidden = false;
      gate.classList.remove('is-done');
      gate.setAttribute('aria-hidden', 'false');
    }
    setBackgroundInert(true);
  }

  function showRetry(message) {
    if (loadingEl) loadingEl.hidden = true;
    if (panelEl) panelEl.hidden = true;
    if (retryEl) retryEl.hidden = false;
    if (retryTextEl && message) retryTextEl.textContent = message;
    setLocked(true);
    if (gate) {
      gate.hidden = false;
      gate.classList.remove('is-done');
      gate.setAttribute('aria-hidden', 'false');
    }
    setBackgroundInert(true);
  }

  function friendlyError(err) {
    var message = String((err && (err.message || err.error)) || '');
    // Only this coded error means the server rejected the password. A server
    // fault, a blocked network or a timeout must not look like a wrong login.
    if (err && err.code === 'invalid_credentials') {
      return 'That username or @handle and password do not match.';
    }
    if (err && err.status >= 500) {
      return 'The sign-in server is having a problem. Try again.';
    }
    if (/abort|timed out/i.test(message)) {
      return 'The sign-in server took too long. Try again.';
    }
    if (/blocked/i.test(message)) {
      return 'This network is blocked. You cannot sign in from here.';
    }
    if (/failed to fetch|network|load failed/i.test(message)) {
      return 'Cannot reach the sign-in server. Check your internet and try again.';
    }
    if (/already|taken|unique|duplicate|constraint/i.test(message)) {
      return 'That username is already taken.';
    }
    if (/rate|too many/i.test(message)) {
      return 'Too many tries. Wait a minute and try again.';
    }
    if (/needs a new password/i.test(message)) return message;
    return message || 'Something went wrong. Try again.';
  }

  function shortName(name) {
    var value = String(name || '').trim() || 'Member';
    if (value.length > 14) value = value.slice(0, 13) + '…';
    return value;
  }

  function injectAccountCard(name) {
    var settings = byId('settings-view');
    if (!settings || byId('nx-auth-account-card')) return;

    var card = document.createElement('div');
    card.className = 'settings-card';
    card.id = 'nx-auth-account-card';

    var heading = document.createElement('h3');
    heading.textContent = 'Account';

    var line = document.createElement('p');
    line.className = 'settings-desc';
    line.textContent = 'Signed in as ' + name + '.';

    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Sign out';
    button.style.cssText = 'margin-top:10px;padding:9px 16px;border:0;border-radius:6px;' +
      'background:var(--accent,#ff8a00);color:#050505;font:inherit;font-weight:700;cursor:pointer;';
    button.addEventListener('click', signOut);

    card.appendChild(heading);
    card.appendChild(line);
    card.appendChild(button);
    var grid = settings.querySelector('.settings-grid');
    if (grid) grid.insertBefore(card, grid.firstChild);
    else settings.appendChild(card);
  }

  function decorate(user) {
    if (!user) return;
    var name = user.username || 'member';

    function paint() {
      var label = byId('signInBtnLabel');
      var button = byId('signInBtn');
      if (label) label.textContent = shortName(name);
      if (button) {
        button.title = 'Signed in as ' + name + ' — click to sign out';
        button.setAttribute('data-nx-auth', 'in');
      }
      var welcome = byId('welcome-text');
      if (welcome) {
        var current = String(welcome.textContent || '').trim();
        if (/^hello,?(\s+guest)?$/i.test(current)) {
          welcome.textContent = 'Hello, ' + shortName(name);
        }
      }
      injectAccountCard(name);
    }

    paint();
    setTimeout(paint, 0);
    setTimeout(paint, 500);
  }

  function unlock(user, quiet) {
    if (!user) return;
    busy = false;
    setBusy(false);
    currentUser = user;
    setLocked(false);
    setBackgroundInert(false);

    var destination = nextGameTarget() || loginPageDestination();
    var markerReady = setGameMarker(true);

    markerReady.then(function (markerOk) {
      if (!markerOk) {
        try {
          window.alert('You are signed in, but this browser is blocking the storage games need. Allow site data for this site, then reload.');
        } catch (e) { /* ignore */ }
        return;
      }
      if (destination) {
        setTimeout(function () { window.location.replace(destination); }, quiet ? 20 : 300);
      }
    });

    if (gate) {
      gate.classList.add('is-done');
      gate.setAttribute('aria-hidden', 'true');
      setTimeout(function () {
        if (gate && currentUser) gate.hidden = true;
      }, quiet ? 0 : 300);
    }

    decorate(user);
    try {
      document.dispatchEvent(new CustomEvent('nx-auth-ready', { detail: { user: user } }));
    } catch (e) { /* ignore */ }
  }

  function signOut() {
    if (busy) return;
    var ok = true;
    try {
      ok = window.confirm('Sign out of your account?');
    } catch (e) {
      ok = true;
    }
    if (!ok) return;

    busy = true;
    pendingReset = null;
    clearSession();
    setGameMarker(false).then(function () {
      window.location.reload();
    });
  }

  function api(path, method, body, token) {
    var options = { method: method || 'GET' };
    var headers = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    if (token) headers.Authorization = 'Bearer ' + token;
    if (Object.keys(headers).length) options.headers = headers;

    var timer = 0;
    if (window.AbortController) {
      var controller = new AbortController();
      options.signal = controller.signal;
      timer = setTimeout(function () { controller.abort(); }, 15000);
    }

    return fetch(API + path, options).then(function (res) {
      if (timer) clearTimeout(timer);
      return res;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function readJson(res) {
    return res.json().catch(function () { return {}; });
  }

  function errorFrom(res, data, fallback) {
    var message = data && (data.error || data.message || data.details);
    if (res && res.status === 401) message = 'Your sign-in expired. Sign in again.';
    if (res && res.status === 403) {
      var serverMessage = String((data && (data.message || data.error)) || '');
      message = /network|blocked/i.test(serverMessage)
        ? 'This network is blocked. You cannot sign in from here.'
        : (serverMessage || 'You are not allowed to do that.');
    }
    if (res && res.status === 429) message = 'Too many tries. Wait a minute and try again.';
    var error = new Error(message || fallback);
    error.status = res && res.status;
    return error;
  }

  function sha256Hex(text) {
    if (!(window.crypto && window.crypto.subtle)) {
      return Promise.reject(new Error('This browser cannot sign in securely. Try a newer browser.'));
    }
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      .then(function (buffer) {
        var bytes = new Uint8Array(buffer);
        var out = '';
        for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
        return out;
      });
  }

  // Send the typed name to the server unchanged. The server checks usernames
  // and @handles, and the password picks the right account.
  function resolveName(input) {
    return Promise.resolve(String(input || '').trim());
  }

  function saveSession(data, passwordHash) {
    var name = data && data.user && data.user.username;
    if (!name) throw new Error('The server did not return a username.');
    if (!data.token) throw new Error('The server did not return a sign-in pass.');

    storageRemove('nxChatLegacy');
    var exp = tokenExp(data.token);
    if (!exp) throw new Error('The sign-in pass was not valid. Try again.');

    var who = tokenUser(data.token);
    if (who && who.toLowerCase() !== name.toLowerCase()) {
      throw new Error('The sign-in pass did not match that username. Try again.');
    }

    storageSet('chatUser', name);
    storageSet('nx_token', data.token);
    storageSet('nxChatToken', data.token);
    storageSet('nxChatTokenExp', String(exp));
    storageSet('nxChatTokenUser', name);
    if (passwordHash) storageSet('nxChatLogin', JSON.stringify({ u: name, h: passwordHash }));

    var admin = String(data.user.is_admin == null ? '' : data.user.is_admin).trim().toLowerCase();
    if (admin === '1' || admin === 'true' || admin === 'yes') storageSet('nx_is_admin', '1');
    else storageRemove('nx_is_admin');

    return { username: name };
  }

  // Some accounts were saved before the sign-in page used SHA-256. Their row
  // can hold the plain password, an older hash, or the same hash in capitals.
  // Try the normal hash first. Only a rejected password gets the old forms, so
  // a blocked network, a rate limit or a server fault never sends it again.
  // When an old form works, save the normal hash on the account.
  function upgradePassword(data, hash) {
    if (!data || !data.user || data.user.id == null || !data.token) {
      return Promise.resolve(false);
    }
    var patch = api('/users', 'PATCH', { id: data.user.id, password: hash }, data.token)
      .then(function (res) { return res.ok; })
      .catch(function () { return false; });

    // Keep the sign-in quick. A slow update must not hold the page.
    return new Promise(function (resolve) {
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        resolve(!!ok);
      }
      setTimeout(function () { finish(false); }, 3000);
      patch.then(finish, function () { finish(false); });
    });
  }

  function credentialRejection(data) {
    if (!data) return false;
    if (data.code === 'invalid_credentials') return true;
    // Older server answers had no code field.
    return /^invalid credentials$/i.test(String(data.error || ''));
  }

  function login(name, password) {
    var typed = String(password);
    var variants = [typed];
    try {
      if (typeof typed.normalize === 'function') {
        var nfc = typed.normalize('NFC');
        var nfd = typed.normalize('NFD');
        if (variants.indexOf(nfc) === -1) variants.push(nfc);
        if (variants.indexOf(nfd) === -1) variants.push(nfd);
      }
    } catch (e) { /* ignore */ }

    return Promise.all(variants.map(function (value) { return sha256Hex(value); })).then(function (hashes) {
      var hash = hashes[0];
      return resolveName(name).then(function (who) {
        // The old page accepted the plain password or the same hash in any
        // letter case. Try those only after the normal hash is rejected.
        // The extra hashes cover the same visible password typed with a
        // different Unicode form.
        var candidates = [hash, typed, hash.toUpperCase()].concat(hashes.slice(1));
        var seen = {};
        candidates = candidates.filter(function (value) {
          var key = String(value);
          if (seen[key]) return false;
          seen[key] = true;
          return true;
        });

        function attempt(index) {
          if (index >= candidates.length) {
            var rejected = new Error('That username or @handle and password do not match.');
            rejected.code = 'invalid_credentials';
            throw rejected;
          }
          var candidate = candidates[index];
          return api('/login', 'POST', { username: who, password: candidate }).then(function (res) {
            return readJson(res).then(function (data) {
              if (data && data.needsPasswordReset) {
                return { needsReset: true, data: data };
              }
              // A real sign-in answer is enough; do not fail just because an
              // older server did not send the `success` flag.
              if (res.ok && data && data.user && data.token) {
                saveSession(data, hash);
                if (candidate === hash) {
                  return { username: data.user.username || who };
                }
                return upgradePassword(data, hash).then(function (upgraded) {
                  // If the account update fails, keep this checked session
                  // usable. The next page must not ask for the password again.
                  if (!upgraded) rememberLegacySession(data);
                  return { username: data.user.username || who };
                });
              }
              if (res.status !== 401) {
                throw errorFrom(res, data, 'The sign-in server gave an unexpected answer. Try again.');
              }
              // A 401 only means the password is wrong when the server says so.
              // A proxy, WAF or broken answer must not become a wrong-password
              // message.
              if (!credentialRejection(data)) {
                throw errorFrom(
                  { status: 500 },
                  { message: 'The sign-in server could not check the password. Try again.' },
                  'The sign-in server could not check the password. Try again.'
                );
              }
              return attempt(index + 1);
            });
          });
        }

        return attempt(0);
      });
    });
  }

  function handlerFor(name) {
    var slug = String(name || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 14);
    if (!slug) slug = 'player';
    return '@' + slug;
  }

  // The @handler lives beside the username in the same user row. Two free
  // usernames can still want the same handler, so pick a free one before the
  // insert instead of letting a taken handler block a new account.
  function freeHandler(name) {
    var base = handlerFor(name);
    function check(candidate) {
      return api('/users?handler=' + encodeURIComponent(candidate), 'GET')
        .then(function (res) { return res.status === 404 ? candidate : ''; })
        .catch(function () { return candidate; });
    }
    return check(base).then(function (free) {
      if (free) return free;
      var suffix = Date.now().toString(36).slice(-4);
      var alternative = ('@' + base.replace(/^@/, '') + suffix).slice(0, 20);
      return check(alternative).then(function (freeAlt) { return freeAlt || base; });
    });
  }

  function createAccount(name, password) {
    var newId = Date.now();
    var createdAt = new Date().toISOString();

    return sha256Hex(password).then(function (hash) {
      return api('/users?username=' + encodeURIComponent(name), 'GET').then(function (res) {
        if (res.status === 200) throw new Error('That username is already taken.');
        if (res.status !== 404) {
          return readJson(res).then(function (data) {
            throw errorFrom(res, data, 'Could not check that username.');
          });
        }
        return freeHandler(name);
      }).then(function (handler) {
        return api('/users', 'POST', {
          id: newId,
          username: name,
          password: hash,
          handler: handler,
          created_at: createdAt
        });
      }).then(function (res) {
        return readJson(res).then(function (data) {
          if (!res.ok) {
            throw errorFrom(res, data, 'Registration failed. That name may be taken.');
          }
          return api('/user-roles', 'POST', {
            id: newId,
            username: name,
            role_tag: 'User',
            is_admin: 0,
            is_banned: 0
          }).catch(function () { return null; }).then(function () {
            return login(name, password).catch(function () {
              throw new Error('Account created, but sign-in failed. Try signing in.');
            });
          });
        });
      });
    });
  }

  function startReset(result) {
    var data = (result && result.data) || {};
    var user = data.user || {};
    if (!user.username || !data.token) {
      setBusy(false);
      setError('This account cannot be reset here. Ask an admin for help.');
      return;
    }

    pendingReset = { id: user.id, username: user.username, token: data.token };
    mode = 'reset';
    setBusy(false);

    if (userEl) {
      userEl.value = user.username;
      userEl.disabled = true;
      var resetLabel = document.querySelector('label[for="nx-auth-user"]');
      if (resetLabel) resetLabel.textContent = 'Username';
    }
    if (passEl) {
      passEl.value = '';
      passEl.type = 'password';
      passEl.disabled = false;
      passEl.autocomplete = 'new-password';
      passEl.placeholder = 'New password';
    }
    if (titleEl) titleEl.textContent = 'Choose a new password';
    if (subEl) subEl.textContent = 'This account has no password yet. Pick one to finish signing in.';
    if (hintEl) {
      hintEl.hidden = false;
      hintEl.textContent = 'At least 4 characters.';
    }
    if (submitEl) {
      submitEl.disabled = false;
      submitEl.textContent = 'Save password';
    }
    tabEls.forEach(function (tab) { tab.disabled = true; });
    setError('');
    setTimeout(function () {
      try { if (passEl) passEl.focus(); } catch (e) { /* ignore */ }
    }, 60);
  }

  function submit() {
    if (busy) return;
    setError('');

    var name = String((userEl && userEl.value) || '').trim();
    var password = String((passEl && passEl.value) || '');

    if (mode === 'reset') {
      if (!pendingReset || !pendingReset.username || !pendingReset.token) {
        setError('Sign in again to set a new password.');
        return;
      }
      if (!password) {
        setError('Enter your new password.');
        if (passEl) passEl.focus();
        return;
      }
      if (password.length < 4) {
        setError('Use a password with at least 4 characters.');
        if (passEl) passEl.focus();
        return;
      }

      setBusy(true);
      var resetSaved = false;
      sha256Hex(password).then(function (hash) {
        return api('/users', 'PATCH', {
          id: pendingReset.id,
          username: pendingReset.username,
          password: hash
        }, pendingReset.token).then(function (res) {
          return readJson(res).then(function (data) {
            if (!res.ok) throw errorFrom(res, data, 'Could not save that password.');
            resetSaved = true;
            var resetName = pendingReset.username;
            pendingReset = null;
            mode = 'signin';
            return login(resetName, password);
          });
        });
      }).then(function (user) {
        if (user) unlock(user);
      }).catch(function (err) {
        setBusy(false);
        if (resetSaved) {
          showForm();
          setError('Password saved. Sign in with your new password.', true);
          return;
        }
        setError(friendlyError(err));
      });
      return;
    }

    if (!name) {
      setError('Enter your username or @handle.');
      if (userEl) userEl.focus();
      return;
    }
    if (mode === 'signup' && !/^[A-Za-z0-9._-]{3,22}$/.test(name)) {
      setError('Use 3 to 22 letters, numbers, dots, dashes or underscores.');
      if (userEl) userEl.focus();
      return;
    }
    if (mode !== 'signup' && name.length > 64) {
      setError('That username or @handle is too long.');
      if (userEl) userEl.focus();
      return;
    }
    if (!password) {
      setError('Enter your password.');
      if (passEl) passEl.focus();
      return;
    }
    if (mode === 'signup' && password.length < 4) {
      setError('Use a password with at least 4 characters.');
      if (passEl) passEl.focus();
      return;
    }

    setBusy(true);

    var work = mode === 'signup' ? createAccount(name, password) : login(name, password);
    work.then(function (result) {
      if (result && result.needsReset) {
        startReset(result);
        return;
      }
      unlock(result);
    }).catch(function (err) {
      setBusy(false);
      setError(friendlyError(err));
    });
  }

  function bind() {
    formEl = byId('nx-auth-form');
    userEl = byId('nx-auth-user');
    passEl = byId('nx-auth-password');
    eyeEl = byId('nx-auth-eye');
    errorEl = byId('nx-auth-error');
    hintEl = byId('nx-auth-hint');
    submitEl = byId('nx-auth-submit');
    titleEl = byId('nx-auth-title');
    subEl = byId('nx-auth-sub');
    loadingEl = byId('nx-auth-loading');
    panelEl = byId('nx-auth-panel');
    retryEl = byId('nx-auth-retry');
    retryTextEl = byId('nx-auth-retry-text');

    tabEls = Array.prototype.slice.call(gate.querySelectorAll('.nx-auth-tabs button'));

    if (formEl) {
      formEl.addEventListener('submit', function (event) {
        event.preventDefault();
        submit();
      });
    }

    tabEls.forEach(function (tab) {
      tab.addEventListener('click', function () {
        setMode(tab.getAttribute('data-mode'));
      });
    });

    if (eyeEl && passEl) {
      eyeEl.addEventListener('click', function () {
        var show = passEl.type === 'password';
        passEl.type = show ? 'text' : 'password';
        eyeEl.textContent = show ? 'Hide' : 'Show';
        eyeEl.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    }

    var retryBtn = byId('nx-auth-retry-btn');
    if (retryBtn) {
      retryBtn.addEventListener('click', function () {
        window.location.reload();
      });
    }

    var foot = gate.querySelector('.nx-auth-foot');
    if (foot) {
      var forgotLink = document.createElement('button');
      forgotLink.type = 'button';
      forgotLink.className = 'nx-auth-forgot';
      forgotLink.textContent = 'Forgot password?';
      forgotLink.style.cssText = 'display:block;margin:12px auto 0;padding:0;border:0;background:none;' +
        'color:#b98cff;font:inherit;font-size:0.86rem;text-decoration:underline;cursor:pointer;';
      forgotLink.addEventListener('click', openForgot);
      foot.parentNode.insertBefore(forgotLink, foot);
    }

    if (userEl && passEl) {
      userEl.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          passEl.focus();
        }
      });
    }
  }

  function validateSession(session) {
    var cred = readCredentials();
    if (!cred || cred.u.toLowerCase() !== session.username.toLowerCase()) {
      clearSession();
      showForm();
      setError('Sign in again to continue.');
      return;
    }

    // An old password that was checked but could not be upgraded yet must not
    // throw the user out on the next page. The signed token is still valid.
    var legacy = readLegacySession();
    if (legacy && legacy.u.toLowerCase() === session.username.toLowerCase()) {
      unlock({ username: session.username }, true);
      return;
    }

    api('/login', 'POST', { username: cred.u, password: cred.h }).then(function (res) {
      return readJson(res).then(function (data) {
        if (res.status === 403) {
          showRetry('This network is blocked. You cannot sign in from here.');
          return;
        }
        if (res.status >= 500) {
          showRetry('We could not check your sign-in. Try again in a moment.');
          return;
        }
        if (!res.ok || !data || !data.user || !data.token) {
          clearSession();
          showForm();
          setError('Your sign-in expired. Sign in again.');
          return;
        }
        if (data.needsPasswordReset) {
          clearSession();
          showForm();
          setError('This account needs a new password. Sign in to set one.');
          return;
        }
        saveSession(data, cred.h);
        unlock({ username: data.user.username }, true);
      });
    }).catch(function () {
      showRetry('We could not check your sign-in. Check your internet and try again.');
    });
  }

  var forgotGate = null;
  var forgotUserEl = null;
  var forgotPassEl = null;
  var forgotFindForm = null;
  var forgotResetForm = null;
  var forgotQuestionsEl = null;
  var forgotErrorEl = null;
  var forgotError2El = null;
  var forgotSuccessEl = null;
  var forgotName = '';
  var forgotAnswers = [];

  function normalizeAnswer(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function recoveryHash(name, answer) {
    return sha256Hex(normalizeAnswer(answer) + '|' + String(name || '').toLowerCase() + '|nullx-recovery-v1');
  }

  function setForgotError(el, message) {
    if (!el) return;
    el.hidden = !message;
    el.textContent = message || '';
  }

  function buildForgot() {
    if (forgotGate) return;
    forgotGate = document.createElement('div');
    forgotGate.id = 'nx-forgot-gate';
    forgotGate.setAttribute('role', 'dialog');
    forgotGate.setAttribute('aria-modal', 'true');
    forgotGate.setAttribute('aria-labelledby', 'nx-forgot-title');
    forgotGate.style.cssText = 'position:fixed;inset:0;z-index:1000002;display:flex;align-items:center;' +
      'justify-content:center;padding:16px;box-sizing:border-box;background:rgba(5,5,8,0.9);backdrop-filter:blur(6px);';
    forgotGate.innerHTML =
      '<div class="nx-auth-card" style="width:min(440px,100%);max-height:calc(100vh - 32px);overflow:auto;">' +
        '<div class="nx-auth-brand"><span class="nx-auth-mark" aria-hidden="true">NX</span> Null X</div>' +
        '<h1 id="nx-forgot-title">Reset your password</h1>' +
        '<p class="nx-auth-sub" id="nx-forgot-sub">Enter your username. We will show the recovery questions you saved.</p>' +
        '<form id="nx-forgot-find-form">' +
          '<div class="nx-auth-field"><label for="nx-forgot-user">Username</label>' +
            '<input id="nx-forgot-user" type="text" autocomplete="username" spellcheck="false" placeholder="Your username" maxlength="64" required></div>' +
          '<p class="nx-auth-error" id="nx-forgot-error" role="alert" hidden></p>' +
          '<button type="submit" class="nx-auth-submit">Find my questions</button>' +
        '</form>' +
        '<form id="nx-forgot-reset-form" hidden>' +
          '<div id="nx-forgot-questions" style="display:flex;flex-direction:column;gap:12px;margin-bottom:14px;"></div>' +
          '<div class="nx-auth-field"><label for="nx-forgot-pass">New password</label>' +
            '<span class="nx-auth-pass"><input id="nx-forgot-pass" type="password" autocomplete="new-password" placeholder="New password" minlength="4" required>' +
            '<button type="button" id="nx-forgot-eye" aria-label="Show password">Show</button></span></div>' +
          '<p class="nx-auth-error" id="nx-forgot-error2" role="alert" hidden></p>' +
          '<button type="submit" class="nx-auth-submit">Change my password</button>' +
          '<button type="button" id="nx-forgot-back" style="display:block;margin:10px auto 0;padding:0;border:0;background:none;color:#b98cff;font:inherit;font-size:0.86rem;text-decoration:underline;cursor:pointer;">Back to sign in</button>' +
        '</form>' +
        '<p class="nx-auth-foot" id="nx-forgot-success" hidden style="color:#4ade80;">Password changed. You can sign in now.</p>' +
        '<button type="button" id="nx-forgot-close" style="display:block;margin:16px auto 0;padding:0;border:0;background:none;color:#8d8597;font:inherit;font-size:0.8rem;text-decoration:underline;cursor:pointer;">Close</button>' +
      '</div>';

    gate.appendChild(forgotGate);
    forgotUserEl = byId('nx-forgot-user');
    forgotPassEl = byId('nx-forgot-pass');
    forgotFindForm = byId('nx-forgot-find-form');
    forgotResetForm = byId('nx-forgot-reset-form');
    forgotQuestionsEl = byId('nx-forgot-questions');
    forgotErrorEl = byId('nx-forgot-error');
    forgotError2El = byId('nx-forgot-error2');
    forgotSuccessEl = byId('nx-forgot-success');

    forgotFindForm.addEventListener('submit', function (event) {
      event.preventDefault();
      setForgotError(forgotErrorEl, '');
      var name = String((forgotUserEl && forgotUserEl.value) || '').trim();
      if (!name) {
        setForgotError(forgotErrorEl, 'Enter your username.');
        return;
      }
      var button = forgotFindForm.querySelector('button[type="submit"]');
      if (button) { button.disabled = true; button.textContent = 'Looking\u2026'; }

      api('/security-questions?username=' + encodeURIComponent(name), 'GET').then(function (res) {
        return readJson(res).then(function (data) {
          if (res.status === 404) return { questions: [] };
          if (!res.ok) throw errorFrom(res, data, 'Could not look up that username.');
          return data || {};
        });
      }).then(function (data) {
        var questions = data && Array.isArray(data.questions) ? data.questions.slice(0, 3) : [];
        if (!questions.length) {
          throw new Error('No recovery questions are saved for this account. Sign in, open Profile from the menu, and save your questions first.');
        }
        forgotName = name;
        forgotAnswers = questions;
        forgotQuestionsEl.innerHTML = '';
        questions.forEach(function (question, index) {
          var field = document.createElement('div');
          field.className = 'nx-auth-field';
          var label = document.createElement('label');
          label.textContent = 'Question ' + (index + 1) + ': ' + question;
          var input = document.createElement('input');
          input.type = 'text';
          input.autocomplete = 'off';
          input.spellcheck = false;
          input.placeholder = 'Your answer';
          input.maxLength = 120;
          field.appendChild(label);
          field.appendChild(input);
          forgotQuestionsEl.appendChild(field);
        });
        forgotFindForm.hidden = true;
        forgotResetForm.hidden = false;
        var first = forgotQuestionsEl.querySelector('input');
        if (first) setTimeout(function () { first.focus(); }, 60);
      }).catch(function (err) {
        setForgotError(forgotErrorEl, friendlyError(err));
      }).then(function () {
        if (button) { button.disabled = false; button.textContent = 'Find my questions'; }
      });
    });

    forgotResetForm.addEventListener('submit', function (event) {
      event.preventDefault();
      setForgotError(forgotError2El, '');
      var inputs = forgotQuestionsEl.querySelectorAll('input');
      var answers = [];
      for (var i = 0; i < inputs.length; i++) answers.push(inputs[i].value.trim());
      if (answers.length !== 3 || answers.some(function (answer) { return !answer; })) {
        setForgotError(forgotError2El, 'Answer all three questions.');
        return;
      }
      var newPassword = String((forgotPassEl && forgotPassEl.value) || '');
      if (newPassword.length < 4) {
        setForgotError(forgotError2El, 'Use a password with at least 4 characters.');
        return;
      }
      var button = forgotResetForm.querySelector('button[type="submit"]');
      if (button) { button.disabled = true; button.textContent = 'Changing\u2026'; }

      Promise.all(answers.map(function (answer) { return recoveryHash(forgotName, answer); })).then(function (hashes) {
        return sha256Hex(newPassword).then(function (hash) {
          return api('/security-reset', 'POST', {
            username: forgotName,
            answers: hashes,
            password: hash
          });
        });
      }).then(function (res) {
        return readJson(res).then(function (data) {
          if (!res.ok) {
            if (res.status === 401) throw new Error('One or more answers are wrong. Try again.');
            if (res.status === 429) throw new Error('Too many tries. Wait a few minutes and try again.');
            throw errorFrom(res, data, 'Could not change that password.');
          }
          clearSession();
          forgotFindForm.hidden = true;
          forgotResetForm.hidden = true;
          if (forgotSuccessEl) forgotSuccessEl.hidden = false;
          if (userEl) userEl.value = forgotName;
          if (passEl) passEl.value = '';
          setMode('signin');
          showForm();
          setError('Password changed. Sign in with your new password.', true);
          setTimeout(closeForgot, 2200);
        });
      }).catch(function (err) {
        setForgotError(forgotError2El, friendlyError(err));
      }).then(function () {
        if (button) { button.disabled = false; button.textContent = 'Change my password'; }
      });
    });

    byId('nx-forgot-back').addEventListener('click', function () {
      forgotResetForm.hidden = true;
      forgotFindForm.hidden = false;
      setForgotError(forgotErrorEl, '');
      setForgotError(forgotError2El, '');
    });
    byId('nx-forgot-close').addEventListener('click', closeForgot);
    byId('nx-forgot-eye').addEventListener('click', function () {
      var show = forgotPassEl.type === 'password';
      forgotPassEl.type = show ? 'text' : 'password';
      this.textContent = show ? 'Hide' : 'Show';
    });
  }

  function openForgot() {
    buildForgot();
    forgotFindForm.hidden = false;
    forgotResetForm.hidden = true;
    forgotGate.hidden = false;
    if (forgotSuccessEl) forgotSuccessEl.hidden = true;
    if (forgotQuestionsEl) forgotQuestionsEl.innerHTML = '';
    setForgotError(forgotErrorEl, '');
    setForgotError(forgotError2El, '');
    if (forgotPassEl) forgotPassEl.value = '';
    if (forgotUserEl && !forgotUserEl.value) {
      forgotUserEl.value = String((userEl && userEl.value) || '').trim();
    }
    setTimeout(function () {
      try { if (forgotUserEl) forgotUserEl.focus(); } catch (e) { /* ignore */ }
    }, 60);
  }

  function closeForgot() {
    if (forgotGate) forgotGate.hidden = true;
    setForgotError(forgotErrorEl, '');
    setForgotError(forgotError2El, '');
  }

  /* Sign-in is off: open the page at once, keep the game door open, and send
     old sign-in redirects back to the page the visitor wanted. */
  function bootWithSignInOff() {
    setLocked(false);

    if (gate) {
      gate.hidden = true;
      gate.classList.add('is-done');
      gate.setAttribute('aria-hidden', 'true');
    }

    function hideSignInControls() {
      var button = byId('signInBtn');
      if (button) {
        button.hidden = true;
        button.style.setProperty('display', 'none', 'important');
      }
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', hideSignInControls);
    } else {
      hideSignInControls();
    }

    var markerReady = setGameMarker(true);

    /* A sign-in page goes straight back to the site. loginPageDestination()
       checks the target and never returns a sign-in page, so this cannot loop. */
    var pageTarget = loginPageDestination();
    if (pageTarget) {
      window.location.replace(pageTarget);
      return;
    }

    /* An old sign-in redirect goes on to the game the visitor wanted. Skip the
       same hop for five seconds only, so an old cached worker cannot make a
       loop while a later click on the same link still works. */
    var gameTarget = nextGameTarget();
    if (!gameTarget) return;
    var hopBlocked = false;
    try {
      var lastHop = JSON.parse(sessionStorage.getItem('nx_signin_off_hop') || 'null');
      if (lastHop && lastHop.target === gameTarget && Date.now() - lastHop.time < 5000) hopBlocked = true;
      sessionStorage.setItem('nx_signin_off_hop', JSON.stringify({ target: gameTarget, time: Date.now() }));
    } catch (e) { /* ignore */ }
    if (!hopBlocked) {
      markerReady.then(function () { window.location.replace(gameTarget); });
    }
  }

  function boot() {
    if (booted) return;
    booted = true;

    gate = byId(GATE_ID);
    if (!SIGN_IN_ON) {
      bootWithSignInOff();
      return;
    }
    if (!gate) return;

    bind();
    setLocked(true);
    ['click', 'mousedown', 'touchstart', 'keydown', 'keypress'].forEach(function (type) {
      document.addEventListener(type, blockLockedEvent, true);
    });

    var session = storedSession();
    if (session && readCredentials()) {
      showLoading();
      validateSession(session);
      return;
    }
    if (session) clearSession();

    showForm();
  }

  function openGate(message) {
    if (currentUser) return true;
    setLocked(true);
    if (!gate) return false;

    gate.hidden = false;
    gate.classList.remove('is-done');
    gate.setAttribute('aria-hidden', 'false');
    showForm();
    if (message) setText(subEl, message);

    if (window.innerWidth > 720) {
      setTimeout(function () {
        try { if (userEl) userEl.focus(); } catch (e) { /* ignore */ }
      }, 60);
    }
    return false;
  }

  window.NXAuth = {
    open: function (message) {
      if (!SIGN_IN_ON) return true;
      return openGate(message);
    },
    requireSignIn: function (message) {
      if (!SIGN_IN_ON) return true;
      return openGate(message);
    },
    signOut: function () {
      if (!SIGN_IN_ON) return;
      signOut();
    },
    isSignedIn: function () { return SIGN_IN_ON ? !!currentUser : true; },
    getUser: function () { return currentUser; },
    isReady: function () { return booted; },
    showError: function (message) {
      if (!SIGN_IN_ON) return;
      showRetry(message);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
