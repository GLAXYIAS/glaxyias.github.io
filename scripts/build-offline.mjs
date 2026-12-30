#!/usr/bin/env node
/**
 * Builds a single self-contained offline copy of the Null X home page.
 *
 * Input : dist/h/main.html (the main page of a production or preview build
 *         made by scripts/build-production.mjs)
 * Output: dist-offline/index.html
 *
 * The offline file opens with zero network requests. It works when opened
 * from file://, from a USB stick, or from any static host (for example
 * https://glaeesas.github.io/):
 *   - the packed page payload is unpacked and the production host gate removed,
 *   - every local script, stylesheet, font, and image is inlined,
 *   - Font Awesome (pinned cdnjs 6.4.0 files, checksummed) is inlined with its
 *     woff2 fonts,
 *   - the calculator iframe (which needs Pyodide from a CDN) becomes a note,
 *   - scripts/offline-shim.js is inlined at the top of the page: it serves the
 *     embedded helper scripts, JSON, and pictures that the home page normally
 *     loads later (emoji icons, crosshair, tab launcher, study plans, version
 *     check), lets the Cloud Sync Import Save / Export Save calls (/load and
 *     /save) reach the site's save server as on the full site, blocks all
 *     other network access, and sends game launches to the full site on
 *     https://glaxyias.github.io/ (its worker loads game files from the
 *     GitHub nullx-games repo and the Cloudflare R2 bucket). On any host
 *     other than https://glaxyias.github.io/ those two Save buttons first
 *     open https://glaxyias.github.io/offline.html, whose browser storage
 *     the games share, and run the same action there,
 *   - opened with ?filecheck (or #filecheck), the shim sends the browser to
 *     https://glaxyias.github.io/file-check.html. This script also writes
 *     that page next to the offline file (file-check.html): the offline home
 *     page itself (same built-in copies, zero network requests) plus a Files
 *     menu. The menu lists every file the home page loads from the site and
 *     can turn each one on: the page reloads, the real file is checked and
 *     loaded from https://glaxyias.github.io/ the way the main site loads it,
 *     and the built-in copy steps aside. A blocked file is named in the menu
 *     and the page keeps its built-in copy for it. A normal open without that
 *     marker never leaves the offline page,
 *   - a Content-Security-Policy meta tag allows only inline styles/scripts,
 *     data: URLs, and connections to the save server's /save and /load
 *     paths, and blocks every other network connection as a second guard.
 *     file-check.html has its own policy that allows the sites the main page
 *     uses; the offline page itself keeps its strict policy and never
 *     connects there.
 *
 * Usage: node scripts/build-offline.mjs [--dist <dir>] [--out <file>]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function argValue(name, fallback) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
}
const DIST = path.resolve(ROOT, argValue('--dist', 'dist'));
const OUT_FILE = path.resolve(ROOT, argValue('--out', 'dist-offline/index.html'));
const OUT_DIR = path.dirname(OUT_FILE);
const SHIM_FILE = path.join(ROOT, 'scripts', 'offline-shim.js');
const CACHE_DIR = path.join(os.tmpdir(), 'nx-offline-cache');

const FULL_SITE_URL = 'https://glaxyias.github.io/';
// The main page of the site: dist/h/main.html is what
// https://glaxyias.github.io/h/main.html serves. The site root and the old
// /h/ address send the browser there.
const MAIN_PAGE_REL = 'h/main.html';
const MAIN_PAGE_URL = '/h/main.html';
// The site's Cloud Sync server (lessons/_records/progress.js and
// cloud-progress.js). Its /save and /load calls are the only outside requests
// the offline page may make; a clean page load still makes none.
const SAVE_API_URL = 'https://apithingy.jlsniperelite4.workers.dev';
// The only save-server paths the offline page may call or connect to. The CSP
// and the runtime shim both read this list, so they cannot drift apart.
const SAVE_API_PATHS = ['/save', '/load'];
// The origin of the full site. file-check.html (opened by offline.html with
// ?filecheck) downloads the full site's files from here one at a time to find
// a file that a device blocks. The offline page itself never connects here.
const FULL_SITE_ORIGIN = new URL(FULL_SITE_URL).origin;
const CHECK_SCRIPT_FILE = path.join(ROOT, 'scripts', 'offline-filecheck.js');
// file-check.html is written next to the offline file (dist-offline/).
const CHECK_OUT_FILE = path.join(path.dirname(OUT_FILE), 'file-check.html');
const FA_VERSION = '6.4.0';
const FA_BASE = `https://cdnjs.cloudflare.com/ajax/libs/font-awesome/${FA_VERSION}/`;
// The one other site the home page's HTML loads a style sheet from.
const EXTERNAL_STYLE_ORIGIN = new URL(FA_BASE).origin;
const FONT_AWESOME = {
  css: { file: 'css/all.min.css', sha256: '1edb1725a9ea8ca4dcf2f5508cee183218aa1685e47c1b23056717f754f58ebf' },
  fonts: {
    'fa-solid-900.woff2': '7152a6933ee3d690ec2af3d09da9d701723d16aa3410a6d80f28ff8866f3b880',
    'fa-regular-400.woff2': '8e7e5ea1b15f62ab14dbd41768e8fbcd21cc859a4ea5da812457ee714299fb35',
    'fa-brands-400.woff2': '748332090c4b8e20f95d0ff59f0be20fa9c889359d3b36d4b886d73376054207',
    'fa-v4compatibility.woff2': '694a17c3d9d6c05f8aac63c544615552a4b220e9a4de863d87341a6bcfc1bc8d',
  },
};

const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' data:",
  "style-src 'unsafe-inline' data:",
  'img-src data:',
  'font-src data:',
  'media-src data:',
  `connect-src ${SAVE_API_PATHS.map((p) => SAVE_API_URL + p).join(' ')}`,
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/* Files the home page asks for after it has loaded. They are served from the
 * embedded map by the runtime shim. */
