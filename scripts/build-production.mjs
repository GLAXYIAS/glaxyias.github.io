#!/usr/bin/env node
/**
 * Production build for the Null X site.
 *
 * The readable files in this repository are the development source. This
 * script copies them into dist/ and builds the deployable GitHub Pages site
 * there. Source files are never written to.
 *
 * Steps:
 *   1. Copy the site (minus build tooling) into dist/. The main page (source
 *      main.html) is published at h/main.html with its local references
 *      made root-based, and small redirect pages at dist/index.html,
 *      dist/main.html and dist/h/index.html send the browser to /h/main.html
 *      at once (keeping any query string and #hash).
 *   2. Minify + obfuscate every JavaScript file; minify vendor runtimes.
 *   3. Bundle a few safe, self-contained script groups and rewrite those tags.
 *   4. Minify/obfuscate inline <script> and minify inline <style> blocks.
 *   5. Run font-tools/page-font.py against dist/ (text -> generated font).
 *   6. Minify every CSS file and bundle consecutive local stylesheet links.
 *   7. Run page-scripts/pack-pages.py against dist/ (packed HTML pages).
 *   8. Add the production host gate to the top of every HTML page.
 *   9. Stamp version.json and verify pages, assets, bundles, and the gate.
 *
 * Flags:
 *   --preview   Also allow local hosts (localhost, 127.0.0.1, ::1 and any
 *               hosts in NX_PREVIEW_HOSTS) so the production build can be
 *               tried locally. Never deploy a preview build.
 *   --help      Show this help.
 *
 * Environment:
 *   PYTHON             Python 3 with fonttools + brotli (default: python3).
 *   SOURCE_DATE_EPOCH  Unix seconds used for version.json (reproducible CI).
 *   BUILD_VERSION      Explicit numeric version.json value (milliseconds).
 *   NX_PREVIEW_HOSTS   Extra comma-separated hosts for --preview builds only.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');
const DIST = path.join(ROOT, 'dist');

const require = createRequire(import.meta.url);
let esbuild;
let JavaScriptObfuscator;
try {
  esbuild = require('esbuild');
  JavaScriptObfuscator = require('javascript-obfuscator');
} catch (error) {
  console.error(
    'Production build needs its dev dependencies. Run "npm ci" (or "npm install") first.\n' +
      String(error && error.message ? error.message : error)
  );
  process.exit(1);
}

const PRODUCTION_HOSTS = ['glaxyias.github.io'];
const PREVIEW_LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];
const GATE_MESSAGE = 'L bozo. The code only works on my site.';
const GATE_MARKER = 'data-nx-domain-gate="1"';

// The main page lives at /h/main.html on the deployed site. Source main.html
// is built as dist/h/main.html; small redirect pages at index.html, main.html
// and h/index.html send the browser to /h/main.html at once. The last one
// keeps the old /h/ address working.
const SOURCE_HOME_REL = 'main.html';
const HOME_PAGE_REL = 'h/main.html';
const HOME_URL = '/h/main.html';
const REDIRECT_PAGES = ['index.html', 'main.html', 'h/index.html'];

const PYTHON = process.env.PYTHON || 'python3';
const OBFUSCATOR_SEED = 20261225;
const TINY_JS_BYTES = 300;
const STANDARD_JS_MAX = 70_000;

// Third-party browser runtimes. They are already minified and are kept as
// minified vendor code only: stronger obfuscation can break Emscripten and
// EmulatorJS internals (eval / generated code / name lookups).
const VENDOR_JS = new Set([
  'virtual-lab/study-runtime.min.js',
  'virtual-lab/compression/extract7z.js',
]);

// Each bundle is only applied where the listed files appear as consecutive
// classic <script src> tags with whitespace between them. Every bundled file
// is a self-contained IIFE with no document.currentScript or document.write
// dependency. If a page does not match exactly, its tags are left alone.
const JS_BUNDLE_SPECS = [
  {
    name: 'ui-core',
    files: [
      'study-tools/tab-titles.js',
      'study-tools/study-preferences.js',
      'study-tools/plan-info.js',
    ],
  },
  {
    name: 'save-core',
    files: [
      'lessons/_records/progress.js',
      'lessons/_records/cloud-progress.js',
    ],
  },
];

// Local stylesheets that page scripts look up by file name, and the generated
// font stylesheet, stay as separate links.
const CSS_BUNDLE_EXCLUDE = new Set([
  'study-styles/page-font.css',
  'preferences/backgrounds.css',
  'study-styles/extra-features.css',
]);

// Known missing files in the source tree (served from another place at
// runtime). Everything else referenced by a script/stylesheet tag must exist.
const ALLOWED_MISSING_ASSETS = new Map([
  ['activities/planet-notes/index.html', new Set(['script.js', 'styles.css', 'favicon.ico'])],
]);

const COPY_EXCLUDE_TOP = new Set([
  '.git',
  '.github',
  'node_modules',
  'dist',
  'dist-offline',
  'scripts',
  '.venv',
  'venv',
]);
const COPY_EXCLUDE_FILES = new Set([
  'package.json',
  'package-lock.json',
  'README.md',
  '.gitignore',
  'font-tools/study-font-map.json',
  'typefaces/study-text.woff2',
  '.DS_Store',
]);

const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'title', 'xmp']);
const TAG_START = /<\/?\s*([a-zA-Z][a-zA-Z0-9:-]*)/y;
const JS_SCRIPT_TYPES = new Set([
  '',
  'text/javascript',
  'application/javascript',
  'text/ecmascript',
  'application/ecmascript',
  'module',
]);

let stats = null;
let allowedHosts = PRODUCTION_HOSTS;
let previewMode = false;

function parseCli(argv) {
  let preview = false;
  for (const arg of argv) {
    if (arg === '--preview') preview = true;
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/build-production.mjs [--preview]\n' +
          'Builds the production site into dist/ without changing source files.'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg} (try --help)`);
    }
  }
  return { preview };
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function shortHash(data) {
  return sha256(data).slice(0, 8);
}

function ensureNewline(text) {
  return text.endsWith('\n') ? text : text + '\n';
}

function writeText(absPath, text) {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, text, 'utf8');
}

function readText(rel) {
  return fs.readFileSync(path.join(DIST, rel), 'utf8');
}

function sortedEntries(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function walkRelFiles(dir = DIST, rel = '') {
  const out = [];
  for (const entry of sortedEntries(dir)) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    const childAbs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkRelFiles(childAbs, childRel));
    else if (entry.isFile()) out.push(childRel);
  }
  return out;
}

function copySite(srcDir, dstDir, rel = '') {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of sortedEntries(srcDir)) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (!rel && COPY_EXCLUDE_TOP.has(entry.name)) continue;
    if (COPY_EXCLUDE_FILES.has(childRel)) continue;
    if (entry.name === '.DS_Store' || entry.name === '__pycache__') continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copySite(srcPath, dstPath, childRel);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      const stat = fs.statSync(srcPath);
      fs.chmodSync(dstPath, stat.mode & 0o777);
      stats.copiedFiles += 1;
      stats.copiedBytes += stat.size;
    }
  }
}

/* ------------------------------------------------------------------ HTML */

