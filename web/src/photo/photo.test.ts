import { describe, expect, test } from 'vitest';
import { hasMetadataSegment, isCleanJpeg, isJpeg } from './jpeg';
import { cropToRect, fitSize, FULL_CROP, grayscaleWithContrast, isFullCrop, MAX_SIDE, MIN_CROP, moveCorner } from './math';

describe('fitSize', () => {
  test('shrinks the long side to 1600 and keeps the aspect ratio', () => {
    expect(fitSize(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3000, 6000)).toEqual({ width: 800, height: 1600 });
  });
  test('never enlarges', () => {
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
  test('stays within the limit for any size', () => {
    for (const [w, h] of [[1601, 1], [9999, 7777], [1, 50000]] as const) {
      const s = fitSize(w, h);
      expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(MAX_SIDE);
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
    expect(hasMetadataSegment(bytes)).toBe(false);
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
