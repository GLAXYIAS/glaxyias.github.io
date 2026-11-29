/*
 * Null_X chat sign-in pass
 *
 * The chat service now refuses to hand over private messages unless the
 * request carries a pass that it gives out at sign-in. The site never asked
 * for one, so the PM panel stayed empty for everybody.
 *
 * BAN/guard.js already knows how to attach a pass stored under `nx_token`, it
 * was just never filled in. This file fills that key in at sign-in and renews
 * it in the background, and also adds the header itself as a safety net. If
 * there is no pass at all, the PM panel shows a short "sign in again" note
 * instead of an empty list that never fills.
 */
(function () {
  'use strict';
  if (window.__nxChatAuth) return;
  window.__nxChatAuth = true;

  var API = 'https://apithingy.jlsniperelite4.workers.dev';
  var TOKEN_KEY = 'nxChatToken';
  var SITE_TOKEN_KEY = 'nx_token';
  var EXP_KEY = 'nxChatTokenExp';
  var USER_KEY = 'nxChatTokenUser';
  var CRED_KEY = 'nxChatLogin';
  var nativeFetch = window.fetch;

  function readJSON(text) {
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  function decodeBase64(text) {
    try {
      var binary = atob(text);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    } catch (e) { return ''; }
  }

  function expFromToken(token) {
    try {
      var part = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
      while (part.length % 4) part += '=';
      var payload = readJSON(decodeBase64(part));
      return (payload && payload.e) || 0;
    } catch (e) { return 0; }
  }

  function clearPass() {
    [TOKEN_KEY, SITE_TOKEN_KEY, EXP_KEY, USER_KEY, CRED_KEY].forEach(function (key) {
      try { localStorage.removeItem(key); } catch (e) {}
    });
  }

  function rememberPass(data) {
    if (!data || !data.token) return '';
    try {
      localStorage.setItem(TOKEN_KEY, data.token);
      // The site's own helper (BAN/guard.js) reads this one.
      localStorage.setItem(SITE_TOKEN_KEY, data.token);
      localStorage.setItem(EXP_KEY, String(expFromToken(data.token)));
      if (data.user && data.user.username) localStorage.setItem(USER_KEY, data.user.username);
    } catch (e) {}
    return data.token;
  }

  function currentToken() {
    var token = '';
    try {
      token = localStorage.getItem(TOKEN_KEY) || localStorage.getItem(SITE_TOKEN_KEY) || '';
    } catch (e) { return ''; }
    if (!token) return '';
    var who = localStorage.getItem(USER_KEY) || '';
    var chatUser = localStorage.getItem('chatUser') || '';
    if (who && chatUser && who.toLowerCase() !== chatUser.toLowerCase()) {
      clearPass();   // someone else signed in on this browser since
      return '';
    }
    var exp = Number(localStorage.getItem(EXP_KEY) || 0) || expFromToken(token);
    if (exp && Date.now() > exp - 60000) return '';
    return token;
  }

  function sha256(text) {
    if (!(window.crypto && window.crypto.subtle)) return Promise.resolve('');
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buffer) {
      var bytes = new Uint8Array(buffer);
      var out = '';
      for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
      return out;
    });
  }

  function canonicalName(name) {
    var lookup = name.charAt(0) === '@'
      ? '/users?handler=' + encodeURIComponent(name)
      : '/users?username=' + encodeURIComponent(name);
    return nativeFetch(API + lookup, { headers: { 'Content-Type': 'application/json' } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data) return '';
        var user = data.user || (Array.isArray(data.users) ? data.users[0] : data);
        return (user && user.username) ? user.username : '';
      })
      .catch(function () { return ''; });
  }

  function tradePassword(name, password) {
    return canonicalName(name).then(function (username) {
      var who = username || String(name).replace(/^@/, '');
      return sha256(password).then(function (hash) {
        return nativeFetch(API + '/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: who, password: hash })
        }).then(function (res) { return res.ok ? res.json() : null; })
          .then(function (data) {
            if (!data || !data.token) return false;
            rememberPass(data);
            try { localStorage.setItem(CRED_KEY, JSON.stringify({ u: who, h: hash })); } catch (e) {}
            return true;
          });
      });
    }).catch(function () { return false; });
  }

  var refreshing = null;
  function renew() {
    if (refreshing) return refreshing;
    var cred = readJSON(localStorage.getItem(CRED_KEY) || '');
    if (!cred || !cred.u || !cred.h) return Promise.resolve(false);
    var chatUser = localStorage.getItem('chatUser') || '';
    if (chatUser && cred.u.toLowerCase() !== chatUser.toLowerCase()) return Promise.resolve(false);
    refreshing = nativeFetch(API + '/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: cred.u, password: cred.h })
    }).then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) { return !!(data && rememberPass(data)); })
      .catch(function () { return false; })
      .then(function (ok) { refreshing = null; return ok; });
    return refreshing;
  }

  window.nxChatAuth = { token: currentToken, renew: renew, signIn: tradePassword };

  function withPass(input, init, token) {
    if (!token) return nativeFetch.call(window, input, init);
    var options = Object.assign({}, init || {});
    var headers = new Headers((init && init.headers) || {});
    if (!headers.has('Authorization')) headers.set('Authorization', 'Bearer ' + token);
    options.headers = headers;
    return nativeFetch.call(window, input, options);
  }

  function showPmHint() {
    if (document.getElementById('nx-pm-signin')) return;
    var layout = document.querySelector('.pm-layout');
    var list = document.getElementById('pm-convo-list');
    var host = (layout && layout.parentElement) || (list && list.parentElement);
    if (!host) return;
    var box = document.createElement('div');
    box.id = 'nx-pm-signin';
    box.style.cssText = 'margin:10px 0 0;padding:10px 12px;border:1px solid var(--accent, #e07a00);border-radius:8px;background:rgba(224,122,0,0.12);color:var(--text-main, #fff);font-size:13px;';
    box.innerHTML = 'Your messages need a fresh sign-in. <a href="/Login/login.html" style="color:var(--accent, #e07a00);text-decoration:underline;font-weight:600;">Sign in again</a> and they will load.';
    if (layout && layout.parentElement) layout.parentElement.insertBefore(box, layout);
    else host.insertBefore(box, host.firstChild);
  }

  if (typeof nativeFetch === 'function') {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.indexOf(API) === -1) return nativeFetch.apply(window, arguments);

      var wantsPass = url.indexOf('/private-messages') !== -1;
      var token = currentToken();
      if (token) {
        var sent = wantsPass ? withPass(input, init, token) : nativeFetch.apply(window, arguments);
        return Promise.resolve(sent).then(function (res) {
          if (wantsPass && res && (res.status === 401 || res.status === 403)) showPmHint();
          return res;
        });
      }
      if (!wantsPass) return nativeFetch.apply(window, arguments);
      return renew()
        .then(function (ok) { return withPass(input, init, ok ? currentToken() : ''); })
        .then(function (res) {
          if (res && (res.status === 401 || res.status === 403)) showPmHint();
          return res;
        });
    };
  }

  // Trade the typed password for a pass at sign-in and at sign-up.
  if (/^\/Login\//i.test(location.pathname)) {
    document.addEventListener('submit', function (event) {
      var form = event.target;
      if (!form || String(form.tagName).toLowerCase() !== 'form') return;
      var nameField = document.getElementById('username');
      var passField = document.getElementById('password');
      if (!nameField || !passField) return;
      var name = String(nameField.value || '').trim();
      var pass = String(passField.value || '');
      if (!name || !pass) return;
      var attempt = 0;
      (function tryIt() {
        tradePassword(name, pass).then(function (ok) {
          // A brand-new account may not exist yet when the form is sent.
          if (!ok && ++attempt < 6) setTimeout(tryIt, 1200);
        });
      })();
    }, true);
  }

  if (/\/chat\//i.test(location.pathname)) {
    if (!currentToken()) renew();
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(function () {
        if (!currentToken() && !readJSON(localStorage.getItem(CRED_KEY) || '')) showPmHint();
      }, 2000);
    });
  }
})();
