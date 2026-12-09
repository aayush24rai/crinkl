// The app shell in the production build, under the production CSP: the sidebar on
// computers and the bottom tabs on phones, the language switch, Coming soon pages
// that make no requests, the self-hosted font, and 44px touch targets.
import { expect, test, type Page } from '@playwright/test';
import { APP_ORIGIN, CLIENT, mockSupabase, OCR_WORKER, signIn, SUPABASE_URL } from './support';

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Main', exact: true });
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Main tabs', exact: true });

async function start(page: Page) {
  const state = await mockSupabase(page.context());
  await page.route(OCR_WORKER, (route) => route.abort());
  await signIn(page);
  return state;
}

test('the sidebar shows on a computer and the bottom tabs do not', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'iphone', 'a phone; the phone layout is the next test');
  await page.setViewportSize(DESKTOP);
  const state = await start(page);
  await expect(sidebar(page)).toBeVisible();
  await expect(tabs(page)).toBeHidden();
  await expect(page.getByRole('link', { name: 'Add receipts', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'All clients' })).toBeVisible();
  expect(state.cspViolations, 'CSP violations').toEqual([]);
});

test('the bottom tabs show on a phone and the sidebar does not', async ({ page }, testInfo) => {
  if (testInfo.project.name !== 'iphone') await page.setViewportSize(PHONE);
  const state = await start(page);
  await expect(tabs(page)).toBeVisible();
  await expect(sidebar(page)).toBeHidden();
  await expect(page.getByRole('searchbox', { name: 'Search' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Search (coming soon)' })).toBeVisible();
  // The active tab is colour only (--primary), as in the mockup.
  const active = tabs(page).locator('[aria-current="page"]');
  await expect(active).toHaveText('Clients');
  await expect(active).toHaveCSS('color', 'rgb(5, 122, 85)');
  await expect(active).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  // No horizontal scroll at phone width.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
});

test('shell touch targets are at least 44px at phone width', async ({ page }, testInfo) => {
  if (testInfo.project.name !== 'iphone') await page.setViewportSize(PHONE);
  await start(page);
  const targets = page.locator('header.shell-topbar :is(a, button), nav.shell-tabs a');
  await expect(tabs(page)).toBeVisible();
  const sizes: { name: string; width: number; height: number }[] = [];
  for (const target of await targets.all()) {
    if (!(await target.isVisible())) continue;
    const box = (await target.boundingBox())!;
    sizes.push({ name: (await target.getAttribute('aria-label')) ?? (await target.innerText()), ...box });
  }
  expect(sizes.map((s) => s.name)).toEqual(['Crinkl home', 'Search (coming soon)', 'Account', 'Home', 'Clients', 'Add', 'Receipts', 'More']);
  for (const s of sizes) {
    expect(s.width, s.name).toBeGreaterThanOrEqual(44);
    expect(s.height, s.name).toBeGreaterThanOrEqual(44);
  }
  // The More page rows too.
  await tabs(page).getByRole('link', { name: 'More' }).click();
  const rows = page.getByRole('main').getByRole('link');
  await expect(rows).toHaveCount(6);
  for (const row of await rows.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test('the shell has its own text style and existing pages keep theirs', async ({ page }) => {
  await start(page);
  // The shell's parts: 16px, normal line-height, --ink (the mockups).
  for (const part of ['header.shell-topbar', page.viewportSize()!.width >= 1024 ? 'aside.shell-sidebar' : 'nav.shell-tabs']) {
    await expect(page.locator(part)).toHaveCSS('font-size', '16px');
    await expect(page.locator(part)).toHaveCSS('line-height', 'normal');
    await expect(page.locator(part)).toHaveCSS('color', 'rgb(15, 31, 26)');
  }
  // The Clients page isn't restyled until PR 2: still 17px/1.5 in the legacy colour.
  const legacy = page.locator('main.page');
  await expect(legacy).toHaveCSS('font-size', '17px');
  await expect(legacy).toHaveCSS('line-height', '25.5px');
  await expect(legacy).toHaveCSS('color', 'rgb(28, 28, 26)');
});

test('the client switcher filters 120 clients and works by keyboard', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'iphone', 'the switcher is in the desktop top bar');
  await page.setViewportSize(DESKTOP);
  const state = await start(page);
  // Synthetic clients only, served for the same select the Clients page sends.
  const many = Array.from({ length: 120 }, (_, i) => ({
    ...CLIENT,
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    name: `Synthetic Client ${String(i).padStart(3, '0')}`,
  }));
  const all = [CLIENT, ...many];
  await page.route(`${SUPABASE_URL}/rest/v1/clients*`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    const id = new URL(route.request().url()).searchParams.get('id')?.replace(/^eq\./, '');
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify(id ? all.filter((c) => c.id === id) : all),
    });
  });

  await page.getByRole('button', { name: 'All clients' }).click();
  const field = page.getByRole('combobox', { name: 'Find a client' });
  await expect(field).toBeFocused();
  const listbox = page.getByRole('listbox', { name: 'Choose a client' });
  await expect(listbox.getByRole('option')).toHaveCount(1 + all.length);

  await page.keyboard.type('client 07');
  await expect(listbox.getByRole('option')).toHaveCount(10);
  await expect(page.getByRole('status')).toHaveText('Results: 10');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(listbox.getByRole('option', { name: 'Synthetic Client 072' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');

  const named = page.getByRole('button', { name: 'Client: Synthetic Client 072' });
  await expect(named).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/clients/${many[72]!.id}/capture$`));

  // Reopened: it's first under Recent. Escape closes and returns focus.
  await named.click();
  await expect(page.getByRole('group', { name: 'Recent' }).getByRole('option')).toHaveText(['Synthetic Client 072']);
  await page.keyboard.press('Escape');
  await expect(field).toBeHidden();
  await expect(named).toBeFocused();
  expect(state.cspViolations, 'CSP violations').toEqual([]);
});

test('Español is kept across a reload and sets <html lang>', async ({ page }) => {
  const state = await start(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('radio', { name: 'Español' }).check();
  await expect(page.getByRole('button', { name: 'Cuenta' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cuenta' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Clientes', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  expect(await page.evaluate(() => localStorage.getItem('crinkl.lang'))).toBe('es');
  expect(state.cspViolations, 'CSP violations').toEqual([]);
});

test('the Coming soon pages make no request after navigation', async ({ page }) => {
  const state = await start(page);
  // The Clients page has finished its own query, so it can't land in the counts below.
  await expect(page.getByText(CLIENT.name, { exact: true })).toBeVisible();
  const open = async (name: string) => {
    if (await sidebar(page).isVisible()) {
      await sidebar(page).getByRole('link', { name: `${name} Soon` }).click();
    } else {
      await tabs(page).getByRole('link', { name: 'More' }).click();
      await page.getByRole('main').getByRole('link', { name: `${name} Soon` }).click();
    }
  };
  for (const [name, headline] of [
    ['Statements', 'Statements and receipts, matched for you'],
    ['Reconcile', 'Close out each month with nothing left to chase'],
    ['Reports', 'See where the money went'],
  ] as const) {
    const before = state.requests.length;
    await open(name);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: headline })).toBeVisible();
    await page.waitForTimeout(500); // long enough for any request the page would start
    const after = state.requests.slice(before);
    expect(after.filter((u) => u.startsWith(SUPABASE_URL)), `${name}: Supabase requests`).toEqual([]);
    // Only the app's own static files, if any (none are expected after the first load).
    for (const url of after.filter((u) => u.startsWith('http'))) {
      expect(new URL(url).origin, url).toBe(APP_ORIGIN);
      expect(new URL(url).pathname, url).toMatch(/^\/assets\//);
    }
  }
  expect(state.blocked, 'requests to other origins').toEqual([]);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
});

test('the font is Plus Jakarta Sans, loaded from the app origin', async ({ page }) => {
  const state = await start(page);
  await page.evaluate(() => document.fonts.ready);
  const font = await page.evaluate(() => ({
    check: document.fonts.check('16px "Plus Jakarta Sans"'),
    // check() is also true when no face needs loading, so the face's status is checked too.
    faces: [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Plus Jakarta Sans').map((f) => f.status),
    body: getComputedStyle(document.body).fontFamily,
  }));
  expect(font.check).toBe(true);
  expect(font.faces).toEqual(['loaded']);
  expect(font.body).toMatch(/^"?Plus Jakarta Sans"?,/);
  const fontRequests = state.requests.filter((u) => /\.(ttf|woff2?|otf)(\?|$)/.test(u));
  expect(fontRequests.length).toBeGreaterThan(0);
  for (const url of fontRequests) expect(url).toMatch(new RegExp(`^${APP_ORIGIN}/assets/PlusJakartaSans-wght-2\\.7\\.1-[\\w-]+\\.ttf$`));
  expect(state.blocked, 'requests to other origins').toEqual([]);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
});
