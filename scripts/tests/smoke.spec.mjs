import { test, expect } from '@playwright/test';
import { BASE_URL, KNOWN_PREEXISTING, trackPage } from './helpers.mjs';

const SECONDARY_PAGES = [
  { path: '/dashboard/index.html', title: 'Null X' },
  { path: '/study-plans/index.html', title: 'Plans and Null_Premium — NULL Grades' },
  { path: '/reading-list/highlights.html', title: 'Null X - Favorites' },
  { path: '/surveys/index.html', title: 'Polls — NULL Grades' },
  { path: '/homeroom/check-in.html', title: 'Windows Style Lock Screen' },
  { path: '/student-handbook/student-agreement.html', title: 'Terms of Service | Null X' },
  { path: '/activities/study-links.html', title: 'Tools & Shortcuts | Null X' },
  { path: '/preferences/options.html', title: 'Settings' },
  { path: '/handbook/about-study-hall.html', title: 'About | Null_X Registry Node' },
  { path: '/error-pages/page-not-found-a.html', title: 'Axiom Exception // 404' },
  { path: '/error-pages/page-not-found-b.html', title: '404' },
  { path: '/activities/lab-sim/index.html', title: 'GUST Browser' },
  { path: '/practice-page.html', title: 'Study Hall' },
];

