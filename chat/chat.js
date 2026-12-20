// --- CONFIGURATION: Turso via Vercel API (replaces Supabase) ---
const TURSO_API_BASE = 'https://apithingy.jlsniperelite4.workers.dev';
const TURSO_HEADERS = { 'Content-Type': 'application/json' };

// One place for every new-message alert. The service worker turns it into a
// notification when needed and tells any open chat tab to load the new row.
window.nxNotifyNewMessage = function (opts) {
    if (!opts) return;
    const payload = {
        title: opts.title || 'Null X Chat',
        body: opts.body || 'New message',
        url: './chat.html',
        tag: opts.tag || ('general-' + Date.now())
    };
    if (opts.username) payload.username = opts.username;
    if (opts.category) payload.category = opts.category;
    fetch(TURSO_API_BASE + '/push-test', {
        method: 'POST',
        headers: TURSO_HEADERS,
        body: JSON.stringify(payload),
        keepalive: true
    }).catch(() => {});
};

/** Cloudflare may return { success, users/messages } or a raw array */
function unwrapList(data, key) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data[key])) return data[key];
    if (data && Array.isArray(data.data)) return data.data;
    return [];
}
function unwrapOne(data, key) {
    if (!data || typeof data !== 'object') return data;
    if (Array.isArray(data)) return data[0] || null;
    if (data[key] && Array.isArray(data[key])) return data[key][0] || null;
    if (data.user) return data.user;
    if (data.id !== undefined || data.username !== undefined) return data;
    return data;
}


// --- ONLINE STATUS TRACKING (mouse movement) ---
let lastMouseActivity = Date.now();
let userActivityTrackingInterval = null;

function trackUserActivity() {
    lastMouseActivity = Date.now();
}

// Add input listeners globally to track activity. Touch and scroll count
// too, so a phone or a trackpad-only visit can still turn the dot green.
document.addEventListener('mousemove', trackUserActivity);
document.addEventListener('keypress', trackUserActivity);
document.addEventListener('click', trackUserActivity);
document.addEventListener('touchstart', trackUserActivity, { passive: true });
document.addEventListener('scroll', trackUserActivity, { passive: true });

function isBannedFlag(val) {
  if (val === true || val === 1 || val === "1") return true;
  if (val == null) return false;
  const s = String(val).toLowerCase().trim();
  return s === "true" || s === "1" || s === "yes";
}
function isAdminFlag(val) {
  if (val === true || val === 1 || val === "1") return true;
  if (val == null) return false;
  const s = String(val).toLowerCase().trim();
  return s === "true" || s === "1" || s === "yes";
}
function isAdminRoleTag(tag) {
  if (!tag) return false;
  const s = String(tag).toLowerCase().trim();
  return s === "admin" || s === "owner" || s === "mod" || s === "moderator" || s === "staff";
}
function isAdminProfile(profile) {
  if (!profile) return false;
  return isAdminFlag(profile.is_admin) || isAdminRoleTag(profile.role_tag);
}

// Presence is a small Discord-style dot: green = active, yellow = open but
// idle, hollow = offline. Every open chat tab sends a heartbeat. While the
// tab is idle the heartbeat writes a timestamp a few minutes in the past, so
// other people see yellow and not green. A tab can stay open for hours and
// keep its yellow dot. Only the last tab that closes marks the user offline.
const NX_ACTIVE_MS = 90 * 1000;
const NX_IDLE_SEEN_MS = 2 * 60 * 1000; // heartbeat age while the tab is idle
const NX_OFFLINE_MS = 30 * 60 * 1000; // no heartbeat for 30 minutes = offline

// Original image content is kept in memory for the edit/copy menu. The DOM
// image may use a temporary blob URL, so it cannot be used to rebuild a post.
const nxImageRawById = new Map();
window.nxImageRawFor = (id) => nxImageRawById.get(String(id)) || '';

function nxPresenceState(lastSeen) {
  const seen = lastSeen ? new Date(lastSeen).getTime() : NaN;
  if (!isFinite(seen)) return 'offline';
  const age = Date.now() - seen;
  if (age < NX_ACTIVE_MS) return 'online';
  if (age < NX_OFFLINE_MS) return 'idle';
  return 'offline';
}

function nxPresenceDot(lastSeen, extraClass) {
  const state = nxPresenceState(lastSeen);
  const label = state === 'online' ? 'Online' : (state === 'idle' ? 'Inactive' : 'Offline');
  return `<span class="nx-status-dot ${state}${extraClass ? ' ' + extraClass : ''}" title="${label}" aria-label="${label}"></span>`;
}

// Attachment messages keep the file URL on the first line and an optional
// caption after it. Old one-line image messages still render exactly as before.
function nxSplitAttachment(content, marker) {
  const text = String(content == null ? '' : content);
  if (!marker || text.indexOf(marker) !== 0) return { isAttachment: false, src: '', caption: '' };
  const rest = text.slice(marker.length);
  const breakAt = rest.indexOf('\n');
  return {
    isAttachment: true,
    src: (breakAt === -1 ? rest : rest.slice(0, breakAt)).trim(),
    caption: breakAt === -1 ? '' : rest.slice(breakAt + 1).trim()
  };
}

function nxEscapeText(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br>');
}

function nxRenderCaption(caption) {
  if (!caption) return '';
  const text = String(caption);
  const html = typeof window.nxRenderMessageBody === 'function'
    ? window.nxRenderMessageBody(text)
    : nxEscapeText(text);
  return `<div class="chat-attachment-caption">${html}</div>`;
}

window.nxPresenceState = nxPresenceState;
window.nxPresenceDot = nxPresenceDot;
window.nxSplitAttachment = nxSplitAttachment;
window.nxRenderCaption = nxRenderCaption;



async function patchUserRoleByUsername(username, fields) {
  const clean = String(username || '').replace(/^@/, '').trim();
  if (!clean) throw new Error('username required');

  // PATCH API now accepts username in the query OR body
  const res = await fetch(`${TURSO_API_BASE}/user-roles?username=${encodeURIComponent(clean)}`, {
    method: 'PATCH',
    headers: TURSO_HEADERS,
    body: JSON.stringify({ username: clean, ...fields })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || ('HTTP ' + res.status));
  }

  // Count permanent bans per IP. The fourth ban on the same network creates
  // the shared IP block that Login and the page guard check.
  if (fields && fields.is_banned === true && window.nxIpGuard) {
    window.nxIpGuard.recordBan(clean).catch(function (err) {
      console.warn('IP ban count skipped:', err && err.message ? err.message : err);
    });
  }
  return res;
}


/** Thin helpers matching old Supabase response shapes where practical */
async function tursoGet(path) {
  const res = await fetch(`${TURSO_API_BASE}${path}`, { headers: TURSO_HEADERS });
  return res;
}
async function tursoJson(path, options = {}) {
  const res = await fetch(`${TURSO_API_BASE}${path}`, {
    headers: { ...TURSO_HEADERS, ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => null);
  return { res, data };
}

const DEFAULT_PFP = "https://glaxyias.github.io/UBG/imgs/newpfp.png";
let allUsers = [];

// --- ESCALATING SPAM COOLDOWN ---
// Two messages inside 5s trigger a 10s block. Each repeat doubles it
// (10s, 20s, 40s ... 5 min) and the strike count resets after 10 quiet minutes.
const SPAM_FAST_GAP_MS = 5000;
const SPAM_BASE_DELAY_MS = 10000;
const SPAM_MAX_DELAY_MS = 5 * 60 * 1000;
const SPAM_RESET_MS = 10 * 60 * 1000;
const SPAM_STORAGE_PREFIX = 'nullchat_spam_v1_';
let nxSpamMemory = { owner: '', lastSentAt: 0, stage: 0, cooldownUntil: 0 };

function nxSpamOwner() {
    try { return String(localStorage.getItem('chatUser') || 'guest').trim().toLowerCase(); }
    catch (e) { return 'guest'; }
}

function nxSpamStorageKey() {
    return SPAM_STORAGE_PREFIX + encodeURIComponent(nxSpamOwner());
}

function nxSpamResetState() {
    nxSpamMemory = { owner: nxSpamOwner(), lastSentAt: 0, stage: 0, cooldownUntil: 0 };
    return nxSpamMemory;
}

function nxSpamLoad() {
    const owner = nxSpamOwner();
    if (nxSpamMemory.owner !== owner) {
        nxSpamMemory = { owner: owner, lastSentAt: 0, stage: 0, cooldownUntil: 0 };
        try {
            const raw = localStorage.getItem(nxSpamStorageKey());
            if (raw) {
                const saved = JSON.parse(raw);
                if (saved && typeof saved === 'object') {
                    nxSpamMemory.lastSentAt = Number(saved.lastSentAt) || 0;
                    nxSpamMemory.stage = Math.max(0, Number(saved.stage) || 0);
                    nxSpamMemory.cooldownUntil = Number(saved.cooldownUntil) || 0;
                }
            }
        } catch (e) {}
    }

    const now = Date.now();
    if (nxSpamMemory.lastSentAt && now - nxSpamMemory.lastSentAt > SPAM_RESET_MS) {
        nxSpamMemory.lastSentAt = 0;
        nxSpamMemory.stage = 0;
        nxSpamMemory.cooldownUntil = 0;
        nxSpamSave();
    }
    return nxSpamMemory;
}

function nxSpamSave() {
    try { localStorage.setItem(nxSpamStorageKey(), JSON.stringify(nxSpamMemory)); } catch (e) {}
}

function nxSpamGate() {
    const state = nxSpamLoad();
    const now = Date.now();
    if (state.cooldownUntil > now) {
        return { ok: false, left: Math.ceil((state.cooldownUntil - now) / 1000) };
    }
    return { ok: true, left: 0 };
}

function nxSpamRegisterSend() {
    const state = nxSpamLoad();
    const now = Date.now();
    const gap = state.lastSentAt ? now - state.lastSentAt : Infinity;

    if (gap < SPAM_FAST_GAP_MS) {
        state.stage = Math.min(state.stage + 1, 8);
        const delay = Math.min(
            SPAM_BASE_DELAY_MS * Math.pow(2, state.stage - 1),
            SPAM_MAX_DELAY_MS
        );
        state.cooldownUntil = now + delay;
    }

    state.lastSentAt = now;
    nxSpamSave();
}

window.nxChatSpam = {
    gate: nxSpamGate,
    registerSend: nxSpamRegisterSend,
    state: function () { return nxSpamLoad(); },
    reset: function () { nxSpamResetState(); nxSpamSave(); }
};

// --- BROWSER NOTIFICATIONS ---
const NOTIF_PREF_KEY = 'nullchat_notifications';       // browser permission: granted|denied|later
const NOTIF_GENERAL_KEY = 'nullchat_notif_general';     // '1' | '0'
const NOTIF_PMS_KEY = 'nullchat_notif_pms';             // '1' | '0'
const NOTIF_MENTIONS_KEY = 'nullchat_notif_mentions';   // @me in general chat
const NOTIF_ANNOUNCEMENTS_KEY = 'nullchat_notif_announcements';
const NOTIF_MODERATION_KEY = 'nullchat_notif_moderation';
const MOD_SIGNATURE_KEY = 'nullchat_mod_signature';
// First load asks for the newest window. Later polls ask only for rows newer
// than the last one held, so the whole history never downloads again.
const CHAT_FETCH_LIMIT = 500;
const CHAT_RENDER_LIMIT = 120;
const CHAT_RENDER_STEP = 120;
const NOTIF_ICON = 'https://glaxyias.github.io/UBG/imgs/download.jpeg';

const VAPID_PUBLIC_KEY = 'BIwwvnF9JUMYs-q5qeCj8CHrXqtwBOjcC0WtvWtDMu_XniMQOlFIq-09hZmdnYCvQS7fnjC0dhC-em9UNrd3WWw';
const PUSH_SUB_KEY = 'nullchat_push_subscription';
const PUSH_SYNC_KEY = 'nullchat_push_sync';

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
}

function savePushUsername(username) {
    return new Promise((resolve) => {
        try {
            const req = indexedDB.open('nullchat-push', 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
            };
            req.onsuccess = () => {
                const db = req.result;
                try {
                    const tx = db.transaction('meta', 'readwrite');
                    tx.objectStore('meta').put(username || '', 'username');
                    tx.oncomplete = () => { db.close(); resolve(true); };
                    tx.onerror = () => { db.close(); resolve(false); };
                } catch (e) { db.close(); resolve(false); }
            };
            req.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
    });
}

async function ensureServiceWorker() {
    if (!('serviceWorker' in navigator)) return null;
    try {
        const reg = await navigator.serviceWorker.register('./sw.js?v=20261208instant3', { scope: './' });
        await navigator.serviceWorker.ready;
        return reg;
    } catch (e) {
        console.warn('SW register failed', e);
        return null;
    }
}

async function getNotificationRegistration() {
    if (!('serviceWorker' in navigator)) return null;
    try {
        const existing = await navigator.serviceWorker.getRegistration('./');
        if (existing) return existing;
    } catch (e) {}
    try {
        return await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((resolve) => setTimeout(() => resolve(null), 2500))
        ]);
    } catch (e) {
        return null;
    }
}

async function subscribePush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        console.warn('Push not supported');
        return null;
    }
    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        console.warn('Push subscribe skipped: notification permission not granted');
        return null;
    }
    const reg = await ensureServiceWorker();
    if (!reg) return null;
    try {
        let sub = await reg.pushManager.getSubscription();
        const expectedKey = new Uint8Array(urlBase64ToUint8Array(VAPID_PUBLIC_KEY));
        if (sub && sub.options && sub.options.applicationServerKey) {
            const actualKey = new Uint8Array(sub.options.applicationServerKey);
            const sameKey = actualKey.length === expectedKey.length
                && actualKey.every((value, index) => value === expectedKey[index]);
            if (!sameKey) {
                try { await sub.unsubscribe(); } catch (e) {}
                sub = null;
            }
        }
        if (!sub) {
            sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: expectedKey
            });
        }
        const json = sub.toJSON();
        const username = localStorage.getItem('chatUser') || '';
        localStorage.setItem(PUSH_SUB_KEY, JSON.stringify(json));
        await savePushUsername(username);
        await savePushPrefs();
        // Best-effort: store on API so server can push when tab is closed
        try {
            const res = await fetch((typeof TURSO_API_BASE !== 'undefined' ? TURSO_API_BASE : 'https://apithingy.jlsniperelite4.workers.dev') + '/push-subscriptions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, subscription: json, created_at: new Date().toISOString() })
            });
            if (!res.ok) {
                localStorage.setItem(PUSH_SYNC_KEY, 'error');
                console.warn('Push subscription was not saved by the server:', res.status);
            } else {
                localStorage.setItem(PUSH_SYNC_KEY, 'ok');
            }
        } catch (e) {
            localStorage.setItem(PUSH_SYNC_KEY, 'error');
            console.warn('Push subscription save failed:', e);
        }
        return sub;
    } catch (e) {
        console.warn('Push subscribe failed', e);
        return null;
    }
}

async function showNotificationViaSW(title, body, tag) {
    try {
        const reg = await navigator.serviceWorker.ready;
        if (reg.active) {
            reg.active.postMessage({
                type: 'show-notification',
                title: title,
                body: body,
                tag: tag,
                url: './chat.html'
            });
            return true;
        }
    } catch (e) {}
    return false;
}

let knownMessageIds = new Set();
let notificationsArmed = false;
let knownPmIds = new Set();
let notificationsReady = false;

function readNotifFlag(key) {
    const v = localStorage.getItem(key);
    if (v === null) return true; // default on once permission is granted
    return v === '1' || v === 'true';
}
function writeNotifFlag(key, on) {
    localStorage.setItem(key, on ? '1' : '0');
}
function getNotifGeneral() { return readNotifFlag(NOTIF_GENERAL_KEY); }
function getNotifPms() { return readNotifFlag(NOTIF_PMS_KEY); }
function getNotifMentions() { return readNotifFlag(NOTIF_MENTIONS_KEY); }
function getNotifAnnouncements() { return readNotifFlag(NOTIF_ANNOUNCEMENTS_KEY); }
function getNotifModeration() { return readNotifFlag(NOTIF_MODERATION_KEY); }
function setNotifGeneral(on) { writeNotifFlag(NOTIF_GENERAL_KEY, on); }
function setNotifPms(on) { writeNotifFlag(NOTIF_PMS_KEY, on); }
function setNotifMentions(on) { writeNotifFlag(NOTIF_MENTIONS_KEY, on); }
function setNotifAnnouncements(on) { writeNotifFlag(NOTIF_ANNOUNCEMENTS_KEY, on); }
function setNotifModeration(on) { writeNotifFlag(NOTIF_MODERATION_KEY, on); }

function getNotifPrefs() {
    return {
        general: getNotifGeneral(),
        pms: getNotifPms(),
        mentions: getNotifMentions(),
        announcements: getNotifAnnouncements(),
        moderation: getNotifModeration()
    };
}

