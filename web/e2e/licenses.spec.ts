// The public Licenses page in the production build, under the production CSP, and
// the Node-side checks that need fs and child_process, which the app's type check
// leaves out: the committed list is up to date, and the main bundle doesn't carry it.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { APP_ORIGIN, mockSupabase, OCR_WORKER } from './support';

const WEB = join(import.meta.dirname, '..');

test('signed out, Help opens Licenses with no other origin and no CSP violation', async ({ page, context }) => {
  const state = await mockSupabase(context);
  await page.route(OCR_WORKER, (route) => route.abort());
  await page.goto('/help');
  await page.getByRole('link', { name: 'Licenses' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Open-source licenses' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'libheif (inside libheif-js)' })).toBeVisible();
  await expect(page.getByText('GNU LESSER GENERAL PUBLIC LICENSE').first()).toBeAttached();
  // No horizontal scroll at the device's width.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(state.blocked, 'requests to other origins').toEqual([]);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
  const origins = new Set(state.requests.filter((u) => u.startsWith('http')).map((u) => new URL(u).origin));
  expect([...origins]).toEqual([APP_ORIGIN]);
});

test('the committed license list matches the installed packages', ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'Node-only check; once is enough');
  expect(() => execFileSync('node', ['scripts/licenses.mjs', '--check'], { cwd: WEB, stdio: 'pipe' })).not.toThrow();
});

test('the license texts are not in the main bundle', ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'Node-only check; once is enough');
  const assets = join(WEB, 'dist', 'assets');
  const entry = readdirSync(assets).filter((f) => /^index-.*\.js$/.test(f));
  expect(entry).toHaveLength(1);
  expect(readFileSync(join(assets, entry[0]!), 'utf8')).not.toContain('GNU LESSER GENERAL PUBLIC LICENSE');
  const chunks = readdirSync(assets).filter((f) => f.endsWith('.js'));
  expect(chunks.some((f) => readFileSync(join(assets, f), 'utf8').includes('GNU LESSER GENERAL PUBLIC LICENSE'))).toBe(true);
});
