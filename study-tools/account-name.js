/*
 * @handle helper for the sign-in card.
 *
 * The main auth script (study-tools/account-gate.js) already creates an account and signs
 * in. This small add-on adds two things the site needs:
 *
 *   1. A "Create account" field where the new member picks their own @handle.
 *      The handle is checked before the account is made, then saved on the
 *      new account right after sign-up.
 *   2. A prompt for older accounts that have no @handle yet. They cannot use
 *      the site until they pick one.
 *
 * Handles follow the same rule as usernames: one exact name per account,
 * ignoring capital letters. A different name such as @Mango2 is allowed.
 */
(function () {
  'use strict';

  var API = 'https://apithingy.jlsniperelite4.workers.dev';
  var HANDLE_PATTERN = /^[A-Za-z0-9._-]{3,22}$/;
  var PENDING_KEY = 'nx_pending_handle';

  var fieldEl = null;
  var fieldInput = null;
  var fieldError = null;
  var wasVisible = false;
  var allowSubmit = false;
  var checking = false;

  var promptEl = null;
  var promptInput = null;
  var promptError = null;
  var promptForm = null;
  var promptButton = null;
  var promptAccount = null;

  function byId(id) {
    return document.getElementById(id);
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

  function token() {
    return storageGet('nx_token') || storageGet('nxChatToken');
  }

  function signedName() {
    return storageGet('chatUser').trim();
  }

  function normalize(value) {
    var text = String(value || '').trim().replace(/^@+/, '');
    return text ? '@' + text : '';
  }

  function validHandle(handle) {
    return HANDLE_PATTERN.test(String(handle || '').replace(/^@/, ''));
  }

  function readJson(res) {
    return res.json().catch(function () { return {}; });
  }

  function api(path, method, body) {
    var options = { method: method || 'GET' };
    var headers = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    var pass = token();
    if (pass) headers.Authorization = 'Bearer ' + pass;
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

  function pendingHandle() {
    try {
      var value = JSON.parse(storageGet(PENDING_KEY) || 'null');
      if (!value || !value.u || !value.h) return null;
      return value;
    } catch (e) {
      return null;
    }
  }

  // ---------------------------------------------------------------- sign-up

  function isSignup() {
    var tab = document.querySelector('.nx-auth-tabs button.is-active');
    return !!tab && tab.getAttribute('data-mode') === 'signup';
  }

  function suggestHandle() {
    var userEl = byId('nx-auth-user');
    if (!fieldInput || !userEl) return;
    if (fieldInput.getAttribute('data-touched') === '1') return;
    var typed = String(userEl.value || '').trim();
    fieldInput.value = typed
      ? '@' + typed.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 14)
      : '';
  }

  function syncVisibility() {
    if (!fieldEl) return;
    var show = isSignup();
    fieldEl.hidden = !show;
    if (show && !wasVisible) {
      // Only a fresh view of the sign-up form starts from the username. A
      // handle the member typed stays even when the username changes.
      fieldInput.removeAttribute('data-touched');
      suggestHandle();
    }
    wasVisible = show;
  }

  function setFieldError(message) {
    if (!fieldError) return;
    fieldError.hidden = !message;
    fieldError.textContent = message || '';
  }

  function buildField() {
    var form = byId('nx-auth-form');
    if (!form || fieldEl) return;

    fieldEl = document.createElement('div');
    fieldEl.className = 'nx-auth-field';
    fieldEl.id = 'nx-handle-field';
    fieldEl.hidden = true;
    fieldEl.innerHTML =
      '<label for="nx-handle-input">@handle</label>' +
      '<input id="nx-handle-input" type="text" autocomplete="off" spellcheck="false" placeholder="@yourhandle" maxlength="23">' +
      '<p class="nx-auth-hint" style="margin:6px 0 0;">The name people see in chat. It must be different from every other @handle.</p>' +
      '<p class="nx-auth-error" id="nx-handle-field-error" role="alert" hidden></p>';

    var userEl = byId('nx-auth-user');
    var anchor = userEl && userEl.parentNode;
    if (anchor && anchor.parentNode === form) form.insertBefore(fieldEl, anchor.nextSibling);
    else form.insertBefore(fieldEl, form.firstChild);

    fieldInput = byId('nx-handle-input');
    fieldError = byId('nx-handle-field-error');

    fieldInput.addEventListener('input', function () {
      fieldInput.setAttribute('data-touched', '1');
      setFieldError('');
    });
    if (userEl) {
      userEl.addEventListener('input', function () {
        if (fieldInput.getAttribute('data-touched') === '1') return;
        suggestHandle();
      });
    }
    syncVisibility();
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    var tab = target && target.closest ? target.closest('.nx-auth-tabs button') : null;
    if (!tab) return;
    setTimeout(syncVisibility, 30);
  }, true);

  // Run before the auth script's own submit handler so a taken @handle never
  // reaches the server as a half-made account.
  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.id !== 'nx-auth-form' || !isSignup()) return;

    var userEl = byId('nx-auth-user');
    var name = String((userEl && userEl.value) || '').trim();
    var passEl = byId('nx-auth-password');
    var pass = String((passEl && passEl.value) || '');
    if (!HANDLE_PATTERN.test(name) || pass.length < 4) return;

    if (allowSubmit) {
      allowSubmit = false;
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    var handle = normalize(fieldInput && fieldInput.value);
    if (!validHandle(handle)) {
      setFieldError('Use 3 to 22 letters, numbers, dots, dashes or underscores.');
      if (fieldInput) fieldInput.focus();
      return;
    }
    setFieldError('');

    var button = byId('nx-auth-submit');
    if (button) { button.disabled = true; button.textContent = 'Checking\u2026'; }

    api('/users?handler=' + encodeURIComponent(handle)).then(function (res) {
      if (res.status === 200) throw new Error('taken');
      if (res.status !== 404) throw new Error('check');
      storageSet(PENDING_KEY, JSON.stringify({ u: name, h: handle }));
      allowSubmit = true;
      if (form.requestSubmit) form.requestSubmit();
      else form.submit();
    }).catch(function (err) {
      setFieldError(err && err.message === 'taken'
        ? 'That @handle is already taken. Try another one.'
        : 'Could not check that @handle. Try again.');
      if (button) { button.disabled = false; button.textContent = 'Create account'; }
    });
  }, true);

  // ---------------------------------------------------------------- prompt

  function buildPrompt() {
    if (promptEl) return;
    promptEl = document.createElement('div');
    promptEl.id = 'nx-handle-prompt';
    promptEl.setAttribute('role', 'dialog');
    promptEl.setAttribute('aria-modal', 'true');
    promptEl.setAttribute('aria-labelledby', 'nx-handle-title');
    promptEl.style.cssText = 'position:fixed;inset:0;z-index:1000005;display:flex;align-items:center;' +
      'justify-content:center;padding:16px;box-sizing:border-box;background:rgba(5,5,8,0.92);backdrop-filter:blur(6px);';
    promptEl.innerHTML =
      '<div class="nx-auth-card" style="width:min(440px,100%);max-height:calc(100vh - 32px);overflow:auto;">' +
        '<div class="nx-auth-brand"><span class="nx-auth-mark" aria-hidden="true">NX</span> Null X</div>' +
        '<h1 id="nx-handle-title">Choose your @handle</h1>' +
        '<p class="nx-auth-sub">Your account does not have a @handle yet. Pick one to continue. People will see this name in chat.</p>' +
        '<form id="nx-handle-form">' +
          '<div class="nx-auth-field"><label for="nx-handle-prompt-input">@handle</label>' +
            '<input id="nx-handle-prompt-input" type="text" autocomplete="off" spellcheck="false" placeholder="@yourhandle" maxlength="23" required></div>' +
          '<p class="nx-auth-error" id="nx-handle-prompt-error" role="alert" hidden></p>' +
          '<button type="submit" class="nx-auth-submit" id="nx-handle-prompt-submit">Save handle</button>' +
        '</form>' +
        '<button type="button" id="nx-handle-signout" style="display:block;margin:12px auto 0;padding:0;border:0;background:none;color:#8d8597;font:inherit;font-size:0.8rem;text-decoration:underline;cursor:pointer;">Sign out</button>' +
      '</div>';
    document.body.appendChild(promptEl);

    promptInput = byId('nx-handle-prompt-input');
    promptError = byId('nx-handle-prompt-error');
    promptForm = byId('nx-handle-form');
    promptButton = byId('nx-handle-prompt-submit');

    promptForm.addEventListener('submit', function (event) {
      event.preventDefault();
      savePromptHandle();
    });
    byId('nx-handle-signout').addEventListener('click', function () {
      ['chatUser', 'nx_token', 'nxChatToken', 'nxChatTokenExp', 'nxChatTokenUser', 'nxChatLogin', 'nx_is_admin', 'nxChatLegacy']
        .forEach(storageRemove);
      window.location.reload();
    });
  }

  function setPromptError(message) {
    if (!promptError) return;
    promptError.hidden = !message;
    promptError.textContent = message || '';
  }

  function openPrompt(row, message) {
    buildPrompt();
    promptAccount = row || promptAccount;
    promptEl.hidden = false;
    setPromptError(message || '');
    if (promptInput) {
      promptInput.value = '';
      setTimeout(function () {
        try { promptInput.focus(); } catch (e) { /* ignore */ }
      }, 80);
    }
  }

  function closePrompt() {
    if (promptEl) promptEl.hidden = true;
    setPromptError('');
  }

  function savePromptHandle() {
    var handle = normalize(promptInput && promptInput.value);
    if (!validHandle(handle)) {
      setPromptError('Use 3 to 22 letters, numbers, dots, dashes or underscores.');
      return;
    }
    if (!promptAccount || promptAccount.id == null) {
      setPromptError('Could not load your account. Reload the page.');
      return;
    }
    if (!token()) {
      setPromptError('Your sign-in expired. Sign out and sign in again.');
      return;
    }

    if (promptButton) { promptButton.disabled = true; promptButton.textContent = 'Saving\u2026'; }
    api('/users', 'PATCH', { id: promptAccount.id, handler: handle }).then(function (res) {
      return readJson(res).then(function (data) {
        if (res.ok) {
          storageRemove(PENDING_KEY);
          closePrompt();
          return;
        }
        var code = data && data.code;
        if (code === 'handler_taken') throw new Error('That @handle is already taken. Try another one.');
        if (code === 'invalid_handler') throw new Error('Use 3 to 22 letters, numbers, dots, dashes or underscores.');
        throw new Error('Could not save that @handle. Try again.');
      });
    }).catch(function (err) {
      setPromptError(String((err && err.message) || 'Could not save that @handle. Try again.'));
    }).then(function () {
      if (promptButton) { promptButton.disabled = false; promptButton.textContent = 'Save handle'; }
    });
  }

  // ---------------------------------------------------------------- account

  function handlerValue(row) {
    var value = row && row.handler;
    if (!value || typeof value === 'object') return '';
    return String(value).trim();
  }

  function applyPending(row, name) {
    var pending = pendingHandle();
    if (!pending) return false;
    if (String(pending.u).toLowerCase() !== String(name).toLowerCase()) return false;

    if (handlerValue(row).toLowerCase() === String(pending.h).toLowerCase()) {
      storageRemove(PENDING_KEY);
      return false;
    }

    api('/users', 'PATCH', { id: row.id, handler: pending.h }).then(function (res) {
      return readJson(res).then(function (data) {
        storageRemove(PENDING_KEY);
        if (res.ok) return;
        if (data && data.code === 'handler_taken') {
          openPrompt(row, 'That @handle was already taken. Pick another one.');
        } else {
          openPrompt(row, 'Your @handle was not saved. Pick one to continue.');
        }
      });
    }).catch(function () {
      storageRemove(PENDING_KEY);
    });
    return true;
  }

  function checkAccount(validatedName) {
    var name = String(validatedName || '').trim() || signedName();
    if (!name || checking) return;
    checking = true;

    api('/users?username=' + encodeURIComponent(name)).then(function (res) {
      if (!res.ok) return null;
      return readJson(res);
    }).then(function (row) {
      if (!row || row.id == null) return;
      // A prompt for a different account is stale. Close it before this one.
      if (promptEl && !promptEl.hidden && promptAccount &&
          String(promptAccount.username || '').toLowerCase() !== name.toLowerCase()) {
        closePrompt();
      }
      if (applyPending(row, name)) return;
      if (handlerValue(row)) {
        if (promptEl && !promptEl.hidden) closePrompt();
        return;
      }
      openPrompt(row, '');
    }).catch(function () { /* ignore */ }).then(function () {
      checking = false;
    });
  }

  document.addEventListener('nx-auth-ready', function (event) {
    var user = event && event.detail && event.detail.user;
    setTimeout(function () {
      checkAccount(user && user.username);
    }, 30);
  });

  function boot() {
    buildField();
    // Only ask for a handle after the sign-in gate has checked the session.
    // An old or expired token must not open the prompt on its own.
    var auth = window.NXAuth;
    var user = auth && typeof auth.getUser === 'function' ? auth.getUser() : null;
    if (user && user.username) checkAccount(user.username);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