/**
 * Yield real HTML tags, skipping comments and the contents of raw-text tags.
 * Raw-text open tags are always followed by their closing tag entry.
 */
function* iterTags(text) {
  let i = 0;
  const n = text.length;
  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      i = end < 0 ? n : end + 3;
      continue;
    }
    if (text.startsWith('<!', lt) || text.startsWith('<?', lt)) {
      const end = text.indexOf('>', lt + 2);
      i = end < 0 ? n : end + 1;
      continue;
    }
    TAG_START.lastIndex = lt;
    const match = TAG_START.exec(text);
    if (!match) {
      i = lt + 1;
      continue;
    }
    const name = match[1].toLowerCase();
    const close = text.startsWith('</', lt);
    let j = lt + 1;
    let quote = null;
    for (; j < n; j += 1) {
      const ch = text[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '>') break;
    }
    if (j >= n) break;
    const end = j + 1;
    yield {
      name,
      close,
      start: lt,
      end,
      openTag: close ? null : text.slice(lt, end),
    };
    if (!close && RAW_TEXT_TAGS.has(name)) {
      const re = new RegExp('</' + name + '\\s*>', 'ig');
      re.lastIndex = end;
      const cm = re.exec(text);
      if (cm) {
        yield {
          name,
          close: true,
          start: cm.index,
          end: cm.index + cm[0].length,
          openTag: null,
        };
        i = cm.index + cm[0].length;
        continue;
      }
      i = n;
      continue;
    }
    i = end;
  }
}

function parseAttrs(openTag) {
  const inner = openTag
    .replace(/^<\s*[a-zA-Z][a-zA-Z0-9:-]*/, '')
    .replace(/\/?>$/, '');
  const attrs = [];
  const re = /([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = re.exec(inner))) {
    attrs.push({
      name: match[1].toLowerCase(),
      value: match[2] ?? match[3] ?? match[4] ?? '',
    });
  }
  return attrs;
}

function attrValue(openTag, name) {
  for (const attr of parseAttrs(openTag)) {
    if (attr.name === name.toLowerCase()) return attr.value;
  }
  return null;
}

function localRefToRel(htmlRel, rawRef) {
  if (rawRef == null) return null;
  const ref = rawRef.trim();
  if (!ref || ref.startsWith('#')) return null;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) return null;
  let clean = ref.split('#')[0].split('?')[0];
  if (!clean) return null;
  try {
    clean = decodeURIComponent(clean);
  } catch {
    /* keep the raw text if it is not valid percent-encoding */
  }
  let joined;
  if (clean.startsWith('/')) joined = clean.slice(1);
  else joined = path.posix.join(path.posix.dirname(htmlRel), clean);
  joined = path.posix.normalize(joined);
  if (joined.startsWith('../') || joined === '..' || joined.startsWith('/')) return null;
  return joined.replace(/^\.\//, '');
}

function relativeRef(fromHtmlRel, toRel) {
  // The main page (h/main.html) keeps root-based references (see
  // rewriteHomeRefsToRoot), so its new bundle tags use root-based paths too.
  if (fromHtmlRel === HOME_PAGE_REL) return '/' + toRel.replace(/^\.?\/+/, '');
  const fromDir = path.posix.dirname(fromHtmlRel);
  let rel = path.posix.relative(fromDir === '.' ? '' : fromDir, toRel);
  if (!rel) rel = path.posix.basename(toRel);
  return rel;
}

function applyEdits(text, edits) {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].start < sorted[i - 1].end) {
      throw new Error('Internal build error: overlapping HTML edits.');
    }
  }
  let out = text;
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const edit = sorted[i];
    out = out.slice(0, edit.start) + edit.replacement + out.slice(edit.end);
  }
  return out;
}

/* ----------------------------------------------------------------- Home page */

function rootBasedRef(value) {
  const raw = String(value);
  if (!raw || raw.startsWith('#') || raw.startsWith('?') || raw.startsWith('/') ||
      /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) {
    return raw;
  }
  // The main page's relative paths resolve from the site root, so drop any
  // leading ./ and ../ parts (../study-styles/x.css at /h/main.html is /study-styles/x.css).
  return '/' + raw.replace(/^(?:\.\.?\/)+/, '');
}

/* The source main page (main.html) uses paths relative to the site root. At
 * /h/main.html those would point under /h/, so the copy published at
 * h/main.html gets root-based paths. Only real tag attributes are changed;
 * script and style text is skipped, and the source file is never written to. */