// The service worker cannot read localStorage. Mirror the choices into the
// same IndexedDB database it already uses for the username so closed-tab
// pushes can be filtered with the same settings.
function savePushPrefs() {
    return new Promise((resolve) => {
        try {
            const req = indexedDB.open('nullchat-push', 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
            };
            req.onsuccess = () => {
                const db = req.result;
                try {
                    const tx = db.transaction('meta', 'readwrite');
                    tx.objectStore('meta').put(getNotifPrefs(), 'prefs');
                    tx.oncomplete = () => { db.close(); resolve(true); };
                    tx.onerror = () => { db.close(); resolve(false); };
                } catch (e) { db.close(); resolve(false); }
            };
            req.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
    });
}

function notificationCategory(tag, options = {}) {
    if (options && options.category) return options.category;
    const t = String(tag || '');
    if (t.startsWith('pm-')) return 'pm';
    if (t.startsWith('mention-')) return 'mention';
    if (t.startsWith('announcement-')) return 'announcement';
    if (t.startsWith('moderation-') || t.startsWith('mod-')) return 'moderation';
    if (t.startsWith('general-')) return 'general';
    return 'other';
}

function notifCategoryEnabled(category) {
    switch (category) {
        case 'pm': return getNotifPms();
        case 'general': return getNotifGeneral();
        case 'mention': return getNotifMentions();
        case 'announcement': return getNotifAnnouncements();
        case 'moderation': return getNotifModeration();
        default: return true;
    }
}

function browserNotifGranted() {
    // The browser's real permission is the source of truth. The localStorage
    // flag only decides whether we show the in-page prompt; treating it as a
    // second permission gate used to leave notifications off forever after
    // someone allowed the site in their browser settings.
    return typeof Notification !== 'undefined'
        && Notification.permission === 'granted';
}

function notificationsEnabled() {
    return browserNotifGranted();
}

async function showChatNotification(title, body, tag, options = {}) {
    if (!browserNotifGranted()) return false;
    const category = notificationCategory(tag, options);
    if (!notifCategoryEnabled(category)) return false;
    const isPm = category === 'pm';
    const isGeneral = category === 'general' || category === 'mention' || category === 'announcement';
    if (!options.force) {
        const pmsView = document.getElementById('pms-view');
        const onPms = !!(pmsView && pmsView.style.display !== 'none' && pmsView.offsetParent !== null);
        const chatView = document.getElementById('chat-view');
        const onGeneral = !!(chatView && chatView.style.display !== 'none');
        if (!document.hidden && document.hasFocus()) {
            if (isPm && onPms) return false;
            if (isGeneral && onGeneral) return false;
            // Moderation alerts are account-level and intentionally show even
            // while the user is looking at the chat.
            if (category === 'other') return false;
        }
    }
    const opts = {
        body: body || '',
        icon: NOTIF_ICON,
        badge: NOTIF_ICON,
        tag: tag || 'nullchat',
        renotify: true,
        data: { url: './chat.html', tag: tag || 'nullchat' }
    };
    // showNotification on the registration works on desktop and Android
    // without relying on the page being controlled yet.
    try {
        const reg = await getNotificationRegistration();
        if (reg && typeof reg.showNotification === 'function') {
            await reg.showNotification(title, opts);
            return true;
        }
    } catch (e) {
        console.warn('Service worker notification failed:', e);
    }
    try {
        const n = new Notification(title, opts);
        n.onclick = () => {
            try { window.focus(); } catch (e) {}
            if (isPm && typeof window.switchTab === 'function') {
                try { window.switchTab('pms'); } catch (e) {}
            } else if (isGeneral && typeof window.switchTab === 'function') {
                try { window.switchTab('general'); } catch (e) {}
            }
            n.close();
        };
        setTimeout(() => { try { n.close(); } catch (e) {} }, 10000);
        return true;
    } catch (e) {
        console.warn('Notification failed:', e);
        return false;
    }
}

function escapeRegExp(value) {
    return String(value == null ? '' : value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripReplyMarker(content) {
    return String(content == null ? '' : content).replace(/^\[\[REPLY:[^\]]*\]\]\s*/, '');
}

function isAnnouncementMessage(content, username) {
    const text = stripBubbleMarkers(content);
    return /^\s*\[ANNOUNCEMENT\]/i.test(text) || /^\s*📢/.test(String(username || ''));
}

function isMentionOfMe(content) {
    const text = stripReplyMarker(stripBubbleMarkers(content));
    const names = [myUsernameGlobal, myHandleGlobal].filter(Boolean);
    return names.some((name) => {
        const clean = String(name).replace(/^@/, '').trim();
        if (!clean) return false;
        return new RegExp('(^|[^\\w])@' + escapeRegExp(clean) + '(?![\\w])', 'i').test(text);
    });
}

function isMentionAll(content) {
    const text = stripReplyMarker(stripBubbleMarkers(content));
    return /(^|[^\w])@all(?![\w])/i.test(text);
}

// A small in-page banner so @all is visible even when the browser has
// notifications blocked or the chat tab is sitting on another channel.
function showMentionAllBanner(username) {
    let el = document.getElementById('nx-mention-all-banner');
    if (!el) {
        el = document.createElement('div');
        el.id = 'nx-mention-all-banner';
        el.setAttribute('role', 'status');
        el.innerHTML = '<span class="nx-all-banner-text"></span><button type="button" aria-label="Dismiss">×</button>';
        document.body.appendChild(el);
        el.querySelector('button').addEventListener('click', () => el.classList.remove('show'));
    }
    const label = el.querySelector('.nx-all-banner-text');
    if (label) label.textContent = '📣 ' + (username || 'Someone') + ' mentioned everyone';
    el.classList.add('show');
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => el.classList.remove('show'), 9000);
}

function moderationSignature(profile) {
    return JSON.stringify({
        type: String(profile.last_action_type || '').toLowerCase(),
        reason: String(profile.last_action_reason || ''),
        category: String(profile.last_action_category || ''),
        banned: isBannedFlag(profile.is_banned),
        temp: String(profile.temp_ban_until || ''),
        warned: isBannedFlag(profile.warned)
    });
}

function showModerationNotification(profile) {
    const type = String(profile.last_action_type || '').toLowerCase();
    const reason = String(profile.last_action_reason || '').trim();
    const warned = isBannedFlag(profile.warned);
    const temp = String(profile.temp_ban_until || '');
    const banned = isBannedFlag(profile.is_banned);
    let title = '';
    if (type === 'warn' || warned) title = 'Warning from an admin';
    else if (type === 'temp_ban' || temp) title = 'Temporary ban on your account';
    else if (type === 'ban' || banned) title = 'Your account was banned';
    else if (type === 'unban') title = 'Your account was unbanned';
    if (!title) return;
    const body = reason || (type === 'unban' ? 'You can use chat again.' : 'Open chat for details.');
    showChatNotification(title, body, 'moderation-' + type + '-' + Date.now(), { category: 'moderation', force: true });
}

function checkModerationAlerts(profile) {
    if (!profile || !getNotifModeration()) return;
    const sig = moderationSignature(profile);
    const previous = localStorage.getItem(MOD_SIGNATURE_KEY);
    if (previous === null) {
        localStorage.setItem(MOD_SIGNATURE_KEY, sig);
        // A warning that is already on the account is worth surfacing once;
        // permanent/temp bans are handled by the login check with a redirect.
        if (String(profile.last_action_type || '').toLowerCase() === 'warn' && isBannedFlag(profile.warned)) {
            showModerationNotification(profile);
        }
        return;
    }
    if (previous !== sig) {
        localStorage.setItem(MOD_SIGNATURE_KEY, sig);
        showModerationNotification(profile);
    }
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
        const msg = event.data || {};
        if (msg.type !== 'notification-click') return;
        const tag = String(msg.tag || '');
        if (typeof window.switchTab !== 'function') return;
        if (tag.indexOf('pm-') === 0) {
            window.switchTab('pms');
        } else {
            window.switchTab('general');
        }
    });
}


let pushStatusCheck = 0;
async function refreshPushStatus() {
    const el = document.getElementById('notif-push-status');
    if (!el) return;
    if (typeof Notification === 'undefined') {
        el.textContent = 'Closed-tab push: not supported in this browser';
        return;
    }
    if (Notification.permission !== 'granted') {
        el.textContent = 'Closed-tab push: allow browser notifications first';
        return;
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        el.textContent = 'Closed-tab push: not supported in this browser';
        return;
    }
    const check = ++pushStatusCheck;
    try {
        const reg = await navigator.serviceWorker.getRegistration('./');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (check !== pushStatusCheck) return;
        const sync = localStorage.getItem(PUSH_SYNC_KEY);
        el.textContent = sub
            ? 'Closed-tab push: subscribed' + (sync === 'error' ? ' — server sync failed, try the test button' : '')
            : 'Closed-tab push: not subscribed yet — click “Test closed-tab push”';
    } catch (e) {
        if (check !== pushStatusCheck) return;
        el.textContent = 'Closed-tab push: could not check subscription';
    }
}

function syncNotifSettingsUI() {
    const status = document.getElementById('notif-permission-status');
    [
        ['toggle-notif-general', getNotifGeneral()],
        ['toggle-notif-mentions', getNotifMentions()],
        ['toggle-notif-pms', getNotifPms()],
        ['toggle-notif-announcements', getNotifAnnouncements()],
        ['toggle-notif-moderation', getNotifModeration()]
    ].forEach(([id, checked]) => {
        const el = document.getElementById(id);
        if (el) el.checked = checked;
    });
    if (status) {
        if (typeof Notification === 'undefined') {
            status.textContent = 'Not supported in this browser';
            status.style.color = 'var(--text-muted)';
        } else if (Notification.permission === 'granted') {
            if (localStorage.getItem(NOTIF_PREF_KEY) !== 'granted') localStorage.setItem(NOTIF_PREF_KEY, 'granted');
            status.textContent = 'Browser permission: allowed';
            status.style.color = '#22c55e';
        } else if (Notification.permission === 'denied') {
            localStorage.setItem(NOTIF_PREF_KEY, 'denied');
            status.textContent = 'Browser permission: blocked — enable notifications for this site in your browser settings';
            status.style.color = '#ff6666';
        } else {
            status.textContent = 'Browser permission: not granted yet — flip a toggle below or click Allow browser notifications';
            status.style.color = 'var(--text-muted)';
        }
    }
    savePushPrefs();
    refreshPushStatus();
}

function promptEnableNotifications() {
    if (typeof Notification === 'undefined') return;

    if (Notification.permission === 'granted') {
        localStorage.setItem(NOTIF_PREF_KEY, 'granted');
        notificationsReady = true;
        if (localStorage.getItem(NOTIF_GENERAL_KEY) === null) setNotifGeneral(true);
        if (localStorage.getItem(NOTIF_PMS_KEY) === null) setNotifPms(true);
        syncNotifSettingsUI();
        return;
    }
    if (Notification.permission === 'denied') {
        localStorage.setItem(NOTIF_PREF_KEY, 'denied');
        return;
    }

    // Only the in-page prompt is suppressed here; permission itself stays
    // recoverable from the settings toggles and button.
    const pref = localStorage.getItem(NOTIF_PREF_KEY);
    if (pref === 'granted' || pref === 'denied') return;

    if (document.getElementById('notif-prompt-modal')) return;

    const modal = document.createElement('div');
    modal.id = 'notif-prompt-modal';
    modal.innerHTML = `
      <div class="notif-prompt-backdrop"></div>
      <div class="notif-prompt-card">
        <div class="notif-prompt-icon">🔔</div>
        <h2>Enable chat notifications?</h2>
        <p>Choose what you want alerts for: <strong>general chat</strong>, <strong>@ mentions</strong>, <strong>PMs</strong>, <strong>admin announcements</strong>, and <strong>account warnings/bans</strong>. You can change this anytime in <strong># settings</strong>.</p>
        <div class="notif-prompt-choices" style="text-align:left;margin:16px 0;display:flex;flex-direction:column;gap:10px;">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;color:#ddd;font-size:14px;">
            <input type="checkbox" id="notif-modal-general" checked style="width:16px;height:16px;">
            General chat messages
          </label>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;color:#ddd;font-size:14px;">
            <input type="checkbox" id="notif-modal-mentions" checked style="width:16px;height:16px;">
            @ mentions
          </label>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;color:#ddd;font-size:14px;">
            <input type="checkbox" id="notif-modal-pms" checked style="width:16px;height:16px;">
            Private messages
          </label>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;color:#ddd;font-size:14px;">
            <input type="checkbox" id="notif-modal-announcements" checked style="width:16px;height:16px;">
            Admin announcements
          </label>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;color:#ddd;font-size:14px;">
            <input type="checkbox" id="notif-modal-moderation" checked style="width:16px;height:16px;">
            Bans &amp; warnings
          </label>
        </div>
        <div class="notif-prompt-actions">
          <button type="button" id="notif-allow-btn" class="notif-btn-primary">Enable notifications</button>
          <button type="button" id="notif-later-btn" class="notif-btn-secondary">Not now</button>
          <button type="button" id="notif-never-btn" class="notif-btn-ghost">Never ask again</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('notif-allow-btn').onclick = async () => {
        const wantGeneral = !!(document.getElementById('notif-modal-general') || {}).checked;
        const wantMentions = !!(document.getElementById('notif-modal-mentions') || {}).checked;
        const wantPms = !!(document.getElementById('notif-modal-pms') || {}).checked;
        const wantAnnouncements = !!(document.getElementById('notif-modal-announcements') || {}).checked;
        const wantModeration = !!(document.getElementById('notif-modal-moderation') || {}).checked;
        try {
            const result = await Notification.requestPermission();
            if (result === 'granted') {
                localStorage.setItem(NOTIF_PREF_KEY, 'granted');
                notificationsReady = true;
                setNotifGeneral(wantGeneral);
                setNotifMentions(wantMentions);
                setNotifPms(wantPms);
                setNotifAnnouncements(wantAnnouncements);
                setNotifModeration(wantModeration);
                syncNotifSettingsUI();
                modal.remove();
                await subscribePush();
                showChatNotification(
                    'Notifications enabled',
                    [wantGeneral && 'General', wantMentions && 'Mentions', wantPms && 'PMs', wantAnnouncements && 'Announcements', wantModeration && 'Warnings/bans'].filter(Boolean).join(' + ') || 'None selected — turn on in Settings',
                    'nullchat-setup',
                    { force: true }
                );
            } else {
                localStorage.setItem(NOTIF_PREF_KEY, result === 'denied' ? 'denied' : 'later');
                modal.remove();
            }
        } catch (e) {
            console.warn(e);
            modal.remove();
        }
    };
    document.getElementById('notif-later-btn').onclick = () => {
        localStorage.setItem(NOTIF_PREF_KEY, 'later');
        modal.remove();
    };
    document.getElementById('notif-never-btn').onclick = () => {
        localStorage.setItem(NOTIF_PREF_KEY, 'denied');
        setNotifGeneral(false);
        setNotifMentions(false);
        setNotifPms(false);
        setNotifAnnouncements(false);
        setNotifModeration(false);
        syncNotifSettingsUI();
        modal.remove();
    };
}


let chatPollingInterval = null; 
let heartbeatInterval = null;
let pmPollingInterval = null;
let lastFetchedMessagesHash = null; // Track message hash to prevent re-renders
let messagesFetchSeq = 0;             // newest message load wins
let chatMessageCache = [];            // all loaded rows, oldest first
let chatMessageCacheReady = false;    // false until the first full load
let chatRenderLimit = CHAT_RENDER_LIMIT; // newest rows drawn at once
window.nxChatReady = false;           // true after the first load finishes
let pmFetchSeq = 0;                   // newest PM load wins

// Track active menu state
let selectedChatUser = { username: '', handler: '' };
let selectedMessageId = null; // Track for right-click message menu

// Track the live authorization status dynamically from Supabase
let currentUserIsAdmin = false;
let myUsernameGlobal = '';
let myHandleGlobal = '';

// PM state
let pmConversations = {};      // handle -> { otherHandle, otherUsername, messages: [], unread: 0 }
let activePmHandle = null;     // handle of the conversation currently open
let pendingImageDataUrl = null;      // staged image for main chat
let pendingPmImageDataUrl = null;    // staged image for PM thread
let suppressPmRefresh = false;       // guards against the poller clobbering a just-opened conversation

// Image marker used to embed an attached image inside a text message row
const IMG_MARKER = "[[IMG]]";

// --- PER-AUTHOR BUBBLE STYLES (visible to everyone) ---
// The messages table only stores id/username/content/created_at, so the author's
// chosen bubble style travels inside the content as a trailing marker (same
// convention as IMG_MARKER and [ANNOUNCEMENT]) and is stripped before display.
const BUBBLE_STYLE_VALUES = ["default", "neon", "glass", "terminal", "gradient", "minimal"];
// Leading/trailing blanks are part of the match so stripping a marker can't
// leave a double space behind (also below: markers mid-text).
const BUBBLE_MARKER_RE = /[ \t]*\[\[BUBBLE:([a-z-]+)\]\][ \t]*/g;

/** Allowlist lookup: anything we don't ship CSS for decays to 'default'. */
function normalizeBubbleStyle(value) {
    const name = String(value == null ? '' : value).toLowerCase().trim();
    return BUBBLE_STYLE_VALUES.indexOf(name) === -1 ? 'default' : name;
}

/** Appends the chosen style to outgoing content (no-op for 'default'). */
function encodeBubbleStyle(content, styleName) {
    const text = stripBubbleMarkers(content);
    const name = normalizeBubbleStyle(styleName === undefined ? getSavedBubbleStyle() : styleName);
    return name === 'default' ? text : `${text} [[BUBBLE:${name}]]`;
}

function stripBubbleMarkers(content) {
    return String(content == null ? '' : content)
        .replace(BUBBLE_MARKER_RE, (match, _name, offset, whole) => {
            // The marker swallows its own surrounding blanks; put a single space
            // back when it sat between two words so "hi there" can't become "hithere".
            const before = whole.charAt(offset - 1);
            const after = whole.charAt(offset + match.length);
            return before && after ? ' ' : '';
        })
        .trimEnd();
}

/** Reads the style a message was sent with; last marker wins. */
function bubbleStyleFromContent(content) {
    const found = String(content == null ? '' : content).match(/\[\[BUBBLE:([a-z-]+)\]\]/g);
    if (!found || !found.length) return 'default';
    const marker = found[found.length - 1];
    return normalizeBubbleStyle(marker.slice(marker.indexOf(':') + 1, -2));
}

function splitBubbleContent(content) {
    return { text: stripBubbleMarkers(content), style: bubbleStyleFromContent(content) };
}

function usernameToHandle(username) {
    return '@' + String(username).toLowerCase().replace(/\s+/g, '_');
}

function renderMessageBody(content) {
    const attachment = nxSplitAttachment(content, IMG_MARKER);
    if (attachment.isAttachment) {
        // Escape for use inside HTML attribute; open in same-tab lightbox
        const safeUrl = attachment.src.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        const image = `<img src="${safeUrl}" class="chat-attached-image" data-full-src="${safeUrl}" onclick="window.openImageLightbox(this.getAttribute('data-full-src') || this.src)" alt="attachment" title="Click to enlarge">`;
        return image + nxRenderCaption(attachment.caption);
    }
    // Escape/mention/reply rendering lives in chat-actions.js
    if (typeof window.nxRenderMessageBody === 'function') {
        return window.nxRenderMessageBody(content);
    }
    return content;
}

// ==========================================================================
// RIGHT-CLICK MESSAGE MENU (edit, delete, recall)
// ==========================================================================
window.openMessageMenu = function(event, messageId, messageUsername) {
    // Only allow user to right-click their own messages
    if (messageUsername !== myUsernameGlobal) return;
    
    event.preventDefault();
    event.stopPropagation();
    selectedMessageId = messageId;

    const menu = document.getElementById('message-context-menu');
    if (!menu) return;

    let posX = event.clientX;
    let posY = event.clientY;
    const menuWidth = 180;
    const menuHeight = 120;
    
    if (posX + menuWidth > window.innerWidth) posX = window.innerWidth - menuWidth - 10;
    if (posY + menuHeight > window.innerHeight) posY = window.innerHeight - menuHeight - 10;
    
    menu.style.left = `${posX}px`;
    menu.style.top = `${posY}px`;
    menu.classList.remove('hidden');
};

document.addEventListener('click', (e) => {
    const menu = document.getElementById('message-context-menu');
    if (menu && !e.target.closest('#message-context-menu')) {
        menu.classList.add('hidden');
    }
});

window.editMessage = async function() {
    const input = document.getElementById('message-input');
    if (!input) return;
    // Populate input with message to edit (you'd need to fetch the message first)
    input.focus();
};

window.deleteMessage = async function(messageId) {
    if (!confirm("Delete this message?")) return;
    try {
        await fetch(`${TURSO_API_BASE}/messages`, {
            method: 'PATCH',
            headers: TURSO_HEADERS,
            body: JSON.stringify({ id: messageId, content: "Message Was Deleted By Owner" })
        });
        if (window.nxChatCtx && window.nxChatCtx.reloadAll) window.nxChatCtx.reloadAll();
        else window.refreshChatMessages?.();
    } catch (err) {
        console.error("Delete failed:", err);
        alert("Failed to delete message.");
    }
};

window.recallMessage = async function(messageId) {
    if (!confirm("Recall this message? (Remove from everyone's view)")) return;
    try {
        await fetch(`${TURSO_API_BASE}/messages`, {
            method: 'DELETE',
            headers: TURSO_HEADERS,
            body: JSON.stringify({ id: messageId })
        });
        if (window.nxChatCtx && window.nxChatCtx.reloadAll) window.nxChatCtx.reloadAll();
        else window.refreshChatMessages?.();
    } catch (err) {
        console.error("Recall failed:", err);
        alert("Failed to recall message.");
    }
};

// ==========================================================================
// IMAGE LIGHTBOX (enlarge + zoom + pan)
// ==========================================================================
(function initImageLightbox() {
    let scale = 1;
    let panX = 0;
    let panY = 0;
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let originPanX = 0;
    let originPanY = 0;

    function els() {
        return {
            overlay: document.getElementById('image-lightbox'),
            img: document.getElementById('lightbox-img'),
            stage: document.getElementById('lightbox-stage'),
            label: document.getElementById('lightbox-zoom-label'),
            backdrop: document.querySelector('#image-lightbox .image-lightbox-backdrop'),
            btnIn: document.getElementById('lightbox-zoom-in'),
            btnOut: document.getElementById('lightbox-zoom-out'),
            btnReset: document.getElementById('lightbox-zoom-reset'),
            btnClose: document.getElementById('lightbox-close'),
        };
    }

    function applyTransform() {
        const { img, label } = els();
        if (!img) return;
        img.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
        if (label) label.textContent = Math.round(scale * 100) + '%';
    }

    function setZoom(next) {
        scale = Math.min(8, Math.max(0.25, next));
        // Keep pan reasonable when zooming out a lot
        if (scale <= 1) {
            panX = 0;
            panY = 0;
        }
        applyTransform();
    }

    window.openImageLightbox = function (src) {
        if (!src) return;
        const { overlay, img } = els();
        if (!overlay || !img) return;
        scale = 1;
        panX = 0;
        panY = 0;
        img.src = src;
        applyTransform();
        overlay.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    };

    function closeLightbox() {
        const { overlay, img } = els();
        if (!overlay) return;
        overlay.classList.add('hidden');
        if (img) img.src = '';
        document.body.style.overflow = '';
        scale = 1;
        panX = 0;
        panY = 0;
    }

    function bindOnce() {
        const { overlay, stage, img, backdrop, btnIn, btnOut, btnReset, btnClose } = els();
        if (!overlay || overlay.dataset.bound === '1') return;
        overlay.dataset.bound = '1';

        if (btnClose) btnClose.addEventListener('click', closeLightbox);
        if (backdrop) backdrop.addEventListener('click', closeLightbox);
        if (btnIn) btnIn.addEventListener('click', () => setZoom(scale * 1.25));
        if (btnOut) btnOut.addEventListener('click', () => setZoom(scale / 1.25));
        if (btnReset) btnReset.addEventListener('click', () => { scale = 1; panX = 0; panY = 0; applyTransform(); });

        // Wheel zoom (centered roughly on cursor relative to stage)
        if (stage) {
            stage.addEventListener('wheel', (e) => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
                setZoom(scale * factor);
            }, { passive: false });

            stage.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return;
                isDragging = true;
                startX = e.clientX;
                startY = e.clientY;
                originPanX = panX;
                originPanY = panY;
                stage.classList.add('is-dragging');
                e.preventDefault();
            });
        }

        window.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            panX = originPanX + (e.clientX - startX);
            panY = originPanY + (e.clientY - startY);
            applyTransform();
        });

        window.addEventListener('mouseup', () => {
            if (!isDragging) return;
            isDragging = false;
            const { stage: s } = els();
            if (s) s.classList.remove('is-dragging');
        });

        // Touch: pinch zoom + single-finger pan
        let lastTouchDist = null;
        let lastTouchMid = null;
        if (stage) {
            stage.addEventListener('touchstart', (e) => {
                if (e.touches.length === 2) {
                    const [a, b] = e.touches;
                    lastTouchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
                    lastTouchMid = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
                } else if (e.touches.length === 1) {
                    isDragging = true;
                    startX = e.touches[0].clientX;
                    startY = e.touches[0].clientY;
                    originPanX = panX;
                    originPanY = panY;
                }
            }, { passive: true });

            stage.addEventListener('touchmove', (e) => {
                if (e.touches.length === 2 && lastTouchDist != null) {
                    e.preventDefault();
                    const [a, b] = e.touches;
                    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
                    const factor = dist / lastTouchDist;
                    lastTouchDist = dist;
                    setZoom(scale * factor);
                } else if (e.touches.length === 1 && isDragging) {
                    e.preventDefault();
                    panX = originPanX + (e.touches[0].clientX - startX);
                    panY = originPanY + (e.touches[0].clientY - startY);
                    applyTransform();
                }
            }, { passive: false });

            stage.addEventListener('touchend', () => {
                lastTouchDist = null;
                isDragging = false;
            });
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const { overlay: o } = els();
                if (o && !o.classList.contains('hidden')) {
                    closeLightbox();
                }
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindOnce);
    } else {
        bindOnce();
    }
})();


// ==========================================================================
// LOCAL CHAT SETTINGS SYSTEM (theme / cloak / background / message style)
// ==========================================================================
const SETTINGS_KEYS = {
    theme: 'nullchat_theme',
    cloakEnabled: 'nullchat_cloak_enabled',
    cloakType: 'nullchat_cloak_type',
    bgType: 'nullchat_bg_type',       // 'none' | 'upload' | 'preset'
    bgValue: 'nullchat_bg_value',     // data URL or preset key
    bgOverlay: 'nullchat_bg_overlay',
    bubbleStyle: 'nullchat_bubble_style',
};

// Expanded cloak library — uses Google's public favicon service so every
// entry gets a real icon without needing to host our own image assets.
function faviconFor(domain) {
    return `https://www.google.com/s2/favicons?sz=64&domain=${domain}`;
}

