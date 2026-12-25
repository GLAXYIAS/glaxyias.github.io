/**
 * Session token helper — loaded before group-app.js / index.js on every page that
 * talks to the API.
 *
 * POST /login now returns a signed 12-hour token. Sensitive writes (ban, role,
 * admin-flag and password changes) require it, so this wrapper attaches
 * `Authorization: Bearer <token>` to worker requests. The token lives in
 * localStorage under `nx_token` and is only sent to the Null-X worker origin.
 */
(function () {
  'use strict';

  var API_BASE = 'https://apithingy.jlsniperelite4.workers.dev';
  var nativeFetch = window.fetch;

  if (typeof nativeFetch !== 'function' || window.__nxAuthFetch) return;
  window.__nxAuthFetch = true;

  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.indexOf(API_BASE) === 0) {
        var token = localStorage.getItem('nx_token');
        if (token) {
          var next = {};
          if (init) {
            for (var key in init) {
              if (Object.prototype.hasOwnProperty.call(init, key)) next[key] = init[key];
            }
          }
          var headers = new Headers(next.headers || {});
          if (!headers.has('Authorization')) headers.set('Authorization', 'Bearer ' + token);
          next.headers = headers;
          return nativeFetch.call(this, input, next);
        }
      }
    } catch (err) {
      /* fall through to the untouched request */
    }
    return nativeFetch.call(this, input, init);
  };
})();
// student-services/student-check.js — account + network ban display via the Cloudflare worker.
//
// Network (IP) enforcement now lives entirely in the worker:
//   * the worker reads CF-Connecting-IP, hashes it with a server-side salt and
//     keeps the strike/block rows in the database;
//   * sign-in and sign-up are rejected server-side with 403 for blocked networks;
//   * this file only ASKS the worker what the current network's state is and
//     renders the lockout overlay. It never reads, hashes or stores an IP and it
//     never writes ban state.
(function () {
  'use strict';

  var API_BASE = 'https://apithingy.jlsniperelite4.workers.dev';
  var HEADERS = { 'Content-Type': 'application/json' };
  var SYSTEM_PREFIX = '__nx_';

  function currentUsername() {
    try {
      var welcomeEl = document.getElementById('welcome-text');
      if (welcomeEl && welcomeEl.innerText) {
        var n = welcomeEl.innerText.replace(/^Hello,\s*/i, '').trim();
        if (n && n !== 'Guest') return n;
      }
      return (
        localStorage.getItem('chatUser') ||
        localStorage.getItem('nxos_logged_user') ||
        localStorage.getItem('username') ||
        ''
      );
    } catch (e) {
      return '';
    }
  }

  function unwrapRole(data) {
    if (!data) return null;
    if (Array.isArray(data)) return data[0] || null;
    if (data.roles && Array.isArray(data.roles)) return data.roles[0] || null;
    if (data.role) return data.role;
    if (data.error) return null;
    return data;
  }

  function isBannedFlag(val) {
    if (val === true || val === 1) return true;
    if (val == null) return false;
    var s = String(val).toLowerCase().trim();
    return s === 'true' || s === '1' || s === 'yes';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applySystemLockout(reasonText) {
    if (document.getElementById('nxos-hard-lock')) return;
    var overlay = document.createElement('div');
    overlay.id = 'nxos-hard-lock';
    overlay.className = 'nxos-ban-overlay';
    overlay.innerHTML =
      '<div class="nxos-ban-box">' +
      '<div class="nxos-ban-title">ACCESS RESTRICTED</div>' +
      '<p class="nxos-ban-msg">You\'ve Been BANNED.</p>' +
      '<div class="nxos-ban-reason-container">' +
      '<span class="nxos-ban-reason-label">Reason:</span>' +
      '<p class="nxos-ban-reason-text">' +
      reasonText +
      '</p></div></div>';
    document.body.appendChild(overlay);
  }

  function applyNetworkLockout(reasonText) {
    if (document.getElementById('nxos-hard-lock') || document.getElementById('nx-network-lock')) return;
    var overlay = document.createElement('div');
    overlay.id = 'nx-network-lock';
    overlay.className = 'nxos-ban-overlay';
    overlay.innerHTML =
      '<div class="nxos-ban-box">' +
      '<div class="nxos-ban-title">ACCESS RESTRICTED</div>' +
      '<p class="nxos-ban-msg">THIS NETWORK IS BLOCKED.</p>' +
      '<div class="nxos-ban-reason-container">' +
      '<span class="nxos-ban-reason-label">Reason:</span>' +
      '<p class="nxos-ban-reason-text">' +
      escapeHtml(reasonText || 'Multiple accounts from this IP address were banned.') +
      '<br><br><span style="color:#ffaa00;">Sign-in and new account creation are disabled from this IP.</span>' +
      '</p></div></div>';
    document.body.appendChild(overlay);
  }

  // Ask the worker about this request's network. The worker derives the IP from
  // the Cloudflare connection, so nothing here can be spoofed or cleared.
  async function check() {
    try {
      var res = await fetch(API_BASE + '/network-status', {
        method: 'GET',
        headers: HEADERS,
        cache: 'no-store'
      });
      if (!res.ok) return { blocked: false, strikes: 0, reason: null, unavailable: true };
      var data = await res.json().catch(function () { return null; });
      if (!data) return { blocked: false, strikes: 0, reason: null, unavailable: true };
      return {
        blocked: data.blocked === true,
        strikes: typeof data.strikes === 'number' ? data.strikes : 0,
        reason: data.reason || null
      };
    } catch (err) {
      // Server-side enforcement is still in place; only the display check failed.
      console.warn('[Security System] network status unavailable:', err && err.message ? err.message : err);
      return { blocked: false, strikes: 0, reason: null, unavailable: true };
    }
  }

  // Kept for callers that used to record the IP: the worker now records the
  // network on sign-up, sign-in and chat activity by itself.
  function remember() {
    return Promise.resolve(null);
  }

  // Kept for callers that used to increment the ban count: the worker counts
  // permanent bans when the ban is applied.
  function recordBan() {
    return Promise.resolve({ counted: false, reason: 'handled-server-side' });
  }


  // Warning notices. The profile page's own warning check lives in an inline
  // script that is missing on some page variants, so warnings never reached
  // the user. The guard already fetches the role; surface it here too.
  function applyWarningNotice(role) {
    if (!role || document.getElementById('nx-warning-notice')) return;
    var warned = role.warned === true || role.warned === 1 ||
      String(role.warned).toLowerCase() === 'true' || String(role.warned) === '1' ||
      Number(role.warning_count) > 0;
    if (!warned) return;
    var overlay = document.createElement('div');
    overlay.id = 'nx-warning-notice';
    overlay.className = 'nxos-ban-overlay';
    overlay.innerHTML =
      '<div class="nxos-ban-box">' +
      '<div class="nxos-ban-title">WARNING</div>' +
      '<p class="nxos-ban-msg">An admin has warned this account.</p>' +
      '<div class="nxos-ban-reason-container">' +
      '<span class="nxos-ban-reason-label">Reason:</span>' +
      '<p class="nxos-ban-reason-text">' +
      escapeHtml(role.last_action_reason || 'Violation of community guidelines.') +
      '</p></div>' +
      '<button id="nx-warning-ack" style="margin-top:18px;padding:12px 22px;border:0;border-radius:10px;background:#f59e0b;color:#111;font-weight:700;cursor:pointer;">I understand</button>' +
      '</div>';
    document.body.appendChild(overlay);
    var btn = document.getElementById('nx-warning-ack');
    if (!btn) return;
    btn.addEventListener('click', async function () {
      btn.disabled = true;
      btn.textContent = 'Dismissing...';
      try {
        await fetch(API_BASE + '/user-roles?username=' + encodeURIComponent(role.username), {
          method: 'PATCH',
          headers: HEADERS,
          body: JSON.stringify({ id: role.id, warning_count: 0, last_action_type: null })
        });
      } catch (e) {}
      overlay.remove();
    });
  }


  // --- Roles -------------------------------------------------------------
  // owner : everything, bans apply immediately
  // admin : everything except bans (owner approval required)
  // dev   : may request bans/warnings and read PMs
  var ROLE_RANK = { user: 0, dev: 1, admin: 2, owner: 3 };

  function roleOf(role) {
    var tag = String((role && role.role_tag) || '').trim().toLowerCase();
    if (tag === 'owner') return 'owner';
    if (tag === 'dev' || tag === 'developer') return 'dev';
    if (tag === 'admin' || tag === 'staff' || tag === 'moderator' || tag === 'mod' || isBannedFlag(role && role.is_admin)) return 'admin';
    return 'user';
  }

  function unlockProfanityFilter() {
    var unlock = function () {
      try {
        if (typeof window.__badwordOverride === 'function') {
          window.__badwordOverride('FORGE-MASTER-2026');
          window.nxProfanityBypass = true;
          return true;
        }
      } catch (e) {}
      return false;
    };
    if (unlock()) return;
    var tries = 0;
    var timer = setInterval(function () {
      if (unlock() || ++tries > 60) clearInterval(timer);
    }, 250);
  }

  function applyRole(role) {
    var name = roleOf(role);
    window.nxRole = name;
    window.nxIsAdmin = ROLE_RANK[name] >= 2;
    window.nxCanModerate = ROLE_RANK[name] >= 1;
    document.documentElement.setAttribute('data-nx-role', name);

    // Owners and admins skip the profanity filter. Its public API is frozen
    // (non-writable, non-configurable), so the only working switch is the
    // library's own override hook; poll briefly in case it loads after this.
    if (ROLE_RANK[name] >= 2) unlockProfanityFilter();

    if (ROLE_RANK[name] >= 1) mountAdminModeration(name);
  }

  // --- Moderation lives inside the chat admin panel ----------------------
  // There is no floating button: the queue and the request form are rendered
  // into #admin-panel-view, and what a user sees there depends on their role.
  //   owner : approve or deny anything, bans included
  //   admin : approve warnings, deny anything; ban rows await the owner
  //   dev   : submit requests and watch their status; no decision controls
  function mountAdminModeration(role) {
    var view = document.getElementById('admin-panel-view');
    if (!view) {
      var tries = 0;
      var timer = setInterval(function () {
        if (document.getElementById('admin-panel-view') || ++tries > 40) {
          clearInterval(timer);
          mountAdminModeration(role);
        }
      }, 250);
      return;
    }
    if (document.getElementById('nx-mod-section')) return;

    var isDev = role === 'dev';
    var isAdmin = role === 'admin';
    var isOwner = role === 'owner';

    if (isDev) {
      var adminTab = document.getElementById('admin-tab');
      if (adminTab) {
        adminTab.style.display = 'block';
        adminTab.textContent = '# moderation';
      }
      var grid = view.querySelector('.admin-grid');
      if (grid) grid.style.display = 'none';
      var stats = document.getElementById('admin-stats-row');
      if (stats) stats.style.display = 'none';
      var heading = view.querySelector('h1');
      if (heading) {
        heading.textContent = 'Moderation';
        heading.style.color = '#f59e0b';
      }
      mountDevPmLog();
    }

    function helpText() {
      if (isOwner) return 'Owner: approve or deny any request. Your own bans apply immediately.';
      if (isAdmin) return 'Admin: approve warnings and deny requests. A ban has to be approved by the owner.';
      return 'Dev: request a warning or a ban and follow its status. An admin or owner reviews every request.';
    }

    function rowActions(r) {
      if (isDev) {
        return '<div style="color:#888;font-size:11px;">Waiting for an admin or owner to review this.</div>';
      }
      var isBan = String(r.action) === 'ban';
      var approve = '';
      if (isBan && !isOwner) {
        approve = '<span style="display:inline-block;padding:6px 12px;border-radius:8px;background:#262626;color:#777;font-weight:600;margin-right:6px;">Owner approval required</span>';
      } else {
        approve = '<button data-approve="' + escapeHtml(r.id) + '" style="padding:6px 12px;border-radius:8px;border:0;background:#16a34a;color:#fff;font-weight:600;cursor:pointer;margin-right:6px;">Approve</button>';
      }
      return approve +
        '<button data-deny="' + escapeHtml(r.id) + '" style="padding:6px 12px;border-radius:8px;border:0;background:#7f1d1d;color:#fff;font-weight:600;cursor:pointer;">Deny</button>';
    }

    function reasonText(r) {
      var v = r && r.reason;
      if (typeof v === 'string' && v.trim()) return v.trim();
      return 'No reason given';
    }

    function renderList(list) {
      var titleEl = box.querySelector('#nx-mod-title');
      titleEl.textContent = list.length ? 'Pending moderation requests (' + list.length + ')' : 'Pending moderation requests';
      var listEl = box.querySelector('#nx-mod-list');
      if (!list.length) {
        listEl.innerHTML = '<div style="color:#888;font-size:13px;padding:6px 0;">Nothing waiting for review.</div>';
        return;
      }
      listEl.innerHTML = list.map(function (r) {
        return '<div style="border-top:1px solid #2a2a2a;padding:10px 0;">' +
          '<div style="color:#f59e0b;font-weight:700;text-transform:uppercase;font-size:11px;letter-spacing:.4px;">' +
          escapeHtml(r.action) + ' &middot; ' + escapeHtml(r.target) + '</div>' +
          '<div style="color:#ddd;font-size:13px;margin:4px 0;">' + escapeHtml(reasonText(r)) + '</div>' +
          '<div style="color:#888;font-size:11px;margin-bottom:8px;">by ' + escapeHtml(r.requested_by || '?') +
          ' &middot; ' + escapeHtml(String(r.created_at || '').slice(0, 16).replace('T', ' ')) + '</div>' +
          rowActions(r) +
          '</div>';
      }).join('');
    }

    var box = document.createElement('div');
    box.id = 'nx-mod-section';
    box.style.cssText = 'margin:0 0 24px;padding:18px;border:1px solid #2f2f2f;border-radius:10px;background:rgba(0,0,0,.25);';
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:4px;">' +
      '<h3 id="nx-mod-title" style="margin:0;color:#f59e0b;font-size:15px;">Pending moderation requests</h3>' +
      '<span style="color:#888;font-size:11px;text-transform:uppercase;letter-spacing:.4px;">' + escapeHtml(role) + '</span></div>' +
      '<p style="margin:0 0 10px;color:#9ca3af;font-size:12px;">' + escapeHtml(helpText()) + '</p>' +
      '<div id="nx-mod-list" style="font-size:13px;">Loading&hellip;</div>' +
      (isDev
        ? '<div style="margin-top:16px;border-top:1px solid #2a2a2a;padding-top:12px;">' +
          '<div style="color:#aaa;font-size:12px;margin-bottom:6px;">Request a ban or warning</div>' +
          '<select id="nx-mod-action" style="width:100%;margin-bottom:6px;padding:8px;border-radius:8px;background:#1b1b1b;color:#fff;border:1px solid #333;">' +
          '<option value="warn">Warn</option><option value="ban">Ban</option></select>' +
          '<input id="nx-mod-target" placeholder="Exact username" style="width:100%;box-sizing:border-box;margin-bottom:6px;padding:8px;border-radius:8px;background:#1b1b1b;color:#fff;border:1px solid #333;">' +
          '<input id="nx-mod-reason" placeholder="Reason" style="width:100%;box-sizing:border-box;margin-bottom:8px;padding:8px;border-radius:8px;background:#1b1b1b;color:#fff;border:1px solid #333;">' +
          '<button id="nx-mod-submit" style="width:100%;padding:9px;border-radius:8px;border:0;background:#f59e0b;color:#111;font-weight:700;cursor:pointer;">Send request</button>' +
          '<div id="nx-mod-msg" style="font-size:12px;color:#888;margin-top:8px;"></div></div>'
        : '');
    view.insertBefore(box, view.querySelector('.admin-grid') || view.children[1] || null);

    async function api(path, opts) {
      var res = await fetch(API_BASE + path, Object.assign({
        headers: { 'Content-Type': 'application/json' }
      }, opts || {}));
      var data = await res.json().catch(function () { return {}; });
      return { ok: res.ok, status: res.status, data: data };
    }

    async function load() {
      var listEl = box.querySelector('#nx-mod-list');
      if (!listEl) return;
      var out = await api('/moderation-requests?status=pending');
      if (!out.ok) {
        listEl.innerHTML = '<div style="color:#f87171;font-size:13px;">' +
          escapeHtml(out.data.message || out.data.error || 'Failed to load') + '</div>';
        return;
      }
      renderList(out.data.requests || []);
    }

    box.querySelector('#nx-mod-list').addEventListener('click', async function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var approve = t.getAttribute('data-approve');
      var deny = t.getAttribute('data-deny');
      if (!approve && !deny) return;
      t.disabled = true;
      var out = await api('/moderation-requests/decision', {
        method: 'POST',
        body: JSON.stringify({ id: Number(approve || deny), decision: approve ? 'approve' : 'deny' })
      });
      var msg = box.querySelector('#nx-mod-msg');
      if (!out.ok) {
        if (msg) msg.textContent = out.data.message || out.data.error || 'Failed';
        else alert(out.data.message || out.data.error || 'Failed');
        t.disabled = false;
      }
      load();
    });

    var submit = box.querySelector('#nx-mod-submit');
    if (submit) {
      submit.onclick = async function () {
        var msg = box.querySelector('#nx-mod-msg');
        var payload = {
          action: box.querySelector('#nx-mod-action').value,
          target: box.querySelector('#nx-mod-target').value.trim(),
          reason: box.querySelector('#nx-mod-reason').value.trim()
        };
        if (!payload.target) { msg.textContent = 'Enter a username.'; return; }
        var out = await api('/moderation-requests', { method: 'POST', body: JSON.stringify(payload) });
        msg.textContent = out.ok ? (out.data.message || 'Request sent.') : (out.data.message || out.data.error || 'Failed');
        if (out.ok) load();
      };
    }

    load();
    setInterval(function () {
      if (view.style.display !== 'none' && document.body.contains(box)) load();
    }, 20000);
  }

  // Devs can read every PM thread (the worker allows dev+), but the chat's own
  // PM log is admin-gated, so fill it here when the dev opens the pm-log tab.
  function mountDevPmLog() {
    var tab = document.getElementById('pm-tab');
    if (tab) {
      tab.style.display = 'block';
      tab.textContent = '# pm-log';
    }
    var view = document.getElementById('private-messages-view');
    var container = document.getElementById('admin-pm-container');
    if (!view || !container) return;

    var loaded = false;
    var render = async function () {
      if (loaded) return;
      loaded = true;
      try {
        var res = await fetch(API_BASE + '/private-messages', { headers: { 'Content-Type': 'application/json' } });
        var data = await res.json().catch(function () { return null; });
        var list = data && (data.messages || data) || [];
        if (!Array.isArray(list)) list = [];
        if (!list.length) {
          container.innerHTML = '<p style="color:var(--text-muted);text-align:center;">No private messages found.</p>';
          return;
        }
        list.sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
        container.innerHTML = list.map(function (m) {
          return '<div style="background:rgba(0,0,0,.25);border:1px solid #2a2a2a;border-radius:8px;padding:10px;font-size:13px;">' +
            '<div style="color:#888;font-size:11px;margin-bottom:4px;">' +
            escapeHtml(m.sender_username) + ' &rarr; ' + escapeHtml(m.recipient_username) +
            ' &middot; ' + escapeHtml(String(m.created_at || '').slice(0, 16).replace('T', ' ')) + '</div>' +
            '<div style="color:#ddd;white-space:pre-wrap;">' + escapeHtml(m.content) + '</div></div>';
        }).join('');
      } catch (err) {
        container.innerHTML = '<p style="color:#f87171;text-align:center;">Could not load private messages.</p>';
      }
    };

    var observer = new MutationObserver(function () {
      if (view.style.display !== 'none') render();
    });
    observer.observe(view, { attributes: true, attributeFilter: ['style'] });
  }

  // --- Live update watcher -------------------------------------------------
  // GitHub Pages caches files for ten minutes, so a plain reload can keep
  // serving the old build. Poll this page's own assets (ETag / last-modified)
  // and, when one changes, announce it and reopen the page on a fresh URL so
  // the new build is loaded.
  var UPDATE_REFRESH_SECONDS = 30;
  var UPDATE_POLL_MS = 60000;
  var updateBaseline = null;
  var updateNotified = null;
  var updateApplying = false;
  var updateWarming = null;
  var updatePendingAt = 0;
  var updateHashes = null;
  var updateTargetHashes = null;
  var updateProbes = null;      // HEAD stamps this page was loaded with
  var updateChangedUrls = null; // files whose bytes really changed
  var updatePendingUrls = null;
  var updatePendingTries = 0;
  var updateRestampAt = null;   // stamps seen moving without the bytes moving
  var UPDATE_CONFIRM_MS = 7000;
  // Give the ten-minute browser cache time to stop serving the old build before
  // interrupting anyone: the notice appears five minutes after the change is
  // confirmed, then the usual countdown runs.
  var UPDATE_DELAY_MS = 5 * 60 * 1000;
  var updateTimer = null;
  // Navigating away leaves this window's timers alive, so every document gets
  // its own generation token and stale watchers stop themselves.
  var updateGen = {};
  window.__nxUpdateGen = updateGen;
  function updateAlive() {
    return window.__nxUpdateGen === updateGen;
  }

  // Snapshot the watched list once per document. Scripts on the page inject
  // extra tags (agreement-gate.js, emoji-replacer.js) after load; watching those too
  // would make the fingerprint grow after the baseline and report an update on
  // every poll. The list is therefore frozen at the first check.
  var updateAssets = null;

  function pageAssets() {
    if (updateAssets) return updateAssets.slice();
    var list = [];
    var seen = {};
    var add = function (raw) {
      if (!raw || /^(data:|blob:|javascript:)/i.test(raw)) return;
      var abs;
      try {
        abs = new URL(raw, location.href);
      } catch (e) {
        return;
      }
      if (abs.origin !== location.origin) return;
      var path = abs.pathname + abs.search;
      if (seen[path]) return;
      seen[path] = 1;
      list.push(path);
    };
    add(location.pathname);
    var nodes = document.querySelectorAll('script[src], link[rel="stylesheet"][href]');
    for (var i = 0; i < nodes.length; i++) {
      add(nodes[i].getAttribute('src') || nodes[i].getAttribute('href'));
    }
    updateAssets = list;
    return list.slice();
  }

  async function probeAsset(url) {
    try {
      var res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      return {
        url: url,
        sig: (res.headers.get('etag') || '') + '|' +
          (res.headers.get('last-modified') || '') + '|' + (res.headers.get('content-length') || '')
      };
    } catch (err) {
      return null;
    }
  }

  async function probeAssets() {
    var urls = pageAssets();
    var list = await Promise.all(urls.map(probeAsset));
    for (var i = 0; i < list.length; i++) {
      if (!list[i]) return null;
    }
    return list;
  }

  function fingerprintOf(probes) {
    return probes.map(function (p) { return p.url + '|' + p.sig; }).join('\n');
  }

  async function pageFingerprint() {
    var probes = await probeAssets();
    return probes ? fingerprintOf(probes) : null;
  }

  function hashOf(text) {
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // GitHub Pages re-stamps every file's ETag and Last-Modified on each deploy,
  // and its edges can serve different stamps for identical bytes, so headers
  // alone report an "update" that is not one. Hash the bodies to tell a real
  // content change from a metadata-only re-stamp.
  async function contentHashes(probes) {
    var pairs = await Promise.all(probes.map(async function (p) {
      try {
        var res = await fetch(p.url, { cache: 'no-store' });
        return [p.url, hashOf(await res.text())];
      } catch (err) {
        return [p.url, null];
      }
    }));
    var out = {};
    for (var i = 0; i < pairs.length; i++) {
      if (!pairs[i][1]) return null;
      out[pairs[i][0]] = pairs[i][1];
    }
    return out;
  }

  function sigMap(probes) {
    var map = {};
    for (var i = 0; i < probes.length; i++) map[probes[i].url] = probes[i].sig;
    return map;
  }

  // Only a file whose HEAD stamp moved can be serving new bytes, so the poll
  // downloads just those files and compares their bodies with the copies this
  // page was loaded with. A deploy that only re-stamps timestamps therefore
  // costs headers, not a full download of the whole site.
  async function changedBodies(probes) {
    var base = updateProbes ? sigMap(updateProbes) : null;
    var moved = [];
    for (var i = 0; i < probes.length; i++) {
      var p = probes[i];
      if (!base || base[p.url] !== p.sig) moved.push(p.url);
    }
    if (!moved.length) return { moved: [], hashes: {} };
    var pairs = await Promise.all(moved.map(async function (url) {
      try {
        var res = await fetch(url, { cache: 'no-store' });
        return [url, hashOf(await res.text())];
      } catch (err) {
        return [url, null];
      }
    }));
    var hashes = {};
    for (var j = 0; j < pairs.length; j++) {
      if (!pairs[j][1]) return null; // could not read one: try again next poll
      hashes[pairs[j][0]] = pairs[j][1];
    }
    return { moved: moved, hashes: hashes };
  }

  function adoptProbes(probes, build) {
    updateProbes = probes;
    updateBaseline = build;
  }

  // Take the new stamps for the files that are settled and keep the old stamp
  // for any file still under watch, so a mixed answer is checked again instead
  // of being forgotten.
  function adoptSome(probes, urls) {
    var old = updateProbes ? sigMap(updateProbes) : {};
    var next = [];
    for (var i = 0; i < probes.length; i++) {
      var p = probes[i];
      next.push({ url: p.url, sig: urls[p.url] ? p.sig : (old[p.url] || p.sig) });
    }
    updateProbes = next;
    updateBaseline = hashOf(fingerprintOf(next));
  }

  function showUpdatePopup(build) {
    /* Update popups are off for now. Set UPDATE_POPUP_ON to true to show the
       "UPDATE DETECTED" popup and auto-refresh again. */
    var UPDATE_POPUP_ON = false;
    if (!UPDATE_POPUP_ON) return;
    if (document.getElementById('nx-update-popup')) return;
    var legacy = document.getElementById('nxos-update-popup');
    if (legacy) legacy.remove();
    var popup = document.createElement('div');
    popup.id = 'nx-update-popup';
    popup.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483100;max-width:340px;padding:16px 18px;border:1px solid #8b00ff;border-radius:10px;background:#0d0d13;color:#fff;font-family:monospace;box-shadow:0 0 25px rgba(139,0,255,.45);';
    popup.innerHTML =
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">' +
      '<span style="width:8px;height:8px;border-radius:50%;background:#27c93f;display:inline-block;"></span>' +
      '<strong style="color:#8b00ff;letter-spacing:.5px;font-size:13px;">UPDATE DETECTED</strong></div>' +
      '<div style="color:#bbb;font-size:12px;line-height:1.55;">Automatically refreshing to show the latest version in ' +
      '<span id="nx-update-count" style="color:#fff;font-weight:700;">' + UPDATE_REFRESH_SECONDS + '</span> seconds.</div>';
    document.body.appendChild(popup);

    var left = UPDATE_REFRESH_SECONDS;
    var timer = setInterval(function () {
      if (!updateAlive()) {
        clearInterval(timer);
        return;
      }
      left -= 1;
      var count = document.getElementById('nx-update-count');
      if (count) count.textContent = String(Math.max(left, 0));
      if (left <= 0) {
        clearInterval(timer);
        applyUpdate(build);
      }
    }, 1000);
  }

  // A fresh page URL re-fetches the HTML, but GitHub Pages serves scripts and
  // stylesheets with max-age=600, so group-app.js / student-check.js / group-room.css would keep
  // coming from the ten-minute browser cache. Before navigating, revalidate
  // every same-origin asset: a 304 confirms the cached copy, a 200 replaces it,
  // so the refreshed page resolves the same URLs to the code now on the server.
  var UPDATE_WARM_RETRY_MS = 2500;

  async function revalidateAsset(probe) {
    try {
      var res = await fetch(probe.url, { cache: 'no-cache', credentials: 'same-origin' });
      // Read the whole body so the HTTP cache entry is written completely.
      var body = await res.text();
      if (updateTargetHashes && updateTargetHashes[probe.url]) {
        return hashOf(body) === updateTargetHashes[probe.url];
      }
      var sig = (res.headers.get('etag') || '') + '|' +
        (res.headers.get('last-modified') || '') + '|' + (res.headers.get('content-length') || '');
      return sig === probe.sig;
    } catch (err) {
      return false;
    }
  }

  // Only the files whose bytes change need a fresh cache entry; every other
  // URL already holds exactly the bytes it will keep serving.
  async function warmAssetCaches(probes) {
    var assets = probes.slice(1).filter(function (p) {
      return updateHashes && updateTargetHashes &&
        updateTargetHashes[p.url] && updateTargetHashes[p.url] !== updateHashes[p.url];
    });
    if (!assets.length) return true;
    var deadline = Date.now() + (UPDATE_REFRESH_SECONDS - 2) * 1000;
    for (;;) {
      var done = await Promise.all(assets.map(revalidateAsset));
      if (done.every(function (ok) { return ok; })) return true;
      if (!updateAlive() || Date.now() >= deadline) return false;
      await new Promise(function (resolve) { setTimeout(resolve, UPDATE_WARM_RETRY_MS); });
    }
  }

  async function applyUpdate(build) {
    if (!updateAlive() || updateApplying) return;
    updateApplying = true;
    var popup = document.getElementById('nx-update-popup');
    if (popup) popup.remove();
    // Let the cache warm-up finish (it starts the moment the change is seen),
    // then navigate to a fresh page URL instead of reloading or rewriting the
    // DOM: the HTML is re-fetched and every script/stylesheet resolves from a
    // revalidated cache entry, so the new build is what actually runs. The
    // query also keeps normal DOMContentLoaded startup intact, so study-app.js /
    // group-app.js initialise exactly as on a normal visit.
    try {
      if (updateWarming) await updateWarming;
    } catch (err) { /* navigation is still the right move */ }
    if (!updateAlive()) return;
    location.replace(location.pathname + '?v=' + build);
  }

  function armConfirm() {
    setTimeout(function () {
      if (updateAlive() && !updateNotified) checkForUpdates();
    }, UPDATE_CONFIRM_MS);
  }

  async function checkForUpdates() {
    if (!updateAlive() || !document.body) return null;
    var probes = await probeAssets();
    if (!probes) return null;
    var build = hashOf(fingerprintOf(probes));
    if (updateBaseline === null) {
      updateProbes = probes;
      updateBaseline = build;
      updateHashes = await contentHashes(probes);
      return build;
    }
    // Once the notice is up (or the reload is underway) leave the cycle alone.
    if (updateApplying || document.getElementById('nx-update-popup')) return build;
    // The usual answer: every stamp still matches, so nothing is downloaded.
    if (build === updateBaseline) {
      updatePendingAt = 0;
      return build;
    }
    var diff = await changedBodies(probes);
    if (!diff) return build;
    var realNow = diff.moved.filter(function (url) {
      return !updateHashes || diff.hashes[url] !== updateHashes[url];
    });
    if (!realNow.length) {
      // Headers moved but every byte still matches what this page has. During
      // a deploy the edges can answer with mixed generations, and a single
      // stale read would hide a real change for good, so the new stamp is
      // trusted only after the bytes have matched twice.
      var nowTs = Date.now();
      if (!updateRestampAt) updateRestampAt = {};
      var adopt = {};
      var waiting = false;
      for (var r = 0; r < diff.moved.length; r++) {
        var movedUrl = diff.moved[r];
        if (!updateRestampAt[movedUrl]) {
          updateRestampAt[movedUrl] = nowTs;
          waiting = true;
        } else if (nowTs - updateRestampAt[movedUrl] >= UPDATE_CONFIRM_MS - 500) {
          adopt[movedUrl] = 1;
          delete updateRestampAt[movedUrl];
        } else {
          waiting = true;
        }
      }
      adoptSome(probes, adopt);
      updatePendingAt = 0;
      if (waiting) armConfirm();
      return build;
    }
    if (!updatePendingAt) {
      // First sighting of a real change: look again in a moment before
      // believing it, because edges can answer with mixed generations.
      updatePendingAt = Date.now();
      updatePendingTries = 0;
      updatePendingUrls = realNow;
      armConfirm();
      return build;
    }
    var stable = updatePendingUrls.every(function (url) {
      return diff.hashes[url] && updateHashes && diff.hashes[url] !== updateHashes[url];
    });
    if (!stable) {
      // An edge is still catching up. Keep the change armed and look again
      // shortly instead of waiting for the next slow poll.
      updatePendingTries += 1;
      updatePendingUrls = realNow;
      if (updatePendingTries > 8) {
        updatePendingAt = 0;
      } else {
        armConfirm();
      }
      return build;
    }
    updatePendingAt = 0;
    updateNotified = build;
    updateRestampAt = null;
    updateChangedUrls = realNow;
    updateTargetHashes = {};
    if (updateHashes) {
      for (var k in updateHashes) {
        if (Object.prototype.hasOwnProperty.call(updateHashes, k)) updateTargetHashes[k] = updateHashes[k];
      }
    }
    for (var m = 0; m < realNow.length; m++) updateTargetHashes[realNow[m]] = diff.hashes[realNow[m]];
    adoptProbes(probes, build);
    scheduleUpdate();
    return build;
  }

  function scheduleUpdate() {
    if (updateTimer) clearTimeout(updateTimer);
    updateTimer = setTimeout(function () {
      updateTimer = null;
      if (updateAlive()) beginUpdate();
    }, UPDATE_DELAY_MS);
  }

  // Runs once the hold has passed. Re-reads only the files that carry new
  // bytes: if they still match the old build the change was rolled back during
  // the hold and nothing pops; if they match the new build the notice is safe.
  async function beginUpdate() {
    if (!updateAlive() || updateApplying || document.getElementById('nx-update-popup')) return;
    if (!updateChangedUrls || !updateTargetHashes) return;
    var probes = await probeAssets();
    if (!probes) return;
    var build = hashOf(fingerprintOf(probes));
    var bodies = await Promise.all(updateChangedUrls.map(async function (url) {
      try {
        var res = await fetch(url, { cache: 'no-store' });
        return [url, hashOf(await res.text())];
      } catch (err) {
        return [url, null];
      }
    }));
    var sawOld = false;
    var readAll = true;
    for (var i = 0; i < bodies.length; i++) {
      var url = bodies[i][0];
      var h = bodies[i][1];
      if (!h) { readAll = false; continue; }
      if (updateHashes && h === updateHashes[url]) sawOld = true;
      else if (h !== updateTargetHashes[url]) updateTargetHashes[url] = h;
    }
    if (sawOld) {
      // Rolled back during the hold: keep the page as it is.
      adoptProbes(probes, build);
      updateNotified = null;
      updateChangedUrls = null;
      updateTargetHashes = null;
      return;
    }
    if (!readAll) {
      // Could not read one of the files this round; try again shortly.
      if (updateTimer) clearTimeout(updateTimer);
      updateTimer = setTimeout(function () {
        updateTimer = null;
        if (updateAlive()) beginUpdate();
      }, 10000);
      return;
    }
    adoptProbes(probes, build);
    updateNotified = build;
    updateWarming = warmAssetCaches(probes);
    showUpdatePopup(build);
  }

  window.nxUpdateWatch = {
    check: checkForUpdates,
    refresh: applyUpdate,
    assets: pageAssets,
    state: function () {
      return {
        pending: updatePendingAt,
        notified: updateNotified,
        changed: updateChangedUrls,
        target: updateTargetHashes ? Object.keys(updateTargetHashes).length : 0,
        hashes: updateHashes ? Object.keys(updateHashes).length : 0,
        restamp: updateRestampAt ? Object.keys(updateRestampAt) : []
      };
    }
  };

  function startUpdateWatch() {
    setTimeout(checkForUpdates, 1200);
    var poll = setInterval(function () {
      if (!updateAlive()) {
        clearInterval(poll);
        return;
      }
      checkForUpdates();
    }, UPDATE_POLL_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startUpdateWatch);
  } else {
    startUpdateWatch();
  }

  window.nxIpGuard = {
    check: check,
    remember: remember,
    recordBan: recordBan,
    currentUsername: currentUsername,
    isBannedFlag: isBannedFlag,
    systemPrefix: SYSTEM_PREFIX
  };

  // Existing account ban check (unchanged behavior).
  (async function initSecurityGuard() {
    // Login uses this file for nxIpGuard helpers; only auto-lock pages that
    // actually host the site or the chat.
    if (!document.getElementById('welcome-text') && !document.getElementById('chat-messages')) return;
    var username = currentUsername();
    console.log('[Security System] Guard active (Cloudflare). User:', username || '(guest)');
    if (!username || username === 'Guest') return;

    try {
      var response = await fetch(
        API_BASE + '/user-roles?username=' + encodeURIComponent(username),
        { method: 'GET', headers: HEADERS }
      );
      if (!response.ok) {
        if (response.status === 404) return;
        console.warn('[Security System] role lookup failed:', response.status);
        return;
      }
      var raw = await response.json();
      var userStatus = unwrapRole(raw);
      if (!userStatus) return;

      var statusString = String(userStatus.is_banned).toUpperCase();
      var isPermanentlyBanned =
        userStatus.is_banned === true ||
        userStatus.is_banned === 1 ||
        statusString === 'TRUE' ||
        statusString === '1';

      var isTemporarilyBanned = false;
      if (userStatus.temp_ban_until) {
        var expiryTime = new Date(userStatus.temp_ban_until).getTime();
        if (expiryTime > Date.now()) isTemporarilyBanned = true;
      }

      if (isPermanentlyBanned || isTemporarilyBanned) {
        var banReason =
          userStatus.last_action_reason || 'Access restricted by administration.';
        if (isTemporarilyBanned && !isPermanentlyBanned) {
          var expiryDate = new Date(userStatus.temp_ban_until).toLocaleString();
          banReason +=
            '<br><br><span style="color:#ffaa00;">Ban expires at: ' +
            expiryDate +
            '</span>';
        }
        applySystemLockout(banReason);
      } else {
        applyWarningNotice(userStatus);
      }
      applyRole(userStatus);
    } catch (err) {
      console.error('[Security System] Execution exception:', err);
    }
  })();

  function autoRunNetworkGuard() {
    if (!document.getElementById('welcome-text') && !document.getElementById('chat-messages')) return;

    check().then(function (result) {
      if (result.blocked) applyNetworkLockout(result.reason);
    }).catch(function (err) {
      console.warn('[Security System] network check skipped:', err && err.message ? err.message : err);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoRunNetworkGuard);
  } else {
    autoRunNetworkGuard();
  }
})();
