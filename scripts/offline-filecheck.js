/*
 * Load test page script for file-check.html (opened from
 * https://glaxyias.github.io/offline.html?filecheck).
 *
 * scripts/build-offline.mjs writes file-check.html from the home page HTML.
 * No file is inlined and none is loaded at start: every stylesheet, script,
 * picture, font, and frame the home page asks for is held back, and the list
 * of those files (with the real size and SHA-256 of each) is put into
 * window.LOAD_TEST_FILES.
 *
 * "Load next file" loads the next file for real from
 * https://glaxyias.github.io/, the way the home page's HTML loads it (a style
 * sheet link, a script tag, or a picture), or downloads it and compares size
 * and SHA-256 for files the page does not load through a tag (the page
 * itself, the calculator page, data files, the service worker, and files
 * that menus and popups open later). Font Awesome on cdnjs is loaded for real
 * with its link, but from another site, so its bytes are not compared.
 * Loaded files stay in the page, so the page looks and works more like the
 * full site as files are added. A file that fails to load, or arrives
 * changed, is marked BLOCKED. Nothing is requested until a button is pressed,
 * and ?loaded=N loads the first N files automatically.
 *
 * Because files are added after the page has loaded, scripts that wait for
 * DOMContentLoaded are helped: once that event has already fired, a listener
 * for it runs straight away instead of never.
 */