const CLOAK_PRESETS = {
    docs:        { title: 'Google Docs',                domain: 'docs.google.com' },
    classroom:   { title: 'Home',                        domain: 'classroom.google.com' },
    drive:       { title: 'My Drive - Google Drive',     domain: 'drive.google.com' },
    mail:        { title: 'Inbox (2) - Gmail',           domain: 'mail.google.com' },
    slides:      { title: 'Google Slides',               domain: 'slides.google.com' },
    sheets:      { title: 'Google Sheets',                domain: 'sheets.google.com' },
    canvas:      { title: 'Dashboard',                    domain: 'instructure.com' },
    canva:       { title: 'Home - Canva',                 domain: 'canva.com' },
    m365:        { title: 'M365 Copilot',                 domain: 'microsoft365.com' },
    noredink:    { title: 'Student Home | NoRedInk',      domain: 'noredink.com' },
    ixl:         { title: 'IXL | Math, Language Arts',    domain: 'ixl.com' },
    khan:        { title: 'Khan Academy',                 domain: 'khanacademy.org' },
    quizlet:     { title: 'Quizlet - Flashcards',         domain: 'quizlet.com' },
    desmos:      { title: 'Desmos | Graphing Calculator', domain: 'desmos.com' },
    kahoot:      { title: 'Kahoot!',                      domain: 'kahoot.it' },
    nearpod:     { title: 'Nearpod',                      domain: 'nearpod.com' },
    edpuzzle:    { title: 'Edpuzzle',                     domain: 'edpuzzle.com' },
    schoology:   { title: 'Schoology',                    domain: 'schoology.com' },
    blackboard:  { title: 'Blackboard',                   domain: 'blackboard.com' },
    coursera:    { title: 'Coursera | Online Courses',    domain: 'coursera.org' },
    edx:         { title: 'edX',                          domain: 'edx.org' },
    duolingo:    { title: 'Duolingo',                     domain: 'duolingo.com' },
    codeorg:     { title: 'Code.org',                     domain: 'code.org' },
    grammarly:   { title: 'Grammarly',                    domain: 'grammarly.com' },
    wolfram:     { title: 'Wolfram|Alpha',                domain: 'wolframalpha.com' },
    notion:      { title: 'Notion',                       domain: 'notion.so' },
    quizizz:     { title: 'Quizizz',                      domain: 'quizizz.com' },
    zearn:       { title: 'Zearn Math',                   domain: 'zearn.org' },
    newsela:     { title: 'Newsela',                      domain: 'newsela.com' },
    commonlit:   { title: 'CommonLit',                    domain: 'commonlit.org' },
};

// Preset backgrounds (CSS-only, no image hosting needed)
const PRESET_BACKGROUNDS = {
    none:       { label: 'None',        css: '' },
    dusk:       { label: 'Dusk',        css: 'linear-gradient(135deg, #1e1613, #3a2418, #1e1613)' },
    midnight:   { label: 'Midnight',    css: 'linear-gradient(135deg, #0b0e18, #1a2340, #0b0e18)' },
    forest:     { label: 'Forest',      css: 'linear-gradient(135deg, #0d1f14, #1c3d24, #0d1f14)' },
    ember:      { label: 'Ember',       css: 'radial-gradient(circle at 30% 20%, #4a1610, #140f0d 70%)' },
    violet:     { label: 'Violet Haze', css: 'linear-gradient(135deg, #1a0f2e, #3d1f5c, #1a0f2e)' },
    ocean:      { label: 'Ocean',       css: 'linear-gradient(135deg, #061a24, #0d3a52, #061a24)' },
    sunrise:    { label: 'Sunrise',     css: 'linear-gradient(135deg, #3d1a0f, #a35a2c, #3d1a0f)' },
    grid:       { label: 'Grid Lines',  css: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 40px), repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 40px), #140f0d' },
};

function applyTheme(themeName) {
    document.body.setAttribute('data-theme', themeName);
    document.querySelectorAll('.theme-swatch').forEach(sw => {
        sw.classList.toggle('active-swatch', sw.getAttribute('data-theme') === themeName);
    });
    localStorage.setItem(SETTINGS_KEYS.theme, themeName);
}

function applyCloak(enabled, type) {
    const preset = CLOAK_PRESETS[type] || CLOAK_PRESETS.docs;
    const titleEl = document.getElementById('page-title');
    const favicon = document.getElementById('dynamic-favicon');

    if (enabled) {
        if (titleEl) titleEl.textContent = preset.title;
        if (favicon) favicon.href = faviconFor(preset.domain);
    } else {
        if (titleEl) titleEl.textContent = 'NULL Grades';
        if (favicon) favicon.href = 'data:,';
    }

    const label = document.getElementById('cloak-toggle-label');
    if (label) label.textContent = enabled ? `Cloak Enabled (${preset.title})` : 'Cloak Disabled';
}

function populateCloakSelect() {
    const select = document.getElementById('cloak-disguise-select');
    if (!select) return;
    select.innerHTML = Object.keys(CLOAK_PRESETS).map(key =>
        `<option value="${key}">${CLOAK_PRESETS[key].title}</option>`
    ).join('');
}

function populatePresetBackgrounds() {
    const row = document.getElementById('preset-bg-row');
    if (!row) return;
    row.innerHTML = Object.keys(PRESET_BACKGROUNDS).map(key => {
        const preset = PRESET_BACKGROUNDS[key];
        const bgCss = preset.css ? `background: ${preset.css};` : 'background: #2a1f1a; border: 1px dashed rgba(255,255,255,0.2) !important;';
        return `<div class="preset-bg-swatch" data-preset="${key}" style="${bgCss}"><span>${preset.label}</span></div>`;
    }).join('');

    row.querySelectorAll('.preset-bg-swatch').forEach(sw => {
        sw.addEventListener('click', () => {
            const key = sw.getAttribute('data-preset');
            if (key === 'none') {
                localStorage.removeItem(SETTINGS_KEYS.bgType);
                localStorage.removeItem(SETTINGS_KEYS.bgValue);
                applyBackground(null, null);
            } else {
                localStorage.setItem(SETTINGS_KEYS.bgType, 'preset');
                localStorage.setItem(SETTINGS_KEYS.bgValue, key);
                const overlay = parseInt(document.getElementById('bg-overlay-range')?.value || '70');
                applyBackground('preset', key, overlay);
            }
        });
    });
}

function applyBackground(type, value, overlayPercent) {
    const layer = document.getElementById('custom-bg-layer');
    const dropzone = document.getElementById('bg-upload-dropzone');
    const dzText = document.getElementById('bg-upload-text');

    document.querySelectorAll('.preset-bg-swatch').forEach(sw => {
        sw.classList.toggle('active-preset', type === 'preset' && sw.getAttribute('data-preset') === value);
    });

    if (!type || !value) {
        layer.style.display = 'none';
        layer.style.backgroundImage = '';
        document.body.classList.remove('has-custom-bg');
        if (dropzone) dropzone.classList.remove('has-image');
        if (dzText) dzText.textContent = 'Click to choose an image, or drag one here';
        return;
    }

    layer.style.display = 'block';
    const ov = (overlayPercent ?? 70) / 100;
    layer.style.setProperty('--bg-overlay-alpha', ov);
    document.documentElement.style.setProperty('--panel-bg-alpha', Math.max(0.18, ov * 0.55).toFixed(3));
    document.body.classList.add('has-custom-bg');

    if (type === 'upload') {
        layer.style.backgroundImage = `url(${value})`;
        if (dropzone) dropzone.classList.add('has-image');
        if (dzText) dzText.textContent = 'Custom background active — click to change';
    } else if (type === 'preset') {
        const preset = PRESET_BACKGROUNDS[value];
        layer.style.backgroundImage = preset ? preset.css : '';
        if (dropzone) dropzone.classList.remove('has-image');
        if (dzText) dzText.textContent = 'Click to choose an image, or drag one here';
    }
}

function applyBubbleStyle(styleName) {
    document.querySelectorAll('.bubble-style-option').forEach(opt => {
        opt.classList.toggle('selected-style', opt.getAttribute('data-style') === styleName);
    });
    localStorage.setItem(SETTINGS_KEYS.bubbleStyle, styleName);
    document.querySelectorAll('.my-bubble-color').forEach(bubble => {
        bubble.className = bubble.className.replace(/style-\S+/g, '').trim();
        if (styleName !== 'default') bubble.classList.add(`style-${styleName}`);
    });
}

function getSavedBubbleStyle() {
    return localStorage.getItem(SETTINGS_KEYS.bubbleStyle) || 'default';
}

function loadAllSettings() {
    populateCloakSelect();
    populatePresetBackgrounds();

    const savedTheme = localStorage.getItem(SETTINGS_KEYS.theme) || 'amber';
    applyTheme(savedTheme);

    const cloakEnabled = localStorage.getItem(SETTINGS_KEYS.cloakEnabled) === 'true';
    const cloakType = localStorage.getItem(SETTINGS_KEYS.cloakType) || 'docs';
    const cloakToggle = document.getElementById('toggle-chat-cloak');
    const cloakSelect = document.getElementById('cloak-disguise-select');
    if (cloakToggle) cloakToggle.checked = cloakEnabled;
    if (cloakSelect) cloakSelect.value = cloakType;
    applyCloak(cloakEnabled, cloakType);

    const savedBgType = localStorage.getItem(SETTINGS_KEYS.bgType);
    const savedBgValue = localStorage.getItem(SETTINGS_KEYS.bgValue);
    const savedOverlay = parseInt(localStorage.getItem(SETTINGS_KEYS.bgOverlay) || '70');
    const overlayRange = document.getElementById('bg-overlay-range');
    if (overlayRange) overlayRange.value = savedOverlay;
    applyBackground(savedBgType, savedBgValue, savedOverlay);

    applyBubbleStyle(getSavedBubbleStyle());
}

function initSettingsPanelBindings() {
    document.querySelectorAll('.theme-swatch').forEach(sw => {
        sw.addEventListener('click', () => applyTheme(sw.getAttribute('data-theme')));
    });

    const cloakToggle = document.getElementById('toggle-chat-cloak');
    const cloakSelect = document.getElementById('cloak-disguise-select');
    if (cloakToggle) {
        cloakToggle.addEventListener('change', (e) => {
            const enabled = e.target.checked;
            const type = cloakSelect ? cloakSelect.value : 'docs';
            localStorage.setItem(SETTINGS_KEYS.cloakEnabled, enabled ? 'true' : 'false');
            applyCloak(enabled, type);
        });
    }
    if (cloakSelect) {
        cloakSelect.addEventListener('change', (e) => {
            localStorage.setItem(SETTINGS_KEYS.cloakType, e.target.value);
            const enabled = cloakToggle ? cloakToggle.checked : false;
            applyCloak(enabled, e.target.value);
        });
    }

    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            // Prefer closing the image lightbox if it is open
            const lb = document.getElementById('image-lightbox');
            if (lb && !lb.classList.contains('hidden')) return;
            const cloakEnabled = localStorage.getItem(SETTINGS_KEYS.cloakEnabled) === 'true';
            if (cloakEnabled) window.location.href = 'https://docs.google.com';
        }
    });

    const bgInput = document.getElementById('bg-file-input');
    const removeBgBtn = document.getElementById('remove-bg-btn');
    const overlayRange = document.getElementById('bg-overlay-range');

    if (bgInput) {
        bgInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            if (!file.type.startsWith('image/')) { alert('Please choose a valid image file.'); return; }
            const reader = new FileReader();
            reader.onload = (evt) => {
                const dataUrl = evt.target.result;
                try {
                    localStorage.setItem(SETTINGS_KEYS.bgType, 'upload');
                    localStorage.setItem(SETTINGS_KEYS.bgValue, dataUrl);
                } catch (err) {
                    alert('That image is too large to save locally. Try a smaller/compressed image.');
                    return;
                }
                const overlay = overlayRange ? parseInt(overlayRange.value) : 70;
                applyBackground('upload', dataUrl, overlay);
            };
            reader.readAsDataURL(file);
        });
    }

    if (removeBgBtn) {
        removeBgBtn.addEventListener('click', () => {
            localStorage.removeItem(SETTINGS_KEYS.bgType);
            localStorage.removeItem(SETTINGS_KEYS.bgValue);
            applyBackground(null, null);
            if (bgInput) bgInput.value = '';
        });
    }

    if (overlayRange) {
        overlayRange.addEventListener('input', (e) => {
            const val = parseInt(e.target.value);
            localStorage.setItem(SETTINGS_KEYS.bgOverlay, val);
            const layer = document.getElementById('custom-bg-layer');
            const ov = val / 100;
            if (layer) layer.style.setProperty('--bg-overlay-alpha', ov);
            document.documentElement.style.setProperty('--panel-bg-alpha', Math.max(0.18, ov * 0.55).toFixed(3));
        });
    }

    document.querySelectorAll('.bubble-style-option').forEach(opt => {
        opt.addEventListener('click', () => applyBubbleStyle(opt.getAttribute('data-style')));
    });

    // Notification channel toggles. Every channel uses the same permission
    // gate; turning one off never asks for permission.
    const notifEnableBtn = document.getElementById('notif-enable-browser-btn');
    const notifChannels = [
        ['toggle-notif-general', getNotifGeneral, setNotifGeneral],
        ['toggle-notif-mentions', getNotifMentions, setNotifMentions],
        ['toggle-notif-pms', getNotifPms, setNotifPms],
        ['toggle-notif-announcements', getNotifAnnouncements, setNotifAnnouncements],
        ['toggle-notif-moderation', getNotifModeration, setNotifModeration]
    ];
    notifChannels.forEach(([id, getValue, setValue]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.checked = getValue();
        el.addEventListener('change', async () => {
            if (el.checked && typeof Notification === 'undefined') {
                el.checked = false;
                alert('Notifications are not supported in this browser.');
                syncNotifSettingsUI();
                return;
            }
            if (el.checked && !browserNotifGranted()) {
                try {
                    const result = await Notification.requestPermission();
                    if (result !== 'granted') {
                        el.checked = false;
                        alert('Browser blocked notifications. Allow them in site settings to use this.');
                        syncNotifSettingsUI();
                        return;
                    }
                    localStorage.setItem(NOTIF_PREF_KEY, 'granted');
                    notificationsReady = true;
                } catch (e) {
                    el.checked = false;
                    syncNotifSettingsUI();
                    return;
                }
            }
            setValue(el.checked);
            syncNotifSettingsUI();
        });
    });
    if (notifEnableBtn) {
        notifEnableBtn.addEventListener('click', async () => {
            if (typeof Notification === 'undefined') {
                alert('Notifications are not supported in this browser.');
                return;
            }
            try {
                const result = await Notification.requestPermission();
                if (result === 'granted') {
                    localStorage.setItem(NOTIF_PREF_KEY, 'granted');
                    notificationsReady = true;
                    if (localStorage.getItem(NOTIF_GENERAL_KEY) === null) setNotifGeneral(true);
                    if (localStorage.getItem(NOTIF_PMS_KEY) === null) setNotifPms(true);
                    syncNotifSettingsUI();
                    await subscribePush();
                    showChatNotification('Notifications enabled', 'Choose General, Mentions, PMs, Announcements, and Warnings/bans below.', 'nullchat-setup', { force: true });
                } else {
                    localStorage.setItem(NOTIF_PREF_KEY, 'denied');
                    alert('Permission denied. You may need to allow notifications in your browser site settings.');
                    syncNotifSettingsUI();
                }
            } catch (e) {
                console.warn(e);
            }
        });
    }
    const notifTestBtn = document.getElementById('notif-test-btn');
    if (notifTestBtn) {
        notifTestBtn.addEventListener('click', async () => {
            if (typeof Notification === 'undefined') {
                alert('Notifications are not supported in this browser.');
                return;
            }
            if (Notification.permission !== 'granted') {
                try {
                    const result = await Notification.requestPermission();
                    if (result !== 'granted') {
                        localStorage.setItem(NOTIF_PREF_KEY, result === 'denied' ? 'denied' : 'later');
                        syncNotifSettingsUI();
                        alert('Notifications are not allowed yet. Allow them in your browser site settings, then try again.');
                        return;
                    }
                    localStorage.setItem(NOTIF_PREF_KEY, 'granted');
                    notificationsReady = true;
                    if (localStorage.getItem(NOTIF_GENERAL_KEY) === null) setNotifGeneral(true);
                    if (localStorage.getItem(NOTIF_PMS_KEY) === null) setNotifPms(true);
                    await ensureServiceWorker();
                    subscribePush().catch(() => {});
                    syncNotifSettingsUI();
                } catch (e) {
                    syncNotifSettingsUI();
                    return;
                }
            }
            const ok = await showChatNotification(
                'NULL Chat',
                'Test notification — chat alerts are working.',
                'nullchat-test',
                { force: true }
            );
            if (!ok) alert('Could not show a notification. Check your browser site settings for this site.');
        });
    }
    const notifPushTestBtn = document.getElementById('notif-push-test-btn');
    if (notifPushTestBtn) {
        notifPushTestBtn.addEventListener('click', async () => {
            if (typeof Notification === 'undefined') {
                alert('Notifications are not supported in this browser.');
                return;
            }
            const username = localStorage.getItem('chatUser') || '';
            if (!username) {
                alert('Log in again before testing closed-tab notifications.');
                return;
            }
            // Open the test tab before the awaits below. Browsers can drop the
            // user gesture after a permission prompt or network call.
            const testUrl = new URL('./push-test.html?username=' + encodeURIComponent(username), location.href).href;
            const win = window.open('', '_blank');
            if (!win) {
                alert('Your browser blocked the test tab. Allow pop-ups for this site and try again.');
                return;
            }
            const closeWin = () => { try { win.close(); } catch (e) {} };
            if (Notification.permission !== 'granted') {
                try {
                    const result = await Notification.requestPermission();
                    if (result !== 'granted') {
                        localStorage.setItem(NOTIF_PREF_KEY, result === 'denied' ? 'denied' : 'later');
                        syncNotifSettingsUI();
                        closeWin();
                        alert('Allow browser notifications first, then try the closed-tab test again.');
                        return;
                    }
                    localStorage.setItem(NOTIF_PREF_KEY, 'granted');
                    notificationsReady = true;
                } catch (e) {
                    syncNotifSettingsUI();
                    closeWin();
                    return;
                }
            }
            const sub = await subscribePush();
            if (!sub) {
                closeWin();
                alert('Could not create a push subscription. Check that notifications are allowed for this site, then try again.');
                return;
            }
            win.location.href = testUrl;
            syncNotifSettingsUI();
        });
    }
    syncNotifSettingsUI();
}