const DYNAMIC_FILES = [
  'study-tools/emoji-replacer.js',
  'study-tools/tab-launcher.js',
  'study-tools/button-visibility.js',
  'study-plans/early-access.json',
  'version.json',
];

/* A neutral cover shown in place of pictures that are not part of the dist
 * build (game cover photos and lesson covers are 404s on the live site too). */
const PLACEHOLDER_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a1a40"/><stop offset="1" stop-color="#12091c"/></linearGradient></defs><rect width="160" height="90" fill="url(#g)"/><text x="80" y="55" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700" fill="#8b5cf6" text-anchor="middle" opacity="0.55">NX</text></svg>';
const PLACEHOLDER_URI = 'data:image/svg+xml;base64,' + Buffer.from(PLACEHOLDER_SVG).toString('base64');

const MIME = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.html': 'text/html',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
};

const notes = [];

function fail(message) {
  console.error(`Offline build failed: ${message}`);
  process.exit(1);
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function pinnedDownload(url, expectedSha) {
  const cacheFile = path.join(CACHE_DIR, sha256(Buffer.from(url)).slice(0, 16) + '-' + path.posix.basename(new URL(url).pathname));
  let data;
  if (fs.existsSync(cacheFile)) {
    data = fs.readFileSync(cacheFile);
  } else {
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        data = Buffer.from(await response.arrayBuffer());
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      }
    }
    if (lastError || !data) throw new Error(`could not download ${url} (${lastError ? lastError.message : 'empty reply'})`);
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(cacheFile, data);
  }
  if (sha256(data) !== expectedSha) {
    fs.rmSync(cacheFile, { force: true });
    throw new Error(`checksum mismatch for ${url}`);
  }
  return data;
}

async function buildFontAwesomeCss() {
  const fonts = {};
  for (const [name, expectedSha] of Object.entries(FONT_AWESOME.fonts)) {
    fonts[name] = await pinnedDownload(`${FA_BASE}webfonts/${name}`, expectedSha);
  }
  const cssBuffer = await pinnedDownload(`${FA_BASE}${FONT_AWESOME.css.file}`, FONT_AWESOME.css.sha256);
  let css = cssBuffer.toString('utf8');

  // Drop the TrueType fallbacks, then replace every woff2 reference with data.
  css = css.replace(/,url\(\.\.\/webfonts\/[^)]+\.ttf\)\s*format\(["']truetype["']\)/g, '');
  if (/\.\.\/webfonts\/[^)]+\.ttf/.test(css)) throw new Error('Font Awesome CSS still has a TrueType fallback reference');
  css = css.replace(/url\(\.\.\/webfonts\/([^)]+)\)/g, (full, name) => {
    const file = fonts[path.posix.basename(name)];
    if (!file) throw new Error(`Font Awesome CSS refers to an unknown font: ${name}`);
    return `url(data:font/woff2;base64,${file.toString('base64')})`;
  });
  if (/\.\.\/webfonts/.test(css) || /url\(\s*["']?https?:/i.test(css)) {
    throw new Error('Font Awesome CSS still contains an external reference after inlining');
  }
  if (/<\/style/i.test(css)) throw new Error('Font Awesome CSS contains a closing style tag');
  return css;
}

function unpackProductionIndex(html) {
  const match = html.match(/<script\b[^>]*data-page-scramble="1"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error('the page has no packed page payload');
  const loader = match[1];
  const keyMatch = loader.match(/var\s+k\s*=\s*d\("([^"]+)"\)/);
  const dataMatch = loader.match(/,c\s*=\s*d\("([^"]+)"\)/);
  if (!keyMatch || !dataMatch) throw new Error('could not read the packed page key/data from the loader');
  const decode = (value) => Buffer.from(value, 'base64');
  const key = decode(keyMatch[1]);
  const data = decode(dataMatch[1]);
  if (!key.length) throw new Error('packed page key is empty');
  const plain = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 1) plain[i] = data[i] ^ key[i % key.length];
  const payload = JSON.parse(plain.toString('utf8'));
  if (typeof payload.m !== 'string' || typeof payload.d !== 'string' || typeof payload.h !== 'string') {
    throw new Error('packed page payload is not in the expected {m, d, h} format');
  }
  return payload;
}

function dataUri(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  return `data:${mime};base64,${fs.readFileSync(absPath).toString('base64')}`;
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function escapeInlineScript(code) {
  return String(code).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

function escapeInlineStyle(css) {
  return String(css).replace(/<\/style/gi, '<\\/style');
}

function attr(attrs, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = attrs.match(re);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? '';
}

function isExternalRef(ref) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(String(ref).trim());
}

/** Returns the dist-relative path for a local reference, or null. */
function localRel(ref) {
  if (ref == null) return null;
  const raw = String(ref).trim();
  if (!raw || raw.startsWith('#') || isExternalRef(raw)) return null;
  let clean = raw.split('#')[0].split('?')[0];
  if (!clean) return null;
  try {
    clean = decodeURIComponent(clean);
  } catch {
    /* keep the raw value */
  }
  const joined = clean.startsWith('/') ? clean.slice(1) : clean;
  const normal = path.posix.normalize(joined);
  if (!normal || normal === '.' || normal.startsWith('..') || normal.startsWith('/')) return null;
  return normal;
}

function distPath(rel, label) {
  const abs = path.join(DIST, rel);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    throw new Error(`${label}: file not found in dist: ${rel}`);
  }
  return abs;
}

function validateScript(code, label) {
  try {
    esbuild.transformSync(code, { loader: 'js', minify: false, legalComments: 'none' });
  } catch (error) {
    throw new Error(`inlined script ${label} is not valid JavaScript: ${error.message}`);
  }
}

function cssToInline(cssRel) {
  const abs = distPath(cssRel, 'stylesheet');
  let css = fs.readFileSync(abs, 'utf8');
  css = css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']+))\s*\)/g, (full, a, b, c) => {
    const raw = (a ?? b ?? c ?? '').trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('data:')) return full;
    if (/^(?:https?:)?\/\//i.test(raw)) {
      notes.push(`external URL kept in ${cssRel}: ${raw}`);
      return full;
    }
    let clean = raw.split('#')[0].split('?')[0];
    try {
      clean = decodeURIComponent(clean);
    } catch {
      /* keep the raw value */
    }
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(cssRel), clean));
    const assetAbs = distPath(target, `CSS url in ${cssRel}`);
    return `url("${dataUri(assetAbs)}")`;
  });
  if (/@import\b/i.test(css)) throw new Error(`stylesheet ${cssRel} uses @import; add it to the offline inliner`);
  if (/<\/style/i.test(css)) throw new Error(`stylesheet ${cssRel} contains a closing style tag`);
  return css;
}

