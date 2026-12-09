// The stored photo is the detected receipt plus a 4% margin, sized so the receipt
// stays readable: about 8 px per mm on an assumed 80 mm wide receipt (640 px across
// the paper itself, not the margin), never smaller than 1600 px on the long side, at
// most 4000 px, and at most 2 MB. The photos are generated here, with noise so JPEG
// sizes are not flattering; no image file is committed.
import { expect, test, type Page } from '@playwright/test';
import { CLIENT, EXIF_HEADER, jpegSize, mockSupabase, OCR_WORKER, signIn } from './support';

const RECEIPT_SIDE = 640;
const MIN_SIDE = 1600;
const MAX_SIDE = 4000;
const MAX_BYTES = 2 * 1024 * 1024;
const STORED_MARGIN = 0.04;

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

// The outline of the part that will be stored, on the card, as fractions of the photo.
async function keptArea(page: Page) {
  return page.getByRole('img', { name: 'Kept area' }).evaluate((el: HTMLElement) => ({
    left: parseFloat(el.style.left) / 100,
    top: parseFloat(el.style.top) / 100,
    width: parseFloat(el.style.width) / 100,
    height: parseFloat(el.style.height) / 100,
  }));
}

const CASES = [
  // Fills most of a 12 MP frame: the density needs less than 1600 px, so the floor.
  { name: 'short, fills the frame', sizing: 'floor', width: 3024, height: 4032, paper: { left: 0.12, top: 0.06, right: 0.88, bottom: 0.94 } },
  // A long receipt in a 12 MP frame: 640 px across the paper.
  { name: 'long, 12 MP', sizing: 'density', width: 3024, height: 4032, paper: { left: 0.35, top: 0.04, right: 0.65, bottom: 0.96 } },
  // The same in a 48 MP frame.
  { name: 'long, 48 MP', sizing: 'density', width: 6048, height: 8064, paper: { left: 0.33, top: 0.04, right: 0.67, bottom: 0.96 } },
  // Narrow in a 48 MP frame: the density would need more than 4000 px on the stored
  // part's long side (the receipt is nearly the photo's height), so the cap.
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
    await expect(page.getByText('Only the outlined part is kept.')).toBeVisible();
    const kept = await keptArea(page);
    await upload(page);

    const { file } = state.uploads[0]!;
    const size = jpegSize(file);
    const long = Math.max(size.width, size.height);
    // The detected paper is the kept area less its margin on both sides (none of these
    // receipts touches the photo's left or right edge), so this is across the paper as
    // the app judged it. paperMm uses the paper as drawn.
    const across = ((kept.width - 2 * STORED_MARGIN) / kept.width) * size.width;
    const paperMm = (((c.paper.right - c.paper.left) / kept.width) * size.width) / 80;
    // Sizes only (no image content), for the size report in the PR.
    console.log(
      `[${testInfo.project.name}] ${c.name}: ${size.width} x ${size.height}, ${file.length} bytes, ` +
        `${Math.round(across)} px across the paper, ${paperMm.toFixed(1)} px/mm on the paper`,
    );

    expect(file.length).toBeLessThanOrEqual(MAX_BYTES);
    expect(file.indexOf(EXIF_HEADER), 'no Exif segment in the upload').toBe(-1);
    // The stored photo is the kept area, not the whole photo, and the whole receipt
    // as drawn is inside it.
    expect(kept.width).toBeLessThan(1);
    expect(kept.left).toBeLessThanOrEqual(c.paper.left);
    expect(kept.top).toBeLessThanOrEqual(c.paper.top);
    expect(kept.left + kept.width).toBeGreaterThanOrEqual(c.paper.right);
    expect(kept.top + kept.height).toBeGreaterThanOrEqual(c.paper.bottom);
    expect(size.width / size.height).toBeCloseTo((kept.width * c.width) / (kept.height * c.height), 2);
    // 640 px across the paper, unless the floor or the cap set the size.
    if (c.sizing === 'floor') {
      expect(long).toBe(MIN_SIDE);
      expect(across).toBeGreaterThanOrEqual(RECEIPT_SIDE);
    } else if (c.sizing === 'density') {
      expect(long).toBeGreaterThan(MIN_SIDE);
      expect(long).toBeLessThan(MAX_SIDE);
      expect(Math.abs(across - RECEIPT_SIDE)).toBeLessThanOrEqual(3);
    } else {
      // Cropped, it fits 2 MB at the cap in WebKit too, whose encoder writes about
      // twice Chromium's bytes.
      expect(long).toBe(MAX_SIDE);
      expect(across).toBeLessThan(RECEIPT_SIDE);
    }
  });
}

test("a receipt touching the photo's left edge is stored with the margin kept inside the photo", async ({ page, context }, testInfo) => {
  test.setTimeout(180_000);
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  const width = 3024;
  const height = 4032;
  await storeOne(page, await syntheticPhoto(page, width, height, { left: 0, top: 0.1, right: 0.4, bottom: 0.9 }));
  const kept = await keptArea(page);
  expect(kept.left, 'the margin is clamped at the left edge').toBe(0);
  expect(kept.left + kept.width).toBeLessThanOrEqual(1);
  expect(kept.left + kept.width, 'the whole receipt is inside').toBeGreaterThanOrEqual(0.4);
  expect(kept.top).toBeLessThanOrEqual(0.1);
  expect(kept.top + kept.height).toBeGreaterThanOrEqual(0.9);
  await upload(page);
  const { file } = state.uploads[0]!;
  const size = jpegSize(file);
  console.log(`[${testInfo.project.name}] at the left edge: ${size.width} x ${size.height}, ${file.length} bytes`);
  expect(file.length).toBeLessThanOrEqual(MAX_BYTES);
  expect(file.indexOf(EXIF_HEADER), 'no Exif segment in the upload').toBe(-1);
  expect(size.width / size.height).toBeCloseTo((kept.width * width) / (kept.height * height), 2);
  expect(Math.max(size.width, size.height)).toBeGreaterThanOrEqual(MIN_SIDE);
});

test('a photo of noise, too large at 4000 px even at the lowest quality, is shrunk to fit 2 MB, not rejected', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(180_000);
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  await storeOne(page, await syntheticPhoto(page, 3024, 4032, null));
  await expect(page.getByRole('img', { name: 'Kept area' })).toHaveCount(0);
  await expect(page.getByText('Receipt not found: the whole photo is kept.')).toBeVisible();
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