(function () {
  'use strict';
  var SITE = 'https://glaxyias.github.io';
  var TIMEOUT_MS = 20000;
  var files = Array.isArray(window.LOAD_TEST_FILES) ? window.LOAD_TEST_FILES : [];
  var total = files.length;
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  var knownPaths = {};
  for (var k = 0; k < files.length; k += 1) {
    var kp = files[k].url.split('?')[0].split('#')[0];
    if (kp && kp.charAt(0) === '/') knownPaths[kp] = true;
  }

  // Files are added after the page has loaded. Scripts that start on
  // DOMContentLoaded would never run, so such listeners run at once now.
  try {
    var nativeAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (type === 'DOMContentLoaded' && document.readyState !== 'loading' && typeof fn === 'function') {
        var target = this;
        setTimeout(function () {
          try { fn.call(target, new Event('DOMContentLoaded')); }
          catch (err) { setTimeout(function () { throw err; }, 0); }
        }, 0);
        return;
      }
      return nativeAdd.apply(this, arguments);
    };
  } catch (e) {}

  // A service worker would load files in the background; its file is loaded
  // and checked with the other files instead.
  try {
    if (navigator.serviceWorker && typeof navigator.serviceWorker.register === 'function') {
      navigator.serviceWorker.register = function () {
        return Promise.reject(new Error('Load test: service workers are off.'));
      };
    }
  } catch (e) {}

  var host = document.getElementById('nx-loadbar');
  var root = null;
  try {
    root = host && host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  } catch (e) {
    root = host;
  }
  if (!root) return;
  try {
    host.style.setProperty('position', 'fixed', 'important');
    host.style.setProperty('left', '0', 'important');
    host.style.setProperty('right', '0', 'important');
    host.style.setProperty('bottom', '0', 'important');
    host.style.setProperty('z-index', '2147483647', 'important');
    host.style.setProperty('display', 'block', 'important');
    host.style.setProperty('margin', '0', 'important');
    host.style.setProperty('padding', '0', 'important');
    host.style.setProperty('border', '0', 'important');
    host.style.setProperty('background', 'transparent', 'important');
  } catch (e) {}

  root.innerHTML = [
    '<style>',
    '*{box-sizing:border-box}',
    '.bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:auto;background:#120c1c;color:#f1eaff;border-top:2px solid #ff8a00;padding:9px 12px 11px;font:14px/1.4 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;box-shadow:0 -8px 24px rgba(0,0,0,.55)}',
    '.bar[hidden]{display:none}',
    '.pill{position:fixed;left:8px;bottom:8px;z-index:2147483647;pointer-events:auto;font:700 12px/1.2 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;padding:7px 11px;border-radius:999px;border:1px solid #ff8a00;background:#120c1c;color:#ffb35c;box-shadow:0 4px 14px rgba(0,0,0,.5);cursor:pointer}',
    '.pill[hidden]{display:none}',
    '.top{display:flex;justify-content:space-between;align-items:center;gap:8px;max-width:1100px;margin:0 auto 5px}',
    '.topright{display:flex;align-items:center;gap:8px}',
    'button.small{padding:5px 10px;font-size:12px;border-radius:8px}',
    '.title{font-weight:800;color:#ffb35c;font-size:15px}',
    '.count{font-weight:700;color:#d9cff0;font-size:13px}',
    '.status{max-width:1100px;margin:0 auto 7px;padding:7px 10px;border-radius:8px;border:2px solid #4b3a6b;background:#1a1026;font-weight:700;font-size:14px;word-break:break-word}',
    '.status.good{border-color:#46c27a;background:#10261a;color:#d4ffe4}',
    '.status.bad{border-color:#ff6b6b;background:#3a1218;color:#ffd4d4}',
    '.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;max-width:1100px;margin:0 auto}',
    'button{font:inherit;font-weight:700;padding:9px 15px;border-radius:10px;border:0;background:#ff8a00;color:#1b0e00;cursor:pointer}',
    'button.ghost{background:#2a1e3d;color:#f1eaff}',
    'button:disabled{opacity:.45;cursor:default}',
    '.open{color:#ffb35c;font-weight:700;font-size:13px;text-decoration:underline;margin-left:4px}',
    '.open[hidden]{display:none}',
    '.log{max-width:1100px;margin:7px auto 0;max-height:56px;overflow-y:auto;font-size:12px;color:#c9bfe0}',
    '.log[hidden]{display:none}',
    '.log div{padding:1px 0;word-break:break-word}',
    '.log .bad{color:#ff9c9c}',
    '.log .ok{color:#9fe6b8}',
    '@media (max-width:560px){.bar{padding:6px 8px 8px;font-size:13px}.title{font-size:12px}.count{font-size:11px}button.small{padding:4px 8px;font-size:11px}.status{margin-bottom:5px;padding:5px 8px;font-size:12px;line-height:1.3}.row{gap:5px}button{padding:7px 10px;font-size:13px}.open{font-size:11px;line-height:1.3;margin-left:0}.log{max-height:28px;font-size:11px;margin-top:5px}}',
    '</style>',
    '<div class="bar">',
    '  <div class="top"><span class="title">Load test for this device</span><span class="topright"><span class="count" id="count"></span><button type="button" id="min" class="ghost small" title="Hide this bar so you can use the page">Hide bar</button></span></div>',
    '  <div class="status" id="status">Loading the list...</div>',
    '  <div class="row">',
    '    <button type="button" id="next">Load next file</button>',
    '    <button type="button" id="all" class="ghost">Load all the rest</button>',
    '    <a id="open" class="open" target="_blank" rel="noopener" hidden></a>',
    '  </div>',
    '  <div class="log" id="log" hidden></div>',
    '</div>',
    '<button type="button" id="show" class="pill" hidden></button>'
  ].join('');
  function el(id) {
    return (root.getElementById && root.getElementById(id)) || root.querySelector('#' + id);
  }
  var statusEl = el('status');
  var countEl = el('count');
  var nextBtn = el('next');
  var allBtn = el('all');
  var openEl = el('open');
  var logEl = el('log');
  var barEl = root.querySelector('.bar');
  var minBtn = el('min');
  var showBtn = el('show');

  var index = 0;
  var okCount = 0;
  var busy = false;
  var auto = false;
  var blocked = [];

  function setStatus(text, cls) {
    statusEl.textContent = text;
    statusEl.className = 'status' + (cls ? ' ' + cls : '');
  }

  function addLog(text, cls) {
    var line = document.createElement('div');
    line.className = cls || '';
    line.textContent = text;
    logEl.appendChild(line);
    logEl.hidden = false;
    logEl.scrollTop = logEl.scrollHeight;
  }

  function updateUi() {
    var done = index >= total;
    nextBtn.disabled = busy || auto || done || !total;
    allBtn.disabled = done || !total || (busy && !auto);
    allBtn.textContent = auto ? 'Stop loading' : 'Load all the rest';
    countEl.textContent = okCount + ' of ' + total + ' loaded' + (blocked.length ? ' - ' + blocked.length + ' blocked' : '');
    if (okCount > 0 && index > 0) {
      openEl.hidden = false;
      // A fresh page stops at a blocked file, so with a blocked file in the
      // list the link says "try again" instead of promising all are loaded.
      openEl.textContent = blocked.length
        ? 'Open fresh test page and try the first ' + index + ' ' + (index === 1 ? 'file' : 'files') + ' again'
        : 'Open fresh test page with the first ' + index + ' ' + (index === 1 ? 'file' : 'files') + ' loaded';
      openEl.href = location.pathname + '?loaded=' + index;
    } else {
      openEl.hidden = true;
    }
    showBtn.textContent = 'Show load test bar (' + okCount + ' of ' + total + ' loaded' + (blocked.length ? ', ' + blocked.length + ' blocked' : '') + ')';
    syncBarSpace();
  }

  // The page gets bottom padding equal to the open bar, so the bar never
  // covers the end of the page; with the bar hidden there is none.
  function syncBarSpace() {
    var open = !barEl.hidden;
    document.documentElement.setAttribute('data-nx-loadbar', open ? 'open' : 'closed');
    if (!open) return;
    var h = Math.ceil(barEl.getBoundingClientRect().height || 0);
    if (h > 0) document.documentElement.style.setProperty('--nx-loadbar-h', h + 'px');
  }
  function setBarOpen(open) {
    barEl.hidden = !open;
    showBtn.hidden = open;
    syncBarSpace();
  }
  minBtn.addEventListener('click', function () { setBarOpen(false); });
  showBtn.addEventListener('click', function () { setBarOpen(true); });
  window.addEventListener('resize', syncBarSpace);
  if (typeof ResizeObserver === 'function') {
    try { new ResizeObserver(syncBarSpace).observe(barEl); } catch (e) {}
  }

  function siteUrl(entry) {
    return /^https?:\/\//i.test(entry.url) ? entry.url : SITE + entry.url;
  }

  function pathOfUrl(raw) {
    try {
      var u = new URL(raw, SITE + '/');
      return u.origin === SITE ? u.pathname : null;
    } catch (e) {
      return null;
    }
  }

  /* True when the page itself has already loaded this file (for example a
     script its scripts added on their own). Tags this script added are
     skipped, so they do not count as the page's own. */
  function pageAlreadyLoaded(selector, entry) {
    var want = pathOfUrl(SITE + entry.url);
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      if (n.getAttribute('data-nx-owned') === '1') continue;
      var raw = n.getAttribute('src') || n.getAttribute('href');
      if (!raw) continue;
      if (pathOfUrl(raw) === want) return true;
    }
    return false;
  }

  /* Takes a file back out of the page when it failed or timed out, so a slow
     reply that comes later cannot run or show the file after it was reported
     BLOCKED. */
  function takeBack(target) {
    try {
      if (target.tagName === 'SCRIPT' && target.getAttribute('data-nx-owned') === '1') {
        if (target.parentNode) target.parentNode.removeChild(target);
        return;
      }
      if (target.tagName === 'LINK') target.removeAttribute('href');
      else if (target.tagName === 'IMG') target.removeAttribute('src');
    } catch (e) {}
  }

  function waitForLoad(target) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        finish({ ok: false, why: 'no answer after 20 seconds' });
      }, TIMEOUT_MS);
      function finish(result) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        target.removeEventListener('load', onLoad);
        target.removeEventListener('error', onError);
        if (!result.ok) takeBack(target);
        resolve(result);
      }
      function onLoad() { finish({ ok: true }); }
      function onError() { finish({ ok: false, why: 'the request failed' }); }
      target.addEventListener('load', onLoad);
      target.addEventListener('error', onError);
    });
  }

  /* Turns a held-back <link> or <img> from the page into a real one. */
  function activateElement(node) {
    node.setAttribute('data-nx-owned', '1');
    var wait = waitForLoad(node);
    if (node.tagName === 'LINK') node.setAttribute('href', node.getAttribute('data-nx-href'));
    else node.setAttribute('src', node.getAttribute('data-nx-src'));
    return wait;
  }

  function attachElements(nodes) {
    var waits = [];
    for (var i = 0; i < nodes.length; i += 1) waits.push(activateElement(nodes[i]));
    return Promise.all(waits).then(function (results) {
      for (var j = 0; j < results.length; j += 1) {
        if (!results[j].ok) return results[j];
      }
      return { ok: true };
    });
  }

  /* Adds a script that the home page HTML does not have as a tag. Every tag
     file the HTML has (style sheets, scripts, pictures) is already in the
     page as a held tag, so only a script can need a new tag here. */
  function attachNew(entry) {
    if (entry.kind !== 'script') return Promise.resolve({ ok: false, why: 'could not find where to load it' });
    var node = document.createElement('script');
    node.setAttribute('data-nx-owned', '1');
    var wait = waitForLoad(node);
    node.src = siteUrl(entry);
    document.body.appendChild(node);
    return wait;
  }

  function sha256Hex(buffer) {
    try {
      if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
        return window.crypto.subtle.digest('SHA-256', buffer).then(function (digest) {
          var bytes = new Uint8Array(digest);
          var hex = '';
          for (var j = 0; j < bytes.length; j += 1) hex += (bytes[j] < 16 ? '0' : '') + bytes[j].toString(16);
          return hex;
        });
      }
    } catch (e) {}
    return Promise.resolve('');
  }

  /* Downloads the file with the cache off and compares its size and SHA-256
     with the real file, so a block page or another changed reply is caught.
     The timer stays on through the whole download. */
  function verifyBytes(entry) {
    if (!nativeFetch) return Promise.resolve({ ok: false, why: 'the request failed' });
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var settled = false;
    var timer = null;
    function done(result) {
      if (settled) return result;
      settled = true;
      clearTimeout(timer);
      return result;
    }
    var init = { method: 'GET', cache: 'no-store', credentials: 'omit' };
    if (controller) init.signal = controller.signal;
    var work = nativeFetch(siteUrl(entry), init).then(function (response) {
      if (!response.ok) return done({ ok: false, why: 'the server answered ' + response.status });
      return response.arrayBuffer().then(function (buffer) {
        if (buffer.byteLength !== entry.bytes) return done({ ok: false, why: 'the reply was not the real file' });
        return sha256Hex(buffer).then(function (hex) {
          if (hex && entry.sha256 && hex !== entry.sha256) return done({ ok: false, why: 'the reply was not the real file' });
          return done({ ok: true });
        });
      });
    }, function () {
      return done({ ok: false, why: 'the request failed' });
    }).catch(function () {
      return done({ ok: false, why: 'the request failed' });
    });
    var limit = new Promise(function (resolve) {
      timer = setTimeout(function () {
        if (controller) {
          try { controller.abort(); } catch (e) {}
        }
        resolve(done({ ok: false, why: 'no answer after 20 seconds' }));
      }, TIMEOUT_MS);
    });
    return Promise.race([work, limit]).then(function (result) {
      clearTimeout(timer);
      return done(result || { ok: false, why: 'the request failed' });
    });
  }

  function checkEntry(entry, at) {
    // Only the files the home page HTML loads with a tag are loaded for real;
    // the page itself, the calculator page, data files, the service worker,
    // and the files menus and popups open later are downloaded and compared.
    if (!entry.attach) return verifyBytes(entry);
    var held = document.querySelectorAll('[data-nx-file="' + at + '"]');
    if (held.length) {
      return attachElements(held).then(function (result) {
        if (!result.ok) return result;
        if (entry.external) return { ok: true };
        return verifyBytes(entry);
      });
    }
    if (entry.external || entry.kind !== 'script') return Promise.resolve({ ok: false, why: 'could not find where to load it' });
    if (pageAlreadyLoaded('script[src]', entry)) return verifyBytes(entry);
    return attachNew(entry).then(function (result) {
      if (!result.ok) return result;
      return verifyBytes(entry);
    });
  }

  function finishAll() {
    if (blocked.length) {
      var names = [];
      for (var b = 0; b < blocked.length; b += 1) names.push(blocked[b].entry.name);
      setStatus('Finished. This device blocked ' + names.length + ' of ' + total + ' files: ' + names.join(', ') + '. Tell Buffy these file names.', 'bad');
    } else {
      setStatus('Finished. All ' + total + ' files loaded fine. If the page still fails on this device, tell Buffy that too.', 'good');
    }
  }

  function runOne() {
    if (busy || index >= total) return Promise.resolve({ skipped: true });
    var at = index;
    var item = files[at];
    busy = true;
    updateUi();
    setStatus('Loading file ' + (at + 1) + ' of ' + total + ': ' + item.name, '');
    return Promise.resolve().then(function () {
      return checkEntry(item, at);
    }).catch(function () {
      // An unexpected error must not leave the buttons disabled for good.
      return { ok: false, why: 'something went wrong while loading it' };
    }).then(function (result) {
      busy = false;
      index = at + 1;
      if (result.ok) {
        okCount += 1;
        addLog((at + 1) + '. Loaded ' + item.name, 'ok');
      } else {
        blocked.push({ at: at, entry: item, why: result.why });
        addLog((at + 1) + '. BLOCKED ' + item.name + ' - ' + result.why, 'bad');
        if (auto) auto = false;
      }
      if (index >= total) finishAll();
      else if (result.ok) setStatus('Loaded file ' + (at + 1) + ' of ' + total + ': ' + item.name, 'good');
      else setStatus('BLOCKED (' + (at + 1) + ' of ' + total + '): ' + item.name + ' - ' + result.why + '. Tell Buffy this file name.', 'bad');
      updateUi();
      return result;
    });
  }

  function runAuto(limit) {
    if (auto || busy || index >= total) return;
    auto = true;
    updateUi();
    (function advance() {
      if (!auto || index >= total || (limit && index >= limit)) {
        auto = false;
        updateUi();
        return;
      }
      runOne().then(advance);
    })();
  }

  nextBtn.addEventListener('click', function () { runOne(); });
  allBtn.addEventListener('click', function () {
    if (auto) {
      auto = false;
      updateUi();
      return;
    }
    runAuto(0);
  });

  // Resource errors from requests the page made on its own are noted in the log.
  window.addEventListener('error', function (event) {
    var t = event.target;
    if (!t || !t.tagName) return;
    if (t.getAttribute && t.getAttribute('data-nx-owned') === '1') return;
    var raw = t.src || t.href || '';
    if (!raw || raw.indexOf(SITE + '/') !== 0) return;
    var path = raw.slice(SITE.length).split('#')[0];
    if (!knownPaths[path.split('?')[0]]) return;
    addLog('Page request failed: ' + path, 'bad');
  }, true);

  syncBarSpace();
  if (!total) {
    setStatus('The list of files is empty.', 'bad');
    updateUi();
    return;
  }
  setStatus('Nothing loaded yet. Press "Load next file".', '');
  updateUi();

  var loadedParam = 0;
  try { loadedParam = parseInt(new URLSearchParams(location.search).get('loaded') || '0', 10) || 0; } catch (e) { loadedParam = 0; }
  if (loadedParam > 0) {
    loadedParam = Math.min(loadedParam, total);
    setStatus('Loading the first ' + loadedParam + ' ' + (loadedParam === 1 ? 'file' : 'files') + '...', '');
    runAuto(loadedParam);
  }
})();
