import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import {
  ROOT,
  OFFLINE_FILE,
  ALLOWED_CONSOLE_ERRORS,
  watchOfflinePage,
  expectOfflineToast,
} from './offline-helpers.mjs';

test.describe('Null X offline single file', () => {
  test('the file test page is the offline home page with a Files menu that turns real site files on', async ({ browser }) => {
    test.setTimeout(240_000);
    // offline.html?filecheck sends the browser to file-check.html: the offline
    // home page itself (the same built-in copies, zero network requests at
    // start) with a Files menu. "Turn on" makes the page use the real file
    // from https://glaxyias.github.io/ the way the main site loads it instead
    // of the built-in copy: the page reloads, the real file is downloaded and
    // compared, and the built-in copy steps aside. This test answers every
    // request itself: most with the real dist/ bytes, three the way a blocking
    // device answers (a failed request, a block page with the same number of
    // other bytes, and an error status). It never touches the real site.
    const site = 'https://glaxyias.github.io';
    const cdn = 'https://cdnjs.cloudflare.com';
    const offlineHtml = fs.readFileSync(OFFLINE_FILE, 'utf8');
    const checkHtml = fs.readFileSync(path.join(ROOT, 'dist-offline', 'file-check.html'), 'utf8');
    const manifestMatch = checkHtml.match(/var LOAD_TEST_FILES = (\[.*?\]);\n/);
    expect(manifestMatch).not.toBeNull();
    const mainFiles = JSON.parse(manifestMatch[1]);
    const total = mainFiles.length;
    expect(total).toBeGreaterThan(20);
    expect(mainFiles[0]).toMatchObject({ url: '/h/main.html', path: 'h/main.html', kind: 'page', builtin: 'none' });
    const paths = mainFiles.map((entry) => entry.path).filter(Boolean);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain('study-helper.js');
    expect(paths).toContain('study-tools/site-helper.js');
    expect(paths).toContain('typefaces/study-text.woff2');
    expect(paths).toContain('student-profile/profile.js');
    expect(paths).toContain('preferences/backgrounds.css');
    const external = mainFiles.filter((entry) => entry.external);
    expect(external.length).toBe(1);
    expect(external[0].url.startsWith(cdn + '/')).toBe(true);
    expect(external[0].path).toBeNull();
    const byPath = (p) => mainFiles.find((entry) => entry.path === p);
    const typed = { script: 'script', style: 'stylesheet', font: 'font', image: 'image' };
    // Every file the home page HTML loads with a tag has a built-in copy in
    // the page; runtime files the offline page embeds have one in the offline
    // shim; the rest are not part of the offline copy.
    const attached = mainFiles.filter((entry) => entry.attach && entry.path);
    for (const entry of attached) {
      expect(typed[entry.kind], entry.name).toBeTruthy();
      expect(entry.builtin, entry.name).toBe('page');
    }
    expect(external[0].builtin).toBe('page');
    expect(attached.filter((entry) => entry.kind === 'script').length).toBeGreaterThan(10);
    expect(attached.filter((entry) => entry.kind === 'style').length).toBeGreaterThan(3);
    expect(attached.filter((entry) => entry.kind === 'image').length).toBe(2);
    for (const entry of mainFiles) {
      if (entry.kind === 'page' || entry.kind === 'frame' || entry.kind === 'worker') expect(entry.attach, entry.name).toBeFalsy();
    }
    for (const p of ['study-tools/emoji-replacer.js', 'focus-pointers/cyan-pointer.js', 'study-plans/early-access.json', 'preferences/previews/sky.svg', 'pictures/student-avatar.png']) {
      expect(byPath(p).builtin, p).toBe('shim');
    }
    for (const p of ['student-profile/profile.js', 'study-helper.js', 'math-lab/index.html', 'math-lab/math-lab.css', 'preferences/preferences.js', 'preferences/backgrounds.css']) {
      expect(byPath(p).builtin, p).toBe('none');
    }
    // The page font's offline copy is the data: font inside the built-in
    // page-font style sheet.
    expect(byPath('typefaces/study-text.woff2').builtin, 'the page font').toBe('page');
    // The page holds the built-in copies and the offline shim.
    const scriptCount = attached.filter((entry) => entry.kind === 'script').length;
    expect((checkHtml.match(/<style data-nx-builtin="/g) || []).length).toBe(7);
    expect((checkHtml.match(/<script type="text\/plain" data-nx-builtin="/g) || []).length).toBe(scriptCount);
    expect((checkHtml.match(/<link rel="stylesheet" data-nx-file="/g) || []).length).toBe(7);
    expect(checkHtml).toContain('data-offline-shim="1"');
    expect(checkHtml).toContain('data-nx-file-test="boot"');
    expect(checkHtml).toContain('data-nx-frame-tpl="');
    // Three files the blocking device answers in different ways:
    const blockedScript = mainFiles.find((entry) => entry.name === '/study-tools/notes-window.js');
    expect(blockedScript && blockedScript.attach && blockedScript.kind === 'script' && blockedScript.builtin === 'page').toBeTruthy();
    const blockedScriptAt = mainFiles.indexOf(blockedScript);
    const laterPlain = mainFiles.slice(blockedScriptAt + 1).filter((entry) => !entry.attach);
    const blockedPage = laterPlain[0];
    const blockedStatus = laterPlain[1];
    expect(blockedPage && blockedStatus).toBeTruthy();
    const blockedSorted = [blockedScript, blockedPage, blockedStatus];
    const frameEntry = mainFiles.find((entry) => entry.kind === 'frame');
    const styleEntry = byPath('study-styles/extra-features.css');
    const styleAt = mainFiles.indexOf(styleEntry);
    const scriptEntry = byPath('study-tools/study-app.js');
    const scriptAt = mainFiles.indexOf(scriptEntry);
    const jsonEntry = byPath('study-plans/early-access.json');
    const jsonAt = mainFiles.indexOf(jsonEntry);
    const pageFontEntry = byPath('study-styles/page-font.css');
    const pageFontAt = mainFiles.indexOf(pageFontEntry);
    const fontEntry = byPath('typefaces/study-text.woff2');
    const fontAt = mainFiles.indexOf(fontEntry);
    const workerEntry = byPath('study-helper.js');
    const profileEntry = byPath('student-profile/profile.js');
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
    let blockThese = false;
    const requests = []; // { entry, at, path, type }
    const cdnRequests = [];
    const otherRequests = []; // requests that are not on the list
    const headRequests = []; // the page's own HEAD checks; not file loads
    await context.route(/^(?!https:\/\/glaxyias\.github\.io\/|https:\/\/cdnjs\.cloudflare\.com\/)/, async (route) => {
      otherRequests.push(route.request().url());
      await route.abort();
    });
    await context.route(cdn + '/**', async (route) => {
      cdnRequests.push(route.request().url());
      await route.fulfill({ status: 200, contentType: 'text/css', body: '/* mock Font Awesome */' });
    });
    await context.route(/^https:\/\/glaxyias\.github\.io\//, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET') {
        // The page's own style sheet watchdog re-checks style sheets with HEAD
        // requests at any time; those are not file loads by the Files menu.
        headRequests.push(url.pathname + url.search);
        await route.fulfill({ status: 200, contentType: 'text/css', body: '' });
        return;
      }
      if (url.pathname === '/offline.html') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: offlineHtml });
        return;
      }
      if (url.pathname === '/file-check.html') {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: checkHtml });
        return;
      }
      const entry = mainFiles.find((item) => item.path && url.pathname === item.url.split('?')[0]);
      if (!entry) {
        // Files the page's own scripts ask for that are not on the list.
        otherRequests.push(request.url());
        await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
        return;
      }
      requests.push({ entry, at: mainFiles.indexOf(entry), path: url.pathname, type: request.resourceType() });
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (blockThese && entry === blockedScript) {
        await route.abort('blockedbyclient');
      } else if (blockThese && entry === blockedPage) {
        // A block page with exactly as many bytes as the real file.
        const real = readReal(entry);
        const blocked = Buffer.alloc(real.length, 0x20);
        blocked.write('<!doctype html><h1>Blocked on this device</h1>', 0, 'utf8');
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: blocked });
      } else if (blockThese && entry === blockedStatus) {
        await route.fulfill({ status: 403, contentType: 'text/html; charset=utf-8', body: 'Forbidden' });
      } else if (entry === frameEntry && request.resourceType() !== 'fetch') {
        // The calculator page is a simple stand-in here, so the test stays
        // away from the real calculator's outside Python files.
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Calculator</title><p id="mock-calc">Calculator frame</p>' });
      } else {
        const type = contentTypes[path.extname(entry.path).toLowerCase()] || 'application/octet-stream';
        await route.fulfill({ status: 200, contentType: type, body: readReal(entry) });
      }
    });
    try {
      const page = await context.newPage();
      const state = watchOfflinePage(page);
      // Three console messages are expected: the offline shim's failed
      // weather lookup (ALLOWED_CONSOLE_ERRORS), and the browser's network
      // errors for the two planned block answers (the aborted request and the
      // 403 status). Anything else, including any security-policy refusal, is
      // a failure.
      const unexpectedConsole = () => state.consoleErrors.filter(
        (text) => !/^Failed to load resource: net::ERR_BLOCKED_BY_CLIENT(?:\.Inspector)?$/.test(text)
          && !/^Failed to load resource: the server responded with a status of 403 \(Forbidden\)$/.test(text)
          && !ALLOWED_CONSOLE_ERRORS.some((re) => re.test(text))
      );
      const pillText = () => page.evaluate(() => document.getElementById('nx-filemenu').shadowRoot.getElementById('files').textContent);
      const clickMenu = (selector) => page.evaluate((sel) => {
        document.getElementById('nx-filemenu').shadowRoot.querySelector(sel).click();
      }, selector);
      const panelState = () => page.evaluate(() => {
        const root = document.getElementById('nx-filemenu').shadowRoot;
        return {
          open: !root.getElementById('panel').hidden,
          summary: root.getElementById('summary').textContent,
          summaryClass: root.getElementById('summary').className,
          rows: [...root.querySelectorAll('.row')].map((row) => ({
            at: Number(row.getAttribute('data-at')),
            cls: row.className,
            name: row.querySelector('.fname').textContent,
            state: row.querySelector('.fstate').textContent,
            stateCls: row.querySelector('.fstate').className,
            act: row.querySelector('.act').textContent,
            actDisabled: row.querySelector('.act').disabled,
            offHidden: row.querySelector('.off').hidden,
          })),
        };
      });
      const waitSettled = (pattern, timeout = 120_000) => page.waitForFunction((source) => {
        const host = document.getElementById('nx-filemenu');
        const root = host && host.shadowRoot;
        if (!root) return false;
        const text = root.getElementById('files').textContent;
        return !/loading/.test(text) && new RegExp(source).test(text);
      }, pattern, { timeout });
      const pageFiles = () => page.evaluate(() => ({
        builtinStyles: [...document.querySelectorAll('style[data-nx-builtin]')].map((node) => ({ at: Number(node.getAttribute('data-nx-builtin')), media: node.media })),
        links: [...document.querySelectorAll('link[data-nx-file]')].map((node) => ({ at: Number(node.getAttribute('data-nx-file')), href: node.getAttribute('href') })),
        realScripts: [...document.querySelectorAll('script[data-nx-real]')].map((node) => Number(node.getAttribute('data-nx-real'))),
        builtinRuns: [...document.querySelectorAll('script[data-nx-builtin-run]')].map((node) => Number(node.getAttribute('data-nx-builtin-run'))),
        ok: Object.keys(window.__NX_FILE_TEST__.ok).sort(),
        frames: document.querySelectorAll('iframe').length,
      }));

      await page.goto(site + '/offline.html?filecheck=1', { waitUntil: 'commit' });
      await expect(page).toHaveURL(site + '/file-check.html');
      // The file test page has its own wider policy so "Use the real site"
      // can load the site's pages, chat, sign in, the Font Awesome style
      // sheet, the calculator frame, and the save server. While that switch
      // is off, the offline shim blocks every other request kind itself.
      const checkCsp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      expect(checkCsp).toContain("default-src 'self' data: blob: https:");
      expect(checkCsp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https:");
      expect(checkCsp).toContain("style-src 'self' 'unsafe-inline' data: blob: https:");
      expect(checkCsp).toContain("connect-src 'self' data: blob: https: wss:");
      expect(checkCsp).toContain("worker-src 'self' blob:");
      expect(checkCsp).toContain("object-src 'none'");
      expect(checkCsp).toContain("form-action 'self' https:");

      // The page opens as the offline home page: the Files button is there,
      // every file is off, and nothing is requested.
      await waitSettled('^Files$');
      await page.waitForTimeout(500);
      expect(await pillText()).toBe('Files');
      expect(requests).toEqual([]);
      expect(cdnRequests).toEqual([]);
      expect(otherRequests).toEqual([]);
      expect(state.requests.filter((url) => url !== site + '/offline.html?filecheck=1')).toEqual([site + '/file-check.html']);
      const builtin = await pageFiles();
      expect(builtin.builtinStyles).toEqual([2, 3, 4, 5, 6, 7, 8].map((at) => ({ at, media: 'all' })));
      expect(builtin.links.map((link) => link.href)).toEqual(Array(7).fill(null));
      expect(builtin.realScripts).toEqual([]);
      expect(builtin.builtinRuns.length).toBe(scriptCount);
      expect(builtin.ok).toEqual([]);
      expect(builtin.frames).toBe(0);
      const base = await page.evaluate(async () => {
        await document.fonts.ready;
        const icon = document.querySelector('i.fas, i.fa-solid');
        const iconBefore = icon ? getComputedStyle(icon, '::before') : null;
        return {
          title: document.title,
          fontReady: document.fonts.check('16px ScSans'),
          iconFontFamily: iconBefore ? iconBefore.fontFamily : '',
          iconContent: iconBefore ? iconBefore.content : '',
          scf: document.querySelectorAll('.sc-f').length,
          NXMembers: typeof window.NXMembers,
          nxAutoSaveNow: typeof window.nxAutoSaveNow,
        };
      });
      expect(base.title).toBe('Null X');
      expect(base.fontReady).toBe(true);
      expect(base.iconFontFamily).toContain('Font Awesome 6 Free');
      expect(base.iconContent).not.toBe('none');
      expect(base.scf).toBeGreaterThanOrEqual(20);
      expect(base.NXMembers).toBe('object');
      expect(base.nxAutoSaveNow).toBe('function');
      await expect(page.locator('#heroSection')).toBeVisible();
      // The built-in page works like offline.html: library, popups, and the
      // note for pages that are not part of the one-file copy.
      await page.locator('#nav-games').click();
      await expect(page.locator('.game-card').first()).toBeVisible();
      expect(await page.evaluate(() => document.querySelectorAll('.game-card').length)).toBeGreaterThan(5);
      await page.locator('#nav-home').click();
      await expect(page.locator('#heroSection')).toBeVisible();
      await page.locator('#nxup-open-themes').click();
      await expect(page.locator('#nx-bg-modal')).toHaveClass(/\bnx-open\b/);
      const preview = page.locator('#nx-bg-modal img').first();
      await expect.poll(() => preview.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.locator('#nx-bg-modal')).toBeHidden();
      await expectOfflineToast(page, 'a[href="/surveys/index.html"]:visible');
      const fetchResult = await page.evaluate(() => fetch('https://example.com/offline-check').then(() => 'ok', () => 'blocked'));
      expect(fetchResult).toBe('blocked');
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);

      // The Files menu opens, lists all the files, and shows which copies
      // the page is using.
      await clickMenu('#files');
      let panel = await panelState();
      expect(panel.open).toBe(true);
      expect(panel.summary).toBe('All ' + total + ' files are off. The page is using the offline copies.');
      expect(panel.rows.length).toBe(total);
      for (const row of panel.rows) {
        expect(row.act).toBe('Turn on');
        expect(row.actDisabled).toBe(false);
        expect(row.offHidden).toBe(true);
        expect(row.stateCls).toBe('fstate');
        expect(row.name).toBe(mainFiles[row.at].name);
      }
      expect(panel.rows[0]).toMatchObject({ state: 'Off - the offline copy does not use it' });
      expect(panel.rows[styleAt]).toMatchObject({ state: 'Off - using the offline copy' });
      expect(panel.rows[blockedScriptAt]).toMatchObject({ state: 'Off - using the offline copy' });
      expect(panel.rows[jsonAt]).toMatchObject({ state: 'Off - using the offline copy' });
      expect(panel.rows[mainFiles.indexOf(external[0])]).toMatchObject({ state: 'Off - using the offline copy' });
      expect(panel.rows[fontAt]).toMatchObject({ state: 'Off - using the offline copy' });
      expect(panel.rows[pageFontAt]).toMatchObject({ state: 'Off - using the offline copy' });
      expect(panel.rows[mainFiles.indexOf(profileEntry)]).toMatchObject({ state: 'Off - the offline copy does not use it' });
      expect(panel.rows[mainFiles.indexOf(workerEntry)]).toMatchObject({ state: 'Off - the offline copy does not use it' });
      // The "Use the real site" connect switch starts off.
      const siteBox = () => page.evaluate(() => {
        const root = document.getElementById('nx-filemenu').shadowRoot;
        const byId = (id) => root.getElementById(id);
        return { cls: byId('site').className, state: byId('site-state').textContent, onHidden: byId('site-on').hidden, offHidden: byId('site-off').hidden };
      });
      expect(await siteBox()).toEqual({
        cls: 'site',
        state: 'Off - the offline copy. Turn on to use the real files from the site and connect like the main site.',
        onHidden: false,
        offHidden: true,
      });
      await page.keyboard.press('Escape');
      expect((await panelState()).open).toBe(false);

      // "Turn on" for one style sheet: the page reloads, the real file is
      // downloaded and compared, then loaded with a style sheet link, and
      // the built-in copy steps aside. Nothing else is requested.
      await clickMenu('#files');
      await clickMenu('.row[data-at="' + styleAt + '"] .act');
      await waitSettled('^Files \\(1 on\\)$');
      await page.waitForTimeout(300);
      expect(await pillText()).toBe('Files (1 on)');
      expect(requests.map((item) => [item.entry, item.type])).toEqual([[styleEntry, 'fetch'], [styleEntry, 'stylesheet']]);
      expect(cdnRequests).toEqual([]);
      expect(otherRequests).toEqual([]);
      const oneOn = await pageFiles();
      expect(oneOn.builtinStyles.find((style) => style.at === styleAt).media).toBe('not all');
      expect(oneOn.builtinStyles.find((style) => style.at === 2).media).toBe('all');
      expect(oneOn.links.find((link) => link.at === styleAt).href).toBe(site + styleEntry.url);
      expect(oneOn.links.find((link) => link.at === 2).href).toBeNull();
      expect(oneOn.realScripts).toEqual([]);
      expect(oneOn.ok).toEqual([styleEntry.path]);
      await clickMenu('#files');
      panel = await panelState();
      expect(panel.summary).toBe('Finished. 1 of ' + total + ' files are on and passed the check.');
      expect(panel.summaryClass).toContain('good');
      expect(panel.rows[styleAt]).toMatchObject({ cls: 'row on', state: 'On - real file from the site', act: 'Turn off', actDisabled: false, offHidden: true });
      expect(panel.rows[2]).toMatchObject({ cls: 'row', state: 'Off - using the offline copy', act: 'Turn on' });

      // "Turn off" puts the built-in copy back with no request.
      const beforeOff = requests.length;
      await clickMenu('.row[data-at="' + styleAt + '"] .act');
      await waitSettled('^Files$');
      await page.waitForTimeout(300);
      expect(await pillText()).toBe('Files');
      expect(requests.length).toBe(beforeOff);
      const offAgain = await pageFiles();
      expect(offAgain.builtinStyles.every((style) => style.media === 'all')).toBe(true);
      expect(offAgain.links.every((link) => link.href === null)).toBe(true);
      expect(offAgain.ok).toEqual([]);
      await clickMenu('#files');
      expect((await panelState()).summary).toBe('All ' + total + ' files are off. The page is using the offline copies.');

      // "Turn on" for the page-font style sheet while the font file stays
      // off: the real style sheet text is used, but with the offline font
      // copy in place of the site font address, so the site font file is not
      // fetched and the font row stays off.
      const beforeFontCss = requests.length;
      await clickMenu('.row[data-at="' + pageFontAt + '"] .act');
      await waitSettled('^Files \\(1 on\\)$');
      await page.waitForTimeout(300);
      expect(requests.slice(beforeFontCss).map((item) => [item.entry, item.type])).toEqual([[pageFontEntry, 'fetch']]);
      const fontCssOn = await page.evaluate((at) => {
        const link = document.querySelector('link[data-nx-file="' + at + '"]');
        const style = document.querySelector('style[data-nx-real="' + at + '"]');
        const builtin = document.querySelector('style[data-nx-builtin="' + at + '"]');
        const dataFont = builtin.textContent.match(/url\("(data:font\/woff2;base64,[^"]*)"\)/);
        return {
          linkHref: link ? link.getAttribute('href') : 'missing',
          styleText: style ? style.textContent : '',
          builtinMedia: builtin.media,
          dataFont: dataFont ? dataFont[1] : '',
          fontReady: document.fonts.check('16px ScSans'),
        };
      }, pageFontAt);
      expect(fontCssOn.linkHref).toBeNull();
      expect(fontCssOn.builtinMedia).toBe('not all');
      expect(fontCssOn.dataFont.length).toBeGreaterThan(1000);
      expect(fontCssOn.styleText).toContain('@font-face');
      expect(fontCssOn.styleText).toContain('url("' + fontCssOn.dataFont + '")');
      expect(fontCssOn.styleText).not.toContain('study-text.woff2');
      expect(fontCssOn.fontReady).toBe(true);
      await clickMenu('#files');
      panel = await panelState();
      expect(panel.summary).toBe('Finished. 1 of ' + total + ' files are on and passed the check.');
      expect(panel.rows[pageFontAt]).toMatchObject({ cls: 'row on', state: 'On - real file from the site', act: 'Turn off', offHidden: true });
      expect(panel.rows[fontAt]).toMatchObject({ cls: 'row', state: 'Off - using the offline copy', act: 'Turn on' });
      await clickMenu('.row[data-at="' + pageFontAt + '"] .act');
      await waitSettled('^Files$');
      await page.waitForTimeout(300);
      expect(requests.slice(beforeFontCss).some((item) => item.entry.kind === 'font')).toBe(false);
      const fontCssOff = await pageFiles();
      expect(fontCssOff.builtinStyles.every((style) => style.media === 'all')).toBe(true);
      expect(fontCssOff.links.every((link) => link.href === null)).toBe(true);
      expect(await page.evaluate(() => document.querySelectorAll('style[data-nx-real]').length)).toBe(0);
      expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px ScSans'); })).toBe(true);

      // "Turn on" for a file the offline shim keeps embedded: the real JSON
      // file is downloaded and compared, and the page's own request for it
      // then gets the real file from the site instead of the embedded copy.
      await clickMenu('#files');
      const beforeJson = requests.length;
      await clickMenu('.row[data-at="' + jsonAt + '"] .act');
      await waitSettled('^Files \\(1 on\\)$');
      await page.waitForTimeout(300);
      // One download for the check, and the page's own request for the file
      // now goes to the site too.
      expect(requests.slice(beforeJson).map((item) => [item.entry, item.type])).toEqual([[jsonEntry, 'fetch'], [jsonEntry, 'fetch']]);
      const realJson = readReal(jsonEntry).toString('utf8');
      const beforeFetch = requests.length;
      const fetchedOn = await page.evaluate((rel) => fetch(rel).then((response) => response.text()), jsonEntry.path);
      expect(fetchedOn).toBe(realJson);
      expect(requests.slice(beforeFetch).map((item) => [item.entry, item.type])).toEqual([[jsonEntry, 'fetch']]);
      await clickMenu('#files');
      await clickMenu('.row[data-at="' + jsonAt + '"] .act');
      await waitSettled('^Files$');
      await page.waitForTimeout(300);
      const countBefore = requests.length;
      const fetchedOff = await page.evaluate((rel) => fetch(rel).then((response) => response.text()), jsonEntry.path);
      expect(fetchedOff).toBe(realJson);
      // Off: the embedded copy answers, so no request was made.
      expect(requests.length).toBe(countBefore);

      // "Turn on all" with a blocking device: every real file is checked and
      // loaded; the three blocked files are named, and the page keeps their
      // built-in copies, so it still works.
      blockThese = true;
      await clickMenu('#files');
      await clickMenu('#on-all');
      await page.waitForTimeout(400);
      await waitSettled('^Files \\(62 on, 3 blocked\\)$', 180_000);
      await page.waitForTimeout(600);
      expect(await pillText()).toBe('Files (62 on, 3 blocked)');
      await clickMenu('#files');
      panel = await panelState();
      expect(panel.open).toBe(true);
      expect(panel.summary).toBe('Finished. This device blocked 3 of ' + total + ' files: '
        + blockedSorted.map((entry) => entry.name).join(', ') + '. Tell Buffy these file names. The page still works.');
      expect(panel.summaryClass).toContain('bad');
      expect(panel.rows[blockedScriptAt]).toMatchObject({
        cls: 'row blocked',
        state: 'BLOCKED - the request failed. Tell Buffy this file name.',
        act: 'Try again',
        actDisabled: false,
        offHidden: false,
      });
      expect(panel.rows[mainFiles.indexOf(blockedPage)]).toMatchObject({
        cls: 'row blocked',
        state: 'BLOCKED - the reply was not the real file. Tell Buffy this file name.',
        act: 'Try again',
        offHidden: false,
      });
      expect(panel.rows[mainFiles.indexOf(blockedStatus)]).toMatchObject({
        cls: 'row blocked',
        state: 'BLOCKED - the server answered 403. Tell Buffy this file name.',
        act: 'Try again',
        offHidden: false,
      });
      expect(panel.rows[scriptAt]).toMatchObject({ cls: 'row on', state: 'On - real file from the site', act: 'Turn off', offHidden: true });
      expect(panel.rows[0]).toMatchObject({ cls: 'row on', state: 'On - checked. This page does not load it.' });
      expect(panel.rows[mainFiles.indexOf(frameEntry)]).toMatchObject({ cls: 'row on', state: 'On - real file from the site' });
      expect(panel.rows[fontAt]).toMatchObject({ cls: 'row on', state: 'On - real file from the site' });
      expect(panel.rows[pageFontAt]).toMatchObject({ cls: 'row on', state: 'On - real file from the site' });
      expect(panel.rows[mainFiles.indexOf(workerEntry)]).toMatchObject({ cls: 'row on', state: 'On - checked. This page does not load it.' });
      expect(panel.rows[mainFiles.indexOf(profileEntry)]).toMatchObject({ cls: 'row on', state: 'On - checked. The page asks for it when needed.' });
      expect(panel.rows.every((row) => row.actDisabled === false)).toBe(true);

      // Every listed file was called the right way: turned-on files with a
      // download that was compared, tag files also with a request of their
      // own kind, and the three blocked files with failed downloads only.
      // A dropped or changed download is tried twice more before the file is
      // called blocked; a wrong HTTP answer (403) is not tried again.
      for (const entry of mainFiles) {
        const mine = requests.filter((item) => item.entry === entry);
        const types = JSON.stringify(mine.map((item) => item.type));
        let allowed;
        if (entry.external) allowed = [];
        else if (blockedSorted.includes(entry)) allowed = ['fetch'];
        else if (entry === frameEntry) allowed = ['fetch', 'document'];
        else if (entry.attach) allowed = ['fetch', typed[entry.kind]];
        else {
          allowed = ['fetch'];
          if (typed[entry.kind]) allowed.push(typed[entry.kind]);
        }
        for (const item of mine) expect(allowed, entry.name + ' ' + types).toContain(item.type);
        if (entry.external) {
          expect(mine, entry.name).toEqual([]);
          continue;
        }
        expect(mine.length, entry.name + ' ' + types).toBeGreaterThan(0);
        expect(mine[0].type, entry.name + ' ' + types).toBe('fetch');
        if (blockedSorted.includes(entry)) {
          expect(types, entry.name).toBe(entry === blockedStatus ? '["fetch"]' : '["fetch","fetch","fetch"]');
        } else if (entry === frameEntry) {
          expect(types, entry.name).toBe('["fetch","document"]');
        } else if (entry.attach || entry.kind === 'font') {
          // Tag files load with a tag of their own kind; the page font is asked
          // for by the real page-font style sheet once it is turned on.
          expect(mine.some((item) => item.type === typed[entry.kind]), entry.name + ' ' + types).toBe(true);
        }
      }
      expect(cdnRequests).toEqual([external[0].url]);
      expect(otherRequests).toEqual([]);
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);

      // The page is using the real files like the main site: the real
      // scripts ran (the blocked one fell back to its built-in copy), real
      // style sheet links and pictures replaced the data: copies, the font
      // loaded, and the calculator frame sits in place of the offline note.
      const allOn = await pageFiles();
      expect(allOn.realScripts.slice().sort((a, b) => a - b)).toEqual(
        attached.filter((entry) => entry.kind === 'script').map((entry) => mainFiles.indexOf(entry)).filter((at) => at !== blockedScriptAt).sort((a, b) => a - b)
      );
      expect(allOn.builtinRuns).toEqual([blockedScriptAt]);
      expect(allOn.builtinStyles.every((style) => style.media === 'not all')).toBe(true);
      for (const entry of [byPath('nx-build/css/bundle.6f355a1f.css'), byPath('study-styles/page-font.css'), external[0]]) {
        expect(allOn.links.find((link) => link.at === mainFiles.indexOf(entry)).href).toBe(entry.external ? entry.url : site + entry.url);
      }
      expect(allOn.ok.length).toBe(total - 1 - 3); // every file but the Font Awesome style sheet and the three blocked ones
      for (const entry of [...attached, ...mainFiles.filter((item) => !item.attach && !item.external)]) {
        if (blockedSorted.includes(entry)) continue;
        expect(allOn.ok, entry.name).toContain(entry.path);
      }
      for (const entry of blockedSorted) expect(allOn.ok).not.toContain(entry.path);
      const media = await page.evaluate(() => ({
        logo: document.querySelector('img[data-nx-file="1"]').getAttribute('src'),
        photo: document.querySelector('img[data-nx-file="16"]').getAttribute('src'),
        logoOk: document.querySelector('img[data-nx-file="1"]').naturalWidth > 0,
        photoOk: document.querySelector('img[data-nx-file="16"]').naturalWidth > 0,
        note: document.querySelector('[data-nx-frame-note]').style.display,
        frame: (document.querySelector('[data-nx-frame-box] iframe') || {}).src,
      }));
      expect(media).toEqual({
        logo: site + '/pictures/study-hall-logo.png',
        photo: site + '/pictures/student-photo.jpeg',
        logoOk: true,
        photoOk: true,
        note: 'none',
        frame: site + '/math-lab/index.html',
      });
      await expect(page.frameLocator('iframe[data-nx-file="17"]').locator('#mock-calc')).toHaveText('Calculator frame');
      // The page still works with the real files and the built-in fallbacks.
      await page.keyboard.press('Escape');
      await expect(page.locator('#heroSection')).toBeVisible();
      await page.locator('#nav-games').click();
      await expect(page.locator('.game-card').first()).toBeVisible();
      expect(await page.evaluate(() => document.querySelectorAll('.game-card').length)).toBeGreaterThan(5);
      await page.locator('#nav-home').click();
      expect(await page.locator('#welcome-text').textContent()).toBe('Hello, Guest');
      expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px ScSans'); })).toBe(true);
      expect(state.pageErrors).toEqual([]);
      expect(unexpectedConsole()).toEqual([]);

      // "Turn off" on one blocked file takes it out of the list; the other
      // two stay named.
      await clickMenu('#files');
      await clickMenu('.row[data-at="' + blockedScriptAt + '"] .off');
      await waitSettled('^Files \\(62 on, 2 blocked\\)$', 180_000);
      await page.waitForTimeout(500);
      await clickMenu('#files');
      panel = await panelState();
      expect(panel.summary).toBe('Finished. This device blocked 2 of ' + total + ' files: '
        + [blockedPage, blockedStatus].map((entry) => entry.name).join(', ') + '. Tell Buffy these file names. The page still works.');
      expect(panel.rows[blockedScriptAt]).toMatchObject({ cls: 'row', state: 'Off - using the offline copy', act: 'Turn on', offHidden: true });
      const afterOneOff = await pageFiles();
      expect(afterOneOff.builtinRuns).toEqual([blockedScriptAt]);
      expect(afterOneOff.realScripts).toEqual(allOn.realScripts);

      // "Turn off all" puts every built-in copy back and makes no request.
      await clickMenu('#off-all');
      await waitSettled('^Files$');
      await page.waitForTimeout(500);
      expect(await pillText()).toBe('Files');
      const offAllRequests = requests.length;
      await page.waitForTimeout(300);
      expect(requests.length).toBe(offAllRequests);
      const allOffAgain = await pageFiles();
      expect(allOffAgain.builtinStyles.every((style) => style.media === 'all')).toBe(true);
      expect(allOffAgain.links.every((link) => link.href === null)).toBe(true);
      expect(allOffAgain.realScripts).toEqual([]);
      expect(allOffAgain.builtinRuns.length).toBe(scriptCount);
      expect(allOffAgain.ok).toEqual([]);
      expect(allOffAgain.frames).toBe(0);
      expect(state.pageErrors).toEqual([]);

      // The same address without "filecheck" is the normal offline page: no
      // Files button, no bar, and no main-site file requests.
      const testedCount = requests.length;
      const testedCdn = cdnRequests.length;
      await page.goto(site + '/offline.html', { waitUntil: 'load' });
      await expect(page.locator('#heroSection')).toBeVisible();
      await expect(page.locator('#nx-filemenu')).toHaveCount(0);
      await expect(page.locator('#nx-loadbar')).toHaveCount(0);
      await page.waitForTimeout(400);
      expect(requests.length).toBe(testedCount);
      expect(cdnRequests.length).toBe(testedCdn);
    } finally {
      await context.close();
    }
  });
});
