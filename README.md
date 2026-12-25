# glaxyias.github.io

The Null X site: https://glaxyias.github.io/ (no `/UBG` at the end).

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

1. Copies the site into `dist/` and leaves every source file untouched.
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
   already minified are left as they are. The old `index.html` host-lock
   script has invalid syntax in the source, so browsers never ran it; the build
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
local development (for example `python3 -m http.server --directory .`) keeps
working.

## Deploy the production build

Push to `main`, or open **Actions → Deploy the Null X site to Pages → Run
workflow**. The workflow:

1. Checks out the source on Ubuntu 24.04 using pinned action commits.
2. Installs Node 24.22.1, Python 3.12.16, the pinned npm packages, and the
   pinned font tools.
3. Runs `npm run build` with `PYTHON` pointing at the font-tools virtualenv and
   `SOURCE_DATE_EPOCH` set to the commit time. This builds a strict production
   `dist/` (only `glaxyias.github.io` is allowed).
4. Uploads `dist/` with `actions/upload-pages-artifact` and publishes it with
   `actions/deploy-pages`.

GitHub Pages must keep **Settings → Pages → Build and deployment → Source =
GitHub Actions**. No backend, custom server, or paid hosting is needed. All
existing relative asset paths are kept working, and the site stays at
https://glaxyias.github.io/.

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
- A few book-cover images under `lessons/book-covers/` are missing on the
  original site.
- Game pages at `/lessons/<id>/index.html` are not static files in this
  repository. The `/study-helper.js` service worker produces them in the
  browser after a site page loads. A raw HTTP request to a game URL returns the
  404 page; clicking a game in the browser works once the service worker is
  active.
