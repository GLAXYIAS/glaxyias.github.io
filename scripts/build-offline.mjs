#!/usr/bin/env node
/**
 * Builds a single self-contained offline copy of the Null X home page.
 *
 * Input : dist/index.html (a production or preview build made by
 *         scripts/build-production.mjs)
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
 *   - a Content-Security-Policy meta tag allows only inline styles/scripts,
 *     data: URLs, and connections to the save server's /save and /load
 *     paths, and blocks every other network connection as a second guard.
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
// The site's Cloud Sync server (lessons/_records/progress.js and
// cloud-progress.js). Its /save and /load calls are the only outside requests
// the offline page may make; a clean page load still makes none.
const SAVE_API_URL = 'https://apithingy.jlsniperelite4.workers.dev';
// The only save-server paths the offline page may call or connect to. The CSP
// and the runtime shim both read this list, so they cannot drift apart.
const SAVE_API_PATHS = ['/save', '/load'];
const FA_VERSION = '6.4.0';
const FA_BASE = `https://cdnjs.cloudflare.com/ajax/libs/font-awesome/${FA_VERSION}/`;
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
  if (!match) throw new Error('dist/index.html has no packed page payload');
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

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    fail('dist/index.html is missing. Run "npm run build" or "npm run build:preview" first.');
  }

  const sourceHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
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

  const sizeMb = (Buffer.byteLength(out) / (1024 * 1024)).toFixed(2);
  console.log(`Offline file: ${path.relative(ROOT, OUT_FILE)} (${sizeMb} MiB, ${Object.keys(embedded).length} runtime files embedded)`);
  for (const note of [...new Set(notes)]) console.log(`  note: ${note}`);
}

main().catch((error) => fail(error && error.message ? error.message : String(error)));