function rewriteHomeRefsToRoot(text) {
  const attrRe = /(\s(?:src|href|poster|data|action)\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi;
  const edits = [];
  for (const tag of iterTags(text)) {
    if (tag.close) continue;
    const openTag = tag.openTag.replace(attrRe, (all, pre, dq, sq) => {
      const quote = dq !== undefined ? '"' : "'";
      const value = dq !== undefined ? dq : sq;
      return pre + quote + rootBasedRef(value) + quote;
    });
    if (openTag !== tag.openTag) edits.push({ start: tag.start, end: tag.end, replacement: openTag });
  }
  return applyEdits(text, edits);
}

/* A small page that sends the browser to the main page at once and keeps the
 * query string and the #hash (for example /?nxauth=required...). The build
 * writes it at the site root, at /main.html and at the old /h/ address. */
function mainPageRedirect() {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <title>Page moved</title>',
    `  <script>window.location.replace(${JSON.stringify(HOME_URL)} + window.location.search + window.location.hash);</script>`,
    '</head>',
    '<body>',
    `  <p>The main page moved to <a href="${HOME_URL}">glaxyias.github.io${HOME_URL}</a>.</p>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

function publishHomePage() {
  const sourceMain = path.join(DIST, SOURCE_HOME_REL);
  if (!fs.existsSync(sourceMain)) throw new Error('The site source has no main.html for the main page.');
  const homeHtml = rewriteHomeRefsToRoot(fs.readFileSync(sourceMain, 'utf8'));
  writeText(path.join(DIST, HOME_PAGE_REL), homeHtml);
  fs.rmSync(sourceMain, { force: true });
  for (const rel of REDIRECT_PAGES) writeText(path.join(DIST, rel), mainPageRedirect());
}

/* The page packer swaps every page's head and noscript for its standard
   decoy, so each packed redirect page gets its own no-JavaScript path to the
   main page: a refresh and a visible link. Browsers with JavaScript run the
   packed redirect, which also keeps the query string and the #hash. */
const REDIRECT_NOSCRIPT = [
  '<noscript>',
  `  <meta http-equiv="refresh" content="0; url=${HOME_URL}">`,
  `  <p>The main page moved to <a href="${HOME_URL}">glaxyias.github.io${HOME_URL}</a>.</p>`,
  '</noscript>',
].join('\n');

function keepRedirectNoScriptFallback() {
  for (const rel of REDIRECT_PAGES) {
    const text = readText(rel);
    const next = text.replace(/<noscript>[\s\S]*?<\/noscript>/, REDIRECT_NOSCRIPT);
    if (next === text) throw new Error(`The packed redirect page ${rel} has no noscript block for the main page fallback.`);
    writeText(path.join(DIST, rel), next);
  }
}

function collectScriptEntries(text) {
  const tags = [...iterTags(text)];
  const entries = [];
  for (let i = 0; i < tags.length; i += 1) {
    const tag = tags[i];
    if (tag.name !== 'script' || tag.close) continue;
    const close = tags[i + 1];
    if (!close || close.name !== 'script' || !close.close) continue;
    const src = attrValue(tag.openTag, 'src');
    if (src !== null) {
      entries.push({
        openStart: tag.start,
        openEnd: tag.end,
        closeStart: close.start,
        closeEnd: close.end,
        openTag: tag.openTag,
        src,
      });
    }
    i += 1;
  }
  return entries;
}

function hasOnlySrcAttr(openTag) {
  const attrs = parseAttrs(openTag);
  return attrs.length === 1 && attrs[0].name === 'src';
}

/* ----------------------------------------------------------- JS transforms */

function obfuscatorOptions(tier) {
  const standard = tier === 'standard';
  return {
    compact: true,
    target: 'browser',
    seed: OBFUSCATOR_SEED,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    renameProperties: false,
    stringArray: true,
    stringArrayThreshold: 0.75,
    stringArrayEncoding: ['base64', 'rc4'],
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayIndexShift: true,
    stringArrayWrappersCount: standard ? 2 : 1,
    stringArrayWrappersType: 'variable',
    stringArrayWrappersChainedCalls: standard,
    splitStrings: true,
    splitStringsChunkLength: 10,
    controlFlowFlattening: standard,
    controlFlowFlatteningThreshold: 0.5,
    deadCodeInjection: false,
    selfDefending: false,
    debugProtection: false,
    disableConsoleOutput: false,
    simplify: true,
    unicodeEscapeSequence: false,
    numbersToExpressions: true,
    transformObjectKeys: false,
    reservedNames: [],
    reservedStrings: [],
  };
}

function obfuscateJs(source, tier) {
  try {
    return JavaScriptObfuscator.obfuscate(source, obfuscatorOptions(tier)).getObfuscatedCode();
  } catch (error) {
    throw new Error(
      `JavaScript obfuscation failed (${tier}): ${String(error && error.message ? error.message : error).slice(0, 400)}`
    );
  }
}

async function minifyJs(source) {
  const result = await esbuild.transform(source, {
    loader: 'js',
    minify: true,
    target: 'esnext',
    charset: 'utf8',
    legalComments: 'none',
    logLevel: 'silent',
  });
  return result.code;
}

async function minifyCss(source, label) {
  try {
    const result = await esbuild.transform(source, {
      loader: 'css',
      minify: true,
      charset: 'utf8',
      legalComments: 'none',
      logLevel: 'silent',
    });
    return result.code;
  } catch (error) {
    throw new Error(`${label}: CSS minification failed: ${String(error && error.message ? error.message : error).slice(0, 400)}`);
  }
}

async function validateJsSyntax(code, label) {
  try {
    await esbuild.transform(code, {
      loader: 'js',
      minify: false,
      target: 'esnext',
      charset: 'utf8',
      logLevel: 'silent',
    });
  } catch (error) {
    throw new Error(`${label}: generated JavaScript does not parse: ${String(error && error.message ? error.message : error).slice(0, 400)}`);
  }
}

async function processJsFiles(jsFiles) {
  console.log(`Minifying and obfuscating ${jsFiles.length} JavaScript files...`);
  for (const rel of jsFiles) {
    const abs = path.join(DIST, rel);
    const source = fs.readFileSync(abs, 'utf8');
    let output;
    let kind;
    if (VENDOR_JS.has(rel)) {
      output = await minifyJs(source);
      kind = 'vendor';
    } else if (!source.trim()) {
      output = '';
      kind = 'empty';
    } else if (source.trim().length < TINY_JS_BYTES) {
      output = await minifyJs(source);
      kind = 'tiny';
    } else {
      const tier = source.length > STANDARD_JS_MAX ? 'light' : 'standard';
      output = obfuscateJs(source, tier);
      await validateJsSyntax(output, rel);
      kind = tier;
    }
    stats.js[kind] += 1;
    stats.jsBytesIn += source.length;
    stats.jsBytesOut += output.length;
    const text = output.trim() ? ensureNewline(output) : '\n';
    fs.writeFileSync(abs, text, 'utf8');
  }
}

async function buildJsBundles() {
  const bundles = [];
  for (const spec of JS_BUNDLE_SPECS) {
    const parts = [];
    let total = 0;
    for (const rel of spec.files) {
      const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      parts.push(source);
      total += source.length;
    }
    const combined = parts.join('\n;\n');
    let code;
    if (combined.trim().length < TINY_JS_BYTES) code = await minifyJs(combined);
    else code = obfuscateJs(combined, combined.length > STANDARD_JS_MAX ? 'light' : 'standard');
    await validateJsSyntax(code, `bundle ${spec.name}`);
    const hash = shortHash(code);
    const outRel = `nx-build/js/${spec.name}.${hash}.js`;
    writeText(path.join(DIST, outRel), ensureNewline(code));
    bundles.push({ spec, rel: outRel, bytes: code.length, sourceBytes: total, pages: new Set() });
  }
  return bundles;
}

function rewriteJsBundlesInHtml(htmlRel, text, bundles) {
  const entries = collectScriptEntries(text).filter(
    (entry) => hasOnlySrcAttr(entry.openTag) && localRefToRel(htmlRel, entry.src) !== null
  );
  if (entries.length === 0) return { text, used: [] };

  const edits = [];
  const used = [];
  for (let idx = 0; idx < entries.length; idx += 1) {
    for (const bundle of bundles) {
      const files = bundle.spec.files;
      if (idx + files.length > entries.length) continue;
      let matches = true;
      for (let k = 0; k < files.length; k += 1) {
        const entry = entries[idx + k];
        if (localRefToRel(htmlRel, entry.src) !== files[k]) {
          matches = false;
          break;
        }
        if (k > 0) {
          const gap = text.slice(entries[idx + k - 1].closeEnd, entry.openStart);
          if (!/^\s*$/.test(gap)) {
            matches = false;
            break;
          }
        }
      }
      if (!matches) continue;
      const first = entries[idx];
      const last = entries[idx + files.length - 1];
      edits.push({
        start: first.openStart,
        end: last.closeEnd,
        replacement: `<script src="${relativeRef(htmlRel, bundle.rel)}"></script>`,
      });
      used.push(bundle.spec.name);
      bundle.pages.add(htmlRel);
      idx += files.length - 1;
      break;
    }
  }
  if (edits.length === 0) return { text, used };
  return { text: applyEdits(text, edits), used };
}

/* --------------------------------------------------------- Inline HTML JS/CSS */

function isVendorInlineScript(code) {
  // Embedded third-party runtimes (Ultraviolet, BareMux, TensorFlow.js) are
  // already minified and often use syntax that generic parsers reject. Keep
  // them byte-for-byte as they are in the source.
  return /\/\/[#@]\s*sourceMappingURL=/.test(code);
}

function escapeInlineScript(code) {
  // Keep inline scripts from switching the HTML parser into its legacy
  // script-comment states. Both escapes are identity escapes inside JS
  // strings/regexes, and the result is syntax-checked by the caller.
  return code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

async function processInlineHtml(htmlRel, text) {
  const tags = [...iterTags(text)];
  const edits = [];
  const pageCounts = { standard: 0, light: 0, tiny: 0, vendor: 0, styles: 0, invalidLegacy: 0 };
  let blockNumber = 0;

  for (let i = 0; i < tags.length; i += 1) {
    const tag = tags[i];
    if (tag.close) continue;
    if (tag.name !== 'script' && tag.name !== 'style') continue;
    const close = tags[i + 1];
    if (!close || close.name !== tag.name || !close.close) continue;
    const inner = text.slice(tag.end, close.start);
    if (!inner.trim()) continue;

    if (tag.name === 'style') {
      const type = (attrValue(tag.openTag, 'type') || '').trim().toLowerCase();
      if (type && type !== 'text/css') continue;
      const out = (await minifyCss(inner, `${htmlRel} inline style`)).trim();
      if (!out) {
        edits.push({ start: tag.end, end: close.start, replacement: '' });
      } else {
        if (/<\/style/i.test(out)) {
          throw new Error(`${htmlRel}: minified inline style contains a closing style tag.`);
        }
        edits.push({ start: tag.end, end: close.start, replacement: `\n${out}\n` });
      }
      pageCounts.styles += 1;
      continue;
    }

    const src = attrValue(tag.openTag, 'src');
    if (src !== null) continue;
    const type = (attrValue(tag.openTag, 'type') || '').trim().toLowerCase();
    if (!JS_SCRIPT_TYPES.has(type)) continue;

    const trimmed = inner.trim();
    if (isVendorInlineScript(trimmed)) {
      pageCounts.vendor += 1;
      continue;
    }

    blockNumber += 1;
    try {
      await esbuild.transform(trimmed, {
        loader: 'js',
        minify: false,
        charset: 'utf8',
        logLevel: 'silent',
      });
    } catch (error) {
      // The main page (h/main.html) has an old host-lock inline script with
      // literal newlines inside a double-quoted string, so browsers throw a
      // SyntaxError and the script never runs. The production gate replaces
      // it. Drop it from dist (the source stays untouched); any other invalid
      // inline JS fails builds.
      if (htmlRel === HOME_PAGE_REL && /SITE LOCKED/.test(trimmed) && /var ALLOWED\s*=/.test(trimmed)) {
        pageCounts.invalidLegacy += 1;
        edits.push({ start: tag.start, end: close.end, replacement: '' });
        continue;
      }
      throw new Error(
        `${htmlRel}: inline script #${blockNumber} is not valid JavaScript in the source: ` +
          String(error && error.message ? error.message : error).split('\n').slice(0, 3).join(' | ')
      );
    }

    let output;
    if (trimmed.length < TINY_JS_BYTES) {
      output = (await minifyJs(trimmed)).trim();
      pageCounts.tiny += 1;
    } else {
      const tier = trimmed.length > STANDARD_JS_MAX ? 'light' : 'standard';
      output = obfuscateJs(trimmed, tier).trim();
      await validateJsSyntax(output, `${htmlRel}: inline script #${blockNumber}`);
      pageCounts[tier] += 1;
    }
    if (!output) {
      edits.push({ start: tag.end, end: close.start, replacement: '' });
      continue;
    }
    const escaped = escapeInlineScript(output);
    await validateJsSyntax(escaped, `${htmlRel}: inline script #${blockNumber}`);
    edits.push({ start: tag.end, end: close.start, replacement: `\n${escaped}\n` });
  }

  const out = edits.length ? applyEdits(text, edits) : text;
  stats.inline.jsStandard += pageCounts.standard;
  stats.inline.jsLight += pageCounts.light;
  stats.inline.jsTiny += pageCounts.tiny;
  stats.inline.jsVendor += pageCounts.vendor;
  stats.inline.invalidLegacy += pageCounts.invalidLegacy;
  stats.inline.styles += pageCounts.styles;
  return out;
}

