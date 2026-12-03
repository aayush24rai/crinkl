// iPhones save HEIC by default. Safari decodes it natively. Chrome and Edge can't, so
// the app decodes it with libheif in a same-origin worker (ADR 0017). Either way it is
// cleaned up and uploaded as JPEG, and the HEIC itself is never uploaded. The HEIC is
// generated at runtime with macOS sips; no image file is committed.
import { mkdirSync } from 'node:fs';
import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test';
import {
  APP_ORIGIN,
  CLIENT,
  EXIF_HEADER,
  heicWithSips,
  jpegSize,
  mockSupabase,
  OCR_WORKER,
  signIn,
  SUPABASE_URL,
  syntheticReceiptJpeg,
  type MockState,
} from './support';

// Just a HEIF 'ftyp' box: no image in it. Needs no sips.
const MINIMAL_HEIF = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic\0\0\0\0mif1heic', 'binary')]);
const HEIC_WORKER = /\/assets\/heic\.worker[^/]*\.js$/;
const LIBHEIF_WASM = /\/assets\/libheif[^/]*\.wasm$/;
const ADDED = 'Ready to upload';

test.beforeEach(async ({ page }) => {
  await page.route(OCR_WORKER, (route) => route.abort());
});

async function openCapture(page: Page, testInfo: TestInfo) {
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  mkdirSync(testInfo.outputDir, { recursive: true });
}

async function makeHeic(page: Page, testInfo: TestInfo, width?: number, height?: number) {
  const heic = heicWithSips(await syntheticReceiptJpeg(page, width, height), testInfo.outputDir);
  test.skip(!heic, 'needs macOS sips to make a HEIC');
  expect(heic!.subarray(4, 12).toString('latin1')).toBe('ftypheic');
  return heic!;
}

const addHeic = (page: Page, buffer: Buffer) =>
  page.locator('input[type="file"]').setInputFiles({ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer });

const decoderRequests = (state: MockState) => state.requests.filter((u) => HEIC_WORKER.test(u) || LIBHEIF_WASM.test(u));

function expectCleanJpegUpload(state: MockState) {
  const { file, body } = state.uploads[0]!;
  expect([...file.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect(jpegSize(file)).toEqual({ width: 900, height: 1200 });
  for (const bytes of [file, body]) expect(bytes.indexOf(EXIF_HEADER), 'no Exif in the upload').toBe(-1);
  expect(file.includes(Buffer.from('ftyp')), 'the HEIC itself is not uploaded').toBe(false);
}

test('in Safari a HEIC photo is uploaded as a clean JPEG without the decoder', async ({ page, context, browserName }, testInfo) => {
  test.skip(browserName !== 'webkit', 'only WebKit decodes HEIC natively');
  const state = await mockSupabase(context);
  await openCapture(page, testInfo);
  const heic = await makeHeic(page, testInfo);

  await addHeic(page, heic);
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });

  expectCleanJpegUpload(state);
  expect(decoderRequests(state), 'the decoder is not loaded').toEqual([]);
});

test.describe('in Chromium', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium does not decode HEIC natively');

  test('a HEIC photo is decoded in a worker and uploaded as a clean JPEG, under the production CSP', async ({ page, context }, testInfo) => {
    const state = await mockSupabase(context);
    const workers: string[] = [];
    page.on('worker', (w) => workers.push(w.url()));
    await openCapture(page, testInfo);
    const heic = await makeHeic(page, testInfo);

    await addHeic(page, heic);
    await expect(page.getByText(ADDED)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('img', { name: 'Receipt photo' })).toHaveJSProperty('complete', true);
    expect(await page.getByRole('img', { name: 'Receipt photo' }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(900);
    await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
    await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: testInfo.outputPath('heic-uploaded.png'), fullPage: true });

    expectCleanJpegUpload(state);
    expect(workers.filter((u) => HEIC_WORKER.test(u)).map((u) => new URL(u).origin)).toEqual([APP_ORIGIN]);
    expect(state.requests.filter((u) => LIBHEIF_WASM.test(u))).toHaveLength(1);
    expect(state.blocked, 'requests to other origins').toEqual([]);
    expect(state.cspViolations, 'CSP violations').toEqual([]);
    const origins = new Set(state.requests.filter((u) => u.startsWith('http')).map((u) => new URL(u).origin));
    expect([...origins].sort()).toEqual([APP_ORIGIN, SUPABASE_URL].sort());
  });

  test('a 12 MP HEIC decodes without freezing the page', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await mockSupabase(context);
    await openCapture(page, testInfo);
    const heic = await makeHeic(page, testInfo, 3024, 4032);

    // The longest gap between timer ticks on the page while the photo is decoded.
    await page.evaluate(() => {
      const w = window as unknown as { maxGap: number };
      w.maxGap = 0;
      let last = performance.now();
      setInterval(() => {
        const now = performance.now();
        w.maxGap = Math.max(w.maxGap, now - last);
        last = now;
      }, 20);
    });
    const started = Date.now();
    await addHeic(page, heic);
    await expect(page.getByText(ADDED)).toBeVisible({ timeout: 60_000 });
    const seconds = (Date.now() - started) / 1000;
    const preview = page.getByRole('img', { name: 'Receipt photo' });
    await expect(preview).toHaveJSProperty('complete', true);
    expect(await preview.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([3024, 4032]);
    const maxGap = await page.evaluate(() => (window as unknown as { maxGap: number }).maxGap);
    console.log(`12 MP HEIC ready in ${seconds.toFixed(1)} s; longest main-thread gap ${Math.round(maxGap)} ms`);
    expect(maxGap, 'no main-thread stall over 500 ms').toBeLessThan(500);
  });

  test('a JPEG never loads the HEIC decoder', async ({ page, context }, testInfo) => {
    const state = await mockSupabase(context);
    const workers: string[] = [];
    page.on('worker', (w) => workers.push(w.url()));
    await openCapture(page, testInfo);

    await page.locator('input[type="file"]').setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: await syntheticReceiptJpeg(page) });
    await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
    await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });

    expect(workers.filter((u) => HEIC_WORKER.test(u))).toEqual([]);
    expect(decoderRequests(state)).toEqual([]);
  });

  test('a HEIF with no image in it is rejected and nothing is written', async ({ page, context }, testInfo) => {
    const state = await mockSupabase(context);
    await openCapture(page, testInfo);

    await addHeic(page, MINIMAL_HEIF);
    await expect(page.getByRole('alert')).toContainText("This photo can't be read.");
    expect(state.writes).toEqual([]);
    expect(state.uploads).toEqual([]);
  });

  test('if the decoder fails to load, the photo is rejected, and Upload tries again with a fresh decoder', async ({ page, context }, testInfo) => {
    const state = await mockSupabase(context);
    await openCapture(page, testInfo);
    const heic = await makeHeic(page, testInfo);

    const abortWasm = (route: Route) => route.abort();
    await context.route(LIBHEIF_WASM, abortWasm);
    await addHeic(page, heic);
    await expect(page.getByRole('alert')).toContainText("This HEIC photo couldn't be opened.");
    expect(state.writes).toEqual([]);

    await context.unroute(LIBHEIF_WASM, abortWasm);
    await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
    await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });
    expectCleanJpegUpload(state);
  });
});
