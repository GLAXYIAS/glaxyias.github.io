/* Ad-network blocker and game hosting for the whole site.
 *
 * Served from the site root so it controls every page (a worker under /UBG/JS/ could only control
 * /UBG/JS/). Some games rebuild their page in a fresh document and re-create ad <script> tags there,
 * which an in-page blocker cannot always reach; those requests still pass through this worker.
 * Everything that is not an ad is fetched normally and never cached.
 *
 * Game files live in the nullx-games R2 bucket. A request for /UBG/Games/ is answered from the
 * bucket and handed back as if it came from this site, so a game keeps its address, its saves
 * (localStorage belongs to this site) and the close guard / terms gate below. If the bucket
 * cannot answer, the copy on GitHub Pages is used instead, so a bucket problem never takes a
 * game offline.
 */
var AD_HOSTS = [
  'googlesyndication.com', 'googleadservices.com', 'doubleclick.net', 'googletagmanager.com',
  'google-analytics.com', 'googletagservices.com', 'imasdk.googleapis.com', '2mdn.net',
  'adinplay.com', 'adnplay.com', 'script.ac', 'adthrive.com', 'raptive.com', 'marmalade.tv',
  'taboola.com', 'outbrain.com', 'propellerads.com', 'adsterra.com', 'exoclick.com',
  'juicyads.com', 'popads.net', 'popcash.net', 'onclickads.net', 'monetag.com', 'adcash.com',
  'tsyndicate.com', 'hilltopads.net', 'ezoic.net', 'nitropay.com', 'playwire.com',
  'venatusmedia.com', 'gamemonetize.com', 'gamedistribution.com', 'adnxs.com', 'criteo.com',
  'revcontent.com', 'mgid.com', 'scorecardresearch.com', 'quantserve.com', 'hotjar.com',
  'connect.facebook.net', 'btloader.com', 'confiant.com', 'snigelweb.com', 'freestar.com',
  'pubmatic.com', 'rubiconproject.com', 'poki.com', 'poki-sdk', 'game-cdn.poki.com',
  'crazygames.com', 'sdk.crazygames.com', 'gdsdk.com', 'html5.gamedistribution.com'
];
var AD_PATH = /\/(pagead|adsbygoogle|adserver|ads?\.js|adframe|prebid|popunder|banner-ads?)\b/i;

function isAd(url) {
  var u;
  try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  var host = u.hostname.toLowerCase();
  for (var i = 0; i < AD_HOSTS.length; i++) {
    var d = AD_HOSTS[i];
    if (host === d || host.slice(-(d.length + 1)) === '.' + d) return true;
  }
  return u.hostname === self.location.hostname && AD_PATH.test(u.pathname);
}

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });


/* ---- Games hosted in the R2 bucket ---------------------------------------
 * The bucket keeps the same paths the site uses (Games/<folder>/...), so a
 * game's relative asset links keep working without any edits to the game.
 * /UBG/Games/GameSaveData/ is site code used by the dashboard and settings pages,
 * not a game, so it stays on GitHub Pages.
 *
 * Game HTML is cached for 5 minutes and everything else for an hour. A longer
 * time would be faster, but a game fixed under the same file names would then
 * keep showing the old copy for days.
 */
var GAMES_BUCKET = 'https://pub-73e000427ec547d69dd99e78cd74442e.r2.dev';
var GAMES_FROM_BUCKET = true;

/* The site lives under /UBG/ on GitHub Pages. This worker's scope is that
 * folder, so requests carry the /UBG prefix while the R2 bucket keeps the
 * original paths (Games/<folder>/...). The prefix is removed before a
 * bucket key is built and put back by the folder redirect below. */
var SITE_BASE = '/UBG';

function sitePath(pathname) {
  if (pathname === SITE_BASE) return '/';
  if (pathname.indexOf(SITE_BASE + '/') === 0) return pathname.slice(SITE_BASE.length);
  return pathname;
}

function isGameUrl(url) {
  try {
    var u = new URL(url);
    if (u.origin !== self.location.origin) return false;
    if (u.pathname.indexOf('/UBG/Games/') !== 0) return false;
    if (u.pathname.indexOf('/UBG/Games/GameSaveData/') === 0) return false;
    return true;
  } catch (e) {
    return false;
  }
}

