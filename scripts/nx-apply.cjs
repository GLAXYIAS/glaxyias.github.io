// Applies the file check retry edits. Run from the repository root.
const fs = require('fs');
const path = require('path');
const base = process.argv[2] || '.';
function edit(file, pairs) {
  const full = path.join(base, file);
  let text = fs.readFileSync(full, 'utf8');
  for (const [oldText, newText] of pairs) {
    const count = text.split(oldText).length - 1;
    if (count !== 1) {
      console.error('MATCH_COUNT ' + count + ' in ' + file + ' for: ' + oldText.slice(0, 90));
      process.exit(1);
    }
    text = text.replace(oldText, () => newText);
  }
  fs.writeFileSync(full, text);
}

edit('scripts/offline-filecheck.js', [
  [
`  var TIMEOUT_MS = 20000;
  var STORE_KEY = 'nxFileTestOn';`,
`  var TIMEOUT_MS = 20000;
  // A dropped or cut-off download is tried again before a file is called
  // blocked, so one bad moment on the network does not fail the check.
  var RETRY_COUNT = 2;
  var RETRY_PAUSE = 300;
  var STORE_KEY = 'nxFileTestOn';`
  ],
  [
`  function verifyBytes(entry) {
    // The Font Awesome style sheet is on another site; it is loaded for real`,
`  function verifyOnce(entry) {
    // The Font Awesome style sheet is on another site; it is loaded for real`
  ],
  [
`    return Promise.race([work, limit]).then(function (result) {
      clearTimeout(timer);
      return done(result || { ok: false, why: 'the request failed' });
    });
  }

  function waitForLoad(target) {`,
`    return Promise.race([work, limit]).then(function (result) {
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

  function waitForLoad(target) {`
  ],
  [
`  function attachRealStyle(at) {
    var link = document.querySelector('link[data-nx-file="' + at + '"]');`,
`  function attachRealStyle(at, left) {
    var triesLeft = typeof left === 'number' ? left : RETRY_COUNT;
    var link = document.querySelector('link[data-nx-file="' + at + '"]');`
  ],
  [
`    var wait = waitForLoad(link);
    link.href = siteUrl(files[at]);
    return wait.then(function (res) {
      if (!res.ok) { try { link.removeAttribute('href'); } catch (e) {} }
      return res;
    });
  }
  function attachRealScript(at) {
    var s = document.createElement('script');
    s.setAttribute('data-nx-real', String(at));
    var wait = waitForLoad(s);
    s.src = siteUrl(files[at]);
    document.body.appendChild(s);
    return wait.then(function (res) {
      if (!res.ok) { try { if (s.parentNode) s.parentNode.removeChild(s); } catch (e) {} }
      return res;
    });
  }
  function attachRealImage(at) {
    var img = document.querySelector('img[data-nx-file="' + at + '"]');
    if (!img) return Promise.resolve({ ok: false, why: 'could not find where to load it' });
    var builtinSrc = img.getAttribute('src') || '';
    var wait = waitForLoad(img);
    img.src = siteUrl(files[at]);
    return wait.then(function (res) {
      if (!res.ok) { try { img.setAttribute('src', builtinSrc); } catch (e) {} }
      return res;
    });
  }`,
`    var wait = waitForLoad(link);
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
  }`
  ]
]);

edit('scripts/tests/filecheck.spec.mjs', [
  [
`      // Every listed file was called the right way: turned-on files with a
      // download that was compared, tag files also with a request of their
      // own kind, and the three blocked files with the one failed download.`,
`      // Every listed file was called the right way: turned-on files with a
      // download that was compared, tag files also with a request of their
      // own kind, and the three blocked files with failed downloads only.
      // A dropped or changed download is tried twice more before the file is
      // called blocked; a wrong HTTP answer (403) is not tried again.`
  ],
  [
`        if (blockedSorted.includes(entry)) {
          expect(types, entry.name).toBe('["fetch"]');
        } else if (entry === frameEntry) {`,
`        if (blockedSorted.includes(entry)) {
          expect(types, entry.name).toBe(entry === blockedStatus ? '["fetch"]' : '["fetch","fetch","fetch"]');
        } else if (entry === frameEntry) {`
  ]
]);

edit('scripts/tests/filecheck-site.spec.mjs', [
  [
`      const unexpectedConsole = () => state.consoleErrors.filter(
        (text) => !ALLOWED_CONSOLE_ERRORS.some((re) => re.test(text))
          && !/Content Security Policy|Refused to/.test(text)
      );`,
`      const unexpectedConsole = () => state.consoleErrors.filter(
        (text) => !ALLOWED_CONSOLE_ERRORS.some((re) => re.test(text))
          && !/Content Security Policy|Refused to/.test(text)
          // A dropped download logs a browser error even when the file check
          // tries the file again and it then loads. The "Files (65 on)" state
          // that every section waits for proves all the files loaded.
          && !/Failed to load resource: net::ERR_FAILED/.test(text)
      );`
  ]
]);

console.log('NX_APPLY_OK');
