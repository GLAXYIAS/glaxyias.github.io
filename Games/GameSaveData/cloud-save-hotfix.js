/**
 * Cloud Save Hotfix for Null_X
 * Path: Games/GameSaveData/cloud-save-hotfix.js
 *
 * index.html already loads this file right after auto-save.js, so it replaces
 * window.cloudSave / window.cloudLoad on the Cloud Sync panel.
 *
 * WHY THIS EXISTS
 * The Worker was saving to a table/column that does not exist
 * ("Gamesaveddata"."saves" instead of "Gamesavedata"."save_string"), so /save
 * and /load answered:
 *
 *   500 {"error":"SQLite error: no such table: gamesaveddata"}
 *
 * The old code turned that into "Error exporting saves: Error: API error: 500"
 * and gave you no file at all. This version:
 *
 *   1. Exports to the Cloudflare worker first. A .json backup file is written
 *      ONLY when that export fails, so a normal export just syncs.
 *   2. Explains the real reason in the panel instead of a bare "500".
 *   3. Can import that fallback .json file back, even while the cloud is down.
 */
(function () {
  'use strict';

  var API_BASE =
    (typeof window.NX_API_BASE === 'string' && window.NX_API_BASE) ||
    (typeof window.TURSO_API_BASE === 'string' && window.TURSO_API_BASE) ||
    'https://apithingy.jlsniperelite4.workers.dev';

  // Keys that describe *who you are* rather than your progress. Importing another
  // device's backup should not silently switch the signed-in name, and login
  // secrets must never be uploaded to the world-readable cloud save.
  var PROTECTED_KEYS = {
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
  var SYNC_MARKER_PREFIX = 'nx_cloud_ready__';

  function isProtectedKey(key) {
    if (typeof window.nxIsProtectedSaveKey === 'function') {
      return window.nxIsProtectedSaveKey(key);
    }
    if (!key) return true;
    if (key.indexOf(SYNC_MARKER_PREFIX) === 0) return true;
    return !!PROTECTED_KEYS[key];
  }

  var CLOUD_TIMEOUT_MS = 10000;

  function byId(id) {
    return id ? document.getElementById(id) : null;
  }

  function setStatus(el, text, color) {
    if (!el) return;
    el.textContent = text;
    el.style.color = color;
  }

  function addActionLink(el, label, onClick) {
    if (!el) return;
    var a = document.createElement('a');
    a.href = '#';
    a.textContent = label;
    a.style.cssText =
      'color:#a033ff;font-weight:bold;text-decoration:underline;cursor:pointer;margin-left:4px';
    a.addEventListener('click', function (ev) {
      ev.preventDefault();
      onClick();
    });
    el.appendChild(document.createTextNode(' '));
    el.appendChild(a);
  }

  function currentUser() {
    /* The auth gate and this file must use the same name. NXAuth is the source
       of truth on the dashboard; Settings has no NXAuth and falls back to the
       saved session name. */
    if (window.NXAuth && typeof window.NXAuth.isSignedIn === 'function') {
      try {
        if (!window.NXAuth.isSignedIn()) return 'Guest';
        if (typeof window.NXAuth.getUser === 'function') {
          var authUser = window.NXAuth.getUser();
          if (authUser && authUser.username) return String(authUser.username);
        }
      } catch (e) {
        return 'Guest';
      }
    }
    try {
      return localStorage.getItem('chatUser') || 'Guest';
    } catch (e) {
      return 'Guest';
    }
  }

  /** Every localStorage entry except the account name. */
  function collectSaves() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (isProtectedKey(key)) continue;
        out[key] = localStorage.getItem(key);
      }
    } catch (e) {
      /* private mode / storage blocked */
    }
    return out;
  }

  function safeName(name) {
    return String(name || 'guest').replace(/[^a-z0-9._-]+/gi, '_').slice(0, 40);
  }

  /** Hand the browser a real file download. Returns the file name, or null. */
  function downloadBackup(payload) {
    try {
      var stamp = String(payload.timestamp || new Date().toISOString()).slice(0, 10);
      var fileName =
        'nullx-saves-' + safeName(payload.username) + '-' + stamp + '.json';

      var blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json'
      });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try {
          URL.revokeObjectURL(url);
          a.remove();
        } catch (e) {}
      }, 30000);
      return fileName;
    } catch (e) {
      console.warn('Backup download failed:', e);
      return null;
    }
  }

  function fetchWithTimeout(url, options, ms) {
    var doFetch = (typeof window.fetch === 'function' ? window.fetch : fetch);
    if (typeof AbortController === 'function') {
      var ctl = new AbortController();
      var timer = setTimeout(function () {
        ctl.abort();
      }, ms);
      var opts = options || {};
      opts.signal = ctl.signal;
      return doFetch.call(window, url, opts).then(
        function (res) {
          clearTimeout(timer);
          return res;
        },
        function (err) {
          clearTimeout(timer);
          throw err;
        }
      );
    }
    return Promise.race([
      doFetch.call(window, url, options),
      new Promise(function (_, reject) {
        setTimeout(function () {
          reject(new Error('timed out'));
        }, ms);
      })
    ]);
  }

  /** Turns worker/SQLite noise into a sentence a player can act on. */
  function friendlyCloudError(text) {
    var msg = String(text || 'unknown error');
    if (/no such table/i.test(msg)) return 'cloud save table is missing on the server';
    if (/no such column/i.test(msg)) return 'cloud database is out of date (missing column)';
    if (/timed out/i.test(msg)) return 'cloud server timed out';
    if (/Failed to fetch|network/i.test(msg)) return 'no connection to the cloud server';
    return msg;
  }

  function readBody(res) {
    return res.text().then(function (raw) {
      var body = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch (e) {
        body = { raw: raw };
      }
      return body;
    });
  }

  function pushToCloud(payload) {
    return fetchWithTimeout(
      API_BASE + '/save',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      },
      CLOUD_TIMEOUT_MS
    )
      .then(function (res) {
        return readBody(res).then(function (body) {
          if (!res.ok) {
            return {
              ok: false,
              status: res.status,
              error: (body && (body.error || body.message)) || 'HTTP ' + res.status
            };
          }
          if (body && body.success === false) {
            return { ok: false, status: res.status, error: body.error || 'cloud rejected the save' };
          }
          return { ok: true, status: res.status, data: body };
        });
      })
      .catch(function (err) {
        var msg =
          err && err.name === 'AbortError'
            ? 'timed out after ' + Math.round(CLOUD_TIMEOUT_MS / 1000) + 's'
            : (err && err.message) || 'network error';
        return { ok: false, status: 0, error: msg };
      });
  }

  var ENVELOPE_KEYS = ['saves', 'save_data', 'saveData', 'data'];
  var META_KEYS = { username: true, timestamp: true, deviceInfo: true, count: true, success: true, message: true, error: true };

  /** pulls a {key: value} map out of the different shapes the worker may return */
  function extractSaves(body) {
    if (!body) return null;
    var candidate = body;
    for (var i = 0; i < ENVELOPE_KEYS.length; i++) {
      var key = ENVELOPE_KEYS[i];
      if (candidate && typeof candidate === 'object' && candidate[key] != null) {
        candidate = candidate[key];
        break;
      }
    }
    if (Array.isArray(candidate)) candidate = candidate[0];
    if (typeof candidate === 'string') {
      try {
        candidate = JSON.parse(candidate);
      } catch (e) {
        return null;
      }
    }
    if (candidate && typeof candidate === 'object' && typeof candidate.saves === 'string') {
      try {
        candidate = JSON.parse(candidate.saves);
      } catch (e) {}
    }
    return candidate && typeof candidate === 'object' ? candidate : null;
  }

  function applySaves(saves) {
    var applied = 0;
    if (!saves || typeof saves !== 'object') return applied;
    Object.keys(saves).forEach(function (key) {
      if (isProtectedKey(key) || META_KEYS[key]) return;
      var value = saves[key];
      if (typeof value !== 'string') return;
      try {
        localStorage.setItem(key, value);
        applied++;
      } catch (e) {}
    });
    return applied;
  }

  function offerReload(el, prefix, count) {
    if (!el) return;
    el.textContent = prefix + ' (' + count + ' saved entries).';
    el.style.color = '#00ff66';
    addActionLink(el, 'Reload now', function () {
      window.location.reload();
    });
  }

  window.nxPickSaveFile = function (msgElementId) {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (file) window.nxImportSavesFromFile(file, msgElementId);
      input.remove();
    });
    input.click();
  };

  window.nxImportSavesFromFile = function (file, msgElementId) {
    var el = byId(msgElementId);
    if (!file) return Promise.resolve({ ok: false, copied: 0 });

    var readText =
      typeof file.text === 'function'
        ? file.text()
        : new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () {
              resolve(String(reader.result));
            };
            reader.onerror = reject;
            reader.readAsText(file);
          });

    return readText
      .then(function (raw) {
        var data = JSON.parse(raw);
        var saved = extractSaves(data) || (data && data.saves);
        var copied = applySaves(saved);
        if (!copied) throw new Error('that file has no save data in it');
        if (window.nxSaveSync) window.nxSaveSync.markReady('cloud');
        offerReload(el, '✓ Imported from backup file', copied);
        return { ok: true, copied: copied };
      })
      .catch(function (err) {
        setStatus(el, '✗ Import failed: ' + ((err && err.message) || 'unreadable file'), '#ff3333');
        return { ok: false, copied: 0, error: err && err.message };
      });
  };

  /**
   * Export: cloud first. Only writes a backup file if the cloud export fails.
   * Never throws, and never leaves you without your data.
   */
  window.cloudSave = function (msgElementId, showMessage, options) {
    var allowDownload = !options || options.allowDownload !== false;
    var el = byId(msgElementId);

    /* The restore gate is the main protection against a new browser writing
       its near-empty storage over the account's cloud copy. A save is never
       sent until the cloud copy has been checked or imported on this device. */
    if (window.NXSaveGate && !window.NXSaveGate.canExport()) {
      var pending = window.NXSaveGate.state && window.NXSaveGate.state() === 'failed'
        ? 'Cloud check failed, so nothing was exported. Your cloud save is safe. Click Import Save to retry.'
        : 'Your cloud save is still being checked, so nothing was exported. Try again in a moment.';
      setStatus(el, pending, '#ffb020');
      return Promise.resolve({ ok: false, reason: 'restore-pending' });
    }

    var saves = collectSaves();
    var count = Object.keys(saves).length;

    if (!count) {
      setStatus(el, 'Nothing to export: this browser has no save data. Your cloud save was not touched.', '#ffb020');
      return Promise.resolve({ ok: false, reason: 'empty', count: 0 });
    }

    var payload = {
      username: currentUser(),
      saves: saves,
      count: count,
      timestamp: new Date().toISOString(),
      deviceInfo: (navigator && navigator.userAgent) || ''
    };

    if (showMessage) setStatus(el, 'Exporting ' + count + ' saves to cloud…', '#a033ff');

    return pushToCloud(payload).then(function (cloud) {
      if (cloud.ok) {
        // The worker merges, so report anything it kept that this browser did not have.
        var kept = cloud.data && typeof cloud.data.recovered === 'number' ? cloud.data.recovered : 0;
        var stored = cloud.data && typeof cloud.data.stored === 'number' ? cloud.data.stored : count;
        setStatus(
          el,
          '✓ ' + count + ' saved here, ' + stored + ' total in cloud' +
            (kept > 0 ? ' (' + kept + ' kept from other devices)' : ''),
          '#00ff66'
        );
        return { ok: true, count: count, stored: stored, fileName: null, cloud: cloud };
      }

      // The cloud export failed. Only a save the player started may download a
      // backup file; automatic saves keep the data here and try again later.
      var fileName = allowDownload ? downloadBackup(payload) : null;
      if (el) {
        el.textContent =
          '✗ Cloud export failed: ' + friendlyCloudError(cloud.error) + ' ';
        el.style.color = '#ffb020';
        if (allowDownload) {
          addActionLink(el, fileName ? 'Download again' : 'Download backup file', function () {
            downloadBackup(payload);
          });
        }
      }
      return { ok: !!fileName, count: count, fileName: fileName, cloud: cloud };
    });
  };

  var restoreInFlight = null;

  /**
   * Automatic restore check.
   *
   * On a device that has never completed this check for the signed-in account:
   *   - cloud has data and this browser has no real game progress -> import it
   *   - cloud has data and this browser already has progress       -> keep local
   *   - cloud is empty                                             -> start clean
   *   - cloud cannot be read                                       -> keep export off
   *
   * The export gate is only opened after one of those outcomes. This is what
   * stops a fresh browser from sending an almost-empty save over the real one.
   */
  window.nxRestoreCloudSaves = function (options) {
    options = options || {};
    if (restoreInFlight) return restoreInFlight;

    var el = byId(options.msgElementId || 'dashboard-sync-msg');
    var username = currentUser();

    if (!username || username === 'Guest') {
      if (window.nxSaveSync) window.nxSaveSync.fail('no account is signed in');
      return Promise.resolve({ ok: false, reason: 'guest' });
    }

    if (window.nxSaveSync) window.nxSaveSync.setChecking(username);
    setStatus(el, 'Checking the cloud for your saves…', '#a033ff');

    restoreInFlight = fetchWithTimeout(
      API_BASE + '/load?username=' + encodeURIComponent(username),
      { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      CLOUD_TIMEOUT_MS
    )
      .then(function (res) {
        if (res.status === 404) return { empty: true };
        return readBody(res).then(function (body) {
          if (!res.ok) {
            var error = new Error(
              (body && (body.error || body.message)) || 'HTTP ' + res.status
            );
            error.status = res.status;
            throw error;
          }
          if (body && body.success === false) {
            throw new Error(body.error || 'cloud read failed');
          }
          var saved = extractSaves(body);
          var usable = saved && typeof saved === 'object'
            ? Object.keys(saved).filter(function (key) {
                return !isProtectedKey(key) && !META_KEYS[key];
              })
            : [];
          if (!usable.length) return { empty: true };
          return { saved: saved, count: usable.length };
        });
      })
      .then(function (result) {
        if (result.empty) {
          if (window.nxSaveSync) window.nxSaveSync.markReady('empty', { user: username });
          setStatus(el, 'No cloud save yet. Auto-export is on.', '#00ff66');
          return { ok: true, empty: true, copied: 0 };
        }

        if (window.nxHasLocalGameProgress && window.nxHasLocalGameProgress()) {
          if (window.nxSaveSync) window.nxSaveSync.markReady('local', { user: username });
          setStatus(
            el,
            'This device already has game saves. Auto-export is on; the cloud copy is kept.',
            '#00ff66'
          );
          return { ok: true, copied: 0, skipped: 'local', count: result.count };
        }

        if (window.nxSaveSync) window.nxSaveSync.setRestoring();
        setStatus(el, 'Restoring your saves from the cloud…', '#a033ff');

        var copied = applySaves(result.saved);
        if (!copied) {
          if (window.nxSaveSync) window.nxSaveSync.markReady('empty', { user: username });
          setStatus(el, 'The cloud save has no usable entries. Auto-export is on.', '#ffb020');
          return { ok: true, copied: 0, empty: true };
        }

        var gate = window.nxSaveSync
          ? window.nxSaveSync.markReady('cloud', { user: username, reload: true })
          : { reloading: false };
        setStatus(
          el,
          gate && gate.reloading
            ? 'Restored ' + copied + ' save entries. Reloading…'
            : 'Restored ' + copied + ' save entries. Reload the page to use them.',
          '#00ff66'
        );
        return { ok: true, copied: copied, reload: !!(gate && gate.reloading) };
      })
      .catch(function (err) {
        var message = friendlyCloudError(err && err.message);
        if (window.nxSaveSync) window.nxSaveSync.fail(message);
        setStatus(
          el,
          'Could not restore saves: ' + message + '. Export is paused, so your cloud save is safe.',
          '#ffb020'
        );
        addActionLink(el, 'Retry', function () {
          window.nxRestoreCloudSaves({ auto: true });
        });
        return { ok: false, error: message, status: (err && err.status) || 0 };
      })
      .then(
        function (result) {
          restoreInFlight = null;
          return result;
        },
        function (err) {
          restoreInFlight = null;
          throw err;
        }
      );

    return restoreInFlight;
  };

  /**
   * Import: cloud first, then a backup file if the cloud is unavailable.
   */
  window.cloudLoad = function (msgElementId, showMessage) {
    var el = byId(msgElementId);
    var username = currentUser();

    if (showMessage) setStatus(el, 'Importing…', '#a033ff');

    return fetchWithTimeout(
      API_BASE + '/load?username=' + encodeURIComponent(username),
      { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      CLOUD_TIMEOUT_MS
    )
      .then(function (res) {
        if (res.status === 404) {
          if (window.nxSaveSync) window.nxSaveSync.markReady('empty');
          return readBody(res).then(function (body) {
            throw new Error(
              (body && (body.error || body.message)) || 'cloud has no save for this account'
            );
          });
        }
        if (!res.ok) {
          return readBody(res).then(function (body) {
            throw new Error(
              (body && (body.error || body.message)) || 'HTTP ' + res.status
            );
          });
        }
        return readBody(res).then(function (body) {
          if (body && body.success === false) {
            throw new Error(body.error || 'cloud has no save for this account');
          }
          var saved = extractSaves(body);
          var copied = applySaves(saved);
          if (!copied) {
            if (window.nxSaveSync) window.nxSaveSync.markReady('empty');
            throw new Error('cloud has no save for this account');
          }
          if (window.nxSaveSync) window.nxSaveSync.markReady('cloud');
          offerReload(el, '✓ Imported from cloud', copied);
          return { ok: true, copied: copied, source: 'cloud' };
        });
      })
      .catch(function (err) {
        if (window.nxSaveSync && window.NXSaveGate && !window.NXSaveGate.canExport()) {
          window.nxSaveSync.fail(friendlyCloudError(err && err.message));
        }
        if (el) {
          el.textContent =
            '✗ Cloud import failed (' + friendlyCloudError(err && err.message) + ') ';
          el.style.color = '#ffb020';
          addActionLink(el, 'Use a backup file', function () {
            window.nxPickSaveFile(el.id);
          });
        }
        return { ok: false, error: err && err.message, source: 'cloud' };
      });
  };

  console.log('Cloud save hotfix active (file backup + Cloudflare sync) →', API_BASE);
})();
