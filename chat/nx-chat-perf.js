/*
 * Null_X chat speed-ups (loaded before chat.js)
 *
 * 1. The chat loads its newest messages once, then asks only for rows newer
 *    than the last one it has. A poll stays small no matter how long the
 *    history gets.
 * 2. The first load is large because picture messages are stored inline as
 *    base64. Each picture is turned into a local blob link once, so later
 *    polls reuse the already-decoded image instead of hundreds of KB of text
 *    being parsed and redrawn every few seconds.
 * 3. Nothing is downloaded while the tab is in the background; the last answer
 *    is reused, so a chat left open in another tab stops using the network.
 * 4. The chat no longer downloads the whole list every 3 seconds. It refreshes
 *    when a new-message alert arrives (instantly), when the tab is focused,
 *    and on a slow backup check. Once alerts are actually set up, the backup
 *    is every 5 minutes; otherwise it is every 30 seconds. Old messages stay
 *    on screen.
 * 5. The role list barely changes, so it is reused for 20 seconds, and a slow
 *    request never piles up behind the next poll.
 */
(function () {
  'use strict';
  if (window.__nxChatPerf) return;
  window.__nxChatPerf = true;

  var API = 'https://apithingy.jlsniperelite4.workers.dev';
  var nativeFetch = window.fetch;
  if (typeof nativeFetch !== 'function') return;

  /* ------------------------------------------------ poll timing (data saver) */
  var NO_ALERT_CHECK = 30000;
  var ALERT_CHECK = 300000;
  var timers = Object.create(null);
  var timerSeq = 0;
  var alertsReady = false; // only true when a real push subscription exists
  var nativeSetInterval = window.setInterval;
  var nativeClearInterval = window.clearInterval;

  function pollDelay() {
    return alertsReady ? ALERT_CHECK : NO_ALERT_CHECK;
  }

  if (typeof nativeSetInterval === 'function' && !nativeSetInterval.__nxChatFast) {
    var fastSetInterval = function (fn, wait) {
      if (wait === 3000) {
        var id = -(++timerSeq);
        var tick = function () {
          if (!timers[id]) return;
          try { fn(); } catch (e) {}
          timers[id] = setTimeout(tick, pollDelay());
        };
        timers[id] = setTimeout(tick, pollDelay());
        return id;
      }
      if (wait === 5000) wait = 15000;
      return nativeSetInterval.call(window, fn, wait);
    };
    fastSetInterval.__nxChatFast = true;
    window.setInterval = fastSetInterval;
    if (typeof nativeClearInterval === 'function') {
      window.clearInterval = function (id) {
        if (timers[id]) { clearTimeout(timers[id]); delete timers[id]; return; }
        return nativeClearInterval.call(window, id);
      };
    }
  }

  var lastGood = Object.create(null);
  var inFlight = Object.create(null);
  var imageUrls = Object.create(null);
  var ROLES_TTL = 20000;
  var messagePoll = { last: 0, delay: 1000 };
  var dataGeneration = 0;
  var pendingRefresh = { general: false, pm: false };

  function forgetMessageCache(scope) {
    var isPm = scope === 'pm';
    for (var key in lastGood) {
      if (isPm
        ? key.indexOf('/private-messages') !== -1
        : (key.indexOf('/messages') !== -1 && key.indexOf('/private-messages') === -1)) {
        delete lastGood[key];
      }
    }
    for (var key in inFlight) {
      if (isPm
        ? key.indexOf('/private-messages') !== -1
        : (key.indexOf('/messages') !== -1 && key.indexOf('/private-messages') === -1)) {
        delete inFlight[key];
      }
    }
    dataGeneration += 1;
    if (!isPm) {
      messagePoll.last = 0;
      messagePoll.delay = 0;
    }
  }

  function reply(text) {
    return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  function cloneResponse(res) {
    try { return res.clone(); } catch (e) { return res; }
  }

  function blobFor(base64, mime) {
    try {
      var binary = atob(base64);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    } catch (e) { return null; }
  }

  var MEDIA = ['[[IMG]]', '[[AUDIO]]', '[[VIDEO]]'];
  function shrinkImages(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { return text; }
    var rows = Array.isArray(data) ? data : (data && Array.isArray(data.messages) ? data.messages : null);
    if (!rows) return text;
    var changed = false;
    for (var i = 0; i < rows.length; i++) {
      var msg = rows[i];
      if (!msg || !msg.id || typeof msg.content !== 'string') continue;
      var marker = null;
      for (var m = 0; m < MEDIA.length; m++) {
        if (msg.content.indexOf(MEDIA[m] + 'data:') === 0) { marker = MEDIA[m]; break; }
      }
      if (!marker) continue;
      // Keep a caption that follows the first line when swapping the inline
      // data URL for a local blob URL.
      var rest = msg.content.slice(marker.length);
      var breakAt = rest.indexOf('\n');
      var rawUrl = breakAt === -1 ? rest : rest.slice(0, breakAt);
      var caption = breakAt === -1 ? '' : rest.slice(breakAt);
      var url = imageUrls[msg.id];
      if (!url) {
        var comma = rawUrl.indexOf(',');
        if (comma < 0) continue;
        var mime = (rawUrl.slice(0, comma).match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
        url = blobFor(rawUrl.slice(comma + 1), mime);
        if (!url) continue;
        imageUrls[msg.id] = url;
      }
      msg.content = marker + url + caption;
      changed = true;
    }
    return changed ? JSON.stringify(data) : text;
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    // Sending, editing or deleting a message must not wait behind the cached
    // copy of the chat. Drop it now so the refresh right after the change sees
    // the new message instead of the old one.
    if ((method === 'POST' || method === 'PATCH' || method === 'DELETE') && url.indexOf(API) !== -1) {
      var isPmPost = url.indexOf('/private-messages') !== -1;
      var isMsgPost = !isPmPost && url.indexOf('/messages') !== -1;
      if (isPmPost) forgetMessageCache('pm');
      else if (isMsgPost) forgetMessageCache('general');
    }

    if (method !== 'GET' || url.indexOf(API) === -1) return nativeFetch.apply(window, arguments);

    var isMessages = url.indexOf('/messages') !== -1 && url.indexOf('/private-messages') === -1;
    var isPm = url.indexOf('/private-messages') !== -1;
    var isRoles = url.indexOf('/user-roles') !== -1;
    if (!isMessages && !isPm && !isRoles) return nativeFetch.apply(window, arguments);

    var known = lastGood[url];
    if (document.hidden && known) return Promise.resolve(reply(known.text));
    if (isRoles && known && (Date.now() - known.at) < ROLES_TTL) return Promise.resolve(reply(known.text));
    if (inFlight[url]) return inFlight[url].then(cloneResponse);
    if (isMessages && known && (Date.now() - messagePoll.last) < messagePoll.delay) {
      return Promise.resolve(reply(known.text));
    }

    var requestGeneration = dataGeneration;
    var request = nativeFetch.call(window, input, init).then(function (res) {
      if (!res || !res.ok) return res;
      return res.text().then(function (body) {
        var out = body;
        if (isMessages || isPm) {
          if (known && known.tail === body.slice(-120)) {
            out = known.text;                 // nothing new arrived
          } else {
            out = shrinkImages(body);
          }
        }
        if ((isMessages || isPm) && requestGeneration !== dataGeneration) {
          // A send finished while this older answer was on its way; do not cache
          // an answer that may not contain the new message.
          return reply(out);
        }
        // The first full load is large and is never reused once the chat
        // switches to `since` polls. Do not keep it in memory.
        if (!(isMessages && url.indexOf('limit=') !== -1)) {
          lastGood[url] = { text: out, at: Date.now(), tail: body.slice(-120) };
        }
        if (isMessages) {
          // Only the newest "since" answer is useful. Drop older ones so a long
          // session does not keep every poll in memory.
          if (url.indexOf('since=') !== -1) {
            for (var oldUrl in lastGood) {
              if (oldUrl !== url && oldUrl.indexOf('/messages?since=') !== -1) delete lastGood[oldUrl];
            }
          }
          messagePoll.last = Date.now();
          messagePoll.delay = 1000; // a slow backup check sets the pace
        }
        return reply(out);
      });
    });
    inFlight[url] = request;
    var clear = function () { if (inFlight[url] === request) delete inFlight[url]; };
    request.then(clear, clear);
    return request.then(cloneResponse);
  };

  /* ------------------------------------- instant refresh on a message alert */
  function refreshNow(category) {
    // A hidden tab does not need the whole list right now. Remember which list
    // changed and load it once when the chat is looked at again.
    if (document.hidden) {
      if (category === 'pm') pendingRefresh.pm = true;
      else pendingRefresh.general = true;
      return;
    }
    // A push means the list changed. Drop cached and in-flight copies and force
    // the next read to hit the network, otherwise the refresh can join an old
    // download and the new message waits for the slow backup poll.
    forgetMessageCache(category === 'pm' ? 'pm' : 'general');
    var ctx = window.nxChatCtx;
    if (category === 'pm') {
      if (ctx && typeof ctx.forceRefreshPm === 'function') {
        try { ctx.forceRefreshPm(); } catch (e) {}
      }
      return;
    }
    if (ctx && typeof ctx.forceRefresh === 'function') {
      try { ctx.forceRefresh(); } catch (e) {}
      return;
    }
    var run = window.refreshChatMessages;
    if (typeof run !== 'function') return;
    try { run(); } catch (e) {}
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (event) {
      var msg = event.data || {};
      if (msg.type === 'nx-new-message') refreshNow(msg.category);
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    var needPm = pendingRefresh.pm;
    var needGeneral = pendingRefresh.general;
    pendingRefresh.pm = false;
    pendingRefresh.general = false;
    if (needPm) refreshNow('pm');
    // Only hit the network when a push actually arrived while hidden. A plain
    // tab switch must not throw away the cached list and re-download history.
    if (needGeneral) refreshNow();
    else if (!alertsReady && (Date.now() - messagePoll.last) > 5000) {
      // No push subscription means no instant alert. Without a recent read, ask
      // for a normal one when the tab comes back; the cache layer serves it
      // cheaply and never re-downloads the whole history. Recent reads are
      // skipped so quick tab flips do not keep pulling the same big list.
      var run = window.refreshChatMessages;
      if (typeof run === 'function') { try { run(); } catch (e) {} }
    }
  });

  /* ------------------------------------------- turn on alerts (data saver) */
  var VAPID_PUBLIC_KEY = 'BIwwvnF9JUMYs-q5qeCj8CHrXqtwBOjcC0WtvWtDMu_XniMQOlFIq-09hZmdnYCvQS7fnjC0dhC-em9UNrd3WWw';

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  function enableAlerts() {
    return Notification.requestPermission().then(function (result) {
      if (result !== 'granted') throw new Error('not granted');
      return navigator.serviceWorker.register('/UBG/chat/sw.js?v=20261208instant3', { scope: '/UBG/chat/' });
    }).then(function (reg) {
      return navigator.serviceWorker.ready.then(function () { return reg; });
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub) return sub;
        return reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      });
    }).then(function (sub) {
      return fetch(API + '/push-subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: localStorage.getItem('chatUser') || '',
          subscription: sub.toJSON(),
          created_at: new Date().toISOString()
        })
      }).then(function (res) {
        if (!res.ok) throw new Error('subscription not saved');
        alertsReady = true;
      });
    });
  }

  function checkExistingAlerts() {
    if (alertsReady) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (typeof navigator.serviceWorker.getRegistration !== 'function') return;
    try {
      navigator.serviceWorker.getRegistration('/UBG/chat/').then(function (reg) {
        if (!reg || !reg.pushManager) return;
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) alertsReady = true;
        });
      }).catch(function () {});
    } catch (e) {}
  }
  checkExistingAlerts();

  function addAlertBanner() {
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
      if (localStorage.getItem('nx-alert-banner') === 'off') return;
      if (document.getElementById('nx-alert-banner')) return;

      var bar = document.createElement('div');
      bar.id = 'nx-alert-banner';
      bar.innerHTML = '<span>Want new messages instantly and less data use?</span>' +
        '<button type="button" id="nx-alert-on">Turn on alerts</button>' +
        '<button type="button" id="nx-alert-off" aria-label="Not now">×</button>';
      bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:84px;max-width:460px;margin:0 auto;z-index:9999;' +
        'display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;' +
        'background:#141a24;color:#e8eef7;border:1px solid #2d3b4d;box-shadow:0 8px 30px rgba(0,0,0,.45);' +
        'font:13px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;';
      var text = bar.querySelector('span');
      if (text) text.style.cssText = 'flex:1;min-width:120px;';
      var on = bar.querySelector('#nx-alert-on');
      var off = bar.querySelector('#nx-alert-off');
      on.style.cssText = 'border:0;border-radius:8px;padding:8px 10px;background:#5eead4;color:#06201b;font-weight:700;cursor:pointer;white-space:nowrap;';
      off.style.cssText = 'border:0;background:transparent;color:#9fb0c4;font-size:20px;line-height:1;cursor:pointer;padding:2px 4px;';

      off.onclick = function () {
        localStorage.setItem('nx-alert-banner', 'off');
        bar.remove();
      };
      on.onclick = function () {
        on.disabled = true;
        on.textContent = 'Turning on…';
        enableAlerts().then(function () {
          localStorage.setItem('nx-alert-banner', 'off');
          bar.remove();
          refreshNow();
        }).catch(function () {
          on.disabled = false;
          on.textContent = 'Turn on alerts';
        });
      };

      (document.body || document.documentElement).appendChild(bar);
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addAlertBanner);
  else addAlertBanner();
})();