// ==========================================================================
// IMAGE ATTACHMENT HELPERS (shared by main chat + PMs)
// ==========================================================================
function readImageAsDataUrl(file, callback) {
    if (!file.type.startsWith('image/')) { alert('Please choose a valid image file.'); return; }
    if (file.size > 1.5 * 1024 * 1024) { alert('Please choose an image smaller than 1.5MB.'); return; }
    const reader = new FileReader();
    reader.onload = (evt) => callback(evt.target.result);
    reader.readAsDataURL(file);
}

function initImageAttachUI() {
    // Main chat attach
    const attachBtn = document.getElementById('attach-image-btn');
    const attachInput = document.getElementById('attach-image-input');
    const previewBar = document.getElementById('image-preview-bar');
    const previewThumb = document.getElementById('image-preview-thumb');
    const cancelBtn = document.getElementById('cancel-image-btn');

    if (attachBtn && attachInput) {
        attachBtn.addEventListener('click', () => attachInput.click());
        attachInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            readImageAsDataUrl(file, (dataUrl) => {
                pendingImageDataUrl = dataUrl;
                previewThumb.src = dataUrl;
                previewBar.classList.remove('hidden');
            });
        });
    }
    if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
            pendingImageDataUrl = null;
            attachInput.value = '';
            previewBar.classList.add('hidden');
        });
    }

    // PM thread attach
    const pmAttachBtn = document.getElementById('pm-attach-image-btn');
    const pmAttachInput = document.getElementById('pm-attach-image-input');
    const pmPreviewBar = document.getElementById('pm-image-preview-bar');
    const pmPreviewThumb = document.getElementById('pm-image-preview-thumb');
    const pmCancelBtn = document.getElementById('pm-cancel-image-btn');

    if (pmAttachBtn && pmAttachInput) {
        pmAttachBtn.addEventListener('click', () => pmAttachInput.click());
        pmAttachInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            readImageAsDataUrl(file, (dataUrl) => {
                pendingPmImageDataUrl = dataUrl;
                pmPreviewThumb.src = dataUrl;
                pmPreviewBar.classList.remove('hidden');
            });
        });
    }
    if (pmCancelBtn) {
        pmCancelBtn.addEventListener('click', () => {
            pendingPmImageDataUrl = null;
            pmAttachInput.value = '';
            pmPreviewBar.classList.add('hidden');
        });
    }
}

// Globally scoped Quick Reply utility handler
window.mentionUser = function(rawEncodedName) {
    const input = document.getElementById('message-input');
    if (!input) return;
    
    const targetName = decodeURIComponent(rawEncodedName).trim();
    if (input.value.includes(`@${targetName}`)) return;
    
    input.value = input.value ? `${input.value.trim()} @${targetName} ` : `@${targetName} `;
    input.focus();
    
    const counter = document.getElementById('char-counter');
    if (counter) {
        const limit = (typeof currentUserIsAdmin !== 'undefined' && currentUserIsAdmin) ? 10000 : 1200;
        const len = input.value.length;
        counter.textContent = `${len} / ${limit}`;
    }
};

// --- USER CONTEXT MENU LOGIC ---
window.openUserMenu = function(event, targetUsername) {
    event.preventDefault();
    event.stopPropagation();

    selectedChatUser = { 
        username: targetUsername, 
        handler: usernameToHandle(targetUsername)
    };

    const menu = document.getElementById('chat-user-menu');
    const usernameEl = document.getElementById('menu-username');
    const handlerEl = document.getElementById('menu-handler');

    if (usernameEl) usernameEl.textContent = selectedChatUser.username;
    if (handlerEl) handlerEl.textContent = selectedChatUser.handler;

    if (menu) {
        let posX = event.clientX;
        let posY = event.clientY;
        const menuWidth = 220;
        const menuHeight = 180;
        if (posX + menuWidth > window.innerWidth) posX = window.innerWidth - menuWidth - 10;
        if (posY + menuHeight > window.innerHeight) posY = window.innerHeight - menuHeight - 10;
        menu.style.left = `${posX}px`;
        menu.style.top = `${posY}px`;
        menu.classList.remove('hidden');
    }
};

document.addEventListener('click', (e) => {
    const menu = document.getElementById('chat-user-menu');
    if (menu && !e.target.closest('#chat-user-menu') && !e.target.closest('.chat-clickable')) {
        menu.classList.add('hidden');
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const profileBtn = document.getElementById('menu-btn-profile');
    const pmBtn = document.getElementById('menu-btn-pm');
    const friendBtn = document.getElementById('menu-btn-friend');
    const blockBtn = document.getElementById('menu-btn-block');

    if (profileBtn) {
        profileBtn.addEventListener('click', () => {
            if (selectedChatUser.username) {
                window.location.href = `../profile/profile.html?user=${encodeURIComponent(selectedChatUser.username)}`;
            }
            document.getElementById('chat-user-menu')?.classList.add('hidden');
        });
    }

    if (pmBtn) {
        pmBtn.addEventListener('click', () => {
            document.getElementById('chat-user-menu')?.classList.add('hidden');
            if (selectedChatUser.username && window.switchTab) {
                window.switchTab('pms');
                window.openPmWithUser?.(selectedChatUser.username);
            }
        });
    }

    if (friendBtn) {
        friendBtn.addEventListener('click', () => {
            alert(`Friend request sent to ${selectedChatUser.username}!`);
            document.getElementById('chat-user-menu')?.classList.add('hidden');
        });
    }

    if (blockBtn) {
        blockBtn.addEventListener('click', () => {
            if (!selectedChatUser.username) return;
            if (confirm(`Are you sure you want to block ${selectedChatUser.username}? You won't see their messages in chat.`)) {
                let blockedUsers = JSON.parse(localStorage.getItem('blockedUsers') || '[]');
                if (!blockedUsers.includes(selectedChatUser.username)) {
                    blockedUsers.push(selectedChatUser.username);
                    localStorage.setItem('blockedUsers', JSON.stringify(blockedUsers));
                }
                alert(`User blocked successfully.`);
                document.getElementById('chat-user-menu')?.classList.add('hidden');
                if (window.refreshChatMessages) {
                    lastFetchedMessagesHash = null;
                    window.refreshChatMessages();
                }
            }
        });
    }

    loadAllSettings();
    initSettingsPanelBindings();
    initImageAttachUI();

    // New PM modal open/close
    const newPmBtn = document.getElementById('new-pm-btn');
    const modal = document.getElementById('new-pm-modal');
    const closeModalBtn = document.getElementById('close-new-pm-modal');
    const searchInput = document.getElementById('pm-user-search-input');

    if (newPmBtn && modal) {
        newPmBtn.addEventListener('click', () => {
            modal.classList.remove('hidden');
            if (searchInput) { searchInput.value = ''; searchInput.focus(); }
            renderPmUserSearchResults('');
        });
    }
    if (closeModalBtn && modal) {
        closeModalBtn.addEventListener('click', () => modal.classList.add('hidden'));
    }
    if (modal) {
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });
    }
    if (searchInput) {
        searchInput.addEventListener('input', (e) => renderPmUserSearchResults(e.target.value));
    }
});

function renderPmUserSearchResults(term) {
    const container = document.getElementById('pm-user-search-results');
    if (!container) return;
    const lower = term.trim().toLowerCase();

    const results = allUsers.filter(u => {
        if (u.username === myUsernameGlobal) return false;
        const handle = usernameToHandle(u.username);
        return !lower || u.username.toLowerCase().includes(lower) || handle.includes(lower);
    }).slice(0, 30);

    if (results.length === 0) {
        container.innerHTML = `<p class="pm-empty-hint">No matching users found.</p>`;
        return;
    }

    container.innerHTML = results.map(u => `
        <div class="pm-user-result-item" data-username="${u.username.replace(/"/g, '&quot;')}">
            <img src="${u.pfp_url || DEFAULT_PFP}" alt="">
            <div>
                <div class="pmr-name">${u.username}</div>
                <div class="pmr-handle">${usernameToHandle(u.username)}</div>
            </div>
        </div>
    `).join('');

    container.querySelectorAll('.pm-user-result-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            const username = item.getAttribute('data-username');
            window.startNewPm(username);
        });
    });
}

window.startNewPm = function(username) {
    suppressPmRefresh = true;
    document.getElementById('new-pm-modal')?.classList.add('hidden');
    if (window.switchTab) window.switchTab('pms');
    window.openPmWithUser?.(username);
    setTimeout(() => { suppressPmRefresh = false; }, 500);
};

