// The stored photo is sized so the receipt stays readable: about 8 px per mm on an
// assumed 80 mm wide receipt (640 px across the receipt region), never smaller than
// 1600 px on the long side, at most 4000 px, and at most 2 MB. The photos are
// generated here, with noise so JPEG sizes are not flattering; no image file is
// committed.
import { expect, test, type Page } from '@playwright/test';
import { CLIENT, EXIF_HEADER, jpegSize, mockSupabase, OCR_WORKER, signIn } from './support';

const RECEIPT_SIDE = 640;
const MIN_SIDE = 1600;
const MAX_SIDE = 4000;
const MAX_BYTES = 2 * 1024 * 1024;

// The receipt as fractions of the photo, or null for a photo of noise only.
type Paper = { left: number; top: number; right: number; bottom: number } | null;

// A photo with a light receipt on a dark, noisy surface, or (paper null) noise from
// black to white, the worst case for JPEG size. Its lines are about 3 mm
// tall on an 80 mm wide receipt, down its whole length.
async function syntheticPhoto(page: Page, width: number, height: number, paper: Paper): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    async ({ width, height, paper }) => {
      // A tile of random gray noise, a size that doesn't line up with JPEG's 8 x 8 blocks.
      const noise = (low: number, high: number) => {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 509;
        const ctx = tile.getContext('2d')!;
        const image = ctx.createImageData(509, 509);
        let seed = 12345;
        for (let i = 0; i < image.data.length; i += 4) {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          const v = low + (seed % (high - low + 1));
          image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
          image.data[i + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
        return ctx.createPattern(tile, 'repeat')!;
      };
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      if (!paper) {
        ctx.fillStyle = noise(0, 255);
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.fillStyle = noise(50, 80); // a dark desk with sensor-like noise
        ctx.fillRect(0, 0, width, height);
        const x = paper.left * width;
        const y = paper.top * height;
        const w = (paper.right - paper.left) * width;
        const h = (paper.bottom - paper.top) * height;
        ctx.fillStyle = '#ece9e0';
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 0.08;
        ctx.fillStyle = noise(0, 255);
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
        const mm = w / 80;
        ctx.fillStyle = '#3a3a3a';
        ctx.font = `${Math.round(4 * mm)}px monospace`;
        for (let line = 0, top = y + 8 * mm; top < y + h - 4 * mm; line++, top += 5 * mm) {
          const n = String((line * 7919) % 10000).padStart(4, '0');
          ctx.fillText(`ITEM ${n}   ${(line % 90) + 10}.${n.slice(2)}`, x + 4 * mm, top);
        }
      }
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92));
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });
    },
    { width, height, paper },
  );
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

// The reading area's outline on the card, as fractions of the photo.
async function readingArea(page: Page) {
  const style = await page.getByRole('img', { name: 'Reading area' }).evaluate((el: HTMLElement) => ({
    width: el.style.width,
    height: el.style.height,
  }));
  return { width: parseFloat(style.width) / 100, height: parseFloat(style.height) / 100 };
}

const CASES = [
  // Fills most of a 12 MP frame: the density needs less than 1600 px, so the floor.
  { name: 'short, fills the frame', sizing: 'floor', width: 3024, height: 4032, paper: { left: 0.12, top: 0.06, right: 0.88, bottom: 0.94 } },
  // A long receipt in a 12 MP frame: 640 px across the reading area.
  { name: 'long, 12 MP', sizing: 'density', width: 3024, height: 4032, paper: { left: 0.35, top: 0.04, right: 0.65, bottom: 0.96 } },
  // The same in a 48 MP frame.
  { name: 'long, 48 MP', sizing: 'density', width: 6048, height: 8064, paper: { left: 0.33, top: 0.04, right: 0.67, bottom: 0.96 } },
  // Narrow in a 48 MP frame: the density would need more than 4000 px, so the cap.
  { name: 'narrow, 48 MP', sizing: 'cap', width: 6048, height: 8064, paper: { left: 0.42, top: 0.04, right: 0.58, bottom: 0.96 } },
] as const;

test.beforeEach(async ({ page }) => {
  await page.route(OCR_WORKER, (route) => route.abort());
});

async function storeOne(page: Page, photo: Buffer) {
  await page.locator('input[type="file"]').setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(page.getByText('Ready to upload')).toBeVisible({ timeout: 60_000 });
}

async function upload(page: Page) {
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 90_000 });
}