/* --------------------------------------------------------------- CSS steps */

async function processCssFiles(cssFiles) {
  console.log(`Minifying ${cssFiles.length} CSS files...`);
  for (const rel of cssFiles) {
    const abs = path.join(DIST, rel);
    const source = fs.readFileSync(abs, 'utf8');
    let output = await minifyCss(source, rel);
    if (!output.trim()) output = '';
    else {
      if (/<\/style/i.test(output)) throw new Error(`${rel}: minified CSS contains a closing style tag.`);
    }
    stats.cssFiles += 1;
    stats.cssBytesIn += source.length;
    stats.cssBytesOut += output.length;
    fs.writeFileSync(abs, output.trim() ? ensureNewline(output) : '\n', 'utf8');
  }
}

function linkBundleInfo(htmlRel, tag) {
  if (tag.name !== 'link' || tag.close) return null;
  const attrs = parseAttrs(tag.openTag);
  if (!attrs.every((attr) => ['rel', 'href', 'type'].includes(attr.name))) return null;
  const relAttr = attrs.find((attr) => attr.name === 'rel');
  const hrefAttr = attrs.find((attr) => attr.name === 'href');
  if (!relAttr || !hrefAttr) return null;
  if (!relAttr.value.toLowerCase().split(/\s+/).includes('stylesheet')) return null;
  const typeAttr = attrs.find((attr) => attr.name === 'type');
  if (typeAttr && typeAttr.value.trim() && typeAttr.value.trim().toLowerCase() !== 'text/css') return null;
  const targetRel = localRefToRel(htmlRel, hrefAttr.value);
  if (!targetRel) return null;
  if (CSS_BUNDLE_EXCLUDE.has(targetRel)) return null;
  if (!fs.existsSync(path.join(DIST, targetRel))) return null;
  return { targetRel };
}