/* ---- Account wall for game pages -----------------------------------------
 * The site's sign-in gate writes a timestamp into this Cache API marker only
 * after Supabase confirms a real session. A worker cannot read localStorage,
 * and browsers hide cookies from its requests, so Cache API is the shared
 * signal. Cache missing means this browser has no gate data (or storage is
 * blocked), and games keep working; an existing cache with no fresh marker
 * means the visitor has not signed in, so the game page is sent to the gate.
 */
var AUTH_CACHE = 'nx-auth-gate-v1';
var AUTH_MARKER = '/__nx_auth_marker__';
var AUTH_MAX_AGE = 2 * 60 * 60 * 1000;

function hasFreshAccountMarker() {
  if (typeof caches === 'undefined') return Promise.resolve(true);
  var key = new URL(AUTH_MARKER, self.location.origin).href;
  return caches.has(AUTH_CACHE).then(function (exists) {
    if (!exists) return true;
    return caches.open(AUTH_CACHE).then(function (cache) {
      return cache.match(key);
    }).then(function (hit) {
      if (!hit) return false;
      return hit.text().then(function (value) {
        var written = Number(value);
        if (!isFinite(written) || written <= 0) return false;
        var age = Date.now() - written;
        return age >= 0 && age < AUTH_MAX_AGE;
      });
    });
  }).catch(function () { return true; });
}

function guardGameAccount(request) {
  return hasFreshAccountMarker().then(function (allowed) {
    if (allowed) return guardGamePage(request);
    var url = new URL(request.url);
    var next = url.pathname + url.search;
    var target = new URL(
      '/UBG/?nxauth=required&next=' + encodeURIComponent(next),
      self.location.origin
    ).href;
    return Response.redirect(target, 302);
  });
}

/* R2 stores objects by exact key and does not turn a directory into index.html,
 * so a game opened as /UBG/Games/<folder>/ is asked for as <folder>/index.html here.
 */
function bucketPath(pathname) {
  if (pathname.charAt(pathname.length - 1) === '/') return pathname + 'index.html';
  return pathname;
}

function looksLikeFile(pathname) {
  return /\.[a-z0-9]{1,8}$/i.test(pathname);
}

function withSiteCache(response) {
  if (!response.ok || response.status === 206 || response.status === 304) return response;
  var headers = new Headers(response.headers);
  var type = headers.get('content-type') || '';
  headers.set('Cache-Control', /text\/html/i.test(type) ? 'public, max-age=300' : 'public, max-age=3600');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: headers
  });
}

function bucketFetch(request) {
  var u = new URL(request.url);
  var headers = new Headers();
  var range = request.headers.get('range');
  if (range) headers.set('Range', range);
  var ifRange = request.headers.get('if-range');
  if (ifRange) headers.set('If-Range', ifRange);
  var etag = request.headers.get('if-none-match');
  if (etag) headers.set('If-None-Match', etag);

  /* r2.dev answers a burst of requests with 403 instead of the file. A game
   * opens dozens of assets at once, so a single try loses some of them; try
   * again a couple of times before telling the page the file is gone. */
  function ask(path) {
    var tries = 0;
    function once() {
      return fetch(GAMES_BUCKET + path + u.search, {
        method: request.method,
        headers: headers,
        mode: 'cors',
        credentials: 'omit',
        redirect: 'follow'
      }).then(function (response) {
        if (response.ok || response.status === 304 || response.status === 404 || tries >= 2) return response;
        tries += 1;
        return new Promise(function (resolve) { setTimeout(resolve, 150 * tries); }).then(once);
      });
    }
    return once();
  }

  var site = sitePath(u.pathname);
  var wanted = bucketPath(site);
  return ask(wanted).then(function (response) {
    /* An old folder link without the trailing slash: redirect the way GitHub
     * Pages does, so the game's relative asset links resolve correctly. */
    if (response.status === 404 && wanted === site && !looksLikeFile(site)) {
      return Response.redirect(u.origin + u.pathname + '/' + u.search, 301);
    }
    return response;
  }).then(function (response) {
    /* A redirect must reach the browser untouched, not be treated as a miss. */
    if (response.status >= 300 && response.status < 400) return response;
    /* A missing or broken bucket object falls back to the GitHub Pages copy. */
    if (!response.ok && response.status !== 304) return localOrCdn(request);
    return withSiteCache(response);
  }).catch(function () {
    return localOrCdn(request);
  });
}

