/**
 * Auto-Save System for Null_X
 * Handles importing and exporting game saves to/from Turso database
 * Uses Cloudflare Worker proxy to communicate with the API.
 *
 * Game saves are stored under many different localStorage keys (for example
 * "/lessons/psychology-recap-17b183/index.html:mySave"), not just keys starting with
 * "game_save_". This file collects every key except account/session secrets
 * and the sync marker this file owns.
 *
 * NEW DEVICE SAFETY
 * A fresh browser has no game saves, but it does have a sign-in session and
 * site settings. The old auto-import only ran when localStorage was completely
 * empty, so it almost never ran. A game could then write a new, empty save and
 * the next auto-export could send it over the real cloud save.
 *
 * This version:
 *   1. Checks the cloud on a device that has not done so for this account.
 *   2. Imports the cloud copy automatically when the device has no game
 *      progress (empty game saves do not count as progress).
 *   3. Keeps export blocked until that check finishes. An empty or unreadable
 *      browser can never replace the cloud copy.
 *   4. Starts auto-export right after the check, on game-save changes, every
 *      minute, and when the tab is hidden or closed.
 */

// Keep these names local to this file. index.html declares a const with the
// old global name later in the page, and a global var here made that script
// throw "Identifier 'TURSO_API_BASE' has already been declared".
var NX_API_BASE = 'https://apithingy.jlsniperelite4.workers.dev';
var NX_HEADERS = { 'Content-Type': 'application/json' };

// Keys that describe who you are, not your progress. They must never go into a
// world-readable cloud save. nx_cloud_ready__* is the per-account marker this
// file uses to remember that the cloud check is done on this device.
var NX_PROTECTED_SAVE_KEYS = {
  chatUser: true,
  username: true,
  nx_token: true,
  nxChatToken: true,
  nxChatTokenExp: true,
  nxChatTokenUser: true,
  nxChatLogin: true,
  nxChatLegacy: true,
  nx_is_admin: true
};
var NX_SYNC_MARKER_PREFIX = 'nx_cloud_ready__';

function nxIsProtectedSaveKey(key) {
  if (!key) return true;
  if (key.indexOf(NX_SYNC_MARKER_PREFIX) === 0) return true;
  return !!NX_PROTECTED_SAVE_KEYS[key];
}
window.nxIsProtectedSaveKey = nxIsProtectedSaveKey;

function nxCollectSaves() {
  var saves = {};
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (nxIsProtectedSaveKey(key)) continue;
      saves[key] = localStorage.getItem(key);
    }
  } catch (e) {
    /* private mode / storage blocked */
  }
  return saves;
}

function nxCurrentUser() {
  try {
    return localStorage.getItem('chatUser') || 'Guest';
  } catch (e) {
    return 'Guest';
  }
}

/*
 * Site-owned storage keys. Anything that is not one of these and is not
 * protected is treated as game progress. It is safer to call an unknown key
 * progress: that only pauses an automatic import for a device that already
 * has data, and the player can still import with the button.
 */
var NX_SITE_KEY_PREFIXES = [
  'nx_', 'nx-', 'nxos', 'nullx', 'nullchat', 'nxup',
  'savedcloak', 'autolaunch', 'panic', 'cloaktitle'
];
var NX_SITE_KEYS = {
  username: true,
  chatuser: true,
  selectedtheme: true,
  blockedusers: true,
  disablestudycloak: true,
  hasseennullxtour: true
};

function nxIsSiteKey(key) {
  var value = String(key || '');
  if (!value) return true;
  var low = value.toLowerCase();
  if (NX_SITE_KEYS[low]) return true;
  for (var i = 0; i < NX_SITE_KEY_PREFIXES.length; i++) {
    if (low.indexOf(NX_SITE_KEY_PREFIXES[i]) === 0) return true;
  }
  return false;
}

function nxIsEmptySaveValue(value) {
  if (value == null) return true;
  var text = String(value).trim();
  return !text || text === '{}' || text === '[]' || text === 'null' || text === 'undefined';
}

/** A key that holds real game progress, not site settings or an empty init. */
function nxIsGameProgressKey(key) {
  if (nxIsProtectedSaveKey(key) || nxIsSiteKey(key)) return false;
  var value = '';
  try {
    value = localStorage.getItem(key);
  } catch (e) {
    return false;
  }
  return !nxIsEmptySaveValue(value);
}