async function getCssBundle(cssRels, cache, buildResults) {
  const key = cssRels.join('\n');
  if (cache.has(key)) return cache.get(key);
  const imports = cssRels.map((rel) => `@import "./${rel}";`).join('\n') + '\n';
  const outDir = path.join(DIST, 'nx-build', 'css');
  fs.mkdirSync(outDir, { recursive: true });
  let result;
  try {
    result = await esbuild.build({
      stdin: {
        contents: imports,
        resolveDir: DIST,
        sourcefile: 'bundle-entry.css',
        loader: 'css',
      },
      bundle: true,
      minify: true,
      write: false,
      outfile: path.join(outDir, 'bundle.css'),
      charset: 'utf8',
      legalComments: 'none',
      logLevel: 'silent',
    });
  } catch (error) {
    throw new Error(`CSS bundle failed (${cssRels.join(', ')}): ${String(error && error.message ? error.message : error).slice(0, 500)}`);
  }
  const output = result.outputFiles.find((file) => file.path.endsWith('.css')) || result.outputFiles[0];
  let content = output.text;
  if (!content.trim()) throw new Error(`CSS bundle is empty: ${cssRels.join(', ')}`);
  if (/<\/style/i.test(content)) throw new Error(`CSS bundle contains a closing style tag: ${cssRels.join(', ')}`);
  if (!content.endsWith('\n')) content += '\n';
  const hash = shortHash(content);
  const bundleRel = `nx-build/css/bundle.${hash}.css`;
  writeText(path.join(DIST, bundleRel), content);
  const entry = { rel: bundleRel, bytes: Buffer.byteLength(content) };
  cache.set(key, entry);
  buildResults.push({ rel: bundleRel, sources: cssRels, bytes: entry.bytes });
  return entry;
}

