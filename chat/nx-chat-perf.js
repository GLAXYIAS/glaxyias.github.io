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
 * 4. When an answer takes long, the poll is spaced out to twice that time (up
 *    to 15 seconds) so the browser is not stuck downloading instead of drawing.
 * 5. The role list barely changes, so it is reused for 20 seconds, and a slow
 *    request never piles up behind the next poll.
 */
(function () {
  'use strict';
  if (window.__nxChatPerf) return;
  window.__nxChatPerf = true;

  var API = 'https://apithingy.jlsniperelite4.workers.dev';
  var ALL_MESSAGES = 100000;
  var nativeFetch = window.fetch;
  if (typeof nativeFetch !== 'function') return;

  var lastGood = Object.create(null);
  var inFlight = Object.create(null);
  var imageUrls = Object.create(null);
  var ROLES_TTL = 20000;
  var messagePoll = { last: 0, delay: 3000 };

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

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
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

    var known = lastGood[url];
    if (document.hidden && known) return Promise.resolve(reply(known.text));
    if (isRoles && known && (Date.now() - known.at) < ROLES_TTL) return Promise.resolve(reply(known.text));
    if (inFlight[url] && known) return Promise.resolve(reply(known.text));
    if (isMessages && known && (Date.now() - messagePoll.last) < messagePoll.delay) {
      return Promise.resolve(reply(known.text));
    }

    var started = Date.now();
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
        lastGood[url] = { text: out, at: Date.now(), tail: body.slice(-120) };
        if (isMessages) {
          messagePoll.last = Date.now();
          messagePoll.delay = Math.min(15000, Math.max(3000, (messagePoll.last - started) * 2));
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