function nxHasLocalGameProgress() {
  var saves = nxCollectSaves();
  var keys = Object.keys(saves);
  for (var i = 0; i < keys.length; i++) {
    if (nxIsGameProgressKey(keys[i])) return true;
  }
  return false;
}

window.nxHasLocalGameProgress = nxHasLocalGameProgress;
window.nxIsGameProgressKey = nxIsGameProgressKey;

function nxMarkerKey(user) {
  return NX_SYNC_MARKER_PREFIX + String(user || '').toLowerCase();
}

function nxReadMarker(user) {
  if (!user || user === 'Guest') return null;
  try {
    var raw = localStorage.getItem(nxMarkerKey(user));
    if (!raw) return null;
    var marker = JSON.parse(raw);
    if (!marker || typeof marker !== 'object') return null;
    if (marker.state !== 'cloud' && marker.state !== 'empty' && marker.state !== 'local') return null;
    return marker;
  } catch (e) {
    return null;
  }
}

function nxWriteMarker(user, state) {
  if (!user || user === 'Guest') return false;
  try {
    localStorage.setItem(nxMarkerKey(user), JSON.stringify({ state: state, at: Date.now() }));
    return true;
  } catch (e) {
    return false;
  }
}

/* -------------------------------------------------------------------------
 * Restore gate
 * ---------------------------------------------------------------------- */

var nxSaveGate = {
  state: 'start',
  ready: false,
  blocking: true,
  canExport: false,
  reloading: false,
  user: '',
  waiters: []
};
var nxBootUser = '';

function nxSaveMessage(text, color) {
  var el = document.getElementById('dashboard-sync-msg');
  if (!el) return;
  el.textContent = text || '';
  el.style.color = color || '#888';
}

function nxSaveGateSet(state, options) {
  options = options || {};
  var blocking = state === 'start' || state === 'checking' || state === 'restoring';
  nxSaveGate.state = state;
  nxSaveGate.ready = !blocking;
  nxSaveGate.blocking = blocking;
  nxSaveGate.canExport = state === 'cloud' || state === 'empty' || state === 'local' || state === 'guest';
  if (options.user) nxSaveGate.user = options.user;

  if (state === 'checking') nxSaveMessage('Checking your cloud save…', '#a033ff');
  else if (state === 'restoring') nxSaveMessage('Restoring your saves…', '#a033ff');
  else if (state === 'cloud') nxSaveMessage('Cloud saves restored.', '#00ff66');
  else if (state === 'empty') nxSaveMessage('No cloud save yet. Auto-save is on.', '#00ff66');
  else if (state === 'local') nxSaveMessage('This device has saves. Auto-save is on; the cloud copy is kept.', '#00ff66');
  else if (state === 'failed') nxSaveMessage('Could not check your cloud save. Export is paused so your cloud save stays safe. Use Import Save to retry.', '#ffb020');
  else if (state === 'guest') nxSaveMessage('', '#888');

  if (!nxSaveGate.canExport) nxStopAutoSave();

  if (nxSaveGate.ready && !nxSaveGate.reloading) {
    var waiting = nxSaveGate.waiters.splice(0);
    for (var i = 0; i < waiting.length; i++) {
      try { waiting[i](); } catch (e) {}
    }
  }

  if (nxSaveGate.canExport) nxStartAutoSave();
}

window.NXSaveGate = {
  isReady: function () { return nxSaveGate.ready; },
  isBlocking: function () { return nxSaveGate.blocking; },
  canExport: function () { return nxSaveGate.canExport; },
  state: function () { return nxSaveGate.state; },
  whenReady: function (callback) {
    if (typeof callback !== 'function') return;
    if (nxSaveGate.ready) {
      if (!nxSaveGate.reloading) {
        try { callback(); } catch (e) {}
      }
      return;
    }
    nxSaveGate.waiters.push(callback);
  }
};

