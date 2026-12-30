import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import {
  ROOT,
  ALLOWED_CONSOLE_ERRORS,
  watchOfflinePage,
  expectOfflineToast,
} from './offline-helpers.mjs';

test.describe('Null X file test page: Use the real site', () => {
  test('turning on "Use the real site" connects the page like the main site', async ({ browser }) => {
    test.setTimeout(300_000);
    // "Use the real site" in the Files menu turns every file on and connects
    // the page the way the main site works: the site worker (and chat through
    // it), the site's own server requests (weather, the network check, the
    // call server), the settings and profile panels, the calculator, and
    // links to other pages. Every outside request is answered here, so the
    // test never touches the real site or any real server.
    const site = 'https://glaxyias.github.io';
    const cdn = 'https://cdnjs.cloudflare.com';
    const api = 'https://apithingy.jlsniperelite4.workers.dev';
    const checkHtml = fs.readFileSync(path.join(ROOT, 'dist-offline', 'file-check.html'), 'utf8');
    const manifestMatch = checkHtml.match(/var LOAD_TEST_FILES = (\[.*?\]);\n/);
    expect(manifestMatch).not.toBeNull();
    const mainFiles = JSON.parse(manifestMatch[1]);
    const total = mainFiles.length;
    expect(total).toBe(65);
    const byPath = (p) => mainFiles.find((entry) => entry.path === p);
    const frameEntry = mainFiles.find((entry) => entry.kind === 'frame');
    const external = mainFiles.find((entry) => entry.external);
    const readReal = (entry) => fs.readFileSync(path.join(ROOT, 'dist', entry.path));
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
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS', 'access-control-allow-headers': '*' };
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const apiHits = [];
    const chatFiles = [];
    const cdnRequests = [];
    const outsideBlocked = [];
    const siteFiles = [];
    const otherSite = [];

    await context.route(/^(?!https:\/\/glaxyias\.github\.io\/|https:\/\/cdnjs\.cloudflare\.com\/)/, async (route) => {
      outsideBlocked.push(route.request().url());
      await route.abort();
    });
    await context.route(cdn + '/**', async (route) => {
      cdnRequests.push(route.request().url());
      await route.fulfill({ status: 200, contentType: 'text/css', body: '/* mock Font Awesome */' });
    });
    await context.route(/^https:\/\/glaxyias\.github\.io\//, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET' && request.method() !== 'HEAD') {
        await route.fulfill({ status: 200, contentType: 'text/css', body: '' });
        return;
      }
      if (url.pathname === '/file-check.html') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: checkHtml });
        return;
      }
      if (url.pathname === '/study-plans/index.html') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Premium</title><p id="mock-premium">Premium page</p>' });
        return;
      }
      if (url.pathname === '/portal/sign-in.html') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Sign in</title><p id="mock-signin">Sign in page</p>' });
        return;
      }
      if (url.pathname === '/preferences/preferences.html' && request.resourceType() === 'document') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Settings</title><p id="mock-settings">Settings page</p>' });
        return;
      }
      const entry = mainFiles.find((item) => item.path && url.pathname === item.url.split('?')[0]);
      if (!entry) {
        otherSite.push(url.pathname);
        await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
        return;
      }
      siteFiles.push({ entry: mainFiles.indexOf(entry), type: request.resourceType() });
      if (entry === frameEntry && request.resourceType() !== 'fetch') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Calculator</title><p id="mock-calc">Calculator frame</p>' });
        return;
      }
      const type = contentTypes[path.extname(entry.path).toLowerCase()] || 'application/octet-stream';
      await route.fulfill({ status: 200, contentType: type, body: readReal(entry) });
    });
    // Registered after the site route so these specific answers run first.
    await context.route(site + '/nullx-chat/**', async (route) => {
      chatFiles.push(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Chat</title><p id="mock-chat">Chat room works</p>' });
    });
    await context.route(api + '/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      apiHits.push(request.method() + ' ' + url.pathname);
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: cors, body: '' });
        return;
      }
      if (url.pathname === '/network-status') {
        await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ blocked: false, strikes: 0, reason: null }) });
        return;
      }
      await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
    });
    await context.route('https://nx-members.jlsniperelite4.workers.dev/**', async (route) => {
      apiHits.push('MEMBERS ' + new URL(route.request().url()).pathname);
      await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: '{"success":false}' });
    });
    await context.route('https://nx-voice-room.jlsniperelite4.workers.dev/**', async (route) => {
      apiHits.push('VOICE ' + new URL(route.request().url()).pathname);
      await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: '{"players":0}' });
    });
    await context.route('https://wttr.in/**', async (route) => {
      apiHits.push('WEATHER');
      await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ current_condition: [{ temp_F: '70', humidity: '50' }], nearest_area: [{ areaName: [{ value: 'Test City' }] }] }) });
    });
    try {
      const page = await context.newPage();
      const state = watchOfflinePage(page);
      const clickMenu = (selector) => page.evaluate((sel) => {
        document.getElementById('nx-filemenu').shadowRoot.querySelector(sel).click();
      }, selector);
      const waitSettled = (pattern, timeout = 180_000) => page.waitForFunction((source) => {
        const host = document.getElementById('nx-filemenu');
        const root = host && host.shadowRoot;
        if (!root) return false;
        const text = root.getElementById('files').textContent;
        return !/loading/.test(text) && new RegExp(source).test(text);
      }, pattern, { timeout });
      const siteBox = () => page.evaluate(() => {
        const root = document.getElementById('nx-filemenu').shadowRoot;
        const byId = (id) => root.getElementById(id);
        return { cls: byId('site').className, state: byId('site-state').textContent, onHidden: byId('site-on').hidden, offHidden: byId('site-off').hidden };
      });
      const visible = (selector) => page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return Boolean(el) && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
      }, selector);
      const unexpectedConsole = () => state.consoleErrors.filter(
        (text) => !ALLOWED_CONSOLE_ERRORS.some((re) => re.test(text))
          && !/Content Security Policy|Refused to/.test(text)
          // A dropped download logs a browser error even when the file check
          // tries the file again and it then loads. The "Files (65 on)" state
          // that every section waits for proves all the files loaded.
          && !/Failed to load resource: net::ERR_FAILED/.test(text)
      );
      const clearLog = () => { state.consoleErrors.length = 0; state.pageErrors.length = 0; };

      // Off: the offline copy. Requests that the main site makes are blocked.
      await page.goto(site + '/file-check.html', { waitUntil: 'load', timeout: 60000 });
      await waitSettled('^Files$');
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => fetch('https://apithingy.jlsniperelite4.workers.dev/network-status').then(() => 'ok', () => 'blocked'))).toBe('blocked');
      expect(await page.evaluate(() => new Promise((resolve) => {
        try {
          const xhr = new XMLHttpRequest();
          xhr.open('GET', 'https://apithingy.jlsniperelite4.workers.dev/network-status');
          xhr.onload = () => resolve('load');
          xhr.onerror = () => resolve('error');
          xhr.send();
        } catch (e) { resolve('throw'); }
      }))).toBe('error');
      expect(apiHits).toEqual([]);
      expect(chatFiles).toEqual([]);
      expect(siteFiles).toEqual([]);
      expect(outsideBlocked).toEqual([]);
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);
      expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((regs) => regs.length))).toBe(0);
      await clickMenu('#files');
      expect(await siteBox()).toEqual({
        cls: 'site',
        state: 'Off - the offline copy. Turn on to use the real files from the site and connect like the main site.',
        onHidden: false,
        offHidden: true,
      });
      clearLog();

      // Turn on "Use the real site": every file is checked and loaded, the
      // page connects, and the site worker takes over.
      await clickMenu('#site-on');
      await page.waitForTimeout(400);
      await waitSettled('^Files \\(65 on\\)$');
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30_000 });
      await page.waitForTimeout(800);
      expect(await siteBox()).toEqual({
        cls: 'site on',
        state: 'On - uses the real files from the site. Links, chat, sign in, and all buttons work like the main site.',
        onHidden: true,
        offHidden: false,
      });
      expect(await page.evaluate(() => ({
        connect: window.__NX_FILE_TEST__.connect,
        stored: sessionStorage.getItem('nxFileTestConnect'),
        ok: Object.keys(window.__NX_FILE_TEST__.ok).length,
        controller: navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL,
      }))).toEqual({
        connect: true,
        stored: '1',
        ok: total - 1, // every file but the Font Awesome style sheet on another site
        controller: site + '/study-helper.js?v=20261225popups2',
      });
      const regs = await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((list) => list.map((r) => ({ scope: r.scope, active: r.active && r.active.scriptURL }))));
      expect(regs).toEqual([{ scope: site + '/', active: site + '/study-helper.js?v=20261225popups2' }]);
      // The page's own scripts reached the site's servers like the main site:
      // the network check, the menu feed and the call server.
      expect(apiHits).toContain('GET /network-status');
      expect(apiHits).toContain('WEATHER');
      expect(apiHits.some((hit) => hit.startsWith('VOICE /room/'))).toBe(true);
      expect(cdnRequests).toEqual([external.url]);
      expect(outsideBlocked).toEqual([]);
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);
      expect(await page.locator('#heroSection').isVisible()).toBe(true);
      expect(await page.evaluate(() => document.querySelectorAll('style[data-nx-builtin]').length)).toBe(7);
      expect(await page.evaluate(() => [...document.querySelectorAll('style[data-nx-builtin]')].every((s) => s.media === 'not all'))).toBe(true);

      // The settings button opens the real settings page (on the main site
      // its panel stays empty).
      clearLog();
      await page.evaluate(() => document.getElementById('settingsBtn').click());
      await expect(page).toHaveURL(site + '/preferences/preferences.html?v=20261209savegate1');
      await expect(page.locator('#mock-settings')).toHaveText('Settings page');
      await page.goBack({ waitUntil: 'load' });
      await waitSettled('^Files \\(65 on\\)$');
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);

      // The profile button opens the profile panel (main-site behavior, not
      // the offline note).
      clearLog();
      await page.locator('#nav-profile').click();
      await expect(page.locator('#profile-modal')).toHaveClass(/\bis-open\b/);
      await page.keyboard.press('Escape');
      await expect(page.locator('#profile-modal')).not.toHaveClass(/\bis-open\b/);

      // The calculator button opens the calculator section with the real
      // calculator frame from the site.
      clearLog();
      await page.locator('#nav-calculator').click();
      expect(await visible('#calculatorSection')).toBe(true);
      await expect(page.frameLocator('#calculatorSection iframe').locator('#mock-calc')).toHaveText('Calculator frame');
      expect(await page.evaluate(() => document.querySelector('#calculatorSection iframe').getAttribute('src'))).toBe(site + '/math-lab/index.html');

      // The Tools button shows its own panel instead of the main site's
      // missing-file error.
      clearLog();
      await page.locator('#nav-calculator').click();
      await page.locator('#nav-home').click();
      await page.locator('#nav-extras').click();
      expect(await visible('#extrasSection')).toBe(true);
      expect(await page.evaluate(() => {
        const sec = document.getElementById('extrasSection');
        return {
          children: sec.children.length,
          headingShown: sec.querySelector('h2').getBoundingClientRect().height > 0,
          longEnough: sec.innerText.replace(/\s/g, '').length > 29,
        };
      })).toEqual({ children: 2, headingShown: true, longEnough: true });
      expect(otherSite).toEqual([]);
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);
      await page.locator('#nav-home').click();

      // Links to other site pages open the real pages.
      clearLog();
      await page.locator('#premiumBtn').click();
      await expect(page).toHaveURL(site + '/study-plans/index.html');
      await expect(page.locator('#mock-premium')).toHaveText('Premium page');
      await page.goBack({ waitUntil: 'load' });
      await waitSettled('^Files \\(65 on\\)$');
      expect(await siteBox()).toMatchObject({ cls: 'site on' });

      // Communications without a chat name goes to the sign-in page, as on
      // the main site.
      clearLog();
      await page.locator('#nav-communications').click();
      await expect(page).toHaveURL(site + '/portal/sign-in.html');
      await expect(page.locator('#mock-signin')).toHaveText('Sign in page');
      await page.goBack({ waitUntil: 'load' });
      await waitSettled('^Files \\(65 on\\)$');

      // With a chat name, Communications opens the chat room, served by the
      // site worker from the chat files, just as the main site serves it.
      clearLog();
      await page.evaluate(() => localStorage.setItem('chatUser', 'TestUser'));
      await page.locator('#nav-communications').click();
      await expect(page).toHaveURL(site + '/study-groups/group-room.html');
      await expect(page.locator('#mock-chat')).toHaveText('Chat room works');
      expect(chatFiles).toEqual(['/nullx-chat/study-groups/group-room.html']);
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);
      // Drop the stand-in chat name: it has no sign-in token, which the main
      // site's save script needs when it sees a name.
      await page.evaluate(() => localStorage.removeItem('chatUser'));
      clearLog();

      // Back on the file test page, "Turn off" disconnects: every file is off
      // again, requests are blocked again, and links show the offline note.
      await page.goto(site + '/file-check.html', { waitUntil: 'load', timeout: 60000 });
      await waitSettled('^Files \\(65 on\\)$');
      await clickMenu('#files');
      await clickMenu('#site-off');
      await page.waitForTimeout(400);
      await waitSettled('^Files$');
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => ({
        connect: window.__NX_FILE_TEST__.connect,
        stored: sessionStorage.getItem('nxFileTestConnect'),
        on: sessionStorage.getItem('nxFileTestOn'),
        ok: Object.keys(window.__NX_FILE_TEST__.ok).length,
      }))).toEqual({ connect: false, stored: null, on: '[]', ok: 0 });
      expect(await page.evaluate(() => fetch('https://apithingy.jlsniperelite4.workers.dev/network-status').then(() => 'ok', () => 'blocked'))).toBe('blocked');
      expect(await visible('#nx-auth-gate')).toBe(false);
      expect(await page.evaluate(() => [...document.querySelectorAll('style[data-nx-builtin]')].every((s) => s.media === 'all'))).toBe(true);
      await expectOfflineToast(page, 'a[href="/surveys/index.html"]:visible');
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
