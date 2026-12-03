import { describe, expect, test } from 'vitest';
import { isCleanJpeg, isHeif, isJpeg, stripMetadata } from './jpeg';
import type { CropBox } from './math';
import {
  addMargin,
  cropToRect,
  decodeSize,
  fitSize,
  FULL_CROP,
  grayscaleWithContrast,
  isFullCrop,
  MAX_PIXELS,
  MAX_STORED_SIDE,
  MIN_CROP,
  MIN_STORED_SIDE,
  moveCorner,
  OCR_MARGIN,
  photoAreas,
  RECEIPT_SIDE,
  STORED_MARGIN,
  storedLongSide,
} from './math';

describe('fitSize', () => {
  test('shrinks the long side to the limit and keeps the aspect ratio', () => {
    expect(fitSize(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3000, 6000, 1600)).toEqual({ width: 800, height: 1600 });
  });
  test('never enlarges', () => {
    expect(fitSize(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
  test('stays within the limit for any size', () => {
    for (const [w, h] of [[1601, 1], [9999, 7777], [1, 50000]] as const) {
      const s = fitSize(w, h, 256);
      expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(256);
      expect(Math.min(s.width, s.height)).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('crop', () => {
  test('the default crop is the whole photo', () => {
    expect(isFullCrop(FULL_CROP)).toBe(true);
    expect(cropToRect(FULL_CROP, 4032, 3024)).toEqual({ x: 0, y: 0, width: 4032, height: 3024 });
  });
  test('moving a corner stays inside the photo and keeps a minimum size', () => {
    const box = moveCorner(FULL_CROP, 'top-left', -0.5, 1.5);
    expect(box.left).toBe(0);
    expect(box.top).toBeCloseTo(1 - MIN_CROP);
    const box2 = moveCorner(FULL_CROP, 'bottom-right', 0.5, 0.25);
    expect(box2).toEqual({ left: 0, top: 0, right: 0.5, bottom: 0.25 });
    expect(cropToRect(box2, 1000, 800)).toEqual({ x: 0, y: 0, width: 500, height: 200 });
  });
});

describe('grayscaleWithContrast', () => {
  test('makes pixels gray and stretches the brightness range to 0..255', () => {
    // Four synthetic pixels with brightness between 100 and 150.
    const data = new Uint8ClampedArray([100, 100, 100, 9, 120, 120, 120, 9, 130, 130, 130, 9, 150, 150, 150, 9]);
    grayscaleWithContrast(data);
    const px = (i: number) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]];
    expect(px(0)).toEqual([0, 0, 0, 255]);
    expect(px(3)).toEqual([255, 255, 255, 255]);
    expect(px(1)![0]).toBe(px(1)![1]);
    expect(px(1)![0]).toBeGreaterThan(0);
    expect(px(1)![0]).toBeLessThan(255);
  });
  test('turns color into luma', () => {
    const data = new Uint8ClampedArray([255, 0, 0, 255]);
    grayscaleWithContrast(data);
    expect(data[0]).toBe(data[1]);
    expect(data[1]).toBe(data[2]);
  });
});

// Synthetic JPEG headers, built in the test; no image files are committed.
const SOI = [0xff, 0xd8];
const APP0_JFIF = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0, 0, 1, 0, 1, 0, 0];
const APP1_EXIF = [0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d];
const SOS = [0xff, 0xda, 0x00, 0x02];

describe('EXIF guard', () => {
  test('a plain JPEG header is clean', () => {
    const bytes = new Uint8Array([...SOI, ...APP0_JFIF, ...SOS, 1, 2, 3]);
    expect(isJpeg(bytes)).toBe(true);
    expect(isCleanJpeg(bytes)).toBe(true);
  });
  test('a JPEG with an APP1 Exif segment is rejected', () => {
    expect(isCleanJpeg(new Uint8Array([...SOI, ...APP1_EXIF, ...SOS]))).toBe(false);
    expect(isCleanJpeg(new Uint8Array([...SOI, ...APP0_JFIF, ...APP1_EXIF, ...SOS]))).toBe(false);
  });
  test('bytes that look like Exif inside the image data are not a segment', () => {
    expect(isCleanJpeg(new Uint8Array([...SOI, ...APP0_JFIF, ...SOS, ...APP1_EXIF]))).toBe(true);
  });
  test('a segment walk that goes off track is rejected (fails closed)', () => {
    // APP0 with a length that lands on a non-marker byte, hiding a later APP1.
    const bytes = new Uint8Array([...SOI, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0x12, ...APP1_EXIF, ...SOS]);
    expect(isCleanJpeg(bytes)).toBe(false);
    // Data that ends before the start of scan.
    expect(isCleanJpeg(new Uint8Array([...SOI, ...APP0_JFIF]))).toBe(false);
  });
  test('non-JPEG bytes are rejected', () => {
    expect(isCleanJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(isCleanJpeg(new Uint8Array([]))).toBe(false);
  });
});

// What Safari's canvas JPEG encoder (Apple ImageIO) writes for a 64 x 64 canvas: an
// APP1 Exif with ColorSpace and the pixel size, and an empty APP13 Photoshop block.
const hex = (s: string) => Array.from(s.match(/../g)!, (b) => parseInt(b, 16));
const SAFARI_APP1 = hex(
  'ffe1004c4578696600004d4d002a00000008000187690004000000010000001a000000000003a00100030000000100010000a00200040000000100000040a0030004000000010000004000000000',
);
const SAFARI_APP13 = hex(
  'ffed003850686f746f73686f7020332e30003842494d04040000000000003842494d0425000000000010d41d8cd98f00b204e9800998ecf8427e',
);
const DQT = [0xff, 0xdb, 0x00, 0x05, 0x00, 0x01, 0x02];
const SOF0 = [0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x40, 0x00, 0x40, 0x01, 0x01, 0x11, 0x00];
const IMAGE_DATA = [...SOS, 0x12, 0x34, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9];
const APP2_ICC = [0xff, 0xe2, 0x00, 0x0e, ...Array.from('ICC_PROFILE\0', (c) => c.charCodeAt(0))];
const COM = [0xff, 0xfe, 0x00, 0x06, 0x68, 0x69, 0x21, 0x00];

describe('stripMetadata', () => {
  test("a Safari-style JPEG loses its APP1 Exif and APP13 and then passes the guard", () => {
    const safari = new Uint8Array([...SOI, ...APP0_JFIF, ...SAFARI_APP1, ...SAFARI_APP13, ...SOF0, ...DQT, ...IMAGE_DATA]);
    expect(isCleanJpeg(safari)).toBe(false);
    const clean = stripMetadata(safari)!;
    expect([...clean]).toEqual([...SOI, ...APP0_JFIF, ...SOF0, ...DQT, ...IMAGE_DATA]);
    expect(isCleanJpeg(clean)).toBe(true);
  });
  test('the image data from the start of scan on is unchanged', () => {
    const clean = stripMetadata(new Uint8Array([...SOI, ...SAFARI_APP1, ...DQT, ...IMAGE_DATA]))!;
    expect([...clean.subarray(clean.length - IMAGE_DATA.length)]).toEqual(IMAGE_DATA);
  });
  test('ICC (APP2), APP13 and comments are stripped too; APP0 and the tables stay', () => {
    const bytes = new Uint8Array([...SOI, ...APP0_JFIF, ...APP2_ICC, ...COM, ...SAFARI_APP13, ...DQT, ...IMAGE_DATA]);
    expect([...stripMetadata(bytes)!]).toEqual([...SOI, ...APP0_JFIF, ...DQT, ...IMAGE_DATA]);
  });
  test('a clean JPEG comes out unchanged', () => {
    const bytes = new Uint8Array([...SOI, ...APP0_JFIF, ...DQT, ...IMAGE_DATA]);
    expect([...stripMetadata(bytes)!]).toEqual([...bytes]);
  });
  test('a header that cannot be walked returns null (fails closed)', () => {
    // APP0 length lands on a non-marker byte, hiding a later APP1.
    expect(stripMetadata(new Uint8Array([...SOI, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0x12, ...APP1_EXIF, ...SOS]))).toBeNull();
    // Truncated before the start of scan, or a segment running past the end.
    expect(stripMetadata(new Uint8Array([...SOI, ...APP0_JFIF]))).toBeNull();
    expect(stripMetadata(new Uint8Array([...SOI, 0xff, 0xe1, 0x40, 0x00, 0x45, 0x78]))).toBeNull();
    expect(stripMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    // A marker without a length (TEM, RSTn, SOI, EOI) before the start of scan.
    for (const marker of [0x01, 0xd0, 0xd7, 0xd8, 0xd9]) {
      const bytes = new Uint8Array([...SOI, ...APP0_JFIF, 0xff, marker, ...APP1_EXIF, ...DQT, ...IMAGE_DATA]);
      expect(stripMetadata(bytes)).toBeNull();
      expect(isCleanJpeg(bytes)).toBe(false);
    }
  });
});

describe('strict guard', () => {
  test.each([
    ['APP2 ICC', APP2_ICC],
    ['APP13', SAFARI_APP13],
    ['COM', COM],
  ])('rejects a JPEG that still has %s', (_name, segment) => {
    expect(isCleanJpeg(new Uint8Array([...SOI, ...APP0_JFIF, ...segment, ...DQT, ...IMAGE_DATA]))).toBe(false);
  });
  test('rejects the Exif identifier hidden inside an allowed header segment', () => {
    const app0WithExif = [0xff, 0xe0, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
    expect(isCleanJpeg(new Uint8Array([...SOI, ...app0WithExif, ...DQT, ...IMAGE_DATA]))).toBe(false);
  });
});

describe('OCR copy size', () => {
  test('an iPhone photo is decoded as large as the pixel limit allows, not capped at 1600 px', () => {
    const size = decodeSize(8064, 6048, FULL_CROP, Infinity);
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS);
    expect(size.width).toBeGreaterThan(4000);
  });
  test('a small photo is read at full size', () => {
    expect(decodeSize(1200, 2000, FULL_CROP, Infinity)).toEqual({ width: 1200, height: 2000 });
  });
  test('stays within the limit for any size and crop', () => {
    for (const [w, h] of [[8064, 6048], [4032, 3024], [10000, 300], [5000, 5000]] as const) {
      const size = decodeSize(w, h, { left: 0.3, top: 0.1, right: 0.6, bottom: 0.9 }, Infinity);
      expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS);
    }
  });
});

// The stored photo's size, as processPhoto computes it.
const stored = (w: number, h: number, crop: CropBox, region: CropBox | null) =>
  decodeSize(w, h, crop, storedLongSide(w, h, crop, region));

describe('storedLongSide', () => {
  // A 6048 x 8064 portrait photo (an iPhone's 48 MP).
  const W = 6048;
  const H = 8064;
  // A long, narrow receipt: 30% of the width by 90% of the height.
  const LONG = { left: 0.35, top: 0.05, right: 0.65, bottom: 0.95 };
  test('a long, narrow receipt asks for RECEIPT_SIDE px across its short side', () => {
    const side = storedLongSide(W, H, FULL_CROP, LONG);
    expect(side).toBeCloseTo((RECEIPT_SIDE * H) / cropToRect(LONG, W, H).width, 6);
    expect(side).toBeLessThan(MAX_STORED_SIDE);
    expect(side).toBeGreaterThan(MIN_STORED_SIDE);
  });
  test('a short receipt that fills the frame keeps the 1600 px floor (never smaller than before)', () => {
    expect(storedLongSide(W, H, FULL_CROP, { left: 0.02, top: 0.02, right: 0.98, bottom: 0.98 })).toBe(MIN_STORED_SIDE);
  });
  test('a receipt that would need more than the cap gets the cap', () => {
    expect(storedLongSide(W, H, FULL_CROP, { left: 0.45, top: 0, right: 0.55, bottom: 1 })).toBe(MAX_STORED_SIDE);
  });
  test('with no region, or a region of the whole photo, density cannot be judged: the cap', () => {
    expect(storedLongSide(W, H, FULL_CROP, null)).toBe(MAX_STORED_SIDE);
    expect(storedLongSide(W, H, FULL_CROP, FULL_CROP)).toBe(MAX_STORED_SIDE);
  });
  test('a sideways receipt is judged on its short side', () => {
    const upright = storedLongSide(W, H, FULL_CROP, LONG);
    const sideways = storedLongSide(H, W, FULL_CROP, { left: 0.05, top: 0.35, right: 0.95, bottom: 0.65 });
    expect(sideways).toBeCloseTo(upright, 6);
  });
  test('a manual crop is both what is stored and the region', () => {
    const crop = { left: 0.35, top: 0, right: 0.65, bottom: 1 };
    const size = stored(W, H, crop, crop);
    const rect = cropToRect(crop, size.width, size.height);
    expect(rect.width).toBeGreaterThanOrEqual(RECEIPT_SIDE - 2);
    expect(rect.width).toBeLessThanOrEqual(RECEIPT_SIDE + 2);
  });
});

describe('stored photo size', () => {
  test('a long receipt in an iPhone photo comes out at about 8 px per mm across it', () => {
    const region = { left: 0.35, top: 0.05, right: 0.65, bottom: 0.95 };
    const size = stored(6048, 8064, FULL_CROP, region);
    const receipt = cropToRect(region, size.width, size.height);
    expect(Math.min(receipt.width, receipt.height)).toBeGreaterThanOrEqual(RECEIPT_SIDE - 1);
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(MAX_STORED_SIDE);
  });
  test('no region gives the 4000 px cap, within the pixel limit', () => {
    const size = stored(8064, 6048, FULL_CROP, null);
    expect(size).toEqual({ width: 4000, height: 3000 });
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS);
  });
  test('a short frame-filling receipt is stored as before, at 1600 px', () => {
    expect(stored(8064, 6048, FULL_CROP, { left: 0.02, top: 0.02, right: 0.98, bottom: 0.98 })).toEqual({ width: 1600, height: 1200 });
  });
  test('a tight crop keeps more pixels but never more than the limit', () => {
    const crop = { left: 0.4, top: 0.4, right: 0.5, bottom: 0.5 };
    const size = stored(8064, 6048, crop, crop);
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS);
    expect(size.width / size.height).toBeCloseTo(8064 / 6048, 2);
    expect(size.width).toBeGreaterThan(1600);
  });
  test('the long side comes out at exactly 1600, not 1599 from float error', () => {
    for (const w of [2156, 2178, 2239]) expect(decodeSize(w, 1000, FULL_CROP, MIN_STORED_SIDE).width).toBe(1600);
  });
  test('a cropped part is never 1 px short of the size asked for from rounding its edges', () => {
    // The e2e floor case (a detected receipt plus its 4% margin), then a sweep.
    const kept = { left: 0.08, top: 0.02, right: 0.92, bottom: 0.98 };
    const floorSize = decodeSize(3024, 4032, kept, 1600);
    expect(cropToRect(kept, floorSize.width, floorSize.height).height).toBe(1600);
    let checked = 0;
    for (const [w, h] of [[3024, 4032], [4032, 3024], [6048, 8064], [4000, 5333]] as const) {
      for (let i = 0; i < 40; i++) {
        const left = (i * 0.0137) % 0.3;
        const top = (i * 0.0191) % 0.2;
        const crop = { left, top, right: 1 - ((i * 0.0113) % 0.3), bottom: 1 - ((i * 0.0071) % 0.2) };
        for (const side of [1600, 2345.6, 4000]) {
          const size = decodeSize(w, h, crop, side);
          const rect = cropToRect(crop, size.width, size.height);
          const native = cropToRect(crop, w, h);
          // Only when side, not the photo or MAX_PIXELS, sets the size.
          if (side >= Math.max(native.width, native.height) || size.width * size.height > MAX_PIXELS * 0.99) continue;
          // Never short. Rounding the edges can still give 1 px over, as before.
          expect(Math.max(rect.width, rect.height)).toBeGreaterThanOrEqual(Math.floor(side));
          expect(Math.max(rect.width, rect.height)).toBeLessThanOrEqual(Math.floor(side) + 1);
          expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS);
          expect(size.width).toBeLessThanOrEqual(w);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });
  test('a small photo is never enlarged', () => {
    expect(stored(900, 1200, FULL_CROP, null)).toEqual({ width: 900, height: 1200 });
    expect(stored(900, 1200, FULL_CROP, { left: 0.45, top: 0, right: 0.55, bottom: 1 })).toEqual({ width: 900, height: 1200 });
  });
  test('stays within the limits for any size, crop and region', () => {
    const boxes = [FULL_CROP, { left: 0, top: 0, right: 0.05, bottom: 0.05 }, { left: 0.45, top: 0, right: 0.55, bottom: 1 }];
    for (const [w, h] of [[8064, 6048], [6048, 8064], [12000, 9000], [50000, 1], [1, 1], [4000, 30000]] as const) {
      for (const crop of boxes) {
        for (const region of [null, ...boxes]) {
          const s = stored(w, h, crop, region);
          expect(s.width * s.height).toBeLessThanOrEqual(MAX_PIXELS);
          expect(Math.min(s.width, s.height)).toBeGreaterThanOrEqual(1);
          const rect = cropToRect(crop, s.width, s.height);
          expect(Math.max(rect.width, rect.height)).toBeLessThanOrEqual(MAX_STORED_SIDE + 1);
        }
      }
    }
  });
});

describe('isHeif', () => {
  const ftyp = (brand: string) => new Uint8Array([0, 0, 0, 0x18, ...Array.from(`ftyp${brand}`, (c) => c.charCodeAt(0)), 0, 0, 0, 0]);
  test('recognises the HEIF brands phones write', () => {
    for (const brand of ['heic', 'heix', 'mif1']) expect(isHeif(ftyp(brand))).toBe(true);
  });
  test('rejects other files', () => {
    expect(isHeif(ftyp('isom'))).toBe(false); // an MP4
    expect(isHeif(new Uint8Array([...SOI, ...APP0_JFIF]))).toBe(false);
    expect(isHeif(new TextEncoder().encode('not an image the browser can decode'))).toBe(false);
    expect(isHeif(new Uint8Array([]))).toBe(false);
  });
});

describe('addMargin', () => {
  test('grows the box by the margin on each side', () => {
    const box = addMargin({ left: 0.3, top: 0.2, right: 0.6, bottom: 0.9 }, 0.04);
    expect(box.left).toBeCloseTo(0.26, 9);
    expect(box.top).toBeCloseTo(0.16, 9);
    expect(box.right).toBeCloseTo(0.64, 9);
    expect(box.bottom).toBeCloseTo(0.94, 9);
  });
  test('stays inside the photo at its edges', () => {
    expect(addMargin({ left: 0.01, top: 0, right: 0.98, bottom: 1 }, 0.04)).toEqual(FULL_CROP);
  });
});

describe('photoAreas', () => {
  const PAPER = { left: 0.35, top: 0.05, right: 0.65, bottom: 0.95 };
  test('a detected receipt: stored with the wider margin, judged on the paper alone, read with the tight margin', () => {
    const areas = photoAreas(null, PAPER);
    expect(areas.crop).toEqual(addMargin(PAPER, STORED_MARGIN));
    expect(areas.region).toEqual(PAPER);
    expect(areas.ocr).toEqual(addMargin(PAPER, OCR_MARGIN));
    expect(STORED_MARGIN).toBeGreaterThan(OCR_MARGIN);
  });
  test('a manual crop wins for all three', () => {
    const manual = { left: 0.1, top: 0.1, right: 0.5, bottom: 0.9 };
    expect(photoAreas(manual, PAPER)).toEqual({ crop: manual, region: manual, ocr: manual });
  });
  test('nothing found: the whole photo is stored and read, with no region', () => {
    expect(photoAreas(null, null)).toEqual({ crop: FULL_CROP, region: null, ocr: FULL_CROP });
  });
  test('"Use whole photo" stores the whole photo, and its size cannot be judged: the cap', () => {
    const areas = photoAreas(FULL_CROP, PAPER);
    expect(areas.crop).toEqual(FULL_CROP);
    expect(areas.ocr).toEqual(FULL_CROP);
    expect(storedLongSide(6048, 8064, areas.crop, areas.region)).toBe(MAX_STORED_SIDE);
  });
  test('a detected receipt gets RECEIPT_SIDE px across the paper itself, not across the margin', () => {
    const { crop, region } = photoAreas(null, PAPER);
    const size = stored(6048, 8064, crop, region);
    const paper = cropToRect(PAPER, size.width, size.height);
    expect(paper.width).toBeGreaterThanOrEqual(RECEIPT_SIDE - 1);
    expect(paper.width).toBeLessThanOrEqual(RECEIPT_SIDE + 1);
    // The stored part (the crop of the decoded photo) is above the floor and below the cap.
    const kept = cropToRect(crop, size.width, size.height);
    expect(Math.max(kept.width, kept.height)).toBeGreaterThan(MIN_STORED_SIDE);
    expect(Math.max(kept.width, kept.height)).toBeLessThan(MAX_STORED_SIDE);
  });
});
