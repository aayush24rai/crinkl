// PP-OCR runs in a worker (ADR 0016): while it reads a receipt, the page's main thread
// has no task over 200 ms, so the page stays responsive. Chromium only: it is the one
// browser with long-task timing. The receipt is generated here; no image is committed.
import { expect, test } from '@playwright/test';
import { CLIENT, mockSupabase, signIn, syntheticReceiptJpeg } from './support';

type Timing = { sent: number; answered: number; tasks: { start: number; duration: number }[] };

test('the main thread stays free while OCR runs', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'long-task timing is Chromium only');
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const t: Timing = { sent: 0, answered: 0, tasks: [] };
    (window as unknown as { __e2eTiming: Timing }).__e2eTiming = t;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) t.tasks.push({ start: e.startTime, duration: e.duration });
    }).observe({ type: 'longtask', buffered: true });
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<Worker['postMessage']>) {
      t.sent = performance.now();
      this.addEventListener('message', () => (t.answered = performance.now()), { once: true });
      return original.apply(this, args);
    } as typeof Worker.prototype.postMessage;
  });
  await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  await page.locator('input[type="file"]').setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: await syntheticReceiptJpeg(page) });
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 90_000 });

  await expect.poll(() => page.evaluate(() => (window as unknown as { __e2eTiming: Timing }).__e2eTiming.answered)).toBeGreaterThan(0);
  const t = await page.evaluate(() => (window as unknown as { __e2eTiming: Timing }).__e2eTiming);
  expect(t.answered - t.sent, 'OCR took some time to run').toBeGreaterThan(100);
  const during = t.tasks.filter((task) => task.start + task.duration > t.sent && task.start < t.answered);
  expect(during.filter((task) => task.duration > 200), 'main-thread tasks over 200 ms during OCR').toEqual([]);
});
