import { describe, expect, test } from 'vitest';
import { DET_MEAN, DET_STD, detSize, writeBgr } from './preprocess';

describe('detSize', () => {
  test('long side to 960, each side truncated, then up to a multiple of 128 (resize_long)', () => {
    expect(detSize(1845, 3347)).toEqual({ width: 640, height: 1024 });
    expect(detSize(3347, 1845)).toEqual({ width: 1024, height: 640 });
    expect(detSize(960, 960)).toEqual({ width: 1024, height: 1024 });
  });
  test('tiny images get at least one stride', () => {
    expect(detSize(10, 4000)).toEqual({ width: 128, height: 1024 });
  });
});

describe('writeBgr', () => {
  test('planes are B, G, R, normalized, with padding left at zero', () => {
    const rgba = new Uint8ClampedArray([255, 128, 0, 255]); // one orange pixel
    const out = new Float32Array(3 * 2); // padded to width 2
    writeBgr(rgba, 1, 1, out, 0, 2, 1, DET_MEAN, DET_STD);
    expect(out[0]).toBeCloseTo((0 - 0.485) / 0.229, 5); // blue
    expect(out[2]).toBeCloseTo((128 / 255 - 0.456) / 0.224, 5); // green
    expect(out[4]).toBeCloseTo((1 - 0.406) / 0.225, 5); // red
    expect([out[1], out[3], out[5]]).toEqual([0, 0, 0]);
  });
});
