# glaxyias.github.io

The Null X site: https://glaxyias.github.io/h/main.html (no `/UBG` at the
end). The main page lives at `/h/main.html`; https://glaxyias.github.io/ and
the old `/h/` address send the browser there at once.

The readable HTML, CSS, and JavaScript files in this repository are the
development source. They are never rewritten by the build. The deployable copy
is generated into `dist/` and published by GitHub Actions. Jekyll is not used.

## Build the production site

You need Node.js 20 or newer (tested with 24.22.1) and Python 3 (tested with
3.12). The build uses the pinned versions in `package-lock.json` and the pinned
Python font tools below.

```bash
npm ci
python3 -m venv .venv
.venv/bin/pip install 'fonttools==4.69.1' 'brotli==1.2.1'
PYTHON=.venv/bin/python npm run build
```

On Windows, use `.venv\Scripts\python.exe` as the value of `PYTHON`.

The build reads the source tree and writes only to `dist/`. It:

1. Copies the site into `dist/` and leaves every source file untouched. The
   main page (source `main.html`) is written to `dist/h/main.html` with its
   local references made root-based, and small redirect pages at
   `dist/index.html`, `dist/main.html`, and `dist/h/index.html` send the
   browser to `/h/main.html` at once (keeping any query string and `#hash`).
2. Minifies and obfuscates the first-party JavaScript files. Scripts under
   300 bytes, and tiny inline scripts, are minified only because obfuscating
   trivial code adds overhead without hiding anything useful. The two embedded
   vendor runtimes (`virtual-lab/study-runtime.min.js` and
   `virtual-lab/compression/extract7z.js`) are minified only, because stronger
   obfuscation can break Emscripten and EmulatorJS internals.
3. Bundles three consecutive shared home/settings scripts into
   `nx-build/js/ui-core.<hash>.js` and the two save/progress scripts into
   `nx-build/js/save-core.<hash>.js`. Tags are rewritten only where the files
   appear back-to-back and self-contained; individual files stay in `dist/`
   for legacy paths and dynamic loaders.
4. Minifies and obfuscates inline `<script>` blocks and minifies inline
   `<style>` blocks in every HTML page. Third-party embedded runtimes that are
   already minified are left as they are. The old host-lock script on the
   main page has invalid syntax in the source, so browsers never ran it; the build
   drops that dead block from `dist/` and the production gate below replaces
   it. The source file is not changed.
5. Runs `font-tools/page-font.py` on `dist/` to build the glyph-remapped
   `typefaces/study-text.woff2` font and wrap body text in it.
6. Minifies every CSS file and bundles consecutive local stylesheet links per
   page into content-hashed `nx-build/css/bundle.<hash>.css` files. The font
   stylesheet and the two stylesheets that page scripts look up by file name
   stay separate. Original CSS files stay in `dist/` for dynamic loads.
7. Runs `page-scripts/pack-pages.py --root dist` to pack the public pages.
8. Adds the production host gate at the top of every HTML page in `dist/`.
9. Writes `version.json` and runs the static checks (packed pages, local
   script, stylesheet, image, media, frame, and icon paths, CSS URLs, domain
   gate, no source maps).

`dist/` is disposable and git-ignored. Never edit files in `dist/`; edit the
source files at the repository root and rebuild.

### Reproducible output

The same source, locked dependencies, and commit timestamp produce the same
`dist/` bytes. Obfuscation uses a fixed seed, page packing derives each page
key from its content and path instead of random bytes, and `version.json` is
taken from `SOURCE_DATE_EPOCH` (or the latest git commit time) instead of the
current clock. `SOURCE_DATE_EPOCH=1798240000 PYTHON=.venv/bin/python npm run build`
lets you pin the version stamp for a byte-for-byte comparison between two
builds.

## Local preview of the production build

The normal production build only allows `glaxyias.github.io`. If you serve
`dist/` from localhost or another host, the page shows:

> L bozo. The code only works on my site.

To try the production build locally, make a preview build. Preview mode adds
`localhost`, `127.0.0.1`, `[::1]`, `::1`, and any comma-separated hostnames in
`NX_PREVIEW_HOSTS` to the gate. Do not deploy a preview build. The gate is a
JavaScript check: with JavaScript disabled, the site cannot run and a packed
page only shows its static placeholder.

```bash
PYTHON=.venv/bin/python NX_PREVIEW_HOSTS=my-preview.example npm run build:preview
python3 -m http.server 3000 --directory dist
# open http://localhost:3000/
```

The source files at the repository root have no production gate, so normal
local development keeps working: for example run
`python3 -m http.server --directory .` and open
`http://localhost:8000/main.html` (there is no source `index.html`; the build
creates the redirect pages).

## Browser smoke tests

The Playwright tests in `scripts/tests/` load the built site from `dist/`
through `scripts/serve-dist.mjs`, a small static server that behaves like
GitHub Pages (clean directory URLs, `.html` fallbacks, and the built `404.html`
for missing paths with a real 404 status). They live under `scripts/` so the
production build never copies them into `dist/`. `scripts/tests/smoke.spec.mjs`
checks:

- the site root (`/` and `/index.html`), `/main.html`, and the old `/h/`
  address send the browser to `/h/main.html` and keep the query string and
  `#hash` (and reach it with JavaScript off);
- the home page at `/h/main.html` loads with its fonts, icons, and app scripts;
- the System News modal, command palette, background picker, filters dialog,
  Library/Home switch, and small-screen menu open and close;
- the service worker activates and controls the page after a reload;
- the preferences motion toggle saves to `localStorage` and survives a reload;
- the math lab calculator evaluates input (Pyodide loads from its CDN);
- the whiteboard page renders cards, 13 secondary pages load, the legacy
  page aliases redirect to their current pages, signed-out profile and
  sign-in pages redirect home, and unknown URLs return the built 404 page
  with status 404;