async function rewriteCssBundlesInHtml(htmlRel, text, cache, buildResults) {
  const tags = [...iterTags(text)];
  const infos = tags.map((tag) => linkBundleInfo(htmlRel, tag));
  const edits = [];
  let bundlesUsed = 0;

  for (let i = 0; i < tags.length; i += 1) {
    if (!infos[i]) continue;
    let j = i;
    while (j + 1 < tags.length && infos[j + 1]) {
      const gap = text.slice(tags[j].end, tags[j + 1].start);
      if (!/^\s*$/.test(gap)) break;
      j += 1;
    }
    if (j > i) {
      const run = [];
      for (let k = i; k <= j; k += 1) run.push(infos[k].targetRel);
      const bundle = await getCssBundle(run, cache, buildResults);
      edits.push({
        start: tags[i].start,
        end: tags[j].end,
        replacement: `<link rel="stylesheet" href="${relativeRef(htmlRel, bundle.rel)}">`,
      });
      bundlesUsed += run.length;
      i = j;
    }
  }

  if (edits.length === 0) return { text, bundlesUsed: 0 };
  return { text: applyEdits(text, edits), bundlesUsed };
}

/* -------------------------------------------------------- Python build steps */

function runPython(args, label) {
  console.log(`Running ${label}...`);
  const result = spawnSync(PYTHON, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw new Error(`${label}: could not start ${PYTHON}: ${result.error.message}`);
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.status !== 0) {
    if (result.stderr) process.stderr.write(result.stderr);
    throw new Error(`${label} failed with exit code ${result.status}`);
  }
  if (result.stderr) process.stderr.write(result.stderr);
  return result.stdout || '';
}

function preflightPython() {
  const result = spawnSync(PYTHON, ['-c', 'import fontTools, brotli'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(
      `Python modules "fonttools" and "brotli" are required by the font step.\n` +
        `Install them (pip install "fonttools==4.69.1" "brotli==1.2.1") or point PYTHON at a Python that has them.\n` +
        (result.stderr || '')
    );
  }
}

/* ------------------------------------------------------------- Domain gate */

function buildGateSource(hosts) {
  const hostList = JSON.stringify(hosts);
  const style =
    'html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;' +
    'background:#07060b;color:#f5f5f5;font:600 clamp(18px,4vw,28px)/1.5 system-ui,-apple-system,Segoe UI,sans-serif;' +
    'text-align:center;padding:24px;box-sizing:border-box}';
  return (
    '(function(){' +
    'var h=(location.hostname||"").toLowerCase();' +
    `var ok=${hostList};` +
    'if(ok.indexOf(h)!==-1)return;' +
    `var msg=${JSON.stringify(GATE_MESSAGE)};` +
    "var d='<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>L bozo</title>' +
    `<style>${style}</style></head><body><p>' + msg + '</p></body></html>';` +
    'var done=false;' +
    'try{document.open();document.write(d);document.close();done=true;}catch(e){}' +
    'try{window.stop();}catch(e){}' +
    'if(!done){try{document.documentElement.innerHTML=' +
    '"<head><meta charset=\\"utf-8\\"><title>L bozo</title><style>' + style + '</style></head><body><p>"+msg+"</p></body>";}catch(e){}}' +
    'try{Object.freeze(document);}catch(e){}' +
    '})();'
  );
}

function injectDomainGate(htmlRel, text, gateSource) {
  if (text.includes(GATE_MARKER)) throw new Error(`${htmlRel}: already has a domain gate.`);
  const tags = [...iterTags(text)];
  const head = tags.find((tag) => tag.name === 'head' && !tag.close);
  if (!head) throw new Error(`${htmlRel}: no <head> tag found for the domain gate.`);
  const snippet = `<script ${GATE_MARKER}>${gateSource}</script>`;
  return text.slice(0, head.end) + snippet + text.slice(head.end);
}

/* ------------------------------------------------------------ Verification */

function verifyAssetRefs(htmlFiles) {
  const attrChecks = new Map([
    ['script', ['src']],
    ['img', ['src']],
    ['source', ['src']],
    ['audio', ['src']],
    ['video', ['src', 'poster']],
    ['iframe', ['src']],
    ['embed', ['src']],
    ['object', ['data']],
    ['input', ['src']],
  ]);
  const linkRels = new Set(['stylesheet', 'icon', 'apple-touch-icon', 'manifest', 'preload']);
  const missing = [];
  for (const rel of htmlFiles) {
    const text = readText(rel);
    const allowed = ALLOWED_MISSING_ASSETS.get(rel) || new Set();
    for (const tag of iterTags(text)) {
      if (tag.close) continue;
      let attrs;
      if (tag.name === 'link') {
        const relTokens = (attrValue(tag.openTag, 'rel') || '').toLowerCase().split(/\s+/);
        if (!relTokens.some((value) => linkRels.has(value))) continue;
        attrs = ['href'];
      } else if (attrChecks.has(tag.name)) {
        attrs = attrChecks.get(tag.name);
      } else {
        continue;
      }
      for (const attrName of attrs) {
        const rawRef = attrValue(tag.openTag, attrName);
        if (rawRef === null) continue;
        const targetRel = localRefToRel(rel, rawRef);
        if (!targetRel) continue;
        if (fs.existsSync(path.join(DIST, targetRel))) continue;
        const rawBase = rawRef.trim().split('?')[0].split('#')[0];
        if (!allowed.has(rawBase) && !allowed.has(targetRel)) {
          missing.push(`${rel}: ${tag.name} ${attrName}="${rawRef}" -> ${targetRel}`);
        }
      }
    }
  }
  if (missing.length) {
    throw new Error('Broken local asset references in production HTML:\n  ' + missing.join('\n  '));
  }
}

function verifyCssBundleUrls() {
  const files = walkRelFiles().filter((rel) => rel.startsWith('nx-build/css/') && rel.endsWith('.css'));
  const missing = [];
  for (const rel of files) {
    const css = readText(rel);
    const re = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']+))\s*\)/g;
    let m;
    while ((m = re.exec(css))) {
      const raw = (m[1] ?? m[2] ?? m[3] ?? '').trim();
      if (!raw || raw.startsWith('#') || /^(?:data:|https?:|\/\/)/i.test(raw)) continue;
      let clean = raw.split('#')[0].split('?')[0];
      try {
        clean = decodeURIComponent(clean);
      } catch {
        /* ignore */
      }
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), clean));
      if (!fs.existsSync(path.join(DIST, target))) {
        missing.push(`${rel}: url(${raw}) -> ${target}`);
      }
    }
  }
  if (missing.length) throw new Error('Broken URLs in CSS bundles:\n  ' + missing.join('\n  '));
}