/* Chat bubbles: keep the lines people type, but not the spaces used to indent
   the chat's own HTML. Without this, a short message starts with a blank line
   and a row of spaces, which looks like a big empty space beside it. */
(function () {
  try {
    var style = document.createElement('style');
    style.id = 'nx-chat-bubble-css';
    style.textContent = '.message-text-bubble{white-space:pre-line!important;}';
    (document.head || document.documentElement).appendChild(style);

    function trimBubble(bubble) {
      if (!bubble) return;
      var first = bubble.firstChild;
      while (first && first.nodeType === 3 && !first.nodeValue.trim()) {
        bubble.removeChild(first);
        first = bubble.firstChild;
      }
      if (first && first.nodeType === 3) first.nodeValue = first.nodeValue.replace(/^\s+/, '');
      var last = bubble.lastChild;
      while (last && last.nodeType === 3 && !last.nodeValue.trim()) {
        bubble.removeChild(last);
        last = bubble.lastChild;
      }
      if (last && last.nodeType === 3) last.nodeValue = last.nodeValue.replace(/\s+$/, '');
    }

    function tidy(root) {
      if (!root || root.nodeType !== 1) return;
      if (root.classList && root.classList.contains('message-text-bubble')) trimBubble(root);
      var found = root.querySelectorAll ? root.querySelectorAll('.message-text-bubble') : [];
      for (var i = 0; i < found.length; i++) trimBubble(found[i]);
    }

    function watch(root) {
      if (!root) return;
      tidy(root);
      try {
        new MutationObserver(function (mutations) {
          for (var i = 0; i < mutations.length; i++) {
            var target = mutations[i].target;
            var host = target && target.closest ? target.closest('.message-text-bubble') : null;
            if (host) trimBubble(host);
            for (var j = 0; j < mutations[i].addedNodes.length; j++) tidy(mutations[i].addedNodes[j]);
          }
        }).observe(root, { childList: true, subtree: true });
      } catch (e) {}
    }

    function start() {
      watch(document.getElementById('chat-messages'));
      watch(document.getElementById('pm-thread-messages'));
      watch(document.getElementById('pm-convo-list'));
      tidy(document.body);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  } catch (e) {}
})();

/* Chat links: plain web addresses in messages become clickable. Kept in its own
   small file so the list of endings can be updated without touching the
   speed-ups above. */
(function () {
  try {
    if (document.querySelector('script[data-nx-chat-links]')) return;
    var script = document.createElement('script');
    script.src = '/UBG/chat/nx-chat-links.js?v=1';
    script.setAttribute('data-nx-chat-links', '1');
    (document.head || document.documentElement).appendChild(script);
  } catch (e) {}
})();
