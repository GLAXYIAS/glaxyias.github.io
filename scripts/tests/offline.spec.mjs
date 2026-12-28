import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OFFLINE_FILE = path.join(ROOT, 'dist-offline', 'index.html');
const OFFLINE_URL = pathToFileURL(OFFLINE_FILE).href;

// The weather widget tries its live lookup, which fails closed inside the
// offline copy without touching the network. No other console error is OK.
const ALLOWED_CONSOLE_ERRORS = [/\[System Error\] Live weather lookup stalled/];

function watchOfflinePage(page) {
  const state = { requests: [], pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (error) => state.pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') state.consoleErrors.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) state.requests.push(url);
  });
  return state;
}

function expectOfflineClean(state) {
  expect(state.pageErrors).toEqual([]);
  const unexpectedConsole = state.consoleErrors.filter(
    (text) => !ALLOWED_CONSOLE_ERRORS.some((re) => re.test(text))
  );
  expect(unexpectedConsole).toEqual([]);
}

// Serve the single file exactly as the glaeesas.github.io deploy does:
// every path except / returns 404, because index.html is the only file.
async function startSingleFileServer() {
  const html = fs.readFileSync(OFFLINE_FILE);
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length });
      res.end(html);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function expectOfflineToast(page, selector) {
  await page.evaluate(() => {
    const toast = document.getElementById('nx-offline-toast');
    if (toast) toast.style.display = 'none';
  });
  const before = page.url();
  await page.locator(selector).click();
  await expect(page.locator('#nx-offline-toast')).toBeVisible();
  await expect(page.locator('#nx-offline-toast')).toContainText('home page only');
  expect(page.url()).toBe(before);
}