// Global initialization hook exposed directly to main.js router
window.initializeChatEngine = async function() {
    const user = localStorage.getItem('chatUser');
    
    if (!user) {
        window.location.href = "../Login/login.html";
        return;
    }

    myUsernameGlobal = user;
    myHandleGlobal = usernameToHandle(user);
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        localStorage.setItem(NOTIF_PREF_KEY, 'granted');
        notificationsReady = true;
        ensureServiceWorker().then(() => subscribePush()).then(() => refreshPushStatus()).catch(() => {});
    }

    if (chatPollingInterval) clearInterval(chatPollingInterval);
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (pmPollingInterval) clearInterval(pmPollingInterval);
    if (userActivityTrackingInterval) clearInterval(userActivityTrackingInterval);
    knownMessageIds = new Set();
    notificationsArmed = false;
    lastFetchedMessagesHash = null;

    try {
        const verifyRes = await fetch(`${TURSO_API_BASE}/users`, {
            headers: TURSO_HEADERS
        });
        const verifyData = await verifyRes.json();
        const verifyList = unwrapList(verifyData, 'users');

        const userExists = verifyList.some(u => u.username && u.username.trim().toLowerCase() === user.trim().toLowerCase());
        if (!userExists) {
            localStorage.removeItem('chatUser');
            localStorage.clear();
            window.location.href = "../Login/login.html";
            return;
        }
    } catch (authError) {
        console.error("Security handshake failed:", authError);
    }

    // --- ONLINE / INACTIVE / OFFLINE TRACKING ---
    // All open chat tabs share a small list in localStorage. A tab adds itself
    // on every heartbeat and removes itself on pagehide. The closing tab can
    // then see whether another chat tab is still open before it marks the user
    // offline.
    // The key includes the username so two accounts in one browser never
    // count each other's tabs. The tab id is made fresh for every page load:
    // a duplicated tab must not share an id with the tab it came from.
    const NX_TAB_KEY = 'nx_chat_open_tabs_' + String(user).trim().toLowerCase();
    const NX_TAB_STALE_MS = NX_OFFLINE_MS;
    const chatTabId = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

    function readChatTabs() {
        try {
            const raw = localStorage.getItem(NX_TAB_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (e) { return {}; }
    }

    function pruneChatTabs(tabs) {
        const now = Date.now();
        Object.keys(tabs).forEach((key) => {
            const rec = tabs[key];
            const seen = rec && typeof rec === 'object' ? Number(rec.seen) : Number(rec);
            if (!isFinite(seen) || now - seen > NX_TAB_STALE_MS) delete tabs[key];
        });
        return tabs;
    }

    function saveChatTabs(tabs) {
        try { localStorage.setItem(NX_TAB_KEY, JSON.stringify(tabs)); } catch (e) {}
    }

    let lastPresenceWrite = 0;
    let lastPresenceActive = null;

    async function executePresenceHeartbeat() {
        try {
            const now = Date.now();
            const tabs = pruneChatTabs(readChatTabs());
            tabs[chatTabId] = { seen: now, activeAt: lastMouseActivity };
            saveChatTabs(tabs);

            // If any open chat tab was used in the last 90 seconds, stay green.
            // Otherwise send an old timestamp so the dot is yellow, not green.
            let newestActivity = lastMouseActivity;
            Object.keys(tabs).forEach((key) => {
                const value = Number(tabs[key] && tabs[key].activeAt);
                if (isFinite(value) && value > newestActivity) newestActivity = value;
            });
            const active = now - newestActivity < NX_ACTIVE_MS;

            // An open idle tab only needs one save a minute. This keeps the
            // yellow dot alive without sending a request every 15 seconds.
            if (!active && lastPresenceActive === false && now - lastPresenceWrite < 45000) return;
            lastPresenceWrite = now;
            lastPresenceActive = active;

            const stamp = active ? new Date(now) : new Date(now - NX_IDLE_SEEN_MS);
            await fetch(`${TURSO_API_BASE}/user-roles?username=${encodeURIComponent(user)}`, {
                method: 'PATCH',
                headers: TURSO_HEADERS,
                body: JSON.stringify({ last_seen: stamp.toISOString() })
            });
        } catch (e) { console.error("Heartbeat sync lost:", e); }
    }

    executePresenceHeartbeat();
    heartbeatInterval = setInterval(executePresenceHeartbeat, 15000); // Check every 15 seconds

    // Closing the last chat tab marks the user offline at once. Closing one of
    // several tabs changes nothing. A cached page is not a closed one.
    window.addEventListener('pagehide', (event) => {
        if (event && event.persisted) return;
        try {
            const tabs = pruneChatTabs(readChatTabs());
            delete tabs[chatTabId];
            pruneChatTabs(tabs);
            saveChatTabs(tabs);
            if (Object.keys(tabs).length > 0) return; // Another chat tab stays open.
            fetch(`${TURSO_API_BASE}/user-roles?username=${encodeURIComponent(user)}`, {
                method: 'PATCH',
                headers: TURSO_HEADERS,
                keepalive: true,
                body: JSON.stringify({ last_seen: new Date(Date.now() - NX_OFFLINE_MS - 60000).toISOString() })
            });
        } catch (e) { /* best effort */ }
    });

    // Going back to a cached page re-registers the tab straight away.
    window.addEventListener('pageshow', (event) => {
        if (event && event.persisted) executePresenceHeartbeat();
    });

    try {
        const banRes = await fetch(`${TURSO_API_BASE}/user-roles`, {
            headers: TURSO_HEADERS
        });
        const banData = await banRes.json();
        
        if (banData && Array.isArray(banData)) {
            const profile = banData.find(r => r.username && r.username.trim().toLowerCase() === user.trim().toLowerCase());
            
            if (profile) {
                currentUserIsAdmin = isAdminProfile(profile);
                // Let chat-actions.js know who is signed in and whether they are staff
                window.nxChatIsAdmin = currentUserIsAdmin;
                window.dispatchEvent(new CustomEvent('nx:whoami', {
                    detail: { username: user, isAdmin: currentUserIsAdmin }
                }));

                if (isBannedFlag(profile.is_banned)) {
                    alert("This account has been permanently banned from the server.");
                    localStorage.removeItem('chatUser');
                    window.location.href = "../Login/login.html";
                    return;
                }
                if (profile.temp_ban_until) {
                    const expiryTime = new Date(profile.temp_ban_until).getTime();
                    if (expiryTime > Date.now()) {
                        alert(`You are temporarily banned until: ${new Date(profile.temp_ban_until).toLocaleString()}`);
                        localStorage.removeItem('chatUser');
                        window.location.href = "../Login/login.html";
                        return;
                    }
                }

                checkModerationAlerts(profile);
                
                const systemFooterAvatar = document.getElementById('current-user-avatar');
                if (systemFooterAvatar) systemFooterAvatar.src = profile.pfp_url || DEFAULT_PFP;
            }
        }
    } catch (banCheckErr) {
        console.error("Ban check failed:", banCheckErr);
    }

    const usernameDisplay = document.getElementById('username-display');
    if (usernameDisplay) usernameDisplay.textContent = user;
    
    if (currentUserIsAdmin) {
        const adminTab = document.getElementById('admin-tab');
        if (adminTab) adminTab.style.display = 'block';
        const pmTab = document.getElementById('pm-tab');
        if (pmTab) pmTab.style.display = 'block';
    }

    const msgContainer = document.getElementById('chat-messages');

    // --- TAB NAVIGATION UPDATE ---
    window.switchTab = (target) => {
        ['chat-view', 'rules-view', 'admin-panel-view', 'users-view', 'private-messages-view', 'settings-view', 'pms-view', 'support-view'].forEach(v => {
            const el = document.getElementById(v);
            if (el) el.style.display = 'none';
        });
        
        document.querySelectorAll('.channel').forEach(c => c.classList.remove('active'));
        
        if (target === 'general' || target === 'dev-logs') {
            const chatView = document.getElementById('chat-view');
            if (chatView) chatView.style.display = 'flex';
            const tabId = target === 'general' ? 'chan-general' : 'chan-dev';
            const tabEl = document.getElementById(tabId);
            if (tabEl) tabEl.classList.add('active');
        } 
        else if (target === 'admin') {
            const adminView = document.getElementById('admin-panel-view');
            if (adminView) adminView.style.display = 'block';
            const adminTab = document.getElementById('admin-tab');
            if (adminTab) adminTab.classList.add('active');
            fetchAllUsers();
        } 
        else if (target === 'private-messages') {
            const pmView = document.getElementById('private-messages-view');
            if (pmView) pmView.style.display = 'block';
            const pmTab = document.getElementById('pm-tab');
            if (pmTab) pmTab.classList.add('active');
            fetchAdminPrivateMessages();
        }
        else if (target === 'support') {
            const supportView = document.getElementById('support-view');
            if (supportView) supportView.style.display = 'block';
            const supportTab = document.getElementById('chan-support');
            if (supportTab) supportTab.classList.add('active');
        }
        else if (target === 'settings') {
            const settingsView = document.getElementById('settings-view');
            if (settingsView) settingsView.style.display = 'block';
            const settingsTab = document.getElementById('chan-settings');
            if (settingsTab) settingsTab.classList.add('active');
        }
        else if (target === 'pms') {
            const pmsView = document.getElementById('pms-view');
            if (pmsView) pmsView.style.display = 'flex';
            const pmsTab = document.getElementById('chan-pms');
            if (pmsTab) pmsTab.classList.add('active');
            if (allUsers.length === 0) fetchAllUsers();
            fetchMyPrivateConversations();
            if (pmPollingInterval) clearInterval(pmPollingInterval);
            pmPollingInterval = setInterval(fetchMyPrivateConversations, 4000);
        }
        else {
            const viewId = target + '-view';
            const v = document.getElementById(viewId);
            if (v) v.style.display = 'block';
            
            const tabId = 'chan-' + target;
            const t = document.getElementById(tabId);
            if (t) t.classList.add('active');
            
            if (target === 'users') fetchAllUsers();
        }

        // Keep background PM polling so notifications still fire off the PMs tab
        if (!pmPollingInterval) {
            pmPollingInterval = setInterval(fetchMyPrivateConversations, 5000);
        }
    };

    function updateAdminUserDatalist() {
        const datalist = document.getElementById('admin-user-suggestions');
        if (!datalist) return;
        datalist.innerHTML = allUsers.map(u => `<option value="${u.username}">`).join('');
        ['warn-search', 'ban-search', 'temp-ban-search', 'role-tag-search'].forEach(id => {
            const input = document.getElementById(id);
            if (input) {
                input.setAttribute('list', 'admin-user-suggestions');
                input.oninput = (e) => {
                    if (e.target.value.startsWith('@')) e.target.value = e.target.value.replace(/^@+/, '');
                };
            }
        });
    }

    // --- ADMIN MASTER PM LOG ---
    // The flat rows are grouped into one card per conversation, so the log
    // reads like the real chats: the two names sit at the top of each box and
    // the messages run in order inside it.
    function pmLogEscape(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function pmLogTime(value) {
        const when = new Date(value);
        return isNaN(when.getTime()) ? 'unknown time' : when.toLocaleString();
    }

    function pmLogPerson(name) {
        const clean = String(name == null ? '' : name).replace(/^@/, '').trim();
        const initial = (clean.charAt(0) || '?').toUpperCase();
        return `<span class="pm-log-person"><span class="pm-log-avatar">${pmLogEscape(initial)}</span><span class="pm-log-username">${pmLogEscape(clean || 'Unknown')}</span></span>`;
    }

    const PM_LOG_CARD_LIMIT = 80;

    window.nxTogglePmOlder = function (button) {
        const card = button.closest('.pm-log-card');
        if (!card) return;
        const open = card.classList.toggle('show-all');
        const count = button.dataset.count || '0';
        button.textContent = open ? 'Show less' : `Show ${count} earlier message${count === '1' ? '' : 's'}`;
    };

    // The grey box opens and closes when its front is clicked.
    window.nxTogglePmThread = function (head) {
        const card = head.closest('.pm-log-card');
        if (!card) return;
        const open = card.classList.toggle('open');
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        const label = card.querySelector('.pm-log-open-label');
        if (label) label.textContent = open ? 'Hide messages' : 'Open chat';
    };

    window.nxPmHeadKey = function (event, head) {
        if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
        event.preventDefault();
        window.nxTogglePmThread(head);
    };

    function buildPmLogCard(convo) {
        const names = convo.users[0].toLowerCase() === convo.users[1].toLowerCase()
            ? [convo.users[0]]
            : convo.users;
        const people = names.map(pmLogPerson).join('<span class="pm-log-arrow" aria-hidden="true">↔</span>');
        const meta = `${convo.messages.length} message${convo.messages.length === 1 ? '' : 's'} · last ${pmLogEscape(pmLogTime(convo.last.created_at))}`;

        const olderCount = Math.max(0, convo.messages.length - PM_LOG_CARD_LIMIT);
        const older = olderCount ? convo.messages.slice(0, olderCount) : [];
        const recent = olderCount ? convo.messages.slice(olderCount) : convo.messages;
        const leftName = names[0].toLowerCase();

        const row = (pm, isOlder) => {
            const sender = pm.sender_username || pm.sender_handle || 'Unknown';
            const unread = !(pm.is_read === true || pm.is_read === 1 || pm.is_read === '1');
            return `
                <div class="pm-log-msg ${String(sender).toLowerCase() === leftName ? 'from-left' : 'from-right'}${isOlder ? ' pm-log-older' : ''}">
                    <div class="pm-log-bubble">
                        <div class="pm-log-bubble-top">
                            <strong>${pmLogEscape(sender)}</strong>
                            <span class="pm-log-time">${pmLogEscape(pmLogTime(pm.created_at))}</span>
                            ${unread ? '<span class="pm-log-unread">UNREAD</span>' : ''}
                        </div>
                        <div class="pm-log-text">${renderMessageBody(stripBubbleMarkers(pm.content))}</div>
                    </div>
                    <button type="button" class="pm-log-delete" title="Delete this message" aria-label="Delete this message" onclick="deletePrivateMsg('${pmLogEscape(pm.id)}')">✕</button>
                </div>`;
        };

        return `
            <article class="pm-log-card" data-pm-key="${pmLogEscape(convo.key)}">
                <div class="pm-log-card-head" role="button" tabindex="0" aria-expanded="false" onclick="nxTogglePmThread(this)" onkeydown="nxPmHeadKey(event, this)">
                    <div class="pm-log-people">${people}</div>
                    <div class="pm-log-summary">
                        <div class="pm-log-meta">${meta}</div>
                        <span class="pm-log-open-label">Open chat</span>
                    </div>
                    <span class="pm-log-chevron" aria-hidden="true">▾</span>
                </div>
                <div class="pm-log-thread">
                    ${older.length ? `<button type="button" class="pm-log-more" data-count="${older.length}" onclick="event.stopPropagation(); nxTogglePmOlder(this)">Show ${older.length} earlier message${older.length === 1 ? '' : 's'}</button>` : ''}
                    ${older.map(pm => row(pm, true)).join('')}
                    ${recent.map(pm => row(pm, false)).join('')}
                </div>
            </article>`;
    }

    window.fetchAdminPrivateMessages = async function() {
        const container = document.getElementById('admin-pm-container');
        if (!container || !currentUserIsAdmin) return;

        try {
            const res = await fetch(`${TURSO_API_BASE}/private-messages`, {
                headers: TURSO_HEADERS
            });
            const pmRaw = await res.json();
            const pmData = unwrapList(pmRaw, 'messages');

            if (!pmData || pmData.length === 0) {
                container.innerHTML = '<p class="pm-log-empty">No private messages found in database.</p>';
                return;
            }

            // Newest first, then grouped by who was talking.
            pmData.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

            if (!document.getElementById('admin-pm-search')) {
                const search = document.createElement('input');
                search.id = 'admin-pm-search';
                search.type = 'search';
                search.placeholder = 'Search chats by user or message…';
                search.style.cssText = 'width:100%;max-width:420px;margin:0 0 12px;padding:10px;background:var(--bg-dark);border:1px solid var(--border-soft);color:#fff;border-radius:6px;';
                container.parentElement && container.parentElement.insertBefore(search, container);
                search.addEventListener('input', () => {
                    const q = search.value.toLowerCase().trim();
                    let shown = 0;
                    container.querySelectorAll(':scope > .pm-log-card').forEach(card => {
                        const match = !q || (card.textContent || '').toLowerCase().includes(q);
                        card.style.display = match ? '' : 'none';
                        if (match) shown++;
                    });
                    let empty = document.getElementById('admin-pm-no-match');
                    if (q && shown === 0) {
                        if (!empty) {
                            empty = document.createElement('p');
                            empty.id = 'admin-pm-no-match';
                            empty.className = 'pm-log-empty';
                            empty.textContent = 'No chats match that search.';
                            container.appendChild(empty);
                        }
                        empty.style.display = '';
                    } else if (empty) {
                        empty.style.display = 'none';
                    }
                });
            }

            const conversations = new Map();
            pmData.forEach(pm => {
                const sender = String(pm.sender_username || pm.sender_handle || 'Unknown');
                const recipient = String(pm.recipient_username || pm.recipient_handle || 'Unknown');
                const key = [sender.toLowerCase(), recipient.toLowerCase()].sort().join('|');
                if (!conversations.has(key)) {
                    conversations.set(key, { key, users: [sender, recipient], messages: [] });
                }
                conversations.get(key).messages.push(pm);
            });

            const ordered = Array.from(conversations.values());
            ordered.forEach(convo => {
                convo.messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
                convo.last = convo.messages[convo.messages.length - 1];
            });
            ordered.sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));

            container.innerHTML = ordered.map(buildPmLogCard).join('');
            const searchBox = document.getElementById('admin-pm-search');
            if (searchBox && searchBox.value.trim()) searchBox.dispatchEvent(new Event('input'));
        } catch (err) {
            console.error("Failed to load PM log:", err);
            container.innerHTML = '<p style="color:#ff4444;">Error fetching private messages.</p>';
        }
    };

    window.deletePrivateMsg = async (id) => {
        if (!confirm("Are you sure you want to delete this private message?")) return;
        try {
            await fetch(`${TURSO_API_BASE}/private-messages`, {
                method: 'DELETE',
                headers: TURSO_HEADERS
            });
            fetchAdminPrivateMessages();
        } catch (e) { console.error("Deletion failed:", e); }
    };

    // ==========================================================================
    // REAL 1:1 PRIVATE MESSAGING (uses the private_messages table directly)
    // Columns: id, sender_handle, recipient_handle, content, created_at, is_read
    // ==========================================================================
    async function fetchMyPrivateConversations() {
        if (suppressPmRefresh) return;
        const fetchSeq = ++pmFetchSeq;
        try {
            const isFirstPmSync = knownPmIds.size === 0;
            // The message service only hands out the signed-in user's own threads,
            // and it needs that name in the address to know whose threads to send.
            const pmUser = String(myUsernameGlobal || localStorage.getItem('chatUser') || '').trim();
            if (!pmUser) throw new Error('No signed-in user yet');
            const r = await fetch(`${TURSO_API_BASE}/private-messages?user=${encodeURIComponent(pmUser)}`, { headers: TURSO_HEADERS });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const raw = await r.json();
            const allRows = unwrapList(raw, 'messages');
            const me = String(myUsernameGlobal || '').toLowerCase().trim();
            const meHandle = String(myHandleGlobal || '').toLowerCase().trim();
            const all = allRows.filter((msg) => {
                const s = String(msg.sender_username || '').toLowerCase().trim();
                const rec = String(msg.recipient_username || '').toLowerCase().trim();
                const sh = String(msg.sender_handle || '').toLowerCase().trim();
                const rh = String(msg.recipient_handle || '').toLowerCase().trim();
                return s === me || rec === me || sh === meHandle || rh === meHandle;
            });
            all.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            if (fetchSeq !== pmFetchSeq) return;

            const freshConversations = {};
            all.forEach(msg => {
                const isMine = (function (m) {
                const su = String(m.sender_username || '').toLowerCase().trim();
                const sh = String(m.sender_handle || '').toLowerCase().trim();
                const me = String(myUsernameGlobal || '').toLowerCase().trim();
                const mh = String(myHandleGlobal || '').toLowerCase().trim();
                if (su && me && su === me) return true;
                if (sh && mh && sh === mh) return true;
                if (su && mh && ('@' + su.replace(/\s+/g, '_')) === mh) return true;
                return false;
            })(msg);
                const otherHandle = isMine
                    ? (msg.recipient_handle || ('@' + String(msg.recipient_username || '').toLowerCase().replace(/\s+/g, '_')))
                    : (msg.sender_handle || ('@' + String(msg.sender_username || '').toLowerCase().replace(/\s+/g, '_')));
                if (!freshConversations[otherHandle]) {
                    freshConversations[otherHandle] = { otherHandle, otherUsername: handleToDisplayUsername(otherHandle), messages: [], unread: 0 };
                }
                freshConversations[otherHandle].messages.push(msg);
                if (!isMine && !(msg.is_read === true || msg.is_read === 1 || msg.is_read === '1')) {
                    freshConversations[otherHandle].unread++;
                }
                if (msg.id && !knownPmIds.has(msg.id)) {
                    if (!isFirstPmSync && !isMine && notificationsEnabled()) {
                        const who = msg.sender_username || otherHandle || 'Someone';
                        const preview = stripBubbleMarkers(msg.content)
                            .replace(/^\[\[REPLY:[^\]]*\]\]\s*/, '') // reply quote marker
                            .replace(/^\[\[IMG\]\][^\n]*/, '📷')
                            .slice(0, 120);
                        showChatNotification('PM from ' + who, preview || 'New private message', 'pm-' + msg.id);
                    }
                    knownPmIds.add(msg.id);
                }
            });

            if (activePmHandle && !freshConversations[activePmHandle] && pmConversations[activePmHandle]) {
                freshConversations[activePmHandle] = pmConversations[activePmHandle];
            }

            // If the PM thread is on screen, its new messages are already being
            // read. Clear the badge immediately; markConversationRead below
            // persists that state to the API.
            const pmView = document.getElementById('pms-view');
            const pmThreadVisible = pmView && pmView.style.display !== 'none';
            if (pmThreadVisible && activePmHandle && freshConversations[activePmHandle]) {
                freshConversations[activePmHandle].unread = 0;
            }

            pmConversations = freshConversations;

            renderPmConversationList();
            updatePmUnreadBadge();

            if (activePmHandle && pmConversations[activePmHandle]) {
                renderPmThread(activePmHandle);
                // The open thread is being read right now. Persist that even when
                // a new message arrives during the 4s polling refresh.
                markConversationRead(activePmHandle);
            }
        } catch (err) {
            console.error("Failed to fetch private conversations:", err);
        }
    }

    function handleToDisplayUsername(handle) {
        const match = allUsers.find(u => usernameToHandle(u.username) === handle);
        return match ? match.username : handle.replace('@', '');
    }

    function pfpForHandle(handle) {
        const match = allUsers.find(u => usernameToHandle(u.username) === handle);
        return match ? (match.pfp_url || DEFAULT_PFP) : DEFAULT_PFP;
    }

    function updatePmUnreadBadge() {
        const totalUnread = Object.values(pmConversations).reduce((sum, c) => sum + c.unread, 0);
        const badge = document.getElementById('pm-unread-badge');
        if (badge) {
            if (totalUnread > 0) {
                badge.textContent = totalUnread > 99 ? '99+' : totalUnread;
                badge.classList.remove('hidden');
            } else {
                badge.classList.add('hidden');
            }
        }
    }

    // Small stamp for the conversation list: time today, weekday this week, else date.
    function pmStamp(value) {
        if (!value) return '';
        const d = new Date(value);
        if (isNaN(d.getTime())) return '';
        const now = new Date();
        if (d.toDateString() === now.toDateString()) {
            return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const that = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const days = Math.round((today - that) / 86400000);
        if (days > 0 && days < 7) return d.toLocaleDateString([], { weekday: 'short' });
        return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    }

    function renderPmConversationList() {
        const list = document.getElementById('pm-convo-list');
        if (!list) return;

        const convos = Object.values(pmConversations).sort((a, b) => {
            const aLast = a.messages[a.messages.length - 1];
            const bLast = b.messages[b.messages.length - 1];
            if (!aLast && !bLast) return 0;
            if (!aLast) return -1;
            if (!bLast) return 1;
            return new Date(bLast.created_at) - new Date(aLast.created_at);
        });

        if (convos.length === 0) {
            list.innerHTML = `
                <div class="pm-empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M21 11.5a8.4 8.4 0 0 1-8.9 8.4 8.9 8.9 0 0 1-3.7-.8L3 21l1.9-5.3A8.4 8.4 0 0 1 12 3.1a8.4 8.4 0 0 1 9 8.4Z"/>
                        <path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>
                    </svg>
                    <strong>No messages yet</strong>
                    <p>Send a private message to anyone on the site.</p>
                    <button type="button" class="pm-empty-btn" onclick="document.getElementById('new-pm-btn').click()">New message</button>
                </div>`;
            return;
        }

        list.innerHTML = convos.map(c => {
            const lastMsg = c.messages[c.messages.length - 1];
            const lastText = lastMsg ? stripBubbleMarkers(lastMsg.content) : '';
            const lastAttachment = lastText ? nxSplitAttachment(lastText, IMG_MARKER) : null;
            const previewText = !lastMsg
                ? 'Say hello!'
                : (lastAttachment && lastAttachment.isAttachment
                    ? '📷 ' + (lastAttachment.caption || 'Image')
                    : lastText);
            const lastMine = !!lastMsg && String(lastMsg.sender_username || '').toLowerCase().trim() === String(myUsernameGlobal || '').toLowerCase().trim();
            const previewLine = (lastMine ? 'You: ' : '') + previewText.replace(/\s+/g, ' ').trim();
            const otherUser = allUsers.find(u => usernameToHandle(u.username) === c.otherHandle);
            const isActive = c.otherHandle === activePmHandle;
            return `
                <div class="pm-convo-item ${isActive ? 'active-convo' : ''}" data-handle="${c.otherHandle.replace(/"/g, '&quot;')}" data-presence-user="${c.otherUsername}">
                    <span class="nx-avatar-wrap">
                        <img src="${pfpForHandle(c.otherHandle)}" alt="">
                        ${nxPresenceDot(otherUser ? otherUser.last_seen : null, 'nx-avatar-dot')}
                    </span>
                    <div class="pm-convo-text">
                        <div class="pm-convo-row">
                            <span class="pm-convo-name">${c.otherUsername}</span>
                            <span class="pm-convo-time">${lastMsg ? pmStamp(lastMsg.created_at) : ''}</span>
                        </div>
                        <div class="pm-convo-row">
                            <span class="pm-convo-preview">${previewLine}</span>
                            ${c.unread > 0 ? `<span class="pm-unread-dot">${c.unread > 9 ? '9+' : c.unread}</span>` : ''}
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        list.querySelectorAll('.pm-convo-item').forEach(item => {
            item.addEventListener('click', () => {
                window.openPmConversation(item.getAttribute('data-handle'));
            });
        });
    }

    async function markConversationRead(otherHandle) {
        const convo = pmConversations[otherHandle];
        if (!convo) return;
        try {
            const isUnread = (m) => !(m.is_read === true || m.is_read === 1 || m.is_read === '1');
            const unread = (convo.messages || []).filter(m => {
                if (!isUnread(m)) return false;
                const su = String(m.sender_username || '').toLowerCase().trim();
                const sh = String(m.sender_handle || '').toLowerCase().trim();
                const me = String(myUsernameGlobal || '').toLowerCase().trim();
                const mh = String(myHandleGlobal || '').toLowerCase().trim();
                return !((su && me && su === me) || (sh && mh && sh === mh));
            });
            await Promise.all(unread.map(async (m) => {
                const id = m.id || m.ID;
                if (!id) return;
                const res = await fetch(`${TURSO_API_BASE}/private-messages`, {
                    method: 'PATCH',
                    headers: TURSO_HEADERS,
                    body: JSON.stringify({ id, is_read: 1 })
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                m.is_read = 1;
            }));
            convo.unread = 0;
            updatePmUnreadBadge();
            renderPmConversationList();
        } catch (e) { console.error("Failed marking conversation read:", e); }
    }

    function renderPmThread(otherHandle) {
        const convo = pmConversations[otherHandle];
        const threadMessages = document.getElementById('pm-thread-messages');
        const threadTitle = document.getElementById('pm-thread-title');
        const threadForm = document.getElementById('pm-thread-form');
        if (!threadMessages) return;

        if (threadTitle) threadTitle.textContent = convo ? convo.otherUsername : otherHandle.replace('@', '');
        const pmStatus = document.getElementById('pm-thread-status');
        const pmState = document.getElementById('pm-thread-state');
        const pmAvatar = document.getElementById('pm-thread-avatar');
        const pmPanel = document.querySelector('.pm-thread-panel');
        const otherUser = allUsers.find(u => usernameToHandle(u.username) === otherHandle);
        const presence = typeof nxPresenceState === 'function'
            ? nxPresenceState(otherUser ? otherUser.last_seen : null)
            : 'offline';
        if (pmPanel) pmPanel.classList.toggle('has-thread', !!convo);
        if (pmAvatar) {
            if (convo) {
                pmAvatar.src = pfpForHandle(otherHandle);
                pmAvatar.alt = convo.otherUsername;
                pmAvatar.hidden = false;
            } else {
                pmAvatar.removeAttribute('src');
                pmAvatar.hidden = true;
            }
        }
        if (pmStatus) {
            pmStatus.dataset.presenceUser = convo ? convo.otherUsername : otherHandle.replace('@', '');
            pmStatus.innerHTML = convo ? nxPresenceDot(otherUser ? otherUser.last_seen : null) : '';
        }
        if (pmState) {
            pmState.textContent = !convo
                ? 'No chat open'
                : (presence === 'online' ? 'Online now' : (presence === 'idle' ? 'Active recently' : 'Offline'));
            pmState.className = 'pm-thread-state ' + presence;
        }
        if (threadForm) threadForm.classList.remove('hidden');

        if (!convo || convo.messages.length === 0) {
            threadMessages.innerHTML = `
                <div class="pm-empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="3" y="5" width="18" height="14" rx="3"/>
                        <path d="m4 7 8 6 8-6"/>
                    </svg>
                    <strong>Say hi${convo && convo.otherUsername ? ' to ' + nxEscapeText(convo.otherUsername) : ''}</strong>
                    <p>This is the start of your private chat. Send the first message below.</p>
                </div>`;
            return;
        }

        threadMessages.innerHTML = convo.messages.map(msg => {
            const isMine = (function (m) {
                const su = String(m.sender_username || '').toLowerCase().trim();
                const sh = String(m.sender_handle || '').toLowerCase().trim();
                const me = String(myUsernameGlobal || '').toLowerCase().trim();
                const mh = String(myHandleGlobal || '').toLowerCase().trim();
                if (su && me && su === me) return true;
                if (sh && mh && sh === mh) return true;
                if (su && mh && ('@' + su.replace(/\s+/g, '_')) === mh) return true;
                return false;
            })(msg);
            const time = new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const parsed = splitBubbleContent(msg.content);
            const authorStyle = parsed.style !== 'default'
                ? parsed.style
                : (isMine ? normalizeBubbleStyle(getSavedBubbleStyle()) : 'default');
            const bubbleExtra = authorStyle !== 'default' ? ` style-${authorStyle}` : '';
            const personUser = isMine
                ? { last_seen: new Date().toISOString() }
                : allUsers.find(u => usernameToHandle(u.username) === otherHandle);
            return `
                <div class="message-wrapper ${isMine ? 'my-message-wrapper' : 'other-message-wrapper'}" data-presence-user="${isMine ? myUsernameGlobal : (convo ? convo.otherUsername : '')}">
                    <span class="nx-avatar-wrap">
                        <img src="${pfpForHandle(isMine ? myHandleGlobal : otherHandle)}" class="chat-pfp" alt="">
                        ${nxPresenceDot(personUser ? personUser.last_seen : null, 'nx-avatar-dot')}
                    </span>
                    <div class="message-content-node">
                        <div class="message-meta-header">
                            <span><strong>${isMine ? 'You' : convo.otherUsername}</strong></span>
                            <span class="message-timestamp">${time}</span>
                        </div>
                        <div class="message-text-bubble ${isMine ? 'my-bubble-color' : 'other-bubble-color'}${bubbleExtra}">
                            ${renderMessageBody(parsed.text)}
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        threadMessages.scrollTop = threadMessages.scrollHeight;
    }

    window.openPmConversation = function(otherHandle) {
        activePmHandle = otherHandle;
        renderPmConversationList();
        renderPmThread(otherHandle);
        markConversationRead(otherHandle);
    };

    window.openPmWithUser = function(username) {
        const handle = usernameToHandle(username);
        if (!pmConversations[handle]) {
            pmConversations[handle] = { otherHandle: handle, otherUsername: username, messages: [], unread: 0 };
        }
        activePmHandle = handle;
        renderPmConversationList();
        renderPmThread(handle);
    };

    async function sendPrivateMessage(content) {
        if (!activePmHandle) return;
        try {
            const convo = pmConversations[activePmHandle];
            const recipientUsername = (convo && convo.otherUsername)
                ? convo.otherUsername
                : String(activePmHandle).replace(/^@/, '');
            const id = (typeof crypto !== 'undefined' && crypto.randomUUID)
                ? crypto.randomUUID()
                : ('pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10));
            const createdAt = new Date().toISOString();
            const encodedContent = encodeBubbleStyle(content);
            const res = await fetch(`${TURSO_API_BASE}/private-messages`, {
                method: 'POST',
                headers: TURSO_HEADERS,
                body: JSON.stringify({
                    id: id,
                    sender_username: myUsernameGlobal,
                    recipient_username: recipientUsername,
                    content: encodedContent,
                    is_read: 0,
                    created_at: createdAt
                })
            });
            if (!res.ok) {
                const errBody = await res.json().catch(() => ({}));
                console.error("PM API error:", res.status, errBody);
                throw new Error(errBody.error || ('HTTP ' + res.status));
            }
            window.nxNotifyNewMessage({
                username: recipientUsername,
                title: 'New private message',
                body: 'Open chat to read it.',
                tag: 'pm-' + id,
                category: 'pm'
            });
            if (!pmConversations[activePmHandle]) {
                pmConversations[activePmHandle] = {
                    otherHandle: activePmHandle,
                    otherUsername: recipientUsername,
                    messages: [],
                    unread: 0
                };
            }
            pmConversations[activePmHandle].messages.push({
                id: id,
                sender_username: myUsernameGlobal,
                recipient_username: recipientUsername,
                content: encodedContent,
                is_read: 0,
                created_at: createdAt
            });
            renderPmThread(activePmHandle);
            renderPmConversationList();
            await fetchMyPrivateConversations();
        } catch (err) {
            console.error("Failed to send private message:", err);
            alert("Could not send that message. Please try again.");
        }
    }

    const pmForm = document.getElementById('pm-thread-form');
    if (pmForm) {
        pmForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!currentUserIsAdmin) {
                const gate = nxSpamGate();
                if (!gate.ok) {
                    return alert("Slow down — wait " + gate.left + " more second" + (gate.left === 1 ? "" : "s") + ". The delay grows each time you spam.");
                }
            }
            const input = document.getElementById('pm-message-input');
            const val = input.value.trim();

            if (pendingPmImageDataUrl) {
                const imgPayload = IMG_MARKER + pendingPmImageDataUrl + (val ? "\n" + val : "");
                pendingPmImageDataUrl = null;
                document.getElementById('pm-attach-image-input').value = '';
                document.getElementById('pm-image-preview-bar')?.classList.add('hidden');
                input.value = '';
                await sendPrivateMessage(imgPayload);
            } else if (val) {
                input.value = '';
                await sendPrivateMessage(val);
            }
            if (!currentUserIsAdmin) nxSpamRegisterSend();
        });
    }

    // --- USER DIRECTORY ---
    // Temporary accounts made while testing the sign-in gate stay out of the
    // public directory, autocomplete and admin lists.
    function nxHiddenTestAccount(name) {
        return /^(buffytest_|buffy2_|resettest_|audit\d|__nx_)/i.test(String(name || '').trim());
    }

    async function fetchAllUsers() {
        try {
            const usersRes = await fetch(`${TURSO_API_BASE}/users`, {
                headers: TURSO_HEADERS
            });
            const usersDataRaw = await usersRes.json();
            const usersData = unwrapList(usersDataRaw, 'users');

            const rolesRes = await fetch(`${TURSO_API_BASE}/user-roles`, {
                headers: TURSO_HEADERS
            });
            const rolesDataRaw = await rolesRes.json();
            const rolesData = unwrapList(rolesDataRaw, 'roles').length
                ? unwrapList(rolesDataRaw, 'roles')
                : (Array.isArray(rolesDataRaw) ? rolesDataRaw : (rolesDataRaw && rolesDataRaw.username ? [rolesDataRaw] : []));

            const uniqueNames = [...new Set(usersData.map(u => u.username))]
                .filter(name => name != null && !nxHiddenTestAccount(name));
            
            allUsers = uniqueNames.map(name => {
                const foundProfile = rolesData.find(r => r.username === name);
                const checkAdminStatus = foundProfile ? foundProfile.is_admin : false;
                return {
                    username: name,
                    pfp_url: foundProfile ? foundProfile.pfp_url : DEFAULT_PFP,
                    role_tag: foundProfile ? foundProfile.role_tag : 'User',
                    last_seen: foundProfile ? foundProfile.last_seen : null,
                    is_banned: isBannedFlag(foundProfile && foundProfile.is_banned),
                    is_admin: isAdminProfile(foundProfile)
                };
            });
            
            renderUserDirectory();
            updateAdminUserDatalist();

            if (currentUserIsAdmin) {
                renderAdminStats();
                renderAdminUserTable();
            }
        } catch (err) { console.error("Could not fetch user database collection:", err); }
    }
    window.fetchAllUsers = fetchAllUsers;

    function renderUserDirectory(filterTerm = "") {
        const listContainer = document.getElementById('user-list-display');
        if (!listContainer) return;
        const filtered = allUsers.filter(u => u.username.toLowerCase().includes(filterTerm.toLowerCase()));
        
        listContainer.innerHTML = filtered.map(u => {
            const displayTag = isAdminProfile(u) ? (u.role_tag || 'ADMIN') : (u.role_tag || 'User');
            const presenceDot = nxPresenceDot(u.last_seen, 'nx-avatar-dot');

            return `
                <div class="admin-card" data-presence-user="${u.username}" style="text-align:center;">
                    <span class="nx-avatar-wrap" style="display:block; width:50px; margin:0 auto 10px;">
                        <img class="avatar chat-clickable" src="${u.pfp_url || DEFAULT_PFP}" style="width:50px; height:50px; display:block; object-fit:cover; border-radius:50%; border:1px solid var(--border-soft);" onclick="openUserMenu(event, '${u.username}')">
                        ${presenceDot}
                    </span>
                    <span class="chat-clickable" style="color:white; font-weight:bold; cursor:pointer;" onclick="openUserMenu(event, '${u.username}')">
                        ${u.username}
                    </span>
                    <div style="font-size:11px; color:var(--text-muted); margin-top:5px; text-transform:uppercase;">[${displayTag}]</div>
                </div>
            `;
        }).join('');
    }

    // --- ADMIN: STATS ROW ---
    function renderAdminStats() {
        const row = document.getElementById('admin-stats-row');
        if (!row) return;
        const total = allUsers.length;
        const bannedCount = allUsers.filter(u => u.is_banned).length;
        const adminCount = allUsers.filter(u => isAdminProfile(u)).length;
        const onlineCount = allUsers.filter(u => nxPresenceState(u.last_seen) !== 'offline').length;

        row.innerHTML = `
            <div class="admin-stat-card"><div class="stat-value">${total}</div><div class="stat-label">Total Users</div></div>
            <div class="admin-stat-card stat-good"><div class="stat-value">${onlineCount}</div><div class="stat-label">Online Now</div></div>
            <div class="admin-stat-card"><div class="stat-value">${adminCount}</div><div class="stat-label">Admins</div></div>
            <div class="admin-stat-card stat-danger"><div class="stat-value">${bannedCount}</div><div class="stat-label">Banned</div></div>
        `;
    }

    // --- ADMIN: QUICK USER MANAGEMENT TABLE ---
    function renderAdminUserTable(filterTerm = "") {
        const table = document.getElementById('admin-user-table');
        if (!table) return;
        const filtered = allUsers.filter(u => u.username.toLowerCase().includes(filterTerm.toLowerCase()));

        if (filtered.length === 0) {
            table.innerHTML = `<p style="color:var(--text-muted); font-size:13px; text-align:center; padding:20px 0;">No users match that search.</p>`;
            return;
        }

        table.innerHTML = filtered.map(u => {
            const presenceDot = nxPresenceDot(u.last_seen, 'nx-avatar-dot');
            const tagLabel = isAdminProfile(u) ? (u.role_tag || 'ADMIN') : (u.role_tag || 'User');
            const banLabel = u.is_banned ? `<span style="color:#ff4444; font-weight:bold;"> · BANNED</span>` : '';
            const safeName = u.username.replace(/'/g, "\\'");

            return `
                <div class="admin-user-row" data-presence-user="${u.username}">
                    <span class="nx-avatar-wrap">
                        <img src="${u.pfp_url || DEFAULT_PFP}" alt="">
                        ${presenceDot}
                    </span>
                    <div class="aur-name">
                        <strong>${u.username}</strong>
                        <span>[${tagLabel}]${banLabel}</span>
                    </div>
                    <div class="aur-actions">
                        <button class="aur-btn warn" onclick="quickAdminAction('warn', '${safeName}')">Warn</button>
                        ${u.is_banned
                            ? `<button class="aur-btn unban" onclick="quickAdminAction('unban', '${safeName}')">Unban</button>`
                            : `<button class="aur-btn ban" onclick="quickAdminAction('ban', '${safeName}')">Ban</button>`
                        }
                        <button class="aur-btn promote" onclick="quickAdminAction('${isAdminProfile(u) ? 'demote' : 'promote'}', '${safeName}')">${isAdminProfile(u) ? 'Demote' : 'Promote'}</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    window.quickAdminAction = async (action, username) => {
        let reason = "";
        if (action === 'warn' || action === 'ban') {
            reason = prompt(`Reason for ${action === 'warn' ? 'warning' : 'banning'} ${username}:`, "") || "";
            if (reason === null) return;
        }
        if ((action === 'promote' || action === 'demote') && !confirm(`${action === 'promote' ? 'Grant' : 'Remove'} admin privileges for ${username}?`)) return;

        let data = { last_action_reason: reason, last_action_type: action };
        if (action === 'ban') data.is_banned = true;
        else if (action === 'unban') { data.is_banned = false; data.warned = false; data.temp_ban_until = null; }
        else if (action === 'warn') data.warned = true;
        else if (action === 'promote') data.is_admin = true;
        else if (action === 'demote') data.is_admin = false;

        try {
            const res = await patchUserRoleByUsername(username, data);
            if (!res.ok) throw new Error(await res.text());

            const target = allUsers.find(u => u.username === username);
            if (target) {
                if (action === 'ban') target.is_banned = true;
                if (action === 'unban') target.is_banned = false;
                if (action === 'promote') target.is_admin = true;
                if (action === 'demote') target.is_admin = false;
            }
            renderAdminStats();
            renderAdminUserTable(document.getElementById('admin-quick-search')?.value || "");
        } catch (err) {
            console.error("Quick action failed:", err);
            alert("Action failed. Check console for details.");
        }
    };

    const quickSearchInput = document.getElementById('admin-quick-search');
    if (quickSearchInput) quickSearchInput.oninput = (e) => renderAdminUserTable(e.target.value);

    // --- ADMIN: BROADCAST ANNOUNCEMENT ---
    window.sendBroadcast = async () => {
        const textEl = document.getElementById('broadcast-text');
        const text = textEl ? textEl.value.trim() : '';
        if (!text) return alert("Write an announcement message first.");

        try {
            const annRes = await fetch(`${TURSO_API_BASE}/messages`, {
                method: 'POST',
                headers: TURSO_HEADERS,
                body: JSON.stringify({ username: `📢 ${user}`, content: `[ANNOUNCEMENT] ${text}` })
            });
            if (!annRes.ok) throw new Error('Announcement HTTP ' + annRes.status);
            window.nxNotifyNewMessage({
                title: '📢 ' + user,
                body: text.slice(0, 120),
                tag: 'announcement-' + Date.now(),
                category: 'announcement'
            });
            textEl.value = '';
            alert("Announcement posted to # general.");
            fetchMessages();
        } catch (err) {
            console.error("Broadcast failed:", err);
            alert("Failed to post announcement.");
        }
    };

    // --- ADMIN: SET CUSTOM ROLE TAG ---
    window.setRoleTag = async () => {
        let target = document.getElementById('role-tag-search').value.trim();
        const tag = document.getElementById('role-tag-value').value.trim();
        if (target.startsWith('@')) target = target.substring(1);
        if (!target) return alert("Enter a username.");
        if (!tag) return alert("Enter a role tag value.");

        try {
            const res = await patchUserRoleByUsername(target, { role_tag: tag });
            if (!res.ok) throw new Error(await res.text());
            alert(`Role tag "${tag}" applied to ${target}.`);
            fetchAllUsers();
        } catch (err) {
            console.error("Role tag update failed:", err);
            alert("Failed to set role tag.");
        }
    };

    // --- ADMIN: EXPORT USER DATA ---
    window.exportUserData = () => {
        const dataStr = JSON.stringify(allUsers, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'users.json';
        a.click();
        URL.revokeObjectURL(url);
    };

    // Update the dots in place on every poll. This must happen before the
    // unchanged-message shortcut so people can go idle or offline without
    // waiting for someone to post.
    function applyPresenceDot(dot, lastSeen) {
        if (!dot) return;
        const state = nxPresenceState(lastSeen);
        dot.classList.remove('online', 'idle', 'offline');
        dot.classList.add(state);
        const label = state === 'online' ? 'Online' : (state === 'idle' ? 'Inactive' : 'Offline');
        dot.title = label;
        dot.setAttribute('aria-label', label);
    }

    function syncPresenceFromRoles(roles) {
        const seen = Object.create(null);
        (roles || []).forEach(role => {
            if (role && role.username) seen[String(role.username).trim().toLowerCase()] = role.last_seen || null;
        });
        allUsers.forEach(user => {
            const key = String(user.username || '').trim().toLowerCase();
            if (Object.prototype.hasOwnProperty.call(seen, key)) user.last_seen = seen[key];
        });
        document.querySelectorAll('[data-presence-user]').forEach(el => {
            const key = String(el.getAttribute('data-presence-user') || '').trim().toLowerCase();
            if (!Object.prototype.hasOwnProperty.call(seen, key)) return;
            el.querySelectorAll('.nx-status-dot').forEach(dot => applyPresenceDot(dot, seen[key]));
        });
        const adminView = document.getElementById('admin-panel-view');
        if (adminView && adminView.style.display !== 'none' && currentUserIsAdmin) renderAdminStats();
    }

    // --- MESSAGE ENGINE (MAIN CHAT) WITH ANTI-FLICKER OPTIMIZATION ---
    async function fetchMessages(options) {
        const opts = options && typeof options === 'object' ? options : {};
        const fetchSeq = ++messagesFetchSeq;
        if (!document.getElementById('chat-messages')) {
            clearInterval(chatPollingInterval);
            clearInterval(heartbeatInterval);
            return;
        }
        try {
            // First load: newest window. After that: only rows newer than the
            // last one already held, so a poll stays small as history grows.
            const sinceId = chatMessageCache.length
                ? chatMessageCache[chatMessageCache.length - 1].id
                : 0;
            const messagesUrl = chatMessageCacheReady
                ? `${TURSO_API_BASE}/messages?since=${encodeURIComponent(sinceId)}`
                : `${TURSO_API_BASE}/messages?limit=${CHAT_FETCH_LIMIT}`;
            // A GET needs no JSON content type. Leaving it off avoids a
            // browser preflight request on every poll.
            const mRes = await fetch(messagesUrl);
            const rRes = await fetch(`${TURSO_API_BASE}/user-roles`);
            if (!mRes.ok) throw new Error('Messages HTTP ' + mRes.status);
            const messagesRaw = await mRes.json();
            const batch = Array.isArray(messagesRaw) ? messagesRaw : (messagesRaw && messagesRaw.messages) ? messagesRaw.messages : [];
            if (chatMessageCacheReady) {
                const seen = new Set(chatMessageCache.map(m => String(m.id)));
                let added = 0;
                batch.forEach(msg => {
                    if (!msg || msg.id == null) return;
                    const key = String(msg.id);
                    if (seen.has(key)) return;
                    seen.add(key);
                    chatMessageCache.push(msg);
                    added += 1;
                });
                if (added) chatMessageCache.sort((a, b) => Number(a.id) - Number(b.id));
            } else {
                chatMessageCache = batch.slice();
                chatMessageCacheReady = true;
            }
            window.nxChatReady = true;
            const allMessages = chatMessageCache;
            // Draw only the newest window. Older loaded rows stay in memory and
            // come back with the "Show older" button, so the page stays light.
            const messages = allMessages.slice(-chatRenderLimit);
            const rolesRaw = await rRes.json();
            const roles = Array.isArray(rolesRaw) ? rolesRaw : (rolesRaw && Array.isArray(rolesRaw.roles) ? rolesRaw.roles : (rolesRaw ? [rolesRaw] : []));
            const myProfile = roles.find(r => r && r.username && r.username.trim().toLowerCase() === myUsernameGlobal.trim().toLowerCase());
            if (fetchSeq !== messagesFetchSeq) return;
            checkModerationAlerts(myProfile);
            syncPresenceFromRoles(roles);

            // Calculate a hash of current messages to avoid re-rendering if nothing changed
            const currentHash = JSON.stringify(messages.map(m => m.id));
            if (currentHash === lastFetchedMessagesHash) {
                return; // No new messages, skip re-render
            }
            // Notify about brand-new messages from other people
            const blockedUsers = JSON.parse(localStorage.getItem('blockedUsers') || '[]');
            if (notificationsArmed) {
                messages.forEach(msg => {
                    if (!msg || !msg.id) return;
                    if (knownMessageIds.has(msg.id)) return;
                    if (blockedUsers.includes(msg.username)) return;
                    const fromMe = msg.username && msg.username.trim().toLowerCase() === myUsernameGlobal.trim().toLowerCase();
                    if (!fromMe && msg.content !== "Message Was Deleted By Owner") {
                        const announcement = isAnnouncementMessage(msg.content, msg.username);
                        const mentionedAll = !announcement && isMentionAll(msg.content);
                        const mentioned = !announcement && (mentionedAll || isMentionOfMe(msg.content));
                        const cleanContent = stripReplyMarker(stripBubbleMarkers(msg.content));
                        const preview = cleanContent
                            .replace(/^\s*\[ANNOUNCEMENT\]\s*/i, '')
                            .replace(/^\[\[IMG\]\][^\n]*/, '📷')
                            .slice(0, 120);
                        let category = announcement ? 'announcement' : (mentioned ? 'mention' : 'general');
                        let title = announcement
                            ? '📢 Announcement'
                            : (mentionedAll
                                ? '📣 ' + (msg.username || 'Someone') + ' mentioned everyone'
                                : (mentioned ? (msg.username || 'Someone') + ' mentioned you' : (msg.username || 'Someone')));
                        // A normal general alert still covers a mention when the
                        // mention-specific channel is off.
                        if (mentioned && !getNotifMentions() && getNotifGeneral()) {
                            category = 'general';
                            title = msg.username || 'Someone';
                        }
                        const fallbackBody = announcement
                            ? 'New announcement'
                            : (mentionedAll
                                ? 'You were mentioned with @all in general chat'
                                : (mentioned ? 'You were mentioned in general chat' : 'New message in general chat'));
                        showChatNotification(title, preview || fallbackBody, category + '-' + msg.id, { category });
                        if (mentionedAll) showMentionAllBanner(msg.username);
                    }
                });
            }
            // Seed / update known ids from the full fetch so messages moving
            // into the newest 200 later are not treated as brand-new.
            allMessages.forEach(msg => { if (msg && msg.id) knownMessageIds.add(msg.id); });
            notificationsArmed = true;

            lastFetchedMessagesHash = currentHash;

            const activeHeaderSpan = document.getElementById('room-status-indicator');
            if (activeHeaderSpan && roles) {
                const selfCheck = roles.find(r => r && r.username && r.username.trim().toLowerCase() === user.trim().toLowerCase());
                if (selfCheck) {
                    activeHeaderSpan.innerHTML = nxPresenceDot(new Date().toISOString()) + ' Online';
                    activeHeaderSpan.style.color = "#22c55e";
                }
            }

            const isAtBottom = msgContainer.scrollHeight - msgContainer.scrollTop <= msgContainer.clientHeight + 100;
            const prevScrollTop = msgContainer.scrollTop;
            const prevScrollHeight = msgContainer.scrollHeight;
            const myBubbleStyle = getSavedBubbleStyle();

            nxImageRawById.clear();
            msgContainer.innerHTML = '';
            messages.forEach(msg => {
                if (blockedUsers.includes(msg.username)) return;

                const isDel = msg.content === "Message Was Deleted By Owner";
                const role = roles && roles.find ? roles.find(r => r.username === msg.username) : null;
                const time = (function (iso) {
                    try {
                        const t = new Date(iso).getTime();
                        const sec = Math.floor((Date.now() - t) / 1000);
                        if (sec < 10) return 'just now';
                        if (sec < 60) return sec + 's ago';
                        const min = Math.floor(sec / 60);
                        if (min < 60) return min + 'm ago';
                        const hr = Math.floor(min / 60);
                        if (hr < 24) return hr + 'h ago';
                        return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                    } catch (e) {
                        return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    }
                })(msg.created_at);
                const timeTitle = (() => { try { return new Date(msg.created_at).toLocaleString(); } catch (e) { return ''; } })();
                
                const userPfp = role && role.pfp_url ? role.pfp_url : DEFAULT_PFP;
                const evaluatedRole = role && role.role_tag ? role.role_tag : 'User';
                const isMsgSenderAdmin = isAdminProfile(role);
                
                let tag = "";
                if (isMsgSenderAdmin || isAdminRoleTag(evaluatedRole)) {
                    tag = `<span class="badge admin-badge">ADMIN</span>`;
                } else if (evaluatedRole && evaluatedRole.toLowerCase() !== 'user') {
                    tag = `<span class="badge custom-badge">[${evaluatedRole.toUpperCase()}]</span>`;
                }

                const senderPresence = nxPresenceDot(role && role.last_seen, 'nx-avatar-dot');

                const isMine = msg.username === user;
                const parsed = splitBubbleContent(msg.content);
                // Messages sent before styles were shared carry no marker; for my own
                // rows fall back to the style saved in this browser.
                const authorStyle = parsed.style !== 'default'
                    ? parsed.style
                    : (isMine && myBubbleStyle !== 'default' ? normalizeBubbleStyle(myBubbleStyle) : 'default');
                const bubbleExtraClass = authorStyle !== 'default' ? ` style-${authorStyle}` : '';
                const isAnnouncement = parsed.text.startsWith('[ANNOUNCEMENT]');
                const bodyHtml = isAnnouncement
                    ? `<strong style="color:#3aa0ff;">📢 ${parsed.text.replace('[ANNOUNCEMENT]', '').trim()}</strong>`
                    : renderMessageBody(parsed.text);

                const div = document.createElement('div');
                div.className = `message-wrapper ${isMine ? 'my-message-wrapper' : 'other-message-wrapper'}`;
                // Raw row for chat-actions.js (edit/recall/delete/reply need the
                // untouched content and the real id, not the rendered HTML).
                if (msg.id != null) div.dataset.msgId = msg.id;
                div.dataset.msgUser = msg.username;
                div.dataset.presenceUser = msg.username;
                // Keep image data out of the DOM attribute, but remember the
                // original string so the caption can be copied or edited later.
                const fullRaw = String(msg.content || '');
                const rawParts = nxSplitAttachment(fullRaw, IMG_MARKER);
                div.dataset.msgRaw = rawParts.isAttachment ? IMG_MARKER : fullRaw;
                if (rawParts.isAttachment) {
                    div.dataset.msgCaption = rawParts.caption || '';
                    if (msg.id != null) nxImageRawById.set(String(msg.id), fullRaw);
                }
                
                div.innerHTML = `
                    <span class="nx-avatar-wrap">
                        <img src="${userPfp}" class="chat-pfp chat-clickable" alt="Avatar" onclick="openUserMenu(event, '${msg.username}')">
                        ${senderPresence}
                    </span>
                    <div class="message-content-node">
                        <div class="message-meta-header">
                            <span class="chat-username-link chat-clickable" onclick="openUserMenu(event, '${msg.username}')">
                                <strong>${msg.username}</strong>
                            </span>
                            <span class="nx-inline-reply" role="button" tabindex="0" title="Reply to this message">[reply]</span>
                            ${tag}
                            <span class="message-timestamp" title="${timeTitle}">${time}</span>
                            <button type="button" class="nx-msg-more" title="Message actions" aria-label="Message actions" onclick="window.nxMessageMenu(event, this)">⋯</button>
                        </div>
                        <div class="message-text-bubble ${isMine ? 'my-bubble-color' : 'other-bubble-color'}${bubbleExtraClass}" style="${isDel ? 'font-style:italic; opacity:0.5;' : ''}">
                            ${bodyHtml}
                        </div>
                         ${(currentUserIsAdmin && !isDel) ? `<button style="background:none; color:red; font-size:10px; padding:0; margin-top:5px; cursor:pointer; width:auto; display:block;" onclick="deleteMsg('${msg.id}')">Delete</button>` : ""}
                    </div>
                `;
                msgContainer.appendChild(div);
            });

            if (opts.keepScroll) {
                // Older rows were added above: keep the same message in view.
                msgContainer.scrollTop = prevScrollTop + Math.max(0, msgContainer.scrollHeight - prevScrollHeight);
            } else if (isAtBottom) {
                msgContainer.scrollTop = msgContainer.scrollHeight;
            } else {
                msgContainer.scrollTop = prevScrollTop;
            }

            const olderCount = allMessages.length - messages.length;
            if (olderCount > 0) {
                const olderBtn = document.createElement('button');
                olderBtn.id = 'load-older-messages';
                olderBtn.type = 'button';
                olderBtn.className = 'nx-load-older';
                olderBtn.textContent = 'Show ' + olderCount + ' older message' + (olderCount === 1 ? '' : 's');
                olderBtn.onclick = function () {
                    chatRenderLimit += CHAT_RENDER_STEP;
                    lastFetchedMessagesHash = null;
                    fetchMessages({ keepScroll: true });
                };
                msgContainer.insertBefore(olderBtn, msgContainer.firstChild);
            }
        } catch (e) { console.error(e); }
    }

    window.refreshChatMessages = fetchMessages;

    // Small bridge for chat-actions.js (message menu, mentions, admin tools).
    // `lastFetchedMessagesHash` must be cleared after an edit/delete, otherwise
    // the id-only hash still matches and the chat would not repaint.
    window.nxChatCtx = {
        get user() { return user; },
        get isAdmin() { return currentUserIsAdmin; },
        get input() { return document.getElementById('message-input'); },
        get form() { return document.getElementById('chat-form'); },
        // A new-message alert only needs the rows after the last one we have.
        forceRefresh: () => { lastFetchedMessagesHash = null; return fetchMessages(); },
        // Edits, recalls and deletes change rows we already hold, so reload the
        // newest window from scratch.
        reloadAll: () => {
            chatMessageCache = [];
            chatMessageCacheReady = false;
            chatRenderLimit = CHAT_RENDER_LIMIT;
            lastFetchedMessagesHash = null;
            return fetchMessages();
        },
        forceRefreshPm: () => {
            if (typeof fetchMyPrivateConversations !== 'function') return;
            // A push can land while a new PM is opening, when the list is paused
            // for 500ms. Retry once that pause ends instead of dropping it.
            if (suppressPmRefresh) {
                return new Promise((resolve) => setTimeout(() => resolve(fetchMyPrivateConversations()), 600));
            }
            return fetchMyPrivateConversations();
        }
    };

    const msgInput = document.getElementById('message-input');
    const charCounter = document.getElementById('char-counter');
    if (msgInput && charCounter) {
        msgInput.oninput = (e) => {
            const limit = currentUserIsAdmin ? 10000 : 1200;
            if (currentUserIsAdmin) msgInput.setAttribute('maxlength', '10000');
            const len = e.target.value.length;
            charCounter.textContent = `${len} / ${limit}`;
            if (len >= limit * 0.95) charCounter.style.color = "#ff4444";
            else if (len >= limit * 0.8) charCounter.style.color = "var(--accent)";
            else charCounter.style.color = "var(--text-muted)";
        };
    }

    async function sendPlainMessage(content, styleName) {
        const res = await fetch(`${TURSO_API_BASE}/messages`, {
            method: 'POST',
            headers: TURSO_HEADERS,
            body: JSON.stringify({ username: user, content: encodeBubbleStyle(content, styleName) })
        });
        if (!res.ok) return false;

        const cleanContent = stripReplyMarker(stripBubbleMarkers(content));
        const attachment = nxSplitAttachment(cleanContent, IMG_MARKER);
        const preview = (attachment.isAttachment
            ? '📷 ' + (stripReplyMarker(attachment.caption) || 'Image')
            : cleanContent).slice(0, 120);
        window.nxNotifyNewMessage({
            title: user,
            body: preview || 'New message in general chat',
            tag: 'general-' + Date.now(),
            category: 'general'
        });
        return true;
    }

    const chatForm = document.getElementById('chat-form');
    if (chatForm) {
        chatForm.onsubmit = async (e) => {
            e.preventDefault();
            const input = document.getElementById('message-input');

            if (!currentUserIsAdmin) {
                const gate = nxSpamGate();
                if (!gate.ok) {
                    return alert("Slow down — wait " + gate.left + " more second" + (gate.left === 1 ? "" : "s") + ". The delay grows each time you spam.");
                }
            }

            const val = input.value.trim();
            const visibleVal = stripReplyMarker(val);
            const hasImage = !!pendingImageDataUrl;

            if (!val && !hasImage) return;
            const charLimit = currentUserIsAdmin ? 10000 : 1200;
            // The invisible reply marker does not count toward the typed limit.
            if (visibleVal.length > charLimit) return alert(`Your message is too long (${visibleVal.length}/${charLimit} characters). Please shorten it.`);

            input.disabled = true;

            try {
                // Check the whole value, including the quoted excerpt, so a
                // bad word cannot ride along inside reply metadata.
                if (val && typeof filterBadWords === 'function') {
                    const cleanText = filterBadWords(val);
                    if (cleanText !== val) {
                        alert("Message blocked by filter! Please remove inappropriate language before sending.");
                        input.disabled = false;
                        input.focus();
                        return;
                    }
                }

                let sentOk = true;
                if (hasImage) {
                    const imgPayload = IMG_MARKER + pendingImageDataUrl + (val ? "\n" + val : "");
                    pendingImageDataUrl = null;
                    document.getElementById('attach-image-input').value = '';
                    document.getElementById('image-preview-bar')?.classList.add('hidden');
                    input.value = "";
                    if (charCounter) charCounter.textContent = currentUserIsAdmin ? "0 / 10000" : "0 / 1200";
                    sentOk = await sendPlainMessage(imgPayload);
                } else if (val) {
                    input.value = "";
                    if (charCounter) charCounter.textContent = currentUserIsAdmin ? "0 / 10000" : "0 / 1200";
                    sentOk = await sendPlainMessage(val);
                }

                if (sentOk && window.nxActions && typeof window.nxActions.cancelReply === 'function') {
                    window.nxActions.cancelReply();
                }

                if (!currentUserIsAdmin) nxSpamRegisterSend();
                lastFetchedMessagesHash = null; // Reset hash to force refresh after sending
                fetchMessages().then(() => { msgContainer.scrollTop = msgContainer.scrollHeight; });
            } catch (err) {
                console.error("Message send failed:", err);
                alert("Database connection failed.");
            } finally {
                input.disabled = false;
                input.focus();
            }
        };
    }

    window.adminExecute = async (action) => {
        let target = document.getElementById(action === 'warn' ? 'warn-search' : 'ban-search').value.trim();
        const reason = document.getElementById(action === 'warn' ? 'warn-reason' : 'ban-reason').value.trim();
        const cat = document.getElementById('ban-category')?.value || 'Both';

        if (!target) return alert("Enter a username.");
        if (target.startsWith('@')) target = target.substring(1);

        let data = { last_action_reason: reason, last_action_type: action, last_action_category: cat };
        if (action === 'ban') { data.is_banned = true; }
        else if (action === 'unban') { data.is_banned = false; data.warned = false; data.temp_ban_until = null; }
        else if (action === 'warn') data.warned = true;

        try {
            const res = await patchUserRoleByUsername(target, data);
            if (!res.ok) throw new Error(await res.text());
            alert("Action completed successfully!");
            fetchAllUsers();
        } catch (err) {
            console.error("Database update failed:", err);
            alert("Failed to update user. Check console for details.");
        }
    };

    window.executeTempBan = async () => {
        let target = document.getElementById('temp-ban-search').value.trim();
        if (target.startsWith('@')) target = target.substring(1);
        if (!target) return alert("Enter a username.");
        
        const durationInput = document.getElementById('temp-ban-duration').value;
        const duration = parseInt(durationInput);
        if (isNaN(duration) || duration <= 0) return alert("Please enter a valid number of minutes for the ban duration!");
        
        const reason = document.getElementById('temp-ban-reason').value.trim();
        const expiry = new Date(); 
        expiry.setMinutes(expiry.getMinutes() + duration);

        try {
            const res = await patchUserRoleByUsername(target, {
                last_action_type: 'temp_ban',
                last_action_reason: reason,
                last_action_category: 'Temp Ban',
                temp_ban_until: expiry.toISOString(),
                is_banned: false
            });
            if (!res.ok) throw new Error(await res.text());
            alert("Temporary ban applied successfully!");
            fetchAllUsers();
        } catch (err) {
            console.error("Temp ban failed:", err);
            alert("Failed to apply temp ban. Check console for details.");
        }
    };

    // Admin "Delete" button under a message. Delegates to chat-actions.js so the
    // request carries the message id (the old version sent no id at all).
    window.deleteMsg = async (id) => {
        if (window.nxDeleteMessage) return window.nxDeleteMessage(id, { isAdminAction: true });
        await fetch(`${TURSO_API_BASE}/messages?id=${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: TURSO_HEADERS,
            body: JSON.stringify({ id: id })
        });
        chatMessageCache = [];
        chatMessageCacheReady = false;
        lastFetchedMessagesHash = null;
        fetchMessages();
    };

    const dirSearch = document.getElementById('directory-search');
    if (dirSearch) dirSearch.oninput = (e) => renderUserDirectory(e.target.value);


    // Ask about notifications after login (once)
    setTimeout(() => promptEnableNotifications(), 800);

    chatPollingInterval = setInterval(fetchMessages, 3000);
    fetchMessages().then(() => { msgContainer.scrollTop = msgContainer.scrollHeight; });
    // Background PM poll for notifications even when not on # PMs
    if (pmPollingInterval) clearInterval(pmPollingInterval);
    pmPollingInterval = setInterval(fetchMyPrivateConversations, 5000);
    fetchMyPrivateConversations();

    // Upcoming patch features (mentions, filter, veil, ban menu, media, support hooks)
    try { if (typeof window.nxInitUpcomingFeatures === 'function') window.nxInitUpcomingFeatures(); } catch (e) { console.warn(e); }

    // Chat extras (drafts, paste/drop attach, shortcuts, sound, transcript)
    try { if (typeof window.nxInitChatExtras === 'function') window.nxInitChatExtras(); } catch (e) { console.warn(e); }
};

// --- Upcoming chat features (kept in chat.js — no extra files) ---
window.nxInitUpcomingFeatures = function () {
    if (window.__nxUpcomingInit) return;
    window.__nxUpcomingInit = true;

    // Ban from chat in user context menu
    const menu = document.getElementById('chat-user-menu');
    if (menu && !document.getElementById('menu-btn-ban')) {
        const banBtn = document.createElement('button');
        banBtn.id = 'menu-btn-ban';
        banBtn.type = 'button';
        banBtn.className = 'menu-action-btn';
        banBtn.style.cssText = 'color:#ff6666;display:none;width:100%;text-align:left;padding:10px 14px;background:transparent;border:none;cursor:pointer;';
        banBtn.textContent = 'Ban from chat';
        menu.appendChild(banBtn);
        const _open = window.openUserMenu;
        window.openUserMenu = function (event, targetUsername) {
            const r = _open ? _open.apply(this, arguments) : undefined;
            banBtn.style.display = currentUserIsAdmin ? 'block' : 'none';
            return r;
        };
        banBtn.addEventListener('click', async () => {
            menu.classList.add('hidden');
            const target = (selectedChatUser && selectedChatUser.username) || '';
            if (!target || !currentUserIsAdmin) return;
            if (!confirm('Ban ' + target + ' from chat?')) return;
            const reason = prompt('Ban reason:', 'Banned from chat by admin') || 'Banned from chat';
            try {
                const banSearch = document.getElementById('ban-search');
                const banReason = document.getElementById('ban-reason');
                if (banSearch) banSearch.value = target;
                if (banReason) banReason.value = reason;
                if (typeof window.adminExecute === 'function') await window.adminExecute('ban');
            } catch (err) { alert('Ban failed: ' + (err.message || err)); }
        });
    }

    // Message filter bar
    const header = document.getElementById('chat-view-header');
    if (header && !document.getElementById('chat-filter-input')) {
        const bar = document.createElement('div');
        bar.className = 'chat-filter-bar';
        bar.innerHTML = '<input type="search" id="chat-filter-input" placeholder="Filter messages…" autocomplete="off"><button type="button" id="chat-filter-clear" title="Clear">✕</button>';
        header.appendChild(bar);
        const applyFilter = () => {
            const q = (document.getElementById('chat-filter-input').value || '').toLowerCase().trim();
            document.querySelectorAll('#chat-messages .message-wrapper').forEach(el => {
                if (!q) { el.style.opacity = ''; return; }
                el.style.opacity = (el.textContent || '').toLowerCase().includes(q) ? '1' : '0.25';
            });
        };
        document.getElementById('chat-filter-input').addEventListener('input', applyFilter);
        document.getElementById('chat-filter-clear').addEventListener('click', () => {
            document.getElementById('chat-filter-input').value = '';
            applyFilter();
        });
    }

    // @ mention autocomplete lives in chat-actions.js so there is only ever
    // one mention menu open at a time.

    // One-tap @all in the composer: notify everyone who has chat open.
    const mentionAllBtn = document.getElementById('mention-all-btn');
    if (mentionAllBtn && !mentionAllBtn.dataset.bound) {
        mentionAllBtn.dataset.bound = '1';
        mentionAllBtn.addEventListener('click', () => {
            const inputEl = document.getElementById('message-input');
            if (!inputEl) return;
            const start = inputEl.selectionStart == null ? inputEl.value.length : inputEl.selectionStart;
            const end = inputEl.selectionEnd == null ? start : inputEl.selectionEnd;
            const before = inputEl.value.slice(0, start);
            const after = inputEl.value.slice(end);
            const token = (before && !/\s$/.test(before) ? ' ' : '') + '@all ';
            inputEl.value = before + token + after;
            const caret = start + token.length;
            inputEl.focus();
            inputEl.setSelectionRange(caret, caret);
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }

    // Veil mode in settings
    const settings = document.getElementById('settings-view');
    if (settings && !document.getElementById('toggle-veil')) {
        const card = document.createElement('div');
        card.className = 'settings-card';
        card.innerHTML = '<h3>Veil mode</h3><p class="settings-desc">Blurs usernames and message text until you hover.</p><label style="display:flex;align-items:center;gap:10px;cursor:pointer;"><input type="checkbox" id="toggle-veil"> Enable veil</label>';
        settings.appendChild(card);
        const t = document.getElementById('toggle-veil');
        t.checked = localStorage.getItem('nullchat_veil') === '1';
        const apply = () => {
            document.body.classList.toggle('nx-veil', t.checked);
            localStorage.setItem('nullchat_veil', t.checked ? '1' : '0');
        };
        t.addEventListener('change', apply);
        apply();
    }

    // Media: accept audio/video on attach inputs
    ['attach-image-input', 'pm-attach-image-input'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.setAttribute('accept', 'image/*,audio/*,video/*');
    });

    // Expand image marker rendering for audio/video data URLs staged with markers
    const AUDIO_MARKER = '[[AUDIO]]';
    const VIDEO_MARKER = '[[VIDEO]]';
    if (typeof window.renderMessageBody === 'function' && !window.renderMessageBody.__nxMedia) {
        const _rb = window.renderMessageBody;
        window.renderMessageBody = function (content) {
            const s = String(content == null ? '' : content);
            const audio = nxSplitAttachment(s, AUDIO_MARKER);
            if (audio.isAttachment) return '<audio controls src="' + audio.src.replace(/"/g, '&quot;') + '" style="max-width:100%"></audio>' + nxRenderCaption(audio.caption);
            const video = nxSplitAttachment(s, VIDEO_MARKER);
            if (video.isAttachment) return '<video controls src="' + video.src.replace(/"/g, '&quot;') + '" style="max-width:100%;max-height:280px;border-radius:8px"></video>' + nxRenderCaption(video.caption);
            return _rb.apply(this, arguments);
        };
        window.renderMessageBody.__nxMedia = true;
    }

    console.log('[nx] upcoming features ready');
};

// --- Chat extras (kept in chat.js — no new files, no layout changes) ---
window.nxInitChatExtras = function () {
    if (window.__nxExtrasInit) return;
    window.__nxExtrasInit = true;

    const DRAFT_GENERAL = 'nullchat_draft_general';
    const DRAFT_PM_PREFIX = 'nullchat_draft_pm:';
    const SOUND_KEY = 'nullchat_notif_sound';
    const MAX_DRAFT = 4000;

    function readDraft(key) {
        try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
    }
    function writeDraft(key, value) {
        try {
            if (value) localStorage.setItem(key, String(value).slice(0, MAX_DRAFT));
            else localStorage.removeItem(key);
        } catch (e) { /* storage full/blocked — drafts are best effort */ }
    }

    /* ------------------------------------------------------------- drafts */
    const chatInput = document.getElementById('message-input');
    if (chatInput) {
        const saved = readDraft(DRAFT_GENERAL);
        if (saved && !chatInput.value) {
            chatInput.value = saved;
            try { chatInput.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        }
        let draftTimer = null;
        const saveGeneral = () => writeDraft(DRAFT_GENERAL, chatInput.value);
        chatInput.addEventListener('input', () => {
            clearTimeout(draftTimer);
            draftTimer = setTimeout(saveGeneral, 250);
        });
        const chatForm = document.getElementById('chat-form');
        if (chatForm) {
            chatForm.addEventListener('submit', () => {
                // The existing handler clears the field before awaiting the
                // send, so an empty box here means the draft was submitted.
                setTimeout(() => { if (!chatInput.value.trim()) writeDraft(DRAFT_GENERAL, ''); }, 0);
            });
        }
        window.addEventListener('pagehide', saveGeneral);
    }

    const pmInput = document.getElementById('pm-message-input');
    const pmForm = document.getElementById('pm-thread-form');
    let pmDraftTimer = null;
    function savePmDraftNow() {
        if (!pmInput || !activePmHandle) return;
        writeDraft(DRAFT_PM_PREFIX + activePmHandle, pmInput.value);
    }
    if (pmInput) {
        pmInput.addEventListener('input', () => {
            clearTimeout(pmDraftTimer);
            pmDraftTimer = setTimeout(savePmDraftNow, 250);
        });
        if (pmForm) {
            pmForm.addEventListener('submit', () => {
                setTimeout(() => { if (!pmInput.value.trim()) savePmDraftNow(); }, 0);
            });
        }
        window.addEventListener('pagehide', savePmDraftNow);
    }

    // Keep one draft per PM conversation: flush the open one before the
    // original opener switches activePmHandle, then restore the target's.
    function wrapPmOpener(name, handleForArgs) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__nxDraftWrap) return;
        const wrapped = function () {
            if (pmInput) savePmDraftNow();
            const result = orig.apply(this, arguments);
            if (pmInput) {
                let handle = '';
                try { handle = handleForArgs.apply(null, arguments) || ''; } catch (e) {}
                pmInput.value = handle ? readDraft(DRAFT_PM_PREFIX + handle) : '';
                try { pmInput.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
            }
            return result;
        };
        wrapped.__nxDraftWrap = true;
        window[name] = wrapped;
    }
    wrapPmOpener('openPmConversation', (handle) => handle);
    wrapPmOpener('openPmWithUser', (username) => usernameToHandle(username));

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { if (chatInput) writeDraft(DRAFT_GENERAL, chatInput.value); savePmDraftNow(); }
    });

    /* ------------------------------------------------ paste / drop images */
    function stageMedia(file, setPending, thumb, bar, fileInput) {
        if (!file || !file.type || file.type.indexOf('image/') !== 0) return false;
        readImageAsDataUrl(file, (dataUrl) => {
            setPending(dataUrl);
            if (thumb) thumb.src = dataUrl;
            if (bar) bar.classList.remove('hidden');
        });
        if (fileInput) fileInput.value = '';
        return true;
    }

    function bindComposerMedia(input, config) {
        if (!input) return;
        input.addEventListener('paste', (e) => {
            const data = e.clipboardData;
            if (!data) return;
            const items = Array.from(data.items || []);
            const imageItem = items.find((i) => i.kind === 'file' && i.type && i.type.indexOf('image/') === 0);
            if (!imageItem) return;
            const hasText = (data.getData('text/plain') || '').trim().length > 0;
            if (hasText) return; // let normal text paste through
            e.preventDefault();
            const file = imageItem.getAsFile();
            if (file) stageMedia(file, config.setPending, config.thumb, config.bar, config.fileInput);
        });
        const form = config.form;
        if (!form) return;
        form.addEventListener('dragover', (e) => {
            if (e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') !== -1) {
                e.preventDefault();
            }
        });
        form.addEventListener('drop', (e) => {
            const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
            const image = files.find((f) => f && f.type && f.type.indexOf('image/') === 0);
            if (!image) return;
            e.preventDefault();
            stageMedia(image, config.setPending, config.thumb, config.bar, config.fileInput);
        });
    }

    bindComposerMedia(chatInput, {
        form: document.getElementById('chat-form'),
        setPending: (dataUrl) => { pendingImageDataUrl = dataUrl; },
        thumb: document.getElementById('image-preview-thumb'),
        bar: document.getElementById('image-preview-bar'),
        fileInput: document.getElementById('attach-image-input')
    });
    bindComposerMedia(pmInput, {
        form: pmForm,
        setPending: (dataUrl) => { pendingPmImageDataUrl = dataUrl; },
        thumb: document.getElementById('pm-image-preview-thumb'),
        bar: document.getElementById('pm-image-preview-bar'),
        fileInput: document.getElementById('pm-attach-image-input')
    });

    /* ---------------------------------------------------------- shortcuts */
    document.addEventListener('keydown', (e) => {
        const target = e.target || {};
        const tag = String(target.tagName || '').toLowerCase();
        const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;

        // Esc inside the message filter clears it instead of leaving the page.
        if (e.key === 'Escape') {
            const bar = document.getElementById('chat-filter-input');
            if (bar && document.activeElement === bar) {
                e.stopPropagation();
                if (bar.value) {
                    bar.value = '';
                    try { bar.dispatchEvent(new Event('input', { bubbles: true })); } catch (err) {}
                } else {
                    bar.blur();
                }
            }
            return;
        }

        if (typing || e.ctrlKey || e.metaKey) return;

        // "/" jumps to the message filter, like most chat apps.
        if (e.key === '/' && !e.altKey) {
            const bar = document.getElementById('chat-filter-input');
            const chatView = document.getElementById('chat-view');
            const chatVisible = !!(chatView && chatView.style.display !== 'none');
            if (bar && chatVisible) {
                e.preventDefault();
                bar.focus();
                if (bar.select) bar.select();
            }
            return;
        }

        // Alt+1…6 switch channels without hunting for the sidebar.
        if (e.altKey) {
            const map = { '1': 'general', '2': 'users', '3': 'pms', '4': 'rules', '5': 'support', '6': 'settings' };
            const dest = map[e.key];
            if (dest && typeof window.switchTab === 'function') {
                e.preventDefault();
                try { window.switchTab(dest); } catch (err) {}
            }
        }
    }, true);

    /* ------------------------------------------ sound + unread tab title */
    let audioCtx = null;
    function playNotificationSound() {
        try { if (localStorage.getItem(SOUND_KEY) !== '1') return; } catch (e) { return; }
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            if (!audioCtx) audioCtx = new Ctx();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            const t = audioCtx.currentTime;
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, t);
            osc.frequency.setValueAtTime(1180, t + 0.09);
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(t);
            osc.stop(t + 0.24);
        } catch (e) { /* audio unavailable — not critical */ }
    }

    let unreadTitleCount = 0;
    function bumpUnreadTitle() {
        // Skip while the tab is cloaked: the disguise title must stay intact.
        if (document.title.indexOf('Grades') === -1) return;
        unreadTitleCount += 1;
        document.title = '(' + unreadTitleCount + ') ' + document.title.replace(/^\(\d+\)\s*/, '');
    }
    function clearUnreadTitle() {
        if (!unreadTitleCount) return;
        unreadTitleCount = 0;
        document.title = document.title.replace(/^\(\d+\)\s*/, '');
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) clearUnreadTitle(); });
    window.addEventListener('focus', clearUnreadTitle);

    // Only chime/count for notifications that were actually shown while the
    // tab is in the background (the service worker already filters by prefs).
    const baseNotify = window.showChatNotification;
    if (typeof baseNotify === 'function' && !baseNotify.__nxExtras) {
        const wrappedNotify = async function (title, body, tag, options) {
            const shown = await baseNotify.apply(this, arguments);
            const opts = options || {};
            if (shown && document.hidden && !opts.force) {
                playNotificationSound();
                bumpUnreadTitle();
            }
            return shown;
        };
        wrappedNotify.__nxExtras = true;
        window.showChatNotification = wrappedNotify;
    }

    /* ------------------------------------------------ transcript download */
    async function downloadTranscript(btn) {
        if (!btn || btn.disabled) return;
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Preparing…';
        try {
            const res = await fetch(`${TURSO_API_BASE}/messages?limit=200`, { headers: TURSO_HEADERS });
            const data = await res.json();
            const list = Array.isArray(data) ? data : ((data && data.messages) || []);
            const lines = list.map((m) => {
                const when = m.created_at ? new Date(m.created_at).toLocaleString() : '';
                let text = stripReplyMarker(stripBubbleMarkers(String(m.content == null ? '' : m.content)));
                text = text.replace(/^\[\[IMG\]\].*/, '[image]')
                    .replace(/^\[\[AUDIO\]\].*/, '[audio]')
                    .replace(/^\[\[VIDEO\]\].*/, '[video]')
                    .replace(/\[ANNOUNCEMENT\]\s*/i, '');
                return `[${when}] ${m.username || 'unknown'}: ${text}`;
            });
            const header = `Chat transcript — ${list.length} messages — ${new Date().toLocaleString()}\n`;
            const blob = new Blob([header + lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'chat-transcript-' + new Date().toISOString().slice(0, 10) + '.txt';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 5000);
        } catch (e) {
            alert('Could not download the transcript: ' + (e.message || e));
        } finally {
            btn.disabled = false;
            btn.textContent = label;
        }
    }

    /* ------------------------------------------------- settings card */
    const settings = document.getElementById('settings-view');
    if (settings && !document.getElementById('chat-tools-card')) {
        const card = document.createElement('div');
        card.className = 'settings-card';
        card.id = 'chat-tools-card';
        card.innerHTML = `
            <h3><img class="settings-icon-img" src="https://fonts.gstatic.com/s/e/notoemoji/latest/1f6e0/emoji.svg" alt=""> Chat Tools</h3>
            <p class="settings-desc">Drafts save automatically for general chat and each private conversation. Paste or drop an image into the message box to attach it.</p>
            <div class="settings-toggle-row">
                <label class="switch">
                    <input type="checkbox" id="toggle-notif-sound">
                    <span class="slider"></span>
                </label>
                <span>Notification sound (background tab)</span>
            </div>
            <div class="settings-toggle-row" style="margin-top:14px;">
                <button type="button" class="settings-btn-secondary" id="export-transcript-btn">Download chat transcript</button>
            </div>
            <p class="settings-hint" style="margin-top:14px;">Shortcuts: <strong>/</strong> search messages · <strong>Esc</strong> clear search · <strong>Alt+1…6</strong> switch channels</p>
        `;
        settings.appendChild(card);

        const soundToggle = document.getElementById('toggle-notif-sound');
        try { soundToggle.checked = localStorage.getItem(SOUND_KEY) === '1'; } catch (e) {}
        soundToggle.addEventListener('change', () => {
            try { localStorage.setItem(SOUND_KEY, soundToggle.checked ? '1' : '0'); } catch (e) {}
        });

        const exportBtn = document.getElementById('export-transcript-btn');
        if (exportBtn) exportBtn.addEventListener('click', () => downloadTranscript(exportBtn));
    }

    /* First visit to the chat: open Settings and explain what can be changed.
       The browser remembers it per account, so it appears once and not again. */
    try {
        var chatTourUser = '';
        try { chatTourUser = localStorage.getItem('chatUser') || ''; } catch (e) { /* ignore */ }
        var chatTourKey = 'nxChatTourSeen:' + String(chatTourUser).trim().toLowerCase();
        if (!localStorage.getItem(chatTourKey)) {
            setTimeout(function () {
                if (typeof window.switchTab === 'function') window.switchTab('settings');
                var grid = document.querySelector('#settings-view .settings-grid');
                if (grid) grid.classList.add('nx-chat-tour-highlight');
                var tour = document.createElement('div');
                tour.className = 'nx-chat-tour';
                tour.setAttribute('role', 'dialog');
                tour.setAttribute('aria-modal', 'true');
                tour.setAttribute('aria-label', 'Chat setup');
                tour.innerHTML = [
                    '<div class="nx-chat-tour-card">',
                    '  <div class="nx-chat-tour-step">First time here</div>',
                    '  <h2>Make the chat yours</h2>',
                    '  <p>This is your chat settings page. Pick a theme, turn on notifications and choose what you want to hear about. You can come back any time from <b># settings</b>.</p>',
                    '  <div class="nx-chat-tour-row">',
                    '    <button type="button" class="nx-chat-tour-back">Back to chat</button>',
                    '    <span class="nx-chat-tour-gap"></span>',
                    '    <button type="button" class="nx-chat-tour-go">Start customizing</button>',
                    '  </div>',
                    '</div>'
                ].join('');
                document.body.appendChild(tour);
                // Seeing the guide counts as seen, even if the page is refreshed now.
                try { localStorage.setItem(chatTourKey, '1'); } catch (e) { /* ignore */ }

                function closeTour(back) {
                    try { localStorage.setItem(chatTourKey, '1'); } catch (e) { /* ignore */ }
                    if (grid) grid.classList.remove('nx-chat-tour-highlight');
                    tour.remove();
                    if (back && typeof window.switchTab === 'function') window.switchTab('general');
                }
                tour.querySelector('.nx-chat-tour-go').onclick = function () { closeTour(false); };
                tour.querySelector('.nx-chat-tour-back').onclick = function () { closeTour(true); };
                tour.addEventListener('keydown', function (e) {
                    if (e.key === 'Escape') closeTour(true);
                });
                try { tour.querySelector('.nx-chat-tour-go').focus(); } catch (e) { /* ignore */ }
            }, 1200);
        }
    } catch (e) { /* ignore */ }

    console.log('[nx] chat extras ready');
};

if (document.getElementById('chat-messages')) {
    window.initializeChatEngine();
}
