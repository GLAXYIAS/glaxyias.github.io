/*
 * NULL X account gate
 * --------------------------------------------------------------------------
 * Puts a real email/password account in front of the site. Accounts live in
 * the project's own Supabase auth instance; the browser only ever gets the
 * public publishable key.
 *
 * The gate is a convenience wall, not server security: GitHub Pages serves
 * static files, so someone who knows a direct game file URL can still open it.
 * The home page, chat, and every game launched from the site go through it.
 */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://sczkzwfcpmngwglbydmu.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_ijmYXVFicIatAu2DmHxQ0Q_eHtw6Dv-';
  var GATE_ID = 'nx-auth-gate';

  var gate = null;
  var loadingEl = null;
  var panelEl = null;
  var retryEl = null;
  var retryTextEl = null;
  var formEl = null;
  var emailEl = null;
  var passEl = null;
  var eyeEl = null;
  var errorEl = null;
  var hintEl = null;
  var submitEl = null;
  var titleEl = null;
  var subEl = null;
  var tabEls = [];

  var client = null;
  var currentUser = null;
  var mode = 'signin';
  var busy = false;
  var booted = false;

  document.documentElement.classList.add('nx-auth-locked');

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(el, value) {
    if (el) el.textContent = value;
  }

  function setLocked(locked) {
    document.documentElement.classList.toggle('nx-auth-locked', !!locked);
  }

  // A door marker for the /Games/ guard in ad-sw.js. It is not the account
  // itself; the real session stays with Supabase. Cache API is used because a
  // worker cannot read localStorage and browsers hide cookies from its requests.
  // A signed-in visitor gets a timestamp; a signed-out visitor gets "0", which
  // keeps the cache present but tells the worker the door is still shut.
  var GAME_GUARD_CACHE = 'nx-auth-gate-v1';
  var GAME_GUARD_MARKER = '/__nx_auth_marker__';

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
      if (next.indexOf('/Games/') !== 0) return '';
      if (next.indexOf('..') !== -1) return '';
      return next;
    } catch (e) {
      return '';
    }
  }


  // Keep the page behind the gate out of the tab order and away from screen
  // readers, without clobbering aria-hidden values the site already uses.
  // While the gate is up, keep site shortcuts and stray background clicks from
  // starting a game behind it. Events inside the sign-in card still work.
  function blockLockedEvent(event) {
    if (!document.documentElement.classList.contains('nx-auth-locked')) return;
    if (gate && event.target && gate.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
  }

  function setBackgroundInert(on) {
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (!el || el === gate) return;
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
        ? (mode === 'signup' ? 'Creating account…' : 'Signing in…')
        : (mode === 'signup' ? 'Create account' : 'Sign in');
    }
    if (emailEl) emailEl.disabled = busy;
    if (passEl) passEl.disabled = busy;
    if (eyeEl) eyeEl.disabled = busy;
    tabEls.forEach(function (tab) { tab.disabled = busy; });
  }

  function setMode(next) {
    if (busy) return;
    mode = next === 'signup' ? 'signup' : 'signin';

    tabEls.forEach(function (tab) {
      var active = tab.getAttribute('data-mode') === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });

    setText(titleEl, mode === 'signup' ? 'Create your account' : 'Sign in to play');
    setText(subEl, mode === 'signup'
      ? 'It takes a few seconds. Use an email and a password — no email confirmation needed.'
      : 'Games and chat are for members only. Sign in to keep playing.');
    if (hintEl) hintEl.hidden = mode !== 'signup';
    if (passEl) passEl.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    setError('');
    setBusy(false);
  }

  function showLoading() {
    if (loadingEl) loadingEl.hidden = false;
    if (panelEl) panelEl.hidden = true;
    if (retryEl) retryEl.hidden = true;
    setBackgroundInert(true);
  }

  function showForm() {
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
    var message = String(
      (err && (err.message || err.error_description || err.msg)) || ''
    );
    var code = String((err && (err.code || err.error_code)) || '');

    if (/invalid login credentials/i.test(message)) {
      return 'That email and password do not match. Try again.';
    }
    if (/email not confirmed/i.test(message)) {
      return 'This account still needs email confirmation.';
    }
    if (/user already registered/i.test(message) || code === 'user_already_exists') {
      return 'That email already has an account. Sign in instead.';
    }
    if (/password should be at least|password.*(length|characters)/i.test(message)) {
      return 'Use a password with at least 6 characters.';
    }
    if (/rate limit|too many|over_email_send_rate_limit/i.test(message) || /rate_limit/i.test(code)) {
      return 'Too many tries. Wait a minute and try again.';
    }
    if (/invalid email|email address.*invalid/i.test(message) || /email_address_invalid/i.test(code)) {
      return 'That email address does not look right.';
    }
    if (/signup.*disabled|signups.*disabled/i.test(message)) {
      return 'New accounts are turned off right now.';
    }
    if (/failed to fetch|network|fetch|load failed/i.test(message) || /network/i.test(code)) {
      return 'No connection to the sign-in server. Check your internet and try again.';
    }
    return message || 'Something went wrong. Try again.';
  }

  function shortName(email) {
    var name = String(email || '').split('@')[0].trim();
    if (!name) name = 'Member';
    if (name.length > 14) name = name.slice(0, 13) + '…';
    return name;
  }

  function injectAccountCard(email) {
    var settings = byId('settings-view');
    if (!settings || byId('nx-auth-account-card')) return;

    var card = document.createElement('div');
    card.className = 'settings-card';
    card.id = 'nx-auth-account-card';

    var heading = document.createElement('h3');
    heading.textContent = 'Account';

    var line = document.createElement('p');
    line.className = 'settings-desc';
    line.textContent = 'Signed in as ' + email + '.';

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
    var email = user.email || 'member';

    function paint() {
      var label = byId('signInBtnLabel');
      var button = byId('signInBtn');
      if (label) label.textContent = shortName(email);
      if (button) {
        button.title = 'Signed in as ' + email + ' — click to sign out';
        button.setAttribute('data-nx-auth', 'in');
      }
      var welcome = byId('welcome-text');
      if (welcome) {
        var current = String(welcome.textContent || '').trim();
        if (/^hello,?(\s+guest)?$/i.test(current)) {
          welcome.textContent = 'Hello, ' + shortName(email);
        }
      }
      injectAccountCard(email);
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
    var markerReady = setGameMarker(true);

    var nextGame = nextGameTarget();
    markerReady.then(function (markerOk) {
      if (!markerOk) {
        try {
          window.alert('You are signed in, but this browser is blocking the storage games need. Allow site data for this site, then reload.');
        } catch (e) { /* ignore */ }
        return;
      }
      if (nextGame) {
        setTimeout(function () { window.location.replace(nextGame); }, quiet ? 20 : 300);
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

    function finish() {
      currentUser = null;
      setGameMarker(false).then(function () {
        try {
          ['chatUser', 'nx_token', 'nxChatToken', 'nxChatTokenExp', 'nxChatTokenUser', 'nxChatLogin'].forEach(function (key) {
            localStorage.removeItem(key);
          });
        } catch (e) { /* ignore */ }
        try {
          Object.keys(localStorage).forEach(function (key) {
            if (/^sb-.*-auth-token$/.test(key)) localStorage.removeItem(key);
          });
        } catch (e) { /* ignore */ }
        window.location.reload();
      });
    }

    if (!client) {
      finish();
      return;
    }
    client.auth.signOut({ scope: 'local' }).then(finish).catch(finish);
  }

  function submit() {
    if (busy) return;
    setError('');

    var email = String((emailEl && emailEl.value) || '').trim();
    var password = String((passEl && passEl.value) || '');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address.');
      if (emailEl) emailEl.focus();
      return;
    }
    if (password.length < 6) {
      setError('Use a password with at least 6 characters.');
      if (passEl) passEl.focus();
      return;
    }
    if (!client) {
      showRetry('The sign-in service is not ready.');
      return;
    }

    setBusy(true);

    var request = mode === 'signup'
      ? client.auth.signUp({ email: email, password: password })
      : client.auth.signInWithPassword({ email: email, password: password });

    request.then(function (res) {
      if (res && res.error) {
        setBusy(false);
        setError(friendlyError(res.error));
        return;
      }

      var data = (res && res.data) || {};

      if (mode === 'signup' && !data.session) {
        setBusy(false);
        var alreadyThere = data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0;
        setMode('signin');
        if (alreadyThere) {
          setError('That email already has an account. Sign in instead.');
        } else {
          setError('Account created. Sign in with your new password.', true);
        }
        return;
      }

      if (data.session && data.user) {
        unlock(data.user);
        return;
      }

      setBusy(false);
      setMode('signin');
      setError('The account was created, but sign-in did not finish. Try signing in.');
    }).catch(function () {
      setBusy(false);
      setError('No connection to the sign-in server. Check your internet and try again.');
    });
  }

  function bind() {
    formEl = byId('nx-auth-form');
    emailEl = byId('nx-auth-email');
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

    if (emailEl && passEl) {
      emailEl.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          passEl.focus();
        }
      });
    }
  }

  function boot() {
    if (booted) return;
    booted = true;

    gate = byId(GATE_ID);
    if (!gate) return;

    bind();
    showLoading();
    setLocked(true);
    ['click', 'mousedown', 'touchstart', 'keydown', 'keypress'].forEach(function (type) {
      document.addEventListener(type, blockLockedEvent, true);
    });

    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      showRetry('The sign-in library did not load. Check your connection and try again.');
      return;
    }

    try {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      });
    } catch (e) {
      showRetry('The sign-in library could not start. Refresh the page and try again.');
      return;
    }

    var slowTimer = setTimeout(function () {
      if (!currentUser) {
        showRetry('Sign-in is taking too long. Check your internet and try again.');
      }
    }, 12000);

    client.auth.getSession().then(function (res) {
      if (res && res.error) {
        clearTimeout(slowTimer);
        showRetry('We could not check your sign-in. Try again.');
        return;
      }
      var session = res && res.data && res.data.session;
      if (!session || !session.user) {
        clearTimeout(slowTimer);
        if (!currentUser) showForm();
        return;
      }
      // getSession trusts the token saved in this browser, even if the account
      // was deleted or the token was revoked. getUser asks the server, so an
      // old browser copy cannot keep a removed account inside the gate.
      return client.auth.getUser().then(function (check) {
        clearTimeout(slowTimer);
        if (check && check.error) {
          var status = Number(check.error.status || 0);
          if (status === 401 || status === 403) {
            return client.auth.signOut({ scope: 'local' }).then(function () {
              currentUser = null;
              showForm();
            }).catch(function () {
              currentUser = null;
              showForm();
            });
          }
          showRetry('We could not check your sign-in. Check your internet and try again.');
          return;
        }
        if (check && check.data && check.data.user) {
          unlock(check.data.user, true);
          return;
        }
        showForm();
      }).catch(function () {
        clearTimeout(slowTimer);
        showRetry('We could not check your sign-in. Check your internet and try again.');
      });
    }).catch(function () {
      clearTimeout(slowTimer);
      showRetry('We could not reach the sign-in server. Check your internet and try again.');
    });

    client.auth.onAuthStateChange(function (event, session) {
      if (event === 'SIGNED_OUT') {
        currentUser = null;
        mode = 'signin';
        showForm();
        return;
      }
      // The first session is checked with getUser in the getSession chain
      // above; unlocking here would skip that server check.
      if (event === 'INITIAL_SESSION') return;
      if (session && session.user) {
        unlock(session.user, false);
      }
    });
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
        try { if (emailEl) emailEl.focus(); } catch (e) { /* ignore */ }
      }, 60);
    }
    return false;
  }

  window.NXAuth = {
    open: openGate,
    requireSignIn: openGate,
    signOut: signOut,
    isSignedIn: function () { return !!currentUser; },
    getUser: function () { return currentUser; },
    isReady: function () { return booted; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
