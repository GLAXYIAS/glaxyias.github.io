/*
 * Null_X chat links
 *
 * Turns web addresses written in chat into clickable links:
 *   google.com   school.edu   cool.site.org   www.example.net
 *   https://example.com/page?x=1
 * Emails (me@example.com) and version numbers (1.2.3) stay as plain text.
 *
 * chat-actions.js draws every message through window.nxRenderMessageBody,
 * which escapes the text and turns @names into chips. This file wraps that
 * function, so normal chat messages and private messages get links too,
 * without changing the chat engine itself.
 */
(function () {
  'use strict';
  if (window.__nxChatLinks) return;
  window.__nxChatLinks = true;

  // Popular endings. A bare address only becomes a link when it ends in one
  // of these, so ordinary words with dots are left alone.
  var TLDS = 'com|org|net|edu|gov|mil|int|io|co|dev|app|ai|me|tv|gg|to|ly|us|uk|ca|au|de|fr|nl|se|no|fi|dk|es|it|pl|ru|jp|cn|in|br|mx|ch|at|be|cz|gr|pt|ro|hu|ie|nz|za|kr|sg|hk|tw|xyz|info|biz|online|site|store|shop|club|pro|link|live|news|blog|wiki|page|cloud|tech|space|website|fun|life|world|zone|network|email|social|art|design|games|rocks|today|digital|media|studio|agency|company|group|solutions|systems|tools|works|money|travel|top|vip|one|run|fit|chat|cc|ws|fm|sh|ac|gl|so|st|sx|vc|pm|re|yt|eu|asia|mobi|name|tel|jobs|cat|museum';

  // The message text is already HTML-escaped before this runs, so a literal
  // quote or angle bracket appears as &quot; / &lt; / &gt; instead.
  var LINK_RE = new RegExp(
    // A semicolon is in the opening set because the escaped text ends
    // &quot; / &#39; entities with one: "google.com" arrives as
    // &quot;google.com&quot; and the address still has to be found.
    '(^|[\\s(<\\[{;])((?:https?:\\/\\/|www\\.)[^\\s<>"\']+|(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+(?:' + TLDS + ')\\b(?::\\d{1,5})?(?:[\\/?#][^\\s<>"\']*)?)',
    'gi'
  );

  // Punctuation that belongs to the sentence, not the address, is put back
  // outside the link ("see google.com." keeps the full stop outside).
  function cutTail(raw) {
    var tail = '';
    var entity = raw.search(/&(quot|#39|lt|gt);/);
    if (entity !== -1) {
      tail = raw.slice(entity);
      raw = raw.slice(0, entity);
    }
    var punct = raw.match(/[.,:!?)}\]]+$/);
    if (punct) {
      tail = punct[0] + tail;
      raw = raw.slice(0, -punct[0].length);
    }
    return { url: raw, tail: tail };
  }

  // Works on already-escaped text, so the address is used as-is: it is safe
  // to drop into an href and the link label without escaping it twice.
  function linkifyText(text) {
    var out = '';
    var last = 0;
    var match;
    LINK_RE.lastIndex = 0;
    while ((match = LINK_RE.exec(text))) {
      var lead = match[1] || '';
      var raw = match[2] || '';
      if (!raw) { LINK_RE.lastIndex = match.index + match[0].length; continue; }
      var bits = cutTail(raw);
      out += text.slice(last, match.index) + lead;
      if (bits.url) {
        var href = /^https?:\/\//i.test(bits.url) ? bits.url : 'https://' + bits.url;
        out += '<a class="nx-link" href="' + href + '" target="_blank" rel="noopener noreferrer nofollow">' + bits.url + '</a>';
      }
      out += bits.tail;
      last = match.index + match[0].length;
    }
    return out + text.slice(last);
  }

  // Only changes text that sits outside HTML tags and outside existing links.
  function linkifyHtml(html) {
    var parts = String(html == null ? '' : html).split(/(<[^>]*>)/);
    var out = '';
    var insideLink = 0;
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (i % 2 === 1) {
        if (/^<a[\s>]/i.test(part)) insideLink++;
        else if (/^<\/a\s*>/i.test(part)) insideLink = Math.max(0, insideLink - 1);
        out += part;
      } else {
        out += insideLink ? part : linkifyText(part);
      }
    }
    return out;
  }

  function wrap(fn) {
    if (typeof fn !== 'function' || fn.__nxChatLinksWrapped) return fn;
    var wrapped = function (content) { return linkifyHtml(fn(content)); };
    wrapped.__nxChatLinksWrapped = true;
    return wrapped;
  }

  // chat-actions.js may load before or after this file: catch its function
  // now if it exists, otherwise take it the moment it is assigned.
  if (typeof window.nxRenderMessageBody === 'function') {
    window.nxRenderMessageBody = wrap(window.nxRenderMessageBody);
  } else {
    try {
      var stored;
      Object.defineProperty(window, 'nxRenderMessageBody', {
        configurable: true,
        enumerable: true,
        get: function () { return stored; },
        set: function (fn) { stored = wrap(fn); }
      });
    } catch (e) {}
  }

  // Safety net in case the page replaced the function in another way.
  function fixLate() {
    var current = window.nxRenderMessageBody;
    if (typeof current === 'function' && !current.__nxChatLinksWrapped) {
      window.nxRenderMessageBody = wrap(current);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fixLate);
  else fixLate();

  function addStyles() {
    if (document.getElementById('nx-chat-links-css')) return;
    var style = document.createElement('style');
    style.id = 'nx-chat-links-css';
    style.textContent = '.nx-link{color:var(--accent,#c084fc);text-decoration:underline;word-break:break-word;}' +
      '.nx-link:hover{opacity:.85;}';
    (document.head || document.documentElement).appendChild(style);
  }
  if (document.head) addStyles();
  else document.addEventListener('DOMContentLoaded', addStyles);
})();
