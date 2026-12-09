// ADR 0015: the app requests nothing but its own origin and the Supabase project.
// Walks the whole pilot flow (sign in, MFA, clients, capture with OCR, confirm,
// archive) against a mocked Supabase, under the production CSP, and checks every
// request the page and its workers made.
import { expect, test } from '@playwright/test';
import { MODEL_FILES } from '../src/ocr/ppocr/models';
import { APP_ORIGIN, CLIENT, mockSupabase, signIn, SUPABASE_URL, syntheticReceiptJpeg } from './support';

test.use({ viewport: { width: 390, height: 844 } });

test('the full flow requests only the app and Supabase origins', async ({ page, context, browserName }, testInfo) => {
  test.setTimeout(120_000);
  // Playwright injects a stylesheet to take a screenshot in WebKit, which the strict
  // CSP blocks and reports as a violation. Screenshots are taken in Chromium only.
  const screenshot = async (name: string) => {
    if (browserName !== 'webkit') await page.screenshot({ path: testInfo.outputPath(name), fullPage: true });
  };
  const state = await mockSupabase(context);

  await signIn(page);
  await screenshot('1-clients.png');

  await page.getByRole('link', { name: 'Add receipts' }).click();
  await expect(page.getByRole('heading', { name: `Add receipts for ${CLIENT.name}` })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'receipt.jpg',
    mimeType: 'image/jpeg',
    buffer: await syntheticReceiptJpeg(page),
  });
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 90_000 });
  await screenshot('2-capture.png');

  await page.getByRole('link', { name: 'Check details' }).click();
  await expect(page.getByRole('heading', { name: 'Check receipt' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Receipt' })).toBeVisible();
  // Real PP-OCR, run from the app's own files, prefilled the synthetic receipt.
  await expect(page.getByLabel('Vendor')).toHaveValue('SAMPLE STORE');
  await expect(page.getByLabel('Date')).toHaveValue('2026-11-20');
  await expect(page.getByLabel('Total ($)')).toHaveValue('13.00');
  // The receipt names no payment method, so staff pick one before confirming.
  const method = page.getByLabel('Payment method');
  if (!(await method.inputValue())) {
    await expect(page.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    await method.selectOption('cash');
  }
  // Staff check the stored photo itself before confirming.
  const confirm = page.getByRole('button', { name: 'Confirm' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('The photo shows the whole receipt and every number is readable.').check();
  await expect(confirm).toBeEnabled();
  await screenshot('3-review.png');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/Confirmed\. It can't be changed/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Delete|Save|Confirm/ })).toHaveCount(0);

  await page.getByRole('link', { name: 'Receipts', exact: true }).click();
  await expect(page.locator('.badge.confirmed')).toHaveText('Confirmed');
  await screenshot('4-archive.png');

  // The shell's new pages: Coming soon, Settings and More.
  for (const [path, title] of [
    ['/statements', 'Statements'],
    ['/reconcile', 'Reconcile'],
    ['/reports', 'Reports'],
    ['/settings', 'Settings'],
    ['/more', 'More'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }

  expect(state.blocked, 'requests to other origins').toEqual([]);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
  const origins = new Set(state.requests.filter((u) => u.startsWith('http')).map((u) => new URL(u).origin));
  expect([...origins].sort()).toEqual([APP_ORIGIN, SUPABASE_URL].sort());
  for (const asset of Object.values(MODEL_FILES)) {
    expect(state.requests, `${asset} served by the app`).toContain(`${APP_ORIGIN}${asset}`);
  }
  const served = (re: RegExp) => state.requests.some((u) => u.startsWith(`${APP_ORIGIN}/assets/`) && re.test(u));
  expect(served(/\/ort-wasm-simd-threaded[^/]*\.wasm$/), 'ONNX Runtime wasm served by the app').toBe(true);
  expect(served(/\/ppocr\.worker[^/]*\.js$/), 'OCR worker served by the app').toBe(true);
  expect(state.signedExpiries.length).toBeGreaterThan(0);
  expect(Math.max(...state.signedExpiries)).toBeLessThanOrEqual(300);
  expect(state.writes).toEqual(['insert receipts', 'upload', 'update receipts', 'update receipts']);
});
