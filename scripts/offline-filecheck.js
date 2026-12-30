/*
 * File test page script for file-check.html (opened from
 * https://glaxyias.github.io/offline.html?filecheck).
 *
 * scripts/build-offline.mjs writes file-check.html as the offline home page:
 * every file is already in the page as a built-in copy (style sheets in
 * <style data-nx-builtin> tags, scripts in inert text/plain blocks, data:
 * pictures and fonts, the embedded runtime files served by the offline shim),
 * so the page works at once with no network request.
 *
 * This script adds the Files menu. The menu lists every file the home page
 * loads from https://glaxyias.github.io/ (window.LOAD_TEST_FILES). "Turn on"
 * makes the page use the real file from the site instead of the built-in
 * copy: the page reloads, this script first downloads the turned-on files
 * with the cache off and compares size and SHA-256 with the real files, then
 * loads each one the way the main site does (a style sheet link, a script
 * tag, a picture, the calculator frame, or the address the page itself asks
 * for). The offline shim serves a real file only after its bytes matched
 * (window.__NX_FILE_TEST__.ok). A file whose request fails, gets an error
 * status, or gets other bytes (for example a block page) is marked BLOCKED
 * and named in the menu, and the page keeps using the built-in copy for it.
 *
 * The switches are kept in this tab (sessionStorage), so a reload remembers
 * them. "Turn off" puts the built-in copy back.
 *
 * "Use the real site" is the connect switch. "Turn on" turns on every file
 * and sets window.__NX_FILE_TEST__.connect (with a matching sessionStorage
 * flag read before the page starts), so the page works like the main site:
 * links and buttons open the real pages, chat and sign in work, games open,
 * and the site worker runs. "Turn off" turns every file off and disconnects,
 * back to the offline copy. Individual file switches do not change this.
 *
 * Because files are attached after the page has loaded, scripts that wait for
 * DOMContentLoaded are helped: once that event has already fired, a listener
 * for it runs straight away instead of never.
 */