/* Some mirrored files were never copied into R2 or this repository (Ruffle and
 * several Unity builds are examples). Their /UBG/Games/_dl/ path still starts with
 * the original CDN host, so that host is the last place to try before giving up.
 * This also keeps working files off R2, which is cheaper.
 */
function mirrorCdnFallback(request) {
  var u = new URL(request.url);
  var prefix = '/UBG/Games/_dl/';
  if (u.pathname.indexOf(prefix) !== 0) return null;
  var rest = u.pathname.slice(prefix.length);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(rest)) return null;
  var headers = new Headers();
  var range = request.headers.get('range');
  if (range) headers.set('Range', range);
  var ifRange = request.headers.get('if-range');
  if (ifRange) headers.set('If-Range', ifRange);
  var method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  return fetch('https://' + rest + u.search, {
    method: method,
    headers: headers,
    mode: 'cors',
    credentials: 'omit',
    redirect: 'follow'
  }).then(function (response) {
    return response.ok ? response : null;
  }).catch(function () {
    return null;
  });
}

function localOrCdn(request) {
  return fetch(request).then(function (local) {
    if (local.ok || local.status === 304) return local;
    var cdn = mirrorCdnFallback(request);
    return cdn ? cdn.then(function (response) { return response || local; }) : local;
  });
}

/* Every game page now lives in this repository, so a page is answered by
 * GitHub Pages and the bucket is only the backup copy. The shared asset
 * mirror under /UBG/Games/_dl/ is far too big for the site, so those files still
 * come from the bucket first and fall back to the repository copy.
 */
function isBucketAsset(pathname) {
  return pathname === '/UBG/Games/_dl' || pathname.indexOf('/UBG/Games/_dl/') === 0;
}

function localFirst(request) {
  /* Game pages are 32 KB and change with every deploy. A navigation asks the
   * network for the current page instead of replaying a ten-minute-old copy,
   * so a fix shows up on the first reload; other files keep their cache. */
  var options;
  if (request.mode === 'navigate') options = { cache: 'no-store' };
  return fetch(request, options).then(function (response) {
    if (response.ok || response.status === 304) return response;
    if (response.status >= 300 && response.status < 400) return response;
    /* A missing file or a temporary GitHub Pages error still comes from the bucket. */
    return bucketFetch(request);
  });
}

/* Large Class of '09 media comes from raw GitHub; small runtime files stay in R2.
 * raw GitHub hides Content-Range on cross-origin reads, which breaks video, so
 * never send Range and return one full 200 response with the right file type. */