window.nxSaveSync = {
  setChecking: function (user) {
    nxSaveGateSet('checking', { user: user || nxSaveGate.user });
  },
  setRestoring: function () {
    nxSaveGateSet('restoring');
  },
  markReady: function (state, options) {
    options = options || {};
    if (state !== 'cloud' && state !== 'empty' && state !== 'local') state = 'local';
    var user = options.user || nxSaveGate.user || nxAccountUser() || nxCurrentUser();
    nxSaveGate.user = user;
    var stored = nxWriteMarker(user, state);
    var willReload = !!options.reload && stored;
    nxSaveGate.reloading = willReload;
    nxSaveGateSet(state, { user: user });

    if (willReload) {
      nxSaveGate.waiters.length = 0;
      nxSaveMessage('Saves restored. Reloading…', '#00ff66');
      setTimeout(function () {
        window.location.reload();
      }, 900);
    }
    return { state: state, stored: stored, reloading: willReload };
  },
  fail: function (message) {
    nxSaveGateSet('failed');
    if (message) {
      nxSaveMessage(
        'Cloud check failed: ' + message + '. Export is paused so your cloud save is safe. Use Import Save to retry.',
        '#ffb020'
      );
    }
  }
};

function nxAuthUser() {
  if (!window.NXAuth) return '';
  try {
    if (!window.NXAuth.isSignedIn()) return '';
    if (typeof window.NXAuth.getUser === 'function') {
      var user = window.NXAuth.getUser();
      if (user && user.username) return String(user.username);
    }
  } catch (e) {
    return '';
  }
  return '';
}

function nxSignedInUser() {
  if (window.NXAuth) {
    var authUser = nxAuthUser();
    if (!authUser) return '';
    return authUser;
  }
  var user = nxCurrentUser();
  return user && user !== 'Guest' ? user : '';
}

/** The account that may be synced. Auth wins when that script is present. */
function nxAccountUser() {
  if (window.NXAuth) return nxSignedInUser();
  var user = nxCurrentUser();
  return user && user !== 'Guest' ? user : '';
}

function nxBootSaveSync(force) {
  var user = nxSignedInUser();

  if (!user) {
    if (force) nxSaveGateSet('guest', { user: '' });
    return;
  }

  if (user === nxBootUser && nxSaveGate.state !== 'start' && nxSaveGate.state !== 'guest') return;
  if (nxSaveGate.state === 'checking' || nxSaveGate.state === 'restoring') return;

  if (nxAutoSaveState.user && nxAutoSaveState.user !== user) nxStopAutoSave();
  nxBootUser = user;
  nxSaveGate.user = user;

  var marker = nxReadMarker(user);
  if (marker) {
    nxSaveGateSet(marker.state, { user: user });
    return;
  }

  if (typeof window.nxRestoreCloudSaves !== 'function') {
    nxSaveGateSet('failed', { user: user });
    nxSaveMessage('Save check is unavailable. Reload the page. Export is paused.', '#ffb020');
    return;
  }

  window.nxRestoreCloudSaves({ auto: true });
}

function nxOnSaveBoot() {
  if (window.NXAuth) {
    var signed = false;
    try { signed = window.NXAuth.isSignedIn(); } catch (e) {}
    if (signed) nxBootSaveSync();
    return;
  }
  if (nxCurrentUser() !== 'Guest') nxBootSaveSync();
  else nxSaveGateSet('guest');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', nxOnSaveBoot);
} else {
  nxOnSaveBoot();
}

document.addEventListener('nx-auth-ready', function () {
  nxBootSaveSync(true);
});

/* If the auth gate never becomes ready, do not leave game launches queued. */
setTimeout(function () {
  if (nxSaveGate.state === 'start') {
    if (window.NXAuth && !nxAuthUser()) {
      nxSaveGateSet('guest');
    } else {
      nxBootSaveSync(true);
      if (nxSaveGate.state === 'start') nxSaveGateSet('failed');
    }
  }
}, 5000);

/* -------------------------------------------------------------------------
 * Manual export and import (kept as a fallback; cloud-progress.js
 * replaces both functions on the dashboard and Settings page)
 * ---------------------------------------------------------------------- */

