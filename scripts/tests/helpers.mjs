import { expect } from '@playwright/test';

export const BASE_URL = `http://127.0.0.1:${Number(process.env.NX_SMOKE_PORT || 4173)}`;

/*
 * Known problems that already exist on the readable site. They are allowed so
 * the smoke test fails only on new breakage. Keep this list in sync with the
 * "Known existing issues" section of README.md.
 */
export const KNOWN_PREEXISTING = [
  {
    name: 'planet-notes is missing its script, stylesheet and favicon',
    pages: ['/activities/planet-notes/index.html'],
    urls: [
      /^\/activities\/planet-notes\/script\.js$/,
      /^\/activities\/planet-notes\/styles\.css$/,
      /^\/activities\/planet-notes\/favicon\.ico$/,
    ],
  },
  {
    name: 'study-desktop is missing /style.css and the embedded /uv/sw.js',
    pages: ['/activities/study-desktop/index.html'],
    urls: [/^\/style\.css$/, /^\/uv\/sw\.js$/],
    consoleTexts: [/^A bad HTTP response code \(404\) was received when fetching the script\.$/],
    pageErrors: [
      /^SyntaxError: Invalid hexadecimal escape sequence$/,
      /^ReferenceError: Ultraviolet is not defined$/,
      /^TypeError: Cannot read properties of undefined \(reading 'EventEmitter'\)$/,
      /^SyntaxError: Invalid or unexpected token$/,
      /^ReferenceError: connection is not defined$/,
      /^TypeError: Cannot read properties of null \(reading 'addEventListener'\)$/,
      /^TypeError: Failed to register a ServiceWorker .*\/uv\/sw\.js.*404/,
    ],
  },
  {
    name: 'chat sign-in helper is missing from the repository',
    pages: ['*'],
    urls: [/^\/study-groups\/student-pass\.js$/],
  },
  {
    name: 'some lesson book-cover images are missing on the original site',
    pages: ['*'],
    urls: [/^\/lessons\/book-covers\//],
  },
];

/* Console errors caused only by a third-party service being slow or blocked. */
const GLOBAL_CONSOLE_TEXT_ALLOW = [/^\[System Error\] Live weather lookup stalled/];

function pathOf(rawUrl) {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl;
  }
}

function originOf(rawUrl) {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return '';
  }
}

function displayUrl(rawUrl) {
  const origin = originOf(rawUrl);
  return origin === BASE_URL ? pathOf(rawUrl) : rawUrl;
}

/**
 * Watch one page for failed requests, HTTP errors, console errors and uncaught
 * exceptions. Call `setPath()` before navigating, then `expectClean()` at the
 * end of the test.
 */
export function trackPage(page, options = {}) {
  const allow = options.allow || KNOWN_PREEXISTING;
  const origin = options.origin || BASE_URL;
  const state = {
    path: null,
    responses: [],
    failures: [],
    consoleErrors: [],
    pageErrors: [],
  };

  const isSameOrigin = (rawUrl) => originOf(rawUrl) === origin;

  const rulesForPath = (rulePath) =>
    allow.filter((rule) => {
      const pages = rule.pages || ['*'];
      if (pages.includes('*')) return true;
      if (!rulePath) return true;
      return pages.includes(rulePath);
    });

  const matchesUrl = (rulePath, rawUrl) => {
    const pathname = pathOf(rawUrl);
    return rulesForPath(rulePath).some((rule) => (rule.urls || []).some((re) => re.test(pathname)));
  };

  const onResponse = (response) => {
    if (response.status() < 400) return;
    state.responses.push({ status: response.status(), url: response.url() });
  };

  const onRequestFailed = (request) => {
    const rawUrl = request.url();
    if (!isSameOrigin(rawUrl)) return;
    const errorText = request.failure()?.errorText || 'unknown error';
    if (errorText === 'net::ERR_ABORTED') return;
    state.failures.push({ url: rawUrl, error: errorText });
  };

  const onConsole = (message) => {
    if (message.type() !== 'error') return;
    const text = message.text().replace(/\s+/g, ' ').trim();
    const rawUrl = message.location()?.url || '';
    state.consoleErrors.push({ text, url: rawUrl });
  };

  const onPageError = (error) => {
    state.pageErrors.push(String(error).replace(/\s+/g, ' ').trim());
  };

  page.on('response', onResponse);
  page.on('requestfailed', onRequestFailed);
  page.on('console', onConsole);
  page.on('pageerror', onPageError);

  function setPath(rulePath) {
    state.path = rulePath;
  }

  function unexpected() {
    const badResponses = state.responses
      .filter((entry) => isSameOrigin(entry.url) && !matchesUrl(state.path, entry.url))
      .map((entry) => ({ status: entry.status, url: displayUrl(entry.url) }));

    const failedRequests = state.failures
      .filter((entry) => !matchesUrl(state.path, entry.url))
      .map((entry) => ({ url: displayUrl(entry.url), error: entry.error }));

    const rules = rulesForPath(state.path);

    const consoleErrors = state.consoleErrors.filter((entry) => {
      if (GLOBAL_CONSOLE_TEXT_ALLOW.some((re) => re.test(entry.text))) return false;
      if (entry.url && !isSameOrigin(entry.url) && /^Failed to load resource:/.test(entry.text)) return false;
      if (entry.url && matchesUrl(state.path, entry.url)) return false;
      // A missing script or stylesheet is served the HTML 404 page, so Chrome
      // also logs a MIME-type refusal for the same allowlisted URL.
      const refused = entry.text.match(/^Refused to (?:apply style|execute script) from '([^']+)'/);
      if (refused && (!isSameOrigin(refused[1]) || matchesUrl(state.path, refused[1]))) return false;
      if (rules.some((rule) => (rule.consoleTexts || []).some((re) => re.test(entry.text)))) return false;
      return true;
    });

    const pageErrors = state.pageErrors.filter(
      (text) => !rules.some((rule) => (rule.pageErrors || []).some((re) => re.test(text)))
    );

    return { badResponses, failedRequests, consoleErrors, pageErrors };
  }

  function expectClean(extraMessage = '') {
    const found = unexpected();
    const details = {
      ...found,
      consoleErrors: found.consoleErrors.map((entry) =>
        entry.url ? `${entry.text} [${displayUrl(entry.url)}]` : entry.text
      ),
    };
    expect(
      details,
      `Unexpected browser problems${extraMessage ? ` on ${extraMessage}` : ''}:\n${JSON.stringify(details, null, 2)}`
    ).toEqual({ badResponses: [], failedRequests: [], consoleErrors: [], pageErrors: [] });
  }

  function dispose() {
    page.off('response', onResponse);
    page.off('requestfailed', onRequestFailed);
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }

  return { state, setPath, unexpected, expectClean, dispose };
}