var RAW_SLUGS = {"class-of-09": 1, "the-re-up": 1, "the-flip-side": 1};
var RAW_BASE = "https://raw.githubusercontent.com/GLAXYIAS/class-of-09s/main/";
var RAW_TYPES = {webm: "video/webm", mp4: "video/mp4", ogv: "video/ogg", mkv: "video/x-matroska",
  mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml"};
function rawMediaUrl(url) {
  try {
    var u = new URL(url);
    if (u.origin !== self.location.origin) return null;
    var m = /^\/UBG\/Games\/([a-z0-9-]+)\/(game\/.+)$/.exec(decodeURIComponent(u.pathname));
    if (!m || !Object.prototype.hasOwnProperty.call(RAW_SLUGS, m[1])) return null;
    return RAW_BASE + m[1] + "/" + m[2].split("/").map(encodeURIComponent).join("/") + u.search;
  } catch (e) { return null; }
}
function rawMediaFetch(request, raw) {
  return fetch(raw, {method: request.method === "HEAD" ? "HEAD" : "GET", mode: "cors", credentials: "omit"}).then(function (r) {
    if (!r.ok) return localFirst(request);
    var ext = "";
    try { ext = (new URL(raw).pathname.split(".").pop() || "").toLowerCase(); } catch (e) {}
    var type = RAW_TYPES[ext];
    if (!type) return withSiteCache(r);
    var h = new Headers(r.headers);
    h.set("content-type", type);
    return withSiteCache(new Response(r.body, {status: r.status, statusText: r.statusText, headers: h}));
  }).catch(function () { return localFirst(request); });
}
function gameResponse(request) {
  if (!GAMES_FROM_BUCKET || !isGameUrl(request.url)) return fetch(request);
  var raw = rawMediaUrl(request.url);
  if (raw) return rawMediaFetch(request, raw);
  if (isBucketAsset(new URL(request.url).pathname)) return bucketFetch(request);
  return localFirst(request);
}


/* ---- Game close guard -----------------------------------------------------
 * Pages under /UBG/Games/ are game pages, so add the small guard script to their
 * HTML. It asks the browser to confirm before a game tab is closed. Games that
 * open in the site's about:blank game tab are handled on the home page itself;
 * this covers games opened directly. Any failure returns the page untouched.
 *
 * The tag uses the full site address, not a root path. Some game pages carry a
 * <base href> pointing at a CDN, which would send a root-path script to the
 * CDN and leave the game without the warning.
 */
var CLOSE_GUARD_TAG = '<script src="' + self.location.origin + '/UBG/JS/nx-close-guard.js?v=20261208all2"></script>';
var TOS_GATE_TAG = '<script src="' + self.location.origin + '/UBG/JS/tos-gate.js?v=20261202gate1" defer></script>';

function injectCloseGuard(html) {
  var add = '';
  if (html.indexOf('nx-close-guard.js') === -1) add += CLOSE_GUARD_TAG;
  if (html.indexOf('tos-gate.js') === -1) add += TOS_GATE_TAG;
  if (!add) return html;
  var at = html.search(/<\/head\s*>/i);
  if (at !== -1) return html.slice(0, at) + add + html.slice(at);
  at = html.search(/<body[^>]*>/i);
  if (at !== -1) {
    var end = html.indexOf('>', at);
    if (end !== -1) return html.slice(0, end + 1) + add + html.slice(end + 1);
  }
  /* A page with neither tag: add after the doctype, never before it, or the
   * browser drops into quirks mode and lays the game out differently. */
  var doctype = html.match(/^\s*<!doctype[^>]*>/i);
  if (doctype) return html.slice(0, doctype[0].length) + add + html.slice(doctype[0].length);
  return add + html;
}

function guardGamePage(request) {
  return gameResponse(request).then(function (response) {
    var copy = response.clone();
    try {
      var type = response.headers.get('content-type') || '';
      if (!response.ok || !/text\/html/i.test(type)) return response;
      return response.text().then(function (html) {
        var next = injectCloseGuard(html);
        // The body changed, so the bucket's validators must not travel with it.
        // content-length/content-encoding already describe the old body too.
        var headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');
        headers.delete('etag');
        headers.delete('last-modified');
        headers.delete('content-md5');
        return new Response(next, {
          status: response.status,
          statusText: response.statusText,
          headers: headers
        });
      }).catch(function () {
        return copy;
      });
    } catch (e) {
      return copy;
    }
  });
}

/* ---- Game sites outside /UBG/Games/ ------------------------------------------
 * Eaglercraft, Veck and Bitcoin Clicker are published as separate GitHub
 * Pages projects under this address, so their HTML never passes through the
 * /UBG/Games/ branch. Add only the close guard to those pages.
 *
 * Two of those pages are tens of megabytes of inlined game data, so the page
 * is not copied into a string. The stream is passed through until the first
 * </head> and the small tag is inserted there.
 */
var EXTRA_GAME_PATH = /^\/(?:eagler-forge|eaglercraft[a-z0-9-]*|veck\.io|Bitcoin-clicker)(?:\/|$)/i;

function isExtraGameUrl(url) {
  try {
    var u = new URL(url);
    return u.origin === self.location.origin && EXTRA_GAME_PATH.test(u.pathname);
  } catch (e) {
    return false;
  }
}

function injectGuardStream(body) {
  var reader = body.getReader();
  var encoder = new TextEncoder();
  var tag = encoder.encode(CLOSE_GUARD_TAG);
  var head = encoder.encode('<head');
  var close = encoder.encode('>');
  var pending = new Uint8Array(0);
  var seen = 0;
  var inserted = false;
  var lastResort = false;
  var headAt = -1;

  function find(buf, needle, from) {
    var last = buf.length - needle.length;
    outer:
    for (var i = from || 0; i <= last; i++) {
      for (var j = 0; j < needle.length; j++) {
        if (buf[i + j] !== needle[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  /* Read only when the page is ready for more. The old version read as fast
     as the network could send, which held a whole 70 MB game in memory. */
  return new ReadableStream({
    pull: function (controller) {
      return reader.read().then(function (step) {
        if (step.done) {
          if (!inserted) {
            if (pending.length) controller.enqueue(pending);
            controller.enqueue(tag);
            inserted = true;
          } else if (lastResort) {
            controller.enqueue(tag);
            lastResort = false;
          }
          controller.close();
          return;
        }
        if (inserted) {
          controller.enqueue(step.value);
          return;
        }
        var chunk = step.value;
        seen += chunk.length;
        var merged = new Uint8Array(pending.length + chunk.length);
        merged.set(pending, 0);
        merged.set(chunk, pending.length);
        pending = new Uint8Array(0);

        if (headAt === -1) headAt = find(merged, head);
        if (headAt !== -1) {
          var at = find(merged, close, headAt + head.length);
          if (at !== -1) {
            /* Put the guard just after <head>, before a page's huge inline
               game script, so it starts even on the 70 MB clients. */
            controller.enqueue(merged.subarray(0, at + 1));
            controller.enqueue(tag);
            controller.enqueue(merged.subarray(at + 1));
            inserted = true;
            return;
          }
          /* Keep the opening tag until its closing '>' arrives. */
          if (headAt > 0) controller.enqueue(merged.subarray(0, headAt));
          pending = merged.slice(headAt);
          headAt = 0;
          if (pending.length > 64 * 1024) {
            controller.enqueue(pending);
            pending = new Uint8Array(0);
            inserted = true;
          }
          return;
        }
        /* Keep the possible start of a split <head, release the rest. */
        var keep = Math.min(merged.length, head.length - 1);
        if (merged.length > keep) controller.enqueue(merged.subarray(0, merged.length - keep));
        pending = merged.slice(merged.length - keep);
        if (seen > 2 * 1024 * 1024) {
          /* No head in the first 2 MB: give the page back as it came. */
          if (pending.length) controller.enqueue(pending);
          pending = new Uint8Array(0);
          inserted = true;
          lastResort = true;
        }
      }).catch(function (error) {
        controller.error(error);
      });
    },
    cancel: function (reason) {
      try { reader.cancel(reason); } catch (e) {}
    }
  });
}

function guardExtraGamePage(request) {
  return fetch(request).then(function (response) {
    var type = response.headers.get('content-type') || '';
    if (!response.ok || !/text\/html/i.test(type) || !response.body) return response;
    var headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    headers.delete('etag');
    headers.delete('last-modified');
    headers.delete('content-md5');
    return new Response(injectGuardStream(response.body), {
      status: response.status,
      statusText: response.statusText,
      headers: headers
    });
  }).catch(function () {
    return new Response('The game could not load. Check your connection and try again.', {
      status: 502,
      headers: { 'content-type': 'text/plain; charset=utf-8' }
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method === 'GET' && request.mode === 'navigate' && isGameUrl(request.url)) {
    event.respondWith(guardGameAccount(request));
    return;
  }
  if ((request.method === 'GET' || request.method === 'HEAD') && isGameUrl(request.url)) {
    event.respondWith(gameResponse(request));
    return;
  }
  if (request.method === 'GET' && request.mode === 'navigate' && isExtraGameUrl(request.url)) {
    event.respondWith(guardExtraGamePage(request));
    return;
  }
  if (request.method !== 'GET' || !isAd(request.url)) return;
  var type = request.destination || '';
  var body = type === 'script' ? '/* blocked ad script */' : '';
  event.respondWith(new Response(body, {
    status: 200,
    headers: { 'content-type': type === 'script' ? 'text/javascript' : 'text/plain' }
  }));
});
