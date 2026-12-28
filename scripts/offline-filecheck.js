/*
 * File check page script for file-check.html (opened from
 * https://glaxyias.github.io/offline.html?filecheck).
 *
 * scripts/build-offline.mjs writes file-check.html next to the offline file:
 * it puts the file list into window.MAIN_FILES and inlines this script.
 *
 * The list holds the files the full site (the main page) loads from
 * https://glaxyias.github.io/, in page order, with the byte count and SHA-256
 * of each real file. The page tests them one at a time and never runs a
 * main-site script or applies a main-site style:
 *   1. A real request of the file's own kind is made first (a preload as
 *      script, style, font, or picture), so a device or blocker that blocks
 *      that kind of file shows up. Nothing asks the browser to run or show
 *      the file.
 *   2. Then the file is downloaded with fetch (cache off) and its size and
 *      SHA-256 are compared with the real file, so a block page or other
 *      changed reply is caught.
 * A file that fails either step is marked BLOCKED. Nothing is requested
 * until a button on the page is pressed.
 */
(function () {
  'use strict';
  var SITE = 'https://glaxyias.github.io';
  var TIMEOUT_MS = 15000;
  var KINDS = {
    page: 'main page',
    style: 'style sheet',
    script: 'script',
    font: 'font',
    image: 'picture',
    data: 'data file',
    frame: 'calculator page',
    worker: 'background helper'
  };
  // Files of these kinds get a real request of their own kind before the download check.
  var PRELOAD_AS = { script: 'script', worker: 'script', style: 'style', font: 'font', image: 'image' };

  var files = Array.isArray(window.MAIN_FILES) ? window.MAIN_FILES : [];
  var statusEl = document.getElementById('nx-filecheck-status');
  var listEl = document.getElementById('nx-filecheck-list');
  var nextBtn = document.getElementById('nx-filecheck-next');
  var allBtn = document.getElementById('nx-filecheck-all');
  var total = files.length;
  var rows = [];
  var index = 0;
  var busy = false;
  var auto = false;
  var blocked = [];
  var i;

  for (i = 0; i < total; i += 1) {
    var entry = files[i];
    var li = document.createElement('li');
    li.id = 'nx-filecheck-row-' + i;
    var num = document.createElement('span');
    num.className = 'num';
    num.textContent = '#' + (i + 1) + ' ';
    var kind = document.createElement('span');
    kind.className = 'kind';
    kind.textContent = '[' + (KINDS[entry.kind] || entry.kind) + '] ';
    var name = document.createElement('span');
    name.className = 'name';
    name.textContent = entry.name;
    var res = document.createElement('b');
    res.className = 'res';
    res.textContent = ' - waiting';
    li.appendChild(num);
    li.appendChild(kind);
    li.appendChild(name);
    li.appendChild(res);
    listEl.appendChild(li);
    rows.push(li);
  }

  function setStatus(text, cls) {
    statusEl.textContent = text;
    statusEl.className = 'status' + (cls ? ' ' + cls : '');
  }

  function updateButtons() {
    var done = index >= total;
    nextBtn.disabled = busy || auto || done || !total;
    allBtn.disabled = done || !total || (busy && !auto);
    allBtn.textContent = auto ? 'Stop testing' : 'Test all the rest';
  }

  function freshUrl(entry) {
    // Same path as the full site (so a blocker sees the same address), with a
    // one-time query part so the browser must ask the network for it.
    return SITE + entry.url + (entry.url.indexOf('?') === -1 ? '?' : '&') + 'nxcheck=' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  }

  function supportsPreload() {
    try {
      var probe = document.createElement('link');
      return Boolean(probe.relList && probe.relList.supports && probe.relList.supports('preload'));
    } catch (e) {
      return false;
    }
  }

  function typedProbe(entry) {
    var as = PRELOAD_AS[entry.kind];
    if (!as || !supportsPreload()) return Promise.resolve({ ok: true });
    return new Promise(function (resolve) {
      var link = document.createElement('link');
      var settled = false;
      var timer = setTimeout(function () {
        finish({ ok: false, why: 'no answer after 15 seconds' });
      }, TIMEOUT_MS);
      function finish(result) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        link.onload = null;
        link.onerror = null;
        try {
          if (link.parentNode) link.parentNode.removeChild(link);
        } catch (e) {}
        resolve(result);
      }
      link.rel = 'preload';
      link.as = as;
      if (as === 'font') link.crossOrigin = 'anonymous';
      link.onload = function () { finish({ ok: true }); };
      link.onerror = function () { finish({ ok: false, why: 'the request failed' }); };
      link.href = freshUrl(entry);
      (document.head || document.documentElement).appendChild(link);
    });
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

  function verifyDownload(entry) {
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
    var work = window.fetch(SITE + entry.url, init).then(function (response) {
      if (!response.ok) return done({ ok: false, why: 'the server answered ' + response.status });
      return response.arrayBuffer().then(function (buffer) {
        if (buffer.byteLength !== entry.bytes) return done({ ok: false, why: 'the reply was not the real file' });
        return sha256Hex(buffer).then(function (hex) {
          if (hex && hex !== entry.sha256) return done({ ok: false, why: 'the reply was not the real file' });
          return done({ ok: true });
        });
      });
    }, function () {
      return done({ ok: false, why: 'the request failed' });
    }).catch(function () {
      return done({ ok: false, why: 'the request failed' });
    });
    // The timer stays on through the whole download, so a reply whose headers
    // arrived but whose body never finishes still ends as "no answer".
    var limit = new Promise(function (resolve) {
      timer = setTimeout(function () {
        if (controller) {
          try { controller.abort(); } catch (e) {}
        }
        resolve(done({ ok: false, why: 'no answer after 15 seconds' }));
      }, TIMEOUT_MS);
    });
    return Promise.race([work, limit]).then(function (result) {
      clearTimeout(timer);
      return done(result || { ok: false, why: 'the request failed' });
    });
  }

  function checkFile(entry) {
    return typedProbe(entry).then(function (probe) {
      if (!probe.ok) return probe;
      return verifyDownload(entry);
    });
  }

  function finishIfDone() {
    if (index < total) return;
    var names = [];
    for (var b = 0; b < blocked.length; b += 1) names.push(blocked[b].entry.name);
    if (names.length) {
      setStatus('Finished. This device blocked ' + names.length + ' of ' + total + ' files: ' + names.join(', ') + '. Tell Buffy these file names.', 'bad');
    } else {
      setStatus('Finished. This device loaded all ' + total + ' files fine. Nothing was blocked. If the main page still fails on this device, tell Buffy that too.', 'good');
    }
  }

  function runOne() {
    if (busy || index >= total) return Promise.resolve();
    var at = index;
    var item = files[at];
    busy = true;
    updateButtons();
    var row = rows[at];
    row.className = 'now';
    row.querySelector('.res').textContent = ' - checking...';
    setStatus('Checking file ' + (at + 1) + ' of ' + total + ': ' + item.name, '');
    return checkFile(item).then(function (result) {
      busy = false;
      index = at + 1;
      var resEl = row.querySelector('.res');
      if (result.ok) {
        row.className = 'ok';
        resEl.textContent = ' - Loaded';
        setStatus('Loaded fine (' + (at + 1) + ' of ' + total + '): ' + item.name, 'good');
      } else {
        row.className = 'bad';
        resEl.textContent = ' - BLOCKED';
        blocked.push({ entry: item, why: result.why });
        setStatus('BLOCKED by this device (' + (at + 1) + ' of ' + total + '): ' + item.name + ' - ' + result.why + '. Tell Buffy this file name.', 'bad');
      }
      finishIfDone();
      updateButtons();
      if (!auto) {
        try { nextBtn.focus(); } catch (e) {}
      }
    });
  }

  function runAll() {
    if (auto || index >= total) return;
    auto = true;
    updateButtons();
    (function advance() {
      if (!auto || index >= total) {
        auto = false;
        updateButtons();
        return;
      }
      runOne().then(advance);
    })();
  }

  nextBtn.addEventListener('click', function () { runOne(); });
  allBtn.addEventListener('click', function () {
    if (auto) {
      auto = false;
      updateButtons();
      return;
    }
    runAll();
  });

  if (!total) {
    setStatus('The list of files is empty.', 'bad');
    updateButtons();
    return;
  }
  setStatus('No files tested yet (0 of ' + total + '). Press the "Test next file" button.', '');
  updateButtons();
})();