function offlineNoticeHtml() {
  return [
    '<div data-offline-note="math-lab" style="margin:24px auto;max-width:600px;padding:20px 22px;border:1px solid rgba(255,138,0,.4);border-radius:12px;background:rgba(255,138,0,.07);color:#ffd7a8;font:500 15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center">',
    '<strong style="display:block;margin-bottom:6px;color:#ffb35c;font-size:16px">Calculator not included offline</strong>',
    `The offline copy has the home page only. Open <a href="${FULL_SITE_URL}math-lab/index.html" style="color:#ffb35c;text-decoration:underline">${FULL_SITE_URL.replace(/^https?:\/\//, '')}math-lab/</a> for the full calculator.`,
    '</div>',
  ].join('');
}

function buildShim(embedded) {
  let shim = fs.readFileSync(SHIM_FILE, 'utf8');
  shim = shim
    .replace('__NX_OFFLINE_FILES__', () => JSON.stringify(embedded))
    .replace('__NX_OFFLINE_FULL_SITE__', () => JSON.stringify(FULL_SITE_URL))
    .replace('__NX_OFFLINE_PLACEHOLDER__', () => JSON.stringify(PLACEHOLDER_URI))
    .replace('__NX_OFFLINE_SAVE_API__', () => JSON.stringify({ url: SAVE_API_URL, paths: SAVE_API_PATHS }));
  if (shim.includes('__NX_OFFLINE_')) throw new Error('scripts/offline-shim.js still has an unreplaced placeholder');
  return shim.trim();
}

/* Lists the files the full site loads from https://glaxyias.github.io/ for the
 * opt-in file check (offline.html?filecheck), in the order the home page asks
 * for them. Each entry carries the size and SHA-256 of the dist/ copy so the
 * check can tell a real reply from a block page or another changed reply. */