test.describe('Null X production build', () => {
  test('the site root and the old /h/ address send the browser to /h/main.html at once', async ({ page }) => {
    // The main page lives at /h/main.html. The root address, /index.html,
    // /main.html, and the old /h/ address send the browser there and keep
    // any query string and #hash.
    for (const [from, to] of [
      ['/', '/h/main.html'],
      ['/index.html', '/h/main.html'],
      ['/main.html', '/h/main.html'],
      ['/h/', '/h/main.html'],
      ['/h/index.html', '/h/main.html'],
      ['/?from=root&x=1#top', '/h/main.html?from=root&x=1#top'],
      ['/h/?from=old&x=2#top', '/h/main.html?from=old&x=2#top'],
    ]) {
      await page.goto(from, { waitUntil: 'load' });
      await expect(page, `${from} did not send the browser to ${to}`).toHaveURL(BASE_URL + to);
      await expect(page).toHaveTitle('Null X');
      await expect(page.locator('#heroSection')).toBeVisible();
    }
  });

  test('the redirect pages reach the main page without JavaScript', async ({ browser }) => {
    // Packed redirect pages keep a noscript refresh so visitors with
    // JavaScript off still reach /h/main.html from every old address.
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE_URL });
    const page = await context.newPage();
    try {
      for (const from of ['/', '/index.html', '/main.html', '/h/', '/h/index.html']) {
        await page.goto(from, { waitUntil: 'load' });
        await expect(page, `${from} did not send the browser to /h/main.html without JavaScript`).toHaveURL(
          BASE_URL + '/h/main.html'
        );
      }
    } finally {
      await context.close();
    }
  });

  test('home page loads with its fonts and app scripts', async ({ page }) => {
    const monitor = trackPage(page);
    monitor.setPath('/h/main.html');
    const response = await page.goto('/h/main.html', { waitUntil: 'load' });
    expect(response.status()).toBe(200);
    await expect(page).toHaveURL(BASE_URL + '/h/main.html');
    await expect(page).toHaveTitle('Null X');
    await expect(page.locator('#heroSection')).toBeVisible();
    await expect(page.locator('#nav-games')).toBeVisible();

    const app = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        fontReady: document.fonts.check('16px ScSans'),
        scf: document.querySelectorAll('.sc-f').length,
        NXMembers: typeof window.NXMembers,
        nxAutoSaveNow: typeof window.nxAutoSaveNow,
        cloudSave: typeof window.cloudSave,
        devtools: typeof window.__NULLX_DEVTOOLS__,
      };
    });
    expect(app.fontReady).toBe(true);
    expect(app.scf).toBeGreaterThanOrEqual(20);
    expect(app.NXMembers).toBe('object');
    expect(app.nxAutoSaveNow).toBe('function');
    expect(app.cloudSave).toBe('function');
    expect(app.devtools).toBe('object');

    await monitor.expectClean('/h/main.html');
  });

  test('home page key interactions work', async ({ page }) => {
    const monitor = trackPage(page);
    monitor.setPath('/h/main.html');
    await page.goto('/h/main.html', { waitUntil: 'load' });
    await expect(page).toHaveTitle('Null X');

    // System News modal opens and closes with Escape.
    await page.locator('#system-news-btn').click();
    await expect(page.locator('#system-news-modal')).toBeVisible();
    await expect(page.locator('#system-news-modal')).toHaveClass(/\bshow\b/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#system-news-modal')).toBeHidden();

    // Command palette (Ctrl+K button) opens and closes with Escape.
    await page.locator('#nxup-open-palette').click();
    await expect(page.locator('#nxup-palette-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#nxup-palette-modal')).toBeHidden();

    // Background picker opens and closes with Escape.
    await page.locator('#nxup-open-themes').click();
    await expect(page.locator('#nx-bg-modal')).toBeVisible();
    await expect(page.locator('#nx-bg-modal')).toHaveClass(/\bnx-open\b/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#nx-bg-modal')).toBeHidden();

    // Filters dialog opens and closes with its close button.
    await page.locator('#filtersTrigger').click();
    await expect(page.locator('#filtersModal')).toBeVisible();
    await page.locator('#filtersModalClose').click();
    await expect(page.locator('#filtersModal')).toBeHidden();

    // Sidebar switches to the Library and back to Home.
    await page.locator('#nav-games').click();
    await expect(page.locator('#heroSection')).toBeHidden();
    await expect(page.locator('#nav-games')).toHaveClass(/\bactive\b/);
    await expect(page.locator('.game-card').first()).toBeVisible();
    expect(await page.locator('.game-card').count()).toBeGreaterThan(0);
    await page.locator('#nav-home').click();
    await expect(page.locator('#heroSection')).toBeVisible();
    await expect(page.locator('#nav-home')).toHaveClass(/\bactive\b/);

    // The small-screen menu opens and closes with Escape.
    await page.setViewportSize({ width: 390, height: 800 });
    const mobileButton = page.locator('#nx-mobile-menu-btn');
    await expect(mobileButton).toBeVisible();
    await mobileButton.click();
    await expect(page.locator('#nx-mobile-menu')).toHaveClass(/\bnx-open\b/);
    await expect(page.locator('#nx-mobile-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#nx-mobile-menu')).toBeHidden();

    await monitor.expectClean('/h/main.html');
  });

  test('service worker activates and controls the page after reload', async ({ page }) => {
    const monitor = trackPage(page);
    monitor.setPath('/h/main.html');
    await page.goto('/h/main.html', { waitUntil: 'load' });
    const ready = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { error: 'serviceWorker is not available' };
      try {
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout waiting for the service worker')), 20000)),
        ]);
        return { active: Boolean(registration.active), scope: registration.scope };
      } catch (error) {
        return { error: String(error) };
      }
    });
    expect(ready.error).toBeUndefined();
    expect(ready.active).toBe(true);
    expect(ready.scope).toBe(BASE_URL + '/');

    await page.reload({ waitUntil: 'load' });
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(page).toHaveTitle('Null X');
    await expect(page).toHaveURL(BASE_URL + '/h/main.html');
    await monitor.expectClean('/h/main.html');
  });

  test('preferences toggle saves and survives reload', async ({ page }) => {
    const monitor = trackPage(page);
    monitor.setPath('/preferences/preferences.html');
    await page.goto('/preferences/preferences.html', { waitUntil: 'load' });
    await expect(page).toHaveTitle('Null X - Settings');

    const toggle = page.locator('#nxCustomMotion');
    await expect(toggle).toBeChecked();
    await toggle.uncheck({ force: true });
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('nx_custom') || '{}').motion))
      .toBe(false);

    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('#nxCustomMotion')).not.toBeChecked();

    await page.locator('#nxCustomMotion').check({ force: true });
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('nx_custom') || '{}').motion))
      .toBe(true);
    await monitor.expectClean('/preferences/preferences.html');
  });

  test('math lab calculator evaluates 2**10', async ({ page }) => {
    test.setTimeout(120_000);
    const monitor = trackPage(page);
    monitor.setPath('/math-lab/index.html');
    await page.goto('/math-lab/index.html', { waitUntil: 'load' });
    await expect(page).toHaveTitle('Null X - Python Terminal Calculator');
    await expect(page.locator('#status')).toHaveText('READY', { timeout: 60_000 });

    const input = page.locator('#calc-input');
    await input.fill('2**10');
    await input.press('Enter');
    await expect(page.locator('#terminal-output')).toContainText('= 1024');
    await monitor.expectClean('/math-lab/index.html');
  });

  test('whiteboard page renders cards', async ({ page }) => {
    const monitor = trackPage(page);
    monitor.setPath('/whiteboard/index.html');
    await page.goto('/whiteboard/index.html', { waitUntil: 'load' });
    await expect(page).toHaveTitle('Dashboard');
    const cards = page.locator('#cards > *');
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(3);
    await monitor.expectClean('/whiteboard/index.html');
  });

  test('secondary pages load without unexpected errors', async ({ browser }) => {
    test.setTimeout(180_000);
    for (const entry of SECONDARY_PAGES) {
      await test.step(entry.path, async () => {
        const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const monitor = trackPage(page);
        monitor.setPath(entry.path);
        try {
          const response = await page.goto(entry.path, { waitUntil: 'load' });
          expect(response.status(), `${entry.path} status`).toBe(200);
          await expect(page, `${entry.path} did not redirect`).toHaveURL(new RegExp(entry.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'));
          await expect(page, `${entry.path} title`).toHaveTitle(entry.title);
          await page.waitForTimeout(400);
          await monitor.expectClean(entry.path);
        } finally {
          monitor.dispose();
          await context.close();
        }
      });
    }
  });

  test('legacy page aliases redirect to their current pages', async ({ browser }) => {
    test.setTimeout(120_000);
    const ALIASES = [
      ['/activities/index.html', '/activities/study-links.html'],
      ['/handbook/about.html', '/handbook/about-study-hall.html'],
      ['/homeroom/homeroom.html', '/homeroom/check-in.html'],
      ['/reading-list/saved.html', '/reading-list/highlights.html'],
      ['/student-handbook/agreement.html', '/student-handbook/student-agreement.html'],
      ['/preferences/options-classic.html', '/preferences/options.html'],
      ['/preferences/preferences-classic.html', '/preferences/preferences.html'],
      ['/student-profile/profile-classic.html', '/h/main.html'],
    ];
    for (const [from, to] of ALIASES) {
      await test.step(from, async () => {
        const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const monitor = trackPage(page);
        monitor.setPath(from);
        try {
          const response = await page.goto(from, { waitUntil: 'load' });
          expect(response.status(), `${from} status`).toBe(200);
          await expect(page, `${from} did not redirect`).toHaveURL(BASE_URL + to);
          monitor.setPath(to);
          await page.waitForTimeout(400);
          await monitor.expectClean(from);
        } finally {
          monitor.dispose();
          await context.close();
        }
      });
    }
  });

  test('known pre-existing 404s stay allowlisted', async ({ browser }) => {
    test.setTimeout(120_000);

    await test.step('planet-notes', async () => {
      const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const monitor = trackPage(page);
      monitor.setPath('/activities/planet-notes/index.html');
      try {
        const response = await page.goto('/activities/planet-notes/index.html', { waitUntil: 'load' });
        expect(response.status()).toBe(200);
        await expect(page).toHaveTitle('Helios Browser');
        await page.waitForTimeout(800);
        await monitor.expectClean('/activities/planet-notes/index.html');
      } finally {
        monitor.dispose();
        await context.close();
      }
    });

    await test.step('study-desktop', async () => {
      const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const monitor = trackPage(page);
      monitor.setPath('/activities/study-desktop/index.html');
      try {
        const response = await page.goto('/activities/study-desktop/index.html', { waitUntil: 'load' });
        expect(response.status()).toBe(200);
        await expect(page).toHaveTitle('NautilusOS');
        await page.waitForTimeout(1200);
        await monitor.expectClean('/activities/study-desktop/index.html');
      } finally {
        monitor.dispose();
        await context.close();
      }
    });
  });

  test('signed-out profile and sign-in pages send visitors home', async ({ browser }) => {
    for (const startPath of ['/student-profile/profile.html', '/portal/sign-in.html']) {
      await test.step(startPath, async () => {
        const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const monitor = trackPage(page, {
          allow: [
            ...KNOWN_PREEXISTING,
            { pages: ['*'], urls: [/^\/student-profile\/profile\.html$/] },
          ],
        });
        monitor.setPath(startPath);
        try {
          await page.goto(startPath, { waitUntil: 'load' });
          await expect(page).toHaveURL(BASE_URL + '/h/main.html');
          await expect(page).toHaveTitle('Null X');
          await page.waitForTimeout(600);
          monitor.setPath('/h/main.html');
          await monitor.expectClean(startPath);
        } finally {
          monitor.dispose();
          await context.close();
        }
      });
    }
  });

  test('unknown URLs return the built 404 page', async ({ page }) => {
    const missingPath = '/this-page-is-not-part-of-the-site';
    const monitor = trackPage(page, {
      allow: [...KNOWN_PREEXISTING, { pages: [missingPath], urls: [new RegExp('^' + missingPath + '$')] }],
    });
    monitor.setPath(missingPath);
    const response = await page.goto(missingPath, { waitUntil: 'load' });
    expect(response.status()).toBe(404);
    await expect(page).toHaveTitle('System Error | 404');
    await page.waitForTimeout(500);
    await monitor.expectClean(missingPath);
  });
});