test.describe('Null X offline single file', () => {
  test('opens from file:// with zero network requests and works offline', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Extra guard: abort anything that is not the local file or an embedded
    // data URL, even though the page should never ask for anything else.
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith('file:') || url.startsWith('data:')) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    const state = watchOfflinePage(page);
    const failedRequests = [];
    page.on('requestfailed', (request) => {
      failedRequests.push(`${request.url()} :: ${request.failure()?.errorText}`);
    });

    await page.goto(OFFLINE_URL, { waitUntil: 'load' });
    await expect(page).toHaveTitle('Null X');
    await expect(page.locator('#heroSection')).toBeVisible();
    await expect(page.locator('#nav-games')).toBeVisible();
    await expect(page.locator('#nx-auth-gate')).toBeHidden();

    // The calculator section is not on screen until its sidebar button is
    // pressed; the offline note sits where the calculator iframe was.
    const note = page.locator('[data-offline-note]');
    await expect(note).toBeAttached();
    await expect(note).toContainText('Calculator not included offline');
    await expect(note.locator('a')).toHaveAttribute('href', 'https://glaxyias.github.io/math-lab/index.html');

    const app = await page.evaluate(async () => {
      await document.fonts.ready;
      const icon = document.querySelector('i.fas, i.fa-solid');
      const iconBefore = icon ? getComputedStyle(icon, '::before') : null;
      return {
        protocol: location.protocol,
        fontReady: document.fonts.check('16px ScSans'),
        iconFontFamily: iconBefore ? iconBefore.fontFamily : '',
        iconContent: iconBefore ? iconBefore.content : '',
        scf: document.querySelectorAll('.sc-f').length,
        NXMembers: typeof window.NXMembers,
        nxAutoSaveNow: typeof window.nxAutoSaveNow,
        cloudSave: typeof window.cloudSave,
        devtools: typeof window.__NULLX_DEVTOOLS__,
        hasGate: Boolean(document.querySelector('[data-nx-domain-gate]')),
        hasPacker: Boolean(document.querySelector('[data-page-scramble]')),
        hasShim: Boolean(document.querySelector('script[data-offline-shim]')),
        hasCsp: Boolean(document.querySelector('meta[http-equiv="Content-Security-Policy"]')),
        scriptsWithFileSrc: [...document.scripts].filter((s) => {
          const src = s.getAttribute('src');
          return src && !src.startsWith('data:');
        }).length,
        stylesheetLinks: [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.getAttribute('href')),
      };
    });
    expect(app.protocol).toBe('file:');
    expect(app.fontReady).toBe(true);
    expect(app.iconFontFamily).toContain('Font Awesome 6 Free');
    expect(app.iconContent).not.toBe('none');
    expect(app.scf).toBeGreaterThanOrEqual(20);
    expect(app.NXMembers).toBe('object');
    expect(app.nxAutoSaveNow).toBe('function');
    expect(app.cloudSave).toBe('function');
    expect(app.devtools).toBe('object');
    expect(app.hasGate).toBe(false);
    expect(app.hasPacker).toBe(false);
    expect(app.hasShim).toBe(true);
    expect(app.hasCsp).toBe(true);
    expect(app.scriptsWithFileSrc).toBe(0);
    expect(app.stylesheetLinks.filter((href) => href && !href.startsWith('data:'))).toEqual([]);

    // System News modal.
    await page.locator('#system-news-btn').click();
    await expect(page.locator('#system-news-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#system-news-modal')).toBeHidden();

    // Command palette.
    await page.locator('#nxup-open-palette').click();
    await expect(page.locator('#nxup-palette-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#nxup-palette-modal')).toBeHidden();

    // Background picker with its embedded preview pictures.
    await page.locator('#nxup-open-themes').click();
    await expect(page.locator('#nx-bg-modal')).toHaveClass(/\bnx-open\b/);
    const preview = page.locator('#nx-bg-modal img').first();
    await expect(preview).toBeVisible();
    await expect.poll(() => preview.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#nx-bg-modal')).toBeHidden();

    // Filters dialog.
    await page.locator('#filtersTrigger').click();
    await expect(page.locator('#filtersModal')).toBeVisible();
    await page.locator('#filtersModalClose').click();
    await expect(page.locator('#filtersModal')).toBeHidden();

    // Library view: cards render with the embedded/placeholder covers.
    await page.locator('#nav-games').click();
    await expect(page.locator('#heroSection')).toBeHidden();
    const cards = page.locator('.game-card');
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(() => {
      const imgs = [...document.querySelectorAll('.game-card img')];
      return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    })).toBe(true);
    await page.locator('#nav-home').click();
    await expect(page.locator('#heroSection')).toBeVisible();

    // Small-screen menu.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.locator('#nx-mobile-menu-btn').click();
    await expect(page.locator('#nx-mobile-menu')).toHaveClass(/\bnx-open\b/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#nx-mobile-menu')).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });

    // A link to another page explains that the offline copy has the home page
    // only, instead of opening a missing file.
    await expectOfflineToast(page, 'a[href="surveys/index.html"]:visible');

    // The page's own fetch helper refuses the network.
    const fetchResult = await page.evaluate(() => fetch('https://example.com/offline-check').then(() => 'ok', () => 'blocked'));
    expect(fetchResult).toBe('blocked');

    await page.waitForTimeout(400);
    expect(failedRequests).toEqual([]);
    expectOfflineClean(state);
    expect([...new Set(state.requests)]).toEqual([OFFLINE_URL]);
    await context.close();
  });

  test('works when hosted alone over HTTP, like glaeesas.github.io', async ({ browser }) => {
    const { origin, close } = await startSingleFileServer();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      const state = watchOfflinePage(page);
      const response = await page.goto(origin + '/', { waitUntil: 'load' });
      expect(response.status()).toBe(200);
      await expect(page).toHaveTitle('Null X');
      await expect(page.locator('#heroSection')).toBeVisible();
      await expect(page.locator('#nx-auth-gate')).toBeHidden();
      await expect(page.locator('#nav-games')).toBeVisible();

      // In-page views still work.
      await page.locator('#nav-games').click();
      await expect(page.locator('.game-card').first()).toBeVisible();
      await page.locator('#nav-home').click();
      await expect(page.locator('#heroSection')).toBeVisible();

      // Controls that open other pages show the offline note and stay here.
      // (Settings, Premium and Polls are links; Tools, Communications and
      // Calculator are sidebar buttons handled by page scripts.)
      await expectOfflineToast(page, '#settingsBtn');
      await expectOfflineToast(page, '#premiumBtn');
      await expectOfflineToast(page, '#pollsBtn');
      await expectOfflineToast(page, '#nav-extras');
      await expectOfflineToast(page, '#nav-communications');
      await expectOfflineToast(page, '#nav-calculator');

      // No service worker is registered or left over on this origin.
      const registrations = await page.evaluate(async () => {
        if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistrations) return 0;
        return (await navigator.serviceWorker.getRegistrations()).length;
      });
      expect(registrations).toBe(0);

      await page.waitForTimeout(400);
      expectOfflineClean(state);
      expect([...new Set(state.requests)]).toEqual([origin + '/']);
    } finally {
      await context.close();
      await close();
    }
  });

  test('game cards open the full-site game page on glaxyias.github.io', async ({ browser }) => {
    // Games are not inside the one-file copy. Their addresses move to the full
    // site, where its worker loads each game from the GitHub nullx-games repo
    // and falls back to the Cloudflare R2 bucket. The test answers those
    // requests itself, so it never downloads a real game.
    const { origin, close } = await startSingleFileServer();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const opened = [];
    await context.route(/^https:\/\/glaxyias\.github\.io\//, async (route) => {
      opened.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><title>Game target</title><h1 id="game-target">Game target</h1>',
      });
    });
    try {
      const page = await context.newPage();
      async function openLibrary(query, gameId) {
        await page.goto(origin + '/', { waitUntil: 'load' });
        await expect(page).toHaveTitle('Null X');
        // Wait for the cloud-save check so a game open is not delayed.
        await page.waitForFunction(() => !window.NXSaveGate || !window.NXSaveGate.isBlocking(), null, { timeout: 20_000 });
        await page.locator('#nav-games').click();
        await page.locator('#searchBar').fill(query);
        const card = page.locator(`.game-card[data-game-id="${gameId}"]`);
        await expect(card).toBeVisible();
        await card.click();
      }

      // Early access games keep the member notice and stay on the offline page.
      await openLibrary('Stickman Battle', 'stickman-battle');
      await expect(page.locator('#nx-member-toast')).toContainText('early access');
      expect(page.url()).toBe(origin + '/');
      expect(opened).toEqual([]);

      // A library game opens its full-site page.
      await openLibrary('Brotato All Pain No Gain', 'b_ap');
      await expect(page).toHaveURL('https://glaxyias.github.io/lessons/english-worksheet-561bc7/Brotato.html');
      await expect(page.locator('#game-target')).toBeVisible();

      // A card that the page would open with its own click handler
      // (lesson-extras.js) also opens on the full site.
      await openLibrary('Ragdoll Playground', 'ragdoll-playground');
      await expect(page).toHaveURL('https://glaxyias.github.io/lessons/chemistry-unit-640d13/index.html');
      await expect(page.locator('#game-target')).toBeVisible();

      // A game that already has its own full address keeps that address.
      await openLibrary('Veck.io', 'veck-io');
      await expect(page).toHaveURL('https://glaxyias.github.io/veck.io/');
      await expect(page.locator('#game-target')).toBeVisible();

      // A saved "player frame" choice (Settings) must not trap the offline
      // copy in its blocked frame. The game still opens on the full site and
      // the saved choice stays as the player set it.
      await page.goto(origin + '/', { waitUntil: 'load' });
      await page.evaluate(() => localStorage.setItem('nx_use_iframe_v2', 'true'));
      await openLibrary('Brotato All Pain No Gain', 'b_ap');
      await expect(page).toHaveURL('https://glaxyias.github.io/lessons/english-worksheet-561bc7/Brotato.html');
      await expect(page.locator('#game-target')).toBeVisible();
      await page.goto(origin + '/', { waitUntil: 'load' });
      expect(await page.evaluate(() => localStorage.getItem('nx_use_iframe_v2'))).toBe('true');

      expect(opened).toEqual([
        'https://glaxyias.github.io/lessons/english-worksheet-561bc7/Brotato.html',
        'https://glaxyias.github.io/lessons/chemistry-unit-640d13/index.html',
        'https://glaxyias.github.io/veck.io/',
        'https://glaxyias.github.io/lessons/english-worksheet-561bc7/Brotato.html',
      ]);
    } finally {
      await context.close();
      await close();
    }
  });

  test('Import Save and Export Save reach the save server like the full site', async ({ browser }) => {
    // Cloud Sync talks to the site's save server with fetch. The games read
    // their saves from the browser storage of https://glaxyias.github.io/, so
    // the Save buttons run there as on the full site; a copy on another host
    // hands them over to https://glaxyias.github.io/offline.html. The test
    // serves the offline file at that address and answers the save-server
    // requests itself, so it never touches the real cloud save.
    const api = 'https://apithingy.jlsniperelite4.workers.dev';
    const mainOffline = 'https://glaxyias.github.io/offline.html';
    const offlineHtml = fs.readFileSync(OFFLINE_FILE, 'utf8');
    const cloudSaves = {
      'Boxing:mySave': JSON.stringify({ round: 4, wins: 7 }),
      '/Games/run-3/index.html:Run3': JSON.stringify({ distance: 214 }),
    };
    const { origin, close } = await startSingleFileServer();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const calls = [];
    await context.route(mainOffline + '*', (route) => route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: offlineHtml,
    }));
    await context.route(api + '/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Content-Type': 'application/json',
      };
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers, body: '' });
        return;
      }
      const body = request.postData() ? JSON.parse(request.postData()) : null;
      calls.push({ method: request.method(), path: url.pathname, query: url.search, body });
      if (request.method() === 'GET' && url.pathname === '/load') {
        await route.fulfill({
          status: 200,
          headers,
          body: JSON.stringify({
            success: true,
            username: url.searchParams.get('username'),
            saves: cloudSaves,
            count: Object.keys(cloudSaves).length,
          }),
        });
        return;
      }
      if (request.method() === 'POST' && url.pathname === '/save') {
        const count = Object.keys((body && body.saves) || {}).length;
        await route.fulfill({
          status: 200,
          headers,
          body: JSON.stringify({ success: true, stored: count + 1, recovered: 3 }),
        });
        return;
      }
      await route.fulfill({ status: 404, headers, body: JSON.stringify({ error: 'not found' }) });
    });
    try {
      const page = await context.newPage();
      const state = watchOfflinePage(page);
      await page.goto(origin + '/', { waitUntil: 'load' });
      await expect(page).toHaveTitle('Null X');
      await expect(page.locator('#heroSection')).toBeVisible();

      // The security policy allows connections only to the save server's
      // /save and /load paths, and the page's fetch helper blocks the rest.
      const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      expect(csp).toContain('connect-src ' + api + '/save ' + api + '/load;');
      expect(csp).not.toContain("connect-src 'none'");

      // A clean load still makes no request outside the page itself, including
      // the page's own network-status check, which stays blocked.
      await page.waitForTimeout(400);
      expect([...new Set(state.requests)]).toEqual([origin + '/']);
      expect(calls).toEqual([]);
      expectOfflineClean(state);

      // On another host, Import Save hands off to the offline page on
      // glaxyias.github.io, where the games keep their saves, and runs there.
      await page.getByRole('button', { name: 'Import Save' }).click();
      await expect(page).toHaveURL(mainOffline);
      await expect(page).toHaveTitle('Null X');
      await expect(page.locator('#dashboard-sync-msg')).toContainText('Imported from cloud (2 saved entries)');
      const imported = await page.evaluate(() => ({
        boxing: localStorage.getItem('Boxing:mySave'),
        run3: localStorage.getItem('/Games/run-3/index.html:Run3'),
      }));
      expect(imported).toEqual({
        boxing: cloudSaves['Boxing:mySave'],
        run3: cloudSaves['/Games/run-3/index.html:Run3'],
      });
      expect(calls.map((call) => call.method)).toEqual(['GET']);
      expect(calls[0].path).toBe('/load');
      expect(calls[0].query).toBe('?username=Guest');
      expect([...new Set(state.requests)]).toEqual([
        origin + '/',
        mainOffline + '?nx-save=import',
        api + '/load?username=Guest',
      ]);

      // Export Save there uploads those saves under the same name, exactly
      // like the full site (the gate is open after the import).
      await page.getByRole('button', { name: 'Export Save' }).click();
      await expect(page.locator('#dashboard-sync-msg')).toContainText('saved here,');
      await expect(page.locator('#dashboard-sync-msg')).toContainText('(3 kept from other devices)');
      expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
      const exported = calls[1];
      expect(exported.path).toBe('/save');
      expect(exported.body.username).toBe('Guest');
      expect(exported.body.saves['Boxing:mySave']).toBe(cloudSaves['Boxing:mySave']);
      expect(exported.body.saves['/Games/run-3/index.html:Run3']).toBe(cloudSaves['/Games/run-3/index.html:Run3']);
      expect(exported.body.count).toBe(Object.keys(exported.body.saves).length);
      expect(typeof exported.body.timestamp).toBe('string');

      // A clean load on glaxyias.github.io makes only its own page request,
      // and Import Save there runs in place.
      await page.goto(mainOffline, { waitUntil: 'load' });
      await expect(page.locator('#heroSection')).toBeVisible();
      await page.waitForTimeout(400);
      expect([...new Set(state.requests)]).toEqual([
        origin + '/',
        mainOffline + '?nx-save=import',
        api + '/load?username=Guest',
        api + '/save',
        mainOffline,
      ]);
      expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
      await page.getByRole('button', { name: 'Import Save' }).click();
      await expect(page.locator('#dashboard-sync-msg')).toContainText('Imported from cloud (2 saved entries)');
      expect(calls.map((call) => call.method)).toEqual(['GET', 'POST', 'GET']);

      // Export Save from another host hands off too. A fresh page waits for
      // the guest cloud-save check (five seconds, as on the full site) and
      // then uploads the saves stored on glaxyias.github.io.
      await page.goto(origin + '/', { waitUntil: 'load' });
      await page.getByRole('button', { name: 'Export Save' }).click();
      await expect(page).toHaveURL(mainOffline);
      await expect(page.locator('#dashboard-sync-msg')).toContainText('saved here,', { timeout: 20_000 });
      expect(calls.map((call) => call.method)).toEqual(['GET', 'POST', 'GET', 'POST']);
      expect(calls[3].path).toBe('/save');
      expect(calls[3].body.saves['Boxing:mySave']).toBe(cloudSaves['Boxing:mySave']);

      // Any other outside address is still refused.
      const other = await page.evaluate(() => fetch('https://example.com/offline-check').then(() => 'ok', () => 'blocked'));
      expect(other).toBe('blocked');
      const networkStatus = await page.evaluate((base) => fetch(base + '/network-status').then(() => 'ok', () => 'blocked'), api);
      expect(networkStatus).toBe('blocked');
      await page.waitForTimeout(300);
      expectOfflineClean(state);
      for (const url of state.requests) {
        const allowed = url === origin + '/'
          || url === mainOffline
          || url === mainOffline + '?nx-save=import'
          || url === mainOffline + '?nx-save=export'
          || url === api + '/load?username=Guest'
          || url === api + '/save';
        expect(allowed, url).toBe(true);
      }
      expect(state.requests.filter((url) => url === mainOffline + '?nx-save=export').length).toBe(1);
    } finally {
      await context.close();
      await close();
    }
  });

  test('the file check opens from offline.html and tests the main site files one at a time', async ({ browser }) => {
    test.setTimeout(180_000);
    // offline.html?filecheck sends the browser to file-check.html, which tests
    // the files the main site loads from https://glaxyias.github.io/ one at a
    // time: first a request of the file's own kind (a preload), then a download
    // compared with the real dist/ bytes. This test answers every request
    // itself: most with the real dist/ bytes, four the way a blocking device
    // answers (a failed request, a blocker that refuses only the script-kind
    // request, a block page with the same number of other bytes, and an error
    // status). It never touches the real site.
    const api = 'https://apithingy.jlsniperelite4.workers.dev';
    const site = 'https://glaxyias.github.io';
    const offlineHtml = fs.readFileSync(OFFLINE_FILE, 'utf8');
    const checkHtml = fs.readFileSync(path.join(ROOT, 'dist-offline', 'file-check.html'), 'utf8');
    const manifestMatch = checkHtml.match(/var MAIN_FILES = (\[.*?\]);\n/);
    expect(manifestMatch).not.toBeNull();
    const mainFiles = JSON.parse(manifestMatch[1]);
    const total = mainFiles.length;
    expect(total).toBeGreaterThan(20);
    expect(mainFiles[0]).toMatchObject({ url: '/', path: 'index.html', kind: 'page' });
    const paths = mainFiles.map((entry) => entry.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain('study-helper.js');
    expect(paths).toContain('study-tools/site-helper.js');
    expect(paths).toContain('typefaces/study-text.woff2');
    expect(paths).toContain('student-profile/profile.js');
    expect(paths).toContain('preferences/backgrounds.css');
    // A preload's kind, and the request type the browser reports for it.
    const preloadTypes = { script: 'script', worker: 'script', style: 'stylesheet', font: 'font', image: 'image' };
    const ofKind = (kind) => mainFiles.filter((entry) => entry.kind === kind && entry.url !== '/');
    const blockedNet = ofKind('script')[0];
    const blockedType = ofKind('style')[1];
    const blockedPage = ofKind('data')[0];
    const blockedStatus = ofKind('data')[1];
    expect(blockedNet && blockedType && blockedPage && blockedStatus).toBeTruthy();
    // The finished summary lists the blocked files in the order they were tested.
    const blockedSorted = [blockedNet, blockedType, blockedPage, blockedStatus].sort(
      (a, b) => mainFiles.indexOf(a) - mainFiles.indexOf(b)
    );
    const blockedIdx = blockedSorted.map((entry) => mainFiles.indexOf(entry));
    // A typed request that is refused stops the test for that file: no download follows.
    const probeRefused = new Set([blockedNet, blockedType]);
    const contentTypes = {
      '.css': 'text/css',
      '.js': 'text/javascript',
      '.mjs': 'text/javascript',
      '.json': 'application/json',
      '.html': 'text/html; charset=utf-8',
      '.woff2': 'font/woff2',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpeg': 'image/jpeg',
      '.jpg': 'image/jpeg',
      '.py': 'text/x-python',
    };
    const readReal = (entry) => fs.readFileSync(path.join(ROOT, 'dist', entry.path));
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const requested = [];
    const unexpectedRequests = [];
    let inFlight = 0;
    let maxInFlight = 0;
    await context.route(/^https:\/\/glaxyias\.github\.io\//, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname === '/offline.html') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: offlineHtml });
        return;
      }
      if (url.pathname === '/file-check.html') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: checkHtml });
        return;
      }
      const entry = mainFiles.find((item) => url.pathname === item.url.split('?')[0]);
      if (!entry) {
        unexpectedRequests.push(request.url());
        await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
        return;
      }
      const probe = url.searchParams.has('nxcheck');
      requested.push({ url: request.url(), type: request.resourceType(), probe });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        await new Promise((resolve) => setTimeout(resolve, 15));
        if (entry === blockedNet) {
          await route.abort('blockedbyclient');
        } else if (entry === blockedType && probe) {
          // A blocker that refuses only script-kind requests still lets the
          // download through; the typed request must be the one that catches it.
          await route.abort('blockedbyclient');
        } else if (entry === blockedPage) {
          // A block page with exactly as many bytes as the real file.
          const real = readReal(entry);
          const page = Buffer.alloc(real.length, 0x20);
          page.write('<!doctype html><h1>Blocked on this device</h1>', 0, 'utf8');
          await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page });
        } else if (entry === blockedStatus) {
          await route.fulfill({ status: 403, contentType: 'text/html; charset=utf-8', body: 'Forbidden' });
        } else {
          const type = contentTypes[path.extname(entry.path).toLowerCase()] || 'application/octet-stream';
          await route.fulfill({ status: 200, contentType: type, body: readReal(entry) });
        }
      } finally {
        inFlight -= 1;
      }
    });
    try {
      const page = await context.newPage();
      const state = watchOfflinePage(page);
      // The failed and refused test requests log browser network messages;
      // the weather message is the offline page's own allowed one.
      const unexpectedConsole = () => state.consoleErrors.filter(
        (text) => !/^Failed to load resource: /.test(text) && !ALLOWED_CONSOLE_ERRORS.some((re) => re.test(text))
      );
      const baseOf = (raw) => {
        const url = new URL(raw);
        url.searchParams.delete('nxcheck');
        return url.toString();
      };
      await page.goto(site + '/offline.html?filecheck=1', { waitUntil: 'commit' });
      await expect(page).toHaveURL(site + '/file-check.html');
      const status = page.locator('#nx-filecheck-status');
      await expect(status).toContainText('No files tested yet (0 of ' + total + ')');
      // The check page has its own policy that allows only the site's own files.
      const checkCsp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      expect(checkCsp).toContain("default-src 'none'");
      expect(checkCsp).toContain("script-src 'unsafe-inline' " + site);
      expect(checkCsp).toContain("style-src 'unsafe-inline' " + site);
      expect(checkCsp).toContain('img-src ' + site);
      expect(checkCsp).toContain('font-src ' + site);
      expect(checkCsp).toContain('connect-src ' + site);
      expect(checkCsp).not.toContain(api);

      // Opening the check page requests nothing until a button is pressed.
      await page.waitForTimeout(400);
      expect(requested).toEqual([]);
      expect(unexpectedRequests).toEqual([]);
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);

      // One press tests exactly one file: the main page itself first.
      await page.locator('#nx-filecheck-next').click();
      await expect(status).toContainText('Loaded fine (1 of ' + total + '): index.html (the main page)');
      await expect(page.locator('#nx-filecheck-row-0')).toContainText('Loaded');
      expect(requested).toEqual([{ url: site + '/', type: 'fetch', probe: false }]);

      // The next press tests only the next file. Files of a typed kind get a
      // request of their own kind first (here a picture), then the download.
      await page.locator('#nx-filecheck-next').click();
      const second = mainFiles[1];
      await expect(status).toContainText('(2 of ' + total + '): ' + second.name);
      const secondExpected = [];
      if (preloadTypes[second.kind]) secondExpected.push({ base: site + second.url, type: preloadTypes[second.kind], probe: true });
      secondExpected.push({ base: site + second.url, type: 'fetch', probe: false });
      expect(requested.slice(1).map((item) => ({ base: baseOf(item.url), type: item.type, probe: item.probe }))).toEqual(secondExpected);
      if (preloadTypes[second.kind]) expect(requested[1].url).toContain('nxcheck=');

      // "Test all the rest" tests the remaining files one at a time and keeps
      // going after a blocked file, so every blocked file is listed.
      await page.locator('#nx-filecheck-all').click();
      await expect(status).toContainText('Finished.', { timeout: 90_000 });
      expect(unexpectedRequests).toEqual([]);
      expect(maxInFlight).toBe(1);
      const restExpected = [];
      for (let index = 2; index < total; index += 1) {
        const entry = mainFiles[index];
        if (preloadTypes[entry.kind]) {
          restExpected.push({ base: site + entry.url, type: preloadTypes[entry.kind], probe: true });
          if (probeRefused.has(entry)) continue;
        }
        restExpected.push({ base: site + entry.url, type: 'fetch', probe: false });
      }
      expect(requested.slice(1 + secondExpected.length).map((item) => ({ base: baseOf(item.url), type: item.type, probe: item.probe }))).toEqual(restExpected);
      const blockedNames = blockedSorted.map((entry) => entry.name);
      await expect(status).toContainText('Finished. This device blocked 4 of ' + total + ' files: ' + blockedNames.join(', ') + '. Tell Buffy these file names.');
      await expect(status).toHaveClass(/\bbad\b/);
      for (const index of blockedIdx) {
        await expect(page.locator('#nx-filecheck-row-' + index)).toContainText('BLOCKED');
      }
      for (let index = 0; index < total; index += 1) {
        if (blockedIdx.includes(index)) continue;
        await expect(page.locator('#nx-filecheck-row-' + index)).toContainText('Loaded');
      }
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);

      // The same address without "filecheck" is the normal offline page: no
      // check page, and no main-site file requests.
      const testedCount = requested.length;
      await page.goto(site + '/offline.html', { waitUntil: 'load' });
      await expect(page.locator('#heroSection')).toBeVisible();
      await expect(page.locator('#nx-filecheck')).toHaveCount(0);
      await expect(page.locator('#nx-filecheck-status')).toHaveCount(0);
      await page.waitForTimeout(400);
      expect(requested.length).toBe(testedCount);
    } finally {
      await context.close();
    }
  });
});
