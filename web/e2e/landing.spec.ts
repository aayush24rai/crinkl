// The signed-out landing page at `/`, in the production build under the production
// CSP: its links, the language switch, no outside requests, the phone layout, and
// that signed-in users and deep links behave as before.
import { expect, test, type Page } from '@playwright/test';
import { APP_ORIGIN, mockSupabase, OCR_WORKER, signIn } from './support';

const H1 = 'Every receipt, ready at tax time.';
const H1_ES = 'Cada recibo, listo para la temporada de impuestos.';
const CONTACT_URL = 'https://github.com/aayush24rai/crinkl';

async function openLanding(page: Page) {
  const state = await mockSupabase(page.context());
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(H1);
  return state;
}

const signInPage = (page: Page) => page.getByRole('heading', { name: 'Sign in to Crinkl' });

test('signed out, / shows the landing page with one h1 and no other origin is contacted', async ({ page }) => {
  const state = await mockSupabase(page.context());
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(H1);
  await expect(page).toHaveTitle('Crinkl: every receipt, ready at tax time');
  const web = state.requests.filter((u) => /^https?:/.test(u));
  expect(web.length).toBeGreaterThan(0);
  expect(web.filter((u) => new URL(u).origin !== APP_ORIGIN), 'requests to other origins, Supabase included').toEqual([]);
  expect(web.filter((u) => /\/assets\/ppocr\.worker-[^/]*\.js$/.test(u)), 'the OCR worker is not loaded').toEqual([]);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
});

for (const [where, locate] of [
  ['top bar', (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Sign in' })],
  ['hero', (page: Page) => page.getByRole('main').getByRole('link', { name: 'Sign in' })],
  ['footer', (page: Page) => page.getByRole('contentinfo').getByRole('link', { name: 'Sign in' })],
] as const) {
  test(`Sign in in the ${where} goes to /sign-in`, async ({ page }) => {
    await openLanding(page);
    await locate(page).click();
    await expect(page).toHaveURL(`${APP_ORIGIN}/sign-in`);
    await expect(signInPage(page)).toBeVisible();
  });
}

test('the footer has Licenses, which opens /licenses, and no Privacy link', async ({ page }) => {
  await openLanding(page);
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Privacy' })).toHaveCount(0);
  await footer.getByRole('link', { name: 'Licenses' }).click();
  await expect(page).toHaveURL(`${APP_ORIGIN}/licenses`);
});

test('both Get in touch links go to the project page', async ({ page }) => {
  await openLanding(page);
  const links = page.getByRole('link', { name: 'Get in touch' });
  await expect(links).toHaveCount(2);
  for (const link of await links.all()) await expect(link).toHaveAttribute('href', CONTACT_URL);
});

test('the section links move to their sections', async ({ page }) => {
  await openLanding(page);
  const nav = page.getByRole('navigation', { name: 'Page sections' });
  for (const [name, id] of [
    ['How it works', 'how'],
    ['For tax firms', 'firms'],
    ['Privacy', 'privacy'],
  ] as const) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(`${APP_ORIGIN}/#${id}`);
    await expect(page.locator(`#${id}`)).toBeInViewport();
  }
});

test('Español switches the page to Spanish and is remembered after a reload', async ({ page }) => {
  await openLanding(page);
  await page.getByRole('button', { name: 'Español' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(H1_ES);
  await expect(page.getByRole('button', { name: 'Español' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('crinkl.lang'))).toBe('es');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(H1_ES);
});

test('at phone width there is no horizontal scroll and the top bar targets are at least 44px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLanding(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const header = page.getByRole('banner');
  const targets = [...(await header.getByRole('link').all()), ...(await header.getByRole('button').all())];
  expect(targets).toHaveLength(7); // logo, 3 section links, 2 language buttons, Sign in
  for (const target of targets) {
    const box = await target.boundingBox();
    expect(box?.height, await target.textContent() ?? '').toBeGreaterThanOrEqual(44);
  }
});

test('signed out, a deep link and an unknown path still end on /sign-in', async ({ page }) => {
  await mockSupabase(page.context());
  for (const path of ['/archive', '/nope']) {
    await page.goto(path);
    await expect(page).toHaveURL(`${APP_ORIGIN}/sign-in`);
    await expect(signInPage(page)).toBeVisible();
  }
});

test('signed in, / goes to /clients', async ({ page }) => {
  await page.route(OCR_WORKER, (route) => route.abort());
  await mockSupabase(page.context());
  await signIn(page);
  await page.goto('/');
  await expect(page).toHaveURL(`${APP_ORIGIN}/clients`);
  await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();
});