for (const c of CASES) {
  test(`stored legibly: ${c.name}`, async ({ page, context }, testInfo) => {
    test.setTimeout(180_000);
    const state = await mockSupabase(context);
    await signIn(page);
    await page.goto(`/clients/${CLIENT.id}/capture`);
    await storeOne(page, await syntheticPhoto(page, c.width, c.height, c.paper));
    const area = await readingArea(page);
    await upload(page);

    const { file } = state.uploads[0]!;
    const size = jpegSize(file);
    const long = Math.max(size.width, size.height);
    const across = Math.min(area.width * size.width, area.height * size.height);
    const paperMm = ((c.paper.right - c.paper.left) * size.width) / 80;
    // Sizes only (no image content), for the size report in the PR.
    console.log(
      `[${testInfo.project.name}] ${c.name}: ${size.width} x ${size.height}, ${file.length} bytes, ` +
        `${Math.round(across)} px across the reading area, ${paperMm.toFixed(1)} px/mm on the paper`,
    );

    expect(file.length).toBeLessThanOrEqual(MAX_BYTES);
    expect(file.indexOf(EXIF_HEADER), 'no Exif segment in the upload').toBe(-1);
    expect(size.width / size.height).toBeCloseTo(c.width / c.height, 2);
    // 640 px across the reading area, unless the floor or the cap set the size.
    if (c.sizing === 'floor') {
      expect(long).toBe(MIN_SIDE);
      expect(across).toBeGreaterThanOrEqual(RECEIPT_SIDE);
    } else if (c.sizing === 'density') {
      expect(long).toBeGreaterThan(MIN_SIDE);
      expect(long).toBeLessThan(MAX_SIDE);
      expect(Math.abs(across - RECEIPT_SIDE)).toBeLessThanOrEqual(3);
    } else {
      // WebKit's encoder writes about twice Chromium's bytes for the same image, so
      // there the 2 MB limit may shrink it below the cap.
      if (testInfo.project.name === 'chromium') expect(long).toBe(MAX_SIDE);
      else expect(long).toBeGreaterThanOrEqual(MIN_SIDE);
      expect(across).toBeLessThan(RECEIPT_SIDE);
    }
  });
}

test('a photo of noise, too large at 4000 px even at the lowest quality, is shrunk to fit 2 MB, not rejected', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(180_000);
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  await storeOne(page, await syntheticPhoto(page, 3024, 4032, null));
  await expect(page.getByRole('img', { name: 'Reading area' })).toHaveCount(0);
  await upload(page);
  const { file } = state.uploads[0]!;
  const size = jpegSize(file);
  console.log(`[${testInfo.project.name}] noise, no receipt found: ${size.width} x ${size.height}, ${file.length} bytes`);
  expect(file.length).toBeLessThanOrEqual(MAX_BYTES);
  expect(Math.max(size.width, size.height)).toBeGreaterThanOrEqual(MIN_SIDE);
  expect(Math.max(size.width, size.height), 'shrunk from the 4000 px cap').toBeLessThan(MAX_SIDE);
});

test('a photo still over 2 MB at 1600 px and the lowest quality is rejected, after every step', async ({ page, context }) => {
  test.setTimeout(180_000);
  // Once switched on, every JPEG the page encodes gets 3 MB of padding after its end
  // marker, which stripMetadata keeps, so no encode ever fits the limit. The canvas
  // size and quality of each encode are recorded.
  await page.addInitScript(() => {
    const w = window as unknown as { __e2ePad: boolean; __e2eEncodes: string[] };
    w.__e2ePad = false;
    w.__e2eEncodes = [];
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, callback, type, quality) {
      if (!w.__e2ePad) return original.call(this, callback, type, quality);
      w.__e2eEncodes.push(`${Math.max(this.width, this.height)}@${quality}`);
      original.call(this, (blob) => callback(blob && new Blob([blob, new Uint8Array(3 * 1024 * 1024)], { type: blob.type })), type, quality);
    };
  });
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  const photo = await syntheticPhoto(page, 3024, 4032, null);
  await page.evaluate(() => ((window as unknown as { __e2ePad: boolean }).__e2ePad = true));
  await storeOne(page, photo);
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('This photo is too large even after shrinking. Try cropping it.')).toBeVisible({ timeout: 90_000 });
  expect(state.uploads, 'nothing is uploaded').toHaveLength(0);
  expect(state.writes, 'no draft row is written').toEqual([]);
  // The cap (no region found), then x0.8 steps down to the 1600 px floor, each at
  // every quality.
  const encodes = await page.evaluate(() => (window as unknown as { __e2eEncodes: string[] }).__e2eEncodes);
  const qualities = ['0.8', '0.7', '0.6', '0.5'];
  expect(encodes).toEqual([4000, 3200, 2560, 2048, 1638, 1600].flatMap((side) => qualities.map((q) => `${side}@${q}`)));
});
