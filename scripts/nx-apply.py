# Applies the root no-JavaScript fallback and the 404 home link edits.
import os
import sys

base = sys.argv[1] if len(sys.argv) > 1 else "."


def edit(rel, pairs):
    full = os.path.join(base, rel)
    with open(full, encoding="utf-8", newline="") as f:
        text = f.read()
    for old, new in pairs:
        n = text.count(old)
        if n != 1:
            print("MATCH_COUNT %d in %s for: %r" % (n, rel, old[:80]))
            sys.exit(1)
        text = text.replace(old, new)
    with open(full, "w", encoding="utf-8", newline="") as f:
        f.write(text)


edit("404.html", [
    (
        r'''      <a href="/" class="cyber-btn">
        <i class="fa-solid fa-arrow-left"></i> Return to Main Index''',
        r'''      <a href="/h/" class="cyber-btn">
        <i class="fa-solid fa-arrow-left"></i> Return to Main Index''',
    ),
])

edit("scripts/build-production.mjs", [
    (
        r'''    `  <script>window.location.replace(${JSON.stringify(HOME_URL)} + window.location.search + window.location.hash);</script>`,
    `  <noscript><meta http-equiv="refresh" content="0; url=${HOME_URL}"></noscript>`,
    '</head>',''',
        r'''    `  <script>window.location.replace(${JSON.stringify(HOME_URL)} + window.location.search + window.location.hash);</script>`,
    '</head>',''',
    ),
    (
        r'''function publishHomePage() {
  const rootIndex = path.join(DIST, 'index.html');
  if (!fs.existsSync(rootIndex)) throw new Error('The site source has no index.html for the main page.');
  const homeHtml = rewriteHomeRefsToRoot(fs.readFileSync(rootIndex, 'utf8'));
  writeText(path.join(DIST, HOME_PAGE_REL), homeHtml);
  fs.rmSync(rootIndex, { force: true });
  writeText(rootIndex, rootRedirectPage());
}''',
        r'''function publishHomePage() {
  const rootIndex = path.join(DIST, 'index.html');
  if (!fs.existsSync(rootIndex)) throw new Error('The site source has no index.html for the main page.');
  const homeHtml = rewriteHomeRefsToRoot(fs.readFileSync(rootIndex, 'utf8'));
  writeText(path.join(DIST, HOME_PAGE_REL), homeHtml);
  fs.rmSync(rootIndex, { force: true });
  writeText(rootIndex, rootRedirectPage());
}

/* The page packer swaps every page's head and noscript for its standard
   decoy, so the packed root redirect page gets its own no-JavaScript path to
   the main page: a refresh and a visible link. Browsers with JavaScript run
   the packed redirect, which also keeps the query string and the #hash. */
const ROOT_NOSCRIPT = [
  '<noscript>',
  `  <meta http-equiv="refresh" content="0; url=${HOME_URL}">`,
  `  <p>The main page moved to <a href="${HOME_URL}">glaxyias.github.io${HOME_URL}</a>.</p>`,
  '</noscript>',
].join('\n');

function keepRootNoScriptFallback() {
  const text = readText('index.html');
  const next = text.replace(/<noscript>[\s\S]*?<\/noscript>/, ROOT_NOSCRIPT);
  if (next === text) throw new Error('The packed root page has no noscript block for the main page fallback.');
  writeText(path.join(DIST, 'index.html'), next);
}''',
    ),
    (
        r'''  if (stats.packedPages <= 0) throw new Error('Page scrambling verification reported no pages.');

  // 9. Domain gate on every production HTML page (runs before any other script).''',
        r'''  if (stats.packedPages <= 0) throw new Error('Page scrambling verification reported no pages.');

  // 8b. The packed root page keeps a no-JavaScript path to the main page.
  keepRootNoScriptFallback();

  // 9. Domain gate on every production HTML page (runs before any other script).''',
    ),
])

print("NX_APPLY_OK")