function resolveVersion() {
  if (process.env.BUILD_VERSION && /^\d+$/.test(process.env.BUILD_VERSION.trim())) {
    return Number(process.env.BUILD_VERSION.trim());
  }
  if (process.env.SOURCE_DATE_EPOCH && /^\d+$/.test(process.env.SOURCE_DATE_EPOCH.trim())) {
    return Number(process.env.SOURCE_DATE_EPOCH.trim()) * 1000;
  }
  try {
    const git = spawnSync('git', ['-C', ROOT, 'log', '-1', '--format=%ct'], {
      encoding: 'utf8',
    });
    if (git.status === 0 && /^\d+$/.test(git.stdout.trim())) {
      return Number(git.stdout.trim()) * 1000;
    }
  } catch {
    /* fall back to the source version */
  }
  try {
    const sourceVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
    if (sourceVersion && Number.isFinite(Number(sourceVersion.version))) {
      return Number(sourceVersion.version);
    }
  } catch {
    /* fall through */
  }
  return 0;
}

/* ------------------------------------------------------------------- Main */

async function main() {
  const options = parseCli(process.argv.slice(2));
  previewMode = options.preview;
  if (previewMode) {
    const extra = (process.env.NX_PREVIEW_HOSTS || '')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);
    allowedHosts = [...new Set([...PRODUCTION_HOSTS, ...PREVIEW_LOCAL_HOSTS, ...extra])];
  } else {
    allowedHosts = [...PRODUCTION_HOSTS];
  }

  stats = {
    copiedFiles: 0,
    copiedBytes: 0,
    js: { standard: 0, light: 0, tiny: 0, vendor: 0, empty: 0 },
    jsBytesIn: 0,
    jsBytesOut: 0,
    inline: { jsStandard: 0, jsLight: 0, jsTiny: 0, jsVendor: 0, styles: 0, invalidLegacy: 0 },
    cssFiles: 0,
    cssBytesIn: 0,
    cssBytesOut: 0,
    cssBundles: [],
    pagesWithCssBundles: 0,
    gatedPages: 0,
    packedPages: 0,
    skippedPackedPages: 0,
  };

  if (!fs.existsSync(path.join(ROOT, SOURCE_HOME_REL))) {
    throw new Error(`Source root does not look like the site (no main.html): ${ROOT}`);
  }
  if (path.resolve(DIST) === path.resolve(ROOT) || path.basename(DIST) !== 'dist') {
    throw new Error('Refusing to build: output directory must be a separate dist/ folder.');
  }

  preflightPython();
  if (previewMode) {
    console.warn('PREVIEW BUILD: local hosts are allowed by the domain gate. Do not deploy this dist/.');
  }

  fs.rmSync(DIST, { recursive: true, force: true });
  console.log('Copying source files into dist/ (source tree stays untouched)...');
  copySite(ROOT, DIST);
  publishHomePage();

  const htmlFiles = walkRelFiles().filter((rel) => rel.endsWith('.html'));
  const jsFiles = walkRelFiles().filter((rel) => rel.endsWith('.js'));
  const cssFiles = walkRelFiles().filter((rel) => rel.endsWith('.css'));

  // 1. JavaScript files.
  await processJsFiles(jsFiles);

  // 2. Safe JS bundles + tag rewrite.
  const jsBundles = await buildJsBundles();
  let jsBundleUses = 0;
  for (const htmlRel of htmlFiles) {
    const text = readText(htmlRel);
    const result = rewriteJsBundlesInHtml(htmlRel, text, jsBundles);
    if (result.used.length) {
      writeText(path.join(DIST, htmlRel), result.text);
      jsBundleUses += result.used.length;
    }
  }
  for (const bundle of jsBundles) {
    console.log(
      `  JS bundle ${bundle.rel}: ${bundle.sourceBytes} -> ${bundle.bytes} bytes, used on ` +
        `${bundle.pages.size} page(s)${bundle.pages.size ? '' : ' (not referenced; adjust the matcher or spec)'}`
    );
    if (bundle.pages.size === 0) {
      throw new Error(`JS bundle ${bundle.spec.name} was not applied to any page.`);
    }
  }
  console.log(`  JS bundle tag groups replaced: ${jsBundleUses}`);

  // 3. Inline script/style blocks in every HTML page.
  console.log('Processing inline <script> and <style> blocks...');
  for (const htmlRel of htmlFiles) {
    const text = readText(htmlRel);
    const out = await processInlineHtml(htmlRel, text);
    if (out !== text) writeText(path.join(DIST, htmlRel), out);
  }

  // 4. Font glyph obfuscation (runs on dist only).
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-prod-build-'));
  try {
    runPython(
      [
        path.join(ROOT, 'font-tools', 'page-font.py'),
        '--root',
        DIST,
        '--font',
        path.join(ROOT, 'font-tools', 'fonts', 'Study-Base.ttf'),
        '--out-font',
        path.join(DIST, 'typefaces', 'study-text.woff2'),
        '--css',
        path.join(DIST, 'study-styles', 'page-font.css'),
        '--map',
        path.join(tmpDir, 'study-font-map.json'),
      ],
      'font glyph obfuscation'
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  // The font step adds a style sheet link and a font preload using paths
  // relative to the page (for example ../study-styles/page-font.css). Keep
  // the main page fully root-based so the same file works at /h/main.html and
  // in the offline and file test builds.
  writeText(path.join(DIST, HOME_PAGE_REL), rewriteHomeRefsToRoot(readText(HOME_PAGE_REL)));

  // 5. CSS minification (includes the generated page-font.css).
  await processCssFiles(cssFiles);

  // 6. CSS bundles for consecutive local stylesheet links.
  console.log('Bundling local stylesheets...');
  const cssCache = new Map();
  for (const htmlRel of htmlFiles) {
    const text = readText(htmlRel);
    const result = await rewriteCssBundlesInHtml(htmlRel, text, cssCache, stats.cssBundles);
    if (result.bundlesUsed > 0) {
      writeText(path.join(DIST, htmlRel), result.text);
      stats.pagesWithCssBundles += 1;
    }
  }
  verifyCssBundleUrls();
  console.log(`  CSS bundles created: ${stats.cssBundles.length}; pages updated: ${stats.pagesWithCssBundles}`);

  // 7. Verify local script/style references before packing hides them.
  verifyAssetRefs(htmlFiles);

  // 8. Scramble pages with the existing packer, writing only inside dist/.
  runPython(
    [path.join(ROOT, 'page-scripts', 'pack-pages.py'), '--root', DIST],
    'page scrambling'
  );
  const verifyOut = runPython(
    [path.join(ROOT, 'page-scripts', 'pack-pages.py'), '--root', DIST, '--verify'],
    'packed page verification'
  );
  const verifiedMatch = verifyOut.match(/verified scrambled pages:\s*(\d+)/);
  stats.packedPages = verifiedMatch ? Number(verifiedMatch[1]) : 0;
  stats.skippedPackedPages = htmlFiles.length - stats.packedPages;
  if (stats.packedPages <= 0) throw new Error('Page scrambling verification reported no pages.');

  // 8b. The packed redirect pages keep a no-JavaScript path to the main page.
  keepRedirectNoScriptFallback();

  // 9. Domain gate on every production HTML page (runs before any other script).
  const gateSource = buildGateSource(allowedHosts);
  for (const htmlRel of htmlFiles) {
    const text = readText(htmlRel);
    writeText(path.join(DIST, htmlRel), injectDomainGate(htmlRel, text, gateSource));
    stats.gatedPages += 1;
  }

  // 10. Version stamp (same input + same commit/time => same output).
  const version = resolveVersion();
  writeText(path.join(DIST, 'version.json'), JSON.stringify({ version }) + '\n');

  // 11. Final checks.
  for (const htmlRel of htmlFiles) {
    const text = readText(htmlRel);
    const gateCount = text.split(GATE_MARKER).length - 1;
    if (gateCount !== 1) throw new Error(`${htmlRel}: expected one domain gate, found ${gateCount}.`);
    if (!text.includes(GATE_MESSAGE)) throw new Error(`${htmlRel}: domain gate message is missing.`);
  }
  if (!previewMode) {
    for (const htmlRel of htmlFiles) {
      const text = readText(htmlRel);
      if (/localhost|127\.0\.0\.1|\[::1\]/.test(text.slice(text.indexOf(GATE_MARKER), text.indexOf(GATE_MARKER) + 400))) {
        throw new Error(`${htmlRel}: strict production gate unexpectedly allows a local host.`);
      }
    }
  }
  const packedCheck = verifyOut.match(/verified scrambled pages:\s*(\d+)/);
  if (!packedCheck) throw new Error('Could not read packed page verification output.');

  for (const forbidden of ['scripts', 'node_modules', 'package.json', 'package-lock.json', '.github']) {
    if (fs.existsSync(path.join(DIST, forbidden))) {
      throw new Error(`dist/ must not include build/dev path: ${forbidden}`);
    }
  }
  const mapFiles = walkRelFiles().filter((rel) => rel.endsWith('.map'));
  if (mapFiles.length) throw new Error('Source maps must not be shipped: ' + mapFiles.join(', '));
  const builtVersion = JSON.parse(readText('version.json'));
  if (!builtVersion || !Number.isFinite(Number(builtVersion.version))) {
    throw new Error('dist/version.json is invalid.');
  }

  const finalFiles = walkRelFiles();
  let totalBytes = 0;
  for (const rel of finalFiles) totalBytes += fs.statSync(path.join(DIST, rel)).size;

  console.log('\nProduction build complete.');
  console.log(`  Source copied: ${stats.copiedFiles} files (${(stats.copiedBytes / 1024 / 1024).toFixed(2)} MiB)`);
  console.log(
    `  JS files: standard=${stats.js.standard}, light=${stats.js.light}, tiny=${stats.js.tiny}, ` +
      `vendor=${stats.js.vendor}, empty=${stats.js.empty} ` +
      `(${(stats.jsBytesIn / 1024).toFixed(0)} -> ${(stats.jsBytesOut / 1024).toFixed(0)} KiB)`
  );
  console.log(
    `  Inline JS: standard=${stats.inline.jsStandard}, light=${stats.inline.jsLight}, ` +
      `tiny=${stats.inline.jsTiny}, vendor kept=${stats.inline.jsVendor}, invalid legacy dropped=${stats.inline.invalidLegacy}; ` +
      `inline styles=${stats.inline.styles}`
  );
  console.log(
    `  CSS files: ${stats.cssFiles} (${(stats.cssBytesIn / 1024).toFixed(0)} -> ${(stats.cssBytesOut / 1024).toFixed(0)} KiB); ` +
      `bundles=${stats.cssBundles.length}, pages with bundles=${stats.pagesWithCssBundles}`
  );
  console.log(`  JS bundles: ${jsBundles.length}`);
  console.log(`  HTML pages: ${stats.gatedPages} gated; packed=${stats.packedPages}, skipped=${stats.skippedPackedPages}`);
  console.log(`  version.json: ${builtVersion.version}`);
  console.log(`  dist total: ${finalFiles.length} files, ${(totalBytes / 1024 / 1024).toFixed(2)} MiB`);
  console.log(`  Allowed hosts: ${allowedHosts.join(', ')}${previewMode ? ' (PREVIEW BUILD)' : ''}`);
}

main().catch((error) => {
  console.error('\nProduction build FAILED:\n' + (error && error.stack ? error.stack : String(error)));
  process.exit(1);
});
