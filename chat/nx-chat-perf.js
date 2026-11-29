/*
 * Null_X chat speed-ups (loaded before chat.js)
 *
 * 1. The chat asks the service for a fixed number of messages, and the service
 *    always answers with the OLDEST ones it has. So once the chat grew past
 *    that number, new messages fell off the end and looked lost. The request
 *    is now sent with a limit high enough to always include everything, so the
 *    number never has to be raised again.
 * 2. The whole list is over 3 MB right now, because picture messages are
 *    stored inline as base64. Each picture is turned into a local blob link
 *    once, so later polls reuse the already-decoded image instead of hundreds
 *    of KB of text being parsed and redrawn every few seconds.
 * 3. Nothing is downloaded while the tab is in the background; the last answer
 *    is reused, so a chat left open in another tab stops using the network.
 * 4. A small sync service reads the chat list and sends this browser only the
 *    messages after the newest one it already has. The old messages stay on
 *    screen, and a quiet poll is usually a few dozen bytes instead of 3 MB.
 *    If the sync service is unavailable, the chat falls back to its old direct
 *    request so it still works.
 * 5. The role list barely changes, so it is reused for 20 seconds, and a slow
 *    request never piles up behind the next poll.
 */
(function () {
  'use strict';
  if (window.__nxChatPerf) return;
  window.__nxChatPerf = true;

  var API = 'https://apithingy.jlsniperelite4.workers.dev';
  var RELAY = 'https://null-chat-sync-sgt1mm-preview.freebuff.site/messages';
  var ALL_MESSAGES = 100000;
  var nativeFetch = window.fetch;
  if (typeof nativeFetch !== 'function') return;

  // Private messages are checked a little more often too.
  var nativeSetInterval = window.setInterval;
  if (typeof nativeSetInterval === 'function' && !nativeSetInterval.__nxChatFast) {
    var fastSetInterval = function (fn, wait) {
      if (wait === 5000) wait = 3000;
      return nativeSetInterval.call(window, fn, wait);
    };
    fastSetInterval.__nxChatFast = true;
    window.setInterval = fastSetInterval;
  }

  var lastGood = Object.create(null);
  var inFlight = Object.create(null);
  var imageUrls = Object.create(null);
  var ROLES_TTL = 20000;
  var messagePoll = { last: 0, delay: 1000 };
  var dataGeneration = 0;
  var syncRows = null;
  var syncId = '';
  var relayCache = null;
  var relayBroken = false;
  var forceFull = false;

  function reply(text) {
    return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } });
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
      var url = imageUrls[msg.id];
      if (!url) {
        var comma = msg.content.indexOf(',');
        if (comma < 0) continue;
        var mime = (msg.content.slice(marker.length, comma).match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
        url = blobFor(msg.content.slice(comma + 1), mime);
        if (!url) continue;
        imageUrls[msg.id] = url;
      }
      msg.content = marker + url;
      changed = true;
    }
    return changed ? JSON.stringify(data) : text;
  }

  function mergeRows(rows, replace) {
    if (replace || !syncRows) {
      syncRows = rows.slice();
    } else {
      var seen = Object.create(null);
      for (var i = 0; i < syncRows.length; i++) {
        if (syncRows[i] && syncRows[i].id) seen[syncRows[i].id] = true;
      }
      for (var j = 0; j < rows.length; j++) {
        var row = rows[j];
        if (!row || !row.id || seen[row.id]) continue;
        seen[row.id] = true;
        syncRows.push(row);
      }
    }
    syncId = syncRows.length ? String(syncRows[syncRows.length - 1].id) : '';
  }

  function relayTarget(wantFull) {
    return RELAY + '?limit=' + ALL_MESSAGES + (wantFull || !syncId ? '&full=1' : '&since=' + encodeURIComponent(syncId));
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
      if (isPmPost || isMsgPost) {
        for (var key in lastGood) {
          if (isPmPost
            ? key.indexOf('/private-messages') !== -1
            : (key.indexOf('/messages') !== -1 && key.indexOf('/private-messages') === -1)) {
            delete lastGood[key];
          }
        }
        dataGeneration += 1;
        if (isMsgPost) {
          messagePoll.last = 0;
          messagePoll.delay = 0;
          if (relayCache) relayCache.at = 0;
          // An edit or delete can change a message that is already on screen,
          // so ask for a fresh full copy. A normal send only needs the new part.
          if (method === 'PATCH' || method === 'DELETE') forceFull = true;
        }
      }
    }

    if (method !== 'GET' || url.indexOf(API) === -1) return nativeFetch.apply(window, arguments);

    // Ask for the full history every time (the service only understands
    // "how many of the oldest", so the number has to cover everything).
    var bigger = url.replace(/(\/messages\?[^#]*\blimit=)\d+/, '$1' + ALL_MESSAGES);
    if (bigger !== url) {
      input = bigger;
      url = bigger;
    }

    var isMessages = url.indexOf('/messages') !== -1 && url.indexOf('/private-messages') === -1;
    var isPm = url.indexOf('/private-messages') !== -1;
    var isRoles = url.indexOf('/user-roles') !== -1;
    if (!isMessages && !isPm && !isRoles) return nativeFetch.apply(window, arguments);

    if (isMessages && !relayBroken) {
      var target = relayTarget(forceFull);
      var knownMerged = relayCache;
      if (document.hidden && knownMerged) return Promise.resolve(reply(knownMerged.text));
      if (inFlight[target] && knownMerged) return Promise.resolve(reply(knownMerged.text));
      if (knownMerged && (Date.now() - messagePoll.last) < messagePoll.delay) {
        return Promise.resolve(reply(knownMerged.text));
      }

      var generation = dataGeneration;
      var relayRequest = nativeFetch.call(window, target, init).then(function (res) {
        if (!res || !res.ok) throw new Error('sync ' + (res ? res.status : 'network'));
        var isFull = res.headers.get('X-Null-Full') === '1';
        return res.text().then(function (body) {
          var data;
          try { data = JSON.parse(body); } catch (e) { throw new Error('sync json'); }
          var rows = Array.isArray(data) ? data : (data && Array.isArray(data.messages) ? data.messages : []);
          var replace = isFull || forceFull || !syncRows;
          mergeRows(rows, replace);
          forceFull = false;

          var raw = JSON.stringify({ success: true, messages: syncRows });
          var out = (!replace && rows.length === 0 && knownMerged) ? knownMerged.text : shrinkImages(raw);
          if (generation !== dataGeneration) {
            // A send finished while this older answer was on its way; do not
            // cache an answer that may not contain the new message.
            return reply(out);
          }
          relayCache = { text: out, at: Date.now(), tail: raw.slice(-120) };
          messagePoll.last = Date.now();
          messagePoll.delay = 1000;
          return reply(out);
        });
      }).catch(function () {
        // Keep the chat working even if the sync service is down or out of
        // allowance: use the direct service for the rest of this page.
        relayBroken = true;
        relayCache = null;
        return window.fetch(url, init);
      });
      inFlight[target] = relayRequest;
      var clearRelay = function () { if (inFlight[target] === relayRequest) delete inFlight[target]; };
      relayRequest.then(clearRelay, clearRelay);
      return relayRequest;
    }

    var known = lastGood[url];
    if (document.hidden && known) return Promise.resolve(reply(known.text));
    if (isRoles && known && (Date.now() - known.at) < ROLES_TTL) return Promise.resolve(reply(known.text));
    if (inFlight[url] && known) return Promise.resolve(reply(known.text));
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
        lastGood[url] = { text: out, at: Date.now(), tail: body.slice(-120) };
        if (isMessages) {
          messagePoll.last = Date.now();
          messagePoll.delay = 1000; // the 3-second poll sets the pace
        }
        return reply(out);
      });
    });
    inFlight[url] = request;
    var clear = function () { if (inFlight[url] === request) delete inFlight[url]; };
    request.then(clear, clear);
    return request;
  };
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
    script.src = '/chat/nx-chat-links.js?v=1';
    script.setAttribute('data-nx-chat-links', '1');
    (document.head || document.documentElement).appendChild(script);
  } catch (e) {}
})();