window.cloudSave = async function (msgElementId, showMessage = false) {
  const msgEl = document.getElementById(msgElementId);
  if (window.NXSaveGate && !window.NXSaveGate.canExport()) {
    if (msgEl && showMessage) {
      msgEl.textContent = 'Your cloud save is still being checked, so nothing was exported.';
      msgEl.style.color = '#ffb020';
    }
    return { success: false, reason: 'restore-pending', count: 0 };
  }

  const username = nxCurrentUser();
  const gameSaves = nxCollectSaves();
  const count = Object.keys(gameSaves).length;

  if (!count) {
    if (msgEl && showMessage) {
      msgEl.textContent = 'No local saves found in this browser';
      msgEl.style.color = '#ffb020';
    }
    return { success: false, reason: 'empty', count: 0 };
  }

  try {
    if (msgEl && showMessage) {
      msgEl.textContent = 'Exporting ' + count + ' saves...';
      msgEl.style.color = '#a033ff';
    }

    const saveData = {
      username: username,
      saves: gameSaves,
      count: count,
      timestamp: new Date().toISOString(),
      deviceInfo: navigator.userAgent
    };

    const response = await fetch(`${NX_API_BASE}/save`, {
      method: 'POST',
      headers: NX_HEADERS,
      body: JSON.stringify(saveData)
    });

    if (!response.ok) {
      let detail = '';
      try {
        const body = await response.json();
        detail = (body && (body.error || body.message)) || '';
      } catch (e) {}
      throw new Error('API error: ' + response.status + (detail ? ' (' + detail + ')' : ''));
    }

    const result = await response.json();
    if (msgEl && showMessage) {
      msgEl.textContent = '✓ ' + count + ' saves exported successfully';
      msgEl.style.color = '#00ff66';
      setTimeout(() => { msgEl.textContent = ''; }, 3000);
    }
    console.log('Game saves exported to Turso:', result);
    return result;
  } catch (error) {
    console.error('Error exporting saves:', error);
    if (msgEl && showMessage) {
      msgEl.textContent = '✗ Export failed: ' + error.message;
      msgEl.style.color = '#ff3333';
      setTimeout(() => { msgEl.textContent = ''; }, 4000);
    }
    return { success: false, error: error.message };
  }
};

window.cloudLoad = async function (msgElementId, showMessage = false) {
  const msgEl = document.getElementById(msgElementId);
  const username = nxCurrentUser();

  try {
    if (msgEl && showMessage) {
      msgEl.textContent = 'Importing...';
      msgEl.style.color = '#a033ff';
    }

    const response = await fetch(
      `${NX_API_BASE}/load?username=${encodeURIComponent(username)}`,
      { method: 'GET', headers: NX_HEADERS }
    );

    if (!response.ok) {
      if (response.status === 404) throw new Error('No saved data found for this account');
      throw new Error(`API error: ${response.status}`);
    }

    const saveData = await response.json();
    const saves = saveData && saveData.saves;
    const keys = saves && typeof saves === 'object' ? Object.keys(saves) : [];

    if (!keys.length) {
      if (window.nxSaveSync) window.nxSaveSync.markReady('empty');
      throw new Error('Cloud save is empty for this account - export first');
    }

    let restored = 0;
    keys.forEach((key) => {
      if (nxIsProtectedSaveKey(key)) return;
      try {
        localStorage.setItem(key, saves[key]);
        restored++;
      } catch (e) {}
    });

    if (window.nxSaveSync) window.nxSaveSync.markReady('cloud');

    if (msgEl && showMessage) {
      msgEl.textContent = '✓ ' + restored + ' saves imported successfully';
      msgEl.style.color = '#00ff66';
      setTimeout(() => { msgEl.textContent = ''; }, 3000);
    }

    setTimeout(() => { window.location.reload(); }, 1000);
    console.log('Game saves imported from Turso:', saveData);
    return saveData;
  } catch (error) {
    console.error('Error importing saves:', error);
    if (msgEl && showMessage) {
      msgEl.textContent = '✗ Import failed: ' + error.message;
      msgEl.style.color = '#ff3333';
      setTimeout(() => { msgEl.textContent = ''; }, 4000);
    }
    return { success: false, error: error.message };
  }
};

/* -------------------------------------------------------------------------
 * Auto-save
 * ---------------------------------------------------------------------- */

var NX_AUTOSAVE_INTERVAL_MS = 60 * 1000;
var nxAutoSaveState = {
  timer: null,
  inFlight: false,
  lastFingerprint: '',
  lastSavedAt: 0,
  listeners: false,
  storageTimer: null,
  user: ''
};

function nxSavesFingerprint() {
  var saves = nxCollectSaves();
  var keys = Object.keys(saves).sort();
  if (!keys.length) return '0:0';

  /* A length-only fingerprint misses common changes such as level 5 -> 6,
     which keeps the same number of characters. Hash the contents instead. */
  var size = 0;
  var hash = 2166136261;
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    var value = saves[key] == null ? '' : String(saves[key]);
    size += key.length + value.length;
    var text = key + '\u0001' + value + '\u0002';
    for (var j = 0; j < text.length; j++) {
      hash ^= text.charCodeAt(j);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  }
  return keys.length + ':' + size + ':' + hash.toString(16);
}