- the known pre-existing 404s stay allowlisted (`scripts/tests/helpers.mjs`):
  `activities/planet-notes` (`script.js`, `styles.css`, `favicon.ico`),
  `activities/study-desktop` (`/style.css`, the missing `/uv/sw.js` service
  worker, and the original page's script errors), missing
  `/study-groups/student-pass.js` and `/lessons/book-covers/*` files.

The tests never open game URLs, so the service worker and its game downloads
from the storage bucket are not exercised by the smoke run.

`scripts/tests/offline.spec.mjs` has four tests,
`scripts/tests/filecheck.spec.mjs` has the fifth, and
`scripts/tests/filecheck-site.spec.mjs` has the sixth (they use the small
shared helpers in `scripts/tests/offline-helpers.mjs`). The first opens
`dist-offline/index.html` from `file://`, aborts anything that is not the local
file or an embedded `data:` URL, and checks the same kind of home page loading
and interactions plus that no network request is made. The second serves only
that one file over `http://127.0.0.1` (every other path returns 404, like
`https://glaeesas.github.io/`), clicks the controls that lead to other pages,
and checks that they show the offline note without navigating or making a
network request. The third answers full-site game requests locally and checks
that game cards open the game page on `https://glaxyias.github.io/`, that
cards opened directly by page scripts do the same, that games with their own
full address keep it, that a saved "player frame" setting does not block the
open, and that early access games still show the member notice on the offline
page. The fourth serves the offline file at `https://glaxyias.github.io/offline.html`
and answers save-server requests locally. It checks that a clean load makes
no request, that Import Save and Export Save on another host hand off to the
offline page on `https://glaxyias.github.io/` and run there, that Import Save
loads the cloud copy into the browser storage the games use, that Export Save
uploads the saves under the same name, and that any other outside address is
still refused. The fifth opens
`https://glaxyias.github.io/offline.html?filecheck=1`, checks that it moves to
`https://glaxyias.github.io/file-check.html`, and answers every file request
itself. That page is the offline home page itself (the same built-in copies
and offline shim) with a Files button instead of a load bar. It checks that
the page opens with every file off, works like the offline page, and requests
nothing; that the Files menu lists every file and its state; that "Turn on"
for a style sheet or a once-embedded file reloads the page, downloads the
real file from `https://glaxyias.github.io/`, compares it, and then lets the
page use the real file (a style sheet link, a script tag, a picture, the
font, the calculator frame, or a request passed to the site) in place of the
built-in copy with no other file requested; that "Turn off" puts the built-in
copy back with no request; that "Turn on all" with a blocking device (a
failed request, a block page with the same number of other bytes, and an
error status) turns on all but 3 files, names the 3 blocked files, keeps
their built-in copies, and leaves a working page; that "Turn off" on a
blocked file removes it from the list, and "Turn off all" puts every built-in
copy back with no request. It also checks that the same address without
`filecheck` is the normal offline page with no Files button, no bar, and no
file requests. The sixth answers every outside request locally and checks
the "Use the real site" switch at the top of the Files menu: while it is off
the page makes no request and `fetch`/XHR are refused; turning it on checks
all 65 files, connects the page (the site worker `/study-helper.js` is
registered and takes control, the weather, network-status and call-server
requests go through the page's own scripts, Font Awesome loads from cdnjs),
and makes the main-site buttons work (Settings opens the real settings page,
Profile opens its panel, Calculator shows the real calculator frame, Tools
shows its panel, Premium and Polls links open those pages, Communications
opens the sign-in page for a guest and the chat room through the site worker
for a chat name); turning it off returns to the offline copy, blocks
requests again, and shows the offline note on links.

Playwright is a test-only tool and is not part of the site build, so it is not
listed in `package.json`. The deploy workflow installs the exact pinned runner
`@playwright/test@1.66.1` with `npm install --no-save --no-package-lock`.

```bash
npm ci
npm install --no-save --no-package-lock @playwright/test@1.66.1   # once per checkout
npx playwright install --with-deps chromium   # once per machine (root needed for the system packages)
PYTHON=.venv/bin/python npm run build:preview
npm run test:smoke
```

`npm run test:smoke` rebuilds `dist-offline/` from the current `dist/` and then
runs every spec in `scripts/tests/` with `scripts/playwright.config.mjs` (the
smoke spec, `offline.spec.mjs`, `filecheck.spec.mjs`, and
`filecheck-site.spec.mjs`). Run a single spec with
`npx playwright test --config scripts/playwright.config.mjs scripts/tests/smoke.spec.mjs`
(or `scripts/tests/offline.spec.mjs`, `scripts/tests/filecheck.spec.mjs`, or
`scripts/tests/filecheck-site.spec.mjs`).

## Offline single-file copy

`npm run build:offline` reads `dist/h/main.html` (the main page; preview or
production) and writes `dist-offline/index.html`: the home page as one
self-contained file of about 4.5 MiB that opens from `file://`, a USB stick,
or any static host with no network access.

- The packed payload is unpacked in the build; the host gate and page packer
  are not included.
- Every local script, stylesheet, font, and picture is inlined. Font Awesome
  6.4.0 CSS and its woff2 fonts are downloaded from pinned cdnjs URLs (cached
  in the system temp folder, with retries), verified by SHA-256, and inlined.
- The math lab calculator iframe needs Pyodide from a CDN, so it is replaced
  by a note with a link to the online calculator.
- A small runtime shim (`scripts/offline-shim.js`) serves the helper scripts,
  JSON files, and pictures the home page normally loads later (emoji icons,
  crosshair styles, tab launcher, study plans, `version.json`, background
  previews) from embedded copies, turns missing game-cover pictures into a
  neutral placeholder, and blocks every other network request. The only
  outside requests the page may still make are the site's save server's
  `/load` and `/save` calls (`https://apithingy.jlsniperelite4.workers.dev`),
  so the Cloud Sync Import Save and Export Save buttons work as they do on the
  full site.
- A `Content-Security-Policy` meta tag allows only inline scripts/styles,
  `data:` URLs, and connections to those two save-server paths, and blocks
  every other connection as a second guard.
- Home, Library, Favorites, and the on-page dialogs and menus work offline.
  Links and sidebar buttons that open other pages (Settings, Premium, Polls,
  Tools, Communications, Calculator) show a short note that the offline copy
  has the home page only instead of opening a missing page. Links to other
  websites still open normally.
- Game cards do not open a missing page on the copy's host. Each game launch
  goes to its full-site address on `https://glaxyias.github.io/`, where the
  site's service worker loads the game files from the
  `GLAXYIAS/nullx-games` GitHub repository first and from the Cloudflare R2
  bucket when the repository does not have a file. Games that already have a
  full address (Eaglercraft and Veck.io on this site, Super Star Car on
  `glaeesas.github.io`) or on another site keep that address. A saved
  "player frame" choice in Settings is paused for the launch, because the
  offline copy blocks frames, so games always open directly. Playing a game
  needs internet; the offline file itself still makes no network request
  until a game is opened or a Save button is pressed.
- The weather widget shows its offline state. Cloud Sync behaves like the
  full site. On https://glaxyias.github.io/offline.html the Import Save and
  Export Save buttons call the save server (internet needed) against the
  same browser storage the games use. On a copy opened from `file://` or
  another host such as https://glaeesas.github.io/, those two buttons open
  https://glaxyias.github.io/offline.html and run the same action there,
  because the games open on `glaxyias.github.io` and read their saves from
  that site's storage; the address in the bar changes to the full site.
  Automatic sync stays off because sign-in is off on the full site too.
  Nothing is requested until a Save button or a game is used.
  Service-worker registration is blocked, and any old root service worker
  left on the host is unregistered (the main site's `/study-helper.js`
  worker is kept).
- File test page for a device that blocks the full site: open
  https://glaxyias.github.io/offline.html?filecheck (or add `?filecheck` to
  a downloaded copy). The offline page sends the browser to
  https://glaxyias.github.io/file-check.html, a page written next to the
  offline file by `npm run build:offline` and deployed at `/file-check.html`.
  It is the offline home page itself: the same built-in style sheets,
  scripts, pictures, font, frame note, and offline shim, so it works at start
  and makes no file request. A small "Files" button opens a menu that lists
  every file the home page uses and says, for each one, whether the page is
  using the offline copy or the real file. "Turn on" makes the page use the
  real file from https://glaxyias.github.io/ the way the main site does: the
  page reloads, downloads the file with the cache off, compares it with the
  real file (size and SHA-256), and only then lets the page load it for real
  (a style sheet link, a script tag, a picture, the font, the calculator
  frame; for files the offline shim keeps embedded, the page's own request
  goes to the site instead of the embedded copy). "Turn off" puts the
  built-in copy back. "Turn on all" turns on every real file at once, and
  "Turn off all" turns them all off again. A file is marked BLOCKED when its
  download failed, got an error status, or got other bytes (for example a
  block page); the page then names it in the menu, keeps using its built-in
  copy, and still works. Font Awesome on cdnjs is loaded for real, as the
  home page does, but from another site, so its bytes are not compared. The
  service-worker file `/study-helper.js` is downloaded and compared only;
  worker registration stays off. The top of the Files menu has a "Use the
  real site" switch. "Turn on" under it turns all 65 files on, turns worker
  registration back on, and reloads the page connected: the page then uses
  the real files and also lets its own requests and links go through, so it
  works like the main site (the site worker `/study-helper.js` registers and
  takes control, chat opens through that worker, and the site's own server
  requests, settings, profile, calculator, links, and buttons work). On the
  live main site the Settings button opens an empty panel and the Calculator
  button does nothing, so while connected these two open the real settings
  page and the real calculator frame, and Tools shows its own panel instead
  of the missing-file error. "Turn off" under it turns all files off and
  reloads the plain offline copy. file-check.html has its own security policy
  that allows the site's files and network use while connected; a normal
  open without `filecheck` is the offline page with its strict policy, no
  Files button, and no file-check request.

The deploy workflow builds the offline file from the strict production
`dist/`, copies it to `dist/offline.html` (served at
https://glaxyias.github.io/offline.html), copies its `file-check.html` page to
`dist/file-check.html`, and uploads them with the rest of the site. The
workflow in the `glaeesas/glaeesas.github.io` repository downloads that one
file and deploys it as the only file (`index.html`) on
https://glaeesas.github.io/.

## Deploy the production build

Push to `main`, or open **Actions → Deploy the Null X site to Pages → Run
workflow**. The workflow:

1. Checks out the source on Ubuntu 24.04 using pinned action commits.
2. Installs Node 24.22.1, Python 3.12.16, the pinned npm packages, the
   pinned font tools, and the pinned Playwright test runner
   (`@playwright/test@1.66.1`) with Chromium.
3. Builds a preview `dist/` (`npm run build:preview`) and runs the Playwright
   smoke tests (including the offline single-file test). A failing test stops
   the deploy.
4. Runs `npm run build` with `PYTHON` pointing at the font-tools virtualenv and
   `SOURCE_DATE_EPOCH` set to the commit time. This builds the strict
   production `dist/` (only `glaxyias.github.io` is allowed).
5. Removes the preview test output, runs `npm run build:offline` on the strict
   `dist/`, and copies the result to `dist/offline.html` and the file check
   page to `dist/file-check.html`.
6. Uploads `dist/` with `actions/upload-pages-artifact` and publishes it with
   `actions/deploy-pages`.

GitHub Pages must keep **Settings → Pages → Build and deployment → Source =
GitHub Actions**. No backend, custom server, or paid hosting is needed. All
existing relative asset paths are kept working. The main page is served at
https://glaxyias.github.io/h/main.html, and the site root
https://glaxyias.github.io/ and the old /h/ address send the browser there at
once.

You can also build by hand and push the generated files to any static host
that serves the site at the domain root, but `dist/` is normally only an
artifact and is not committed.

## What the protection does and does not do

The production build makes casual inspection harder: JavaScript is minified
and obfuscated with encoded string arrays and control-flow flattening, CSS is
minified and bundled, page HTML is packed, and prose uses a generated glyph
font. This is deterrence, not real security. Anyone who receives browser code
can still run it, inspect it, and read the readable source in this repository.
The host gate blocks unsupported hosts in the browser with the message above,
but a copy can be edited to remove it. Do not store secrets, passwords, or
private keys in front-end files.

Old `/UBG` links on the previous host open the site at its new address.

## Known existing issues (not introduced by the build)

- `activities/planet-notes/index.html` references `script.js`, `styles.css`,
  and `favicon.ico`, which are not in the repository. The build allows only
  those three missing files on that page.
- `activities/study-desktop/index.html` requests a missing `/style.css` and
  logs a failed service-worker script fetch. The original site does the same.
- `study-tools/site-helper.js` writes a `/study-groups/student-pass.js` tag on
  some sign-in redirects, but that file is not in the repository, so the
  browser logs one 404 there. The smoke test allowlists it.
- A few book-cover images under `lessons/book-covers/` are missing on the
  original site.
- Game pages at `/lessons/<id>/index.html` are not static files in this
  repository. The `/study-helper.js` service worker produces them in the
  browser after a site page loads. A raw HTTP request to a game URL returns the
  404 page; clicking a game in the browser works once the service worker is
  active.