(function () {
  'use strict';
  var SITE = 'https://glaxyias.github.io';
  var ON_SITE = false;
  try { ON_SITE = location.origin === SITE; } catch (e) {}
  var TIMEOUT_MS = 20000;
  // A dropped or cut-off download is tried again before a file is called
  // blocked, so one bad moment on the network does not fail the check.
  var RETRY_COUNT = 2;
  var RETRY_PAUSE = 300;
  var STORE_KEY = 'nxFileTestOn';
  var SITE_KEY = 'nxFileTestConnect';
  var files = Array.isArray(window.LOAD_TEST_FILES) ? window.LOAD_TEST_FILES : [];
  var total = files.length;
  var test = window.__NX_FILE_TEST__;
  if (!test) { test = {}; window.__NX_FILE_TEST__ = test; }
  if (!test.ok) test.ok = {};
  // The true fetch, saved before the offline shim took window.fetch over.
  var nativeFetch = null;
  try { nativeFetch = test.fetch || (window.fetch ? window.fetch.bind(window) : null); } catch (e) { nativeFetch = null; }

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

  var fontAt = -1;
  var pageFontAt = -1;
  for (var fi = 0; fi < total; fi += 1) {
    if (files[fi].kind === 'font' && fontAt === -1) fontAt = fi;
    if (files[fi].path === 'study-styles/page-font.css') pageFontAt = fi;
  }

  /* ---- the switches kept for this tab ---- */
  var onSet = {};
  function readOn() {
    try {
      var raw = JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]');
      if (Array.isArray(raw)) {
        for (var i = 0; i < raw.length; i += 1) onSet[String(raw[i])] = true;
      }
    } catch (e) {}
  }
  function writeOn() {
    var list = [];
    for (var key in onSet) {
      if (Object.prototype.hasOwnProperty.call(onSet, key) && onSet[key]) list.push(key);
    }
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) {}
  }
  readOn();

  function connected() {
    return Boolean(test.connect) && ON_SITE;
  }

  var onAt = [];
  var results = [];
  var running = false;
  var progressText = '';

  /* ---- the Files menu ---- */
  var host = document.createElement('div');
  host.id = 'nx-filemenu';
  document.body.appendChild(host);
  var root = null;
  try {
    root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  } catch (e) { root = host; }
  try {
    // The host takes no space and lets clicks through; the button and the
    // panel inside the shadow root take clicks.
    host.style.setProperty('position', 'fixed', 'important');
    host.style.setProperty('left', '0', 'important');
    host.style.setProperty('top', '0', 'important');
    host.style.setProperty('width', '0', 'important');
    host.style.setProperty('height', '0', 'important');
    host.style.setProperty('overflow', 'visible', 'important');
    host.style.setProperty('pointer-events', 'none', 'important');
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
    '.pill{position:fixed;left:10px;bottom:10px;z-index:2147483647;pointer-events:auto;font:700 13px/1.2 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;padding:9px 13px;border-radius:999px;border:1px solid #ff8a00;background:#120c1c;color:#ffb35c;box-shadow:0 4px 14px rgba(0,0,0,.55);cursor:pointer}',
    '.panel{position:fixed;left:10px;bottom:54px;z-index:2147483647;pointer-events:auto;width:min(580px,calc(100vw - 20px));max-height:min(72vh,640px);display:flex;flex-direction:column;background:#120c1c;color:#f1eaff;border:2px solid #ff8a00;border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.65);font:13px/1.4 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;overflow:hidden}',
    '.panel[hidden]{display:none}',
    '.head{padding:10px 12px 8px;border-bottom:1px solid #3a2b55}',
    '.title{display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:800;color:#ffb35c;font-size:15px}',
    '.site{display:flex;align-items:center;gap:10px;margin-top:8px;padding:8px 10px;border-radius:10px;border:2px solid #ff8a00;background:#1c1229}',
    '.site.on{border-color:#46c27a;background:#10261a}',
    '.siteinfo{flex:1 1 auto;min-width:0}',
    '.sitetitle{font-weight:800;font-size:13.5px;color:#ffd7a8}',
    '.site.on .sitetitle{color:#d4ffe4}',
    '.sitestate{font-size:11.5px;color:#c9bfe0;margin-top:2px;word-break:break-word}',
    '.site.on .sitestate{color:#9fe6b8}',
    '.sitebtns{display:flex;gap:4px;flex:0 0 auto}',
    '.summary{margin-top:6px;padding:7px 9px;border-radius:8px;border:2px solid #4b3a6b;background:#1a1026;font-weight:700;word-break:break-word}',
    '.summary.good{border-color:#46c27a;background:#10261a;color:#d4ffe4}',
    '.summary.bad{border-color:#ff6b6b;background:#3a1218;color:#ffd4d4}',
    '.actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
    'button{font:inherit;font-weight:700;padding:7px 11px;border-radius:9px;border:0;background:#ff8a00;color:#1b0e00;cursor:pointer}',
    'button.ghost{background:#2a1e3d;color:#f1eaff}',
    'button:disabled{opacity:.45;cursor:default}',
    '.list{overflow-y:auto;padding:2px 8px 8px}',
    '.row{display:flex;align-items:center;gap:8px;padding:7px 4px;border-bottom:1px solid #241833}',
    '.row:last-child{border-bottom:0}',
    '.info{flex:1 1 auto;min-width:0}',
    '.fname{font-weight:700;font-size:12.5px;word-break:break-all}',
    '.fstate{font-size:11.5px;color:#c9bfe0;margin-top:1px;word-break:break-word}',
    '.fstate.ok{color:#9fe6b8}',
    '.fstate.bad{color:#ff9c9c}',
    '.fstate.on{color:#ffd7a8}',
    '.row.on .fname{color:#9fe6b8}',
    '.row.blocked .fname{color:#ff9c9c}',
    '.rowbtns{display:flex;gap:4px;flex:0 0 auto}',
    'button.small{padding:5px 8px;font-size:11.5px;border-radius:8px}',
    '@media (max-width:560px){.panel{left:6px;bottom:50px;width:calc(100vw - 12px);max-height:76vh}.pill{left:6px;bottom:6px;padding:7px 10px;font-size:12px}.row{padding:6px 2px}}',
    '</style>',
    '<button type="button" class="pill" id="files">Files</button>',
    '<div class="panel" id="panel" hidden>',
    '  <div class="head">',
    '    <div class="title"><span>Files on this device</span><button type="button" class="ghost small" id="close">Close</button></div>',
    '    <div class="site" id="site">',
    '      <div class="siteinfo"><div class="sitetitle">Use the real site</div><div class="sitestate" id="site-state"></div></div>',
    '      <div class="sitebtns"><button type="button" class="small" id="site-on">Turn on</button><button type="button" class="small ghost" id="site-off" hidden>Turn off</button></div>',
    '    </div>',
    '    <div class="summary" id="summary"></div>',
    '    <div class="actions"><button type="button" class="small" id="on-all">Turn on all</button><button type="button" class="small ghost" id="off-all">Turn off all</button></div>',
    '  </div>',
    '  <div class="list" id="list"></div>',
    '</div>'
  ].join('');
  function el(id) {
    return (root.getElementById && root.getElementById(id)) || root.querySelector('#' + id);
  }
  var pill = el('files');
  var panel = el('panel');
  var siteEl = el('site');
  var siteState = el('site-state');
  var siteOnBtn = el('site-on');
  var siteOffBtn = el('site-off');
  var summaryEl = el('summary');
  var listEl = el('list');
  var closeBtn = el('close');
  var onAllBtn = el('on-all');
  var offAllBtn = el('off-all');

  var rows = [];
  for (var ri = 0; ri < total; ri += 1) {
    var entry = files[ri];
    var row = document.createElement('div');
    row.className = 'row';
    row.setAttribute('data-at', String(ri));
    var info = document.createElement('div');
    info.className = 'info';
    var nameEl = document.createElement('div');
    nameEl.className = 'fname';
    nameEl.textContent = entry.name;
    var stateEl = document.createElement('div');
    stateEl.className = 'fstate';
    info.appendChild(nameEl);
    info.appendChild(stateEl);
    var btns = document.createElement('div');
    btns.className = 'rowbtns';
    var act = document.createElement('button');
    act.type = 'button';
    act.className = 'small act';
    var off = document.createElement('button');
    off.type = 'button';
    off.className = 'small ghost off';
    off.textContent = 'Turn off';
    off.hidden = true;
    btns.appendChild(act);
    btns.appendChild(off);
    row.appendChild(info);
    row.appendChild(btns);
    listEl.appendChild(row);
    (function (at, actBtn, offBtn) {
      actBtn.addEventListener('click', function () { rowAction(at); });
      offBtn.addEventListener('click', function () { turnOff(at); });
    })(ri, act, off);
    rows.push({ row: row, state: stateEl, act: act, off: off });
  }

  function counts() {
    var onOk = 0;
    var blocked = 0;
    for (var i = 0; i < total; i += 1) {
      if (!onAt[i] || !results[i]) continue;
      if (results[i].ok) onOk += 1;
      else blocked += 1;
    }
    return { onOk: onOk, blocked: blocked };
  }

  /* What "on" means for a file, in plain words. Tag files (style sheets,
     scripts, pictures), the page font, and the calculator frame are loaded
     from the site by the page. Files the page asks for later get the real
     file when it asks. The page itself and the service worker are only
     checked (this page never loads them), and the calculator's own files are
     loaded by the calculator page. */
  function onText(entry) {
    if (entry.kind === 'worker') return connected() ? 'On - the page uses it for chat and games.' : 'On - checked. This page does not load it.';
    if (entry.kind === 'page') return 'On - checked. This page does not load it.';
    if (entry.kind === 'frame' || entry.kind === 'font' || entry.attach) return 'On - real file from the site';
    if (entry.path && entry.path.indexOf('math-lab/') === 0) return 'On - checked. The calculator page loads it.';
    return 'On - checked. The page asks for it when needed.';
  }

  function renderRow(i) {
    var entry = files[i];
    var r = rows[i];
    r.row.className = 'row';
    r.act.disabled = false;
    r.off.hidden = true;
    if (!onAt[i]) {
      if (entry.kind === 'worker' && connected()) r.state.textContent = 'Off - not checked. The real site still uses it for chat and games.';
      else r.state.textContent = entry.builtin === 'none' ? 'Off - the offline copy does not use it' : 'Off - using the offline copy';
      r.state.className = 'fstate';
      r.act.textContent = 'Turn on';
    } else if (!results[i]) {
      r.state.textContent = 'Turning on...';
      r.state.className = 'fstate on';
      r.act.textContent = 'Wait...';
      r.act.disabled = true;
    } else if (results[i].ok) {
      r.row.className = 'row on';
      r.state.textContent = onText(entry);
      r.state.className = 'fstate ok';
      r.act.textContent = 'Turn off';
    } else {
      r.row.className = 'row blocked';
      r.state.textContent = 'BLOCKED - ' + results[i].why + '. Tell Buffy this file name.';
      r.state.className = 'fstate bad';
      r.act.textContent = 'Try again';
      r.off.hidden = false;
    }
  }

  function renderSummary() {
    if (running) {
      summaryEl.textContent = progressText || 'Turning on files...';
      summaryEl.className = 'summary';
      return;
    }
    var c = counts();
    var blockedNames = [];
    for (var i = 0; i < total; i += 1) {
      if (onAt[i] && results[i] && !results[i].ok) blockedNames.push(files[i].name);
    }
    if (blockedNames.length) {
      summaryEl.textContent = 'Finished. This device blocked ' + blockedNames.length + ' of ' + total + ' files: ' + blockedNames.join(', ') + '. Tell Buffy these file names. The page still works.';
      summaryEl.className = 'summary bad';
    } else if (c.onOk === total) {
      summaryEl.textContent = 'Finished. All ' + total + ' files are on and passed the check. If the page still fails on this device, tell Buffy that too.';
      summaryEl.className = 'summary good';
    } else if (c.onOk > 0) {
      summaryEl.textContent = 'Finished. ' + c.onOk + ' of ' + total + ' files are on and passed the check.';
      summaryEl.className = 'summary good';
    } else {
      summaryEl.textContent = 'All ' + total + ' files are off. The page is using the offline copies.';
      summaryEl.className = 'summary';
    }
  }

  function renderSite() {
    var on = connected();
    siteEl.className = 'site' + (on ? ' on' : '');
    siteState.textContent = on
      ? 'On - uses the real files from the site. Links, chat, sign in, and all buttons work like the main site.'
      : 'Off - the offline copy. Turn on to use the real files from the site and connect like the main site.';
    siteOnBtn.hidden = on;
    siteOffBtn.hidden = !on;
  }

  function updateUi() {
    if (running) {
      pill.textContent = 'Files - loading...';
    } else {
      var c = counts();
      var parts = [];
      if (c.onOk) parts.push(c.onOk + ' on');
      if (c.blocked) parts.push(c.blocked + ' blocked');
      pill.textContent = 'Files' + (parts.length ? ' (' + parts.join(', ') + ')' : '');
    }
    renderSite();
    for (var i = 0; i < total; i += 1) renderRow(i);
    renderSummary();
  }

  function reloadPage() {
    try { location.reload(); } catch (e) {}
  }
  function setConnected(on) {
    try {
      if (on) sessionStorage.setItem(SITE_KEY, '1');
      else sessionStorage.removeItem(SITE_KEY);
    } catch (e) {}
    test.connect = Boolean(on);
  }
  /* "Use the real site": turn every file on and connect like the main site. */
  function siteTurnOn() {
    setConnected(true);
    for (var i = 0; i < total; i += 1) onSet[files[i].url] = true;
    writeOn();
    reloadPage();
  }
  /* Back to the offline copy: disconnect and turn every file off. */
  function siteTurnOff() {
    setConnected(false);
    onSet = {};
    writeOn();
    reloadPage();
  }
  function turnOff(at) {
    delete onSet[files[at].url];
    writeOn();
    reloadPage();
  }
  function turnOn(at) {
    onSet[files[at].url] = true;
    writeOn();
    reloadPage();
  }
  function rowAction(at) {
    if (onAt[at] && !results[at]) return; // still turning on
    if (!onAt[at]) turnOn(at);
    else if (results[at] && results[at].ok) turnOff(at);
    else reloadPage(); // blocked: try again
  }
  pill.addEventListener('click', function () { panel.hidden = !panel.hidden; });
  closeBtn.addEventListener('click', function () { panel.hidden = true; });
  siteOnBtn.addEventListener('click', siteTurnOn);
  siteOffBtn.addEventListener('click', siteTurnOff);
  onAllBtn.addEventListener('click', function () {
    for (var i = 0; i < total; i += 1) onSet[files[i].url] = true;
    writeOn();
    reloadPage();
  });
  offAllBtn.addEventListener('click', function () {
    onSet = {};
    writeOn();
    reloadPage();
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') panel.hidden = true;
  });

  /* ---- checking and loading the turned-on files ---- */
  function siteUrl(entry) {
    return /^https?:\/\//i.test(entry.url) ? entry.url : SITE + entry.url;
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

  /* Downloads the real file with the cache off and compares its size and
     SHA-256, so a block page or another changed reply is caught before the
     file is used. The timer stays on through the whole download. */
  function verifyOnce(entry) {
    // The Font Awesome style sheet is on another site; it is loaded for real
    // with its link, and its bytes are not compared with a local copy.
    if (entry.external) return Promise.resolve({ ok: true });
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
          var result = { ok: true };
          // The page-font style sheet names the page font file; keep its text
          // so it can be used with the offline font while the font file is off.
          if (entry.path === 'study-styles/page-font.css') {
            try { result.text = new TextDecoder('utf-8').decode(buffer); } catch (e) {}
          }
          return done(result);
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
  function verifyBytes(entry) {
    return verifyTry(entry, RETRY_COUNT);
  }
  function verifyTry(entry, left) {
    return verifyOnce(entry).then(function (result) {
      if (result.ok || left <= 0) return result;
      // A wrong HTTP answer (for example a block page) will not change on a
      // second try; a dropped or cut-off download can.
      if (/^the server answered /.test(result.why || '')) return result;
      return pause(RETRY_PAUSE).then(function () { return verifyTry(entry, left - 1); });
    });
  }

  function pause(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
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
        resolve(result);
      }
      function onLoad() { finish({ ok: true }); }
      function onError() { finish({ ok: false, why: 'the request failed' }); }
      target.addEventListener('load', onLoad);
      target.addEventListener('error', onError);
    });
  }

  /* ---- built-in copies (used while a file is off or blocked) ---- */
  function builtinStyle(at) {
    return document.querySelector('style[data-nx-builtin="' + at + '"]');
  }
  function activateBuiltinStyle(at) {
    var node = builtinStyle(at);
    if (!node) return;
    // When the font file itself is turned on and the built-in page-font style
    // sheet stays in use, point its @font-face at the real font on the site.
    if (at === pageFontAt && fontAt !== -1 && onAt[fontAt] && results[fontAt] && results[fontAt].ok) {
      node.textContent = node.textContent.replace(/url\("data:font\/woff2;base64,[^"]*"\)/g, 'url("' + siteUrl(files[fontAt]) + '")');
    }
    node.media = 'all';
  }
  function deactivateBuiltinStyle(at) {
    var node = builtinStyle(at);
    if (node) node.media = 'not all';
  }
  function runBuiltinScript(at) {
    var block = document.querySelector('script[type="text/plain"][data-nx-builtin="' + at + '"]');
    if (!block) return { ok: false, why: 'could not find where to load it' };
    var s = document.createElement('script');
    s.setAttribute('data-nx-builtin-run', String(at));
    s.textContent = block.textContent;
    document.body.appendChild(s);
    return { ok: true };
  }
  function loadBuiltin(at) {
    var entry = files[at];
    if (entry.kind === 'style') {
      activateBuiltinStyle(at);
      return { ok: true };
    }
    if (entry.kind === 'script') return runBuiltinScript(at);
    // A picture already shows its built-in copy; the calculator shows its
    // offline note. Nothing else is needed.
    return { ok: true };
  }

  /* ---- real files, loaded the way the main site loads them ---- */
  function attachRealStyle(at, left) {
    var triesLeft = typeof left === 'number' ? left : RETRY_COUNT;
    var link = document.querySelector('link[data-nx-file="' + at + '"]');
    if (!link) return Promise.resolve({ ok: false, why: 'could not find where to load it' });
    // The page-font style sheet names the page font file. While the font file
    // is off (or blocked), use the real style sheet's text with the offline
    // font copy in place of the site font address, so the site font file is
    // not fetched without being turned on. The offline font copy is inside
    // the built-in page-font style sheet.
    var fontOk = fontAt !== -1 && onAt[fontAt] && results[fontAt] && results[fontAt].ok;
    if (at === pageFontAt && !fontOk) {
      var builtin = builtinStyle(at);
      var css = (results[at] && results[at].text) || (builtin ? builtin.textContent : '');
      var from = builtin ? /url\("(data:font\/woff2;base64,[^"]*)"\)/.exec(builtin.textContent) : null;
      if (css && from) {
        var style = document.createElement('style');
        style.setAttribute('data-nx-real', String(at));
        style.textContent = css.replace(/url\(\s*["']?[^"')]*\.woff2[^"')]*["']?\s*\)/gi, 'url("' + from[1] + '")');
        if (link.parentNode) link.parentNode.insertBefore(style, link);
        else document.head.appendChild(style);
        return Promise.resolve({ ok: true });
      }
    }
    var wait = waitForLoad(link);
    link.href = siteUrl(files[at]);
    return wait.then(function (res) {
      if (res.ok) return res;
      try { link.removeAttribute('href'); } catch (e) {}
      if (triesLeft <= 0) return res;
      return pause(RETRY_PAUSE).then(function () { return attachRealStyle(at, triesLeft - 1); });
    });
  }
  function attachRealScript(at, left) {
    var triesLeft = typeof left === 'number' ? left : RETRY_COUNT;
    var s = document.createElement('script');
    s.setAttribute('data-nx-real', String(at));
    var wait = waitForLoad(s);
    s.src = siteUrl(files[at]);
    document.body.appendChild(s);
    return wait.then(function (res) {
      if (res.ok) return res;
      try { if (s.parentNode) s.parentNode.removeChild(s); } catch (e) {}
      if (triesLeft <= 0) return res;
      return pause(RETRY_PAUSE).then(function () { return attachRealScript(at, triesLeft - 1); });
    });
  }
  function attachRealImage(at, left) {
    var triesLeft = typeof left === 'number' ? left : RETRY_COUNT;
    var img = document.querySelector('img[data-nx-file="' + at + '"]');
    if (!img) return Promise.resolve({ ok: false, why: 'could not find where to load it' });
    var builtinSrc = img.getAttribute('src') || '';
    var wait = waitForLoad(img);
    img.src = siteUrl(files[at]);
    return wait.then(function (res) {
      if (res.ok) return res;
      try { img.setAttribute('src', builtinSrc); } catch (e) {}
      if (triesLeft <= 0) return res;
      return pause(RETRY_PAUSE).then(function () { return attachRealImage(at, triesLeft - 1); });
    });
  }
  function showRealFrame(at) {
    var box = document.querySelector('[data-nx-frame-box="' + at + '"]');
    var tpl = document.querySelector('template[data-nx-frame-tpl="' + at + '"]');
    var note = document.querySelector('[data-nx-frame-note="' + at + '"]');
    if (!box || !tpl || !tpl.content) return false;
    var frame = tpl.content.querySelector('iframe');
    if (!frame) return false;
    var node = document.importNode(frame, true);
    box.appendChild(node);
    if (note) note.style.display = 'none';
    box.style.display = '';
    node.src = siteUrl(files[at]);
    return true;
  }

  function runLoad() {
    onAt = [];
    results = [];
    var onIdx = [];
    for (var i = 0; i < total; i += 1) {
      onAt[i] = Boolean(onSet[files[i].url]);
      if (onAt[i]) onIdx.push(i);
    }
    running = true;
    var checked = 0;
    progressText = onIdx.length
      ? 'Turning on ' + onIdx.length + ' ' + (onIdx.length === 1 ? 'file' : 'files') + '... checking ' + checked + ' of ' + onIdx.length
      : 'Loading the offline copies...';
    updateUi();

    var checks = onIdx.map(function (at) {
      return verifyBytes(files[at]).then(function (res) {
        results[at] = res.ok ? { ok: true, text: res.text } : { ok: false, why: res.why || 'the request failed' };
        checked += 1;
        progressText = 'Turning on ' + onIdx.length + ' ' + (onIdx.length === 1 ? 'file' : 'files') + '... checked ' + checked + ' of ' + onIdx.length;
        updateUi();
        return results[at];
      });
    });

    return Promise.all(checks).then(function () {
      // Only files whose bytes matched are handed to the offline shim as real
      // files; everything else keeps its built-in copy.
      for (var k = 0; k < onIdx.length; k += 1) {
        var at = onIdx[k];
        if (results[at].ok && files[at].path) test.ok[files[at].path] = true;
      }
      // Walk the tag files in page order: built-in copy or real file. The
      // calculator frame is not a tag file of the home page HTML, but it is
      // shown in its place when its file is turned on and matched.
      var attachOrder = [];
      for (var a = 0; a < total; a += 1) {
        if (files[a].attach || files[a].kind === 'frame') attachOrder.push(a);
      }
      function step(pos) {
        if (pos >= attachOrder.length) return Promise.resolve();
        var at = attachOrder[pos];
        var entry = files[at];
        var real = onAt[at] && results[at] && results[at].ok;
        progressText = 'Loading ' + entry.name + '...';
        updateUi();
        if (!real) {
          loadBuiltin(at);
          return Promise.resolve().then(function () { return step(pos + 1); });
        }
        var work;
        if (entry.kind === 'style') work = attachRealStyle(at);
        else if (entry.kind === 'script') work = attachRealScript(at);
        else if (entry.kind === 'image') work = attachRealImage(at);
        else if (entry.kind === 'frame') work = Promise.resolve(showRealFrame(at) ? { ok: true } : { ok: false, why: 'could not find where to load it' });
        else work = Promise.resolve(loadBuiltin(at));
        return work.then(function (res) {
          if (res && res.ok) {
            results[at] = { ok: true };
            if (entry.kind === 'style') deactivateBuiltinStyle(at);
          } else {
            results[at] = { ok: false, why: (res && res.why) || 'the request failed' };
            if (entry.path) delete test.ok[entry.path];
            loadBuiltin(at);
          }
          return step(pos + 1);
        });
      }
      return step(0);
    }).catch(function () {
      // An unexpected error must not leave the menu stuck on "loading".
    }).then(function () {
      running = false;
      updateUi();
    });
  }

  /* ---- start: show the built-in copies, then turn on what is switched on ---- */
  for (var si = 0; si < total; si += 1) {
    if (files[si].attach && files[si].kind === 'style' && files[si].builtin === 'page') activateBuiltinStyle(si);
  }
  if (!total) {
    pill.textContent = 'Files';
    summaryEl.textContent = 'The list of files is empty.';
    updateUi();
    return;
  }
  updateUi();
  runLoad();
})();