function nxAutoSaveEligible() {
  return !!nxAccountUser();
}

function nxStopAutoSave() {
  if (nxAutoSaveState.timer) {
    clearInterval(nxAutoSaveState.timer);
    nxAutoSaveState.timer = null;
  }
  nxAutoSaveState.user = '';
}

function nxAutoSaveNow(reason) {
  if (!nxSaveGate.canExport) return Promise.resolve({ skipped: 'restore-pending' });
  if (!nxAutoSaveEligible()) return Promise.resolve({ skipped: 'signed-out' });
  if (nxAutoSaveState.user && nxAutoSaveState.user !== nxAccountUser()) {
    nxStopAutoSave();
    return Promise.resolve({ skipped: 'user-changed' });
  }
  if (nxAutoSaveState.inFlight) return Promise.resolve({ skipped: 'in-flight' });

  var fingerprint = nxSavesFingerprint();
  if (fingerprint === '0:0') return Promise.resolve({ skipped: 'nothing-to-save' });
  if (reason !== 'manual' && fingerprint === nxAutoSaveState.lastFingerprint) {
    return Promise.resolve({ skipped: 'unchanged' });
  }
  if (typeof window.cloudSave !== 'function') return Promise.resolve({ skipped: 'no-cloud-save' });

  nxAutoSaveState.inFlight = true;
  /* Automatic saves must never hand the player a file download. If the cloud
     is unavailable, keep the data in this browser and try again later; only a
     button the player pressed may download a backup. */
  return Promise.resolve(window.cloudSave(null, false, { allowDownload: false }))
    .then(function (result) {
      var ok = result && (result.success === true || result.ok === true);
      if (ok) {
        nxAutoSaveState.lastFingerprint = fingerprint;
        nxAutoSaveState.lastSavedAt = Date.now();
        console.log('[auto-save] saved (' + reason + ') at', new Date().toLocaleTimeString());
      } else {
        console.warn('[auto-save] not saved (' + reason + ')', result);
      }
      return result;
    })
    .catch(function (err) {
      console.warn('[auto-save] failed (' + reason + ')', err && err.message ? err.message : err);
      return { success: false, error: err && err.message };
    })
    .then(function (result) {
      nxAutoSaveState.inFlight = false;
      return result;
    });
}

function nxStartAutoSave() {
  if (!nxSaveGate.canExport) return NX_AUTOSAVE_INTERVAL_MS;
  if (!nxAutoSaveEligible()) return NX_AUTOSAVE_INTERVAL_MS;
  if (nxAutoSaveState.timer) return NX_AUTOSAVE_INTERVAL_MS;
  var account = nxAccountUser();
  if (nxAutoSaveState.user && nxAutoSaveState.user !== account) nxStopAutoSave();

  nxAutoSaveState.user = account;
  nxAutoSaveState.lastFingerprint = nxSavesFingerprint();
  nxAutoSaveState.timer = setInterval(function () {
    nxAutoSaveNow('interval');
  }, NX_AUTOSAVE_INTERVAL_MS);

  if (!nxAutoSaveState.listeners) {
    nxAutoSaveState.listeners = true;

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') nxAutoSaveNow('hidden');
    });
    window.addEventListener('pagehide', function () {
      nxAutoSaveNow('pagehide');
    });

    /* Games run in a same-origin iframe or a game tab, so a save they write
       fires a storage event here. This is what makes an export happen soon
       after a game save changes, instead of only on the minute timer. */
    window.addEventListener('storage', function (event) {
      if (!event || !event.key || !window.nxIsGameProgressKey(event.key)) return;
      clearTimeout(nxAutoSaveState.storageTimer);
      nxAutoSaveState.storageTimer = setTimeout(function () {
        nxAutoSaveNow('game-save');
      }, 3000);
    });
  }

  console.log('[auto-save] enabled, every ' + (NX_AUTOSAVE_INTERVAL_MS / 60000) + ' minute(s)');
  return NX_AUTOSAVE_INTERVAL_MS;
}

window.enableAutoSaveInterval = function (ms) {
  if (typeof ms === 'number' && ms >= 30000) NX_AUTOSAVE_INTERVAL_MS = ms;
  return nxStartAutoSave();
};
window.nxAutoSaveNow = nxAutoSaveNow;

console.log('Auto-save system initialized. Cloud copy is checked before export.');