function collectMainSiteFiles(headMarkup, headScripts, bodyHtml) {
  const list = [];
  const seen = new Set();

  // attach: true only for files the home page HTML itself loads with a tag;
  // later and on-demand files are only downloaded and compared.
  function addRef(ref, kind, baseDir, attach) {
    const raw = String(ref == null ? '' : ref).trim();
    if (!raw || raw.charAt(0) === '#') return;
    // Files on other sites (Font Awesome, Pyodide, ...) are not part of this check.
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) return;
    let clean = raw.split('#')[0];
    let query = '';
    const qi = clean.indexOf('?');
    if (qi !== -1) {
      query = clean.slice(qi);
      clean = clean.slice(0, qi);
    }
    try {
      clean = decodeURIComponent(clean);
    } catch {
      /* keep the raw value */
    }
    const rel = clean.startsWith('/')
      ? path.posix.normalize(clean.slice(1))
      : path.posix.normalize(path.posix.join(baseDir || '.', clean));
    if (!rel || rel === '.' || rel.startsWith('..') || rel.startsWith('/')) return;
    if (seen.has(rel)) return;
    const abs = path.join(DIST, rel);
    // A file that is not in dist/ is not on the full site either (it 404s there), so skip it.
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return;
    const bytes = fs.readFileSync(abs);
    seen.add(rel);
    list.push({
      url: '/' + rel + query,
      path: rel,
      name: '/' + rel,
      kind,
      attach: Boolean(attach),
      bytes: bytes.length,
      sha256: sha256(bytes),
    });
    if (kind === 'style') {
      const css = bytes.toString('utf8');
      const urlRe = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']+))\s*\)/g;
      let match;
      while ((match = urlRe.exec(css))) {
        const refUrl = ((match[1] ?? match[2] ?? match[3]) || '').trim();
        if (!refUrl || refUrl.charAt(0) === '#' || /^data:/i.test(refUrl)) continue;
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(refUrl)) continue;
        const font = /\.(?:woff2?|ttf|otf|eot)(?:[?#]|$)/i.test(refUrl);
        const image = /\.(?:svg|png|jpe?g|gif|webp|ico|avif|bmp)(?:[?#]|$)/i.test(refUrl);
        addRef(refUrl, font ? 'font' : image ? 'image' : 'data', path.posix.dirname(rel), false);
      }
    }
  }

  function addTags(html, baseDir, isMainPage) {
    if (!html) return;
    // Tags inside the home page load for real; tags of the calculator page,
    // which is not attached, are only downloaded and compared.
    const attach = Boolean(isMainPage);
    const tagRe = /<(script|link|img|iframe|source)\b([^>]*)>/gi;
    let match;
    while ((match = tagRe.exec(html))) {
      const tag = match[1].toLowerCase();
      const attrs = match[2];
      if (tag === 'script') {
        const src = attr(attrs, 'src');
        if (src) addRef(src, 'script', baseDir, attach);
      } else if (tag === 'img' || tag === 'source') {
        const src = attr(attrs, 'src');
        if (src) addRef(src, 'image', baseDir, attach);
      } else if (tag === 'iframe') {
        // The calculator page is not attached (it would pull in its own files
        // and the online Python code); it is only downloaded and compared.
        const src = attr(attrs, 'src');
        if (src) addRef(src, 'frame', baseDir, false);
      } else if (tag === 'link') {
        const href = attr(attrs, 'href');
        if (!href) continue;
        const rels = (attr(attrs, 'rel') || '').toLowerCase().split(/\s+/);
        const as = (attr(attrs, 'as') || '').toLowerCase();
        let kind = null;
        if (rels.includes('stylesheet')) kind = 'style';
        else if (rels.includes('icon')) kind = 'image';
        else if (rels.includes('preload')) {
          if (as === 'font') kind = 'font';
          else if (as === 'style') kind = 'style';
          else if (as === 'script') kind = 'script';
          else if (as === 'image') kind = 'image';
        }
        if (!kind) continue;
        if (/^(?:https?:)?\/\//i.test(href.trim())) {
          // A style sheet on another site (Font Awesome on cdnjs) is loaded for
          // real too, at its place in the page, but its bytes are not compared.
          const abs = href.trim().startsWith('//') ? 'https:' + href.trim() : href.trim();
          if (kind === 'style' && /^https:\/\//i.test(abs) && !seen.has('ext:' + abs)) {
            seen.add('ext:' + abs);
            list.push({
              url: abs,
              path: null,
              name: abs.replace(/^https?:\/\//, '') + ' (another site)',
              kind: 'style',
              attach: true,
              external: true,
              bytes: 0,
              sha256: '',
            });
          }
          continue;
        }
        addRef(href, kind, baseDir, attach);
      }
    }
  }

  // 1. The main page itself: dist/h/main.html is what https://glaxyias.github.io/h/main.html serves.
  const indexBytes = fs.readFileSync(path.join(DIST, MAIN_PAGE_REL));
  seen.add(MAIN_PAGE_REL);
  list.push({
    url: MAIN_PAGE_URL,
    path: MAIN_PAGE_REL,
    name: MAIN_PAGE_REL + ' (the main page)',
    kind: 'page',
    bytes: indexBytes.length,
    sha256: sha256(indexBytes),
  });

  // 2. What the main page's HTML asks for, in page order. The packed page
  //    stores the head markup, the head scripts, and the body separately.
  addTags(headMarkup, 'h', true);
  addTags(headScripts, 'h', true);
  addTags(bodyHtml, 'h', true);

  // 3. The calculator page in the main page's iframe loads its own files.
  //    That page is packed like the home page, so unpack it before scanning.
  if (seen.has('math-lab/index.html')) {
    const mathLabFile = path.join(DIST, 'math-lab', 'index.html');
    const mathLabHtml = fs.readFileSync(mathLabFile, 'utf8');
    let scanHtml = mathLabHtml;
    try {
      const mathLabPayload = unpackProductionIndex(mathLabHtml);
      scanHtml = `${mathLabPayload.m}\n${mathLabPayload.d}\n${mathLabPayload.h}`;
    } catch {
      /* not a packed page: scan the HTML as it is */
    }
    addTags(scanHtml, 'math-lab', false);
    addRef('graphing-engine.py', 'data', 'math-lab', false); // fetched by math-lab/graphing.js
  }

  // 4. Files the page's scripts ask for after the page has loaded, or when the
  //    profile popup or the theme/settings panel is opened. These are only
  //    downloaded and compared, never run in the load test page.
  addRef('/study-helper.js', 'worker', '', false); // the service worker that site-helper.js registers
  addRef('/study-tools/group-call-widget.js', 'script', '', false); // loaded by site-helper.js
  addRef('/student-profile/profile.js', 'script', '', false);
  addRef('/preferences/preferences.html?nxmodal=1', 'data', '', false);
  addRef('/preferences/preferences.js', 'script', '', false);
  addRef('/preferences/backgrounds.css', 'style', '', false);

  // 5. Files the page loads when a setting or menu asks for them (the same
  //    files the offline copy keeps in its embedded file map).
  for (const rel of DYNAMIC_FILES) {
    const kind = /\.(?:svg|png|jpe?g|gif|webp|ico|avif|bmp)$/i.test(rel) ? 'image' : /\.json$/i.test(rel) ? 'data' : 'script';
    addRef('/' + rel, kind, '', false);
  }

  return list;
}

/* The file test page that offline.html?filecheck opens (file-check.html).
 * It is the offline home page: the same built-in copies live in the page
 * (inline style sheets, inert built-in scripts, data: pictures and fonts,
 * embedded runtime files, and the offline shim), so it works at once with
 * zero network requests, like offline.html. A Files menu (added by
 * scripts/offline-filecheck.js) lists every file the home page loads from
 * https://glaxyias.github.io/ and can turn each one on: the page reloads,
 * checks the real file's bytes, and loads it from the site the way the main
 * site does instead of the built-in copy. "Use the real site" turns every
 * file on and connects the page like the main site: links and buttons open
 * the real pages, chat and sign in work, games open, and the site worker
 * runs. While that switch is off, the offline shim keeps blocking every
 * other address (fetch, XHR, sockets, forms, frames, workers) as before.
 * Its security policy allows the sites the main page uses; the offline page
 * itself keeps its strict policy and never connects there. */
const FILE_CHECK_CSP = [
  "default-src 'self' data: blob: https:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https:",
  "style-src 'self' 'unsafe-inline' data: blob: https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' data: blob: https: wss:",
  "frame-src 'self' data: blob: https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https:",
].join('; ');

/* Builds file-check.html: the offline home page plus the Files menu. Every
 * tag that loads a site file from the home page HTML becomes a held tag
 * (data-nx-file) next to its built-in copy: a style tag with media="not all"
 * (data-nx-builtin) for a style sheet, an inert text/plain script block for
 * a script, and the data: picture already in place for a picture. The loader
 * (scripts/offline-filecheck.js) activates each built-in copy at once; a
 * turned-on file is loaded from the full site instead. */
function buildFileCheckPage(payload, mainFiles, faCss, shim, embedded) {
  const byPath = new Map();
  mainFiles.forEach((entry, i) => {
    if (entry.path) byPath.set(entry.path, i);
    entry.builtin = 'none';
  });
  const faIndex = mainFiles.findIndex((entry) => entry.external);
  const frameIndex = byPath.has('math-lab/index.html') ? byPath.get('math-lab/index.html') : -1;
  const siteAbs = (entry) => (entry.external ? entry.url : FULL_SITE_ORIGIN + entry.url);
  const withoutAttr = (attrs, name) => attrs.replace(new RegExp(`\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`, 'i'), '');
  const emittedStyles = new Set();
  function stylePair(i) {
    if (emittedStyles.has(i)) return '';
    emittedStyles.add(i);
    const entry = mainFiles[i];
    entry.builtin = 'page';
    const css = entry.external ? faCss : cssToInline(entry.path);
    return `<link rel="stylesheet" data-nx-file="${i}" data-nx-href="${escapeAttr(siteAbs(entry))}">\n` +
      `<style data-nx-builtin="${i}" media="not all">\n${escapeInlineStyle(css)}\n</style>`;
  }

  /* ---- head markup: style sheets paired with their built-in copies ---- */
  let head = payload.m.replace(/<link\b[^>]*>/gi, (tag) => {
    const attrs = tag.slice(5, -1);
    const rel = (attr(attrs, 'rel') || '').toLowerCase().split(/\s+/);
    const href = attr(attrs, 'href');
    if (!href) return tag;
    if (rel.includes('stylesheet')) {
      const local = localRel(href);
      if (local && byPath.has(local) && mainFiles[byPath.get(local)].kind === 'style') return stylePair(byPath.get(local));
      if (/font-awesome/i.test(href) && faIndex !== -1) return stylePair(faIndex);
      if (isExternalRef(href)) {
        notes.push(`dropped external stylesheet: ${href}`);
        return '';
      }
      return tag;
    }
    if (rel.includes('preload')) {
      const as = (attr(attrs, 'as') || '').toLowerCase();
      if (as === 'style') {
        if (/font-awesome/i.test(href) && faIndex !== -1) return stylePair(faIndex);
        const local = localRel(href);
        if (local && byPath.has(local) && mainFiles[byPath.get(local)].kind === 'style') return stylePair(byPath.get(local));
      }
      // Scripts and fonts are not preloaded: the built-in copies are in the
      // page, and turned-on files load from the site when their turn comes.
      return '';
    }
    if (rel.includes('icon')) {
      const local = localRel(href);
      if (local) {
        const abs = path.join(DIST, local);
        if (fs.existsSync(abs)) return `<link rel="icon" type="${MIME[path.extname(abs).toLowerCase()] || 'image/png'}" href="${dataUri(abs)}">`;
      }
      if (isExternalRef(href)) {
        notes.push(`dropped external icon: ${href}`);
        return '';
      }
    }
    return tag;
  });
  head = head.replace(/<noscript>\s*<link\b[^>]*font-awesome[^>]*>\s*<\/noscript>/gi, '');

  /* ---- scripts: external scripts are loaded by the loader in page order
   * (built-in copy or real file); inline scripts stay in the page ---- */
  const dropExternalScripts = (html) => html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs) => (attr(attrs, 'src') === null ? full : ''));
  const headScripts = dropExternalScripts(payload.d);
  let body = dropExternalScripts(payload.h);

  /* ---- body: pictures (built-in data: copies, held for the real ones) ---- */
  body = body.replace(/<img\b[^>]*>/gi, (tag) => {
    const attrs = tag.slice(4, -1);
    const src = attr(attrs, 'src');
    if (src == null) return tag;
    const local = localRel(src);
    if (!local) {
      if (src.startsWith('data:') || !isExternalRef(src)) return tag;
      notes.push(`dropped external image: ${src}`);
      return tag.replace(/\bsrc\s*=\s*"[^"]*"/i, 'src=""');
    }
    const abs = path.join(DIST, local);
    if (!fs.existsSync(abs)) {
      notes.push(`missing local image replaced with a placeholder: ${src}`);
      return tag.replace(/\bsrc\s*=\s*"[^"]*"/i, `src="${dataUri(path.join(DIST, 'pictures', 'study-hall-logo.png'))}"`);
    }
    const builtin = tag.replace(/\bsrc\s*=\s*"[^"]*"/i, `src="${dataUri(abs)}"`);
    if (byPath.has(local)) {
      const i = byPath.get(local);
      const entry = mainFiles[i];
      if (entry.attach && entry.kind === 'image') {
        entry.builtin = 'page';
        return builtin.replace(/\s*>$/, ` data-nx-file="${i}" data-nx-src="${escapeAttr(siteAbs(entry))}">`);
      }
    }
    return builtin;
  });

  /* ---- body: the calculator frame keeps the offline note, and the real
   * frame stays hidden until its file is turned on and checked ---- */
  body = body.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (full, attrs) => {
    const src = attr(attrs, 'src');
    if (src && /math-lab\/index\.html/i.test(src) && frameIndex !== -1) {
      notes.push('replaced the calculator iframe with an offline note and a held frame');
      const held = `<iframe${withoutAttr(attrs, 'src')} data-nx-file="${frameIndex}"></iframe>`;
      // The frame itself sits in an inert <template> until its file is turned
      // on, so nothing looks into a blank frame at load (the offline page has
      // no calculator frame either).
      return `<div data-nx-frame-note="${frameIndex}">${offlineNoticeHtml()}</div>\n` +
        `<div data-nx-frame-box="${frameIndex}" style="display:none"></div>\n` +
        `<template data-nx-frame-tpl="${frameIndex}">${held}</template>`;
    }
    if (src && isExternalRef(src)) {
      notes.push(`replaced external iframe: ${src}`);
      return '';
    }
    return full;
  });

  /* ---- built-in copies of the tag scripts (inert until activated) ---- */
  const inertScripts = [];
  for (let i = 0; i < mainFiles.length; i += 1) {
    const entry = mainFiles[i];
    if (!entry.attach || entry.kind !== 'script' || !entry.path) continue;
    entry.builtin = 'page';
    const code = escapeInlineScript(fs.readFileSync(distPath(entry.path, 'built-in script'), 'utf8'));
    validateScript(code, entry.path);
    inertScripts.push(`<script type="text/plain" data-nx-builtin="${i}">\n${code}\n</script>`);
  }

  /* Runtime files the offline page keeps in its embedded map (the offline
     shim serves them) are this page's built-in copies for those entries. */
  for (const entry of mainFiles) {
    if (entry.builtin === 'none' && entry.path && Object.prototype.hasOwnProperty.call(embedded, entry.path)) entry.builtin = 'shim';
  }
  // The page font's offline copy is the data: font inside the built-in
  // page-font style sheet, so the page does have a copy of it.
  for (const entry of mainFiles) {
    if (entry.builtin === 'none' && entry.kind === 'font') entry.builtin = 'page';
  }
  for (const entry of mainFiles) {
    if (entry.attach && entry.builtin !== 'page') throw new Error(`file test page: no built-in copy for ${entry.name}`);
  }

  /* ---- assemble ---- */
  const checker = fs.readFileSync(CHECK_SCRIPT_FILE, 'utf8');
  if (checker.includes('__NX_OFFLINE_')) throw new Error('scripts/offline-filecheck.js still has a placeholder');
  const script = `var LOAD_TEST_FILES = ${JSON.stringify(mainFiles)};\n${checker.trim()}`;
  validateScript(script, 'file test page script');
  const boot = 'window.__NX_FILE_TEST__ = { ok: {}, connect: false, fetch: window.fetch ? window.fetch.bind(window) : null };\n' +
    'try { window.__NX_FILE_TEST__.connect = sessionStorage.getItem("nxFileTestConnect") === "1"; } catch (e) {}';
  const top = [
    `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(FILE_CHECK_CSP)}">`,
    `<meta name="nx-offline-copy" content="file-test">`,
    `<script data-nx-file-test="boot">\n${boot}\n</script>`,
    `<script data-offline-shim="1">\n${escapeInlineScript(shim)}\n</script>`,
  ].join('\n');
  const charsetTag = /<meta\s+charset=["']?utf-8["']?\s*\/?>/i.exec(head);
  if (charsetTag) head = head.replace(charsetTag[0], `${charsetTag[0]}\n${top}`);
  else head = `${top}\n${head}`;
  return `<!DOCTYPE html>\n<html lang="en">\n<head>\n${head}\n${headScripts}\n</head>\n<body>\n${body}\n${inertScripts.join('\n')}\n<script>\n${escapeInlineScript(script)}\n</script>\n</body>\n</html>\n`;
}

async function main() {
  if (!fs.existsSync(path.join(DIST, MAIN_PAGE_REL))) {
    fail(`dist/${MAIN_PAGE_REL} (the main page) is missing. Run "npm run build" or "npm run build:preview" first.`);
  }

  const sourceHtml = fs.readFileSync(path.join(DIST, MAIN_PAGE_REL), 'utf8');
  if (/data-nx-domain-gate/.test(sourceHtml)) notes.push('removed the production host gate from the head');
  const payload = unpackProductionIndex(sourceHtml);
  const headMarkup = payload.m;
  const headScripts = payload.d;
  const bodyHtml = payload.h;

  const faCss = await buildFontAwesomeCss();

  const deferred = [];
  function inlineScripts(html, where) {
    return html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs) => {
      const src = attr(attrs, 'src');
      const type = attr(attrs, 'type');
      if (type && !/^(?:text\/javascript|application\/javascript|module)$/i.test(type.trim())) return full;
      let code;
      let label;
      let isExternalFile = false;
      if (src !== null) {
        const rel = localRel(src);
        if (!rel) {
          if (isExternalRef(src)) {
            notes.push(`dropped external script in ${where}: ${src}`);
            return '';
          }
          throw new Error(`${where}: could not resolve script src "${src}"`);
        }
        code = fs.readFileSync(distPath(rel, where), 'utf8');
        label = rel;
        isExternalFile = true;
      } else {
        code = full.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '');
        label = `${where} inline script`;
      }
      const escaped = escapeInlineScript(code);
      if (isExternalFile) validateScript(escaped, label);
      const open = `<script${type ? ` type="${escapeAttr(type)}"` : ''} data-offline-source="${escapeAttr(label)}">`;
      const block = `${open}\n${escaped}\n</script>`;
      const isDeferred = src !== null && /\bdefer\b/i.test(attrs);
      if (isDeferred) {
        deferred.push(block);
        return '';
      }
      return block;
    });
  }

  /* ---- head markup ---- */
  let head = headMarkup.replace(/<link\b[^>]*>/gi, (tag) => {
    const attrs = tag.slice(5, -1);
    const rel = (attr(attrs, 'rel') || '').toLowerCase().split(/\s+/);
    const href = attr(attrs, 'href');
    if (!href) return tag;

    if (rel.includes('stylesheet')) {
      const local = localRel(href);
      if (local) {
        const css = escapeInlineStyle(cssToInline(local));
        return `<style data-offline-css="${escapeAttr(local)}">\n${css}\n</style>`;
      }
      if (/font-awesome/i.test(href)) {
        return `<style data-offline-css="font-awesome-${FA_VERSION}">\n${faCss}\n</style>`;
      }
      if (isExternalRef(href)) {
        notes.push(`dropped external stylesheet: ${href}`);
        return '';
      }
    }
    if (rel.includes('preload')) {
      const as = (attr(attrs, 'as') || '').toLowerCase();
      if (as === 'font') return '';
      if (as === 'style') {
        if (/font-awesome/i.test(href)) return `<style data-offline-css="font-awesome-${FA_VERSION}">\n${faCss}\n</style>`;
        const local = localRel(href);
        if (local) {
          const css = escapeInlineStyle(cssToInline(local));
          return `<style data-offline-css="${escapeAttr(local)}">\n${css}\n</style>`;
        }
        return '';
      }
      return '';
    }
    if (rel.includes('icon')) {
      const local = localRel(href);
      if (local) {
        const abs = path.join(DIST, local);
        if (fs.existsSync(abs)) return `<link rel="icon" type="${MIME[path.extname(abs).toLowerCase()] || 'image/png'}" href="${dataUri(abs)}">`;
      }
      if (isExternalRef(href)) {
        notes.push(`dropped external icon: ${href}`);
        return '';
      }
    }
    return tag;
  });
  head = head.replace(/<noscript>\s*<link\b[^>]*font-awesome[^>]*>\s*<\/noscript>/gi, '');
  // Inline <style> blocks keep working; warn if one still points at a file or URL.
  for (const styleMatch of head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const urls = [...styleMatch[1].matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]);
    for (const url of urls) {
      if (!url.startsWith('data:') && !url.startsWith('#')) notes.push(`inline head style refers to: ${url}`);
    }
  }

  /* ---- head scripts (payload.d sits after the head markup) ---- */
  head = head + '\n' + inlineScripts(headScripts, 'head');

  /* ---- body ---- */
  let body = inlineScripts(bodyHtml, 'body');

  body = body.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (full, attrs) => {
    const src = attr(attrs, 'src');
    if (src && /math-lab\/index\.html/i.test(src)) {
      notes.push('replaced the calculator iframe with an offline note');
      return offlineNoticeHtml();
    }
    if (src && isExternalRef(src)) {
      notes.push(`replaced external iframe: ${src}`);
      return '';
    }
    return full;
  });

  body = body.replace(/<img\b[^>]*>/gi, (tag) => {
    const attrs = tag.slice(4, -1);
    const src = attr(attrs, 'src');
    if (src == null) return tag;
    const local = localRel(src);
    if (!local) {
      if (src.startsWith('data:') || !isExternalRef(src)) return tag;
      notes.push(`dropped external image: ${src}`);
      return tag.replace(/\bsrc\s*=\s*"[^"]*"/i, 'src=""');
    }
    const abs = path.join(DIST, local);
    if (!fs.existsSync(abs)) {
      notes.push(`missing local image replaced with a placeholder: ${src}`);
      return tag.replace(/\bsrc\s*=\s*"[^"]*"/i, `src="${dataUri(path.join(DIST, 'pictures', 'study-hall-logo.png'))}"`);
    }
    return tag.replace(/\bsrc\s*=\s*"[^"]*"/i, `src="${dataUri(abs)}"`);
  });

  /* ---- embedded runtime files ---- */
  const pointerDir = path.join(DIST, 'focus-pointers');
  if (fs.existsSync(pointerDir)) {
    for (const name of fs.readdirSync(pointerDir).sort()) {
      if (name.endsWith('.js')) DYNAMIC_FILES.push(`focus-pointers/${name}`);
    }
  }
  for (const dir of ['preferences/previews', 'pictures']) {
    const absDir = path.join(DIST, dir);
    if (!fs.existsSync(absDir)) continue;
    for (const name of fs.readdirSync(absDir).sort()) {
      if (/\.(?:svg|png|jpe?g|gif|webp|ico)$/i.test(name)) DYNAMIC_FILES.push(`${dir}/${name}`);
    }
  }
  const embedded = {};
  for (const rel of DYNAMIC_FILES) {
    const abs = path.join(DIST, rel);
    if (!fs.existsSync(abs)) {
      notes.push(`optional runtime file not in dist, skipped: ${rel}`);
      continue;
    }
    embedded[rel] = fs.readFileSync(abs).toString('base64');
  }
  const shim = buildShim(embedded);
  validateScript(shim, 'offline runtime shim');
  const mainFiles = collectMainSiteFiles(headMarkup, headScripts, bodyHtml);
  const fileCheckHtml = buildFileCheckPage({ m: headMarkup, d: headScripts, h: bodyHtml }, mainFiles, faCss, shim, embedded);

  /* ---- assemble ---- */
  const charsetTag = /<meta\s+charset=["']?utf-8["']?\s*\/?>/i.exec(head);
  const headTop = `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(CSP)}">\n` +
    `<meta name="nx-offline-copy" content="home-page-single-file">\n` +
    `<script data-offline-shim="1">\n${escapeInlineScript(shim)}\n</script>`;
  if (charsetTag) {
    head = head.replace(charsetTag[0], `${charsetTag[0]}\n${headTop}`);
  } else {
    head = `<meta charset="UTF-8">\n${headTop}\n${head}`;
  }

  const deferredHtml = deferred.length ? `\n${deferred.join('\n')}` : '';
  const out = '<!DOCTYPE html>\n<html lang="en">\n<head>\n' + head + '\n</head>\n<body>\n' + body + deferredHtml + '\n</body>\n</html>\n';

  /* ---- final checks ---- */
  const problems = [];
  if (/<script\b[^>]*data-(?:nx-domain-gate|page-scramble)/i.test(out)) problems.push('packed loader or domain gate is still present');
  for (const match of out.matchAll(/<script\b([^>]*)>/gi)) {
    const src = attr(match[1], 'src');
    if (src !== null && !src.startsWith('data:')) problems.push(`script still points at a file or URL: ${src}`);
  }
  for (const match of out.matchAll(/<link\b([^>]*)>/gi)) {
    const href = attr(match[1], 'href');
    const rel = (attr(match[1], 'rel') || '').toLowerCase();
    if (href && !href.startsWith('data:') && /stylesheet|preload|modulepreload|icon|manifest/.test(rel)) {
      problems.push(`link[rel=${rel}] still points at a file or URL: ${href}`);
    }
  }
  for (const match of out.matchAll(/<(img|iframe|source|audio|video|embed|object)\b([^>]*)>/gi)) {
    const tag = match[1].toLowerCase();
    const src = attr(match[2], 'src');
    if (src && !src.startsWith('data:') && !(tag === 'iframe' && !src)) problems.push(`${tag} src still points at a file or URL: ${src}`);
  }
  if (/<style\b[^>]*>[^<]*@import/i.test(out)) problems.push('inlined CSS still uses @import');
  if (problems.length) {
    for (const problem of problems) console.error(`  - ${problem}`);
    fail('the generated offline file still has external or missing references');
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, out);
  fs.writeFileSync(CHECK_OUT_FILE, fileCheckHtml);

  const sizeMb = (Buffer.byteLength(out) / (1024 * 1024)).toFixed(2);
  console.log(`Offline file: ${path.relative(ROOT, OUT_FILE)} (${sizeMb} MiB, ${Object.keys(embedded).length} runtime files embedded)`);
  console.log(`File test page: ${path.relative(ROOT, CHECK_OUT_FILE)} (${mainFiles.length} files listed, built-in copies in the page)`);
  for (const note of [...new Set(notes)]) console.log(`  note: ${note}`);
}

main().catch((error) => fail(error && error.message ? error.message : String(error)));
